import { File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';
import {
  buildGeminiBoundGenerateBody,
  buildGeminiMultipartUploadEnvelope,
  buildTranscribeContextPrompt,
  guessMediaMimeType,
} from '@resaistory/core';

export interface TranscribeVideoContext {
  videoId?: string;
  videoFileName?: string;
  durationSec?: number;
  width?: number;
  height?: number;
}

export type SttProvider = 'auto' | 'gemini' | 'whisper';

export interface SttConfig {
  provider: SttProvider;
  apiKey: string;
}

const STT_CONFIG_FILE = new File(Paths.document, 'stt_config.json');
const WEB_STORAGE_KEY = 'resaistory_stt_config';
const GEMINI_BASE = 'https://generativelanguage.googleapis.com';

export async function loadSttConfig(): Promise<SttConfig> {
  if (Platform.OS === 'web') {
    try {
      const ls = (globalThis as unknown as {
        localStorage?: { getItem: (k: string) => string | null };
      }).localStorage;
      const raw = ls?.getItem(WEB_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<SttConfig>;
        return {
          provider: parsed.provider || 'auto',
          apiKey: parsed.apiKey || '',
        };
      }
    } catch {}
    return { provider: 'auto', apiKey: '' };
  }

  try {
    if (!STT_CONFIG_FILE.exists) return { provider: 'auto', apiKey: '' };
    const parsed = JSON.parse(await STT_CONFIG_FILE.text()) as Partial<SttConfig>;
    return {
      provider: parsed.provider || 'auto',
      apiKey: parsed.apiKey || '',
    };
  } catch {
    return { provider: 'auto', apiKey: '' };
  }
}

export async function saveSttConfig(config: SttConfig): Promise<void> {
  const payload = JSON.stringify({
    provider: config.provider || 'auto',
    apiKey: (config.apiKey || '').trim(),
  });

  if (Platform.OS === 'web') {
    try {
      const ls = (globalThis as unknown as {
        localStorage?: { setItem: (k: string, v: string) => void };
      }).localStorage;
      ls?.setItem(WEB_STORAGE_KEY, payload);
    } catch {}
    return;
  }

  STT_CONFIG_FILE.create({ intermediates: true, overwrite: true });
  await STT_CONFIG_FILE.write(payload);
}

export function resolveSttProvider(config: SttConfig): 'gemini' | 'whisper' {
  if (config.provider === 'gemini' || config.provider === 'whisper') {
    return config.provider;
  }
  return config.apiKey.trim().startsWith('sk-') ? 'whisper' : 'gemini';
}

function guessAudioMime(uri: string, fileName?: string): { mime: string; name: string } {
  const mime = guessMediaMimeType(fileName || uri, 'video/mp4');
  const rawName = (fileName || uri).split('?')[0].split('/').pop() || 'media.mp4';
  return { mime, name: rawName };
}

async function readAudioBlobOrBytes(audioUri: string, mime: string): Promise<Blob | Uint8Array> {
  if (Platform.OS === 'web' || audioUri.startsWith('blob:') || audioUri.startsWith('http')) {
    const res = await fetch(audioUri);
    const blob = await res.blob();
    return blob.type ? blob : new Blob([blob], { type: mime });
  }
  const f = new File(audioUri);
  return f.bytes();
}

async function transcribeWithWhisper(params: {
  apiKey: string;
  audioUri: string;
  fileName?: string;
  videoContext?: TranscribeVideoContext;
  onStatus?: (msg: string) => void;
}): Promise<string> {
  params.onStatus?.('កំពុងបញ្ជូន Audio + Video Context ទៅ Whisper Speech-to-Text...');
  const { mime, name } = guessAudioMime(params.audioUri, params.fileName);
  const form = new FormData();
  if (Platform.OS === 'web') {
    const payload = await readAudioBlobOrBytes(params.audioUri, mime);
    if (typeof Blob !== 'undefined' && payload instanceof Blob) {
      form.append('file', payload, name);
    } else {
      const bytes = payload as Uint8Array;
      const blobPart = new Blob([new Uint8Array(bytes).buffer], { type: mime });
      form.append('file', blobPart as unknown as Blob, name);
    }
  } else {
    // Native iOS / Android React Native FormData expects { uri, name, type }
    form.append('file', { uri: params.audioUri, name, type: mime } as unknown as Blob);
  }
  form.append('model', 'whisper-1');
  form.append('response_format', 'srt');
  if (params.videoContext?.videoFileName) {
    form.append(
      'prompt',
      `Transcribe spoken dialogue accurately for video "${params.videoContext.videoFileName}".`
    );
  }

  const res = await fetch('https://api.openai.com/v1/audio/transcriptions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${params.apiKey.trim()}`,
    },
    body: form,
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Whisper STT failed (${res.status}): ${errText.slice(0, 200)}`);
  }

  return (await res.text()).trim();
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

async function uploadMediaMultipartToGemini(params: {
  apiKey: string;
  mediaUri: string;
  fileName?: string;
  displayName?: string;
}): Promise<{ remoteName: string; fileUri: string; fileState: string; effectiveMime: string }> {
  const apiKey = params.apiKey.trim();
  const guessed = guessAudioMime(params.mediaUri, params.fileName);
  const displayName = params.displayName || guessed.name;
  let uploadRes: Response;
  if (Platform.OS === 'web') {
    const payload = await readAudioBlobOrBytes(params.mediaUri, guessed.mime);
    const isBlob = typeof Blob !== 'undefined' && payload instanceof Blob;
    const effectiveMimeWeb = isBlob && payload.type ? payload.type : guessed.mime;
    const envWeb = buildGeminiMultipartUploadEnvelope({
      displayName,
      mediaMimeType: effectiveMimeWeb,
    });
    if (isBlob) {
      const multipartBlob = new Blob([envWeb.preamble, payload as Blob, envWeb.epilogue], {
        type: envWeb.headers['Content-Type'],
      });
      uploadRes = await fetch(
        `${GEMINI_BASE}/upload/v1beta/files?uploadType=multipart&key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: envWeb.headers,
          body: multipartBlob,
        }
      );
    } else {
      const bytes = payload as Uint8Array;
      const encoder = new TextEncoder();
      const preBytes = encoder.encode(envWeb.preamble);
      const epiBytes = encoder.encode(envWeb.epilogue);
      const combined = new Uint8Array(preBytes.byteLength + bytes.byteLength + epiBytes.byteLength);
      combined.set(preBytes, 0);
      combined.set(bytes, preBytes.byteLength);
      combined.set(epiBytes, preBytes.byteLength + bytes.byteLength);
      uploadRes = await fetch(
        `${GEMINI_BASE}/upload/v1beta/files?uploadType=multipart&key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: envWeb.headers,
          body: new Blob([combined], { type: envWeb.headers['Content-Type'] }),
        }
      );
    }
    const effectiveMime = effectiveMimeWeb;
    if (!uploadRes.ok) {
      const errText = await uploadRes.text();
      throw new Error(`Gemini multipart upload failed (${uploadRes.status}): ${errText.slice(0, 200)}`);
    }
    const uploadedJson = (await uploadRes.json()) as {
      file?: { name?: string; uri?: string; state?: string };
    };
    const remoteName = uploadedJson.file?.name;
    const fileUri = uploadedJson.file?.uri;
    const fileState = uploadedJson.file?.state || 'PROCESSING';
    if (!remoteName || !fileUri) {
      throw new Error('Gemini did not return uploaded file URI');
    }
    return { remoteName, fileUri, fileState, effectiveMime };
  }

  // Native iOS / Android: stream local file Blob via Gemini Resumable Upload (avoids ArrayBuffer RCTNetworking bug)
  const localBlob = await (await fetch(params.mediaUri)).blob();
  const effectiveMime = localBlob.type || guessed.mime;
  const contentLen = localBlob.size;
  const startRes = await fetch(
    `${GEMINI_BASE}/upload/v1beta/files?key=${encodeURIComponent(apiKey)}`,
    {
      method: 'POST',
      headers: {
        'X-Goog-Upload-Protocol': 'resumable',
        'X-Goog-Upload-Command': 'start',
        ...(contentLen > 0 ? { 'X-Goog-Upload-Header-Content-Length': String(contentLen) } : {}),
        'X-Goog-Upload-Header-Content-Type': effectiveMime,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ file: { display_name: displayName } }),
    }
  );
  const uploadUrl = startRes.headers.get('x-goog-upload-url');
  if (!startRes.ok || !uploadUrl) {
    throw new Error(`Gemini upload init failed (${startRes.status})`);
  }
  uploadRes = await fetch(uploadUrl, {
    method: 'PUT',
    headers: {
      ...(contentLen > 0 ? { 'Content-Length': String(contentLen) } : {}),
      'X-Goog-Upload-Offset': '0',
      'X-Goog-Upload-Command': 'upload, finalize',
    },
    body: localBlob,
  });

  if (!uploadRes.ok) {
    const errText = await uploadRes.text();
    throw new Error(`Gemini upload failed (${uploadRes.status}): ${errText.slice(0, 200)}`);
  }

  const uploadedJson = (await uploadRes.json()) as {
    file?: { name?: string; uri?: string; state?: string };
  };
  const remoteName = uploadedJson.file?.name;
  const fileUri = uploadedJson.file?.uri;
  const fileState = uploadedJson.file?.state || 'PROCESSING';

  if (!remoteName || !fileUri) {
    throw new Error('Gemini did not return uploaded file URI');
  }

  return { remoteName, fileUri, fileState, effectiveMime };
}

async function transcribeWithGeminiAudio(params: {
  apiKey: string;
  audioUri: string;
  videoUri?: string;
  fileName?: string;
  detectVoiceContext?: boolean;
  videoContext?: TranscribeVideoContext;
  onStatus?: (msg: string) => void;
}): Promise<string> {
  const apiKey = params.apiKey.trim();
  const displayName = params.videoContext?.videoFileName || params.fileName;
  const primaryUri = params.videoUri || params.audioUri;

  params.onStatus?.('កំពុងផ្ទេរឯកសារវីដេអូ + Prompt (Multipart Payload) ទៅ Gemini...');
  let uploadInfo: { remoteName: string; fileUri: string; fileState: string; effectiveMime: string };
  try {
    uploadInfo = await uploadMediaMultipartToGemini({
      apiKey,
      mediaUri: primaryUri,
      fileName: displayName,
      displayName,
    });
  } catch (err) {
    if (params.videoUri && params.audioUri && params.audioUri !== params.videoUri) {
      uploadInfo = await uploadMediaMultipartToGemini({
        apiKey,
        mediaUri: params.audioUri,
        fileName: params.fileName,
        displayName,
      });
    } else {
      throw err;
    }
  }

  const { remoteName, effectiveMime } = uploadInfo;
  let { fileUri, fileState } = uploadInfo;

  for (let i = 0; i < 40 && fileState === 'PROCESSING'; i++) {
    await sleep(1500);
    const checkRes = await fetch(
      `${GEMINI_BASE}/v1beta/${remoteName}?key=${encodeURIComponent(apiKey)}`
    );
    if (checkRes.ok) {
      const checkJson = (await checkRes.json()) as { state?: string; uri?: string };
      fileState = checkJson.state || fileState;
      if (checkJson.uri) fileUri = checkJson.uri;
    }
  }

  if (fileState !== 'ACTIVE') {
    throw new Error(`Gemini media processing state: ${fileState}`);
  }

  params.onStatus?.(
    params.detectVoiceContext !== false
      ? 'Gemini កំពុងវិភាគវីដេអូ + Text Command និងបំប្លែងជា SRT...'
      : 'Gemini កំពុងបំប្លែងវីដេអូទៅជាអត្ថបទ SRT...'
  );
  const prompt = buildTranscribeContextPrompt({
    videoFileName: displayName,
    durationSec: params.videoContext?.durationSec,
    width: params.videoContext?.width,
    height: params.videoContext?.height,
    detectVoiceContext: params.detectVoiceContext !== false,
  });

  const genRes = await fetch(
    `${GEMINI_BASE}/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(
        buildGeminiBoundGenerateBody({
          fileUri,
          mediaMimeType: effectiveMime,
          promptText: prompt,
          temperature: 0.2,
        })
      ),
    }
  );

  if (!genRes.ok) {
    const errText = await genRes.text();
    throw new Error(`Gemini STT failed (${genRes.status}): ${errText.slice(0, 200)}`);
  }

  const genJson = (await genRes.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const srt =
    genJson.candidates?.[0]?.content?.parts
      ?.map((p) => p.text || '')
      .join('\n')
      .trim() || '';

  fetch(`${GEMINI_BASE}/v1beta/${remoteName}?key=${encodeURIComponent(apiKey)}`, {
    method: 'DELETE',
  }).catch(() => {});

  return srt;
}

export async function transcribeAudioFile(params: {
  config: SttConfig;
  audioUri: string;
  videoUri?: string;
  fileName?: string;
  detectVoiceContext?: boolean;
  videoContext?: TranscribeVideoContext;
  onStatus?: (msg: string) => void;
}): Promise<string> {
  const apiKey = params.config.apiKey.trim();
  if (!apiKey) {
    throw new Error('NO_STT_KEY');
  }
  const provider = resolveSttProvider(params.config);
  if (provider === 'whisper') {
    return transcribeWithWhisper({
      apiKey,
      audioUri: params.audioUri,
      fileName: params.fileName,
      videoContext: params.videoContext,
      onStatus: params.onStatus,
    });
  }
  return transcribeWithGeminiAudio({
    apiKey,
    audioUri: params.audioUri,
    videoUri: params.videoUri,
    fileName: params.fileName,
    detectVoiceContext: params.detectVoiceContext,
    videoContext: params.videoContext,
    onStatus: params.onStatus,
  });
}
