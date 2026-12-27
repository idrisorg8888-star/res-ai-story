import { type LipSyncAlignedCuePlan } from './syncPipeline';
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
export declare function buildExtractWavArgs(videoPath: string, outWavPath: string, sampleRate?: 48000): string[];
export declare function buildCueToWavArgs(params: {
    inputAudioPath: string;
    outWavPath: string;
    speedFactor?: number;
    maxDurationSec: number;
    sampleRate?: number;
    preserveAudio?: boolean;
}): string[];
/**
 * Builds an FFmpeg filter_complex command to place all dubbed cue WAVs at their exact
 * timestamps onto a silent timeline and optionally mix ducked original audio (on-device BGM),
 * using 48kHz Audio Stream Preservation (aresample async, alimiter, 256k AAC, large muxing queue).
 */
export declare function buildMasterDubMuxArgs(params: {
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
}): string[];
export declare function buildSplitChunkArgs(params: {
    videoPath: string;
    startSec: number;
    durationSec: number;
    outPath: string;
}): string[];
export declare function buildMergeConcatArgs(concatListPath: string, outPath: string): string[];
