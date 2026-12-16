const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('posDesktop', {
  vaultGet: (key) => ipcRenderer.invoke('vault:get', key),
  vaultSet: (key, value) => ipcRenderer.invoke('vault:set', key, value),
  vaultDelete: (key) => ipcRenderer.invoke('vault:delete', key),

  getAppInfo: () => ipcRenderer.invoke('app:info'),
  checkUpdates: () => ipcRenderer.invoke('app:check-updates'),

  writeLog: (level, message, meta) => ipcRenderer.invoke('logs:write', { level, message, meta }),
  readLogs: () => ipcRenderer.invoke('logs:read'),
  openLogsFolder: () => ipcRenderer.invoke('logs:open-folder'),

  listPrinters: () => ipcRenderer.invoke('printers:list'),
  printHtml: (opts) => ipcRenderer.invoke('printers:print-html', opts),
  previewHtml: (opts) => ipcRenderer.invoke('printers:preview-html', opts),
  openPdfBase64: (opts) => ipcRenderer.invoke('printers:open-pdf-base64', opts),
  kickCashDrawer: (opts) => ipcRenderer.invoke('cashdrawer:kick', opts),

  openExternal: (url) => ipcRenderer.invoke('external:open', url),
});
