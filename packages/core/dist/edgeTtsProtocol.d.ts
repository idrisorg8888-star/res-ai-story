export declare const EDGE_TTS_BASE_URL = "speech.platform.bing.com/consumer/speech/synthesize/readaloud";
export declare const TRUSTED_CLIENT_TOKEN = "6A5AA1D4EAFF4E9FB37E23D68491D6F4";
export declare const CHROMIUM_FULL_VERSION = "143.0.3650.75";
export declare const CHROMIUM_MAJOR_VERSION = "143";
export declare const SEC_MS_GEC_VERSION = "2-143.0.3650.75";
export declare const EDGE_TTS_WSS_HEADERS: Record<string, string>;
export declare function generateSecMsGecV2(unixTimestampSeconds?: number, clockSkewSeconds?: number): string;
export declare function generateMuid(): string;
export declare function generateConnectionId(): string;
export declare function buildEdgeTtsWsUrl(connectionId: string, secMsGec: string): string;
export declare function escapeXml(text: string): string;
export declare function buildSpeechConfigMessage(timestampStr: string): string;
export declare function buildSsmlMessage(params: {
    requestId: string;
    timestampStr: string;
    voice: string;
    rate: string;
    text: string;
}): string;
export declare function formatEdgeTimestamp(date?: Date): string;
export declare function parseBinaryAudioFrame(frame: Uint8Array): {
    path: string;
    audio: Uint8Array;
} | null;
