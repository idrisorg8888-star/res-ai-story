import { Directory, File, Paths } from 'expo-file-system';
import {
  EDGE_TTS_WSS_HEADERS,
  buildEdgeTtsWsUrl,
  buildSpeechConfigMessage,
  buildSsmlMessage,
  formatEdgeTimestamp,
  generateConnectionId,
  generateMuid,
  generateSecMsGecV2,
  isPronounceable,
  parseBinaryAudioFrame,
  sanitizeTtsText,
} from '@resaistory/core';

export interface SynthSpeechParams {
  text: string;
  voice: string;
  rate: string;
  outFileName: string;
  workDir: Directory;
  retries?: number;
}

export interface SynthSpeechResult {
  file: File;
  skipped: boolean;
}

function concatUint8Arrays(chunks: Uint8Array[]): Uint8Array {
  let total = 0;
  for (const c of chunks) total += c.byteLength;
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.byteLength;
  }
  return out;
}

function synthOnceWs(text: string, voice: string, rate: string): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const connId = generateConnectionId();
    const requestId = generateConnectionId();
    const secMsGec = generateSecMsGecV2();
    const url = buildEdgeTtsWsUrl(connId, secMsGec);
    const headers = {
      ...EDGE_TTS_WSS_HEADERS,
      Cookie: `muid=${generateMuid()};`,
    };

    const audioChunks: Uint8Array[] = [];
    let settled = false;

    const ReactNativeWebSocket = WebSocket as unknown as {
      new (
        uri: string,
        protocols?: string | string[] | null,
        options?: { headers?: Record<string, string> }
      ): WebSocket;
    };

    const ws = new ReactNativeWebSocket(url, null, { headers });
    ws.binaryType = 'arraybuffer';

    const timeoutId = setTimeout(() => {
      if (!settled) {
        settled = true;
        try {
          ws.close();
        } catch {}
        reject(new Error('Edge-TTS WebSocket timeout'));
      }
    }, 25000);

    const finishOk = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timeoutId);
      try {
        ws.close();
      } catch {}
      resolve(concatUint8Arrays(audioChunks));
    };

    const finishErr = (err: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeoutId);
      try {
        ws.close();
      } catch {}
      reject(err);
    };

    ws.onopen = () => {
      const ts = formatEdgeTimestamp();
      ws.send(buildSpeechConfigMessage(ts));
      ws.send(
        buildSsmlMessage({
          requestId,
          timestampStr: ts,
          voice,
          rate,
          text,
        })
      );
    };

    ws.onmessage = (event) => {
      if (typeof event.data === 'string') {
        if (event.data.includes('Path:turn.end')) {
          finishOk();
        }
        return;
      }

      if (event.data instanceof ArrayBuffer) {
        const parsed = parseBinaryAudioFrame(new Uint8Array(event.data));
        if (parsed && parsed.path === 'audio' && parsed.audio.byteLength > 0) {
          audioChunks.push(parsed.audio);
        }
      }
    };

    ws.onerror = () => {
      finishErr(new Error('Edge-TTS WebSocket connection error'));
    };

    ws.onclose = (evt) => {
      if (!settled) {
        if (audioChunks.length > 0) {
          finishOk();
        } else {
          finishErr(new Error(`Edge-TTS WebSocket closed (${evt.code})`));
        }
      }
    };
  });
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

export async function synthesizeSpeechToFile(params: SynthSpeechParams): Promise<SynthSpeechResult> {
  const cleanText = sanitizeTtsText(params.text, false);
  const outFile = new File(params.workDir, params.outFileName);

  if (!cleanText || !isPronounceable(cleanText)) {
    return { file: outFile, skipped: true };
  }

  const strictText = sanitizeTtsText(params.text, true);
  const retries = params.retries ?? 6;
  const backoffs = [500, 1100, 1800, 2600, 3800, 5000];
  let lastError: Error | null = null;

  params.workDir.create({ intermediates: true, idempotent: true });

  for (let attempt = 0; attempt < retries; attempt++) {
    const useRate = attempt < 2 ? params.rate : '+0%';
    const useText = attempt < 2 ? cleanText : strictText || cleanText;
    if (!useText || !isPronounceable(useText)) {
      return { file: outFile, skipped: true };
    }

    try {
      const mp3Bytes = await synthOnceWs(useText, params.voice, useRate);
      if (mp3Bytes.byteLength > 200) {
        outFile.create({ intermediates: true, overwrite: true });
        await outFile.write(mp3Bytes);
        return { file: outFile, skipped: false };
      }
      lastError = new Error('Empty audio received from Edge-TTS');
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err));
    }

    await sleep(backoffs[Math.min(attempt, backoffs.length - 1)] + Math.random() * 200);
  }

  throw lastError ?? new Error('Edge-TTS synthesis failed');
}

export function getTempTtsDir(jobId: string): Directory {
  return new Directory(Paths.cache, 'tts', jobId);
}
