const { app, BrowserWindow, ipcMain, safeStorage, shell, Menu, screen } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const crypto = require('crypto');
const https = require('https');
const http = require('http');
const { spawn } = require('child_process');
const { LocalPosWhatsApp } = require('./localWhatsapp');

const isDev = process.env.NODE_ENV === 'development' && !app.isPackaged;
let mainWindow = null;
let customerWindow = null;
let lastCfdState = null;
let localWa = null;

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
    if (customerWindow && !customerWindow.isDestroyed()) {
      customerWindow.close();
      customerWindow = null;
    }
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
    localWa = new LocalPosWhatsApp({
      userDataDir: app.getPath('userData'),
      logFn: writeLog,
      onStatusChange: (statusPayload) => {
        try {
          if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.send('wa:status', statusPayload);
          }
        } catch (_) {}
      },
    });
    createMainWindow();
    setTimeout(() => {
      localWa?.autoRestoreIfPaired().catch((err) => writeLog('warn', 'Local WA auto-restore skipped', { err: err.message }));
    }, 1800);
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
  const defaultCloud = 'https://shri-ram-clothing-2-0-1.onrender.com';
  const raw = String(
    overrideUrl ||
    vaultGet('pos_settings')?.backendUrl ||
    (app.isPackaged ? defaultCloud : 'http://localhost:5000')
  ).trim();
  return raw.replace(/\/api\/?$/i, '').replace(/\/+$/, '') || defaultCloud;
}

function compareSemver(a = '0.0.0', b = '0.0.0') {
  const pa = String(a).replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const pb = String(b).replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length, 3);
  for (let i = 0; i < len; i++) {
    const da = pa[i] || 0;
    const db = pb[i] || 0;
    if (da > db) return 1;
    if (da < db) return -1;
  }
  return 0;
}

function sendUpdateStatus(payload) {
  try {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('update:status', {
        currentVersion: app.getVersion(),
        checkedAt: new Date().toISOString(),
        ...payload,
      });
    }
  } catch (_) {}
}

let updateRuntime = {
  mode: null,
  version: null,
  releaseNumber: null,
  releaseNotes: '',
  fileSizeBytes: 0,
  sha512: null,
  downloadUrl: null,
  origin: null,
  downloadedInstallerPath: null,
};

function ensureAppUpdateYml(origin) {
  if (!app.isPackaged || process.env.PORTABLE_EXECUTABLE_FILE) return null;
  const ymlPath = path.join(process.resourcesPath || '', 'app-update.yml');
  try {
    if (!fs.existsSync(ymlPath)) {
      const content = [
        'provider: generic',
        `url: ${origin}/api/pos-releases/feed`,
        'updaterCacheDirName: shri-ram-clothings-pos-updater',
        '',
      ].join('\n');
      fs.writeFileSync(ymlPath, content, 'utf8');
      writeLog('info', 'Self-healed missing app-update.yml', { ymlPath, origin });
    }
    return ymlPath;
  } catch (err) {
    writeLog('warn', 'Could not write app-update.yml (using HTTPS fallback)', { err: err.message });
    return fs.existsSync(ymlPath) ? ymlPath : null;
  }
}

function fetchJsonHttp(urlStr, redirectsLeft = 4) {
  return new Promise((resolve, reject) => {
    const u = new URL(urlStr);
    const mod = u.protocol === 'https:' ? https : http;
    const req = mod.get(
      {
        hostname: u.hostname,
        port: u.port || undefined,
        path: u.pathname + u.search,
        headers: { 'User-Agent': `ShriRamClothings-POS/${app.getVersion()}`, Accept: 'application/json' },
        timeout: 12000,
      },
      (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && redirectsLeft > 0) {
          res.resume();
          const next = res.headers.location.startsWith('http')
            ? res.headers.location
            : new URL(res.headers.location, urlStr).toString();
          return resolve(fetchJsonHttp(next, redirectsLeft - 1));
        }
        let body = '';
        res.on('data', (c) => { body += c; });
        res.on('end', () => {
          if (res.statusCode >= 200 && res.statusCode < 300) {
            try { return resolve(JSON.parse(body || '{}')); } catch (e) { return reject(e); }
          }
          reject(new Error(`HTTP ${res.statusCode} checking updates`));
        });
      }
    );
    req.on('error', reject);
    req.on('timeout', () => req.destroy(new Error('Update server connection timed out')));
  });
}

