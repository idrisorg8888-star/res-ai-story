const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFile, spawn } = require('child_process');
const ffmpegPath = require('ffmpeg-static');
const ffprobePath = require('ffprobe-static').path;
const {
  AUDIO_PRESERVATION_DEFAULTS,
  parseFfmpegSpeechActivityLog,
  buildPreservedAudioFilterChain,
} = require('../packages/core/dist');

const SAMPLE_RATE = AUDIO_PRESERVATION_DEFAULTS.sampleRate; // 48000 Hz Broadcast Preservation
const CHANNELS = 2;
const BYTES_PER_SAMPLE = 2;
const BYTES_PER_FRAME = CHANNELS * BYTES_PER_SAMPLE; // 4

function runFfmpeg(args) {
  return new Promise((resolve, reject) => {
    const proc = spawn(ffmpegPath, args, { windowsHide: true });
    let stderr = '';
    proc.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
      if (stderr.length > 32000) stderr = stderr.slice(-16000);
    });
    proc.on('error', (err) => reject(err));
    proc.on('close', (code) => {
      if (code === 0) {
        resolve(stderr);
      } else {
        reject(new Error(`FFmpeg exited with code ${code}: ${stderr.slice(-800)}`));
      }
    });
  });
}

function probeVideo(filePath) {
  return new Promise((resolve, reject) => {
    execFile(
      ffprobePath,
      ['-v', 'quiet', '-print_format', 'json', '-show_format', '-show_streams', filePath],
      { windowsHide: true, encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 },
      (err, stdout) => {
        if (err) {
          reject(new Error(`FFprobe failed: ${err.message}`));
          return;
        }
        try {
          const data = JSON.parse(stdout || '{}');
          const streams = data.streams || [];
          const vStream = streams.find((s) => s.codec_type === 'video') || {};
          const aStream = streams.find((s) => s.codec_type === 'audio') || null;
          const durationSec = parseFloat(data.format?.duration || vStream.duration || 0) || 0;
          resolve({
            durationSec,
            width: parseInt(vStream.width, 10) || 0,
            height: parseInt(vStream.height, 10) || 0,
            videoCodec: vStream.codec_name || '',
            pixFmt: vStream.pix_fmt || '',
            hasAudio: Boolean(aStream),
            audioCodec: aStream?.codec_name || '',
            sampleRate: parseInt(aStream?.sample_rate, 10) || 0,
            size: parseInt(data.format?.size, 10) || 0,
          });
        } catch (parseErr) {
          reject(parseErr);
        }
      }
    );
  });
}

async function extractAudioWav(videoPath, outWavPath) {
  await runFfmpeg([
    '-y',
    '-i', videoPath,
    '-vn',
    '-acodec', 'pcm_s16le',
    '-ar', String(SAMPLE_RATE),
    '-ac', String(CHANNELS),
    outWavPath,
  ]);
  return outWavPath;
}

function pcmDurationMs(pcmPath) {
  if (!fs.existsSync(pcmPath)) return 0;
  const size = fs.statSync(pcmPath).size;
  return (size / (SAMPLE_RATE * BYTES_PER_FRAME)) * 1000;
}

async function decodeAndTrimCueToPcm(inputAudioPath, outPcmPath) {
  // Soft -48dB threshold with 25ms pre/post cushion avoids clipping soft Khmer aspirated initials
  const filter =
    'aformat=sample_fmts=fltp:channel_layouts=stereo,' +
    'silenceremove=start_periods=1:start_silence=0.025:start_threshold=-48dB:detection=peak,' +
    'areverse,' +
    'silenceremove=start_periods=1:start_silence=0.025:start_threshold=-48dB:detection=peak,' +
    'areverse,' +
    'afade=t=in:st=0:d=0.006,' +
    `aresample=${SAMPLE_RATE}:async=1:first_pts=0`;

  await runFfmpeg([
    '-y',
    '-i', inputAudioPath,
    '-af', filter,
    '-ar', String(SAMPLE_RATE),
    '-ac', String(CHANNELS),
    '-f', 's16le',
    outPcmPath,
  ]);

  let durMs = pcmDurationMs(outPcmPath);
  if (durMs < 80) {
    // Fallback without aggressive silence trimming for ultra-short interjections
    await runFfmpeg([
      '-y',
      '-i', inputAudioPath,
      '-af', `afade=t=in:st=0:d=0.005,aresample=${SAMPLE_RATE}:async=1:first_pts=0`,
      '-ar', String(SAMPLE_RATE),
      '-ac', String(CHANNELS),
      '-f', 's16le',
      outPcmPath,
    ]);
    durMs = pcmDurationMs(outPcmPath);
  }
  return durMs;
}

