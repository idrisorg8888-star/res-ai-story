import {
  AUDIO_PRESERVATION_DEFAULTS,
  type LipSyncAlignedCuePlan,
  buildPreservedAudioFilterChain,
} from './syncPipeline';

export interface MixCueAudioSpec {
  wavPath: string;
  startMs: number;
  maxEndMs: number;
  speedFactor?: number;
}

export interface BlurRegionSpec {
  xPct: number;
  yPct: number;
  wPct: number;
  hPct: number;
}

export function buildExtractWavArgs(
  videoPath: string,
  outWavPath: string,
  sampleRate = AUDIO_PRESERVATION_DEFAULTS.sampleRate
): string[] {
  return [
    '-y',
    '-i', videoPath,
    '-vn',
    '-acodec', 'pcm_s16le',
    '-ar', String(sampleRate),
    '-ac', '2',
    outWavPath,
  ];
}

export function buildCueToWavArgs(params: {
  inputAudioPath: string;
  outWavPath: string;
  speedFactor?: number;
  maxDurationSec: number;
  sampleRate?: number;
  preserveAudio?: boolean;
}): string[] {
  const sr = params.sampleRate ?? AUDIO_PRESERVATION_DEFAULTS.sampleRate;
  const preserve = params.preserveAudio !== false;
  const args = ['-y', '-i', params.inputAudioPath];

  if (preserve) {
    const chain = buildPreservedAudioFilterChain({
      speedFactor: params.speedFactor ?? 1.0,
      maxDurationSec: params.maxDurationSec,
      sampleRate: sr,
    });
    args.push('-af', chain);
  }

  args.push(
    '-t', params.maxDurationSec.toFixed(3),
    '-acodec', 'pcm_s16le',
    '-ar', String(sr),
    '-ac', '2',
    params.outWavPath
  );
  return args;
}

/**
 * Builds an FFmpeg filter_complex command to place all dubbed cue WAVs at their exact
 * timestamps onto a silent timeline and optionally mix ducked original audio (on-device BGM),
 * using 48kHz Audio Stream Preservation (aresample async, alimiter, 256k AAC, large muxing queue).
 */
