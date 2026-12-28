const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('companionAPI', {
  getSettings: () => ipcRenderer.invoke('companion:get-settings'),
  updateSettings: (patch) => ipcRenderer.invoke('companion:update-settings', patch),
  getGeometry: () => ipcRenderer.invoke('companion:get-geometry'),
  getSnapshot: () => ipcRenderer.invoke('companion:get-snapshot'),

  setIgnoreMouse: (ignore) => ipcRenderer.send('companion:set-ignore-mouse', ignore),
  moveTo: (x, y, persist = false) => ipcRenderer.send('companion:move', { x, y, persist }),
  openContextMenu: () => ipcRenderer.send('companion:context-menu'),
  openMain: (tab) => ipcRenderer.send('companion:open-main', tab),
  show: () => ipcRenderer.send('companion:show'),
  hide: () => ipcRenderer.send('companion:hide'),

  onAwareness: (cb) => ipcRenderer.on('companion:awareness', (_e, d) => cb(d)),
  onFullscreen: (cb) => ipcRenderer.on('companion:fullscreen', (_e, v) => cb(v)),
  onLock: (cb) => ipcRenderer.on('companion:lock', (_e, v) => cb(v)),
  onIdle: (cb) => ipcRenderer.on('companion:idle', (_e, d) => cb(d)),
  onMedia: (cb) => ipcRenderer.on('companion:media', (_e, d) => cb(d)),
  onCommand: (cb) => ipcRenderer.on('companion:command', (_e, d) => cb(d)),
  onSettingsChanged: (cb) => ipcRenderer.on('companion:settings-changed', (_e, d) => cb(d)),
  onDisplayChanged: (cb) => ipcRenderer.on('companion:display-changed', (_e, d) => cb(d)),
  onResized: (cb) => ipcRenderer.on('companion:resized', (_e, d) => cb(d)),
  onSpeechSync: (cb) => ipcRenderer.on('companion:speech-sync', (_e, d) => cb(d))
});