async function applyAtempoToPcm(inPcmPath, outPcmPath, factor, preserveAudio = true) {
  const clamped = preserveAudio
    ? Math.max(0.75, Math.min(1.85, factor))
    : Math.max(1.0, Math.min(1.32, factor));
  const rawDurSec = pcmDurationMs(inPcmPath) / 1000;
  const estOutSec = Math.max(0.12, rawDurSec / clamped);
  const filterChain = preserveAudio
    ? buildPreservedAudioFilterChain({
        speedFactor: clamped,
        maxDurationSec: estOutSec,
        sampleRate: SAMPLE_RATE,
        fadeMs: AUDIO_PRESERVATION_DEFAULTS.fadeMs,
      })
    : `atempo=${clamped.toFixed(4)}`;

  await runFfmpeg([
    '-y',
    '-f', 's16le',
    '-ar', String(SAMPLE_RATE),
    '-ac', String(CHANNELS),
    '-i', inPcmPath,
    '-af', filterChain,
    '-ar', String(SAMPLE_RATE),
    '-ac', String(CHANNELS),
    '-f', 's16le',
    outPcmPath,
  ]);
  return pcmDurationMs(outPcmPath);
}

/**
 * Applies a short 6ms linear edge fade directly on stereo s16le PCM to prevent clicks/pops
 * when fast consecutive dialogue cues abut cleanly.
 */
function applyPcmEdgeFade(pcmBuf, fadeMs = 6) {
  const fadeFrames = Math.min(
    Math.floor((fadeMs / 1000) * SAMPLE_RATE),
    Math.floor(pcmBuf.length / (BYTES_PER_FRAME * 4))
  );
  if (fadeFrames <= 2) return pcmBuf;

  const out = Buffer.from(pcmBuf);
  const totalFrames = Math.floor(out.length / BYTES_PER_FRAME);
  for (let f = 0; f < fadeFrames; f++) {
    const gain = f / fadeFrames;
    const headOff = f * BYTES_PER_FRAME;
    out.writeInt16LE(Math.round(out.readInt16LE(headOff) * gain), headOff);
    out.writeInt16LE(Math.round(out.readInt16LE(headOff + 2) * gain), headOff + 2);

    const tailFrame = totalFrames - 1 - f;
    const tailOff = tailFrame * BYTES_PER_FRAME;
    out.writeInt16LE(Math.round(out.readInt16LE(tailOff) * gain), tailOff);
    out.writeInt16LE(Math.round(out.readInt16LE(tailOff + 2) * gain), tailOff + 2);
  }
  return out;
}

function createWavHeader(dataBytes) {
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + dataBytes, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16); // PCM fmt chunk size
  header.writeUInt16LE(1, 20); // PCM format
  header.writeUInt16LE(CHANNELS, 22);
  header.writeUInt32LE(SAMPLE_RATE, 24);
  header.writeUInt32LE(SAMPLE_RATE * BYTES_PER_FRAME, 28);
  header.writeUInt16LE(BYTES_PER_FRAME, 32);
  header.writeUInt16LE(BYTES_PER_SAMPLE * 8, 34);
  header.write('data', 36);
  header.writeUInt32LE(dataBytes, 40);
  return header;
}

