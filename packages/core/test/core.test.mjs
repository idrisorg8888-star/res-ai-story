import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import core from '../dist/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..', '..', '..');

const {
  parseSrt,
  findActiveCueAtMs,
  exportCuesToSrt,
  VOICE_MALE,
  VOICE_FEMALE,
  cleanMixedScriptTranslation,
  parseRawTranscriptCues,
  alignTranscriptAndTranslation,
  getPromptByMode,
  AUTO_TRANSLATE_SRT_COMMAND,
  buildTranslationClipboardPayload,
  buildGeminiMultiTypeClipboardPayload,
  createZipArchive,
  buildBundleManifest,
  estimateInitialRatePct,
  formatRate,
  buildAtempoChain,
  generateSecMsGecV2,
  buildEdgeTtsWsUrl,
  parseBinaryAudioFrame,
  buildMasterDubMuxArgs,
  analyzeDialogueContext,
  parseFfmpegSpeechActivityLog,
  computeLipSyncPlan,
  buildPreservedAtempoSteps,
  buildPreservedAudioFilterChain,
  buildTranscribeContextPrompt,
  guessMediaMimeType,
  buildGeminiMultipartUploadEnvelope,
  buildGeminiBoundGenerateBody,
} = core;

// 1. SRT parsing
const sampleSrt = `\`\`\`srt
1
00:00:01,000 --> 00:00:03,500
(ស្រី) សួស្តីអ្នកទាំងអស់គ្នា [cite: 1]

2
00:00:04,000 --> 00:00:06,000
(ប្រុស) តោះចាប់ផ្តើមរឿងយើង!

3
00:00:06,500 --> 00:00:08,000
(ម៉ាក់) កូនប្រយ័ត្នផងណា!
\`\`\``;

const cues = parseSrt(sampleSrt);
assert.equal(cues.length, 3);
assert.equal(cues[0].gender, 'female');
assert.equal(cues[0].speaker, 'ស្រី');
assert.equal(cues[0].voice, VOICE_FEMALE);
assert.equal(cues[0].text, 'សួស្តីអ្នកទាំងអស់គ្នា');
assert.equal(cues[1].gender, 'male');
assert.equal(cues[1].speaker, 'ប្រុស');
assert.equal(cues[1].voice, VOICE_MALE);
assert.equal(cues[1].startMs, 4000);
assert.equal(cues[2].gender, 'female');
assert.equal(cues[2].speaker, 'ម៉ាក់');
assert.equal(cues[2].text, 'កូនប្រយ័ត្នផងណា!');

// 1b. Subtitle sync & export
assert.equal(findActiveCueAtMs(cues, 2000)?.index, 1);
assert.equal(findActiveCueAtMs(cues, 3800), null);
assert.equal(findActiveCueAtMs(cues, 7000)?.speaker, 'ម៉ាក់');
const exported = exportCuesToSrt(cues, true);
assert.ok(exported.includes('00:00:01,000 --> 00:00:03,500'));
assert.ok(exported.includes('(ម៉ាក់) កូនប្រយ័ត្នផងណា!'));

// 1c. Clean mixed-script filtering & Transcript <-> Translation alignment
assert.equal(
  cleanMixedScriptTranslation('សួស្តី你好 (hello) អ្នកទាំងអស់គ្នា ni hao!'),
  'សួស្តី អ្នកទាំងអស់គ្នា !'.replace(/\s+!/g, ' !')
);
const origForeignSrt = `1
00:00:01,000 --> 00:00:03,500
(ស្រី) 大家好，我们开始吧

2
00:00:04,000 --> 00:00:06,000
(ប្រុស) 走吧！`;
const rawOrigCues = parseRawTranscriptCues(origForeignSrt);
assert.equal(rawOrigCues.length, 2);
assert.equal(rawOrigCues[0].text, '大家好，我们开始吧');

const alignedDual = alignTranscriptAndTranslation(
  origForeignSrt,
  cues.slice(0, 2).map((c) => ({ cue: c, voice: c.voice }))
);
assert.equal(alignedDual.length, 2);
assert.equal(alignedDual[0].originalText, '大家好，我们开始吧');
assert.equal(alignedDual[0].translatedText, 'សួស្តីអ្នកទាំងអស់គ្នា');
assert.equal(alignedDual[0].cue.speaker, 'ស្រី');

// 2. Prompts & Auto-Attach Translation Command
assert.ok(getPromptByMode('gender').includes('បកប្រែតាមតួអង្គក្នុងសាច់រឿង'));
assert.ok(!getPromptByMode('gender').includes('Add "(ប្រុស) "'));
assert.ok(getPromptByMode('summary').includes('បកប្រែបែបពន្យល់'));

