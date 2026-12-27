"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.EDGE_TTS_WSS_HEADERS = exports.SEC_MS_GEC_VERSION = exports.CHROMIUM_MAJOR_VERSION = exports.CHROMIUM_FULL_VERSION = exports.TRUSTED_CLIENT_TOKEN = exports.EDGE_TTS_BASE_URL = void 0;
exports.generateSecMsGecV2 = generateSecMsGecV2;
exports.generateMuid = generateMuid;
exports.generateConnectionId = generateConnectionId;
exports.buildEdgeTtsWsUrl = buildEdgeTtsWsUrl;
exports.escapeXml = escapeXml;
exports.buildSpeechConfigMessage = buildSpeechConfigMessage;
exports.buildSsmlMessage = buildSsmlMessage;
exports.formatEdgeTimestamp = formatEdgeTimestamp;
exports.parseBinaryAudioFrame = parseBinaryAudioFrame;
exports.EDGE_TTS_BASE_URL = 'speech.platform.bing.com/consumer/speech/synthesize/readaloud';
exports.TRUSTED_CLIENT_TOKEN = '6A5AA1D4EAFF4E9FB37E23D68491D6F4';
exports.CHROMIUM_FULL_VERSION = '143.0.3650.75';
exports.CHROMIUM_MAJOR_VERSION = '143';
exports.SEC_MS_GEC_VERSION = `2-${exports.CHROMIUM_FULL_VERSION}`;
exports.EDGE_TTS_WSS_HEADERS = {
    Pragma: 'no-cache',
    'Cache-Control': 'no-cache',
    Origin: 'chrome-extension://jdiccldimpdaibmpdkjnbmckianbfold',
    'User-Agent': `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${exports.CHROMIUM_MAJOR_VERSION}.0.0.0 Safari/537.36 Edg/${exports.CHROMIUM_MAJOR_VERSION}.0.0.0`,
    'Accept-Language': 'en-US,en;q=0.9',
};
const WIN_EPOCH = 11644473600;
const S_TO_100NS = 1e7;
const SHA256_INITIAL = [
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
    0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
];
const SHA256_STATE = [
    0xfd9fbea2, 0x91243ce7, 0xbe499094, 0xcd2e1e0a,
    0x6c006f49, 0x04bd35ab, 0xfeb0a7e4, 0x03effbd2,
];
const SHA256_SCHEDULE = [
    0xeb24bf9e, 0x1558691f, 0xa0c09ee2, 0x0cfa32ba,
    0xa622ee8c, 0xd1dd9491, 0xc0dd25a0, 0xf9e70ab6,
    0xf0c31573, 0x7058ce4e, 0x7188e606, 0x00e5ab33,
    0xd258b060, 0x72766564,
];
const SHA256_ROUND_CONSTANTS = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
];
const SHA256_ADJUSTMENT = 0xc9dc06a7;
const SHA256_BLOCK_CONSTANTS = [
    ...SHA256_ROUND_CONSTANTS.slice(0, 14),
    SHA256_ADJUSTMENT,
    ...SHA256_ROUND_CONSTANTS.slice(15),
];
const SHA256_SIGMA0_ADJUSTMENT = 0x059c0b80;
const SHA256_SIGMA1_ADJUSTMENT = 0x000b92c0;
const CS64_COEFFICIENTS = [
    [0xe82e91b1, 0xb32700d0],
    [0x44de24c6, 0x88dff51d],
    [0x3beb65bc, 0x29514038],
    [0xc89c5933, 0xb328cbdf],
    [0x8d1ec211, 0xd405b4d5],
    [0x314ef5d5, 0x26e55f3c],
    [0xe92491b1, 0x607801c6],
    [0xf0a5b9d5, 0x82b2c1fb],
    [0x06064cf3, 0xfa51a3da],
    [0xda79fa60, 0x207cc464],
    [0xbed20560, 0x3c3c74f3],
    [0x89f9c9f8, 0xd2d14b61],
    [0x35fa38c6, 0xbb04a2c1],
    [0xcb49e3c6, 0xc5626167],
];
const CS64_FACTOR = 0x82893933;
const CS64_ADJUSTMENT0 = 0xf2f90b1a;
const CS64_ADJUSTMENT1 = 0x0b1a0000;
function rotr(value, bits) {
    return ((value >>> bits) | (value << (32 - bits))) >>> 0;
}
function rol16(value) {
    const v = value >>> 0;
    return (((v << 16) | (v >>> 16)) >>> 0);
}
function sigma0(v) {
    return (rotr(v, 7) ^ rotr(v, 18) ^ (v >>> 3)) >>> 0;
}
function sigma1(v) {
    return (rotr(v, 17) ^ rotr(v, 19) ^ (v >>> 10)) >>> 0;
}
function expandSha256Schedule(words, firstWord = 16) {
    for (let i = firstWord; i < 64; i++) {
        const x = words[i - 2];
        const y = words[i - 15];
        words[i] = (sigma1(x) + words[i - 7] + sigma0(y) + words[i - 16]) >>> 0;
    }
}
function sha256Rounds(state, words, firstRound = 0) {
    let [a, b, c, d, e, f, g, h] = state;
    const constants = firstRound === 14 ? SHA256_BLOCK_CONSTANTS : SHA256_ROUND_CONSTANTS;
    for (let i = firstRound; i < 64; i++) {
        const s1 = (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) >>> 0;
        const ch = ((e & f) ^ (~e & g)) >>> 0;
        const t1 = (h + s1 + ch + constants[i] + words[i]) >>> 0;
        const s0 = (rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) >>> 0;
        const maj = ((a & b) ^ (a & c) ^ (b & c)) >>> 0;
        const t2 = (s0 + maj) >>> 0;
        h = g;
        g = f;
        f = e;
        e = (d + t1) >>> 0;
        d = c;
        c = b;
        b = a;
        a = (t1 + t2) >>> 0;
    }
    return [a, b, c, d, e, f, g, h];
}
function readU32BE(bytes, offset) {
    return (((bytes[offset] << 24) |
        (bytes[offset + 1] << 16) |
        (bytes[offset + 2] << 8) |
        bytes[offset + 3]) >>> 0);
}
function readU32LE(bytes, offset) {
    return ((bytes[offset] |
        (bytes[offset + 1] << 8) |
        (bytes[offset + 2] << 16) |
        (bytes[offset + 3] << 24)) >>> 0);
}
function writeU32BE(out, offset, val) {
    out[offset] = (val >>> 24) & 0xff;
    out[offset + 1] = (val >>> 16) & 0xff;
    out[offset + 2] = (val >>> 8) & 0xff;
    out[offset + 3] = val & 0xff;
}
function writeU32LE(out, offset, val) {
    out[offset] = val & 0xff;
    out[offset + 1] = (val >>> 8) & 0xff;
    out[offset + 2] = (val >>> 16) & 0xff;
    out[offset + 3] = (val >>> 24) & 0xff;
}
function sha256Init(head7) {
    const words = new Array(64).fill(0);
    words[14] = ((head7[0] << 16) | (head7[1] << 8) | head7[2]) >>> 0;
    words[15] = readU32BE(head7, 3);
    for (let i = 16; i < 30; i++) {
        let val = SHA256_SCHEDULE[i - 16];
        if (i - 2 >= 14) {
            val = (val + (i === 16 ? (sigma1(words[i - 2]) ^ SHA256_SIGMA1_ADJUSTMENT) >>> 0 : sigma1(words[i - 2]))) >>> 0;
        }
        if (i - 7 >= 14) {
            val = (val + words[i - 7]) >>> 0;
        }
        if (i - 15 >= 14) {
            val = (val + (i === 29 ? (sigma0(words[i - 15]) ^ SHA256_SIGMA0_ADJUSTMENT) >>> 0 : sigma0(words[i - 15]))) >>> 0;
        }
        words[i] = val >>> 0;
    }
    words[30] =
        (sigma1(words[28]) +
            words[23] +
            sigma0(words[15]) +
            words[14] +
            SHA256_ADJUSTMENT -
            SHA256_ROUND_CONSTANTS[14]) >>> 0;
    expandSha256Schedule(words, 31);
    const working = sha256Rounds(SHA256_STATE, words, 14);
    return SHA256_INITIAL.map((x, idx) => (x + working[idx]) >>> 0);
}
function sha256DigestToken(data) {
    if (data.length < 7) {
        throw new Error('Token salt must contain at least seven bytes');
    }
    const totalLen = 57 + data.length;
    const zeroPadLen = (55 - totalLen) % 64;
    const nonNegPad = zeroPadLen < 0 ? zeroPadLen + 64 : zeroPadLen;
    const remLen = data.length - 7;
    const padded = new Uint8Array(remLen + 1 + nonNegPad + 8);
    padded.set(data.subarray(7), 0);
    padded[remLen] = 0x80;
    const bitLen = totalLen * 8;
    const highBits = Math.floor(bitLen / 0x100000000);
    const lowBits = bitLen >>> 0;
    writeU32BE(padded, padded.length - 8, highBits);
    writeU32BE(padded, padded.length - 4, lowBits);
    let state = sha256Init(data.subarray(0, 7));
    const words = new Array(64);
    for (let offset = 0; offset < padded.length; offset += 64) {
        for (let i = 0; i < 16; i++) {
            words[i] = readU32BE(padded, offset + i * 4);
        }
        expandSha256Schedule(words, 16);
        const working = sha256Rounds(state, words, 0);
        state = state.map((x, idx) => (x + working[idx]) >>> 0);
    }
    const out = new Uint8Array(32);
    for (let i = 0; i < 8; i++) {
        writeU32BE(out, i * 4, state[i]);
    }
    return out;
}
function wordsLe4Even(data) {
    const padLen = (-data.length % 4 + 4) % 4;
    const padded = new Uint8Array(data.length + padLen);
    padded.set(data, 0);
    const words = [];
    for (let i = 0; i < padded.length; i += 4) {
        words.push(readU32LE(padded, i));
    }
    if (words.length % 2 === 1) {
        words.push(0);
    }
    return words;
}
function cs64Digest(data, digest) {
    const keyA = (readU32LE(digest, 0) | 1) >>> 0;
    const keyB = (readU32LE(digest, 4) | 1) >>> 0;
    const factorA = Math.imul(keyA, CS64_FACTOR) >>> 0;
    const factorB = Math.imul(keyB, CS64_FACTOR) >>> 0;
    const terms = [];
    const offsets = [];
    for (let i = 0; i < CS64_COEFFICIENTS.length; i++) {
        const [coeff, off] = CS64_COEFFICIENTS[i];
        terms.push(Math.imul(coeff, i % 2 === 0 ? factorA : factorB) >>> 0);
        offsets.push(off >>> 0);
    }
    const prefixed = new Uint8Array(data.length + 1);
    prefixed[0] = 0;
    prefixed.set(data, 1);
    const words = wordsLe4Even(prefixed);
    for (let i = 0; i < words.length; i++) {
        const w = words[i];
        let term = Math.imul(w, i % 2 === 0 ? keyA : keyB) >>> 0;
        let offset = Math.imul(rol16(w), i % 2 === 0 ? 0xef0569fb : 0xc31713db) >>> 0;
        if (i === 0) {
            term = (term + Math.imul(CS64_ADJUSTMENT0, factorA)) >>> 0;
            offset = (offset + CS64_ADJUSTMENT1) >>> 0;
        }
        terms.push(term);
        offsets.push(offset);
    }
    let swapAcc = 0;
    let swapLast = 0;
    let state = 0;
    let acc = 0;
    for (let i = 0; i < terms.length; i += 2) {
        const x = terms[i];
        const y = terms[i + 1];
        let t = rol16((offsets[i] + x) >>> 0);
        let q = Math.imul(t, 0x76f50f34) >>> 0;
        swapAcc = (swapAcc + ((Math.imul(rol16(q), 0xc3efea97) + q) >>> 0)) >>> 0;
        t = rol16((offsets[i + 1] + y) >>> 0);
        q = Math.imul(t, 0x1881ce3c) >>> 0;
        swapLast = (Math.imul(rol16(q), 0x35bd1ec9) + q) >>> 0;
        swapAcc = (swapAcc + swapLast) >>> 0;
        state = (Math.imul(state, keyA) + x) >>> 0;
        state = Math.imul(rol16(state), 0xcf98b111) >>> 0;
        state = Math.imul(rol16(state), 0x87085b9f) >>> 0;
        state = Math.imul(rol16(state), 0x12ceb96d) >>> 0;
        state = Math.imul(rol16(state), 0x257e1d83) >>> 0;
        acc = (acc + state) >>> 0;
        t = (Math.imul(state, keyB) + y) >>> 0;
        t = Math.imul(rol16(t), 0xa27416f5) >>> 0;
        t = Math.imul(rol16(t), 0xd38396ff) >>> 0;
        state = Math.imul(rol16(Math.imul(rol16(t), 0x7c932b89) >>> 0), 0xbfa49f69) >>> 0;
        acc = (acc + state) >>> 0;
    }
    return [(swapLast ^ state) >>> 0, (swapAcc ^ acc) >>> 0];
}
function toUpperHex(bytes) {
    let out = '';
    for (let i = 0; i < bytes.length; i++) {
        out += bytes[i].toString(16).padStart(2, '0').toUpperCase();
    }
    return out;
}
function generateSecMsGecV2(unixTimestampSeconds, clockSkewSeconds = 0) {
    let ticks = (unixTimestampSeconds ?? Date.now() / 1000) + clockSkewSeconds;
    ticks += WIN_EPOCH;
    ticks -= ticks % 300;
    ticks *= S_TO_100NS;
    const str = `${ticks.toFixed(0)}${exports.TRUSTED_CLIENT_TOKEN}`;
    const data = new Uint8Array(str.length);
    for (let i = 0; i < str.length; i++) {
        data[i] = str.charCodeAt(i);
    }
    const digest = sha256DigestToken(data);
    const [w0, w1] = cs64Digest(data, digest);
    const csBytes = new Uint8Array(8);
    writeU32LE(csBytes, 0, w0);
    writeU32LE(csBytes, 4, w1);
    return `${toUpperHex(csBytes)}-${toUpperHex(digest)}`;
}
function generateMuid() {
    let hex = '';
    for (let i = 0; i < 32; i++) {
        hex += Math.floor(Math.random() * 16).toString(16).toUpperCase();
    }
    return hex;
}
function generateConnectionId() {
    let hex = '';
    for (let i = 0; i < 32; i++) {
        hex += Math.floor(Math.random() * 16).toString(16);
    }
    return hex;
}
function buildEdgeTtsWsUrl(connectionId, secMsGec) {
    return (`wss://${exports.EDGE_TTS_BASE_URL}/edge/v1` +
        `?TrustedClientToken=${exports.TRUSTED_CLIENT_TOKEN}` +
        `&ConnectionId=${connectionId}` +
        `&Sec-MS-GEC=${secMsGec}` +
        `&Sec-MS-GEC-Version=${exports.SEC_MS_GEC_VERSION}`);
}
function escapeXml(text) {
    return text
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
}
function buildSpeechConfigMessage(timestampStr) {
    return (`X-Timestamp:${timestampStr}\r\n` +
        'Content-Type:application/json; charset=utf-8\r\n' +
        'Path:speech.config\r\n\r\n' +
        '{"context":{"synthesis":{"audio":{"metadataoptions":{"sentenceBoundaryEnabled":"true","wordBoundaryEnabled":"false"},"outputFormat":"audio-24khz-48kbitrate-mono-mp3"}}}}\r\n');
}
function buildSsmlMessage(params) {
    const ssml = `<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='en-US'>` +
        `<voice name='${params.voice}'>` +
        `<prosody pitch='+0Hz' rate='${params.rate}' volume='+0%'>` +
        `${escapeXml(params.text)}` +
        `</prosody></voice></speak>`;
    return (`X-RequestId:${params.requestId}\r\n` +
        'Content-Type:application/ssml+xml\r\n' +
        `X-Timestamp:${params.timestampStr}Z\r\n` +
        'Path:ssml\r\n\r\n' +
        `${ssml}`);
}
function formatEdgeTimestamp(date = new Date()) {
    return date.toUTCString().replace('GMT', 'GMT+0000 (Coordinated Universal Time)');
}
function parseBinaryAudioFrame(frame) {
    if (frame.length < 2)
        return null;
    const headerLength = (frame[0] << 8) | frame[1];
    if (headerLength <= 0 || 2 + headerLength > frame.length)
        return null;
    let headerText = '';
    for (let i = 2; i < 2 + headerLength; i++) {
        headerText += String.fromCharCode(frame[i]);
    }
    const pathMatch = headerText.match(/^Path:([^\r\n]+)/im);
    const path = pathMatch ? pathMatch[1].trim() : '';
    const audio = frame.subarray(2 + headerLength);
    return { path, audio };
}