function assembleMasterVoiceWav(placedCues, minDurationMs, outWavPath) {
  let maxEndMs = Math.max(minDurationMs, 500);
  for (const cue of placedCues) {
    const end = cue.actualStartMs + cue.durationMs;
    if (end > maxEndMs) maxEndMs = end;
  }

  const totalFrames = Math.ceil((maxEndMs / 1000) * SAMPLE_RATE) + 4410;
  const dataBytes = totalFrames * BYTES_PER_FRAME;
  const header = createWavHeader(dataBytes);

  const fd = fs.openSync(outWavPath, 'w');
  try {
    fs.writeSync(fd, header, 0, header.length, 0);

    // Zero-fill audio body in 1MB chunks
    const zeroChunk = Buffer.alloc(1024 * 1024);
    let written = 0;
    while (written < dataBytes) {
      const toWrite = Math.min(zeroChunk.length, dataBytes - written);
      fs.writeSync(fd, zeroChunk, 0, toWrite, 44 + written);
      written += toWrite;
    }

    // Write each non-overlapping cue at exact sample offset with click-free edge fades
    for (const cue of placedCues) {
      if (!cue.pcmPath || !fs.existsSync(cue.pcmPath)) continue;
      const rawPcm = fs.readFileSync(cue.pcmPath);
      if (rawPcm.length === 0) continue;
      const pcm = applyPcmEdgeFade(rawPcm, 6);
      const frameOffset = Math.max(0, Math.round((cue.actualStartMs / 1000) * SAMPLE_RATE));
      const byteOffset = frameOffset * BYTES_PER_FRAME;
      const avail = dataBytes - byteOffset;
      if (avail <= 0) continue;
      const writeLen = Math.min(pcm.length, avail);
      fs.writeSync(fd, pcm, 0, writeLen, 44 + byteOffset);
    }
  } finally {
    fs.closeSync(fd);
  }

  return outWavPath;
}

async function muxVoiceOnly(videoPath, voiceWavPath, outMp4Path, opts = {}) {
  fs.mkdirSync(path.dirname(outMp4Path), { recursive: true });
  const videoTempo = Number(opts.videoTempoFactor) || 1.0;
  const hasVideoWarp = videoTempo > 1.015;
  const audioRateKbps = `${AUDIO_PRESERVATION_DEFAULTS.bitrateKbps}k`;

  const args = ['-y', '-i', videoPath, '-i', voiceWavPath];
  if (hasVideoWarp) {
    args.push(
      '-filter_complex',
      `[0:v]setpts=${Math.min(1.22, videoTempo).toFixed(4)}*PTS,fps=30[vout];` +
      `[1:a]aresample=${SAMPLE_RATE}:async=1:first_pts=0,alimiter=limit=${AUDIO_PRESERVATION_DEFAULTS.limiterCeiling}[aout]`,
      '-map', '[vout]',
      '-map', '[aout]',
      '-c:v', 'libx264',
      '-preset', 'veryfast',
      '-crf', '20',
      '-pix_fmt', 'yuv420p'
    );
  } else {
    args.push(
      '-af', `aresample=${SAMPLE_RATE}:async=1:first_pts=0,alimiter=limit=${AUDIO_PRESERVATION_DEFAULTS.limiterCeiling}`,
      '-map', '0:v:0',
      '-map', '1:a:0',
      '-c:v', 'copy'
    );
  }

  args.push(
    '-c:a', 'aac',
    '-b:a', audioRateKbps,
    '-profile:a', 'aac_low',
    '-ar', String(SAMPLE_RATE),
    '-ac', String(CHANNELS),
    '-max_muxing_queue_size', String(AUDIO_PRESERVATION_DEFAULTS.muxingQueueSize),
    '-movflags', '+faststart',
    outMp4Path
  );

  await runFfmpeg(args);
  return outMp4Path;
}

