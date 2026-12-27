const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const { Readable } = require('stream');
const ffmpegPath = require('ffmpeg-static');
const { extractSpeechAudio } = require('./media');
const { parseSrt, parseRawTranscriptCues } = require('./srt');
const {
  analyzeDialogueContext,
  buildTranscribeContextPrompt,
  guessMediaMimeType,
  buildGeminiMultipartUploadEnvelope,
  buildGeminiBoundGenerateBody,
} = require('../packages/core/dist');

const GEMINI_BASE = 'https://generativelanguage.googleapis.com';

function getConfigPath(rootDir) {
  return path.join(rootDir, 'temp', 'stt_config.json');
}

function loadSttConfig(rootDir) {
  try {
    const p = getConfigPath(rootDir);
    if (fs.existsSync(p)) {
      const parsed = JSON.parse(fs.readFileSync(p, 'utf8'));
      return {
        provider: parsed.provider || 'auto',
        apiKey: parsed.apiKey || process.env.OPENAI_API_KEY || process.env.GEMINI_API_KEY || '',
      };
    }
  } catch {}
  return {
    provider: 'auto',
    apiKey: process.env.OPENAI_API_KEY || process.env.GEMINI_API_KEY || '',
  };
}

function saveSttConfig(rootDir, cfg) {
  const p = getConfigPath(rootDir);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  const data = {
    provider: cfg?.provider || 'auto',
    apiKey: String(cfg?.apiKey || '').trim(),
  };
  fs.writeFileSync(p, JSON.stringify(data, null, 2), 'utf8');
  return data;
}

async function transcribeWithWhisper(audioPath, apiKey, videoContext) {
  const buf = fs.readFileSync(audioPath);
  const form = new FormData();
  form.append('file', new Blob([buf], { type: 'audio/mpeg' }), path.basename(audioPath));
  form.append('model', 'whisper-1');
  form.append('response_format', 'srt');
  if (videoContext?.videoFileName) {
    form.append('prompt', `Transcribe spoken dialogue accurately for video "${videoContext.videoFileName}".`);
  }

  const res = await fetch('https://api.openai.com/v1/audio/transcriptions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}` },
    body: form,
  });
  if (!res.ok) {
    throw new Error(`Whisper STT failed (${res.status}): ${(await res.text()).slice(0, 200)}`);
  }
  return (await res.text()).trim();
}

async function uploadMediaMultipartToGemini(mediaPath, apiKey, displayName, mediaMimeType) {
  const stat = fs.statSync(mediaPath);
  const env = buildGeminiMultipartUploadEnvelope({
    displayName,
    mediaMimeType,
  });

  const preBuf = Buffer.from(env.preamble, 'utf8');
  const epiBuf = Buffer.from(env.epilogue, 'utf8');
  const totalBytes = preBuf.length + stat.size + epiBuf.length;

  async function* multipartChunks() {
    yield preBuf;
    const rs = fs.createReadStream(mediaPath, { highWaterMark: 512 * 1024 });
    for await (const chunk of rs) {
      yield chunk;
    }
    yield epiBuf;
  }

  const res = await fetch(
    `${GEMINI_BASE}/upload/v1beta/files?uploadType=multipart&key=${encodeURIComponent(apiKey)}`,
    {
      method: 'POST',
      headers: {
        ...env.headers,
        'Content-Length': String(totalBytes),
      },
      body: Readable.from(multipartChunks()),
      duplex: 'half',
    }
  );

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Gemini multipart upload failed (${res.status}): ${errText.slice(0, 200)}`);
  }

  return res.json();
}

async function transcribeWithGemini(mediaPath, apiKey, detectVoiceContext = true, videoContext = null) {
  const name = videoContext?.videoFileName || path.basename(mediaPath);
  const mediaMimeType = guessMediaMimeType(mediaPath, guessMediaMimeType(name, 'video/mp4'));
  const uploaded = await uploadMediaMultipartToGemini(mediaPath, apiKey, name, mediaMimeType);
  const remoteName = uploaded.file?.name;
  let fileUri = uploaded.file?.uri;
  let state = uploaded.file?.state || 'PROCESSING';

  for (let i = 0; i < 40 && state === 'PROCESSING'; i++) {
    await new Promise((r) => setTimeout(r, 1500));
    const chk = await fetch(`${GEMINI_BASE}/v1beta/${remoteName}?key=${encodeURIComponent(apiKey)}`);
    if (chk.ok) {
      const j = await chk.json();
      state = j.state || state;
      if (j.uri) fileUri = j.uri;
    }
  }
  if (state !== 'ACTIVE') {
    throw new Error(`Gemini media state: ${state}`);
  }

  const promptText = buildTranscribeContextPrompt({
    videoFileName: name,
    durationSec: videoContext?.durationSec,
    width: videoContext?.width,
    height: videoContext?.height,
    detectVoiceContext,
  });

  const genRes = await fetch(
    `${GEMINI_BASE}/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(
        buildGeminiBoundGenerateBody({
          fileUri,
          mediaMimeType,
          promptText,
          temperature: 0.2,
        })
      ),
    }
  );
  if (!genRes.ok) {
    throw new Error(`Gemini STT failed (${genRes.status})`);
  }
  const genJson = await genRes.json();
  const srt =
    genJson.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('\n').trim() || '';
  fetch(`${GEMINI_BASE}/v1beta/${remoteName}?key=${encodeURIComponent(apiKey)}`, {
    method: 'DELETE',
  }).catch(() => {});
  return srt;
}

