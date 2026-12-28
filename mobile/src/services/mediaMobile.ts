import { Platform } from 'react-native';
import { Directory, File, Paths } from 'expo-file-system';
import type * as MunimFfmpegTypes from 'munim-ffmpeg';
import {
  AUDIO_PRESERVATION_DEFAULTS,
  AUTO_TRANSLATE_SRT_COMMAND,
  GAP_MS,
  type BlurRegionSpec,
  type LipSyncAlignedCuePlan,
  type MixCueAudioSpec,
  type SpeechActivityWindow,
  type SrtCue,
  type VideoFilterPreset,
  type VideoOverlaySpec,
  buildBundleManifest,
  buildCueToWavArgs,
  buildMasterDubMuxArgs,
  computeCueAvailableMs,
  computeLipSyncPlan,
  estimateInitialRatePct,
  formatRate,
  parseFfmpegSpeechActivityLog,
  parseSrt,
} from '@resaistory/core';
import type { CharacterMappingEntry, CueAudioState } from '../types/video';
import { getTempTtsDir, synthesizeSpeechToFile } from './edgeTtsMobile';

type MunimFfmpegModule = typeof MunimFfmpegTypes;

let cachedFfmpeg: MunimFfmpegModule | null | undefined;

function loadFfmpeg(): MunimFfmpegModule | null {
  if (cachedFfmpeg !== undefined) return cachedFfmpeg;
  if (Platform.OS === 'web') {
    cachedFfmpeg = null;
    return null;
  }
  try {
    // Check non-enforcing TurboModuleRegistry first so Expo Go never throws ModuleNotFoundError
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { TurboModuleRegistry } = require('react-native') as {
      TurboModuleRegistry?: { get?: (name: string) => unknown };
    };
    if (!TurboModuleRegistry?.get?.('NitroModules')) {
      cachedFfmpeg = null;
      return null;
    }
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    cachedFfmpeg = require('munim-ffmpeg') as MunimFfmpegModule;
  } catch {
    cachedFfmpeg = null;
  }
  return cachedFfmpeg;
}

function requireFfmpeg(): MunimFfmpegModule {
  const mod = loadFfmpeg();
  if (!mod) {
    throw new Error(
      'មុខងារ FFmpeg មិនដំណើរការក្នុង Expo Go ទេ។ សូម Build ជា Expo Development Build ឬ File .ipa ដើម្បីបញ្ចូលសំឡេងចូលវីដេអូ កាត់ និងតភ្ជាប់វីដេអូលើ iPhone។'
    );
  }
  return mod;
}

export interface ProbedVideoMeta {
  uri: string;
  fileName: string;
  durationSec: number;
  width: number;
  height: number;
  hasAudio: boolean;
}

export interface ResolvedCueSpec {
  cue: SrtCue;
  voice: string;
  rateOffsetPct: number;
  pregeneratedAudioUri?: string;
}

function getOutputDir(): Directory {
  const dir = new Directory(Paths.document, 'ResaistoryOutput');
  dir.create({ intermediates: true, idempotent: true });
  return dir;
}

function sanitizeName(name: string): string {
  return name.replace(/\.[^.]+$/, '').replace(/[^A-Za-z0-9_\-\u1780-\u17FF]+/g, '_') || 'video';
}

export function resolveCuesWithCharacters(params: {
  cues: SrtCue[];
  characterMap: Record<string, CharacterMappingEntry>;
  cueSpeakerOverrides?: Record<number, string>;
}): ResolvedCueSpec[] {
  return params.cues.map((cue) => {
    const activeSpeaker = params.cueSpeakerOverrides?.[cue.index] ?? cue.speaker;
    const mapped = params.characterMap[activeSpeaker];
    return {
      cue: { ...cue, speaker: activeSpeaker },
      voice: mapped?.voice ?? cue.voice,
      rateOffsetPct: mapped?.rateOffsetPct ?? 0,
    };
  });
}

