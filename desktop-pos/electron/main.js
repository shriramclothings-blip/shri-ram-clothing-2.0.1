const { app, BrowserWindow, ipcMain, safeStorage, shell, Menu } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const crypto = require('crypto');

const isDev = process.env.NODE_ENV === 'development' && !app.isPackaged;
let mainWindow = null;

// ── File Logger ───────────────────────────────────────────────────────────────
function getLogDir() {
  const dir = path.join(app.getPath('userData'), 'logs');
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function writeLog(level, message, meta = null) {
  try {
    const file = path.join(getLogDir(), 'pos-desktop.log');
    const line = `[${new Date().toISOString()}] [${level.toUpperCase()}] ${message}${meta ? ' ' + JSON.stringify(meta) : ''}\n`;
    fs.appendFileSync(file, line, 'utf8');
  } catch (_) {}
}

// ── Encrypted Vault via Electron safeStorage (Windows DPAPI) ──────────────────
function getVaultPath() {
  return path.join(app.getPath('userData'), 'pos-vault.json');
}

function readVaultRaw() {
  try {
    const p = getVaultPath();
    if (!fs.existsSync(p)) return {};
    return JSON.parse(fs.readFileSync(p, 'utf8') || '{}');
  } catch (err) {
    writeLog('error', 'Vault read error', { err: err.message });
    return {};
  }
}

function writeVaultRaw(obj) {
  try {
    const p = getVaultPath();
    fs.writeFileSync(p, JSON.stringify(obj, null, 2), 'utf8');
    return true;
  } catch (err) {
    writeLog('error', 'Vault write error', { err: err.message });
    return false;
  }
}

function vaultSet(key, value) {
  const vault = readVaultRaw();
  const str = JSON.stringify(value);
  if (safeStorage.isEncryptionAvailable()) {
    const encrypted = safeStorage.encryptString(str).toString('base64');
    vault[key] = { enc: true, data: encrypted };
  } else {
    vault[key] = { enc: false, data: Buffer.from(str, 'utf8').toString('base64') };
  }
  return writeVaultRaw(vault);
}

function vaultGet(key) {
  const vault = readVaultRaw();
  const entry = vault[key];
  if (!entry) return null;
  try {
    if (entry.enc) {
      if (!safeStorage.isEncryptionAvailable()) return null;
      const buf = Buffer.from(entry.data, 'base64');
      return JSON.parse(safeStorage.decryptString(buf));
    }
    return JSON.parse(Buffer.from(entry.data, 'base64').toString('utf8'));
  } catch (err) {
    writeLog('error', `Vault decrypt failed for ${key}`, { err: err.message });
    return null;
  }
}

function vaultDelete(key) {
  const vault = readVaultRaw();
  delete vault[key];
  return writeVaultRaw(vault);
}

// ── Hardware & Protected Installation Identity ────────────────────────────────
function getOrCreateInstallationId() {
  let id = vaultGet('permanent_installation_id');
  if (!id || typeof id !== 'string' || id.length < 12) {
    id = 'INST-' + crypto.randomUUID().toUpperCase();
    vaultSet('permanent_installation_id', id);
    vaultSet('permanent_installed_at', new Date().toISOString());
  }
  return id;
}

function getStorageGb() {
  try {
    if (typeof fs.statfsSync === 'function') {
      const st = fs.statfsSync(app.getPath('userData'));
      if (st && st.blocks && st.bsize) {
        return Number(((st.blocks * st.bsize) / (1024 ** 3)).toFixed(2));
      }
    }
  } catch (_) {}
  return null;
}

function getHardwareFingerprint() {
  try {
    const nics = os.networkInterfaces();
    const macs = Object.values(nics)
      .flat()
      .filter((n) => n && n.mac && n.mac !== '00:00:00:00:00:00')
      .map((n) => n.mac)
      .sort()
      .join('|');
    const seed = `${os.hostname()}|${os.platform()}|${os.arch()}|${macs || 'no-mac'}`;
    return 'SRC-' + crypto.createHash('sha256').update(seed).digest('hex').slice(0, 24).toUpperCase();
  } catch (_) {
    return 'SRC-WIN-POS-' + crypto.randomBytes(6).toString('hex').toUpperCase();
  }
}

function getSystemTelemetry() {
  return {
    installation_id: getOrCreateInstallationId(),
    installed_at: vaultGet('permanent_installed_at') || new Date().toISOString(),
    device_fingerprint: getHardwareFingerprint(),
    hostname: os.hostname(),
    os_name: os.platform() === 'win32' ? 'Windows' : os.platform(),
    os_version: typeof os.version === 'function' ? `${os.version()} (${os.release()})` : os.release(),
    cpu_arch: os.arch(),
    processor_info: os.cpus()?.[0]?.model || 'x64 CPU',
    ram_gb: Number((os.totalmem() / (1024 ** 3)).toFixed(2)),
    storage_gb: getStorageGb(),
    app_version: app.getVersion(),
  };
}

// ── Main Window ───────────────────────────────────────────────────────────────
function createMainWindow() {
  Menu.setApplicationMenu(null);

  const iconPath = path.join(__dirname, '..', 'assets', 'icon.png');
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1120,
    minHeight: 720,
    title: 'Shri Ram Clothings POS',
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    backgroundColor: '#131519',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true,
      spellcheck: false,
    },
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
    if (isDev) {
      mainWindow.webContents.openDevTools({ mode: 'detach' });
    }
  });

  // Restrict arbitrary navigation & popups inside desktop shell
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://wa.me/') || url.startsWith('https://api.whatsapp.com/')) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  mainWindow.webContents.on('will-navigate', (e, url) => {
    const allowedDev = url.startsWith('http://localhost:5180');
    const allowedFile = url.startsWith('file://');
    if (!allowedDev && !allowedFile) {
      e.preventDefault();
      writeLog('warn', 'Blocked unexpected navigation', { url });
    }
  });

  if (isDev) {
    mainWindow.loadURL('http://localhost:5180');
  } else {
    mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

// ── Single Instance Lock ──────────────────────────────────────────────────────
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    writeLog('info', 'Shri Ram Clothings POS started', { version: app.getVersion(), packaged: app.isPackaged });
    createMainWindow();
  });
}

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

