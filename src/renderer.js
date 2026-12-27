(() => {
  const api = window.resaistory;

  // App state
  let videos = []; // { id, path, fileName, episodeNum, chunkNum, label, durationSec, status, progress, dubbedPath, parentId }
  let selectedId = null;
  let previewMode = 'original'; // 'original' | 'dubbed'
  let activePreviewPath = '';
  let activeItemDurationSec = 0;
  let isTranscodeStream = false;
  let streamOffsetSec = 0;
  let pendingSeekSec = 0;
  let mergedPreviewItem = null;
  let isSeeking = false;
  let dragDepth = 0;
  let activeSrtCues = [];
  let activeSrtRaw = '';
  const transcodeFallbackSet = new Set();

  // DOM refs
  const appShell = document.getElementById('appShell');
  const btnMinimize = document.getElementById('btnMinimize');
  const btnMaximize = document.getElementById('btnMaximize');
  const btnClose = document.getElementById('btnClose');
  const btnToggleRgb = document.getElementById('btnToggleRgb');
  const desktopThemeBar = document.getElementById('desktopThemeBar');
  const btnToggleSrtView = document.getElementById('btnToggleSrtView');
  const desktopSrtInspector = document.getElementById('desktopSrtInspector');
  const btnCloseSrtInspector = document.getElementById('btnCloseSrtInspector');
  const btnDesktopGenerateKhmer = document.getElementById('btnDesktopGenerateKhmer');
  const btnInspectorGenerateKhmer = document.getElementById('btnInspectorGenerateKhmer');
  const inspectorSrtCount = document.getElementById('inspectorSrtCount');
  const inspectorOrigSrt = document.getElementById('inspectorOrigSrt');
  const inspectorTransSrt = document.getElementById('inspectorTransSrt');
  const inspectorSrtTable = document.getElementById('inspectorSrtTable');
  const playerContainer = document.getElementById('playerContainer');

  const videoPlayer = document.getElementById('videoPlayer');
  const playerEmpty = document.getElementById('playerEmpty');
  const playerTopHud = document.getElementById('playerTopHud');
  const playerTitle = document.getElementById('playerTitle');
  const playerTag = document.getElementById('playerTag');
  const playerSubtitle = document.getElementById('playerSubtitle');
  const playerCenterBtn = document.getElementById('playerCenterBtn');
  const seekWrap = document.getElementById('seekWrap');
  const seekFill = document.getElementById('seekFill');
  const seekThumb = document.getElementById('seekThumb');
  const btnPlayPause = document.getElementById('btnPlayPause');
  const iconPlay = document.getElementById('iconPlay');
  const iconPause = document.getElementById('iconPause');
  const timeReadout = document.getElementById('timeReadout');
  const btnMute = document.getElementById('btnMute');
  const iconVolOn = document.getElementById('iconVolOn');
  const iconVolOff = document.getElementById('iconVolOff');
  const volumeSlider = document.getElementById('volumeSlider');
  const sourceToggle = document.getElementById('sourceToggle');
  const btnSrcOriginal = document.getElementById('btnSrcOriginal');
  const btnSrcDubbed = document.getElementById('btnSrcDubbed');
  const btnOpenFolder = document.getElementById('btnOpenFolder');
  const btnExportBundle = document.getElementById('btnExportBundle');
  const desktopSttKey = document.getElementById('desktopSttKey');
  const btnDesktopAutoStt = document.getElementById('btnDesktopAutoStt');
  const desktopSttStatus = document.getElementById('desktopSttStatus');
  const desktopTranscriptSrt = document.getElementById('desktopTranscriptSrt');
  const desktopTranslateSrt = document.getElementById('desktopTranslateSrt');
  const desktopSrtTimelineGrid = document.getElementById('desktopSrtTimelineGrid');

  const btnAddVideos = document.getElementById('btnAddVideos');
  const btnSplitModal = document.getElementById('btnSplitModal');
  const btnAutoMerge = document.getElementById('btnAutoMerge');
  const mergeBtnText = document.getElementById('mergeBtnText');
  const btnClearList = document.getElementById('btnClearList');
  const toggleKeepBgm = document.getElementById('toggleKeepBgm');
  const bgmSliderWrap = document.getElementById('bgmSliderWrap');
  const bgmVolSlider = document.getElementById('bgmVolSlider');
  const bgmVolLabel = document.getElementById('bgmVolLabel');
  const aiStatusPill = document.getElementById('aiStatusPill');
  const toggleVoiceContext = document.getElementById('toggleVoiceContext');
  const toggleLipSync = document.getElementById('toggleLipSync');
  const togglePreserveAudio = document.getElementById('togglePreserveAudio');
  const syncTelemetryBadge = document.getElementById('syncTelemetryBadge');

  const queueEmpty = document.getElementById('queueEmpty');
  const queueList = document.getElementById('queueList');
  const dropOverlay = document.getElementById('dropOverlay');

  const splitModal = document.getElementById('splitModal');
  const splitVideoList = document.getElementById('splitVideoList');
  const customSplitMin = document.getElementById('customSplitMin');
  const btnCloseSplitModal = document.getElementById('btnCloseSplitModal');
  const btnCancelSplit = document.getElementById('btnCancelSplit');
  const btnConfirmSplit = document.getElementById('btnConfirmSplit');
  const toastStack = document.getElementById('toastStack');

  // Utilities
  function uid() {
    return `v_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  }

  function formatTime(sec) {
    const s = Math.max(0, Math.floor(Number(sec) || 0));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const rem = s % 60;
    if (h > 0) {
      return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
    }
    return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  }

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function extractEpisodeNumber(fileName) {
    const base = fileName.replace(/\.[^/.]+$/, '').trim();
    // Explicit episode markers first (Ep01, Episode 5, ភាគ 3, Part 2, #4)
    const explicit = base.match(/(?:episode|ep|ភាគ|part|vol|ch|#|e)\s*[-_.]?\s*(\d+)/i);
    if (explicit) return parseInt(explicit[1], 10);

    // Pure leading/standalone number (e.g. "1.mp4", "09 - drama.mp4", "10.mp4")
    const leading = base.match(/^(\d+)(?:\D|$)/);
    if (leading) return parseInt(leading[1], 10);

    // Trailing number (e.g. "drama_10.mp4")
    const trailing = base.match(/(\d+)$/);
    if (trailing) return parseInt(trailing[1], 10);

    // Any number in filename
    const anyNum = base.match(/(\d+)/);
    if (anyNum) return parseInt(anyNum[1], 10);

    return null;
  }

  function makeLabel(epNum, chunkNum) {
    const ep = `វីដេអូ ${pad2(epNum)}`;
    if (chunkNum && chunkNum > 0) {
      return `${ep}(${pad2(chunkNum)})`;
    }
    return ep;
  }

  function sortVideosNaturally() {
    videos.sort((a, b) => {
      if (a.episodeNum !== b.episodeNum) return a.episodeNum - b.episodeNum;
      const ca = a.chunkNum || 0;
      const cb = b.chunkNum || 0;
      if (ca !== cb) return ca - cb;
      return a.fileName.localeCompare(b.fileName, undefined, { numeric: true, sensitivity: 'base' });
    });
  }

  function showToast(message, type = 'info', duration = 3600) {
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    const icon = type === 'success' ? '✅' : type === 'warning' ? '⚠️' : type === 'error' ? '❌' : '✨';
    el.innerHTML = `<span>${icon}</span><span>${escapeHtml(message)}</span>`;
    toastStack.appendChild(el);
    setTimeout(() => {
      el.classList.add('fade-out');
      setTimeout(() => el.remove(), 260);
    }, duration);
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // ================= WINDOW CONTROLS =================
  btnMinimize.addEventListener('click', () => api.minimize());
  btnMaximize.addEventListener('click', () => api.toggleMaximize());
  btnClose.addEventListener('click', () => api.close());

  if (btnToggleRgb) {
    btnToggleRgb.addEventListener('click', () => {
      const active = appShell.classList.toggle('rgb-glow-active');
      if (playerContainer) playerContainer.classList.toggle('rgb-glow-active', active);
      btnToggleRgb.classList.toggle('active', active);
    });
  }

  if (desktopThemeBar) {
    desktopThemeBar.querySelectorAll('.theme-chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        const mode = chip.dataset.theme || 'dark';
        document.body.classList.remove('theme-light', 'theme-indigo', 'theme-rgb');
        if (mode !== 'dark') {
          document.body.classList.add(`theme-${mode}`);
        }
        desktopThemeBar.querySelectorAll('.theme-chip').forEach((c) => c.classList.remove('active'));
        chip.classList.add('active');
        const enableRgb = mode === 'rgb';
        appShell.classList.toggle('rgb-glow-active', enableRgb);
        if (playerContainer) playerContainer.classList.toggle('rgb-glow-active', enableRgb);
        if (btnToggleRgb) btnToggleRgb.classList.toggle('active', enableRgb);
      });
    });
  }
  api.onWindowState(({ maximized }) => {
    appShell.classList.toggle('maximized', Boolean(maximized));
    btnMaximize.textContent = maximized ? '❐' : '□';
  });

  // ================= BGM TOGGLE & STATUS =================
  function updateBgmUi() {
    bgmVolLabel.textContent = `${bgmVolSlider.value}%`;
    bgmSliderWrap.classList.toggle('dimmed', !toggleKeepBgm.checked);
  }
  toggleKeepBgm.addEventListener('change', updateBgmUi);
  bgmVolSlider.addEventListener('input', updateBgmUi);
  updateBgmUi();

  api.getStatus().then(({ vocalSepReady }) => {
    if (vocalSepReady) {
      aiStatusPill.textContent = 'រួចរាល់';
      aiStatusPill.classList.remove('offline');
    } else {
      aiStatusPill.textContent = 'មិនទាន់មាន';
      aiStatusPill.classList.add('offline');
    }
  });

  // ================= LEFT 9:16 VIDEO PLAYER =================
  function updatePlayIcons() {
    const paused = videoPlayer.paused;
    iconPlay.classList.toggle('hidden', !paused);
    iconPause.classList.toggle('hidden', paused);
  }

  function flashCenterIcon(isPlaying) {
    playerCenterBtn.classList.remove('hidden');
    playerCenterBtn.innerHTML = isPlaying
      ? '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.14v14l11-7-11-7z"/></svg>'
      : '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M6 5h4v14H6V5zm8 0h4v14h-4V5z"/></svg>';
    playerCenterBtn.style.animation = 'none';
    void playerCenterBtn.offsetWidth;
    playerCenterBtn.style.animation = '';
    setTimeout(() => playerCenterBtn.classList.add('hidden'), 430);
  }

  function playSourceUrl(filePath) {
    isTranscodeStream = false;
    streamOffsetSec = 0;
    const mediaUrl = api.toMediaUrl(filePath);
    videoPlayer.src = mediaUrl;
    videoPlayer.load();
    videoPlayer.play().catch(() => {});
  }

  function playTranscodeStream(filePath, startSec = 0) {
    isTranscodeStream = true;
    streamOffsetSec = Math.max(0, Number(startSec) || 0);
    const mediaUrl = api.toTranscodeUrl(filePath, streamOffsetSec);
    videoPlayer.src = mediaUrl;
    videoPlayer.load();
    videoPlayer.play().catch(() => {});
  }

  function loadVideoIntoPlayer(item, preferredMode = null) {
    if (!item) {
      videoPlayer.pause();
      videoPlayer.removeAttribute('src');
      videoPlayer.load();
      activePreviewPath = '';
      activeItemDurationSec = 0;
      activeSrtRaw = '';
      activeSrtCues = [];
      if (desktopTranscriptSrt) desktopTranscriptSrt.value = '';
      if (desktopTranslateSrt) desktopTranslateSrt.value = '';
      if (syncTelemetryBadge) syncTelemetryBadge.textContent = 'AI Sync Ready';
      renderDesktopSrtGrid();
      isTranscodeStream = false;
      streamOffsetSec = 0;
      playerEmpty.classList.remove('hidden');
      playerTopHud.classList.add('hidden');
      sourceToggle.classList.add('hidden');
      timeReadout.textContent = '00:00 / 00:00';
      seekFill.style.width = '0%';
      seekThumb.style.left = '0%';
      updatePlayIcons();
      return;
    }

    const hasDubbed = Boolean(item.dubbedPath && item.status === 'done');
    if (preferredMode === 'dubbed' && hasDubbed) {
      previewMode = 'dubbed';
    } else if (preferredMode === 'original') {
      previewMode = 'original';
    } else {
      previewMode = hasDubbed ? 'dubbed' : 'original';
    }

    const targetPath = previewMode === 'dubbed' && hasDubbed ? item.dubbedPath : item.path;
    activePreviewPath = targetPath;
    activeItemDurationSec = item.durationSec || 0;

    // SRT State Retention: restore this specific video's bound SRT & context state
    activeSrtRaw = item.translateSrtRaw || item.srtRaw || '';
    activeSrtCues = Array.isArray(item.srtCues) ? item.srtCues : [];
    if (desktopTranscriptSrt) {
      desktopTranscriptSrt.value = item.srtRaw || '';
    }
    if (desktopTranslateSrt) {
      desktopTranslateSrt.value = item.translateSrtRaw || '';
    }
    if (desktopSttStatus) {
      desktopSttStatus.textContent =
        item.sttStatusText ||
        (activeSrtCues.length > 0
          ? `SRT ភ្ជាប់វីដេអូ (${activeSrtCues.length} ឃ្លា)`
          : `ភ្ជាប់វីដេអូ៖ ${item.fileName}`);
    }
    if (syncTelemetryBadge) {
      syncTelemetryBadge.textContent = item.contextSummary || 'AI Sync Ready';
    }
    renderDesktopSrtGrid();

    playerEmpty.classList.add('hidden');
    playerTopHud.classList.remove('hidden');
    playerTitle.textContent = item.label;
    playerTag.textContent = previewMode === 'dubbed' ? 'Dubbed' : 'ដើម';
    playerTag.classList.toggle('dubbed', previewMode === 'dubbed');

    if (hasDubbed) {
      sourceToggle.classList.remove('hidden');
      btnSrcOriginal.classList.toggle('active', previewMode === 'original');
      btnSrcDubbed.classList.toggle('active', previewMode === 'dubbed');
    } else {
      sourceToggle.classList.add('hidden');
    }

    if (item.proxyPath && previewMode === 'original') {
      playSourceUrl(item.proxyPath);
    } else if ((item.needsPreview && previewMode === 'original') || transcodeFallbackSet.has(targetPath)) {
      playTranscodeStream(targetPath, 0);
    } else {
      playSourceUrl(targetPath);
    }
  }

  function togglePlayPause() {
    if (!activePreviewPath) return;
    if (videoPlayer.paused) {
      videoPlayer.play().catch(() => {});
      flashCenterIcon(true);
    } else {
      videoPlayer.pause();
      flashCenterIcon(false);
    }
  }

  btnPlayPause.addEventListener('click', togglePlayPause);
  videoPlayer.addEventListener('click', togglePlayPause);
  videoPlayer.addEventListener('play', updatePlayIcons);
  videoPlayer.addEventListener('pause', updatePlayIcons);
  videoPlayer.addEventListener('ended', updatePlayIcons);

  videoPlayer.addEventListener('timeupdate', () => {
    if (isSeeking) return;
    const rawDur = Number.isFinite(videoPlayer.duration) ? videoPlayer.duration : 0;
    const dur = isTranscodeStream && activeItemDurationSec > 0 ? activeItemDurationSec : (rawDur || activeItemDurationSec || 0);
    const cur = isTranscodeStream ? streamOffsetSec + (videoPlayer.currentTime || 0) : (videoPlayer.currentTime || 0);
    const pct = dur > 0 ? Math.min(100, (cur / dur) * 100) : 0;
    seekFill.style.width = `${pct}%`;
    seekThumb.style.left = `${pct}%`;
    timeReadout.textContent = `${formatTime(cur)} / ${formatTime(dur)}`;
    if (playerSubtitle || desktopSrtTimelineGrid) {
      const curMs = Math.round(cur * 1000);
      const cue = activeSrtCues.find((c) => curMs >= c.startMs && curMs <= c.endMs) || null;
      if (playerSubtitle) {
        if (cue) {
          playerSubtitle.textContent = cue.text;
          playerSubtitle.classList.remove('hidden');
        } else {
          playerSubtitle.classList.add('hidden');
        }
      }
      if (desktopSrtTimelineGrid && !desktopSrtTimelineGrid.classList.contains('hidden')) {
        desktopSrtTimelineGrid.querySelectorAll('.desktop-srt-row').forEach((row) => {
          row.classList.toggle('active', Boolean(cue && Number(row.dataset.index) === cue.index));
        });
      }
    }
  });

  videoPlayer.addEventListener('loadedmetadata', () => {
    const rawDur = Number.isFinite(videoPlayer.duration) ? videoPlayer.duration : 0;
    const dur = isTranscodeStream && activeItemDurationSec > 0 ? activeItemDurationSec : (rawDur || activeItemDurationSec || 0);
    const cur = isTranscodeStream ? streamOffsetSec + (videoPlayer.currentTime || 0) : (videoPlayer.currentTime || 0);
    timeReadout.textContent = `${formatTime(cur)} / ${formatTime(dur)}`;
  });

  videoPlayer.addEventListener('loadeddata', () => {
    if (
      activePreviewPath &&
      !isTranscodeStream &&
      !transcodeFallbackSet.has(activePreviewPath) &&
      (videoPlayer.videoWidth === 0 || videoPlayer.videoHeight === 0)
    ) {
      transcodeFallbackSet.add(activePreviewPath);
      playTranscodeStream(activePreviewPath, 0);
    }
  });

  videoPlayer.addEventListener('error', () => {
    if (activePreviewPath && !isTranscodeStream && !transcodeFallbackSet.has(activePreviewPath)) {
      transcodeFallbackSet.add(activePreviewPath);
      playTranscodeStream(activePreviewPath, 0);
    }
  });

  function seekFromEvent(e, commit = true) {
    const rect = seekWrap.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const rawDur = Number.isFinite(videoPlayer.duration) ? videoPlayer.duration : 0;
    const dur = isTranscodeStream && activeItemDurationSec > 0 ? activeItemDurationSec : (rawDur || activeItemDurationSec || 0);
    seekFill.style.width = `${ratio * 100}%`;
    seekThumb.style.left = `${ratio * 100}%`;
    if (dur > 0) {
      const targetSec = ratio * dur;
      pendingSeekSec = targetSec;
      timeReadout.textContent = `${formatTime(targetSec)} / ${formatTime(dur)}`;
      if (!isTranscodeStream) {
        videoPlayer.currentTime = targetSec;
      } else if (commit) {
        playTranscodeStream(activePreviewPath, targetSec);
      }
    }
  }

  seekWrap.addEventListener('mousedown', (e) => {
    if (!activePreviewPath) return;
    isSeeking = true;
    seekFromEvent(e, false);
  });
  window.addEventListener('mousemove', (e) => {
    if (isSeeking) seekFromEvent(e, false);
  });
  window.addEventListener('mouseup', () => {
    if (isSeeking && isTranscodeStream && activePreviewPath) {
      playTranscodeStream(activePreviewPath, pendingSeekSec);
    }
    isSeeking = false;
  });

  function updateVolIcons() {
    const muted = videoPlayer.muted || videoPlayer.volume === 0;
    iconVolOn.classList.toggle('hidden', muted);
    iconVolOff.classList.toggle('hidden', !muted);
  }

  volumeSlider.addEventListener('input', () => {
    videoPlayer.volume = parseFloat(volumeSlider.value);
    videoPlayer.muted = videoPlayer.volume === 0;
    updateVolIcons();
  });

  btnMute.addEventListener('click', () => {
    videoPlayer.muted = !videoPlayer.muted;
    updateVolIcons();
  });

  btnSrcOriginal.addEventListener('click', () => {
    const item = videos.find((v) => v.id === selectedId);
    if (item) loadVideoIntoPlayer(item, 'original');
  });

  btnSrcDubbed.addEventListener('click', () => {
    const item = videos.find((v) => v.id === selectedId);
    if (item && item.dubbedPath) loadVideoIntoPlayer(item, 'dubbed');
  });

  if (btnExportBundle) {
    btnExportBundle.addEventListener('click', async () => {
      const item = videos.find((v) => v.id === selectedId);
      const targetPath = item?.dubbedPath || item?.path;
      if (!targetPath) {
        showToast('សូមជ្រើសរើសវីដេអូជាមុនសិន!', 'warning');
        return;
      }
      try {
        const res = await api.exportBundle({
          videoPath: targetPath,
          mode: 'gender',
          srtText: item.srtRaw || activeSrtRaw,
          durationSec: item?.durationSec || 0,
          width: item?.width || 0,
          height: item?.height || 0,
          cueCount: (item.srtCues || activeSrtCues).length,
          videoId: item.id,
          speakerSummary: item.contextSummary,
        });
        const count = res?.files?.length || 2;
        showToast(
          `បាន Copy Prompt (+ ឯកសារភ្ជាប់ ${count} Files) — សូម Upload វីដេអូដោយផ្ទាល់ តាមប៊ូតុន ‘+’ ចូលទៅក្នុង Gemini សិន មុននឹង Paste`,
          'success',
          4800
        );
      } catch (err) {
        showToast(`បរាជ័យក្នុងការ Copy Bundle: ${err.message}`, 'error', 4200);
      }
    });

    btnExportBundle.addEventListener('dragstart', (e) => {
      e.preventDefault();
      const item = videos.find((v) => v.id === selectedId);
      const targetPath = item?.dubbedPath || item?.path;
      if (targetPath) {
        api.startFileDrag({
          videoPath: targetPath,
          mode: 'gender',
          srtText: item.srtRaw || activeSrtRaw,
          durationSec: item?.durationSec || 0,
          width: item?.width || 0,
          height: item?.height || 0,
          videoId: item.id,
          speakerSummary: item.contextSummary,
        });
      }
    });
  }

  btnOpenFolder.addEventListener('click', () => {
    if (mergedPreviewItem && activePreviewPath === mergedPreviewItem.path) {
      api.showInFolder(mergedPreviewItem.path);
      return;
    }
    const item = videos.find((v) => v.id === selectedId);
    const target = item?.dubbedPath || item?.path || '';
    api.showInFolder(target);
  });

  if (api.onSttProgress) {
    api.onSttProgress(({ videoId, message }) => {
      if (videoId) {
        const owner = videos.find((v) => v.id === videoId);
        if (owner && message) owner.sttStatusText = message;
      }
      if ((!videoId || videoId === selectedId) && desktopSttStatus && message) {
        desktopSttStatus.textContent = message;
      }
    });
  }

  if (desktopSttKey) {
    api.getSttConfig().then((cfg) => {
      if (cfg && cfg.apiKey) desktopSttKey.value = cfg.apiKey;
    }).catch(() => {});
    desktopSttKey.addEventListener('change', async () => {
      const nextKey = desktopSttKey.value || '';
      await api.saveSttConfig({ provider: 'auto', apiKey: nextKey }).catch(() => {});
      if (nextKey.trim() && !(desktopTranscriptSrt?.value || '').trim()) {
        const curItem = videos.find((v) => v.id === selectedId);
        if (curItem) {
          void runDesktopAutoStt(curItem);
        }
      }
    });
  }

  async function runDesktopAutoStt(videoTarget) {
    const targetItem =
      typeof videoTarget === 'string'
        ? videos.find((v) => v.path === videoTarget) || { path: videoTarget, id: selectedId, fileName: videoTarget.split(/[\\/]/).pop() }
        : videoTarget;
    if (!targetItem?.path) return;
    const targetId = targetItem.id;

    if (btnDesktopAutoStt) {
      btnDesktopAutoStt.disabled = true;
      btnDesktopAutoStt.textContent = 'STT...';
    }
    const startMsg = `កំពុងទាញយក Audio & បញ្ជូន Video Context (${targetItem.fileName}) ទៅ AI...`;
    if (targetItem.id) targetItem.sttStatusText = startMsg;
    if (desktopSttStatus && (!targetId || selectedId === targetId)) {
      desktopSttStatus.textContent = startMsg;
    }

    try {
      const res = await api.extractAndTranscribe({
        videoPath: targetItem.path,
        detectVoiceContext: toggleVoiceContext ? toggleVoiceContext.checked : true,
        videoContext: {
          videoId: targetId,
          videoFileName: targetItem.fileName,
          durationSec: targetItem.durationSec || 0,
          width: targetItem.width || 0,
          height: targetItem.height || 0,
        },
      });
      const owner = videos.find((v) => v.id === targetId) || targetItem;
      if (res && res.ok) {
        if (res.audioPath) owner.extractedAudioPath = res.audioPath;
        if (res.srtText) {
          const cues = res.cues || [];
          const summary = res.contextAnalysis?.summary || '';
          const statusMsg =
            `ទាញយក Audio & បំប្លែង SRT រួចរាល់ (${cues.length} ឃ្លា)` +
            (summary ? ` • ${summary}` : '');

          // Bind SRT & Context directly to owner item (retains per-video sync even if user switches videos)
          owner.srtRaw = res.srtText;
          owner.srtCues = cues;
          owner.contextSummary = summary || owner.contextSummary;
          owner.sttStatusText = statusMsg;

          if (!targetId || selectedId === targetId) {
            activeSrtRaw = res.srtText;
            activeSrtCues = cues;
            if (desktopTranscriptSrt) {
              desktopTranscriptSrt.value = res.srtText;
              desktopTranscriptSrt.scrollTop = 0;
            }
            if (desktopSttStatus) desktopSttStatus.textContent = statusMsg;
            if (syncTelemetryBadge && summary) syncTelemetryBadge.textContent = summary;
            renderDesktopSrtGrid();
          }
          showToast(
            `${owner.label || owner.fileName}: បំប្លែង SRT រួចរាល់ (${cues.length} ឃ្លា)!` +
              (summary ? ` • ${summary}` : ''),
            'success',
            3600
          );
        } else if (res.needsKey) {
          const needMsg = 'ទាញយក Audio Track & Context រួចរាល់ — សូមបញ្ចូល Whisper/Gemini Key ដើម្បី Auto-SRT';
          owner.sttStatusText = needMsg;
          if (desktopSttStatus && (!targetId || selectedId === targetId)) {
            desktopSttStatus.textContent = needMsg;
          }
          showToast('ទាញយក Audio Track រួចរាល់! បញ្ចូល Whisper/Gemini Key ដើម្បី Auto-SRT', 'info', 3000);
        }
      } else if (res && res.error) {
        const errMsg = `STT Error: ${res.error}`;
        owner.sttStatusText = errMsg;
        if (desktopSttStatus && (!targetId || selectedId === targetId)) {
          desktopSttStatus.textContent = errMsg;
        }
        showToast(`STT: ${res.error}`, 'error', 3600);
      }
    } catch (err) {
      const errMsg = `STT Error: ${err?.message || err}`;
      if (desktopSttStatus && (!targetId || selectedId === targetId)) {
        desktopSttStatus.textContent = errMsg;
      }
    } finally {
      if (btnDesktopAutoStt) {
        btnDesktopAutoStt.disabled = false;
        btnDesktopAutoStt.textContent = 'Auto SRT';
      }
    }
  }

  if (btnDesktopAutoStt) {
    btnDesktopAutoStt.addEventListener('click', () => {
      const item = videos.find((v) => v.id === selectedId);
      if (!item) {
        showToast('សូមជ្រើសរើសវីដេអូជាមុនសិន!', 'warning');
        return;
      }
      void runDesktopAutoStt(item);
    });
  }

  function cleanDesktopMixedScript(text) {
    let clean = String(text || '')
      .replace(/<[^>]+>/g, '')
      .replace(/[*_`~#♪♫🎵🎶]/g, ' ')
      .replace(/[\u4E00-\u9FFF\u3400-\u4DBF\u3000-\u303F\u3040-\u30FF\uAC00-\uD7AF\u1100-\u11FF\u3130-\u318F\u0E00-\u0EFF\u0400-\u04FF\u0600-\u06FF\uFF00-\uFFEF]/g, ' ')
      .replace(/[āáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜĀÁǍÀĒÉĚÈĪÍǏÌŌÓǑÒŪÚǓÙǕǗǙǛ]/g, ' ');
    if (/[\u1780-\u17FF]/.test(clean)) {
      clean = clean
        .replace(/\(\s*[A-Za-z][^)]*\)/g, ' ')
        .replace(/\[\s*[A-Za-z][^\]]*\]/g, ' ')
        .replace(/[A-Za-z]+/g, ' ');
    }
    return clean.replace(/\s+/g, ' ').trim();
  }

  function parseDesktopSrtQuick(raw, stripForeign = false) {
    if (!raw || !raw.trim()) return [];
    const blocks = raw.replace(/\r\n/g, '\n').split(/\n{2,}/);
    const out = [];
    const toMs = (t) => {
      const parts = t.trim().replace(',', '.').split(':');
      if (parts.length === 3) return Math.round(((+parts[0] || 0) * 3600 + (+parts[1] || 0) * 60 + (parseFloat(parts[2]) || 0)) * 1000);
      if (parts.length === 2) return Math.round(((+parts[0] || 0) * 60 + (parseFloat(parts[1]) || 0)) * 1000);
      return 0;
    };
    for (const b of blocks) {
      const lines = b.split('\n').map((l) => l.trim()).filter(Boolean);
      const tsLine = lines.find((l) => l.includes('-->'));
      if (!tsLine) continue;
      const m = tsLine.match(/([\d:,.]+)\s*-->\s*([\d:,.]+)/);
      if (!m) continue;
      const tsIdx = lines.indexOf(tsLine);
      const bodyRaw = lines.slice(tsIdx + 1).join(' ');
      if (!bodyRaw) continue;
      let speaker = 'អ្នកនិទាន';
      const tagMatch = bodyRaw.match(/^\s*(?:\(([^()]{1,24})\)|\[([^\[\]]{1,24})\]|([^\s:]{1,20})\s*:)\s*/);
      if (tagMatch) speaker = (tagMatch[1] || tagMatch[2] || tagMatch[3] || speaker).trim();
      const rawBodyText = bodyRaw.replace(/^\s*(?:\([^()]{1,24}\)|\[[^\[\]]{1,24}\]|[^\s:]{1,20}\s*:)\s*/, '').trim() || bodyRaw;
      const text = stripForeign ? cleanDesktopMixedScript(rawBodyText) : rawBodyText.replace(/\s+/g, ' ').trim();
      if (!text) continue;
      out.push({ index: out.length + 1, startMs: toMs(m[1]), endMs: toMs(m[2]), speaker, text });
    }
    return out;
  }

  const DESKTOP_SPEAKER_THEMES = [
    { accent: '#EC4899', border: '#F472B6', bg: 'rgba(236, 72, 153, 0.16)', text: '#F9A8D4' },
    { accent: '#38BDF8', border: '#60A5FA', bg: 'rgba(56, 189, 248, 0.16)', text: '#BAE6FD' },
    { accent: '#14B8A6', border: '#2DD4BF', bg: 'rgba(20, 184, 166, 0.16)', text: '#99F6E4' },
    { accent: '#F59E0B', border: '#FBBF24', bg: 'rgba(245, 158, 11, 0.16)', text: '#FDE68A' },
    { accent: '#A855F7', border: '#C084FC', bg: 'rgba(168, 85, 247, 0.16)', text: '#E9D5FF' },
    { accent: '#10B981', border: '#34D399', bg: 'rgba(16, 185, 129, 0.16)', text: '#A7F3D0' },
    { accent: '#F43F5E', border: '#FB7185', bg: 'rgba(244, 63, 94, 0.16)', text: '#FECDD3' },
  ];

  function getDesktopSpeakerTheme(speaker) {
    const s = (speaker || '').trim();
    if (/តួបន្ទាប់ប្រុស|បន្ទាប់/i.test(s)) return DESKTOP_SPEAKER_THEMES[0];
    if (/លោកយាយ|ម៉ាក់|ម្តាយ|grandma|mother/i.test(s)) return DESKTOP_SPEAKER_THEMES[1];
    if (/តួឯកស្រី|កូនស្រី|នាង|ស្រី/i.test(s) && !/តួរង/.test(s)) return DESKTOP_SPEAKER_THEMES[2];
    if (/តួរងប្រុស|ប្រុស/i.test(s) && !/អ្នកនិទាន/.test(s)) return DESKTOP_SPEAKER_THEMES[3];
    if (/តួរងស្រី|អ្នកនិទាន|narrator/i.test(s)) return DESKTOP_SPEAKER_THEMES[4];
    let hash = 0;
    for (let i = 0; i < s.length; i++) hash = (hash * 31 + s.charCodeAt(i)) >>> 0;
    return DESKTOP_SPEAKER_THEMES[hash % DESKTOP_SPEAKER_THEMES.length];
  }

  function formatInlineSrtTime(ms) {
    const clamped = Math.max(0, Math.round(ms));
    const m = Math.floor(clamped / 60000);
    const s = Math.floor((clamped % 60000) / 1000);
    const rem = clamped % 1000;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(rem).padStart(3, '0')}`;
  }

  function renderSrtGridInto(container, emptyText) {
    if (!container) return 0;
    const origRaw = desktopTranscriptSrt?.value || '';
    const transRaw = desktopTranslateSrt?.value || '';
    const origCues = parseDesktopSrtQuick(origRaw, false);
    const transCues = parseDesktopSrtQuick(transRaw, true);
    const hasDual = origCues.length > 0 && transCues.length > 0;
    const primaryCues = transCues.length > 0 ? transCues : (origCues.length > 0 ? origCues : activeSrtCues);

    if (!primaryCues || primaryCues.length === 0) {
      if (emptyText) {
        container.classList.remove('hidden');
        container.innerHTML = `<div style="padding:18px;text-align:center;color:#94a3b8;font-size:12px;">${escapeHtml(emptyText)}</div>`;
      } else {
        container.classList.add('hidden');
        container.innerHTML = '';
      }
      return 0;
    }

    container.classList.remove('hidden');
    container.innerHTML =
      `<div class="desktop-srt-panel-head"><span>${hasDual ? `Transcript ដើម ↔ បកប្រែ (ស្អាត) • ${primaryCues.length} បន្ទាត់` : `បន្ទាត់សន្ទនា (SOT) • ${primaryCues.length} បន្ទាត់`}</span><span style="color:#38bdf8;font-size:10px;">Speaker Overlay Panel</span></div>` +
      `<div class="desktop-srt-col-head">` +
      `<span style="flex:0 0 20px;text-align:center;">#</span>` +
      `<span style="flex:0 0 58px;">ចាប់ផ្ដើម</span>` +
      `<span style="flex:0 0 58px;">បញ្ចប់</span>` +
      `<span style="flex:0 0 88px;">តួអង្គ</span>` +
      `<span style="flex:0 0 18px;"></span>` +
      (hasDual
        ? `<span style="flex:0.9 1 0%;min-width:0;">Transcript ដើម</span><span style="flex:1.1 1 0%;min-width:0;color:#38bdf8;">បកប្រែ (ស្អាត)</span>`
        : `<span style="flex:1 1 0%;min-width:0;">អត្ថន័យ &amp; បរិបទ</span>`) +
      `</div>`;

    for (let i = 0; i < primaryCues.length; i++) {
      const cue = primaryCues[i];
      const matchedOrig = hasDual
        ? (origCues.length === transCues.length
            ? origCues[i]
            : origCues.find((o) => Math.min(cue.endMs, o.endMs) > Math.max(cue.startMs, o.startMs)))
        : null;
      const spk =
        cue.speaker !== 'អ្នកនិទាន' || !matchedOrig?.speaker
          ? cue.speaker || 'អ្នកនិទាន'
          : matchedOrig.speaker;

      const row = document.createElement('div');
      row.className = 'desktop-srt-row';
      row.dataset.index = String(cue.index);
      const th = getDesktopSpeakerTheme(spk);
      const textHtml = hasDual
        ? `<span class="desktop-srt-orig" title="${escapeHtml(matchedOrig?.text || '')}">${escapeHtml(matchedOrig?.text || '—')}</span>` +
          `<span class="desktop-srt-trans" title="${escapeHtml(cue.text)}">${escapeHtml(cue.text)}</span>`
        : `<span class="desktop-srt-text" title="${escapeHtml(cue.text)}">${escapeHtml(cue.text)}</span>`;

      row.innerHTML =
        `<span class="desktop-srt-idx" style="background:${th.accent};">${cue.index}</span>` +
        `<span class="desktop-srt-time">${formatInlineSrtTime(cue.startMs)}</span>` +
        `<span class="desktop-srt-time">${formatInlineSrtTime(cue.endMs)}</span>` +
        `<span class="desktop-srt-speaker" style="background:${th.bg};border:1px solid ${th.border};color:${th.text};" title="${escapeHtml(spk)}">` +
        `<span class="desktop-srt-dot" style="background:${th.accent};"></span>${escapeHtml(spk)}</span>` +
        `<span class="desktop-srt-play">▶</span>` +
        textHtml;
      row.addEventListener('click', () => {
        if (!isTranscodeStream && activePreviewPath) {
          videoPlayer.currentTime = Math.max(0, (cue.startMs || 0) / 1000);
        }
      });
      container.appendChild(row);
    }
    return primaryCues.length;
  }

  function renderDesktopSrtGrid() {
    const inlineCount = renderSrtGridInto(desktopSrtTimelineGrid, null);
    if (desktopSrtInspector && !desktopSrtInspector.classList.contains('hidden')) {
      const inspCount = renderSrtGridInto(
        inspectorSrtTable,
        'មិនទាន់មានទិន្នន័យ SRT ទេ — សូម Paste ឬ Auto-Transcribe វីដេអូជាមុនសិន'
      );
      if (inspectorSrtCount) inspectorSrtCount.textContent = `${inspCount} បន្ទាត់`;
    } else if (inspectorSrtCount) {
      inspectorSrtCount.textContent = `${inlineCount} បន្ទាត់`;
    }
  }

  function setDesktopSrtInspectorOpen(isOpen) {
    if (!desktopSrtInspector || !btnToggleSrtView) return;
    if (isOpen) {
      if (inspectorOrigSrt && desktopTranscriptSrt) inspectorOrigSrt.value = desktopTranscriptSrt.value;
      if (inspectorTransSrt && desktopTranslateSrt) inspectorTransSrt.value = desktopTranslateSrt.value;
      desktopSrtInspector.classList.remove('hidden');
      btnToggleSrtView.classList.add('srt-active');
      btnToggleSrtView.textContent = 'SRT • ផ្ទាំងដើម';
      renderDesktopSrtGrid();
    } else {
      desktopSrtInspector.classList.add('hidden');
      btnToggleSrtView.classList.remove('srt-active');
      btnToggleSrtView.textContent = 'មើល SRT';
    }
  }

  if (btnToggleSrtView) {
    btnToggleSrtView.addEventListener('click', () => {
      const currentlyOpen = desktopSrtInspector && !desktopSrtInspector.classList.contains('hidden');
      setDesktopSrtInspectorOpen(!currentlyOpen);
    });
  }
  if (btnCloseSrtInspector) {
    btnCloseSrtInspector.addEventListener('click', () => setDesktopSrtInspectorOpen(false));
  }
  if (inspectorOrigSrt) {
    inspectorOrigSrt.addEventListener('input', () => {
      if (desktopTranscriptSrt) desktopTranscriptSrt.value = inspectorOrigSrt.value;
      syncDesktopSrtInputs();
    });
  }
  if (inspectorTransSrt) {
    inspectorTransSrt.addEventListener('input', () => {
      if (desktopTranslateSrt) desktopTranslateSrt.value = inspectorTransSrt.value;
      syncDesktopSrtInputs();
    });
  }

  function syncDesktopSrtInputs() {
    const origVal = desktopTranscriptSrt?.value || '';
    const transVal = desktopTranslateSrt?.value || '';
    activeSrtRaw = transVal.trim() ? transVal : origVal;
    const cleaned = parseDesktopSrtQuick(activeSrtRaw, Boolean(transVal.trim()));
    activeSrtCues = cleaned.length > 0 ? cleaned : parseDesktopSrtQuick(origVal, false);
    const curItem = videos.find((v) => v.id === selectedId);
    if (curItem) {
      curItem.srtRaw = origVal;
      curItem.translateSrtRaw = transVal;
      curItem.srtCues = activeSrtCues;
    }
    renderDesktopSrtGrid();
  }

  if (desktopTranscriptSrt) {
    desktopTranscriptSrt.addEventListener('input', syncDesktopSrtInputs);
  }
  if (desktopTranslateSrt) {
    desktopTranslateSrt.addEventListener('input', syncDesktopSrtInputs);
  }

  // ================= ADD VIDEOS & DRAG-DROP =================
  async function addVideoPaths(rawPaths, dropOpts = {}) {
    if (!rawPaths || !rawPaths.length) return;
    const existingSet = new Set(videos.map((v) => v.path.toLowerCase()));
    const freshPaths = rawPaths.filter((p) => p && !existingSet.has(p.toLowerCase()));
    if (!freshPaths.length) {
      showToast('វីដេអូទាំងនេះមាននៅក្នុងបញ្ជីរួចហើយ!', 'warning');
      return;
    }

    const probed = await api.probeFiles(freshPaths);
    if (!probed.length) {
      showToast('រកមិនឃើញឯកសារវីដេអូត្រឹមត្រូវទេ', 'warning');
      return;
    }

    // Track max episode number for unnumbered files
    let nextAutoEp = videos.reduce((max, v) => Math.max(max, v.episodeNum || 0), 0) + 1;
    const usedStandaloneEps = new Set(videos.filter((v) => !v.chunkNum).map((v) => v.episodeNum));

    // Pre-sort incoming naturally so unnumbered files keep natural order
    probed.sort((a, b) => a.fileName.localeCompare(b.fileName, undefined, { numeric: true, sensitivity: 'base' }));

    let firstAdded = null;
    for (const info of probed) {
      let epNum = extractEpisodeNumber(info.fileName);
      if (epNum === null || epNum <= 0) {
        while (usedStandaloneEps.has(nextAutoEp)) nextAutoEp++;
        epNum = nextAutoEp++;
      }
      usedStandaloneEps.add(epNum);

      const item = {
        id: uid(),
        path: info.path,
        fileName: info.fileName,
        episodeNum: epNum,
        chunkNum: 0,
        label: makeLabel(epNum, 0),
        durationSec: info.durationSec || 0,
        width: info.width || 0,
        height: info.height || 0,
        needsPreview: Boolean(info.needsPreview),
        proxyPath: null,
        status: 'idle', // idle | processing | done | error
        progress: 0,
        dubbedPath: null,
        parentId: null,
        srtRaw: '',
        srtCues: [],
        contextSummary: '',
        sttStatusText: '',
      };
      if (!firstAdded) {
        firstAdded = item;
        if (dropOpts.initialSrtRaw) {
          item.srtRaw = dropOpts.initialSrtRaw;
          item.srtCues = dropOpts.initialCues || [];
          item.sttStatusText = `បានភ្ជាប់ SRT (${item.srtCues.length} ឃ្លា) ចូលវីដេអូ`;
        }
      }
      videos.push(item);

      // Auto-Transcode incompatible codecs/containers right after file drop
      if (item.needsPreview) {
        api.getPreviewProxy(item.path).then((proxyRes) => {
          if (proxyRes && proxyRes.ok && proxyRes.proxyPath) {
            item.proxyPath = proxyRes.proxyPath;
            if (selectedId === item.id && previewMode === 'original') {
              loadVideoIntoPlayer(item, 'original');
            }
          }
        }).catch(() => {});
      }
    }

    sortVideosNaturally();
    renderQueue();

    if (firstAdded) {
      mergedPreviewItem = null;
      selectedId = firstAdded.id;
      renderQueue();
      loadVideoIntoPlayer(firstAdded);
      if (!dropOpts.initialSrtRaw) {
        void runDesktopAutoStt(firstAdded);
      }
    }

    showToast(`បានបញ្ចូលវីដេអូចំនួន ${probed.length} ដោយជោគជ័យ!`, 'success', 2400);
  }

  btnAddVideos.addEventListener('click', async () => {
    const paths = await api.selectVideos();
    await addVideoPaths(paths);
  });

  window.addEventListener('dragenter', (e) => {
    e.preventDefault();
    dragDepth++;
    dropOverlay.classList.remove('hidden');
  });

  window.addEventListener('dragover', (e) => {
    e.preventDefault();
  });

  window.addEventListener('dragleave', (e) => {
    e.preventDefault();
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0) dropOverlay.classList.add('hidden');
  });

  window.addEventListener('drop', async (e) => {
    e.preventDefault();
    dragDepth = 0;
    dropOverlay.classList.add('hidden');
    const files = Array.from(e.dataTransfer?.files || []);
    const paths = files.map((f) => api.getPathForFile(f)).filter(Boolean);
    const srtPaths = paths.filter((p) => /\.(srt|txt)$/i.test(p));
    const videoPaths = paths.filter((p) => !/\.(srt|txt)$/i.test(p));

    let droppedSrtRaw = '';
    let droppedCues = [];
    if (srtPaths.length > 0) {
      const cues = await api.readSubtitleFile(srtPaths[0]).catch(() => []);
      if (cues && cues.length > 0) {
        droppedCues = cues;
        droppedSrtRaw = cues.map((c, idx) => {
          const fmt = (ms) => {
            const h = Math.floor(ms / 3600000);
            const m = Math.floor((ms % 3600000) / 60000);
            const s = Math.floor((ms % 60000) / 1000);
            const r = ms % 1000;
            return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(r).padStart(3, '0')}`;
          };
          return `${idx + 1}\n${fmt(c.startMs)} --> ${fmt(c.endMs)}\n${c.text}`;
        }).join('\n\n');

        if (videoPaths.length === 0) {
          activeSrtCues = droppedCues;
          activeSrtRaw = droppedSrtRaw;
          const curItem = videos.find((v) => v.id === selectedId);
          if (curItem) {
            curItem.srtRaw = droppedSrtRaw;
            curItem.srtCues = droppedCues;
            curItem.sttStatusText = `បានភ្ជាប់ SRT (${droppedCues.length} ឃ្លា) ចូលវីដេអូ`;
          }
          if (desktopTranscriptSrt) desktopTranscriptSrt.value = droppedSrtRaw;
          if (desktopSttStatus) desktopSttStatus.textContent = `បានបញ្ចូល SRT (${droppedCues.length} ឃ្លា) ដោយផ្ទាល់`;
          renderDesktopSrtGrid();
          showToast(`បានភ្ជាប់អត្ថបទ SRT (${droppedCues.length} ឃ្លា) សម្រាប់ Sync វីដេអូ!`, 'success', 2600);
        }
      }
    }
    if (videoPaths.length > 0) {
      await addVideoPaths(videoPaths, { initialSrtRaw: droppedSrtRaw, initialCues: droppedCues });
    }
  });

  // ================= QUEUE RENDERING & ROW ACTIONS =================
  function renderQueue() {
    queueEmpty.classList.toggle('hidden', videos.length > 0);
    queueList.innerHTML = '';

    for (const item of videos) {
      const row = document.createElement('div');
      row.className = 'video-row';
      row.dataset.id = item.id;
      if (item.id === selectedId) row.classList.add('selected');
      if (item.chunkNum > 0) row.classList.add('is-chunk');
      if (item.status === 'processing') row.classList.add('processing');

      const pctText =
        item.status === 'error'
          ? 'Err'
          : `${Math.max(0, Math.min(100, Math.round(item.progress || 0)))}%`;

      const pctClass =
        item.status === 'done'
          ? 'done'
          : item.status === 'processing'
          ? 'working'
          : item.status === 'error'
          ? 'error'
          : '';

      const playReady = item.status === 'done' && Boolean(item.dubbedPath);
      const isBusy = item.status === 'processing';

      row.innerHTML = `
        <div class="row-info" title="${escapeHtml(item.fileName)}">
          <div class="row-title">${escapeHtml(item.label)}</div>
          <div class="row-sub">${formatTime(item.durationSec)}</div>
        </div>
        <button class="pill-btn pill-gender" data-action="gender" title="Copy វីដេអូ + Prompt តាមតួអង្គក្នុងរឿង">តាមតួអង្គ</button>
        <button class="pill-btn pill-summary" data-action="summary" title="Copy វីដេអូ + Prompt សម្រាយ">សម្រាយ</button>
        <button class="pill-btn pill-dub" data-action="dub" ${isBusy ? 'disabled' : ''} title="បញ្ចូល SRT ពី Clipboard ដើម្បីបញ្ចូលសម្លេង">បញ្ចូល</button>
        <div class="row-pct ${pctClass}" data-role="pct">${pctText}</div>
        <button class="row-play-btn ${playReady ? 'ready' : ''}" data-action="play" title="${playReady ? 'ចាក់វីដេអូ Dubbed' : 'ចាក់វីដេអូ'}">
          <svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.14v14l11-7-11-7z"/></svg>
        </button>
        <div class="row-progress-track">
          <div class="row-progress-fill" data-role="bar" style="width:${item.progress || 0}%"></div>
        </div>
      `;

      row.addEventListener('click', () => {
        mergedPreviewItem = null;
        selectedId = item.id;
        updateSelectedRowVisual();
        loadVideoIntoPlayer(item);
      });

      row.querySelector('[data-action="gender"]').addEventListener('click', (e) => {
        e.stopPropagation();
        handleCopyPrompt(item, 'gender');
      });

      row.querySelector('[data-action="summary"]').addEventListener('click', (e) => {
        e.stopPropagation();
        handleCopyPrompt(item, 'summary');
      });

      row.querySelector('[data-action="dub"]').addEventListener('click', (e) => {
        e.stopPropagation();
        handleDubVideo(item);
      });

      row.querySelector('[data-action="play"]').addEventListener('click', (e) => {
        e.stopPropagation();
        mergedPreviewItem = null;
        selectedId = item.id;
        updateSelectedRowVisual();
        loadVideoIntoPlayer(item, playReady ? 'dubbed' : 'original');
      });

      queueList.appendChild(row);
    }
  }

  function updateSelectedRowVisual() {
    queueList.querySelectorAll('.video-row').forEach((el) => {
      el.classList.toggle('selected', el.dataset.id === selectedId);
    });
  }

  function updateRowProgressDom(id, percent) {
    const row = queueList.querySelector(`.video-row[data-id="${id}"]`);
    if (!row) return;
    const pctEl = row.querySelector('[data-role="pct"]');
    const barEl = row.querySelector('[data-role="bar"]');
    if (pctEl) {
      pctEl.textContent = `${percent}%`;
      pctEl.className = `row-pct ${percent >= 100 ? 'done' : 'working'}`;
    }
    if (barEl) {
      barEl.style.width = `${percent}%`;
    }
  }

  // Feature A: Copy Video + Full Video Context + Prompt.txt (+ .srt if loaded) to Windows Clipboard
  async function handleCopyPrompt(item, mode) {
    try {
      const res = await api.copyPrompt({
        videoPath: item.path,
        mode,
        srtText: item.srtRaw || activeSrtRaw,
        durationSec: item.durationSec || 0,
        width: item.width || 0,
        height: item.height || 0,
        videoId: item.id,
        speakerSummary: item.contextSummary,
      });
      const msg = res?.srtPath
        ? 'បាន Copy Prompt + .srt (+ File ភ្ជាប់) — សូម Upload វីដេអូដោយផ្ទាល់ តាមប៊ូតុន ‘+’ ចូលទៅក្នុង Gemini សិន មុននឹង Paste'
        : 'បាន Copy Prompt — សូម Upload វីដេអូដោយផ្ទាល់ តាមប៊ូតុន ‘+’ ចូលទៅក្នុង Gemini សិន មុននឹង Paste';
      showToast(msg, 'success', 4800);
    } catch (err) {
      showToast(`បរាជ័យក្នុងការ Copy: ${err.message}`, 'error', 4200);
    }
  }

  // Feature B: Instant Paste / Bound SRT -> Vocal Sep -> Edge-TTS -> Dubbed MP4
  api.onDubProgress(({ id, percent }) => {
    const item = videos.find((v) => v.id === id);
    if (!item) return;
    item.progress = percent;
    updateRowProgressDom(id, percent);
  });

  async function handleDubVideo(item) {
    if (item.status === 'processing') return;

    item.status = 'processing';
    item.progress = 1;
    renderQueue();

    try {
      const res = await api.startDubbing({
        id: item.id,
        videoPath: item.path,
        videoLabel: item.label,
        keepBgm: toggleKeepBgm.checked,
        bgmVolume: Number(bgmVolSlider.value) / 100,
        srtText: item.translateSrtRaw || item.srtRaw || undefined,
        enableLipSync: toggleLipSync ? toggleLipSync.checked : true,
        preserveAudio: togglePreserveAudio ? togglePreserveAudio.checked : true,
      });

      if (!res.ok) {
        if (res.code === 'EMPTY_CLIPBOARD' || res.code === 'INVALID_SRT') {
          item.status = item.dubbedPath ? 'done' : 'idle';
          item.progress = item.dubbedPath ? 100 : 0;
          renderQueue();
          showToast('សូម Copy អត្ថបទ .srt ពី Gemini / ChatGPT ជាមុនសិន រួចចុច «បញ្ចូល»!', 'warning', 4200);
          return;
        }
        item.status = 'error';
        renderQueue();
        showToast(`បញ្ចូលសម្លេងបរាជ័យ: ${res.error || 'Unknown error'}`, 'error', 5000);
        return;
      }

      item.status = 'done';
      item.progress = 100;
      item.dubbedPath = res.outputPath;
      if (res.durationSec) item.durationSec = res.durationSec;
      if (syncTelemetryBadge && res.contextAnalysis?.summary) {
        syncTelemetryBadge.textContent =
          `Lip-Sync ${res.lipAlignedCount || 0}/${res.cueCount} • ${res.contextAnalysis.summary}`;
      }
      renderQueue();

      showToast(
        `${item.label} បង្កើតសំឡេងខ្មែរ & វីដេអូនិយាយភាសាខ្មែររួចរាល់ 100% (${res.cueCount} ឃ្លា • Lip-Sync ${res.lipAlignedCount || 0})!`,
        'success',
        4000
      );

      // Auto-load finished dubbed video if this row is selected
      if (selectedId === item.id) {
        loadVideoIntoPlayer(item, 'dubbed');
      }
    } catch (err) {
      item.status = 'error';
      renderQueue();
      showToast(`មានបញ្ហា: ${err.message}`, 'error', 4800);
    }
  }

  async function triggerDesktopKhmerDubbing() {
    const targetItem = videos.find((v) => v.id === selectedId) || videos[0];
    if (!targetItem) {
      showToast('សូមបញ្ចូលវីដេអូជាមុនសិន!', 'warning');
      return;
    }
    syncDesktopSrtInputs();
    if (!(targetItem.translateSrtRaw || targetItem.srtRaw || '').trim()) {
      showToast('សូមបញ្ចូលឬ Auto SRT ជាមុនសិន មុននឹងបង្កើតសំឡេងខ្មែរ!', 'warning');
      return;
    }
    const btns = [btnDesktopGenerateKhmer, btnInspectorGenerateKhmer].filter(Boolean);
    btns.forEach((b) => {
      b.disabled = true;
      b.dataset.origText = b.textContent;
      b.textContent = '⏳ កំពុងបង្កើតសំឡេងខ្មែរ...';
    });
    try {
      await handleDubVideo(targetItem);
    } finally {
      btns.forEach((b) => {
        b.disabled = false;
        if (b.dataset.origText) b.textContent = b.dataset.origText;
      });
    }
  }

  if (btnDesktopGenerateKhmer) {
    btnDesktopGenerateKhmer.addEventListener('click', triggerDesktopKhmerDubbing);
  }
  if (btnInspectorGenerateKhmer) {
    btnInspectorGenerateKhmer.addEventListener('click', triggerDesktopKhmerDubbing);
  }

  // ================= SPLIT CHUNKS MODAL =================
  function openSplitModal() {
    const splittable = videos.filter((v) => v.chunkNum === 0);
    if (!splittable.length) {
      showToast('សូមបញ្ចូលវីដេអូជាមុនសិន!', 'warning');
      return;
    }

    splitVideoList.innerHTML = '';
    for (const v of splittable) {
      const lbl = document.createElement('label');
      lbl.className = 'split-check-item';
      const checked = v.id === selectedId || splittable.length === 1;
      lbl.innerHTML = `
        <input type="checkbox" value="${v.id}" ${checked ? 'checked' : ''} />
        <span>${escapeHtml(v.label)}</span>
        <span class="split-check-dur">${formatTime(v.durationSec)}</span>
      `;
      splitVideoList.appendChild(lbl);
    }
    splitModal.classList.remove('hidden');
  }

  function closeSplitModal() {
    splitModal.classList.add('hidden');
  }

  btnSplitModal.addEventListener('click', openSplitModal);
  btnCloseSplitModal.addEventListener('click', closeSplitModal);
  btnCancelSplit.addEventListener('click', closeSplitModal);
  splitModal.addEventListener('click', (e) => {
    if (e.target === splitModal) closeSplitModal();
  });

  document.querySelectorAll('.chip-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.chip-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      customSplitMin.value = btn.dataset.min;
    });
  });

  customSplitMin.addEventListener('input', () => {
    const val = customSplitMin.value;
    document.querySelectorAll('.chip-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.min === val);
    });
  });

  btnConfirmSplit.addEventListener('click', async () => {
    const selectedIds = Array.from(splitVideoList.querySelectorAll('input:checked')).map((el) => el.value);
    const minutes = parseFloat(customSplitMin.value);

    if (!selectedIds.length) {
      showToast('សូមជ្រើសរើសវីដេអូយ៉ាងតិច ១ ដើម្បីកាត់!', 'warning');
      return;
    }
    if (!minutes || minutes <= 0) {
      showToast('សូមបញ្ចូលរយៈពេលនាទីឱ្យត្រឹមត្រូវ!', 'warning');
      return;
    }

    closeSplitModal();
    btnSplitModal.disabled = true;

    try {
      let totalChunksCreated = 0;
      for (const vidId of selectedIds) {
        const parent = videos.find((v) => v.id === vidId);
        if (!parent) continue;

        showToast(`កំពុងកាត់ ${parent.label} (${minutes} នាទី/កង់)...`, 'info', 2500);
        const chunks = await api.splitVideo({
          id: parent.id,
          videoPath: parent.path,
          chunkMinutes: minutes,
        });

        // Remove older chunks of the same parent episode if re-splitting
        videos = videos.filter((v) => v.parentId !== parent.id);

        const chunkItems = chunks.map((ch) => ({
          id: uid(),
          path: ch.path,
          fileName: `${parent.label}(${pad2(ch.partNumber)}).mp4`,
          episodeNum: parent.episodeNum,
          chunkNum: ch.partNumber,
          label: makeLabel(parent.episodeNum, ch.partNumber),
          durationSec: ch.durationSec || 0,
          status: 'idle',
          progress: 0,
          dubbedPath: null,
          parentId: parent.id,
        }));

        // Insert directly underneath parent
        const pIdx = videos.findIndex((v) => v.id === parent.id);
        videos.splice(pIdx + 1, 0, ...chunkItems);
        totalChunksCreated += chunkItems.length;
      }

      sortVideosNaturally();
      renderQueue();
      showToast(`កាត់វីដេអូរួចរាល់! បង្កើតបាន ${totalChunksCreated} កង់`, 'success', 3500);
    } catch (err) {
      showToast(`កាត់វីដេអូបរាជ័យ: ${err.message}`, 'error', 4500);
    } finally {
      btnSplitModal.disabled = false;
    }
  });

  // ================= AUTO MERGE =================
  api.onMergeProgress(({ percent }) => {
    mergeBtnText.textContent = `កំពុងផ្គុំ ${percent}%`;
  });

  btnAutoMerge.addEventListener('click', async () => {
    if (videos.length < 2) {
      showToast('ត្រូវការវីដេអូយ៉ាងតិច ២ ដើម្បីផ្គុំចូលគ្នា!', 'warning');
      return;
    }

    sortVideosNaturally();

    // If a parent episode has split chunks, merge the chunks instead of duplicating the uncut parent
    const parentsWithChunks = new Set(videos.filter((v) => v.parentId).map((v) => v.parentId));
    const orderedItems = videos.filter((v) => !(v.chunkNum === 0 && parentsWithChunks.has(v.id)));

    // Strictly prioritize 100% Dubbed outputs when available
    const filePaths = orderedItems.map((v) => (v.status === 'done' && v.dubbedPath ? v.dubbedPath : v.path));
    if (filePaths.length < 2) {
      showToast('ត្រូវការវីដេអូយ៉ាងតិច ២ ដើម្បីផ្គុំចូលគ្នា!', 'warning');
      return;
    }

    btnAutoMerge.disabled = true;
    mergeBtnText.textContent = 'កំពុងផ្គុំ...';

    try {
      const res = await api.mergeVideos({ filePaths });
      mergedPreviewItem = {
        id: 'merged',
        path: res.outputPath,
        label: 'វីដេអូផ្គុំរួច',
        durationSec: res.durationSec,
        status: 'done',
        dubbedPath: res.outputPath,
      };
      selectedId = null;
      updateSelectedRowVisual();
      loadVideoIntoPlayer(mergedPreviewItem, 'dubbed');
      sourceToggle.classList.add('hidden');
      showToast(`ផ្គុំវីដេអូ ${filePaths.length} ភាគរួចរាល់! កំពុងចាក់ក្នុង Player`, 'success', 4200);
    } catch (err) {
      showToast(`ផ្គុំវីដេអូបរាជ័យ: ${err.message}`, 'error', 5000);
    } finally {
      btnAutoMerge.disabled = false;
      mergeBtnText.textContent = 'ផ្គុំចូលគ្នា';
    }
  });

  // ================= CLEAR LIST =================
  btnClearList.addEventListener('click', () => {
    if (!videos.length) return;
    if (videos.some((v) => v.status === 'processing')) {
      showToast('កំពុងដំណើរការបញ្ចូលសម្លេង សូមរង់ចាំបន្តិច!', 'warning');
      return;
    }
    videos = [];
    selectedId = null;
    mergedPreviewItem = null;
    renderQueue();
    loadVideoIntoPlayer(null);
    showToast('បានសម្អាតបញ្ជីវីដេអូរួចរាល់', 'info', 2200);
  });
})();
