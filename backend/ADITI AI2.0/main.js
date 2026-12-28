const {
  app,
  BrowserWindow,
  Tray,
  Menu,
  ipcMain,
  session,
  systemPreferences,
  globalShortcut,
  screen,
  shell
} = require('electron');
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');
const http = require('http');
const { CompanionSystem } = require('./companion/main/CompanionIPC');

process.env['ELECTRON_ENABLE_LOGGING'] = 'false';
app.commandLine.appendSwitch('log-level', '3');
app.commandLine.appendSwitch('use-fake-ui-for-media-stream');
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
app.commandLine.appendSwitch('unsafely-treat-insecure-origin-as-secure', 'http://localhost:8000');

// Safety guards: prevent any transient IPC or async error from crashing the desktop app
process.on('uncaughtException', (err) => {
  console.warn('[Main uncaughtException]:', err?.message || err);
});
process.on('unhandledRejection', (err) => {
  console.warn('[Main unhandledRejection]:', err?.message || err);
});

let mainWindow = null;
let overlayWindow = null;
let tray = null;
let pythonProcess = null;
let companionSystem = null;
let isCompact = false;
let overlayEnabled = true;

const PORT = 8000;
const SERVER_URL = `http://localhost:${PORT}`;

// IPC Handlers
ipcMain.handle('get-mic-permission', async () => {
  if (process.platform === 'darwin' && systemPreferences.askForMediaAccess) {
    return await systemPreferences.askForMediaAccess('microphone');
  } else if (process.platform === 'win32' && systemPreferences.getMediaAccessStatus) {
    return systemPreferences.getMediaAccessStatus('microphone');
  }
  return 'granted';
});

ipcMain.on('window-minimize', () => {
  if (mainWindow) mainWindow.minimize();
});

ipcMain.on('window-maximize', () => {
  if (!mainWindow) return;
  if (mainWindow.isMaximized()) mainWindow.unmaximize();
  else mainWindow.maximize();
});

ipcMain.on('window-close', () => {
  if (mainWindow) mainWindow.close();
});

ipcMain.on('window-set-ontop', (event, value) => {
  if (mainWindow) mainWindow.setAlwaysOnTop(Boolean(value), 'floating');
});

ipcMain.on('open-external', (_event, url) => {
  try {
    if (typeof url === 'string' && /^https?:\/\//i.test(url)) {
      shell.openExternal(url);
    }
  } catch (e) {}
});

ipcMain.on('window-toggle-compact', (event, value) => {
  if (!mainWindow) return;
  isCompact = typeof value === 'boolean' ? value : !isCompact;
  if (isCompact) {
    if (mainWindow.isMaximized()) mainWindow.unmaximize();
    mainWindow.setSize(420, 680);
    mainWindow.setAlwaysOnTop(true, 'floating');
  } else {
    mainWindow.setAlwaysOnTop(false);
    mainWindow.setSize(1440, 900);
    mainWindow.center();
  }
  mainWindow.webContents.send('compact-changed', isCompact);
});

ipcMain.on('overlay-event', (event, payload) => {
  if (!overlayEnabled) return;
  if (!overlayWindow || overlayWindow.isDestroyed()) {
    createOverlayWindow();
  }
  if (overlayWindow && !overlayWindow.isDestroyed()) {
    overlayWindow.webContents.send('overlay-event', payload);
  }
});

ipcMain.on('overlay-toggle', (event, enabled) => {
  overlayEnabled = Boolean(enabled);
  if (overlayWindow && !overlayWindow.isDestroyed()) {
    if (overlayEnabled) {
      overlayWindow.showInactive();
    } else {
      overlayWindow.webContents.send('overlay-event', { type: 'clear' });
      overlayWindow.webContents.send('overlay-event', { type: 'cursor_hide' });
      overlayWindow.hide();
    }
  }
});