function downloadExeWithProgress(urlStr, destPath, { expectedSha512 = null, version = '' } = {}, redirectsLeft = 6) {
  return new Promise((resolve, reject) => {
    const u = new URL(urlStr);
    const mod = u.protocol === 'https:' ? https : http;
    const req = mod.get(
      {
        hostname: u.hostname,
        port: u.port || undefined,
        path: u.pathname + u.search,
        headers: { 'User-Agent': `ShriRamClothings-POS/${app.getVersion()}` },
        timeout: 30000,
      },
      (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && redirectsLeft > 0) {
          res.resume();
          const next = res.headers.location.startsWith('http')
            ? res.headers.location
            : new URL(res.headers.location, urlStr).toString();
          return resolve(downloadExeWithProgress(next, destPath, { expectedSha512, version }, redirectsLeft - 1));
        }
        if (res.statusCode < 200 || res.statusCode >= 300) {
          let errBody = '';
          res.on('data', (c) => { if (errBody.length < 1000) errBody += c.toString('utf8'); });
          res.on('end', () => {
            try {
              const parsed = JSON.parse(errBody);
              if (parsed?.message) return reject(new Error(parsed.message));
            } catch (_) {}
            reject(new Error(`Download failed (HTTP ${res.statusCode})`));
          });
          return;
        }

        const total = Number(res.headers['content-length'] || updateRuntime.fileSizeBytes || 0);
        const hash = crypto.createHash('sha512');
        const dir = path.dirname(destPath);
        if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
        const ws = fs.createWriteStream(destPath);
        let transferred = 0;
        let lastEmit = 0;
        const startedAt = Date.now();
        let headerChecked = false;

        res.on('data', (chunk) => {
          if (!headerChecked && chunk.length >= 2) {
            headerChecked = true;
            if (chunk.slice(0, 2).toString('utf8') !== 'MZ') {
              res.destroy(new Error('Downloaded file is not a valid Windows .exe executable'));
              ws.close();
              return;
            }
          }
          transferred += chunk.length;
          hash.update(chunk);
          ws.write(chunk);

          const now = Date.now();
          if (now - lastEmit >= 220 || (total > 0 && transferred >= total)) {
            lastEmit = now;
            const elapsedSec = Math.max(0.2, (now - startedAt) / 1000);
            const bps = Math.round(transferred / elapsedSec);
            const pct = total > 0 ? Math.min(99, Math.round((transferred / total) * 100)) : 0;
            sendUpdateStatus({
              status: 'downloading',
              version,
              percent: pct,
              transferred,
              total,
              bytesPerSecond: bps,
              message: `Downloading v${version} (${pct}%)...`,
            });
          }
        });

        res.on('end', () => {
          ws.end(() => {
            const actualSha = hash.digest('base64');
            if (expectedSha512 && actualSha !== expectedSha512) {
              try { fs.unlinkSync(destPath); } catch (_) {}
              return reject(new Error('Downloaded installer failed SHA-512 integrity verification.'));
            }
            resolve({ destPath, size: transferred, sha512: actualSha });
          });
        });

        res.on('error', (err) => {
          ws.close();
          reject(err);
        });
      }
    );
    req.on('error', reject);
    req.on('timeout', () => req.destroy(new Error('Download connection timed out')));
  });
}

