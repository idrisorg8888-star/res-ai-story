const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const {
  AUTO_TRANSLATE_SRT_COMMAND,
  PROMPT_GENDER,
  PROMPT_SUMMARY,
  buildTranslationClipboardPayload,
  buildGeminiMultiTypeClipboardPayload,
} = require('./prompts');
const { buildBundleManifest } = require('../packages/core/dist/zipBuilder');
const { resolvePython } = require('./python');

function sanitizeFilename(name) {
  return name.replace(/[<>:"/\\|?*\x00-\x1F]/g, '_').trim() || 'video';
}

function runPython(scriptPath, args, rootDir) {
  const py = resolvePython('clipboard', rootDir);
  return new Promise((resolve, reject) => {
    execFile(
      py.exe,
      [scriptPath, ...args],
      { windowsHide: true, env: py.env, encoding: 'utf8', maxBuffer: 4 * 1024 * 1024 },
      (err, stdout, stderr) => {
        if (err) {
          reject(new Error((stderr || err.message || 'Clipboard helper failed').trim()));
          return;
        }
        resolve((stdout || '').trim());
      }
    );
  });
}

async function injectMultiTypeClipboard({ rootDir, filesToCopy, textPayload }) {
  const tmpDir = path.join(rootDir, 'temp', 'prompts');
  fs.mkdirSync(tmpDir, { recursive: true });
  const textPayloadPath = path.join(tmpDir, `clipboard_payload_${Date.now()}.txt`);
  fs.writeFileSync(textPayloadPath, String(textPayload || ''), 'utf8');
  try {
    const helperScript = path.join(rootDir, 'scripts', 'set_clipboard_files.py');
    await runPython(helperScript, ['--text-file', textPayloadPath, ...filesToCopy], rootDir);
  } finally {
    try { fs.unlinkSync(textPayloadPath); } catch {}
  }
}

async function copyVideoAndPromptToClipboard({
  videoPath,
  mode,
  rootDir,
  srtText,
  durationSec = 0,
  width = 0,
  height = 0,
  videoId,
  speakerSummary,
}) {
  if (!videoPath || !fs.existsSync(videoPath)) {
    throw new Error('Video file not found on disk.');
  }

  const promptsDir = path.join(rootDir, 'temp', 'prompts');
  fs.mkdirSync(promptsDir, { recursive: true });

  const baseName = sanitizeFilename(path.parse(videoPath).name);
  const videoFileName = path.basename(videoPath);
  const isGender = mode === 'gender';
  const promptMode = isGender ? 'gender' : 'summary';
  const videoResolution = width && height ? `${width}x${height}` : undefined;
  const promptText = buildTranslationClipboardPayload({
    mode: promptMode,
    srtText,
    videoFileName,
    videoDurationSec: durationSec,
    videoResolution,
    videoId,
    speakerSummary,
    autoAttachPrompt: true,
  });
  const suffix = isGender ? '_Prompt_Gender.txt' : '_Prompt_Summary.txt';
  const promptPath = path.join(promptsDir, `${baseName}${suffix}`);

  // UTF-8 with BOM so Windows / browsers / editors render Khmer cleanly as a separate .txt file
  fs.writeFileSync(promptPath, '\uFEFF' + promptText, 'utf8');

  const filesToCopy = [videoPath, promptPath];
  let srtPath = null;
  if (srtText && String(srtText).trim()) {
    srtPath = path.join(promptsDir, `${baseName}.srt`);
    fs.writeFileSync(srtPath, '\uFEFF' + String(srtText).trim(), 'utf8');
    filesToCopy.push(srtPath);
  }

  // Push BOTH CF_HDROP (actual binary files on Windows) AND clean Prompt+SRT CF_UNICODETEXT (NO path strings)
  await injectMultiTypeClipboard({ rootDir, filesToCopy, textPayload: promptText });

  return { videoPath, promptPath, srtPath, files: filesToCopy, mode, clipboardInjected: true };
}

async function exportBundlePackage({
  videoPath,
  mode,
  rootDir,
  srtText,
  durationSec = 0,
  width = 0,
  height = 0,
  cueCount = 0,
  videoId,
  speakerSummary,
}) {
  if (!videoPath || !fs.existsSync(videoPath)) {
    throw new Error('Video file not found on disk.');
  }

  const baseName = sanitizeFilename(path.parse(videoPath).name);
  const videoFileName = path.basename(videoPath);
  const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
  const bundlesRoot = path.join(rootDir, 'output', 'Bundles');
  const bundleDir = path.join(bundlesRoot, `${baseName}_Bundle_${stamp}`);
  fs.mkdirSync(bundleDir, { recursive: true });

  const bundledVideoPath = path.join(bundleDir, videoFileName);
  fs.copyFileSync(videoPath, bundledVideoPath);

  const isGender = mode === 'gender';
  const promptMode = isGender ? 'gender' : 'summary';
  const videoResolution = width && height ? `${width}x${height}` : undefined;
  const promptText = buildTranslationClipboardPayload({
    mode: promptMode,
    srtText,
    videoFileName,
    videoDurationSec: durationSec,
    videoResolution,
    videoId,
    speakerSummary,
    autoAttachPrompt: true,
  });

  const txtName = `${baseName}_Prompt.txt`;
  const promptPath = path.join(bundleDir, txtName);
  fs.writeFileSync(promptPath, '\uFEFF' + promptText, 'utf8');

  const files = [videoFileName, txtName];
  const clipboardFiles = [bundledVideoPath, promptPath];

  let srtPath = null;
  if (srtText && String(srtText).trim()) {
    const srtName = `${baseName}.srt`;
    srtPath = path.join(bundleDir, srtName);
    fs.writeFileSync(srtPath, '\uFEFF' + String(srtText).trim(), 'utf8');
    files.push(srtName);
    clipboardFiles.push(srtPath);
  }

  const manifest = buildBundleManifest({
    mode: promptMode,
    videoFileName,
    durationSec,
    width,
    height,
    cueCount,
    promptCommand: AUTO_TRANSLATE_SRT_COMMAND,
    files: [...files, 'bundle_manifest.json'],
  });
  const manifestPath = path.join(bundleDir, 'bundle_manifest.json');
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2), 'utf8');

  // Avoid ZIP wrapping and path-text leakage: inject CF_HDROP (real files) + clean Prompt/SRT text
  await injectMultiTypeClipboard({
    rootDir,
    filesToCopy: clipboardFiles,
    textPayload: promptText,
  });

  return {
    bundleDir,
    videoPath: bundledVideoPath,
    promptPath,
    srtPath,
    manifestPath,
    files: clipboardFiles,
    clipboardInjected: true,
  };
}

module.exports = {
  copyVideoAndPromptToClipboard,
  exportBundlePackage,
  sanitizeFilename,
  PROMPT_GENDER,
  PROMPT_SUMMARY,
};
