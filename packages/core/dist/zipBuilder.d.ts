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
export declare function crc32(bytes: Uint8Array): number;
/**
 * Creates a standard PKZIP (STORE method 0) archive in memory with UTF-8 filenames.
 * Ideal for bundling pre-compressed MP4 video + SRT/TXT/Manifest without extra dependencies.
 */
export declare function createZipArchive(entries: ZipEntryInput[]): Uint8Array;
export declare function buildBundleManifest(params: {
    mode: string;
    videoFileName: string;
    durationSec: number;
    width: number;
    height: number;
    cueCount: number;
    promptCommand: string;
    files: string[];
}): BundleManifest;
