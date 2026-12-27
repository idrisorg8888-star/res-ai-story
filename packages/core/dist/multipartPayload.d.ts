export declare function guessMediaMimeType(fileNameOrUri: string, fallback?: string): string;
export interface GeminiMultipartEnvelope {
    boundary: string;
    headers: Record<string, string>;
    preamble: string;
    epilogue: string;
}
/**
 * Constructs a RFC 2387 / Google Gemini `multipart/related` upload envelope
 * (`uploadType=multipart`) binding file metadata JSON with raw binary media data.
 */
export declare function buildGeminiMultipartUploadEnvelope(params: {
    displayName: string;
    mediaMimeType: string;
    boundary?: string;
}): GeminiMultipartEnvelope;
/**
 * Builds the `generateContent` JSON request body binding both the uploaded binary file URI
 * (`file_data`) and the text command prompt (`text`) so Gemini reads both together.
 */
export declare function buildGeminiBoundGenerateBody(params: {
    fileUri: string;
    mediaMimeType: string;
    promptText: string;
    temperature?: number;
}): {
    contents: Array<{
        role: 'user';
        parts: Array<{
            file_data: {
                mime_type: string;
                file_uri: string;
            };
        } | {
            text: string;
        }>;
    }>;
    generationConfig: {
        temperature: number;
    };
};