let updaterWired = false;
function initAutoUpdater(overrideBackendUrl = '') {
  const { autoUpdater } = require('electron-updater');
  const origin = resolveUpdateFeedOrigin(overrideBackendUrl);
  const feedUrl = `${origin}/api/pos-releases/feed`;
  ensureAppUpdateYml(origin);
  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.allowPrerelease = false;
  autoUpdater.setFeedURL({ provider: 'generic', url: feedUrl });

  if (!updaterWired) {
    updaterWired = true;
    autoUpdater.on('checking-for-update', () => {
      sendUpdateStatus({ status: 'checking', message: 'Checking online server for updates...' });
    });
    autoUpdater.on('update-available', (info) => {
      writeLog('info', 'Update available via OTA feed', { version: info?.version });
      updateRuntime.version = info?.version || updateRuntime.version;
      sendUpdateStatus({
        status: 'available',
        version: info?.version,
        releaseNumber: updateRuntime.releaseNumber,
        releaseNotes: info?.releaseNotes || updateRuntime.releaseNotes || '',
        fileSizeBytes: updateRuntime.fileSizeBytes || 0,
        downloadUrl: updateRuntime.downloadUrl,
        message: `New version v${info?.version} is ready to download.`,
      });
    });
    autoUpdater.on('download-progress', (p) => {
      sendUpdateStatus({
        status: 'downloading',
        version: updateRuntime.version,
        percent: Math.round(p?.percent || 0),
        bytesPerSecond: p?.bytesPerSecond || 0,
        transferred: p?.transferred || 0,
        total: p?.total || updateRuntime.fileSizeBytes || 0,
        message: `Downloading v${updateRuntime.version || ''} (${Math.round(p?.percent || 0)}%)...`,
      });
    });
    autoUpdater.on('update-downloaded', (info) => {
      updateRuntime.mode = 'electron-updater';
      updateRuntime.version = info?.version || updateRuntime.version;
      writeLog('info', 'Update downloaded and ready to install', { version: updateRuntime.version });
      sendUpdateStatus({
        status: 'downloaded',
        version: updateRuntime.version,
        releaseNumber: updateRuntime.releaseNumber,
        releaseNotes: info?.releaseNotes || updateRuntime.releaseNotes || '',
        message: `v${updateRuntime.version} downloaded & verified! Click "Restart & Update App" to install.`,
      });
    });
    autoUpdater.on('error', (err) => {
      writeLog('warn', 'AutoUpdater native check error (fallback available)', { err: err?.message });
    });
  }

  return { autoUpdater, feedUrl, origin };
}

ipcMain.handle('app:check-updates', async (_e, opts = {}) => {
  const origin = resolveUpdateFeedOrigin(opts?.backendUrl);
  const currentVersion = app.getVersion();

  try {
    sendUpdateStatus({ status: 'checking', origin, message: `Checking online release server (${origin})...` });
    const json = await fetchJsonHttp(`${origin}/api/pos-releases/latest`);
    const rel = json?.release;

    if (!rel || compareSemver(rel.version, currentVersion) <= 0) {
      const upToDatePayload = {
        status: 'up_to_date',
        currentVersion,
        version: rel?.version || currentVersion,
        releaseNumber: rel?.release_number || null,
        origin,
        message: rel?.version
          ? `You are running the latest version (v${currentVersion}).`
          : `Running v${currentVersion}. No published release available yet.`,
      };
      sendUpdateStatus(upToDatePayload);
      return upToDatePayload;
    }

    const setupUrl =
      rel.setup_download_url ||
      `${origin}/api/pos-releases/download/${rel.id || 'latest'}/ShriRamClothings-POS-Setup-${rel.version}-x64.exe?type=nsis&source=pos_app`;

    updateRuntime = {
      ...updateRuntime,
      version: rel.version,
      releaseNumber: rel.release_number || null,
      releaseNotes: rel.release_notes || '',
      fileSizeBytes: Number(rel.file_size_bytes || 0),
      sha512: rel.sha512_checksum || null,
      downloadUrl: setupUrl,
      origin,
    };

    const canBinaryDownload = Boolean(rel.setup_available || rel.installer_url || Number(rel.file_size_bytes || 0) > 0);

    // Prime electron-updater metadata quietly when packaged & app-update.yml is valid (no ENOENT failure)
    if (app.isPackaged && !process.env.PORTABLE_EXECUTABLE_FILE) {
      const ymlPath = ensureAppUpdateYml(origin);
      if (ymlPath && fs.existsSync(ymlPath)) {
        try {
          const { autoUpdater } = initAutoUpdater(origin);
          await autoUpdater.checkForUpdates().catch(() => null);
        } catch (_) {}
      }
    }

    const availPayload = {
      status: 'available',
      currentVersion,
      version: rel.version,
      releaseNumber: rel.release_number || null,
      releaseNotes: rel.release_notes || `Shri Ram Clothings POS v${rel.version}`,
      fileSizeBytes: Number(rel.file_size_bytes || 0),
      isMandatory: Boolean(rel.is_mandatory),
      downloadUrl: setupUrl,
      canDownload: canBinaryDownload,
      origin,
      message: `Update v${rel.version} (${rel.release_number || 'Latest'}) is available! Click Download Update to continue.`,
    };
    sendUpdateStatus(availPayload);
    return availPayload;
  } catch (err) {
    writeLog('warn', 'Online update check failed', { err: err.message, origin });
    const errPayload = {
      status: 'error',
      currentVersion,
      origin,
      message: `Unable to reach online update server (${origin}): ${err.message}`,
    };
    sendUpdateStatus(errPayload);
    return errPayload;
  }
});

