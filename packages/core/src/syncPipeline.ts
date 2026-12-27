import type { SpeakerGender, SrtCue } from './srt';

export const AUDIO_PRESERVATION_DEFAULTS = {
  sampleRate: 48000,
  bitrateKbps: 256,
  maxAtempoStep: 1.32,
  fadeMs: 8,
  limiterCeiling: 0.96,
  muxingQueueSize: 4096,
} as const;

export const GEMINI_CONTEXT_STT_PROMPT =
  'Transcribe all spoken dialogue in this media accurately in its EXACT ORIGINAL SPOKEN LANGUAGE (do NOT translate into Khmer or any other language) into standard SRT subtitle format with exact timestamps (HH:MM:SS,mmm --> HH:MM:SS,mmm). ' +
  'Perform Automatic Story Character Detection: analyze the video and dialogue to discover all characters in this specific story, and prefix every subtitle line with the speaking character name or story role derived naturally from the story in parentheses (do NOT use generic fixed prompt tags unless the character has no discernible name or role). ' +
  'Align start/end timestamps tightly to actual mouth speech onset and offset so dubbed speech stays lip-synced. Output ONLY raw SRT subtitles in the original spoken language.';

/**
 * Builds a Context-Bound STT prompt linking the source video metadata directly
 * into the AI transcription request so responses retain full media context.
 */
export function buildTranscribeContextPrompt(params?: {
  videoFileName?: string;
  durationSec?: number;
  width?: number;
  height?: number;
  detectVoiceContext?: boolean;
}): string {
  const base =
    params?.detectVoiceContext !== false
      ? GEMINI_CONTEXT_STT_PROMPT
      : 'Transcribe all spoken dialogue in this media accurately in its EXACT ORIGINAL SPOKEN LANGUAGE (do NOT translate) into standard SRT subtitle format with exact timestamps (HH:MM:SS,mmm --> HH:MM:SS,mmm). Output ONLY raw SRT subtitles.';

  const ctxParts: string[] = [];
  if (params?.videoFileName) ctxParts.push(`File: ${params.videoFileName}`);
  if (params?.durationSec && params.durationSec > 0) {
    ctxParts.push(`Duration: ${params.durationSec.toFixed(1)}s`);
  }
  if (params?.width && params?.height) {
    ctxParts.push(`Resolution: ${params.width}x${params.height}`);
  }

  return ctxParts.length > 0
    ? `[Bound Video Context: ${ctxParts.join(' | ')}]\n${base}`
    : base;
}

export interface SpeechActivityWindow {
  startMs: number;
  endMs: number;
  peakMs?: number;
  confidence?: number;
}

export interface SpeakerContextProfile {
  speaker: string;
  gender: SpeakerGender;
  cueCount: number;
  totalChars: number;
  avgCharsPerSec: number;
}

export type DialogueSceneType = 'single_speaker' | 'dialogue' | 'fast_action' | 'empty';

export interface DialogueContextAnalysis {
  totalCues: number;
  sceneType: DialogueSceneType;
  speakers: SpeakerContextProfile[];
  fastPacedCueIndices: number[];
  summary: string;
}

export interface LipSyncAlignedCuePlan {
  cueIndex: number;
  targetStartMs: number;
  targetEndMs: number;
  availableMs: number;
  alignedToMouthWindow: boolean;
  rawDubDurationMs: number;
  audioTempoFactor: number;
  videoTempoFactor: number;
}

/**
 * Summarizes detected speakers, speech velocity, and conversational context across SRT cues.
 */
