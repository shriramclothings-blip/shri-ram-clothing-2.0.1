const { ipcMain } = require('electron');
const { CompanionSettingsManager } = require('./CompanionSettingsManager');
const { MultiMonitorManager } = require('./MultiMonitorManager');
const { DesktopAwarenessService } = require('./DesktopAwarenessService');
const { MediaDetectionService } = require('./MediaDetectionService');
const { CompanionWindowManager } = require('./CompanionWindowManager');
const { SecondaryCompanionWindow } = require('./SecondaryCompanionWindow');

class CompanionSystem {
  constructor(app, getMainWindow) {
    this.app = app;
    this.getMainWindow = getMainWindow;

    this.settings = new CompanionSettingsManager(app.getPath('userData'));
    this.monitors = new MultiMonitorManager();
    this.awareness = new DesktopAwarenessService(this.settings);
    this.media = new MediaDetectionService(this.settings);
    this.winMgr = new CompanionWindowManager(this.settings, this.monitors);
    this.winMgrB = new SecondaryCompanionWindow(this.settings, this.monitors);
    this._registered = false;
  }

  start() {
    if (!this._registered) {
      this._registerIPC();
      this._wireEvents();
      this._registered = true;
    }
    this.monitors.start();
    this.awareness.start();
    this.media.start();
    if (this.settings.get('general', 'enabled')) {
      this.winMgr.create();
      this.winMgrB.sync();
    }
  }

  stop() {
    this.awareness.stop();
    this.media.stop();
    this.monitors.stop();
    this.winMgr.destroy();
    this.winMgrB.destroy();
  }

  broadcastToMain(channel, payload) {
    const mw = this.getMainWindow();
    if (mw && !mw.isDestroyed()) {
      mw.webContents.send(channel, payload);
    }
  }

  _wireEvents() {
    this.monitors.on('display-changed', (displays) => {
      this.winMgr.applyScale(true);
      this.winMgr.send('companion:display-changed', displays);
      this.broadcastToMain('companion:state-sync', this.getSnapshot());
    });

    this.awareness.on('update', (info) => {
      this.winMgr.send('companion:awareness', info);
      this.broadcastToMain('companion:awareness', info);
    });

    this.awareness.on('fullscreen-changed', (isFull) => {
      this.winMgr.send('companion:fullscreen', isFull);
    });

    this.awareness.on('lock-changed', (locked) => {
      this.winMgr.send('companion:lock', locked);
    });

    this.awareness.on('idle-changed', (info) => {
      this.winMgr.send('companion:idle', info);
    });

    for (const evt of [
      'companion:media-started',
      'companion:media-paused',
      'companion:media-resumed',
      'companion:media-stopped',
      'companion:media-changed'
    ]) {
      this.media.on(evt, (payload) => {
        this.winMgr.send('companion:media', { event: evt, ...payload });
        this.broadcastToMain('companion:media', { event: evt, ...payload });
      });
    }

    this._applyingSettings = false;
    this.settings.on('changed', (all) => {
      if (this._applyingSettings) return;
      this._applyingSettings = true;
      try {
        this.winMgr.setAlwaysOnTop(all.general.alwaysOnTop);
        this.winMgr.applyStartupSetting(all.general.startWithWindows);
        this.winMgr.applyScale(false);
        // Pass persist=false so show()/hide() NEVER re-enter settings.update()!
        if (!all.general.enabled) this.winMgr.hide(false);
        else if (!all.state.hidden) this.winMgr.show(false);
        this.winMgrB.sync();
        this.winMgr.send('companion:settings-changed', all);
        this.broadcastToMain('companion:settings-changed', all);
      } catch (e) {
        console.warn('[CompanionIPC] settings apply warning:', e.message);
      } finally {
        this._applyingSettings = false;
      }
    });

    this.winMgr.on('position-changed', (pos) => {
      this.broadcastToMain('companion:position-changed', pos);
    });
  }

  _handleMenuAction(action) {
    const mw = this.getMainWindow();
    if (action === 'talk') {
      if (mw) { mw.show(); mw.focus(); mw.webContents.send('shortcut-trigger', 'focus_input'); }
      return;
    }
    if (action === 'open_settings') {
      if (mw) { mw.show(); mw.focus(); mw.webContents.send('shortcut-trigger', 'open_companion_settings'); }
      return;
    }
    if (action === 'hide') {
      this.winMgr.hide();
      return;
    }
    if (action.startsWith('model:')) {
      const model = action.slice('model:'.length);
      this.settings.update({ animation: { model } });
      return;
    }
    if (action.startsWith('outfit:')) {
      const outfit = action.split(':')[1];
      this.settings.update({ animation: { outfit } });
      return;
    }
    if (action.startsWith('pos:')) {
      const posName = action.split(':')[1];
      const { width, height } = this.winMgr.getSize();
      const target = this.monitors.getNamedPosition(posName, width, height);
      this.winMgr.send('companion:command', { action: 'move_to', x: target.x, y: target.y, animate: true });
      return;
    }
    this.winMgr.send('companion:command', { action });
  }

  _registerIPC() {
    ipcMain.handle('companion:get-settings', () => this.settings.getAll());
    ipcMain.handle('companion:update-settings', (_e, patch) => this.settings.update(patch));
    ipcMain.handle('companion:get-geometry', () => this.winMgr.getGeometryInfo());
    ipcMain.handle('companion:get-snapshot', () => this.getSnapshot());

    ipcMain.on('companion:set-ignore-mouse', (_e, ignore) => this.winMgr.setIgnoreMouse(ignore));
    ipcMain.on('companion:move', (_e, { x, y, persist }) => this.winMgr.setBounds(x, y, persist));
    ipcMain.on('companion:context-menu', () => this.winMgr.openContextMenu((a) => this._handleMenuAction(a)));
    ipcMain.on('companion:show', () => this.winMgr.show());
    ipcMain.on('companion:hide', () => this.winMgr.hide());
    ipcMain.on('companion:command', (_e, cmd) => this.winMgr.send('companion:command', cmd));
    ipcMain.on('companion:media-bridge', (_e, payload) => this.media.ingestExternalEvent(payload));
    ipcMain.on('companion:open-main', (_e, tab) => {
      const mw = this.getMainWindow();
      if (mw) {
        mw.show();
        mw.focus();
        if (tab) mw.webContents.send('shortcut-trigger', `tab:${tab}`);
      }
    });
    ipcMain.on('companion:speech-sync', (_e, payload) => {
      this.winMgr.send('companion:speech-sync', payload);
    });
  }

  getSnapshot() {
    return {
      settings: this.settings.getAll(),
      geometry: this.winMgr.getGeometryInfo(),
      awareness: this.awareness.getState(),
      media: this.media.getState()
    };
  }
}

module.exports = { CompanionSystem };