async function muxVoiceWithBgm(videoPath, voiceWavPath, bgmWavPath, bgmVolume, outMp4Path, opts = {}) {
  fs.mkdirSync(path.dirname(outMp4Path), { recursive: true });
  const clampedBgm = Math.max(0.05, Math.min(0.70, Number(bgmVolume) || 0.28));
  const videoTempo = Number(opts.videoTempoFactor) || 1.0;
  const hasVideoWarp = videoTempo > 1.015;
  const audioRateKbps = `${AUDIO_PRESERVATION_DEFAULTS.bitrateKbps}k`;

  const videoFilter = hasVideoWarp
    ? `[0:v]setpts=${Math.min(1.22, videoTempo).toFixed(4)}*PTS,fps=30[vout];`
    : '';
  const filterComplex =
    videoFilter +
    `[1:a]aresample=${SAMPLE_RATE}:async=1:first_pts=0,volume=1.70[v];` +
    `[2:a]aresample=${SAMPLE_RATE}:async=1:first_pts=0,volume=${clampedBgm.toFixed(3)}[b];` +
    `[v][b]amix=inputs=2:duration=longest:dropout_transition=0:normalize=0,alimiter=limit=${AUDIO_PRESERVATION_DEFAULTS.limiterCeiling}:attack=5:release=50[aout]`;

  await runFfmpeg([
    '-y',
    '-i', videoPath,
    '-i', voiceWavPath,
    '-i', bgmWavPath,
    '-filter_complex', filterComplex,
    '-map', hasVideoWarp ? '[vout]' : '0:v:0',
    '-map', '[aout]',
    ...(hasVideoWarp
      ? ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p']
      : ['-c:v', 'copy']),
    '-c:a', 'aac',
    '-b:a', audioRateKbps,
    '-profile:a', 'aac_low',
    '-ar', String(SAMPLE_RATE),
    '-ac', String(CHANNELS),
    '-max_muxing_queue_size', String(AUDIO_PRESERVATION_DEFAULTS.muxingQueueSize),
    '-movflags', '+faststart',
    outMp4Path,
  ]);
  return outMp4Path;
}

async function detectSpeechActivityWindows(videoPath, durationSec) {
  try {
    const stderr = await runFfmpeg([
      '-y',
      '-i', videoPath,
      '-vn',
      '-af', 'highpass=f=120,lowpass=f=4200,silencedetect=noise=-34dB:d=0.14',
      '-f', 'null',
      '-',
    ]);
    return parseFfmpegSpeechActivityLog(stderr, Math.round((durationSec || 0) * 1000));
  } catch {
    const totalMs = Math.round((durationSec || 0) * 1000);
    return totalMs > 0 ? [{ startMs: 0, endMs: totalMs, peakMs: Math.round(totalMs / 2), confidence: 0.3 }] : [];
  }
}

async function splitVideoIntoChunks(videoPath, chunkMinutes, outDir, baseName, onProgress) {
  fs.mkdirSync(outDir, { recursive: true });
  const meta = await probeVideo(videoPath);
  const totalSec = meta.durationSec;
  if (!totalSec || totalSec <= 0) {
    throw new Error('Could not determine video duration for splitting.');
  }

  const chunkSec = Math.max(2, Number(chunkMinutes) * 60);
  const expectedCount = Math.max(1, Math.ceil(totalSec / chunkSec));
  const pattern = path.join(outDir, `${baseName}_part%02d.mp4`);

  // Fast zero-duplication keyframe segment split
  await runFfmpeg([
    '-y',
    '-i', videoPath,
    '-map', '0:v:0',
    '-map', '0:a?',
    '-c', 'copy',
    '-f', 'segment',
    '-segment_time', chunkSec.toFixed(3),
    '-reset_timestamps', '1',
    '-segment_start_number', '1',
    '-movflags', '+faststart',
    pattern,
  ]);

  let files = fs
    .readdirSync(outDir)
    .filter((f) => f.startsWith(`${baseName}_part`) && f.endsWith('.mp4'))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
    .map((f) => path.join(outDir, f));

  // If video has only a single keyframe GOP and produced 1 file despite needing multiple chunks, re-encode cleanly
  if (expectedCount > 1 && files.length <= 1) {
    for (const f of files) {
      try { fs.unlinkSync(f); } catch {}
    }
    files = [];
    for (let i = 0; i < expectedCount; i++) {
      const startSec = i * chunkSec;
      const remaining = totalSec - startSec;
      if (remaining < 0.5 && i > 0) break;
      const durSec = Math.min(chunkSec, remaining);
      const partNum = String(i + 1).padStart(2, '0');
      const outPath = path.join(outDir, `${baseName}_part${partNum}.mp4`);
      await runFfmpeg([
        '-y',
        '-i', videoPath,
        '-ss', startSec.toFixed(3),
        '-t', durSec.toFixed(3),
        '-map', '0:v:0',
        '-map', '0:a?',
        '-c:v', 'libx264',
        '-preset', 'veryfast',
        '-crf', '20',
        '-pix_fmt', 'yuv420p',
        '-c:a', 'aac',
        '-b:a', '192k',
        '-movflags', '+faststart',
        outPath,
      ]);
      files.push(outPath);
      if (onProgress) onProgress(Math.round(((i + 1) / expectedCount) * 100));
    }
  }

  const chunks = [];
  for (let i = 0; i < files.length; i++) {
    const fp = files[i];
    const chunkMeta = await probeVideo(fp).catch(() => ({ durationSec: 0 }));
    if (i > 0 && chunkMeta.durationSec > 0 && chunkMeta.durationSec < 0.4) {
      try { fs.unlinkSync(fp); } catch {}
      continue;
    }
    chunks.push({
      path: fp,
      durationSec: chunkMeta.durationSec || 0,
      partNumber: chunks.length + 1,
    });
  }

  if (onProgress) onProgress(100);
  return chunks;
}