const storyCues = parseSrt(`1
00:00:01,000 --> 00:00:03,000
(លោកយាយ) ចៅអើយប្រយ័ត្នផង!

2
00:00:03,500 --> 00:00:05,500
(តួរងប្រុស) បាទលោកយាយ!`);
assert.equal(storyCues[0].speaker, 'លោកយាយ');
assert.equal(storyCues[0].gender, 'female');
assert.equal(storyCues[0].voice, VOICE_FEMALE);
assert.equal(storyCues[1].speaker, 'តួរងប្រុស');
assert.equal(storyCues[1].gender, 'male');
const autoPayload = buildTranslationClipboardPayload({
  mode: 'gender',
  srtText: '1\n00:00:01,000 --> 00:00:02,000\nHello',
  videoFileName: 'ep01.mp4',
  videoDurationSec: 95,
  autoAttachPrompt: true,
});
assert.ok(autoPayload.includes('[Video Context: ep01.mp4 (1m 35s)]'));
assert.ok(autoPayload.includes(AUTO_TRANSLATE_SRT_COMMAND));
assert.ok(autoPayload.includes('00:00:01,000 --> 00:00:02,000'));

const multiClipboard = buildGeminiMultiTypeClipboardPayload({
  mode: 'gender',
  srtText: '1\n00:00:01,000 --> 00:00:02,000\nHello',
  videoFileName: 'ep01.mp4',
  videoDurationSec: 95,
  videoResolution: '1080x1920',
  videoId: 'v_ep01',
  linkedPaths: {
    videoPath: 'C:/Videos/ep01.mp4',
    promptPath: 'C:/Bundles/ep01_Prompt.txt',
    srtPath: 'C:/Bundles/ep01.srt',
  },
});
assert.ok(multiClipboard.includes('Resolution: 1080x1920'));
assert.ok(multiClipboard.includes('RefID: v_ep01'));
assert.ok(!multiClipboard.includes('C:/Videos/ep01.mp4'));
assert.ok(!multiClipboard.includes('C:/Bundles/ep01.srt'));

const sttCtxPrompt = buildTranscribeContextPrompt({
  videoFileName: 'ep01.mp4',
  durationSec: 42.5,
  width: 1080,
  height: 1920,
});
assert.ok(sttCtxPrompt.includes('[Bound Video Context: File: ep01.mp4 | Duration: 42.5s | Resolution: 1080x1920]'));

// 9. Gemini Multipart/Related File & Text Binding Payload Structure
assert.equal(guessMediaMimeType('drama_ep01.mov'), 'video/quicktime');
assert.equal(guessMediaMimeType('drama_ep01.mp4'), 'video/mp4');
assert.equal(guessMediaMimeType('audio_track.wav'), 'audio/wav');

const mpEnv = buildGeminiMultipartUploadEnvelope({
  displayName: 'drama_ep01.mp4',
  mediaMimeType: 'video/mp4',
  boundary: 'test_bound_123',
});
assert.equal(mpEnv.headers['X-Goog-Upload-Protocol'], 'multipart');
assert.equal(mpEnv.headers['Content-Type'], 'multipart/related; boundary=test_bound_123');
assert.ok(mpEnv.preamble.includes('--test_bound_123\r\nContent-Type: application/json; charset=UTF-8'));
assert.ok(mpEnv.preamble.includes('{"file":{"display_name":"drama_ep01.mp4"}}'));
assert.ok(mpEnv.preamble.includes('--test_bound_123\r\nContent-Type: video/mp4'));
assert.equal(mpEnv.epilogue, '\r\n--test_bound_123--\r\n');

const boundReq = buildGeminiBoundGenerateBody({
  fileUri: 'https://generativelanguage.googleapis.com/v1beta/files/abc123',
  mediaMimeType: 'video/mp4',
  promptText: sttCtxPrompt,
});
assert.equal(boundReq.contents[0].parts.length, 2);
assert.equal(boundReq.contents[0].parts[0].file_data.mime_type, 'video/mp4');
assert.equal(boundReq.contents[0].parts[1].text, sttCtxPrompt);

// 3. Timing & atempo
assert.equal(formatRate(estimateInitialRatePct('សួស្តី', 4000)), '+8%');
assert.deepEqual(buildAtempoChain(2.5), ['atempo=2.0', 'atempo=1.2500']);

// 4. Edge-TTS DRM v2 parity with Python edge_tts
const pyExe = path.join(rootDir, 'runtime', 'python', 'python.exe');
for (const ts of [1700000000, 1735000123, 1766700000]) {
  const pyToken = execFileSync(
    pyExe,
    ['-c', `from edge_tts.drm import generate_sec_ms_gec_v2; print(generate_sec_ms_gec_v2(${ts}))`],
    { encoding: 'utf8' }
  ).trim();
  const jsToken = generateSecMsGecV2(ts);
  assert.equal(jsToken, pyToken, `Sec-MS-GEC-v2 mismatch at ts=${ts}`);
}