export async function generateTtsAudioForScript(params: {
  resolvedCues: ResolvedCueSpec[];
  totalDurationMs?: number;
  onCueState: (cueIndex: number, state: CueAudioState) => void;
  onProgress?: (percent: number, stage: string) => void;
}): Promise<Record<number, CueAudioState>> {
  const { resolvedCues } = params;
  if (resolvedCues.length === 0) {
    throw new Error('មិនមានឃ្លា SRT ត្រឹមត្រូវសម្រាប់បង្កើតសំឡេងទេ');
  }

  const workDir = getTempTtsDir(`script_${Date.now()}`);
  workDir.create({ intermediates: true, idempotent: true });

  const results: Record<number, CueAudioState> = {};
  const totalMs = params.totalDurationMs ?? 0;
  let completedCount = 0;
  let nextIdx = 0;

  const runOneCue = async (i: number) => {
    const { cue, voice, rateOffsetPct } = resolvedCues[i];
    const nextCue = resolvedCues[i + 1]?.cue;
    const availableMs = computeCueAvailableMs(cue, nextCue, totalMs);
    const baseRatePct = estimateInitialRatePct(cue.text, availableMs);
    const finalRatePct = Math.max(0, Math.min(65, baseRatePct + rateOffsetPct));

    params.onCueState(cue.index, { status: 'generating' });

    try {
      const synthRes = await synthesizeSpeechToFile({
        text: cue.text,
        voice,
        rate: formatRate(finalRatePct),
        outFileName: `cue_${cue.index}.mp3`,
        workDir,
      });

      if (synthRes.skipped || !synthRes.file.exists) {
        const errState: CueAudioState = {
          status: 'error',
          error: 'ឃ្លានេះមិនមានអត្ថបទអាចអានបានទេ',
        };
        results[cue.index] = errState;
        params.onCueState(cue.index, errState);
      } else {
        const okState: CueAudioState = {
          status: 'done',
          audioUri: synthRes.file.uri,
        };
        results[cue.index] = okState;
        params.onCueState(cue.index, okState);
      }
    } catch (err) {
      const errState: CueAudioState = {
        status: 'error',
        error: err instanceof Error ? err.message : String(err),
      };
      results[cue.index] = errState;
      params.onCueState(cue.index, errState);
    }

    completedCount += 1;
    params.onProgress?.(
      Math.round((completedCount / resolvedCues.length) * 92),
      `កំពុងបង្កើតសំឡេង [${cue.speaker}] (${completedCount}/${resolvedCues.length})...`
    );
  };

  const workers = Array.from({ length: Math.min(2, resolvedCues.length) }, async (_, workerId) => {
    if (workerId > 0) await new Promise((r) => setTimeout(r, 90));
    while (true) {
      const i = nextIdx++;
      if (i >= resolvedCues.length) break;
      await runOneCue(i);
      await new Promise((r) => setTimeout(r, 60));
    }
  });
  await Promise.all(workers);

  // Automatic second pass for any cues that hit transient WebSocket errors
  const failedIndices = resolvedCues
    .map((item, idx) => ({ item, idx }))
    .filter(({ item }) => results[item.cue.index]?.status === 'error');

  if (failedIndices.length > 0 && failedIndices.length < resolvedCues.length) {
    await new Promise((r) => setTimeout(r, 1500));
    for (let j = 0; j < failedIndices.length; j++) {
      const { item } = failedIndices[j];
      const { cue, voice, rateOffsetPct } = item;
      const nextCue = resolvedCues[failedIndices[j].idx + 1]?.cue;
      const availableMs = computeCueAvailableMs(cue, nextCue, totalMs);
      const baseRatePct = estimateInitialRatePct(cue.text, availableMs);
      const finalRatePct = Math.max(0, Math.min(65, baseRatePct + rateOffsetPct));

      params.onCueState(cue.index, { status: 'generating' });
      params.onProgress?.(
        95,
        `កំពុងសាកល្បងបង្កើតឡើងវិញ [${cue.speaker}] (${j + 1}/${failedIndices.length})...`
      );
      try {
        const synthRes = await synthesizeSpeechToFile({
          text: cue.text,
          voice,
          rate: formatRate(finalRatePct),
          outFileName: `cue_${cue.index}.mp3`,
          workDir,
        });
        if (!synthRes.skipped && synthRes.file.exists) {
          const okState: CueAudioState = { status: 'done', audioUri: synthRes.file.uri };
          results[cue.index] = okState;
          params.onCueState(cue.index, okState);
        } else {
          const errState: CueAudioState = { status: 'error', error: 'ឃ្លានេះមិនមានអត្ថបទអាចអានបានទេ' };
          results[cue.index] = errState;
          params.onCueState(cue.index, errState);
        }
      } catch (err) {
        const errState: CueAudioState = {
          status: 'error',
          error: err instanceof Error ? err.message : String(err),
        };
        results[cue.index] = errState;
        params.onCueState(cue.index, errState);
      }
      if (j < failedIndices.length - 1) {
        await new Promise((r) => setTimeout(r, 350));
      }
    }
  }

  params.onProgress?.(100, 'បានបង្កើតសំឡេង (TTS) រួចរាល់!');
  return results;
}

export async function probeLocalVideo(uri: string, fallbackName?: string): Promise<ProbedVideoMeta> {
  const fileName = fallbackName || uri.split('/').pop() || 'video.mp4';
  const ffmpeg = loadFfmpeg();
  if (!ffmpeg) {
    return {
      uri,
      fileName,
      durationSec: 0,
      width: 0,
      height: 0,
      hasAudio: true,
    };
  }

  const plainPath = ffmpeg.normalizePath(uri);
  const info = await ffmpeg.getMediaInformation(plainPath);
  const vStream = ffmpeg.getVideoStream(info);
  const displaySize = vStream ? ffmpeg.getDisplaySize(vStream) : undefined;
  const hasAudio = (info.streams || []).some((s) => s.codec_type === 'audio');
  const durationSec = ffmpeg.getMediaDuration(info) ?? 0;

  return {
    uri,
    fileName,
    durationSec,
    width: displaySize?.width ?? vStream?.width ?? 0,
    height: displaySize?.height ?? vStream?.height ?? 0,
    hasAudio,
  };
}

