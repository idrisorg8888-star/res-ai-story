import { File, Paths } from 'expo-file-system';
import { type DubbingPromptMode, getPromptByMode } from '@resaistory/core';

const API_KEY_FILE = new File(Paths.document, 'gemini_api_key.txt');
const GEMINI_BASE = 'https://generativelanguage.googleapis.com';

export async function loadSavedGeminiKey(): Promise<string> {
  try {
    if (!API_KEY_FILE.exists) return '';
    return (await API_KEY_FILE.text()).trim();
  } catch {
    return '';
  }
}

export async function saveGeminiKey(key: string): Promise<void> {
  API_KEY_FILE.create({ intermediates: true, overwrite: true });
  await API_KEY_FILE.write(key.trim());
}

function guessMimeType(uri: string): string {
  const lower = uri.toLowerCase();
  if (lower.endsWith('.mov')) return 'video/quicktime';
  if (lower.endsWith('.mkv')) return 'video/x-matroska';
  if (lower.endsWith('.webm')) return 'video/webm';
  return 'video/mp4';
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

export async function translateVideoWithGemini(params: {
  apiKey: string;
  videoUri: string;
  displayName: string;
  mode: DubbingPromptMode;
  model?: string;
  onStatus?: (msg: string) => void;
}): Promise<string> {
  const apiKey = params.apiKey.trim();
  if (!apiKey) {
    throw new Error('សូមបញ្ចូល Gemini API Key ជាមុនសិន');
  }

  const videoFile = new File(params.videoUri);
  const fileInfo = videoFile.info();
  const numBytes = fileInfo.size ?? 0;
  if (!fileInfo.exists || numBytes <= 0) {
    throw new Error('រកមិនឃើញឯកសារវីដេអូលើទូរសព្ទទេ');
  }

  const mimeType = guessMimeType(params.videoUri);
  params.onStatus?.('កំពុង Upload វីដេអូទៅ Gemini...');

  // 1. Start resumable upload session
  const startRes = await fetch(
    `${GEMINI_BASE}/upload/v1beta/files?key=${encodeURIComponent(apiKey)}`,
    {
      method: 'POST',
      headers: {
        'X-Goog-Upload-Protocol': 'resumable',
        'X-Goog-Upload-Command': 'start',
        'X-Goog-Upload-Header-Content-Length': String(numBytes),
        'X-Goog-Upload-Header-Content-Type': mimeType,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ file: { display_name: params.displayName } }),
    }
  );

  if (!startRes.ok) {
    const errText = await startRes.text();
    throw new Error(`Gemini upload init failed (${startRes.status}): ${errText.slice(0, 200)}`);
  }

  const uploadUrl = startRes.headers.get('x-goog-upload-url');
  if (!uploadUrl) {
    throw new Error('Gemini upload URL missing in response headers');
  }

  // 2. Upload file bytes natively
  const bytes = await videoFile.bytes();
  const uploadRes = await fetch(uploadUrl, {
    method: 'PUT',
    headers: {
      'Content-Length': String(bytes.byteLength),
      'X-Goog-Upload-Offset': '0',
      'X-Goog-Upload-Command': 'upload, finalize',
    },
    body: bytes as unknown as BodyInit,
  });

  if (!uploadRes.ok) {
    const errText = await uploadRes.text();
    throw new Error(`Gemini upload failed (${uploadRes.status}): ${errText.slice(0, 200)}`);
  }

  const uploadedJson = (await uploadRes.json()) as {
    file?: { name?: string; uri?: string; state?: string; mimeType?: string };
  };
  const fileName = uploadedJson.file?.name;
  let fileUri = uploadedJson.file?.uri;
  let fileState = uploadedJson.file?.state || 'PROCESSING';

  if (!fileName || !fileUri) {
    throw new Error('Gemini did not return uploaded file metadata');
  }

  // 3. Poll until Gemini finishes processing video frames
  params.onStatus?.('Gemini កំពុងវិភាគវីដេអូ...');
  for (let attempt = 0; attempt < 45 && fileState === 'PROCESSING'; attempt++) {
    await sleep(2500);
    const checkRes = await fetch(
      `${GEMINI_BASE}/v1beta/${fileName}?key=${encodeURIComponent(apiKey)}`
    );
    if (checkRes.ok) {
      const checkJson = (await checkRes.json()) as { state?: string; uri?: string };
      fileState = checkJson.state || fileState;
      if (checkJson.uri) fileUri = checkJson.uri;
    }
  }

  if (fileState !== 'ACTIVE') {
    throw new Error(`Gemini file processing state: ${fileState}`);
  }

  // 4. Generate Khmer SRT
  params.onStatus?.('កំពុងសរសេរអត្ថបទសម្រាយរឿង (SRT)...');
  const model = params.model || 'gemini-2.5-flash';
  const prompt = getPromptByMode(params.mode);

  const genRes = await fetch(
    `${GEMINI_BASE}/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [
          {
            role: 'user',
            parts: [
              { file_data: { mime_type: mimeType, file_uri: fileUri } },
              { text: prompt },
            ],
          },
        ],
        generationConfig: {
          temperature: 0.4,
        },
      }),
    }
  );

  if (!genRes.ok) {
    const errText = await genRes.text();
    throw new Error(`Gemini generateContent failed (${genRes.status}): ${errText.slice(0, 220)}`);
  }

  const genJson = (await genRes.json()) as {
    candidates?: Array<{
      content?: { parts?: Array<{ text?: string }> };
    }>;
  };
  const srtOut =
    genJson.candidates?.[0]?.content?.parts
      ?.map((p) => p.text || '')
      .join('\n')
      .trim() || '';

  if (!srtOut) {
    throw new Error('Gemini មិនបានបង្កើតអត្ថបទ SRT ទេ');
  }

  // Clean up remote temporary file (best-effort)
  fetch(`${GEMINI_BASE}/v1beta/${fileName}?key=${encodeURIComponent(apiKey)}`, {
    method: 'DELETE',
  }).catch(() => {});

  return srtOut;
}