async function tryExtractInstantLocalSubtitles(videoPath, rootDir) {
  // 1. Check sidecar .srt file next to the dropped video
  const parsed = path.parse(videoPath);
  for (const ext of ['.srt', '.SRT']) {
    const sidecar = path.join(parsed.dir, `${parsed.name}${ext}`);
    if (fs.existsSync(sidecar)) {
      const txt = fs.readFileSync(sidecar, 'utf8').trim();
      if (txt && parseRawTranscriptCues(txt).length > 0) return txt;
    }
  }
  // 2. Try extracting embedded soft-subtitle track (0:s:0) via FFmpeg (instant, no API key needed)
  const outSrt = path.join(rootDir, 'temp', 'stt_audio', `${parsed.name.replace(/[<>:"/\\|?*]/g, '_')}_sub_${Date.now()}.srt`);
  fs.mkdirSync(path.dirname(outSrt), { recursive: true });
  return new Promise((resolve) => {
    execFile(
      ffmpegPath,
      ['-y', '-i', videoPath, '-map', '0:s:0', '-f', 'srt', outSrt],
      { windowsHide: true, timeout: 10000 },
      (err) => {
        try {
          if (!err && fs.existsSync(outSrt)) {
            const txt = fs.readFileSync(outSrt, 'utf8').trim();
            fs.unlinkSync(outSrt);
            if (txt && parseRawTranscriptCues(txt).length > 0) {
              return resolve(txt);
            }
          } else if (fs.existsSync(outSrt)) {
            fs.unlinkSync(outSrt);
          }
        } catch {}
        resolve('');
      }
    );
  });
}

async function extractAndTranscribeVideo({
  videoPath,
  rootDir,
  detectVoiceContext = true,
  videoContext = null,
  onStage,
}) {
  if (!videoPath || !fs.existsSync(videoPath)) {
    throw new Error('Video file not found');
  }
  const sttDir = path.join(rootDir, 'temp', 'stt_audio');
  const base = path.parse(videoPath).name.replace(/[<>:"/\\|?*]/g, '_');
  const audioPath = path.join(sttDir, `${base}_${Date.now()}.mp3`);
  const mergedCtx = {
    videoId: videoContext?.videoId || null,
    videoFileName: videoContext?.videoFileName || path.basename(videoPath),
    durationSec: Number(videoContext?.durationSec) || 0,
    width: Number(videoContext?.width) || 0,
    height: Number(videoContext?.height) || 0,
  };

  onStage?.('extracting', `កំពុងទាញយក Subtitle / Audio ភាសាដើម (${mergedCtx.videoFileName})...`, null);
  const instantSrt = await tryExtractInstantLocalSubtitles(videoPath, rootDir);
  if (instantSrt) {
    const cues = parseRawTranscriptCues(instantSrt);
    const contextAnalysis = analyzeDialogueContext(cues);
    onStage?.('done', `ទាញយក Transcribe ភាសាដើមរួចរាល់ភ្លាមៗ (${cues.length} ឃ្លា)`, null);
    return {
      ok: true,
      videoId: mergedCtx.videoId,
      audioPath: null,
      srtText: instantSrt,
      needsKey: false,
      contextAnalysis,
      videoContext: mergedCtx,
    };
  }

  await extractSpeechAudio(videoPath, audioPath);

  const cfg = loadSttConfig(rootDir);
  const apiKey = (cfg.apiKey || '').trim();
  if (!apiKey) {
    onStage?.(
      'needs_key',
      `ទាញយក Audio (${path.basename(audioPath)}) រួចរាល់ — សូមបញ្ចូល API Key`,
      audioPath
    );
    return {
      ok: true,
      videoId: mergedCtx.videoId,
      audioPath,
      srtText: '',
      needsKey: true,
      videoContext: mergedCtx,
    };
  }

  const useWhisper =
    cfg.provider === 'whisper' || (cfg.provider === 'auto' && apiKey.startsWith('sk-'));

  let srtText = '';
  if (useWhisper) {
    onStage?.('transcribing', `កំពុងបញ្ជូន Audio + Context (${mergedCtx.videoFileName}) ទៅ Whisper...`, audioPath);
    srtText = await transcribeWithWhisper(audioPath, apiKey, mergedCtx);
  } else {
    // Gemini Multipart File+Text Binding: send real video file + text prompt via multipart/related
    onStage?.('transcribing', `កំពុងផ្ទេរវីដេអូ + Prompt (Multipart Payload) ទៅ Gemini...`, audioPath);
    try {
      const videoBytes = fs.statSync(videoPath).size;
      const uploadTarget = videoBytes <= 220 * 1024 * 1024 ? videoPath : audioPath;
      srtText = await transcribeWithGemini(uploadTarget, apiKey, detectVoiceContext, mergedCtx);
    } catch {
      // Fallback to compact extracted audio multipart transfer if full video upload fails
      srtText = await transcribeWithGemini(audioPath, apiKey, detectVoiceContext, mergedCtx);
    }
  }

  const cues = srtText ? parseRawTranscriptCues(srtText) : [];
  const contextAnalysis = analyzeDialogueContext(cues);
  onStage?.('done', `បំប្លែង SRT រួចរាល់ (${cues.length} ឃ្លា)`, audioPath);

  return {
    ok: true,
    videoId: mergedCtx.videoId,
    audioPath,
    srtText,
    needsKey: false,
    contextAnalysis,
    videoContext: mergedCtx,
  };
}

module.exports = {
  loadSttConfig,
  saveSttConfig,
  extractAndTranscribeVideo,
};