export function analyzeDialogueContext(cues: SrtCue[]): DialogueContextAnalysis {
  if (!cues || cues.length === 0) {
    return {
      totalCues: 0,
      sceneType: 'empty',
      speakers: [],
      fastPacedCueIndices: [],
      summary: 'មិនទាន់មានទិន្នន័យសន្ទនា',
    };
  }

  const bySpeaker = new Map<
    string,
    { speaker: string; gender: SpeakerGender; cueCount: number; totalChars: number; totalDurMs: number }
  >();
  const fastPacedCueIndices: number[] = [];

  for (const cue of cues) {
    const durMs = Math.max(250, cue.endMs - cue.startMs);
    const charLen = cue.text.replace(/\s+/g, '').length;
    const cps = charLen / (durMs / 1000);
    if (cps >= 14.5) {
      fastPacedCueIndices.push(cue.index);
    }

    const existing = bySpeaker.get(cue.speaker);
    if (existing) {
      existing.cueCount += 1;
      existing.totalChars += charLen;
      existing.totalDurMs += durMs;
    } else {
      bySpeaker.set(cue.speaker, {
        speaker: cue.speaker,
        gender: cue.gender,
        cueCount: 1,
        totalChars: charLen,
        totalDurMs: durMs,
      });
    }
  }

  const speakers: SpeakerContextProfile[] = Array.from(bySpeaker.values()).map((s) => ({
    speaker: s.speaker,
    gender: s.gender,
    cueCount: s.cueCount,
    totalChars: s.totalChars,
    avgCharsPerSec: Number((s.totalChars / Math.max(0.25, s.totalDurMs / 1000)).toFixed(2)),
  }));

  let sceneType: DialogueSceneType = 'single_speaker';
  if (fastPacedCueIndices.length >= Math.max(2, Math.ceil(cues.length * 0.35))) {
    sceneType = 'fast_action';
  } else if (speakers.length >= 2) {
    sceneType = 'dialogue';
  }

  const speakerNames = speakers.map((s) => `${s.speaker}(${s.cueCount})`).join(', ');
  const summary = `តួអង្គ ${speakers.length}: ${speakerNames} • ឃ្លាលឿន ${fastPacedCueIndices.length}/${cues.length}`;

  return {
    totalCues: cues.length,
    sceneType,
    speakers,
    fastPacedCueIndices,
    summary,
  };
}

/**
 * Extracts active speech / mouth-motion windows from FFmpeg `silencedetect` stderr logs.
 */
export function parseFfmpegSpeechActivityLog(
  stderr: string,
  totalDurationMs: number
): SpeechActivityWindow[] {
  const safeTotal = Math.max(0, Math.round(totalDurationMs));
  if (!stderr || safeTotal <= 0) {
    return safeTotal > 0 ? [{ startMs: 0, endMs: safeTotal, peakMs: Math.round(safeTotal / 2), confidence: 0.5 }] : [];
  }

  const silenceSpans: Array<{ startMs: number; endMs: number }> = [];
  let pendingStartMs: number | null = null;

  for (const rawLine of stderr.split(/\r?\n/)) {
    const startMatch = rawLine.match(/silence_start:\s*([0-9]+(?:\.[0-9]+)?)/);
    if (startMatch) {
      pendingStartMs = Math.round(parseFloat(startMatch[1]) * 1000);
      continue;
    }
    const endMatch = rawLine.match(/silence_end:\s*([0-9]+(?:\.[0-9]+)?)/);
    if (endMatch) {
      const endMs = Math.round(parseFloat(endMatch[1]) * 1000);
      const startMs = pendingStartMs ?? 0;
      silenceSpans.push({ startMs: Math.max(0, startMs), endMs: Math.min(safeTotal, endMs) });
      pendingStartMs = null;
    }
  }

  if (pendingStartMs !== null && pendingStartMs < safeTotal) {
    silenceSpans.push({ startMs: pendingStartMs, endMs: safeTotal });
  }

  silenceSpans.sort((a, b) => a.startMs - b.startMs);

  const active: SpeechActivityWindow[] = [];
  let cursor = 0;
  for (const span of silenceSpans) {
    if (span.startMs - cursor >= 120) {
      active.push({
        startMs: cursor,
        endMs: span.startMs,
        peakMs: Math.round((cursor + span.startMs) / 2),
        confidence: 0.9,
      });
    }
    cursor = Math.max(cursor, span.endMs);
  }

  if (safeTotal - cursor >= 120) {
    active.push({
      startMs: cursor,
      endMs: safeTotal,
      peakMs: Math.round((cursor + safeTotal) / 2),
      confidence: 0.9,
    });
  }

  return active.length > 0
    ? active
    : [{ startMs: 0, endMs: safeTotal, peakMs: Math.round(safeTotal / 2), confidence: 0.4 }];
}