export async function autoTranscodeVideo(params: {
  videoUri: string;
  fileName: string;
  onProgress?: (percent: number, stage: string) => void;
}): Promise<ProbedVideoMeta> {
  const ffmpeg = loadFfmpeg();
  const meta = await probeLocalVideo(params.videoUri, params.fileName);

  if (!ffmpeg) {
    // Web / Expo Go fallback: keep original / Blob URL ready for instant preview
    params.onProgress?.(100, 'រួចរាល់សម្រាប់ចាក់មើល');
    return meta;
  }

  // Preserve 100% original video quality on import (avoid lossy re-encode/downscale)
  params.onProgress?.(100, 'រក្សាគុណភាពដើម 100%');
  return meta;
}

const WEB_MAX_DECODE_AUDIO_BYTES = 45 * 1024 * 1024;

export async function extractAudioTrackForStt(params: {
  videoUri: string;
  baseName: string;
  fileSizeBytes?: number;
  onProgress?: (percent: number, stage: string) => void;
}): Promise<{ audioUri: string; fileName: string }> {
  const ffmpeg = loadFfmpeg();
  const safe = sanitizeName(params.baseName);

  // Native iOS / Android: extract compact 16kHz mono M4A audio track via munim-ffmpeg
  if (ffmpeg) {
    try {
      params.onProgress?.(25, 'កំពុងទាញយក Audio Track ពីវីដេអូ...');
      const outDir = new Directory(Paths.cache, 'stt_audio');
      outDir.create({ intermediates: true, idempotent: true });
      const outFile = new File(outDir, `${safe}_${Date.now()}.m4a`);
      await ffmpeg.extractAudio(ffmpeg.normalizePath(params.videoUri), ffmpeg.normalizePath(outFile.uri), {
        codec: 'aac',
        sampleRate: 16000,
        channels: 1,
        bitrateKbits: 64,
        onProgress: ({ fraction }) => {
          if (typeof fraction === 'number') {
            params.onProgress?.(Math.min(95, Math.round(fraction * 100)), 'កំពុងទាញយក Audio Track...');
          }
        },
      });
      params.onProgress?.(100, 'ទាញយក Audio Track រួចរាល់');
      return { audioUri: outFile.uri, fileName: outFile.name };
    } catch {
      // Fallback to direct video URI if munim-ffmpeg audio extraction fails on device
    }
  }

  // Web Browser: attempt in-browser AudioContext extraction to 16kHz mono WAV Blob for smaller videos;
  // for large videos (>= 45 MB), skip arrayBuffer/decodeAudioData and pass the streaming Blob URL directly.
  if (Platform.OS === 'web') {
    const isLargeWebVideo = (params.fileSizeBytes ?? 0) >= WEB_MAX_DECODE_AUDIO_BYTES;
    if (isLargeWebVideo) {
      params.onProgress?.(100, 'ប្រើ Stream Blob URL ផ្ទាល់ (Large Video)');
      return { audioUri: params.videoUri, fileName: `${safe}.mp4` };
    }
    try {
      const g = globalThis as unknown as {
        AudioContext?: new (opts?: { sampleRate?: number }) => {
          decodeAudioData: (buf: ArrayBuffer) => Promise<AudioBuffer>;
          close: () => Promise<void>;
        };
      };
      if (g.AudioContext) {
        params.onProgress?.(35, 'កំពុងទាញយក Audio Track លើ Browser...');
        const resp = await fetch(params.videoUri);
        const arrBuf = await resp.arrayBuffer();
        const ctx = new g.AudioContext({ sampleRate: 16000 });
        try {
          const decoded = await ctx.decodeAudioData(arrBuf);
          const ch0 = decoded.getChannelData(0);
          const wavBytes = encodeMonoPcm16Wav(ch0, decoded.sampleRate);
          const wavBlob = new Blob([new Uint8Array(wavBytes).buffer], { type: 'audio/wav' });
          const wavUrl = URL.createObjectURL(wavBlob);
          params.onProgress?.(100, 'ទាញយក Audio Track រួចរាល់');
          return { audioUri: wavUrl, fileName: `${safe}.wav` };
        } finally {
          ctx.close().catch(() => {});
        }
      }
    } catch {
      // Fallback to original video URI if browser cannot decode audio track directly
    }
  }

  params.onProgress?.(100, 'ប្រើ Audio ពីវីដេអូផ្ទាល់');
  return { audioUri: params.videoUri, fileName: `${safe}.mp4` };
}

function encodeMonoPcm16Wav(samples: Float32Array, sampleRate: number): Uint8Array {
  const dataBytes = samples.length * 2;
  const buf = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buf);
  const writeStr = (off: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataBytes, true);
  let offset = 44;
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    offset += 2;
  }
  return new Uint8Array(buf);
}