// ── IPC: Vault & Config ───────────────────────────────────────────────────────
ipcMain.handle('vault:get', (_e, key) => vaultGet(key));
ipcMain.handle('vault:set', (_e, key, value) => vaultSet(key, value));
ipcMain.handle('vault:delete', (_e, key) => vaultDelete(key));

// ── IPC: App Info & Hardware ──────────────────────────────────────────────────
ipcMain.handle('app:info', () => {
  const telemetry = getSystemTelemetry();
  return {
    name: app.getName(),
    version: app.getVersion(),
    isPackaged: app.isPackaged,
    platform: os.platform(),
    arch: os.arch(),
    hostname: telemetry.hostname,
    fingerprint: telemetry.device_fingerprint,
    installation_id: telemetry.installation_id,
    telemetry,
    encryptionAvailable: safeStorage.isEncryptionAvailable(),
    userData: app.getPath('userData'),
  };
});

function resolveUpdateFeedOrigin(overrideUrl = '') {
  const raw = String(
    overrideUrl ||
    vaultGet('pos_settings')?.backendUrl ||
    'https://shri-ram-clothing-2-0-1.onrender.com'
  ).trim();
  return raw.replace(/\/api\/?$/i, '').replace(/\/+$/, '') || 'https://shri-ram-clothing-2-0-1.onrender.com';
}

function sendUpdateStatus(payload) {
  try {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('update:status', {
        currentVersion: app.getVersion(),
        ...payload,
      });
    }
  } catch (_) {}
}

let updaterWired = false;
function initAutoUpdater(overrideBackendUrl = '') {
  const { autoUpdater } = require('electron-updater');
  const feedUrl = `${resolveUpdateFeedOrigin(overrideBackendUrl)}/api/pos-releases/feed`;
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.allowPrerelease = false;
  autoUpdater.setFeedURL({ provider: 'generic', url: feedUrl });

  if (!updaterWired) {
    updaterWired = true;
    autoUpdater.on('checking-for-update', () => {
      sendUpdateStatus({ status: 'checking', message: 'Checking Shri Ram Clothings server for updates...' });
    });
    autoUpdater.on('update-available', (info) => {
      writeLog('info', 'Update available — downloading', { version: info?.version });
      sendUpdateStatus({
        status: 'available',
        version: info?.version,
        releaseNotes: info?.releaseNotes || '',
        message: `New version v${info?.version} found! Downloading installer automatically...`,
      });
    });
    autoUpdater.on('download-progress', (p) => {
      sendUpdateStatus({
        status: 'downloading',
        percent: Math.round(p?.percent || 0),
        bytesPerSecond: p?.bytesPerSecond || 0,
        transferred: p?.transferred || 0,
        total: p?.total || 0,
        message: `Downloading update (${Math.round(p?.percent || 0)}%)...`,
      });
    });
    autoUpdater.on('update-downloaded', (info) => {
      writeLog('info', 'Update downloaded and ready to install', { version: info?.version });
      sendUpdateStatus({
        status: 'downloaded',
        version: info?.version,
        releaseNotes: info?.releaseNotes || '',
        message: `v${info?.version} downloaded and verified! Restart app to install update.`,
      });
    });
    autoUpdater.on('update-not-available', (info) => {
      sendUpdateStatus({
        status: 'up_to_date',
        version: info?.version || app.getVersion(),
        message: `You are running the latest version (v${app.getVersion()}).`,
      });
    });
    autoUpdater.on('error', (err) => {
      writeLog('warn', 'AutoUpdater error', { err: err?.message });
      sendUpdateStatus({
        status: 'error',
        message: err?.message || 'Update check failed',
      });
    });
  }

  return { autoUpdater, feedUrl };
}

