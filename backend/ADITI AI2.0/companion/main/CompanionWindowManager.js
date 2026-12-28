const { app, BrowserWindow, Menu } = require('electron');
const path = require('path');
const { EventEmitter } = require('events');

class CompanionWindowManager extends EventEmitter {
  constructor(settingsManager, multiMonitorManager) {
    super();
    this.settings = settingsManager;
    this.monitors = multiMonitorManager;
    this.window = null;
    this.baseWidth = 260;
    this.baseHeight = 365;
    this.isInteractive = false;
    this.lastPos = { x: 100, y: 100 };
    this.followMode = Boolean(this.settings.get('behaviour', 'followMouse'));
    this.stayHere = false;
    this._saveTimer = null;
    this._lastScale = null;
    this._lastTaskbarMode = null;
    this._lastMultiMonitor = null;
    this._lastStartup = null;
    this._lastOnTop = null;
  }

  getSize() {
    const scale = Math.max(0.65, Math.min(1.45, Number(this.settings.get('animation', 'scale')) || 1.0));
    return {
      width: Math.round(this.baseWidth * scale),
      height: Math.round(this.baseHeight * scale)
    };
  }

  create() {
    if (this.window && !this.window.isDestroyed()) return this.window;
    if (!this.settings.get('general', 'enabled')) return null;

    const { width, height } = this.getSize();
    const savedX = this.settings.get('state', 'lastX');
    const savedY = this.settings.get('state', 'lastY');
    const allowMulti = this.settings.get('general', 'multiMonitor');

    let startPos;
    if (typeof savedX === 'number' && typeof savedY === 'number') {
      startPos = this.monitors.clampPosition(savedX, savedY, width, height, allowMulti);
    } else {
      startPos = this.monitors.getNamedPosition('taskbar_right', width, height);
    }
    this.lastPos = { x: startPos.x, y: startPos.y };

    this.window = new BrowserWindow({
      x: startPos.x,
      y: startPos.y,
      width,
      height,
      icon: path.join(__dirname, '..', '..', 'assets', 'icon.ico'),
      transparent: true,
      frame: false,
      alwaysOnTop: Boolean(this.settings.get('general', 'alwaysOnTop')),
      skipTaskbar: true,
      hasShadow: false,
      resizable: false,
      movable: true,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      focusable: false,
      backgroundColor: '#00000000',
      webPreferences: {
        preload: path.join(__dirname, '..', 'ui', 'companionPreload.js'),
        contextIsolation: true,
        nodeIntegration: false,
        backgroundThrottling: false
      }
    });

    this.window.setAlwaysOnTop(Boolean(this.settings.get('general', 'alwaysOnTop')), 'screen-saver');
    this.window.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: false });
    // Start click-through on empty pixels; renderer toggles interactivity when cursor hovers body!
    this.window.setIgnoreMouseEvents(true, { forward: true });

    this.window.loadFile(path.join(__dirname, '..', 'ui', 'companion.html'));

    if (this.settings.get('state', 'hidden')) {
      this.window.hide();
    } else {
      this.window.showInactive();
    }

    this.window.on('closed', () => {
      this.window = null;
    });

    this.applyStartupSetting(this.settings.get('general', 'startWithWindows'));
    return this.window;
  }

  destroy() {
    if (this._saveTimer) clearTimeout(this._saveTimer);
    if (this.window && !this.window.isDestroyed()) {
      this.window.destroy();
      this.window = null;
    }
  }

  setIgnoreMouse(ignore) {
    if (!this.window || this.window.isDestroyed()) return;
    if (this.isInteractive === !ignore) return;
    this.isInteractive = !ignore;
    this.window.setIgnoreMouseEvents(Boolean(ignore), { forward: true });
  }

  setBounds(x, y, persist = false) {
    if (!this.window || this.window.isDestroyed()) return;
    const { width, height } = this.getSize();
    const allowMulti = this.settings.get('general', 'multiMonitor');
    const clamped = this.monitors.clampPosition(x, y, width, height, allowMulti);

    if (clamped.x === this.lastPos.x && clamped.y === this.lastPos.y) return;
    this.lastPos = { x: clamped.x, y: clamped.y };
    try {
      this.window.setBounds({ x: clamped.x, y: clamped.y, width, height }, false);
    } catch (e) {}

    if (persist) {
      clearTimeout(this._saveTimer);
      this._saveTimer = setTimeout(() => {
        this.settings.setPosition(clamped.x, clamped.y, clamped.displayId ?? null);
        this.emit('position-changed', { ...this.lastPos, displayId: clamped.displayId });
      }, 450);
    }
  }

  applyScale(force = false) {
    if (!this.window || this.window.isDestroyed()) return;
    const scale = Math.max(0.65, Math.min(1.45, Number(this.settings.get('animation', 'scale')) || 1.0));
    const taskbarMode = Boolean(this.settings.get('general', 'taskbarMode'));
    const multiMonitor = Boolean(this.settings.get('general', 'multiMonitor'));
    if (!force && this._lastScale === scale && this._lastTaskbarMode === taskbarMode && this._lastMultiMonitor === multiMonitor) {
      return;
    }
    this._lastScale = scale;
    this._lastTaskbarMode = taskbarMode;
    this._lastMultiMonitor = multiMonitor;

    const { width, height } = this.getSize();
    const floorY = this.monitors.getFloorY(this.lastPos.x, this.lastPos.y, height);
    const nextY = taskbarMode ? floorY : this.lastPos.y;
    const clamped = this.monitors.clampPosition(this.lastPos.x, nextY, width, height, multiMonitor);
    this.lastPos = { x: clamped.x, y: clamped.y };
    try {
      this.window.setBounds({ x: clamped.x, y: clamped.y, width, height }, false);
    } catch (e) {}
    this.send('companion:resized', { width, height, scale });
  }

  applyStartupSetting(enabled) {
    const val = Boolean(enabled);
    if (this._lastStartup === val) return;
    this._lastStartup = val;
    try {
      if (process.platform === 'win32' || process.platform === 'darwin') {
        app.setLoginItemSettings({ openAtLogin: val });
      }
    } catch (e) {
      console.warn('[CompanionWindow] Startup setting skipped:', e.message);
    }
  }

  show(persist = true) {
    if (!this.window || this.window.isDestroyed()) this.create();
    if (this.window && !this.window.isDestroyed()) {
      if (!this.window.isVisible()) {
        this.window.showInactive();
      }
      if (persist && this.settings.get('state', 'hidden') !== false) {
        this.settings.update({ state: { hidden: false } });
      }
      this.send('companion:visibility', { visible: true });
    }
  }

  hide(persist = true) {
    if (this.window && !this.window.isDestroyed()) {
      if (this.window.isVisible()) {
        this.window.hide();
      }
      if (persist && this.settings.get('state', 'hidden') !== true) {
        this.settings.update({ state: { hidden: true } });
      }
      this.send('companion:visibility', { visible: false });
    }
  }

  setAlwaysOnTop(on) {
    const val = Boolean(on);
    if (this._lastOnTop === val) return;
    this._lastOnTop = val;
    if (this.window && !this.window.isDestroyed()) {
      this.window.setAlwaysOnTop(val, 'screen-saver');
    }
  }

  send(channel, payload) {
    if (this.window && !this.window.isDestroyed()) {
      this.window.webContents.send(channel, payload);
    }
  }

  openContextMenu(onAction) {
    if (!this.window || this.window.isDestroyed()) return;
    const outfits = ['angelic_white', 'starlight_lavender', 'sakura_white', 'sky_pastel'];
    const curOutfit = this.settings.get('animation', 'outfit');
    const curModel = this.settings.get('animation', 'model') || 'ADITI-avtar.vrm';

    const menu = Menu.buildFromTemplate([
      { label: 'Talk to Aditi', click: () => onAction('talk') },
      { type: 'separator' },
      {
        label: 'Follow Me',
        type: 'checkbox',
        checked: this.followMode,
        click: (item) => {
          this.followMode = item.checked;
          if (item.checked) this.stayHere = false;
          this.settings.update({ behaviour: { followMouse: item.checked } });
          onAction(item.checked ? 'follow_on' : 'follow_off');
        }
      },
      {
        label: 'Stay Here',
        type: 'checkbox',
        checked: this.stayHere,
        click: (item) => {
          this.stayHere = item.checked;
          if (item.checked) {
            this.followMode = false;
            this.settings.setRestingPosition(this.lastPos.x, this.lastPos.y);
          }
          onAction(item.checked ? 'stay_here' : 'roam_free');
        }
      },
      { type: 'separator' },
      { label: 'Sleep', click: () => onAction('sleep') },
      { label: 'Wake Up', click: () => onAction('wake_up') },
      { label: 'Dance', click: () => onAction('dance') },
      { label: 'Read', click: () => onAction('read') },
      { label: 'Drink Coffee', click: () => onAction('coffee') },
      { label: 'Watch With Me', click: () => onAction('watch') },
      { type: 'separator' },
      {
        label: 'Switch Model',
        submenu: this._getDynamicModelList().map((m) => ({
          label: m.label,
          type: 'radio',
          checked: curModel === m.id,
          click: () => onAction(`model:${m.id}`)
        }))
      },
      {
        label: 'Change Outfit',
        submenu: [
          { label: 'Angelic White (Default)', type: 'radio', checked: curOutfit === outfits[0], click: () => onAction('outfit:angelic_white') },
          { label: 'Starlight Lavender', type: 'radio', checked: curOutfit === outfits[1], click: () => onAction('outfit:starlight_lavender') },
          { label: 'Sakura White', type: 'radio', checked: curOutfit === outfits[2], click: () => onAction('outfit:sakura_white') },
          { label: 'Sky Pastel', type: 'radio', checked: curOutfit === outfits[3], click: () => onAction('outfit:sky_pastel') }
        ]
      },
      {
        label: 'Change Position',
        submenu: [
          { label: 'Taskbar Right', click: () => onAction('pos:taskbar_right') },
          { label: 'Taskbar Center', click: () => onAction('pos:taskbar_center') },
          { label: 'Taskbar Left', click: () => onAction('pos:taskbar_left') },
          { label: 'Top Right Corner', click: () => onAction('pos:top_right') }
        ]
      },
      { label: 'Companion Settings', click: () => onAction('open_settings') },
      { type: 'separator' },
      { label: 'Hide Companion', click: () => onAction('hide') }
    ]);

    menu.popup({ window: this.window });
  }

  _getDynamicModelList() {
    const fs = require('fs');
    const candidateDirs = [
      path.join(__dirname, '..', 'assets'),
    ];
    if (process.resourcesPath) {
      candidateDirs.push(path.join(process.resourcesPath, 'backend', '_internal', 'companion', 'assets'));
    }
    const byId = new Map();
    for (const assetsDir of candidateDirs) {
      const charsDir = path.join(assetsDir, 'characters');
      const manifestPath = path.join(assetsDir, 'asset_manifest.json');
      try {
        if (fs.existsSync(manifestPath)) {
          const m = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
          for (const item of m.models || []) {
            if (item && item.id && !byId.has(item.id)) byId.set(item.id, item.name || item.id);
          }
        }
      } catch (_e) {}
      try {
        if (fs.existsSync(charsDir)) {
          for (const file of fs.readdirSync(charsDir).sort()) {
            if (/\.(vrm|glb|gltf|fbx)$/i.test(file) && !byId.has(file)) {
              byId.set(file, file.replace(/\.(vrm|glb|gltf|fbx)$/i, ''));
            }
          }
        }
      } catch (_e) {}
    }
    if (!byId.size) byId.set('ADITI-avtar.vrm', 'ADITI Classic (Default)');
    return Array.from(byId.entries()).map(([id, label]) => ({ id, label }));
  }

  getGeometryInfo() {
    const { width, height } = this.getSize();
    return {
      x: this.lastPos.x,
      y: this.lastPos.y,
      width,
      height,
      floorY: this.monitors.getFloorY(this.lastPos.x, this.lastPos.y, height),
      displays: this.monitors.getSummary(),
      virtualBounds: this.monitors.getVirtualBounds(),
      cursor: this.monitors.getCursorScreenPoint(),
      visible: Boolean(this.window && !this.window.isDestroyed() && this.window.isVisible())
    };
  }
}

module.exports = { CompanionWindowManager };