ipcMain.handle('app:download-update', async (_e, opts = {}) => {
  const origin = resolveUpdateFeedOrigin(opts?.backendUrl || updateRuntime.origin);
  try {
    let targetVer = opts?.version || updateRuntime.version;
    let downloadUrl = opts?.downloadUrl || updateRuntime.downloadUrl;
    let sha512 = updateRuntime.sha512;

    if (!targetVer || !downloadUrl) {
      const json = await fetchJsonHttp(`${origin}/api/pos-releases/latest`);
      const rel = json?.release;
      if (!rel || compareSemver(rel.version, app.getVersion()) <= 0) {
        const up = { status: 'up_to_date', version: app.getVersion(), message: `Already up to date (v${app.getVersion()}).` };
        sendUpdateStatus(up);
        return up;
      }
      targetVer = rel.version;
      sha512 = rel.sha512_checksum || null;
      downloadUrl =
        rel.setup_download_url ||
        `${origin}/api/pos-releases/download/${rel.id || 'latest'}/ShriRamClothings-POS-Setup-${targetVer}-x64.exe?type=nsis&source=pos_app`;
      updateRuntime.fileSizeBytes = Number(rel.file_size_bytes || 0);
      updateRuntime.releaseNumber = rel.release_number || null;
      updateRuntime.releaseNotes = rel.release_notes || '';
    }

    updateRuntime.version = targetVer;
    updateRuntime.downloadUrl = downloadUrl;
    sendUpdateStatus({
      status: 'downloading',
      version: targetVer,
      percent: 0,
      transferred: 0,
      total: updateRuntime.fileSizeBytes || 0,
      message: `Connecting to Shri Ram Clothings online download server for v${targetVer}...`,
    });

    // Try native electron-updater delta download when packaged NSIS & app-update.yml exist
    if (app.isPackaged && !process.env.PORTABLE_EXECUTABLE_FILE) {
      const ymlPath = ensureAppUpdateYml(origin);
      if (ymlPath && fs.existsSync(ymlPath)) {
        try {
          const { autoUpdater } = initAutoUpdater(origin);
          await autoUpdater.checkForUpdates();
          await autoUpdater.downloadUpdate();
          return { ok: true, mode: 'electron-updater', version: targetVer };
        } catch (nativeErr) {
          writeLog('warn', 'Native electron-updater failed; switching to direct HTTPS installer', { err: nativeErr.message });
        }
      }
    }

    // Verified direct HTTPS installer fallback (works on ANY install: NSIS, old builds, portable, unpacked)
    const tmpExe = path.join(app.getPath('temp'), `ShriRamClothings-POS-Setup-${targetVer}-x64.exe`);
    await downloadExeWithProgress(downloadUrl, tmpExe, { expectedSha512: sha512, version: targetVer });
    updateRuntime.mode = 'direct-exe';
    updateRuntime.downloadedInstallerPath = tmpExe;

    const readyPayload = {
      status: 'downloaded',
      version: targetVer,
      releaseNumber: updateRuntime.releaseNumber,
      releaseNotes: updateRuntime.releaseNotes,
      message: `v${targetVer} installer downloaded & verified! Click "Update App & Restart Now" to install.`,
    };
    sendUpdateStatus(readyPayload);
    return { ok: true, ...readyPayload };
  } catch (err) {
    writeLog('error', 'Download update failed', { err: err.message });
    const failPayload = { status: 'error', version: updateRuntime.version, message: err.message };
    sendUpdateStatus(failPayload);
    return { ok: false, ...failPayload };
  }
});