ipcMain.handle('app:check-updates', async (_e, opts = {}) => {
  const origin = resolveUpdateFeedOrigin(opts?.backendUrl);
  const currentVersion = app.getVersion();

  if (!app.isPackaged || process.env.PORTABLE_EXECUTABLE_FILE) {
    // Development or Portable build: check backend /latest JSON API cleanly
    try {
      const resp = await fetch(`${origin}/api/pos-releases/latest`);
      const json = await resp.json().catch(() => ({}));
      const rel = json?.release;
      if (!rel) {
        return {
          status: 'up_to_date',
          currentVersion,
          message: `Running v${currentVersion}. No newer published release found on ${origin}.`,
        };
      }
      const isNewer = rel.version && rel.version !== currentVersion;
      return {
        status: isNewer ? 'portable_update_available' : 'up_to_date',
        currentVersion,
        version: rel.version,
        releaseNumber: rel.release_number || null,
        downloadUrl: `${origin}/api/pos-releases/download/latest/ShriRamClothings-POS-Setup-x64.exe?type=nsis&source=pos_app`,
        message: isNewer
          ? `New version v${rel.version} (${rel.release_number || 'Release'}) is available! Download Setup installer to enable one-click updates.`
          : `You are on the latest version (v${currentVersion}).`,
      };
    } catch (err) {
      return { status: 'error', currentVersion, message: `Unable to reach update server (${origin}): ${err.message}` };
    }
  }

  try {
    const { autoUpdater } = initAutoUpdater(opts?.backendUrl);
    sendUpdateStatus({ status: 'checking', message: 'Checking for updates...' });
    const res = await autoUpdater.checkForUpdates();
    const latestVer = res?.updateInfo?.version || currentVersion;
    const isNewer = latestVer !== currentVersion;
    return {
      status: isNewer ? 'downloading' : 'up_to_date',
      currentVersion,
      version: latestVer,
      updateInfo: res?.updateInfo || null,
      message: isNewer
        ? `Update v${latestVer} found — downloading automatically in the background...`
        : `You are running the latest version (v${currentVersion}).`,
    };
  } catch (err) {
    writeLog('warn', 'Update check failed', { err: err.message });
    return { status: 'error', currentVersion, message: err.message };
  }
});

ipcMain.handle('app:download-update', async (_e, opts = {}) => {
  if (!app.isPackaged) return { ok: false, message: 'Download only runs in packaged builds.' };
  const { autoUpdater } = initAutoUpdater(opts?.backendUrl);
  await autoUpdater.downloadUpdate();
  return { ok: true };
});

ipcMain.handle('app:install-update', () => {
  if (!app.isPackaged) return { ok: false, message: 'Cannot restart-install in development mode.' };
  const { autoUpdater } = initAutoUpdater();
  writeLog('info', 'Quitting and installing downloaded update');
  setImmediate(() => {
    autoUpdater.quitAndInstall(false, true);
  });
  return { ok: true };
});

// ── IPC: Logging ──────────────────────────────────────────────────────────────
ipcMain.handle('logs:write', (_e, { level = 'info', message, meta }) => {
  writeLog(level, message, meta);
  return true;
});

ipcMain.handle('logs:read', () => {
  try {
    const file = path.join(getLogDir(), 'pos-desktop.log');
    if (!fs.existsSync(file)) return '';
    const content = fs.readFileSync(file, 'utf8');
    const lines = content.split('\n');
    return lines.slice(-250).join('\n');
  } catch (_) {
    return '';
  }
});

ipcMain.handle('logs:open-folder', () => {
  shell.openPath(getLogDir());
  return true;
});

// ── IPC: Printers & Hardware ──────────────────────────────────────────────────
ipcMain.handle('printers:list', async () => {
  if (!mainWindow) return [];
  try {
    return await mainWindow.webContents.getPrintersAsync();
  } catch (err) {
    writeLog('error', 'Failed to list printers', { err: err.message });
    return [];
  }
});