export async function saveTextPackageFiles(params: {
  baseName: string;
  txtContent: string;
  srtContent?: string;
}): Promise<{ txtUri: string; srtUri?: string }> {
  const outDir = getOutputDir();
  const safe = sanitizeName(params.baseName);

  const txtFile = new File(outDir, `${safe}.txt`);
  txtFile.create({ intermediates: true, overwrite: true });
  await txtFile.write('\uFEFF' + params.txtContent);

  let srtUri: string | undefined;
  if (params.srtContent && params.srtContent.trim()) {
    const srtFile = new File(outDir, `${safe}.srt`);
    srtFile.create({ intermediates: true, overwrite: true });
    await srtFile.write('\uFEFF' + params.srtContent);
    srtUri = srtFile.uri;
  }

  return { txtUri: txtFile.uri, srtUri };
}

export async function exportNativeBundlePackage(params: {
  baseName: string;
  videoUri?: string | null;
  videoFileName?: string;
  durationSec?: number;
  width?: number;
  height?: number;
  cueCount?: number;
  mode: string;
  txtContent: string;
  srtContent?: string;
}): Promise<{
  bundleDirUri: string;
  videoUri?: string;
  promptUri: string;
  srtUri?: string;
  manifestUri: string;
  fileUris: string[];
}> {
  const safe = sanitizeName(params.baseName);
  const stamp = Date.now();
  const bundleDir = new Directory(Paths.document, 'ResaistoryBundles', `${safe}_Bundle_${stamp}`);
  bundleDir.create({ intermediates: true, idempotent: true });

  const fileNames: string[] = [];
  const fileUris: string[] = [];

  const txtName = `${safe}_Prompt.txt`;
  const txtFile = new File(bundleDir, txtName);
  txtFile.create({ intermediates: true, overwrite: true });
  await txtFile.write('\uFEFF' + params.txtContent);
  fileNames.push(txtName);
  fileUris.push(txtFile.uri);

  let srtUri: string | undefined;
  if (params.srtContent && params.srtContent.trim()) {
    const srtName = `${safe}.srt`;
    const srtFile = new File(bundleDir, srtName);
    srtFile.create({ intermediates: true, overwrite: true });
    await srtFile.write('\uFEFF' + params.srtContent);
    fileNames.push(srtName);
    srtUri = srtFile.uri;
    fileUris.push(srtFile.uri);
  }

  const videoName = params.videoFileName || `${safe}.mp4`;
  let resolvedVideoUri: string | undefined;
  if (params.videoUri) {
    const srcVideo = new File(params.videoUri);
    if (srcVideo.exists) {
      const dstVideo = new File(bundleDir, videoName);
      await srcVideo.copy(dstVideo);
      fileNames.unshift(videoName);
      resolvedVideoUri = dstVideo.uri;
      fileUris.unshift(dstVideo.uri);
    } else {
      resolvedVideoUri = params.videoUri;
    }
  }

  const manifest = buildBundleManifest({
    mode: params.mode,
    videoFileName: videoName,
    durationSec: params.durationSec ?? 0,
    width: params.width ?? 0,
    height: params.height ?? 0,
    cueCount: params.cueCount ?? 0,
    promptCommand: AUTO_TRANSLATE_SRT_COMMAND,
    files: [...fileNames, 'bundle_manifest.json'],
  });
  const manifestJson = JSON.stringify(manifest, null, 2);
  const manifestFile = new File(bundleDir, 'bundle_manifest.json');
  manifestFile.create({ intermediates: true, overwrite: true });
  await manifestFile.write(manifestJson);

  // Avoid Archive Wrapping: return separate unarchived file URIs directly for Clipboard multi-type injection
  return {
    bundleDirUri: bundleDir.uri,
    videoUri: resolvedVideoUri,
    promptUri: txtFile.uri,
    srtUri,
    manifestUri: manifestFile.uri,
    fileUris,
  };
}

async function detectLocalSpeechActivityWindows(
  ffmpeg: MunimFfmpegModule,
  plainVideoPath: string,
  durationSec: number
): Promise<SpeechActivityWindow[]> {
  try {
    const res = await ffmpeg.execute([
      '-y',
      '-i', plainVideoPath,
      '-vn',
      '-af', 'highpass=f=120,lowpass=f=4200,silencedetect=noise=-34dB:d=0.14',
      '-f', 'null',
      '-',
    ]);
    const logs = String((res as { logs?: string; output?: string }).logs || (res as { output?: string }).output || '');
    return parseFfmpegSpeechActivityLog(logs, Math.round(durationSec * 1000));
  } catch {
    const totalMs = Math.round(durationSec * 1000);
    return totalMs > 0 ? [{ startMs: 0, endMs: totalMs, peakMs: Math.round(totalMs / 2), confidence: 0.4 }] : [];
  }
}