async function mergeVideos(filePaths, outMp4Path, tempDir, onProgress) {
  if (!filePaths || filePaths.length < 2) {
    throw new Error('Select at least 2 videos to merge.');
  }
  fs.mkdirSync(path.dirname(outMp4Path), { recursive: true });
  fs.mkdirSync(tempDir, { recursive: true });

  const metas = [];
  for (const fp of filePaths) {
    metas.push(await probeVideo(fp));
  }

  const first = metas[0];
  const allCompatible = metas.every(
    (m) =>
      m.videoCodec === first.videoCodec &&
      m.width === first.width &&
      m.height === first.height &&
      m.hasAudio === first.hasAudio &&
      (!first.hasAudio || (m.audioCodec === first.audioCodec && m.sampleRate === first.sampleRate))
  );

  if (onProgress) onProgress(15);

  if (allCompatible) {
    const listFile = path.join(tempDir, `merge_${Date.now()}.txt`);
    const lines = filePaths.map((fp) => `file '${fp.replace(/\\/g, '/').replace(/'/g, "'\\''")}'`);
    fs.writeFileSync(listFile, lines.join('\n'), 'utf8');
    try {
      await runFfmpeg([
        '-y',
        '-f', 'concat',
        '-safe', '0',
        '-i', listFile,
        '-c', 'copy',
        '-movflags', '+faststart',
        outMp4Path,
      ]);
      if (onProgress) onProgress(100);
      return outMp4Path;
    } catch {
      // Fall through to normalized re-encode concat
    } finally {
      try { fs.unlinkSync(listFile); } catch {}
    }
  }

  // Normalized re-encode concat fallback (handles mixed resolutions/codecs/audio)
  const targetW = Math.max(2, (first.width || 720) - ((first.width || 720) % 2));
  const targetH = Math.max(2, (first.height || 1280) - ((first.height || 1280) % 2));

  const args = ['-y'];
  const filterParts = [];
  const concatInputs = [];

  filePaths.forEach((fp, i) => {
    args.push('-i', fp);
    filterParts.push(
      `[${i}:v]scale=${targetW}:${targetH}:force_original_aspect_ratio=decrease,` +
      `pad=${targetW}:${targetH}:(ow-iw)/2:(oh-ih)/2:black,setsar=1,fps=30,format=yuv420p[v${i}]`
    );
    if (metas[i].hasAudio) {
      filterParts.push(
        `[${i}:a]aresample=${SAMPLE_RATE},aformat=sample_fmts=fltp:channel_layouts=stereo[a${i}]`
      );
    } else {
      const dur = Math.max(0.5, metas[i].durationSec || 1);
      filterParts.push(
        `anullsrc=channel_layout=stereo:sample_rate=${SAMPLE_RATE}:d=${dur.toFixed(3)}[a${i}]`
      );
    }
    concatInputs.push(`[v${i}][a${i}]`);
  });

  filterParts.push(`${concatInputs.join('')}concat=n=${filePaths.length}:v=1:a=1[vout][aout]`);
  args.push(
    '-filter_complex', filterParts.join(';'),
    '-map', '[vout]',
    '-map', '[aout]',
    '-c:v', 'libx264',
    '-preset', 'veryfast',
    '-crf', '20',
    '-c:a', 'aac',
    '-b:a', '192k',
    '-movflags', '+faststart',
    outMp4Path
  );

  if (onProgress) onProgress(45);
  await runFfmpeg(args);
  if (onProgress) onProgress(100);
  return outMp4Path;
}