export function buildMasterDubMuxArgs(params: {
  videoPath: string;
  cues: MixCueAudioSpec[];
  outVideoPath: string;
  totalDurationSec: number;
  keepOriginalBgm: boolean;
  removeOriginalVocals?: boolean;
  bgmVolume: number;
  hasOriginalAudio: boolean;
  lipSyncPlans?: LipSyncAlignedCuePlan[];
  blurRegions?: BlurRegionSpec[];
  videoWidth?: number;
  videoHeight?: number;
  videoCodecArgs?: string[];
}): string[] {
  const sr = AUDIO_PRESERVATION_DEFAULTS.sampleRate;
  const args: string[] = ['-y', '-i', params.videoPath];
  for (const cue of params.cues) {
    args.push('-i', cue.wavPath);
  }

  const filterParts: string[] = [];
  const delayedLabels: string[] = [];

  params.cues.forEach((cue, idx) => {
    const inputIdx = idx + 1;
    const delayMs = Math.max(0, Math.round(cue.startMs));
    const label = `c${idx}`;
    filterParts.push(`[${inputIdx}:a]adelay=${delayMs}|${delayMs},aresample=${sr}:async=1:first_pts=0[${label}]`);
    delayedLabels.push(`[${label}]`);
  });

  if (delayedLabels.length === 0) {
    return [
      '-y',
      '-i', params.videoPath,
      '-c:v', 'copy',
      '-c:a', 'aac',
      '-b:a', `${AUDIO_PRESERVATION_DEFAULTS.bitrateKbps}k`,
      '-ar', String(sr),
      params.outVideoPath,
    ];
  }

  if (delayedLabels.length === 1) {
    filterParts.push(`${delayedLabels[0]}anull[voice]`);
  } else {
    filterParts.push(
      `${delayedLabels.join('')}amix=inputs=${delayedLabels.length}:duration=longest:dropout_transition=0:normalize=0[voice]`
    );
  }

  const vol = Math.max(0, Math.min(1.0, params.bgmVolume));
  if (params.keepOriginalBgm && params.hasOriginalAudio && vol > 0.01) {
    const removeVocals = params.removeOriginalVocals !== false;
    if (removeVocals) {
      filterParts.push(
        `[0:a]aformat=channel_layouts=stereo,pan=stereo|c0=c0-c1|c1=c1-c0,highpass=f=110,aresample=${sr}:async=1:first_pts=0,volume=${vol.toFixed(2)}[bgm]`
      );
    } else {
      filterParts.push(
        `[0:a]aformat=channel_layouts=stereo,aresample=${sr}:async=1:first_pts=0,volume=${vol.toFixed(2)}[bgm]`
      );
    }
    filterParts.push(
      `[bgm][voice]amix=inputs=2:duration=first:dropout_transition=0:normalize=0,alimiter=limit=${AUDIO_PRESERVATION_DEFAULTS.limiterCeiling}:attack=5:release=50[aout]`
    );
  } else {
    filterParts.push(
      `[voice]apad=whole_dur=${Math.max(1, params.totalDurationSec).toFixed(3)},alimiter=limit=${AUDIO_PRESERVATION_DEFAULTS.limiterCeiling}:attack=5:release=50[aout]`
    );
  }

  const blurs = (params.blurRegions || []).filter((b) => b.wPct > 0.01 && b.hPct > 0.01);
  const vw = Math.max(64, params.videoWidth || 1080);
  const vh = Math.max(64, params.videoHeight || 1920);
  let videoMap = '0:v:0';
  let videoCodecArgs = ['-c:v', 'copy'];

  if (blurs.length > 0) {
    let prevLabel = '0:v';
    blurs.forEach((b, idx) => {
      const bx = Math.max(0, Math.min(vw - 8, Math.round(b.xPct * vw)));
      const by = Math.max(0, Math.min(vh - 8, Math.round(b.yPct * vh)));
      const bw = Math.max(16, Math.min(vw - bx, Math.round(b.wPct * vw)));
      const bh = Math.max(16, Math.min(vh - by, Math.round(b.hPct * vh)));
      const baseLbl = `vbase${idx}`;
      const srcLbl = `vsrc${idx}`;
      const blurLbl = `vblur${idx}`;
      const outLbl = idx === blurs.length - 1 ? 'vout' : `vmix${idx}`;
      filterParts.push(`[${prevLabel}]split=2[${baseLbl}][${srcLbl}]`);
      filterParts.push(`[${srcLbl}]crop=${bw}:${bh}:${bx}:${by},boxblur=14:2[${blurLbl}]`);
      filterParts.push(`[${baseLbl}][${blurLbl}]overlay=${bx}:${by}[${outLbl}]`);
      prevLabel = outLbl;
    });
    videoMap = '[vout]';
    videoCodecArgs = params.videoCodecArgs ?? ['-c:v', 'mpeg4', '-q:v', '2'];
  }

  args.push(
    '-filter_complex', filterParts.join(';'),
    '-map', videoMap,
    '-map', '[aout]',
    ...videoCodecArgs,
    '-c:a', 'aac',
    '-b:a', `${AUDIO_PRESERVATION_DEFAULTS.bitrateKbps}k`,
    '-ar', String(sr),
    '-ac', '2',
    '-max_muxing_queue_size', String(AUDIO_PRESERVATION_DEFAULTS.muxingQueueSize),
    '-movflags', '+faststart',
    '-shortest',
    params.outVideoPath
  );

  return args;
}

export function buildSplitChunkArgs(params: {
  videoPath: string;
  startSec: number;
  durationSec: number;
  outPath: string;
}): string[] {
  return [
    '-y',
    '-ss', params.startSec.toFixed(3),
    '-i', params.videoPath,
    '-t', params.durationSec.toFixed(3),
    '-c:v', 'libx264',
    '-preset', 'veryfast',
    '-crf', '20',
    '-pix_fmt', 'yuv420p',
    '-c:a', 'aac',
    '-b:a', '160k',
    '-movflags', '+faststart',
    params.outPath,
  ];
}

export function buildMergeConcatArgs(concatListPath: string, outPath: string): string[] {
  return [
    '-y',
    '-f', 'concat',
    '-safe', '0',
    '-i', concatListPath,
    '-c', 'copy',
    '-movflags', '+faststart',
    outPath,
  ];
}