export async function runOnDeviceDubbing(params: {
  videoUri: string;
  videoLabel: string;
  srtText: string;
  resolvedCues?: ResolvedCueSpec[];
  cueAudioMap?: Record<number, CueAudioState>;
  keepBgm: boolean;
  removeVocals?: boolean;
  bgmVolume: number;
  enableLipSync?: boolean;
  preserveAudio?: boolean;
  blurRegions?: BlurRegionSpec[];
  blurStrength?: number;
  flipHorizontal?: boolean;
  videoFilter?: VideoFilterPreset;
  logoOverlay?: VideoOverlaySpec | null;
  onProgress: (percent: number, stage: string) => void;
}): Promise<{ outputUri: string; cueCount: number; skippedCount: number }> {
  const ffmpeg = requireFfmpeg();
  const enableLipSync = params.enableLipSync !== false;
  const preserveAudio = params.preserveAudio !== false;
  const parsedCues = parseSrt(params.srtText || '');
  const resolvedList: ResolvedCueSpec[] =
    params.resolvedCues && params.resolvedCues.length > 0
      ? params.resolvedCues
      : parsedCues.map((cue) => ({ cue, voice: cue.voice, rateOffsetPct: 0 }));

  const hasVideoEdits =
    (params.blurRegions && params.blurRegions.length > 0) ||
    Boolean(params.flipHorizontal) ||
    Boolean(params.videoFilter && params.videoFilter !== 'none') ||
    Boolean(params.logoOverlay?.imagePath);

  if (resolvedList.length === 0 && !hasVideoEdits) {
    throw new Error('INVALID_SRT');
  }

  const jobId = `dub_${Date.now()}`;
  const workDir = new Directory(Paths.cache, 'jobs', jobId);
  workDir.create({ intermediates: true, idempotent: true });

  try {
    params.onProgress(5, 'កំពុងវិភាគវីដេអូ & Lip-Sync Windows...');
    const meta = await probeLocalVideo(params.videoUri, params.videoLabel);
    const totalDurationMs = Math.round(meta.durationSec * 1000);
    const plainVideoPath = ffmpeg.normalizePath(params.videoUri);

    const speechWindows =
      enableLipSync && meta.hasAudio && resolvedList.length > 0
        ? await detectLocalSpeechActivityWindows(ffmpeg, plainVideoPath, meta.durationSec)
        : [];

    const synthRecords: Array<{
      cue: SrtCue;
      mp3Plain: string;
      rawDurMs: number;
    }> = [];
    const rawDurMap: Record<number, number> = {};
    let skippedCount = 0;

    for (let i = 0; i < resolvedList.length; i++) {
      const { cue, voice, rateOffsetPct } = resolvedList[i];
      const nextCue = resolvedList[i + 1]?.cue;
      const availableMs = computeCueAvailableMs(cue, nextCue, totalDurationMs);
      const initRatePct = Math.max(
        0,
        Math.min(65, estimateInitialRatePct(cue.text, availableMs) + rateOffsetPct)
      );

      const pct = 8 + Math.round(((i + 1) / resolvedList.length) * 48);
      params.onProgress(
        pct,
        `កំពុងបង្កើតសំឡេង [${cue.speaker}] (${i + 1}/${resolvedList.length})...`
      );

      const existingUri = params.cueAudioMap?.[cue.index]?.audioUri;
      let mp3File: File | null = null;
      if (existingUri) {
        const candidate = new File(existingUri);
        if (candidate.exists) {
          mp3File = candidate;
        }
      }

      if (!mp3File) {
        try {
          const synthRes = await synthesizeSpeechToFile({
            text: cue.text,
            voice,
            rate: formatRate(initRatePct),
            outFileName: `cue_${i + 1}.mp3`,
            workDir,
          });

          if (synthRes.skipped || !synthRes.file.exists) {
            skippedCount++;
            continue;
          }
          mp3File = synthRes.file;
        } catch {
          // Skip a single cue that failed TTS instead of aborting the entire video export
          skippedCount++;
          continue;
        }
      }

      const mp3Plain = ffmpeg.normalizePath(mp3File.uri);
      const mp3Info = await ffmpeg.getMediaInformation(mp3Plain);
      const rawDurSec = ffmpeg.getMediaDuration(mp3Info) ?? availableMs / 1000;
      const rawDurMs = Math.round(rawDurSec * 1000);
      rawDurMap[cue.index] = rawDurMs;
      synthRecords.push({ cue, mp3Plain, rawDurMs });
    }

    const lipSyncPlans: LipSyncAlignedCuePlan[] = computeLipSyncPlan({
      cues: synthRecords.map((r) => r.cue),
      speechWindows,
      videoDurationMs: totalDurationMs,
      rawDubDurationsMs: rawDurMap,
      enableLipSync,
      gapMs: GAP_MS,
      maxAudioSpeed: preserveAudio ? 1.85 : 1.5,
      maxVideoStretch: enableLipSync ? 1.22 : 1.0,
    });
    const planMap = new Map(lipSyncPlans.map((p) => [p.cueIndex, p]));

    const mixSpecs: MixCueAudioSpec[] = [];
    for (let i = 0; i < synthRecords.length; i++) {
      const rec = synthRecords[i];
      const plan = planMap.get(rec.cue.index);
      const speedFactor = plan?.audioTempoFactor ?? 1.0;
      const slotMs = plan?.availableMs ?? Math.max(400, rec.cue.endMs - rec.cue.startMs);
      const startMs = plan?.targetStartMs ?? rec.cue.startMs;

      const pct = 58 + Math.round(((i + 1) / synthRecords.length) * 18);
      params.onProgress(pct, `កំពុងតម្រឹម Lip-Sync & Audio Stream (${i + 1}/${synthRecords.length})...`);

      const wavFile = new File(workDir, `cue_${rec.cue.index}.wav`);
      const wavPlain = ffmpeg.normalizePath(wavFile.uri);
      const cueArgs = buildCueToWavArgs({
        inputAudioPath: rec.mp3Plain,
        outWavPath: wavPlain,
        speedFactor,
        maxDurationSec: Math.max(0.3, (slotMs - GAP_MS / 2) / 1000),
        sampleRate: AUDIO_PRESERVATION_DEFAULTS.sampleRate,
        preserveAudio,
      });

      const cueExec = await ffmpeg.execute(cueArgs);
      if (cueExec.returnCode !== 0 || !wavFile.exists) {
        skippedCount++;
        continue;
      }

      mixSpecs.push({
        wavPath: wavPlain,
        startMs,
        maxEndMs: startMs + slotMs,
        speedFactor,
      });
    }

    if (mixSpecs.length === 0 && !hasVideoEdits) {
      throw new Error('មិនអាចបង្កើតសំឡេងសម្រាប់ឃ្លាណាមួយបានទេ');
    }

    params.onProgress(78, 'កំពុងលាយសំឡេង (48kHz Audio Stream Preservation)...');

    // Batch-mix cues into a single master WAV when > 8 cues so Android/iOS FFmpeg never hits open-file limits
    let muxCues: MixCueAudioSpec[] = mixSpecs;
    if (mixSpecs.length > 8) {
      const sr = AUDIO_PRESERVATION_DEFAULTS.sampleRate;
      const batchWavs: string[] = [];
      for (let b = 0; b < mixSpecs.length; b += 8) {
        const chunk = mixSpecs.slice(b, b + 8);
        const batchFile = new File(workDir, `batch_${b}.wav`);
        const batchPlain = ffmpeg.normalizePath(batchFile.uri);
        const bArgs: string[] = ['-y'];
        const bFilters: string[] = [];
        const bLabels: string[] = [];
        chunk.forEach((c, idx) => {
          bArgs.push('-i', c.wavPath);
          const delayMs = Math.max(0, Math.round(c.startMs));
          const lbl = `b${idx}`;
          bFilters.push(`[${idx}:a]adelay=${delayMs}|${delayMs},aresample=${sr}:async=1:first_pts=0[${lbl}]`);
          bLabels.push(`[${lbl}]`);
        });
        if (bLabels.length === 1) {
          bFilters.push(`${bLabels[0]}anull[bout]`);
        } else {
          bFilters.push(`${bLabels.join('')}amix=inputs=${bLabels.length}:duration=longest:dropout_transition=0:normalize=0[bout]`);
        }
        bArgs.push('-filter_complex', bFilters.join(';'), '-map', '[bout]', '-acodec', 'pcm_s16le', '-ar', String(sr), '-ac', '2', batchPlain);
        const bRes = await ffmpeg.execute(bArgs);
        if (bRes.returnCode === 0 && batchFile.exists) {
          batchWavs.push(batchPlain);
        }
      }
      if (batchWavs.length === 1) {
        muxCues = [{ wavPath: batchWavs[0], startMs: 0, maxEndMs: totalDurationMs }];
      } else if (batchWavs.length > 1) {
        const masterFile = new File(workDir, 'voice_master.wav');
        const masterPlain = ffmpeg.normalizePath(masterFile.uri);
        const mArgs: string[] = ['-y'];
        const mInputs: string[] = [];
        batchWavs.forEach((w, idx) => {
          mArgs.push('-i', w);
          mInputs.push(`[${idx}:a]`);
        });
        mArgs.push(
          '-filter_complex',
          `${mInputs.join('')}amix=inputs=${batchWavs.length}:duration=longest:dropout_transition=0:normalize=0[mout]`,
          '-map',
          '[mout]',
          '-acodec',
          'pcm_s16le',
          '-ar',
          String(sr),
          '-ac',
          '2',
          masterPlain
        );
        const mRes = await ffmpeg.execute(mArgs);
        if (mRes.returnCode === 0 && masterFile.exists) {
          muxCues = [{ wavPath: masterPlain, startMs: 0, maxEndMs: totalDurationMs }];
        }
      }
    }

    const outDir = getOutputDir();
    const outName = `${sanitizeName(params.videoLabel)}_KhmerDub_${Date.now()}.mp4`;
    const outFile = new File(outDir, outName);
    const outPlain = ffmpeg.normalizePath(outFile.uri);

    const normalizedLogoOverlay = params.logoOverlay
      ? {
          ...params.logoOverlay,
          imagePath: params.logoOverlay.imagePath
            ? ffmpeg.normalizePath(params.logoOverlay.imagePath)
            : undefined,
        }
      : undefined;

    const hwVideoCodecArgs =
      Platform.OS === 'ios'
        ? ['-c:v', 'h264_videotoolbox', '-b:v', '10M', '-pix_fmt', 'yuv420p']
        : ['-c:v', 'h264_mediacodec', '-b:v', '10M', '-pix_fmt', 'yuv420p'];

    const muxArgs = buildMasterDubMuxArgs({
      videoPath: plainVideoPath,
      cues: muxCues,
      outVideoPath: outPlain,
      totalDurationSec: meta.durationSec,
      keepOriginalBgm: params.keepBgm,
      removeOriginalVocals: params.removeVocals !== false,
      bgmVolume: params.bgmVolume,
      hasOriginalAudio: meta.hasAudio,
      lipSyncPlans: enableLipSync ? lipSyncPlans : undefined,
      blurRegions: params.blurRegions,
      blurStrength: params.blurStrength,
      flipHorizontal: params.flipHorizontal,
      videoFilter: params.videoFilter,
      logoOverlay: normalizedLogoOverlay,
      videoWidth: meta.width,
      videoHeight: meta.height,
      videoCodecArgs: hwVideoCodecArgs,
    });

    const ffmpegLogs: string[] = [];
    let muxResult = await ffmpeg.execute(
      muxArgs,
      (log) => {
        if (log) {
          ffmpegLogs.push(log.trim());
          if (ffmpegLogs.length > 30) ffmpegLogs.shift();
        }
      },
      ffmpeg.trackProgress(meta.durationSec, ({ fraction }) => {
        if (typeof fraction === 'number') {
          const mapped = 78 + Math.round(fraction * 21);
          params.onProgress(Math.min(99, mapped), 'កំពុង Render វីដេអូសម្រេច...');
        }
      })
    );

    // Retry with software mpeg4 if hardware h264 encoder failed (preserving all Logo/Blur/Flip/Filter edits)
    if (muxResult.returnCode !== 0 || !outFile.exists) {
      const swArgs = buildMasterDubMuxArgs({
        videoPath: plainVideoPath,
        cues: muxCues,
        outVideoPath: outPlain,
        totalDurationSec: meta.durationSec,
        keepOriginalBgm: params.keepBgm,
        removeOriginalVocals: params.removeVocals !== false,
        bgmVolume: params.bgmVolume,
        hasOriginalAudio: meta.hasAudio,
        lipSyncPlans: enableLipSync ? lipSyncPlans : undefined,
        blurRegions: params.blurRegions,
        blurStrength: params.blurStrength,
        flipHorizontal: params.flipHorizontal,
        videoFilter: params.videoFilter,
        logoOverlay: normalizedLogoOverlay,
        videoWidth: meta.width,
        videoHeight: meta.height,
        videoCodecArgs: ['-c:v', 'mpeg4', '-q:v', '2'],
      });
      muxResult = await ffmpeg.execute(swArgs, (log) => {
        if (log) {
          ffmpegLogs.push(log.trim());
          if (ffmpegLogs.length > 30) ffmpegLogs.shift();
        }
      });
    }

    // Fallback safe mux if any optional filter (e.g. alimiter/aresample) is unsupported on device
    if (muxResult.returnCode !== 0 || !outFile.exists) {
      const safeArgs: string[] = ['-y', '-i', plainVideoPath];
      for (const c of muxCues) {
        safeArgs.push('-i', c.wavPath);
      }
      const safeFilters: string[] = [];
      const safeLabels: string[] = [];
      muxCues.forEach((c, idx) => {
        const delayMs = Math.max(0, Math.round(c.startMs));
        const lbl = `s${idx}`;
        safeFilters.push(`[${idx + 1}:a]adelay=${delayMs}|${delayMs}[${lbl}]`);
        safeLabels.push(`[${lbl}]`);
      });
      if (safeLabels.length === 1) {
        safeFilters.push(`${safeLabels[0]}anull[svoice]`);
      } else {
        safeFilters.push(
          `${safeLabels.join('')}amix=inputs=${safeLabels.length}:duration=longest:normalize=0[svoice]`
        );
      }
      const safeVol = Math.max(0, Math.min(1, params.bgmVolume));
      if (params.keepBgm && meta.hasAudio && safeVol > 0.01) {
        if (params.removeVocals !== false) {
          safeFilters.push(
            `[0:a]aformat=channel_layouts=stereo,pan=stereo|c0=c0-c1|c1=c1-c0,volume=${safeVol.toFixed(2)}[sbgm]`
          );
        } else {
          safeFilters.push(`[0:a]volume=${safeVol.toFixed(2)}[sbgm]`);
        }
        safeFilters.push(`[sbgm][svoice]amix=inputs=2:duration=first:normalize=0[saout]`);
      } else {
        safeFilters.push(`[svoice]anull[saout]`);
      }
      safeArgs.push(
        '-filter_complex',
        safeFilters.join(';'),
        '-map',
        '0:v:0',
        '-map',
        '[saout]',
        '-c:v',
        'copy',
        '-c:a',
        'aac',
        '-b:a',
        '192k',
        '-ac',
        '2',
        '-movflags',
        '+faststart',
        '-shortest',
        outPlain
      );
      muxResult = await ffmpeg.execute(safeArgs, (log) => {
        if (log) {
          ffmpegLogs.push(log.trim());
          if (ffmpegLogs.length > 30) ffmpegLogs.shift();
        }
      });
    }

    if (muxResult.returnCode !== 0 || !outFile.exists) {
      const tail = ffmpegLogs.slice(-4).join(' | ');
      throw new Error(`FFmpeg mux failed (code ${muxResult.returnCode})${tail ? `: ${tail}` : ''}`);
    }

    params.onProgress(100, 'រួចរាល់!');
    return {
      outputUri: outFile.uri,
      cueCount: mixSpecs.length,
      skippedCount,
    };
  } finally {
    try {
      workDir.delete();
    } catch {}
  }
}

