"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.guessMediaMimeType = guessMediaMimeType;
exports.buildGeminiMultipartUploadEnvelope = buildGeminiMultipartUploadEnvelope;
exports.buildGeminiBoundGenerateBody = buildGeminiBoundGenerateBody;
function guessMediaMimeType(fileNameOrUri, fallback = 'video/mp4') {
    const clean = (fileNameOrUri || '').split('?')[0].split('#')[0].toLowerCase().trim();
    if (clean.endsWith('.mp4') || clean.endsWith('.m4v'))
        return 'video/mp4';
    if (clean.endsWith('.mov'))
        return 'video/quicktime';
    if (clean.endsWith('.webm'))
        return 'video/webm';
    if (clean.endsWith('.mkv'))
        return 'video/x-matroska';
    if (clean.endsWith('.avi'))
        return 'video/x-msvideo';
    if (clean.endsWith('.mpeg') || clean.endsWith('.mpg'))
        return 'video/mpeg';
    if (clean.endsWith('.3gp'))
        return 'video/3gpp';
    if (clean.endsWith('.flv'))
        return 'video/x-flv';
    if (clean.endsWith('.wmv'))
        return 'video/x-ms-wmv';
    if (clean.endsWith('.wav'))
        return 'audio/wav';
    if (clean.endsWith('.mp3'))
        return 'audio/mpeg';
    if (clean.endsWith('.m4a'))
        return 'audio/mp4';
    if (clean.endsWith('.aac'))
        return 'audio/aac';
    if (clean.endsWith('.ogg') || clean.endsWith('.opus'))
        return 'audio/ogg';
    return fallback;
}
/**
 * Constructs a RFC 2387 / Google Gemini `multipart/related` upload envelope
 * (`uploadType=multipart`) binding file metadata JSON with raw binary media data.
 */
function buildGeminiMultipartUploadEnvelope(params) {
    const boundary = params.boundary ||
        `resaistory_boundary_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
    const metadataJson = JSON.stringify({
        file: {
            display_name: params.displayName || 'media.mp4',
        },
    });
    const preamble = `--${boundary}\r\n` +
        `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
        `${metadataJson}\r\n` +
        `--${boundary}\r\n` +
        `Content-Type: ${params.mediaMimeType || 'application/octet-stream'}\r\n\r\n`;
    const epilogue = `\r\n--${boundary}--\r\n`;
    return {
        boundary,
        headers: {
            'X-Goog-Upload-Protocol': 'multipart',
            'Content-Type': `multipart/related; boundary=${boundary}`,
        },
        preamble,
        epilogue,
    };
}
/**
 * Builds the `generateContent` JSON request body binding both the uploaded binary file URI
 * (`file_data`) and the text command prompt (`text`) so Gemini reads both together.
 */
function buildGeminiBoundGenerateBody(params) {
    return {
        contents: [
            {
                role: 'user',
                parts: [
                    {
                        file_data: {
                            mime_type: params.mediaMimeType,
                            file_uri: params.fileUri,
                        },
                    },
                    {
                        text: params.promptText,
                    },
                ],
            },
        ],
        generationConfig: {
            temperature: params.temperature ?? 0.2,
        },
    };
}
