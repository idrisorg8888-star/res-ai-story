export declare const VOICE_MALE = "km-KH-PisethNeural";
export declare const VOICE_FEMALE = "km-KH-SreymomNeural";
export type SpeakerGender = 'male' | 'female';
export interface SrtCue {
    index: number;
    startMs: number;
    endMs: number;
    gender: SpeakerGender;
    speaker: string;
    voice: string;
    text: string;
}
export interface AlignedDialogueRow {
    cue: SrtCue;
    voice: string;
    originalText: string;
    translatedText: string;
    hasTranslation: boolean;
}
/**
 * Removes mixed foreign scripts, Pinyin tone marks, HTML tags, and stray Latin words
 * inside Khmer translation lines so translated dialogue remains pure and clean.
 */
export declare function cleanMixedScriptTranslation(rawText: string): string;
export declare function normalizeFullwidth(str: string): string;
export declare function stripCitations(str: string): string;
export declare function parseTimestampMs(raw: string): number;
export declare function formatTimestampSrt(ms: number): string;
export declare function parseSrt(rawInput: string): SrtCue[];
/**
 * Parses original source-language SRT transcripts (Chinese, Korean, Thai, English, etc.)
 * without stripping original foreign characters, for aligned Transcript <-> Translate display.
 */
export declare function parseRawTranscriptCues(rawInput: string): SrtCue[];
export declare function findActiveCueAtMs(cues: SrtCue[], currentMs: number): SrtCue | null;
export declare function exportCuesToSrt(cues: SrtCue[], includeSpeakerTag?: boolean): string;
/**
 * Aligns original Transcript cues with clean translated cues row-by-row using exact index
 * or timestamp overlap, preserving speaker identity across both columns.
 */
export declare function alignTranscriptAndTranslation(transcriptRawSrt: string, resolvedTranslatedCues: Array<{
    cue: SrtCue;
    voice: string;
}>): AlignedDialogueRow[];