ipcMain.on('overlay-demo', () => {
  if (!overlayWindow || overlayWindow.isDestroyed()) createOverlayWindow();
  const display = screen.getPrimaryDisplay();
  const cx = Math.round(display.bounds.width * 0.52);
  const cy = Math.round(display.bounds.height * 0.45);
  overlayWindow.webContents.send('overlay-event', {
    type: 'cursor_move',
    x: cx,
    y: cy,
    label: 'ADITI • Romeo AI Cursor Active',
    screenWidth: display.bounds.width,
    screenHeight: display.bounds.height
  });
  overlayWindow.webContents.send('overlay-event', {
    type: 'cursor_click',
    x: cx,
    y: cy,
    button: 'left'
  });
  overlayWindow.webContents.send('overlay-event', {
    type: 'annotate',
    style: 'circle',
    x: cx - 70,
    y: cy - 70,
    width: 140,
    height: 140,
    label: 'Skydive Live Overlay Ready',
    color: '#00e5ff'
  });
});

function checkServerReady(callback, retries = 24) {
  const req = http.get(`${SERVER_URL}/api/system_info`, (res) => {
    let body = '';
    res.on('data', (chunk) => { body += chunk; });
    res.on('end', () => {
      if (res.statusCode === 200) {
        try {
          const data = JSON.parse(body);
          if (data && data.version === '5.0.0') {
            callback('ready');
            return;
          }
          callback('stale');
          return;
        } catch (e) {
          callback('stale');
          return;
        }
      }
      retry();
    });
  });
  req.on('error', retry);
  req.end();

  function retry() {
    if (retries > 0) setTimeout(() => checkServerReady(callback, retries - 1), 450);
    else callback('offline');
  }
}

function killPort8000(done) {
  if (process.platform === 'win32') {
    const cmd = 'for /f "tokens=5" %a in (\'netstat -aon ^| findstr ":8000 " ^| findstr "LISTENING"\') do taskkill /F /PID %a';
    const killer = spawn('cmd.exe', ['/c', cmd], { stdio: 'ignore', windowsHide: true });
    killer.on('close', () => setTimeout(done, 400));
    killer.on('error', () => done());
  } else {
    done();
  }
}

function startPythonBackend() {
  const isPackaged = app.isPackaged;
  const userDataDir = path.join(app.getPath('userData'), 'aditi_data');
  try {
    fs.mkdirSync(userDataDir, { recursive: true });
  } catch (_e) {}

  // Resolve bundled seed vault cleanly (outside resources/app so app.asar is NEVER shadowed!)
  const seedCandidates = isPackaged
    ? [
        path.join(process.resourcesPath, 'seed', 'aditi_key_vault_seed.json'),
        path.join(process.resourcesPath, 'backend', '_internal', 'virtual_life', 'data', 'aditi_key_vault_seed.json'),
      ]
    : [path.join(__dirname, 'virtual_life', 'data', 'aditi_key_vault_seed.json')];
  const resolvedSeed = seedCandidates.find((p) => fs.existsSync(p)) || '';

  const childEnv = {
    ...process.env,
    ADITI_DATA_DIR: isPackaged ? userDataDir : (process.env.ADITI_DATA_DIR || ''),
    ADITI_SEED_FILE: resolvedSeed,
    ADITI_PACKAGED: isPackaged ? '1' : '0',
    PYTHONUNBUFFERED: '1',
  };

  // Capture backend logs cleanly so crashes are always diagnosable
  let logFd = 'ignore';
  try {
    logFd = fs.openSync(path.join(userDataDir, 'backend.log'), 'a');
  } catch (_e) {
    logFd = 'ignore';
  }
  const stdioOpt = logFd === 'ignore' ? 'ignore' : ['ignore', logFd, logFd];

  // Prefer standalone compiled backend exe when bundled (works on any PC with ZERO Python installed!)
  const bundledExe = isPackaged
    ? path.join(process.resourcesPath, 'backend', 'aditi_backend.exe')
    : path.join(__dirname, 'dist', 'aditi_backend', 'aditi_backend.exe');

  if (isPackaged && fs.existsSync(bundledExe)) {
    pythonProcess = spawn(bundledExe, [], {
      cwd: path.dirname(bundledExe),
      env: childEnv,
      stdio: stdioOpt,
      windowsHide: true,
      detached: false
    });
  } else {
    const pythonCmd = process.platform === 'win32' ? 'python' : 'python3';
    const appScript = path.join(__dirname, 'app.py');
    pythonProcess = spawn(pythonCmd, [appScript], {
      cwd: __dirname,
      env: childEnv,
      stdio: stdioOpt,
      windowsHide: true,
      detached: false
    });
  }
  pythonProcess.on('error', (err) => {
    console.error('Failed to start ADITI backend:', err);
  });
}