/**
 * Computes a Lip-Sync & Speech Synchronization timeline plan:
 * - Anchors each cue tightly to the overlapping original mouth/speech-active window.
 * - Balances audio WSOLA time-stretch with optional micro video setpts retiming when extreme speed deltas occur.
 */
export function computeLipSyncPlan(params: {
  cues: SrtCue[];
  speechWindows?: SpeechActivityWindow[];
  videoDurationMs?: number;
  rawDubDurationsMs?: Record<number, number>;
  enableLipSync?: boolean;
  gapMs?: number;
  maxAudioSpeed?: number;
  maxVideoStretch?: number;
}): LipSyncAlignedCuePlan[] {
  const cues = params.cues || [];
  if (cues.length === 0) return [];

  const gapMs = params.gapMs ?? 60;
  const enableLipSync = params.enableLipSync !== false;
  const maxAudioSpeed = params.maxAudioSpeed ?? 1.75;
  const maxVideoStretch = params.maxVideoStretch ?? 1.28;
  const windows = params.speechWindows || [];
  const totalDurMs = Math.max(
    params.videoDurationMs ?? 0,
    cues[cues.length - 1]?.endMs ?? 0
  );

  const plans: LipSyncAlignedCuePlan[] = [];
  let timelineCursorMs = 0;

  for (let i = 0; i < cues.length; i++) {
    const cue = cues[i];
    const nextCue = cues[i + 1];
    const hardSlotEnd = nextCue
      ? Math.max(cue.endMs, nextCue.startMs - gapMs)
      : totalDurMs > 0
        ? Math.max(cue.endMs, Math.min(totalDurMs, cue.endMs + 350))
        : cue.endMs + 350;

    let targetStartMs = Math.max(cue.startMs, timelineCursorMs);
    let targetEndMs = Math.max(targetStartMs + 350, hardSlotEnd);
    let alignedToMouthWindow = false;

    if (enableLipSync && windows.length > 0) {
      const overlapping = windows.filter(
        (w) => Math.min(w.endMs, cue.endMs + 120) - Math.max(w.startMs, cue.startMs - 120) >= 120
      );
      if (overlapping.length > 0) {
        const firstMouthStart = overlapping[0].startMs;
        const lastMouthEnd = overlapping[overlapping.length - 1].endMs;
        const snappedStart = Math.max(
          timelineCursorMs,
          cue.startMs,
          Math.min(cue.endMs - 250, firstMouthStart)
        );
        const snappedEnd = Math.max(
          snappedStart + 320,
          Math.min(hardSlotEnd, Math.max(cue.endMs, lastMouthEnd))
        );
        if (snappedEnd > snappedStart) {
          targetStartMs = snappedStart;
          targetEndMs = snappedEnd;
          alignedToMouthWindow = true;
        }
      }
    }

    const availableMs = Math.max(320, targetEndMs - targetStartMs);
    const rawDur = params.rawDubDurationsMs?.[cue.index] ?? availableMs;

    let audioTempoFactor = 1.0;
    let videoTempoFactor = 1.0;

    if (rawDur > availableMs * 1.02) {
      const neededRatio = rawDur / availableMs;
      if (enableLipSync && neededRatio > maxAudioSpeed * 0.92) {
        // Share extreme stretch with subtle visual mouth-retiming so neither lips nor voice lag
        const candidateVideoStretch = Math.min(maxVideoStretch, neededRatio / maxAudioSpeed);
        videoTempoFactor = Number(Math.max(1.0, candidateVideoStretch).toFixed(4));
        audioTempoFactor = Number(
          Math.min(maxAudioSpeed, neededRatio / videoTempoFactor).toFixed(4)
        );
      } else {
        audioTempoFactor = Number(Math.min(maxAudioSpeed, neededRatio).toFixed(4));
      }
    } else if (enableLipSync && rawDur > 250 && rawDur < availableMs * 0.72) {
      // Gently relax fast TTS toward natural mouth window width without muddy drag
      audioTempoFactor = Number(Math.max(0.84, rawDur / (availableMs * 0.85)).toFixed(4));
    }

    const effectiveDurMs = Math.min(
      availableMs * videoTempoFactor,
      Math.max(250, Math.round(rawDur / Math.max(0.5, audioTempoFactor)))
    );

    timelineCursorMs = targetStartMs + effectiveDurMs + gapMs;

    plans.push({
      cueIndex: cue.index,
      targetStartMs,
      targetEndMs,
      availableMs,
      alignedToMouthWindow,
      rawDubDurationMs: rawDur,
      audioTempoFactor,
      videoTempoFactor,
    });
  }

  return plans;
}

