"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.buildExtractWavArgs = buildExtractWavArgs;
exports.buildCueToWavArgs = buildCueToWavArgs;
exports.buildMasterDubMuxArgs = buildMasterDubMuxArgs;
exports.buildSplitChunkArgs = buildSplitChunkArgs;
exports.buildMergeConcatArgs = buildMergeConcatArgs;
const syncPipeline_1 = require("./syncPipeline");
function buildExtractWavArgs(videoPath, outWavPath, sampleRate = syncPipeline_1.AUDIO_PRESERVATION_DEFAULTS.sampleRate) {
    return [
        '-y',
        '-i', videoPath,
        '-vn',
        '-acodec', 'pcm_s16le',
        '-ar', String(sampleRate),
        '-ac', '2',
        outWavPath,
    ];
}
function buildCueToWavArgs(params) {
    const sr = params.sampleRate ?? syncPipeline_1.AUDIO_PRESERVATION_DEFAULTS.sampleRate;
    const preserve = params.preserveAudio !== false;
    const args = ['-y', '-i', params.inputAudioPath];
    if (preserve) {
        const chain = (0, syncPipeline_1.buildPreservedAudioFilterChain)({
            speedFactor: params.speedFactor ?? 1.0,
            maxDurationSec: params.maxDurationSec,
            sampleRate: sr,
        });
        args.push('-af', chain);
    }
    args.push('-t', params.maxDurationSec.toFixed(3), '-acodec', 'pcm_s16le', '-ar', String(sr), '-ac', '2', params.outWavPath);
    return args;
}
/**
 * Builds an FFmpeg filter_complex command to place all dubbed cue WAVs at their exact
 * timestamps onto a silent timeline and optionally mix ducked original audio (on-device BGM),
 * using 48kHz Audio Stream Preservation (aresample async, alimiter, 256k AAC, large muxing queue).
 */
