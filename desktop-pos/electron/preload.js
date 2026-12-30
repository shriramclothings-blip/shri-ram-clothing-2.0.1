const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('posDesktop', {
  vaultGet: (key) => ipcRenderer.invoke('vault:get', key),
  vaultSet: (key, value) => ipcRenderer.invoke('vault:set', key, value),
  vaultDelete: (key) => ipcRenderer.invoke('vault:delete', key),

  getAppInfo: () => ipcRenderer.invoke('app:info'),
  toggleFullscreen: () => ipcRenderer.invoke('window:toggle-fullscreen'),
  checkUpdates: (opts) => ipcRenderer.invoke('app:check-updates', opts),
  downloadUpdate: (opts) => ipcRenderer.invoke('app:download-update', opts),
  installUpdate: () => ipcRenderer.invoke('app:install-update'),
  onUpdateStatus: (callback) => {
    const handler = (_e, payload) => callback(payload);
    ipcRenderer.on('update:status', handler);
    return () => ipcRenderer.removeListener('update:status', handler);
  },

  writeLog: (level, message, meta) => ipcRenderer.invoke('logs:write', { level, message, meta }),
  readLogs: () => ipcRenderer.invoke('logs:read'),
  openLogsFolder: () => ipcRenderer.invoke('logs:open-folder'),

  listPrinters: () => ipcRenderer.invoke('printers:list'),
  printHtml: (opts) => ipcRenderer.invoke('printers:print-html', opts),
  previewHtml: (opts) => ipcRenderer.invoke('printers:preview-html', opts),
  openPdfBase64: (opts) => ipcRenderer.invoke('printers:open-pdf-base64', opts),
  kickCashDrawer: (opts) => ipcRenderer.invoke('cashdrawer:kick', opts),

  openExternal: (url) => ipcRenderer.invoke('external:open', url),

  customerDisplay: {
    listDisplays: () => ipcRenderer.invoke('display:list'),
    getStatus: () => ipcRenderer.invoke('display:status'),
    open: (opts) => ipcRenderer.invoke('display:open-customer', opts || {}),
    close: () => ipcRenderer.invoke('display:close-customer'),
    toggleFullscreen: () => ipcRenderer.invoke('display:toggle-fullscreen'),
    pushState: (state) => ipcRenderer.invoke('display:push-state', state),
    getLastState: () => ipcRenderer.invoke('display:get-last-state'),
    sendCustomerAction: (action) => ipcRenderer.invoke('display:customer-action', action),
    onState: (callback) => {
      const handler = (_e, payload) => callback(payload);
      ipcRenderer.on('display:state', handler);
      return () => ipcRenderer.removeListener('display:state', handler);
    },
    onCustomerAction: (callback) => {
      const handler = (_e, payload) => callback(payload);
      ipcRenderer.on('display:customer-action', handler);
      return () => ipcRenderer.removeListener('display:customer-action', handler);
    },
    onDisplaysChanged: (callback) => {
      const handler = (_e, payload) => callback(payload);
      ipcRenderer.on('display:changed', handler);
      return () => ipcRenderer.removeListener('display:changed', handler);
    },
    onStatusChanged: (callback) => {
      const handler = (_e, payload) => callback(payload);
      ipcRenderer.on('display:status-changed', handler);
      return () => ipcRenderer.removeListener('display:status-changed', handler);
    },
  },

  whatsapp: {
    getStatus: () => ipcRenderer.invoke('wa:status'),
    connect: (opts) => ipcRenderer.invoke('wa:connect', opts),
    reset: () => ipcRenderer.invoke('wa:reset'),
    disconnect: () => ipcRenderer.invoke('wa:disconnect'),
    sendText: (payload) => ipcRenderer.invoke('wa:send-text', payload),
    sendDocument: (payload) => ipcRenderer.invoke('wa:send-document', payload),
    onStatus: (callback) => {
      const handler = (_e, payload) => callback(payload);
      ipcRenderer.on('wa:status', handler);
      return () => ipcRenderer.removeListener('wa:status', handler);
    },
  },
});
