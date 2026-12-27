const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { Readable } = require('stream');
const { app, BrowserWindow, ipcMain, dialog, clipboard, shell, protocol, nativeImage } = require('electron');
const { copyVideoAndPromptToClipboard, exportBundlePackage, sanitizeFilename } = require('./src/clipboard');
const { ffmpegPath, probeVideo, splitVideoIntoChunks, mergeVideos, needsPreviewTranscode, createPreviewProxy } = require('./src/media');
const { runDubbingPipeline, shutdownTtsWorker } = require('./src/dubbing');
const { loadSttConfig, saveSttConfig, extractAndTranscribeVideo } = require('./src/transcription');
const { parseSrt, parseRawTranscriptCues } = require('./src/srt');

const ROOT_DIR = __dirname;
const DEMUCS_CHECKPOINT_DIR = path.join(ROOT_DIR, 'models', 'demucs', 'hub', 'checkpoints');
const MODEL_PATH = path.join(ROOT_DIR, 'models', 'UVR_MDXNET_1_9703.onnx');
const OUTPUT_DIR = path.join(ROOT_DIR, 'output');
const TEMP_DIR = path.join(ROOT_DIR, 'temp');

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'media',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      stream: true,
      bypassCSP: true,
    },
  },
]);

let mainWindow = null;
let activeTranscodeProc = null;

function stopActiveTranscode() {
  if (activeTranscodeProc) {
    try { activeTranscodeProc.kill(); } catch {}
    activeTranscodeProc = null;
  }
}

function getMimeType(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  switch (ext) {
    case '.mp4':
    case '.m4v':
      return 'video/mp4';
    case '.mkv':
      return 'video/x-matroska';
    case '.mov':
      return 'video/quicktime';
    case '.webm':
      return 'video/webm';
    case '.avi':
      return 'video/x-msvideo';
    default:
      return 'video/mp4';
  }
}

function registerMediaProtocol() {
  protocol.handle('media', async (request) => {
    try {
      const urlObj = new URL(request.url);
      const filePath = urlObj.searchParams.get('path');
      if (!filePath || !fs.existsSync(filePath)) {
        return new Response('File not found', { status: 404 });
      }

      if (urlObj.pathname === '/transcode') {
        stopActiveTranscode();
        const startSec = Math.max(0, parseFloat(urlObj.searchParams.get('start') || '0') || 0);
        const args = ['-y'];
        if (startSec > 0) {
          args.push('-ss', startSec.toFixed(2));
        }
        args.push(
          '-i', filePath,
          '-map', '0:v:0',
          '-map', '0:a:0?',
          '-c:v', 'libx264',
          '-preset', 'ultrafast',
          '-tune', 'zerolatency',
          '-crf', '24',
          '-pix_fmt', 'yuv420p',
          '-vf', "scale='min(540,iw)':-2",
          '-c:a', 'aac',
          '-b:a', '128k',
          '-f', 'mp4',
          '-movflags', 'frag_keyframe+empty_moov+default_base_moof',
          'pipe:1'
        );

        const proc = spawn(ffmpegPath, args, { windowsHide: true });
        activeTranscodeProc = proc;
        proc.stderr.resume();
        proc.on('close', () => {
          if (activeTranscodeProc === proc) activeTranscodeProc = null;
        });

        const nodeOut = proc.stdout;
        const webStream = new ReadableStream({
          start(controller) {
            nodeOut.on('data', (chunk) => {
              try { controller.enqueue(chunk); } catch {}
            });
            nodeOut.on('end', () => {
              try { controller.close(); } catch {}
            });
            nodeOut.on('error', (err) => {
              try { controller.error(err); } catch {}
            });
          },
          cancel() {
            try { proc.kill(); } catch {}
            if (activeTranscodeProc === proc) activeTranscodeProc = null;
          },
        });

        return new Response(webStream, {
          status: 200,
          headers: {
            'Content-Type': 'video/mp4',
            'Cache-Control': 'no-cache',
          },
        });
      }

      const stat = fs.statSync(filePath);
      const fileSize = stat.size;
      const mimeType = getMimeType(filePath);
      const rangeHeader = request.headers.get('range');

      if (rangeHeader) {
        const match = rangeHeader.match(/bytes=(\d*)-(\d*)/);
        if (!match) {
          return new Response('Invalid range', { status: 416 });
        }

        let start = match[1] ? parseInt(match[1], 10) : 0;
        let end = match[2] ? parseInt(match[2], 10) : fileSize - 1;

        if (!match[1] && match[2]) {
          // Suffix range: bytes=-N
          start = Math.max(0, fileSize - parseInt(match[2], 10));
          end = fileSize - 1;
        }

        if (Number.isNaN(start) || Number.isNaN(end) || start >= fileSize || start > end) {
          return new Response(null, {
            status: 416,
            headers: { 'Content-Range': `bytes */${fileSize}` },
          });
        }

        end = Math.min(end, fileSize - 1);
        const chunkSize = end - start + 1;
        const nodeStream = fs.createReadStream(filePath, { start, end });
        const webStream = Readable.toWeb(nodeStream);

        return new Response(webStream, {
          status: 206,
          headers: {
            'Content-Range': `bytes ${start}-${end}/${fileSize}`,
            'Accept-Ranges': 'bytes',
            'Content-Length': String(chunkSize),
            'Content-Type': mimeType,
            'Cache-Control': 'no-cache',
          },
        });
      }

      const nodeStream = fs.createReadStream(filePath);
      const webStream = Readable.toWeb(nodeStream);
      return new Response(webStream, {
        status: 200,
        headers: {
          'Accept-Ranges': 'bytes',
          'Content-Length': String(fileSize),
          'Content-Type': mimeType,
          'Cache-Control': 'no-cache',
        },
      });
    } catch (err) {
      return new Response(`Media stream error: ${err.message}`, { status: 500 });
    }
  });
}

