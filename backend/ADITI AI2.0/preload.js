const { contextBridge, ipcRenderer } = require('electron');

// Suppress built-in cloud SpeechRecognition to keep audio local + Groq Whisper only
if (typeof window !== 'undefined') {
  try {
    delete window.webkitSpeechRecognition;
    delete window.SpeechRecognition;
    window.webkitSpeechRecognition = undefined;
    window.SpeechRecognition = undefined;
  } catch (e) {}
}

contextBridge.exposeInMainWorld('electronAPI', {
  isElectron: true,
  version: '5.0.0',
  checkMicPermission: () => ipcRenderer.invoke('get-mic-permission'),
  minimize: () => ipcRenderer.send('window-minimize'),
  maximize: () => ipcRenderer.send('window-maximize'),
  close: () => ipcRenderer.send('window-close'),
  setAlwaysOnTop: (val) => ipcRenderer.send('window-set-ontop', val),
  openExternal: (url) => ipcRenderer.send('open-external', url),
  toggleCompact: (val) => ipcRenderer.send('window-toggle-compact', val),
  onCompactChanged: (cb) => ipcRenderer.on('compact-changed', (_e, val) => cb(val)),
  sendOverlayEvent: (payload) => ipcRenderer.send('overlay-event', payload),
  toggleOverlay: (enabled) => ipcRenderer.send('overlay-toggle', enabled),
  triggerOverlayDemo: () => ipcRenderer.send('overlay-demo'),
  onOverlayEvent: (cb) => ipcRenderer.on('overlay-event', (_e, payload) => cb(payload)),
  onShortcut: (cb) => ipcRenderer.on('shortcut-trigger', (_e, action) => cb(action)),
  companion: {
    getSettings: () => ipcRenderer.invoke('companion:get-settings'),
    updateSettings: (patch) => ipcRenderer.invoke('companion:update-settings', patch),
    getSnapshot: () => ipcRenderer.invoke('companion:get-snapshot'),
    sendCommand: (cmd) => ipcRenderer.send('companion:command', cmd),
    show: () => ipcRenderer.send('companion:show'),
    hide: () => ipcRenderer.send('companion:hide'),
    sendSpeechSync: (payload) => ipcRenderer.send('companion:speech-sync', payload),
    sendMediaBridge: (payload) => ipcRenderer.send('companion:media-bridge', payload),
    onAwareness: (cb) => ipcRenderer.on('companion:awareness', (_e, d) => cb(d)),
    onMedia: (cb) => ipcRenderer.on('companion:media', (_e, d) => cb(d)),
    onSettingsChanged: (cb) => ipcRenderer.on('companion:settings-changed', (_e, d) => cb(d)),
    onPositionChanged: (cb) => ipcRenderer.on('companion:position-changed', (_e, d) => cb(d)),
    onStateSync: (cb) => ipcRenderer.on('companion:state-sync', (_e, d) => cb(d))
  }
});