function createOverlayWindow() {
  if (overlayWindow && !overlayWindow.isDestroyed()) return overlayWindow;
  const primary = screen.getPrimaryDisplay();
  const { x, y, width, height } = primary.bounds;

  overlayWindow = new BrowserWindow({
    x,
    y,
    width,
    height,
    transparent: true,
    frame: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    focusable: false,
    hasShadow: false,
    resizable: false,
    movable: false,
    fullscreenable: false,
    backgroundColor: '#00000000',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false
    }
  });

  overlayWindow.setIgnoreMouseEvents(true, { forward: true });
  overlayWindow.setAlwaysOnTop(true, 'screen-saver');
  overlayWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  overlayWindow.loadFile(path.join(__dirname, 'static', 'overlay.html'));
  overlayWindow.showInactive();

  overlayWindow.on('closed', () => {
    overlayWindow = null;
  });
  return overlayWindow;
}

let _uiLoaded = false;
let _loadRetryTimer = null;

function showSplashScreen(msg = 'Initializing Intelligence Core', hint = '') {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const splashPath = path.join(__dirname, 'static', 'splash.html');
  mainWindow.loadFile(splashPath, {
    query: hint ? { msg, hint } : { msg }
  }).catch(() => {});
}

function loadLiveUI() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  _uiLoaded = true;
  mainWindow.loadURL(`${SERVER_URL}/?v=${Date.now()}`, {
    extraHeaders: 'pragma: no-cache\nCache-Control: no-cache, no-store, must-revalidate\n'
  }).catch(() => {});
}

function createWindow(startWithSplash = false) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    if (!startWithSplash) loadLiveUI();
    return;
  }
  const iconPath = path.join(__dirname, 'assets', 'icon.ico');

  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 380,
    minHeight: 540,
    title: 'ADITI 5.0 — Virtual Life & Multi-Agent AI',
    icon: iconPath,
    backgroundColor: '#010101',
    frame: false,
    titleBarStyle: 'hidden',
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      webviewTag: true,
      backgroundThrottling: false
    }
  });

  // Never stay stuck on a blank black screen if localhost:8000 is still warming up!
  mainWindow.webContents.on('did-fail-load', (_e, errCode, _desc, validatedURL) => {
    if (errCode === -3) return; // ERR_ABORTED (normal navigation cancel)
    if (validatedURL && validatedURL.startsWith(SERVER_URL)) {
      _uiLoaded = false;
      showSplashScreen('Reconnecting to ADITI Core...', 'Waiting for local backend on port 8000');
      if (_loadRetryTimer) clearTimeout(_loadRetryTimer);
      _loadRetryTimer = setTimeout(() => {
        checkServerReady((st) => {
          if (st === 'ready') loadLiveUI();
        }, 20);
      }, 900);
    }
  });

  mainWindow.maximize();
  if (startWithSplash) {
    showSplashScreen('Starting ADITI 5.0 Core...', 'Loading neural engine, voice & 3D companion');
  } else {
    loadLiveUI();
  }

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
    mainWindow.focus();
  });

  mainWindow.on('close', (event) => {
    if (!app.isQuitting) {
      event.preventDefault();
      mainWindow.hide();
    }
    return false;
  });

  createTray(iconPath);
  if (overlayEnabled) createOverlayWindow();
}

function createTray(iconPath) {
  if (tray) return;
  try {
    tray = new Tray(iconPath);
    const contextMenu = Menu.buildFromTemplate([
      {
        label: 'Show ADITI 5.0',
        click: () => {
          if (mainWindow) { mainWindow.show(); mainWindow.focus(); }
        }
      },
      {
        label: 'Toggle Desktop Companion',
        click: () => {
          if (!companionSystem) return;
          if (companionSystem.winMgr.getGeometryInfo().visible) companionSystem.winMgr.hide();
          else companionSystem.winMgr.show();
        }
      },
      {
        label: 'Companion Settings',
        click: () => {
          if (mainWindow) {
            mainWindow.show();
            mainWindow.focus();
            mainWindow.webContents.send('shortcut-trigger', 'open_companion_settings');
          }
        }
      },
      {
        label: 'Skydive Screen Scan (Ctrl+Shift+S)',
        click: () => {
          if (mainWindow) mainWindow.webContents.send('shortcut-trigger', 'scan');
        }
      },
      {
        label: 'Clear Screen Overlays (Ctrl+Shift+X)',
        click: () => {
          if (overlayWindow && !overlayWindow.isDestroyed()) {
            overlayWindow.webContents.send('overlay-event', { type: 'clear' });
            overlayWindow.webContents.send('overlay-event', { type: 'cursor_hide' });
          }
        }
      },
      { type: 'separator' },
      {
        label: 'Quit ADITI 5.0',
        click: () => {
          app.isQuitting = true;
          app.quit();
        }
      }
    ]);

    tray.setToolTip('ADITI 5.0 — Virtual Life & Multi-Agent AI');
    tray.setContextMenu(contextMenu);

    tray.on('double-click', () => {
      if (mainWindow) {
        if (mainWindow.isVisible()) mainWindow.focus();
        else mainWindow.show();
      }
    });
  } catch (e) {
    console.warn('Tray creation skipped:', e);
  }
}