function createWindow() {
  const win = new BrowserWindow({
    width: 860,
    height: 620,
    minWidth: 780,
    minHeight: 560,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    hasShadow: true,
    resizable: true,
    show: false,
    title: 'RES AI Story Pro iOS',
    webPreferences: {
      preload: path.join(ROOT_DIR, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  // Enable native Windows 11/10 acrylic blur safely with graceful fallback
  if (process.platform === 'win32' && typeof win.setBackgroundMaterial === 'function') {
    try {
      win.setBackgroundMaterial('acrylic');
    } catch {
      // Fallback to CSS frosted glass translucency
    }
  }

  win.loadFile(path.join(ROOT_DIR, 'src', 'index.html'));

  win.once('ready-to-show', () => {
    win.show();
  });

  win.on('maximize', () => {
    win.webContents.send('window:state', { maximized: true });
  });
  win.on('unmaximize', () => {
    win.webContents.send('window:state', { maximized: false });
  });

  mainWindow = win;
}

function registerIpc() {
  ipcMain.handle('window:minimize', () => {
    if (mainWindow) mainWindow.minimize();
  });

  ipcMain.handle('window:toggleMaximize', () => {
    if (!mainWindow) return false;
    if (mainWindow.isMaximized()) {
      mainWindow.unmaximize();
      return false;
    }
    mainWindow.maximize();
    return true;
  });

  ipcMain.handle('window:close', () => {
    if (mainWindow) mainWindow.close();
  });

  ipcMain.handle('app:getStatus', () => {
    let vocalSepReady = false;
    try {
      if (fs.existsSync(DEMUCS_CHECKPOINT_DIR)) {
        const files = fs.readdirSync(DEMUCS_CHECKPOINT_DIR);
        if (files.some((f) => f.endsWith('.th') && fs.statSync(path.join(DEMUCS_CHECKPOINT_DIR, f)).size > 20 * 1024 * 1024)) {
          vocalSepReady = true;
        }
      }
      if (!vocalSepReady && fs.existsSync(MODEL_PATH) && fs.statSync(MODEL_PATH).size > 25 * 1024 * 1024) {
        vocalSepReady = true;
      }
    } catch {}
    return {
      vocalSepReady,
      outputDir: OUTPUT_DIR,
    };
  });

  ipcMain.handle('dialog:selectVideos', async () => {
    const res = await dialog.showOpenDialog(mainWindow, {
      title: 'ជ្រើសរើសវីដេអូ',
      properties: ['openFile', 'multiSelections'],
      filters: [
        { name: 'All Videos', extensions: ['mp4', 'mkv', 'mov', 'webm', 'avi', 'm4v', 'ts', 'flv', 'wmv', '3gp', 'mpeg', 'mpg', 'm2ts', 'ogv'] },
        { name: 'All Files', extensions: ['*'] },
      ],
    });
    if (res.canceled || !res.filePaths.length) return [];
    return res.filePaths;
  });

  ipcMain.handle('media:probeFiles', async (_evt, filePaths) => {
    const nonVideoExts = new Set(['.srt', '.vtt', '.txt', '.json', '.md', '.jpg', '.jpeg', '.png', '.webp', '.zip']);
    const results = [];
    for (const fp of filePaths || []) {
      if (!fp || !fs.existsSync(fp)) continue;
      const ext = path.extname(fp).toLowerCase();
      if (nonVideoExts.has(ext)) continue;
      try {
        const meta = await probeVideo(fp);
        if (!meta.durationSec && !meta.width && !meta.height) continue;
        results.push({
          path: fp,
          fileName: path.basename(fp),
          durationSec: meta.durationSec,
          width: meta.width,
          height: meta.height,
          hasAudio: meta.hasAudio,
          videoCodec: meta.videoCodec,
          pixFmt: meta.pixFmt,
          needsPreview: needsPreviewTranscode(meta, fp),
        });
      } catch {
        results.push({
          path: fp,
          fileName: path.basename(fp),
          durationSec: 0,
          width: 0,
          height: 0,
          hasAudio: true,
        });
      }
    }
    return results;
  });

  ipcMain.handle('media:getPreviewProxy', async (_evt, filePath) => {
    if (!filePath || !fs.existsSync(filePath)) {
      return { ok: false, error: 'File not found' };
    }
    try {
      const proxyPath = await createPreviewProxy(filePath, TEMP_DIR);
      return { ok: true, proxyPath };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle('clipboard:copyPrompt', async (_evt, payload) => {
    return copyVideoAndPromptToClipboard({
      ...payload,
      rootDir: ROOT_DIR,
    });
  });

  ipcMain.handle('clipboard:exportBundle', async (_evt, payload) => {
    return exportBundlePackage({
      ...payload,
      rootDir: ROOT_DIR,
    });
  });

  ipcMain.on('clipboard:startDrag', async (event, payload) => {
    try {
      const res = await copyVideoAndPromptToClipboard({
        ...payload,
        mode: payload?.mode || 'gender',
        rootDir: ROOT_DIR,
      });
      const icon = nativeImage.createFromDataURL(
        'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAH0lEQVQ4T2NkYGD4z0ABYBw1gGE0DBhGwwCYGgYAD1QBAf0v36QAAAAASUVORK5CYII='
      );
      event.sender.startDrag({
        file: res.videoPath,
        files: res.files,
        icon,
      });
    } catch {}
  });

  ipcMain.handle('media:readSubtitleFile', async (_evt, filePath) => {
    if (!filePath || !fs.existsSync(filePath)) return [];
    const raw = fs.readFileSync(filePath, 'utf8');
    return parseSrt(raw);
  });

  ipcMain.handle('stt:getConfig', () => loadSttConfig(ROOT_DIR));
  ipcMain.handle('stt:saveConfig', (_evt, cfg) => saveSttConfig(ROOT_DIR, cfg));
  ipcMain.handle('media:extractAndTranscribe', async (event, { videoPath, detectVoiceContext = true, videoContext = null }) => {
    try {
      const res = await extractAndTranscribeVideo({
        videoPath,
        rootDir: ROOT_DIR,
        detectVoiceContext: detectVoiceContext !== false,
        videoContext,
        onStage: (stage, message, audioPath) => {
          if (!event.sender.isDestroyed()) {
            event.sender.send('stt:progress', {
              videoId: videoContext?.videoId || null,
              videoPath,
              stage,
              message,
              audioPath,
            });
          }
        },
      });
      return { ...res, cues: res.srtText ? parseRawTranscriptCues(res.srtText) : [] };
    } catch (err) {
      return { ok: false, error: err.message, videoId: videoContext?.videoId || null };
    }
  });

  ipcMain.handle('clipboard:readSrt', () => {
    const raw = clipboard.readText();
    return raw ? parseSrt(raw) : [];
  });

  ipcMain.handle('dub:start', async (event, { id, videoPath, videoLabel, keepBgm, bgmVolume, srtText: explicitSrt, enableLipSync = true, preserveAudio = true }) => {
    const rawClip = clipboard.readText();
    const srtText = explicitSrt && String(explicitSrt).trim() ? String(explicitSrt) : rawClip;
    if (!srtText || !srtText.trim()) {
      return { ok: false, code: 'EMPTY_CLIPBOARD' };
    }

    try {
      const result = await runDubbingPipeline({
        videoPath,
        videoLabel,
        srtText,
        keepBgm: Boolean(keepBgm),
        bgmVolume: Number(bgmVolume) || 0.28,
        enableLipSync: enableLipSync !== false,
        preserveAudio: preserveAudio !== false,
        rootDir: ROOT_DIR,
        onProgress: (percent, stage) => {
          if (!event.sender.isDestroyed()) {
            event.sender.send('dub:progress', { id, percent, stage });
          }
        },
      });
      return { ok: true, ...result };
    } catch (err) {
      if (err.message === 'INVALID_SRT') {
        return { ok: false, code: 'INVALID_SRT' };
      }
      return { ok: false, code: 'ERROR', error: err.message };
    }
  });

  ipcMain.handle('media:splitVideo', async (event, { id, videoPath, chunkMinutes }) => {
    const splitsDir = path.join(TEMP_DIR, 'splits', `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`);
    const baseName = sanitizeFilename(path.parse(videoPath).name);
    const chunks = await splitVideoIntoChunks(videoPath, chunkMinutes, splitsDir, baseName, (pct) => {
      if (!event.sender.isDestroyed()) {
        event.sender.send('split:progress', { id, percent: pct });
      }
    });
    return chunks;
  });

  ipcMain.handle('media:mergeVideos', async (event, { filePaths }) => {
    fs.mkdirSync(OUTPUT_DIR, { recursive: true });
    const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
    const outPath = path.join(OUTPUT_DIR, `Resaistory_Merged_${stamp}.mp4`);
    await mergeVideos(filePaths, outPath, TEMP_DIR, (pct) => {
      if (!event.sender.isDestroyed()) {
        event.sender.send('merge:progress', { percent: pct });
      }
    });
    const meta = await probeVideo(outPath).catch(() => ({ durationSec: 0 }));
    return {
      outputPath: outPath,
      fileName: path.basename(outPath),
      durationSec: meta.durationSec || 0,
    };
  });

  ipcMain.handle('shell:showInFolder', async (_evt, filePath) => {
    if (filePath && fs.existsSync(filePath)) {
      shell.showItemInFolder(filePath);
      return true;
    }
    fs.mkdirSync(OUTPUT_DIR, { recursive: true });
    await shell.openPath(OUTPUT_DIR);
    return true;
  });
}

app.whenReady().then(() => {
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  fs.mkdirSync(TEMP_DIR, { recursive: true });
  try {
    fs.rmSync(path.join(TEMP_DIR, 'previews'), { recursive: true, force: true });
  } catch {}
  registerMediaProtocol();
  registerIpc();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('before-quit', () => {
  stopActiveTranscode();
  shutdownTtsWorker();
});

app.on('window-all-closed', () => {
  stopActiveTranscode();
  shutdownTtsWorker();
  if (process.platform !== 'darwin') app.quit();
});
