"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.GAP_MS = void 0;
exports.sanitizeTtsText = sanitizeTtsText;
exports.isPronounceable = isPronounceable;
exports.computeCueAvailableMs = computeCueAvailableMs;
exports.estimateInitialRatePct = estimateInitialRatePct;
exports.formatRate = formatRate;
exports.buildAtempoChain = buildAtempoChain;
exports.GAP_MS = 80;
const CTRL_RE = /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g;
const STRIP_NOISE_RE = /[*_`~#♪♫🎵🎶\u4e00-\u9fff\u3400-\u4dbf\u3000-\u303f]/g;
const PRONOUNCEABLE_RE = /[\u1780-\u17ffA-Za-z0-9]/;
const STRICT_KEEP_RE = /[^\u1780-\u17ffA-Za-z0-9\s]/g;
function sanitizeTtsText(text, strict = false) {
    let clean = String(text || '').replace(CTRL_RE, ' ').replace(STRIP_NOISE_RE, ' ');
    if (strict) {
        clean = clean.replace(STRICT_KEEP_RE, ' ');
    }
    return clean.replace(/\s+/g, ' ').trim();
}
function isPronounceable(text) {
    return PRONOUNCEABLE_RE.test(text);
}
function computeCueAvailableMs(cue, nextCue, totalDurationMs) {
    const cueWindowEnd = nextCue ? Math.max(cue.endMs, nextCue.startMs - exports.GAP_MS) : cue.endMs;
    const boundedEnd = totalDurationMs > 0 ? Math.min(cueWindowEnd, totalDurationMs) : cueWindowEnd;
    return Math.max(400, boundedEnd - cue.startMs);
}
function estimateInitialRatePct(text, availableMs) {
    const estNormalMs = Math.max(550, text.length * 76);
    if (estNormalMs <= availableMs * 0.92) {
        return 8;
    }
    const neededPct = Math.round(((estNormalMs / availableMs) - 1) * 100);
    return Math.max(12, Math.min(65, neededPct));
}
function formatRate(pct) {
    const rounded = Math.max(0, Math.min(65, Math.round(pct)));
    return `+${rounded}%`;
}
function buildAtempoChain(speedFactor) {
    const filters = [];
    let remaining = Math.max(1.0, Math.min(4.0, speedFactor));
    while (remaining > 2.0) {
        filters.push('atempo=2.0');
        remaining /= 2.0;
    }
    if (remaining > 1.005) {
        filters.push(`atempo=${remaining.toFixed(4)}`);
    }
    return filters;
}