export async function splitLocalVideo(params: {
  videoUri: string;
  baseName: string;
  chunkMinutes: number;
  onProgress: (percent: number, stage: string) => void;
}): Promise<ProbedVideoMeta[]> {
  const ffmpeg = requireFfmpeg();
  const meta = await probeLocalVideo(params.videoUri, params.baseName);
  const chunkSec = Math.max(15, params.chunkMinutes * 60);
  const totalSec = Math.max(1, meta.durationSec);
  const numChunks = Math.max(1, Math.ceil(totalSec / chunkSec));

  const outDir = getOutputDir();
  const plainIn = ffmpeg.normalizePath(params.videoUri);
  const safeBase = sanitizeName(params.baseName);
  const results: ProbedVideoMeta[] = [];

  for (let i = 0; i < numChunks; i++) {
    const startMs = Math.round(i * chunkSec * 1000);
    const endMs = Math.round(Math.min(totalSec, (i + 1) * chunkSec) * 1000);
    const outFile = new File(outDir, `${safeBase}_part${i + 1}_${Date.now()}.mp4`);
    const plainOut = ffmpeg.normalizePath(outFile.uri);

    params.onProgress(
      Math.round((i / numChunks) * 100),
      `កំពុងកាត់ភាគទី ${i + 1}/${numChunks}...`
    );

    await ffmpeg.trimVideo(plainIn, plainOut, {
      startMs,
      endMs,
      mode: 'accurate',
      hardware: 'prefer',
      onProgress: ({ fraction }) => {
        if (typeof fraction === 'number') {
          const overall = ((i + fraction) / numChunks) * 100;
          params.onProgress(Math.min(99, Math.round(overall)), `កំពុងកាត់ភាគទី ${i + 1}/${numChunks}...`);
        }
      },
    });

    const chunkMeta = await probeLocalVideo(outFile.uri, outFile.name);
    results.push(chunkMeta);
  }

  params.onProgress(100, 'កាត់វីដេអូរួចរាល់!');
  return results;
}

