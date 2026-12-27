export interface ZipEntryInput {
  name: string;
  data: Uint8Array | string;
}

export interface BundleManifest {
  app: string;
  createdAt: string;
  mode: string;
  videoFileName: string;
  durationSec: number;
  width: number;
  height: number;
  cueCount: number;
  promptCommand: string;
  files: string[];
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

export function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function encodeUtf8(str: string): Uint8Array {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(str);
  }
  const utf8: number[] = [];
  for (let i = 0; i < str.length; i++) {
    let charcode = str.charCodeAt(i);
    if (charcode < 0x80) {
      utf8.push(charcode);
    } else if (charcode < 0x800) {
      utf8.push(0xc0 | (charcode >> 6), 0x80 | (charcode & 0x3f));
    } else if (charcode < 0xd800 || charcode >= 0xe000) {
      utf8.push(
        0xe0 | (charcode >> 12),
        0x80 | ((charcode >> 6) & 0x3f),
        0x80 | (charcode & 0x3f)
      );
    } else {
      i++;
      charcode = 0x10000 + (((charcode & 0x3ff) << 10) | (str.charCodeAt(i) & 0x3ff));
      utf8.push(
        0xf0 | (charcode >> 18),
        0x80 | ((charcode >> 12) & 0x3f),
        0x80 | ((charcode >> 6) & 0x3f),
        0x80 | (charcode & 0x3f)
      );
    }
  }
  return new Uint8Array(utf8);
}

function writeU16LE(buf: Uint8Array, offset: number, val: number): void {
  buf[offset] = val & 0xff;
  buf[offset + 1] = (val >>> 8) & 0xff;
}

function writeU32LE(buf: Uint8Array, offset: number, val: number): void {
  buf[offset] = val & 0xff;
  buf[offset + 1] = (val >>> 8) & 0xff;
  buf[offset + 2] = (val >>> 16) & 0xff;
  buf[offset + 3] = (val >>> 24) & 0xff;
}

/**
 * Creates a standard PKZIP (STORE method 0) archive in memory with UTF-8 filenames.
 * Ideal for bundling pre-compressed MP4 video + SRT/TXT/Manifest without extra dependencies.
 */
export function createZipArchive(entries: ZipEntryInput[]): Uint8Array {
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = encodeUtf8(entry.name.replace(/\\/g, '/'));
    const dataBytes =
      typeof entry.data === 'string' ? encodeUtf8(entry.data) : entry.data;
    const crc = crc32(dataBytes);
    const size = dataBytes.byteLength;

    // Local File Header (30 bytes + name)
    const lfh = new Uint8Array(30 + nameBytes.length);
    writeU32LE(lfh, 0, 0x04034b50);
    writeU16LE(lfh, 4, 20); // version needed
    writeU16LE(lfh, 6, 0x0800); // UTF-8 filename flag
    writeU16LE(lfh, 8, 0); // STORE
    writeU16LE(lfh, 10, 0);
    writeU16LE(lfh, 12, 0);
    writeU32LE(lfh, 14, crc);
    writeU32LE(lfh, 18, size);
    writeU32LE(lfh, 22, size);
    writeU16LE(lfh, 26, nameBytes.length);
    writeU16LE(lfh, 28, 0);
    lfh.set(nameBytes, 30);

    localParts.push(lfh, dataBytes);

    // Central Directory Header (46 bytes + name)
    const cdh = new Uint8Array(46 + nameBytes.length);
    writeU32LE(cdh, 0, 0x02014b50);
    writeU16LE(cdh, 4, 20);
    writeU16LE(cdh, 6, 20);
    writeU16LE(cdh, 8, 0x0800); // UTF-8
    writeU16LE(cdh, 10, 0); // STORE
    writeU16LE(cdh, 12, 0);
    writeU16LE(cdh, 14, 0);
    writeU32LE(cdh, 16, crc);
    writeU32LE(cdh, 20, size);
    writeU32LE(cdh, 24, size);
    writeU16LE(cdh, 28, nameBytes.length);
    writeU16LE(cdh, 30, 0);
    writeU16LE(cdh, 32, 0);
    writeU16LE(cdh, 34, 0);
    writeU16LE(cdh, 36, 0);
    writeU32LE(cdh, 38, 0);
    writeU32LE(cdh, 42, offset);
    cdh.set(nameBytes, 46);

    centralParts.push(cdh);
    offset += lfh.byteLength + size;
  }

  let cdSize = 0;
  for (const cdh of centralParts) cdSize += cdh.byteLength;

  // End of Central Directory (22 bytes)
  const eocd = new Uint8Array(22);
  writeU32LE(eocd, 0, 0x06054b50);
  writeU16LE(eocd, 4, 0);
  writeU16LE(eocd, 6, 0);
  writeU16LE(eocd, 8, entries.length);
  writeU16LE(eocd, 10, entries.length);
  writeU32LE(eocd, 12, cdSize);
  writeU32LE(eocd, 16, offset);
  writeU16LE(eocd, 20, 0);

  const totalLen = offset + cdSize + eocd.byteLength;
  const out = new Uint8Array(totalLen);
  let pos = 0;
  for (const p of localParts) {
    out.set(p, pos);
    pos += p.byteLength;
  }
  for (const c of centralParts) {
    out.set(c, pos);
    pos += c.byteLength;
  }
  out.set(eocd, pos);
  return out;
}

export function buildBundleManifest(params: {
  mode: string;
  videoFileName: string;
  durationSec: number;
  width: number;
  height: number;
  cueCount: number;
  promptCommand: string;
  files: string[];
}): BundleManifest {
  return {
    app: 'OES AI Story Pro iOS',
    createdAt: new Date().toISOString(),
    mode: params.mode,
    videoFileName: params.videoFileName,
    durationSec: params.durationSec,
    width: params.width,
    height: params.height,
    cueCount: params.cueCount,
    promptCommand: params.promptCommand,
    files: params.files,
  };
}