/**
 * Generates smooth cascaded FFmpeg `atempo` filters (step <= 1.32) to preserve vocal
 * formants and prevent metallic clipping at fast speaking speeds.
 */
export function buildPreservedAtempoSteps(
  speedFactor: number,
  maxStep: number = AUDIO_PRESERVATION_DEFAULTS.maxAtempoStep
): string[] {
  const safeMaxStep = Math.max(1.08, Math.min(1.8, maxStep));
  let remaining = Math.max(0.5, Math.min(3.0, speedFactor));
  const filters: string[] = [];

  if (Math.abs(remaining - 1.0) <= 0.015) {
    return filters;
  }

  if (remaining > 1.0) {
    const stages = Math.max(1, Math.ceil(Math.log(remaining) / Math.log(safeMaxStep)));
    const perStage = Math.pow(remaining, 1 / stages);
    for (let i = 0; i < stages; i++) {
      filters.push(`atempo=${perStage.toFixed(4)}`);
    }
    return filters;
  }

  const minStep = 1 / safeMaxStep;
  while (remaining < minStep) {
    filters.push(`atempo=${minStep.toFixed(4)}`);
    remaining /= minStep;
  }
  if (remaining < 0.985) {
    filters.push(`atempo=${remaining.toFixed(4)}`);
  }
  return filters;
}

/**
 * Builds an FFmpeg audio filter chain optimized for Audio Stream Preservation:
 * 32-bit float processing -> micro-stepped atempo -> soft fade edges -> 48kHz async resample -> limiter.
 */
export function buildPreservedAudioFilterChain(params: {
  speedFactor?: number;
  maxDurationSec?: number;
  sampleRate?: number;
  fadeMs?: number;
}): string {
  const sr = params.sampleRate ?? AUDIO_PRESERVATION_DEFAULTS.sampleRate;
  const fadeSec = Math.max(0.004, Math.min(0.025, (params.fadeMs ?? AUDIO_PRESERVATION_DEFAULTS.fadeMs) / 1000));
  const parts: string[] = ['aformat=sample_fmts=fltp:channel_layouts=stereo'];

  const tempoSteps = buildPreservedAtempoSteps(params.speedFactor ?? 1.0);
  parts.push(...tempoSteps);

  parts.push(`afade=t=in:st=0:d=${fadeSec.toFixed(3)}`);
  if (params.maxDurationSec && params.maxDurationSec > fadeSec * 4) {
    const outStart = Math.max(fadeSec, params.maxDurationSec - fadeSec);
    parts.push(`afade=t=out:st=${outStart.toFixed(3)}:d=${fadeSec.toFixed(3)}`);
  }

  parts.push(`aresample=${sr}:async=1:first_pts=0`);
  parts.push(`alimiter=limit=${AUDIO_PRESERVATION_DEFAULTS.limiterCeiling}`);
  return parts.join(',');
}
