/**
 * ADITI 5.0 — SecondaryCompanionWindow
 * Optional second transparent desktop companion window (Companion B) for simultaneous
 * multi-companion & virtual family desktop presence. Placed on the opposite taskbar side
 * to avoid colliding with Companion A; zero resource usage when disabled.
 */

const { BrowserWindow } = require('electron');
const path = require('path');

class SecondaryCompanionWindow {
  constructor(settingsManager, multiMonitorManager) {
    this.settings = settingsManager;
    this.monitors = multiMonitorManager;
    this.window = null;
  }

  sync() {
    const mc = this.settings.get('multiCompanion') || {};
    if (mc.enabled && this.settings.get('general', 'enabled')) {
      this.create(mc);
    } else {
      this.destroy();
    }
  }

  create(mc = {}) {
    if (this.window && !this.window.isDestroyed()) {
      this.window.webContents.send('companion:settings-changed', this._patchedSettings(mc));
      return this.window;
    }
    const scale = Math.max(0.65, Math.min(1.45, Number(this.settings.get('animation', 'scale')) || 1.0));
    const width = Math.round(260 * scale);
    const height = Math.round(365 * scale);
    const pos = this.monitors.getNamedPosition('taskbar_left', width, height);

    this.window = new BrowserWindow({
      x: pos.x,
      y: pos.y,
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
    this.window.setIgnoreMouseEvents(true, { forward: true });
    this.window.loadFile(path.join(__dirname, '..', 'ui', 'companion.html'), { query: { slot: 'B', model: mc.modelB || 'ADITI-1.2.vrm' } });
    this.window.showInactive();
    this.window.on('closed', () => { this.window = null; });
    return this.window;
  }

  _patchedSettings(mc) {
    const base = this.settings.getAll();
    base.animation.model = mc.modelB || 'ADITI-1.2.vrm';
    return base;
  }

  send(channel, payload) {
    if (this.window && !this.window.isDestroyed()) {
      this.window.webContents.send(channel, payload);
    }
  }

  destroy() {
    if (this.window && !this.window.isDestroyed()) {
      this.window.destroy();
      this.window = null;
    }
  }
}

module.exports = { SecondaryCompanionWindow };