const CHROMIUM_VIDEO_CODECS = new Set(['h264', 'vp8', 'vp9', 'av1']);
const CHROMIUM_PIX_FMTS = new Set(['yuv420p', 'yuvj420p', 'nv12']);
const pendingPreviewJobs = new Map();

function needsPreviewTranscode(meta, filePath) {
  if (!meta || !meta.width || !meta.height) return false;
  const codec = (meta.videoCodec || '').toLowerCase();
  if (!CHROMIUM_VIDEO_CODECS.has(codec)) return true;

  const pixFmt = (meta.pixFmt || '').toLowerCase();
  if (pixFmt && !CHROMIUM_PIX_FMTS.has(pixFmt)) return true;

  const ext = path.extname(filePath || '').toLowerCase();
  if (ext === '.avi' || ext === '.mkv') return true;
  return false;
}

async function createPreviewProxy(videoPath, tempDir) {
  const stat = fs.statSync(videoPath);
  const hash = crypto
    .createHash('sha1')
    .update(`${videoPath}|${stat.size}|${Math.floor(stat.mtimeMs)}`)
    .digest('hex')
    .slice(0, 16);

  const previewsDir = path.join(tempDir, 'previews');
  fs.mkdirSync(previewsDir, { recursive: true });
  const outPath = path.join(previewsDir, `${hash}.mp4`);

  if (fs.existsSync(outPath) && fs.statSync(outPath).size > 0) {
    return outPath;
  }

  if (pendingPreviewJobs.has(outPath)) {
    return pendingPreviewJobs.get(outPath);
  }

  const tmpPath = path.join(previewsDir, `${hash}.${Date.now()}.tmp.mp4`);
  const job = (async () => {
    try {
      await runFfmpeg([
        '-y',
        '-i', videoPath,
        '-map', '0:v:0',
        '-map', '0:a:0?',
        '-c:v', 'libx264',
        '-preset', 'ultrafast',
        '-crf', '23',
        '-pix_fmt', 'yuv420p',
        '-vf', "scale='min(720,iw)':-2",
        '-c:a', 'aac',
        '-b:a', '128k',
        '-movflags', '+faststart',
        tmpPath,
      ]);
      fs.renameSync(tmpPath, outPath);
      return outPath;
    } finally {
      pendingPreviewJobs.delete(outPath);
      if (fs.existsSync(tmpPath)) {
        try { fs.unlinkSync(tmpPath); } catch {}
      }
    }
  })();

  pendingPreviewJobs.set(outPath, job);
  return job;
}

async function extractSpeechAudio(videoPath, outAudioPath) {
  fs.mkdirSync(path.dirname(outAudioPath), { recursive: true });
  await runFfmpeg([
    '-y',
    '-i', videoPath,
    '-vn',
    '-acodec', 'libmp3lame',
    '-ar', '16000',
    '-ac', '1',
    '-b:a', '64k',
    outAudioPath,
  ]);
  return outAudioPath;
}

module.exports = {
  ffmpegPath,
  ffprobePath,
  runFfmpeg,
  probeVideo,
  extractAudioWav,
  extractSpeechAudio,
  detectSpeechActivityWindows,
  decodeAndTrimCueToPcm,
  applyAtempoToPcm,
  assembleMasterVoiceWav,
  muxVoiceOnly,
  muxVoiceWithBgm,
  splitVideoIntoChunks,
  mergeVideos,
  needsPreviewTranscode,
  createPreviewProxy,
};
