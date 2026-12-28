const fs = require('fs');
const path = require('path');
const { EventEmitter } = require('events');

const DEFAULT_SETTINGS = {
  general: {
    enabled: true,
    startWithWindows: false,
    alwaysOnTop: true,
    taskbarMode: true,
    multiMonitor: true
  },
  behaviour: {
    independentMovement: true,
    randomActivities: true,
    followMouse: false,
    idleFrequency: 5,        // 1..10
    interactionSensitivity: 6,
    activityFrequency: 5     // 1..10
  },
  animation: {
    quality: 'high',         // 'low' | 'medium' | 'high'
    scale: 1.0,              // 0.65..1.45
    walkSpeed: 1.0,          // 0.5..1.8
    pack: 'default',
    model: 'ADITI-avtar.vrm',
    outfit: 'angelic_white',
    props: 'none',           // 'none' | 'coffee_mug' | 'chair' | 'table' | 'table_and_chair'
    coffeeMug: false
  },
  interaction: {
    mouseInteractions: true,
    hoverReactions: true,
    gestureRecognition: false,
    webcamPermission: false,
    mediaAwareness: true,
    aiReactions: true
  },
  performance: {
    lowPowerMode: false,
    targetFps: 30,           // 15 | 24 | 30 | 60
    hardwareAcceleration: true
  },
  privacy: {
    screenAwareness: false,  // OCR disabled by default!
    windowAwareness: true,   // Lightweight OS window title only (no screenshots)
    webcamPermission: false,
    microphonePermission: true,
    browserIntegration: true,
    localProcessingOnly: true
  },
  state: {
    lastX: null,
    lastY: null,
    lastDisplayId: null,
    restingX: null,
    restingY: null,
    hidden: false
  },
  multiCompanion: {
    enabled: false,
    mode: 'single',         // 'single' | 'conversation' | 'family'
    modelB: 'ADITI-1.2.vrm',
    nameB: 'Alex'
  }
};

function deepMerge(base, patch) {
  const out = { ...base };
  for (const [k, v] of Object.entries(patch || {})) {
    if (v && typeof v === 'object' && !Array.isArray(v) && base[k] && typeof base[k] === 'object') {
      out[k] = deepMerge(base[k], v);
    } else {
      out[k] = v;
    }
  }
  return out;
}

class CompanionSettingsManager extends EventEmitter {
  constructor(userDataPath) {
    super();
    this.filePath = path.join(userDataPath, 'aditi_companion_settings.json');
    this.settings = this._load();
  }

  _load() {
    try {
      if (fs.existsSync(this.filePath)) {
        const raw = JSON.parse(fs.readFileSync(this.filePath, 'utf-8'));
        return deepMerge(DEFAULT_SETTINGS, raw);
      }
    } catch (e) {
      console.warn('[CompanionSettings] Failed to read settings, using defaults:', e.message);
    }
    return deepMerge(DEFAULT_SETTINGS, {});
  }

  _save() {
    try {
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
      fs.writeFileSync(this.filePath, JSON.stringify(this.settings, null, 2), 'utf-8');
    } catch (e) {
      console.warn('[CompanionSettings] Failed to save settings:', e.message);
    }
  }

  getAll() {
    return JSON.parse(JSON.stringify(this.settings));
  }

  get(section, key) {
    if (!this.settings[section]) return undefined;
    return key ? this.settings[section][key] : this.settings[section];
  }

  update(patch) {
    this.settings = deepMerge(this.settings, patch || {});
    this._save();
    this.emit('changed', this.getAll());
    return this.getAll();
  }

  setPosition(x, y, displayId = null) {
    this.settings.state.lastX = Math.round(x);
    this.settings.state.lastY = Math.round(y);
    if (displayId !== null) this.settings.state.lastDisplayId = displayId;
    this._save();
  }

  setRestingPosition(x, y) {
    this.settings.state.restingX = Math.round(x);
    this.settings.state.restingY = Math.round(y);
    this._save();
  }
}

module.exports = { CompanionSettingsManager, DEFAULT_SETTINGS };
