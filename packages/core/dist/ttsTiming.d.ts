import type { SrtCue } from './srt';
export declare const GAP_MS = 80;
export declare function sanitizeTtsText(text: string, strict?: boolean): string;
export declare function isPronounceable(text: string): boolean;
export declare function computeCueAvailableMs(cue: SrtCue, nextCue: SrtCue | undefined, totalDurationMs: number): number;
export declare function estimateInitialRatePct(text: string, availableMs: number): number;
export declare function formatRate(pct: number): string;
export declare function buildAtempoChain(speedFactor: number): string[];
