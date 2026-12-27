import type { SpeakerGender, SrtCue } from './srt';
export declare const AUDIO_PRESERVATION_DEFAULTS: {
    readonly sampleRate: 48000;
    readonly bitrateKbps: 256;
    readonly maxAtempoStep: 1.32;
    readonly fadeMs: 8;
    readonly limiterCeiling: 0.96;
    readonly muxingQueueSize: 4096;
};
export declare const GEMINI_CONTEXT_STT_PROMPT: string;
/**
 * Builds a Context-Bound STT prompt linking the source video metadata directly
 * into the AI transcription request so responses retain full media context.
 */
export declare function buildTranscribeContextPrompt(params?: {
    videoFileName?: string;
    durationSec?: number;
    width?: number;
    height?: number;
    detectVoiceContext?: boolean;
}): string;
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
export declare function analyzeDialogueContext(cues: SrtCue[]): DialogueContextAnalysis;
/**
 * Extracts active speech / mouth-motion windows from FFmpeg `silencedetect` stderr logs.
 */
export declare function parseFfmpegSpeechActivityLog(stderr: string, totalDurationMs: number): SpeechActivityWindow[];
/**
 * Computes a Lip-Sync & Speech Synchronization timeline plan:
 * - Anchors each cue tightly to the overlapping original mouth/speech-active window.
 * - Balances audio WSOLA time-stretch with optional micro video setpts retiming when extreme speed deltas occur.
 */
export declare function computeLipSyncPlan(params: {
    cues: SrtCue[];
    speechWindows?: SpeechActivityWindow[];
    videoDurationMs?: number;
    rawDubDurationsMs?: Record<number, number>;
    enableLipSync?: boolean;
    gapMs?: number;
    maxAudioSpeed?: number;
    maxVideoStretch?: number;
}): LipSyncAlignedCuePlan[];
/**
 * Generates smooth cascaded FFmpeg `atempo` filters (step <= 1.32) to preserve vocal
 * formants and prevent metallic clipping at fast speaking speeds.
 */
export declare function buildPreservedAtempoSteps(speedFactor: number, maxStep?: number): string[];
/**
 * Builds an FFmpeg audio filter chain optimized for Audio Stream Preservation:
 * 32-bit float processing -> micro-stepped atempo -> soft fade edges -> 48kHz async resample -> limiter.
 */
export declare function buildPreservedAudioFilterChain(params: {
    speedFactor?: number;
    maxDurationSec?: number;
    sampleRate?: number;
    fadeMs?: number;
}): string;