function buildMasterDubMuxArgs(params) {
    const sr = syncPipeline_1.AUDIO_PRESERVATION_DEFAULTS.sampleRate;
    const args = ['-y', '-i', params.videoPath];
    for (const cue of params.cues) {
        args.push('-i', cue.wavPath);
    }
    const hasLogoImage = Boolean(params.logoOverlay?.imagePath);
    const logoInputIdx = 1 + params.cues.length;
    if (hasLogoImage && params.logoOverlay?.imagePath) {
        args.push('-loop', '1', '-i', params.logoOverlay.imagePath);
    }
    const filterParts = [];
    const delayedLabels = [];
    params.cues.forEach((cue, idx) => {
        const inputIdx = idx + 1;
        const delayMs = Math.max(0, Math.round(cue.startMs));
        const label = `c${idx}`;
        filterParts.push(`[${inputIdx}:a]adelay=${delayMs}|${delayMs},aresample=${sr}:async=1:first_pts=0[${label}]`);
        delayedLabels.push(`[${label}]`);
    });
    const blurs = (params.blurRegions || []).filter((b) => b.wPct > 0.01 && b.hPct > 0.01);
    const blurRadius = Math.max(2, Math.min(35, Math.round(params.blurStrength ?? 14)));
    const flipH = Boolean(params.flipHorizontal);
    const filterPreset = params.videoFilter ?? 'none';
    const vw = Math.max(64, params.videoWidth || 1080);
    const vh = Math.max(64, params.videoHeight || 1920);
    const needsVideoFilter = blurs.length > 0 || flipH || filterPreset !== 'none' || hasLogoImage;
    if (delayedLabels.length === 0 && !needsVideoFilter) {
        return [
            '-y',
            '-i', params.videoPath,
            '-c:v', 'copy',
            '-c:a', 'aac',
            '-b:a', `${syncPipeline_1.AUDIO_PRESERVATION_DEFAULTS.bitrateKbps}k`,
            '-ar', String(sr),
            params.outVideoPath,
        ];
    }
    if (delayedLabels.length === 0) {
        if (params.hasOriginalAudio) {
            const vol = Math.max(0, Math.min(1.0, params.bgmVolume));
            filterParts.push(`[0:a]aresample=${sr}:async=1:first_pts=0,volume=${(params.keepOriginalBgm ? vol : 0).toFixed(2)}[aout]`);
        }
        else {
            filterParts.push(`anullsrc=r=${sr}:cl=stereo,atrim=0:${Math.max(1, params.totalDurationSec).toFixed(3)}[aout]`);
        }
    }
    else {
        if (delayedLabels.length === 1) {
            filterParts.push(`${delayedLabels[0]}anull[voice]`);
        }
        else {
            filterParts.push(`${delayedLabels.join('')}amix=inputs=${delayedLabels.length}:duration=longest:dropout_transition=0:normalize=0[voice]`);
        }
        const vol = Math.max(0, Math.min(1.0, params.bgmVolume));
        if (params.keepOriginalBgm && params.hasOriginalAudio && vol > 0.01) {
            const removeVocals = params.removeOriginalVocals !== false;
            if (removeVocals) {
                filterParts.push(`[0:a]aformat=channel_layouts=stereo,pan=stereo|c0=c0-c1|c1=c1-c0,highpass=f=110,aresample=${sr}:async=1:first_pts=0,volume=${vol.toFixed(2)}[bgm]`);
            }
            else {
                filterParts.push(`[0:a]aformat=channel_layouts=stereo,aresample=${sr}:async=1:first_pts=0,volume=${vol.toFixed(2)}[bgm]`);
            }
            filterParts.push(`[bgm][voice]amix=inputs=2:duration=first:dropout_transition=0:normalize=0,alimiter=limit=${syncPipeline_1.AUDIO_PRESERVATION_DEFAULTS.limiterCeiling}:attack=5:release=50[aout]`);
        }
        else {
            filterParts.push(`[voice]apad=whole_dur=${Math.max(1, params.totalDurationSec).toFixed(3)},alimiter=limit=${syncPipeline_1.AUDIO_PRESERVATION_DEFAULTS.limiterCeiling}:attack=5:release=50[aout]`);
        }
    }
    let videoMap = '0:v:0';
    let videoCodecArgs = ['-c:v', 'copy'];
    if (needsVideoFilter) {
        let prevLabel = '0:v';
        let stepIdx = 0;
        const baseChain = [];
        if (flipH)
            baseChain.push('hflip');
        if (filterPreset === 'vivid')
            baseChain.push('eq=contrast=1.12:saturation=1.28:brightness=0.02');
        else if (filterPreset === 'warm')
            baseChain.push('eq=saturation=1.12,colorbalance=rs=0.08:gs=0.02:bs=-0.08');
        else if (filterPreset === 'cool')
            baseChain.push('eq=saturation=1.08,colorbalance=rs=-0.08:gs=0.0:bs=0.10');
        else if (filterPreset === 'bw')
            baseChain.push('hue=s=0,eq=contrast=1.1');
        else if (filterPreset === 'cinema')
            baseChain.push('eq=contrast=1.16:saturation=0.92:brightness=-0.03');
        if (baseChain.length > 0) {
            const nextLbl = `vf${stepIdx++}`;
            filterParts.push(`[${prevLabel}]${baseChain.join(',')}[${nextLbl}]`);
            prevLabel = nextLbl;
        }
        blurs.forEach((b, idx) => {
            const bx = Math.max(0, Math.min(vw - 8, Math.round(b.xPct * vw)));
            const by = Math.max(0, Math.min(vh - 8, Math.round(b.yPct * vh)));
            const bw = Math.max(16, Math.min(vw - bx, Math.round(b.wPct * vw)));
            const bh = Math.max(16, Math.min(vh - by, Math.round(b.hPct * vh)));
            const baseLbl = `vbase${idx}`;
            const srcLbl = `vsrc${idx}`;
            const blurLbl = `vblur${idx}`;
            const outLbl = `vmix${stepIdx++}`;
            filterParts.push(`[${prevLabel}]split=2[${baseLbl}][${srcLbl}]`);
            filterParts.push(`[${srcLbl}]crop=${bw}:${bh}:${bx}:${by},boxblur=${blurRadius}:2[${blurLbl}]`);
            filterParts.push(`[${baseLbl}][${blurLbl}]overlay=${bx}:${by}[${outLbl}]`);
            prevLabel = outLbl;
        });
        if (hasLogoImage && params.logoOverlay) {
            const scalePct = Math.max(0.08, Math.min(0.6, params.logoOverlay.scalePct ?? 0.22));
            const logoW = Math.max(32, Math.round(vw * scalePct));
            const lx = Math.max(0, Math.min(vw - logoW, Math.round(params.logoOverlay.xPct * vw)));
            const ly = Math.max(0, Math.min(vh - 32, Math.round(params.logoOverlay.yPct * vh)));
            filterParts.push(`[${logoInputIdx}:v]scale=${logoW}:-1,format=rgba[logo_s]`);
            filterParts.push(`[${prevLabel}][logo_s]overlay=${lx}:${ly}:eof_action=repeat:shortest=1[vout]`);
            prevLabel = 'vout';
        }
        else if (prevLabel !== 'vout') {
            filterParts.push(`[${prevLabel}]null[vout]`);
        }
        videoMap = '[vout]';
        videoCodecArgs = params.videoCodecArgs ?? ['-c:v', 'mpeg4', '-q:v', '2'];
    }
    args.push('-filter_complex', filterParts.join(';'), '-map', videoMap, '-map', '[aout]', ...videoCodecArgs, '-c:a', 'aac', '-b:a', `${syncPipeline_1.AUDIO_PRESERVATION_DEFAULTS.bitrateKbps}k`, '-ar', String(sr), '-ac', '2', '-max_muxing_queue_size', String(syncPipeline_1.AUDIO_PRESERVATION_DEFAULTS.muxingQueueSize), '-movflags', '+faststart', '-shortest', params.outVideoPath);
    return args;
}
function buildSplitChunkArgs(params) {
    return [
        '-y',
        '-ss', params.startSec.toFixed(3),
        '-i', params.videoPath,
        '-t', params.durationSec.toFixed(3),
        '-c:v', 'libx264',
        '-preset', 'veryfast',
        '-crf', '20',
        '-pix_fmt', 'yuv420p',
        '-c:a', 'aac',
        '-b:a', '160k',
        '-movflags', '+faststart',
        params.outPath,
    ];
}
function buildMergeConcatArgs(concatListPath, outPath) {
    return [
        '-y',
        '-f', 'concat',
        '-safe', '0',
        '-i', concatListPath,
        '-c', 'copy',
        '-movflags', '+faststart',
        outPath,
    ];
}