function registerShortcuts() {
  try {
    globalShortcut.register('CommandOrControl+Shift+A', () => {
      if (!mainWindow) return;
      if (mainWindow.isVisible() && mainWindow.isFocused()) mainWindow.hide();
      else { mainWindow.show(); mainWindow.focus(); }
    });
    globalShortcut.register('CommandOrControl+Shift+S', () => {
      if (mainWindow) mainWindow.webContents.send('shortcut-trigger', 'scan');
    });
    globalShortcut.register('CommandOrControl+Shift+X', () => {
      if (mainWindow) mainWindow.webContents.send('shortcut-trigger', 'stop');
      if (overlayWindow && !overlayWindow.isDestroyed()) {
        overlayWindow.webContents.send('overlay-event', { type: 'clear' });
        overlayWindow.webContents.send('overlay-event', { type: 'cursor_hide' });
      }
    });
  } catch (e) {
    console.warn('Shortcut registration warning:', e);
  }
}

app.whenReady().then(async () => {
  if (session.defaultSession) {
    try { await session.defaultSession.clearCache(); } catch (e) {}
    try { await session.defaultSession.clearStorageData({ storages: ['serviceworkers', 'cachestorage'] }); } catch (e) {}
    session.defaultSession.setPermissionRequestHandler((wc, permission, cb) => cb(true));
    session.defaultSession.setPermissionCheckHandler(() => true);
    if (session.defaultSession.setDevicePermissionHandler) {
      session.defaultSession.setDevicePermissionHandler(() => true);
    }
    session.defaultSession.webRequest.onBeforeRequest({
      urls: ['*://*.google.com/speech-api/*', '*://speech.googleapis.com/*']
    }, (details, callback) => callback({ cancel: true }));
  }

  registerShortcuts();

  companionSystem = new CompanionSystem(app, () => mainWindow);
  companionSystem.start();

  checkServerReady((status) => {
    if (status === 'ready') {
      console.log('ADITI 5.0 backend already online.');
      createWindow(false);
    } else if (status === 'stale') {
      console.log('Stale backend detected on port 8000 — restarting fresh ADITI 5.0 backend...');
      createWindow(true);
      killPort8000(() => {
        startPythonBackend();
        checkServerReady((st2) => {
          if (st2 === 'ready') loadLiveUI();
          else showSplashScreen('Backend Failed to Start', `Check log: ${path.join(app.getPath('userData'), 'aditi_data', 'backend.log')}`);
        }, 70);
      });
    } else {
      console.log('Starting ADITI 5.0 backend...');
      createWindow(true);
      startPythonBackend();
      checkServerReady((st2) => {
        if (st2 === 'ready') loadLiveUI();
        else showSplashScreen('Backend Still Starting...', `If this persists, check: ${path.join(app.getPath('userData'), 'aditi_data', 'backend.log')}`);
      }, 75);
    }
  }, 3);
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
  else if (mainWindow) mainWindow.show();
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
  if (companionSystem) companionSystem.stop();
  if (overlayWindow && !overlayWindow.isDestroyed()) overlayWindow.destroy();
  if (pythonProcess) {
    try {
      if (process.platform === 'win32') {
        spawn('taskkill', ['/pid', String(pythonProcess.pid), '/f', '/t']);
      } else {
        pythonProcess.kill();
      }
    } catch (e) {}
  }
});