const url = buildEdgeTtsWsUrl('abc123', generateSecMsGecV2(1700000000));
assert.ok(url.startsWith('wss://speech.platform.bing.com/'));

// 5. Binary frame parser
const hdr = Buffer.from('Path:audio\r\nContent-Type:audio/mpeg\r\n');
const body = Buffer.from([1, 2, 3, 4]);
const frame = Buffer.concat([Buffer.from([(hdr.length >> 8) & 0xff, hdr.length & 0xff]), hdr, body]);
const parsed = parseBinaryAudioFrame(frame);
assert.equal(parsed.path, 'audio');
assert.deepEqual(Buffer.from(parsed.audio), body);

// 6. FFmpeg mux args
const muxArgs = buildMasterDubMuxArgs({
  videoPath: 'in.mp4',
  cues: [{ wavPath: 'c1.wav', startMs: 1000, maxEndMs: 3000 }],
  outVideoPath: 'out.mp4',
  totalDurationSec: 10,
  keepOriginalBgm: true,
  bgmVolume: 0.25,
  hasOriginalAudio: true,
});
assert.ok(muxArgs.includes('-filter_complex'));
assert.ok(muxArgs.includes('out.mp4'));

// 7. ZIP Bundle & Manifest verified with Python zipfile
const manifest = buildBundleManifest({
  mode: 'gender',
  videoFileName: 'ep01.mp4',
  durationSec: 42,
  width: 1080,
  height: 1920,
  cueCount: cues.length,
  promptCommand: AUTO_TRANSLATE_SRT_COMMAND,
  files: ['ep01.mp4', 'ep01_Prompt.txt', 'ep01.srt', 'bundle_manifest.json'],
});
const zipBytes = createZipArchive([
  { name: 'ep01_Prompt.txt', data: autoPayload },
  { name: 'ep01.srt', data: exported },
  { name: 'bundle_manifest.json', data: JSON.stringify(manifest, null, 2) },
]);
const b64Zip = Buffer.from(zipBytes).toString('base64');
const pyZipCheck = execFileSync(
  pyExe,
  [
    '-c',
    `import base64, io, zipfile; z=zipfile.ZipFile(io.BytesIO(base64.b64decode("${b64Zip}"))); print(",".join(z.namelist())); assert z.testzip() is None`,
  ],
  { encoding: 'utf8' }
).trim();
assert.equal(pyZipCheck, 'ep01_Prompt.txt,ep01.srt,bundle_manifest.json');

// 8. Voice & Context Detection, Lip-Sync Alignment & Audio Stream Preservation
const ctxAnalysis = analyzeDialogueContext(cues);
assert.equal(ctxAnalysis.totalCues, 3);
assert.equal(ctxAnalysis.sceneType, 'dialogue');
assert.equal(ctxAnalysis.speakers.length, 3);

const fakeSilenceLog = [
  '[silencedetect @ 0x0] silence_start: 0.000',
  '[silencedetect @ 0x0] silence_end: 1.250 | silence_duration: 1.250',
  '[silencedetect @ 0x0] silence_start: 3.400',
  '[silencedetect @ 0x0] silence_end: 4.100 | silence_duration: 0.700',
].join('\n');
const speechWins = parseFfmpegSpeechActivityLog(fakeSilenceLog, 9000);
assert.ok(speechWins.length >= 2);
assert.equal(speechWins[0].startMs, 1250);
assert.equal(speechWins[0].endMs, 3400);

const lipPlan = computeLipSyncPlan({
  cues,
  speechWindows: speechWins,
  videoDurationMs: 9000,
  rawDubDurationsMs: { 1: 4200, 2: 1800, 3: 1200 },
  enableLipSync: true,
});
assert.equal(lipPlan.length, 3);
assert.equal(lipPlan[0].targetStartMs, 1250);
assert.equal(lipPlan[0].alignedToMouthWindow, true);
assert.ok(lipPlan[0].audioTempoFactor > 1.2);
assert.ok(lipPlan[1].targetStartMs >= 4000);

const smoothSteps = buildPreservedAtempoSteps(1.72, 1.32);
assert.equal(smoothSteps.length, 2);
const filterChain = buildPreservedAudioFilterChain({ speedFactor: 1.5, maxDurationSec: 2.0 });
assert.ok(filterChain.includes('aformat=sample_fmts=fltp'));
assert.ok(filterChain.includes('afade=t=in'));
assert.ok(filterChain.includes('aresample=48000:async=1:first_pts=0'));
assert.ok(filterChain.includes('alimiter=limit=0.96'));

console.log('ALL @resaistory/core TESTS PASSED (including Edge-TTS DRM v2 Python parity & AI Sync Pipeline)');