export async function mergeLocalVideos(params: {
  videoUris: string[];
  onProgress: (percent: number, stage: string) => void;
}): Promise<ProbedVideoMeta> {
  const ffmpeg = requireFfmpeg();
  if (params.videoUris.length < 2) {
    throw new Error('សូមជ្រើសរើសវីដេអូយ៉ាងតិច ២ ដើម្បីតភ្ជាប់');
  }

  const outDir = getOutputDir();
  const outFile = new File(outDir, `Resaistory_Merged_${Date.now()}.mp4`);
  const plainInputs = params.videoUris.map((u) => ffmpeg.normalizePath(u));
  const plainOut = ffmpeg.normalizePath(outFile.uri);

  params.onProgress(5, 'កំពុងតភ្ជាប់វីដេអូ...');
  await ffmpeg.concatVideos(plainInputs, plainOut, {
    mode: 'auto',
    hardware: 'prefer',
    onProgress: ({ fraction }) => {
      if (typeof fraction === 'number') {
        params.onProgress(Math.min(99, Math.round(fraction * 100)), 'កំពុងតភ្ជាប់វីដេអូ...');
      }
    },
  });

  params.onProgress(100, 'តភ្ជាប់វីដេអូរួចរាល់!');
  return probeLocalVideo(outFile.uri, outFile.name);
}
