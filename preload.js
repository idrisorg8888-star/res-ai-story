const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('resaistory', {
  minimize: () => ipcRenderer.invoke('window:minimize'),
  toggleMaximize: () => ipcRenderer.invoke('window:toggleMaximize'),
  close: () => ipcRenderer.invoke('window:close'),
  onWindowState: (cb) => {
    const handler = (_e, state) => cb(state);
    ipcRenderer.on('window:state', handler);
    return () => ipcRenderer.removeListener('window:state', handler);
  },

  getStatus: () => ipcRenderer.invoke('app:getStatus'),
  selectVideos: () => ipcRenderer.invoke('dialog:selectVideos'),
  probeFiles: (paths) => ipcRenderer.invoke('media:probeFiles', paths),
  getPreviewProxy: (filePath) => ipcRenderer.invoke('media:getPreviewProxy', filePath),
  getPathForFile: (file) => {
    try {
      return webUtils.getPathForFile(file);
    } catch {
      return file?.path || '';
    }
  },

  copyPrompt: (payload) => ipcRenderer.invoke('clipboard:copyPrompt', payload),
  exportBundle: (payload) => ipcRenderer.invoke('clipboard:exportBundle', payload),
  startFileDrag: (payload) => ipcRenderer.send('clipboard:startDrag', payload),
  readSubtitleFile: (filePath) => ipcRenderer.invoke('media:readSubtitleFile', filePath),
  getSttConfig: () => ipcRenderer.invoke('stt:getConfig'),
  saveSttConfig: (cfg) => ipcRenderer.invoke('stt:saveConfig', cfg),
  extractAndTranscribe: (payload) => ipcRenderer.invoke('media:extractAndTranscribe', payload),
  onSttProgress: (cb) => {
    const handler = (_e, data) => cb(data);
    ipcRenderer.on('stt:progress', handler);
    return () => ipcRenderer.removeListener('stt:progress', handler);
  },
  readClipboardSrt: () => ipcRenderer.invoke('clipboard:readSrt'),
  startDubbing: (payload) => ipcRenderer.invoke('dub:start', payload),
  onDubProgress: (cb) => {
    const handler = (_e, data) => cb(data);
    ipcRenderer.on('dub:progress', handler);
    return () => ipcRenderer.removeListener('dub:progress', handler);
  },

  splitVideo: (payload) => ipcRenderer.invoke('media:splitVideo', payload),
  onSplitProgress: (cb) => {
    const handler = (_e, data) => cb(data);
    ipcRenderer.on('split:progress', handler);
    return () => ipcRenderer.removeListener('split:progress', handler);
  },

  mergeVideos: (payload) => ipcRenderer.invoke('media:mergeVideos', payload),
  onMergeProgress: (cb) => {
    const handler = (_e, data) => cb(data);
    ipcRenderer.on('merge:progress', handler);
    return () => ipcRenderer.removeListener('merge:progress', handler);
  },

  showInFolder: (filePath) => ipcRenderer.invoke('shell:showInFolder', filePath),

  toMediaUrl: (filePath) => {
    if (!filePath) return '';
    return `media://local/stream?path=${encodeURIComponent(filePath)}&t=${Date.now()}`;
  },
  toTranscodeUrl: (filePath, startSec = 0) => {
    if (!filePath) return '';
    return `media://local/transcode?path=${encodeURIComponent(filePath)}&start=${Number(startSec) || 0}&t=${Date.now()}`;
  },
});