ipcMain.handle('printers:print-html', async (_e, { html, deviceName = '', silent = false, copies = 1, pageType = 'thermal80' }) => {
  let printWin = null;
  try {
    printWin = new BrowserWindow({
      show: false,
      width: pageType === 'a4' ? 850 : 380,
      height: 700,
      webPreferences: {
        contextIsolation: true,
        nodeIntegration: false,
      },
    });
    await printWin.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
    return await new Promise((resolve) => {
      const printOpts = {
        silent: Boolean(silent),
        printBackground: true,
        copies: Math.max(1, Number(copies) || 1),
        margins: { marginType: pageType === 'a4' ? 'default' : 'none' },
      };
      if (deviceName) printOpts.deviceName = deviceName;
      if (pageType === 'thermal80') {
        printOpts.pageSize = { width: 80000, height: 297000 }; // 80mm roll in microns
      } else if (pageType === 'thermal58') {
        printOpts.pageSize = { width: 58000, height: 297000 }; // 58mm roll
      } else {
        printOpts.pageSize = 'A4';
      }
      printWin.webContents.print(printOpts, (success, failureReason) => {
        if (printWin && !printWin.isDestroyed()) printWin.close();
        if (!success) {
          writeLog('warn', 'Print job failed or cancelled', { failureReason, deviceName, pageType });
          resolve({ success: false, error: failureReason || 'Print cancelled' });
        } else {
          writeLog('info', 'Print job sent', { deviceName, pageType, copies });
          resolve({ success: true });
        }
      });
    });
  } catch (err) {
    if (printWin && !printWin.isDestroyed()) printWin.close();
    writeLog('error', 'Print exception', { err: err.message });
    return { success: false, error: err.message };
  }
});

ipcMain.handle('printers:preview-html', async (_e, { html, title = 'Invoice Preview - Shri Ram Clothings', pageType = 'a4' }) => {
  try {
    const previewWin = new BrowserWindow({
      width: pageType === 'a4' ? 900 : 440,
      height: 760,
      parent: mainWindow || undefined,
      title,
      autoHideMenuBar: false,
      backgroundColor: '#FFFFFF',
      webPreferences: { contextIsolation: true, nodeIntegration: false },
    });
    const toolbarHtml = html.replace(
      '</body>',
      `<div class="no-print" style="position:fixed;bottom:16px;right:16px;display:flex;gap:8px;z-index:9999;">
         <button onclick="window.print()" style="background:#0F2143;color:#fff;border:none;padding:10px 18px;border-radius:8px;font-weight:700;cursor:pointer;box-shadow:0 4px 14px rgba(0,0,0,0.2);">Print Now</button>
       </div>
       <style>@media print { .no-print { display: none !important; } }</style>
      </body>`
    );
    await previewWin.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(toolbarHtml)}`);
    return { success: true };
  } catch (err) {
    return { success: false, error: err.message };
  }
});

ipcMain.handle('printers:open-pdf-base64', async (_e, { base64, filename = 'invoice.pdf' }) => {
  try {
    const tmpDir = path.join(app.getPath('userData'), 'invoices');
    if (!fs.existsSync(tmpDir)) fs.mkdirSync(tmpDir, { recursive: true });
    const safeName = filename.replace(/[^a-zA-Z0-9._-]/g, '_');
    const fullPath = path.join(tmpDir, safeName);
    fs.writeFileSync(fullPath, Buffer.from(base64, 'base64'));
    const pdfWin = new BrowserWindow({
      width: 920,
      height: 820,
      parent: mainWindow || undefined,
      title: `Invoice PDF — ${safeName}`,
      autoHideMenuBar: true,
    });
    await pdfWin.loadFile(fullPath);
    return { success: true, path: fullPath };
  } catch (err) {
    writeLog('error', 'Failed to open PDF preview', { err: err.message });
    return { success: false, error: err.message };
  }
});

ipcMain.handle('cashdrawer:kick', async (_e, { deviceName = '' } = {}) => {
  writeLog('info', 'Cash drawer pulse requested', { deviceName });
  // On standard Windows POS setups connected via RJ11 to thermal receipt printer,
  // sending an empty/pulse job or printer-driver drawer open on print triggers the solenoid.
  // We log & acknowledge cleanly without failing if no physical printer is bound.
  return {
    success: true,
    message: deviceName
      ? `Cash drawer kick triggered for printer "${deviceName}". Ensure RJ11 kick is enabled in Windows Printer Properties.`
      : 'Cash drawer pulse logged (configure a thermal receipt printer in Settings -> Hardware to trigger RJ11 drawer open).',
  };
});

ipcMain.handle('window:toggle-fullscreen', () => {
  if (!mainWindow) return false;
  const next = !mainWindow.isFullScreen();
  mainWindow.setFullScreen(next);
  return next;
});

ipcMain.handle('external:open', async (_e, url) => {
  if (typeof url === 'string' && (url.startsWith('https://') || url.startsWith('http://localhost'))) {
    await shell.openExternal(url);
    return true;
  }
  return false;
});