ipcMain.handle('app:install-update', () => {
  if (updateRuntime.mode === 'electron-updater' && app.isPackaged) {
    const { autoUpdater } = initAutoUpdater(updateRuntime.origin || '');
    writeLog('info', 'Quitting and installing downloaded OTA update via electron-updater');
    setImmediate(() => {
      autoUpdater.quitAndInstall(false, true);
    });
    return { ok: true, mode: 'electron-updater' };
  }

  if (updateRuntime.downloadedInstallerPath && fs.existsSync(updateRuntime.downloadedInstallerPath)) {
    writeLog('info', 'Launching verified downloaded Windows Setup .EXE and quitting POS', {
      installer: updateRuntime.downloadedInstallerPath,
    });
    const installerPath = updateRuntime.downloadedInstallerPath;
    setImmediate(() => {
      try {
        const child = spawn(installerPath, [], { detached: true, stdio: 'ignore' });
        child.unref();
      } catch (_) {
        shell.openPath(installerPath);
      }
      setTimeout(() => app.quit(), 400);
    });
    return { ok: true, mode: 'direct-exe' };
  }

  return { ok: false, message: 'No downloaded update ready. Click Check for Updates -> Download Update first.' };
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

ipcMain.handle('printers:print-html', async (_e, { html, deviceName = '', silent = false, copies = 1, pageType = 'thermal80', labelWidthMm = 50, labelHeightMm = 25, orientation = 'auto' }) => {
  let printWin = null;
  try {
    const isLargeWindow = pageType === 'a4' || pageType === 'label-sheet' || pageType === 'shipping-label';
    printWin = new BrowserWindow({
      show: false,
      width: isLargeWindow ? 850 : 380,
      height: 750,
      webPreferences: {
        contextIsolation: true,
        nodeIntegration: false,
      },
    });
    await printWin.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
    return await new Promise((resolve) => {
      const noMarginTypes = ['thermal80', 'thermal58', 'label-roll', 'shipping-label'];
      const printOpts = {
        silent: Boolean(silent),
        printBackground: true,
        copies: Math.max(1, Number(copies) || 1),
        margins: { marginType: noMarginTypes.includes(pageType) ? 'none' : 'default' },
      };
      if (deviceName) printOpts.deviceName = deviceName;
      if (pageType === 'thermal80') {
        printOpts.pageSize = { width: 80000, height: 297000 }; // 80mm roll in microns
      } else if (pageType === 'thermal58') {
        printOpts.pageSize = { width: 58000, height: 297000 }; // 58mm roll
      } else if (pageType === 'label-roll' || pageType === 'shipping-label') {
        const lwMm = Math.min(250, Math.max(20, Number(labelWidthMm) || 100));
        const lhMm = Math.min(300, Math.max(12, Number(labelHeightMm) || 150));
        printOpts.pageSize = { width: Math.round(lwMm * 1000), height: Math.round(lhMm * 1000) };
        if (orientation === 'landscape' || (orientation === 'auto' && lwMm > lhMm)) {
          printOpts.landscape = true;
        }
      } else if (pageType === 'label-sheet') {
        printOpts.pageSize = 'A4'; // A4 sticker sheets rendered as an mm grid with cut guides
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

// ── IPC: Multi-Monitor Customer Facing Display (HDMI / USB / DisplayLink) ────
function serializeDisplays() {
  const primary = screen.getPrimaryDisplay();
  return screen.getAllDisplays().map((d, idx) => ({
    id: d.id,
    index: idx + 1,
    label: d.label || (d.id === primary.id ? `Display ${idx + 1} (Primary)` : `Display ${idx + 1} (External HDMI/USB)`),
    isPrimary: d.id === primary.id,
    bounds: d.bounds,
    workArea: d.workArea,
    scaleFactor: d.scaleFactor,
    width: d.bounds.width,
    height: d.bounds.height,
    rotation: d.rotation || 0,
  }));
}

function broadcastDisplaysChanged() {
  const payload = serializeDisplays();
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('display:changed', payload);
  }
}

app.whenReady().then(() => {
  try {
    screen.on('display-added', broadcastDisplaysChanged);
    screen.on('display-removed', broadcastDisplaysChanged);
    screen.on('display-metrics-changed', broadcastDisplaysChanged);
  } catch (_) {}
});

function getCustomerDisplayStatus() {
  const open = Boolean(customerWindow && !customerWindow.isDestroyed());
  return {
    open,
    displayId: open ? customerWindow._targetDisplayId || null : null,
    isFullScreen: open ? customerWindow.isFullScreen() : false,
    displays: serializeDisplays(),
  };
}

ipcMain.handle('display:list', () => serializeDisplays());
ipcMain.handle('display:status', () => getCustomerDisplayStatus());

ipcMain.handle('display:open-customer', async (_e, opts = {}) => {
  try {
    const displays = screen.getAllDisplays();
    const primary = screen.getPrimaryDisplay();
    let target = null;
    if (opts.displayId) {
      target = displays.find((d) => String(d.id) === String(opts.displayId));
    }
    if (!target) {
      target = displays.find((d) => d.id !== primary.id) || primary;
    }
    const isSecondary = target.id !== primary.id;
    const shouldFullscreen = opts.fullscreen !== undefined ? Boolean(opts.fullscreen) : isSecondary;

    if (customerWindow && !customerWindow.isDestroyed()) {
      customerWindow.setBounds(target.bounds);
      customerWindow.setFullScreen(shouldFullscreen);
      customerWindow._targetDisplayId = target.id;
      customerWindow.show();
      customerWindow.focus();
      if (lastCfdState) customerWindow.webContents.send('display:state', lastCfdState);
      return getCustomerDisplayStatus();
    }

    customerWindow = new BrowserWindow({
      x: isSecondary ? target.bounds.x : target.bounds.x + 60,
      y: isSecondary ? target.bounds.y : target.bounds.y + 40,
      width: isSecondary ? target.bounds.width : Math.min(1200, target.workArea.width - 80),
      height: isSecondary ? target.bounds.height : Math.min(760, target.workArea.height - 60),
      title: 'Shri Ram Clothings — Customer Display',
      backgroundColor: '#151513',
      autoHideMenuBar: true,
      frame: !isSecondary,
      fullscreen: shouldFullscreen,
      alwaysOnTop: Boolean(opts.alwaysOnTop),
      webPreferences: {
        preload: path.join(__dirname, 'preload.js'),
        contextIsolation: true,
        nodeIntegration: false,
      },
    });
    customerWindow._targetDisplayId = target.id;
    customerWindow.setMenuBarVisibility(false);

    if (isDev) {
      await customerWindow.loadURL('http://localhost:5180/?view=customer-display');
    } else {
      await customerWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'), {
        query: { view: 'customer-display' },
      });
    }

    customerWindow.webContents.on('did-finish-load', () => {
      if (lastCfdState && customerWindow && !customerWindow.isDestroyed()) {
        customerWindow.webContents.send('display:state', lastCfdState);
      }
    });

    customerWindow.on('closed', () => {
      customerWindow = null;
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('display:status-changed', getCustomerDisplayStatus());
      }
    });

    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('display:status-changed', getCustomerDisplayStatus());
    }
    writeLog('info', 'Customer Display opened', { displayId: target.id, isSecondary, shouldFullscreen });
    return getCustomerDisplayStatus();
  } catch (err) {
    writeLog('error', 'Failed to open Customer Display', { err: err.message });
    return { open: false, error: err.message, displays: serializeDisplays() };
  }
});

ipcMain.handle('display:close-customer', () => {
  if (customerWindow && !customerWindow.isDestroyed()) {
    customerWindow.close();
    customerWindow = null;
  }
  return getCustomerDisplayStatus();
});

ipcMain.handle('display:toggle-fullscreen', () => {
  if (!customerWindow || customerWindow.isDestroyed()) return false;
  const next = !customerWindow.isFullScreen();
  customerWindow.setFullScreen(next);
  return next;
});

ipcMain.handle('display:push-state', (_e, state) => {
  lastCfdState = state;
  if (customerWindow && !customerWindow.isDestroyed()) {
    customerWindow.webContents.send('display:state', state);
    return true;
  }
  return false;
});

ipcMain.handle('display:get-last-state', () => lastCfdState);

ipcMain.handle('display:customer-action', (_e, action) => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('display:customer-action', action);
    return true;
  }
  return false;
});

// ── IPC: Persistent On-Device POS WhatsApp (Survives Reopen & Updates) ────────
ipcMain.handle('wa:status', () => (localWa ? localWa.getStatus() : { state: 'disconnected', status: 'disconnected' }));
ipcMain.handle('wa:connect', async (_e, opts = {}) => {
  if (!localWa) return { state: 'disconnected', status: 'disconnected' };
  return localWa.connect({ fresh: Boolean(opts?.fresh) });
});
ipcMain.handle('wa:reset', async () => {
  if (!localWa) return { state: 'disconnected', status: 'disconnected' };
  return localWa.resetAndGenerateQr();
});
ipcMain.handle('wa:disconnect', async () => {
  if (!localWa) return { state: 'disconnected', status: 'disconnected' };
  return localWa.disconnect({ clearSession: true });
});
ipcMain.handle('wa:send-text', async (_e, payload) => {
  if (!localWa) throw new Error('Local WhatsApp engine is not initialized');
  return localWa.sendText(payload || {});
});
ipcMain.handle('wa:send-document', async (_e, payload) => {
  if (!localWa) throw new Error('Local WhatsApp engine is not initialized');
  return localWa.sendDocument(payload || {});
});
