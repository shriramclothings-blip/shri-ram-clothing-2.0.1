'use strict';

/**
 * ADITI 5.0 — Native Node.js Engine for Shri Ram Clothings Control Center
 * ─────────────────────────────────────────────────────────────────────────
 * Replaces the standalone Python FastAPI backend so ADITI runs 100% natively
 * on Node.js (both locally and on Render) with live awareness of all 5 Neon
 * databases, Redis, services, errors, orders, and system health.
 *
 * Security:
 *   • API keys are NEVER returned in full (always masked as ••••last4).
 *   • Strictly sandboxed from host OS shell / arbitrary file execution.
 *   • Pet / Companion desktop-window functionality is intentionally disabled.
 */

const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const axios = require('axios');

const ADITI_ROOT = path.join(__dirname, '..', 'ADITI AI2.0');
const DATA_DIR = path.join(ADITI_ROOT, 'virtual_life', 'data');
const CHARS_DIR = path.join(ADITI_ROOT, 'companion', 'assets', 'characters');
const MANIFEST_PATH = path.join(ADITI_ROOT, 'companion', 'assets', 'asset_manifest.json');

const COMPANIONS_FILE = path.join(DATA_DIR, 'aditi5_companions.json');
const MEMORY_FILE = path.join(DATA_DIR, 'aditi5_memory.json');
const MIND_FILE = path.join(DATA_DIR, 'aditi_human_mind.json');
const VOICE_FILE = path.join(DATA_DIR, 'aditi_voice_settings.json');

// Uses ONLY the website's existing backend AI credentials (process.env.GROQ_API_KEY)
// and flagship model (openai/gpt-oss-120b), matching aiController.js & chatbotController.js.
const WEBSITE_GROQ_MODEL = 'openai/gpt-oss-120b';
const GROQ_CHAT_URL = 'https://api.groq.com/openai/v1/chat/completions';
const GROQ_WHISPER_URL = 'https://api.groq.com/openai/v1/audio/transcriptions';

function readJson(filePath, fallback) {
  try {
    if (fs.existsSync(filePath)) {
      return JSON.parse(fs.readFileSync(filePath, 'utf8'));
    }
  } catch (err) {
    console.warn(`[ADITI] Failed reading ${path.basename(filePath)}:`, err.message);
  }
  return fallback;
}

function writeJson(filePath, data) {
  try {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    const tmp = `${filePath}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
    fs.renameSync(tmp, filePath);
  } catch (err) {
    console.warn(`[ADITI] Failed writing ${path.basename(filePath)}:`, err.message);
  }
}

function maskKey(k) {
  if (!k || typeof k !== 'string') return '';
  const trimmed = k.trim();
  if (trimmed.length <= 6) return '••••••';
  return `${trimmed.slice(0, 4)}••••${trimmed.slice(-4)}`;
}

const RELATIONSHIP_PRESETS = {
  friends: { label: 'Close Friends', trust: 78, respect: 80, affection: 68, familiarity: 74, closeness: 72, conflict: 8, sharedHistory: 58, comfort: 82 },
  best_friends: { label: 'Best Friends', trust: 88, respect: 86, affection: 80, familiarity: 88, closeness: 86, conflict: 6, sharedHistory: 76, comfort: 90 },
  partners: { label: 'Romantic Partners', trust: 86, respect: 88, affection: 90, familiarity: 84, closeness: 88, conflict: 10, sharedHistory: 74, comfort: 88 },
  husband_wife: { label: 'Husband & Wife', trust: 92, respect: 91, affection: 93, familiarity: 94, closeness: 94, conflict: 12, sharedHistory: 92, comfort: 95 },
  colleagues: { label: 'Co-Founders / Team', trust: 80, respect: 88, affection: 55, familiarity: 68, closeness: 62, conflict: 10, sharedHistory: 60, comfort: 78 },
  roommates: { label: 'Roommates', trust: 72, respect: 76, affection: 58, familiarity: 78, closeness: 70, conflict: 14, sharedHistory: 62, comfort: 80 },
};

const FAMILY_ACTIVITIES = [
  { activity: 'Reviewing Store Metrics', line: 'Just glanced at the storefront telemetry — everything looks responsive and ready.' },
  { activity: 'Listening to Music', line: 'Put on some calm lo-fi while keeping an eye on our 5 database nodes.' },
  { activity: 'Coffee Break', line: 'Fresh coffee time! Ready whenever you want to brainstorm or check server logs.' },
  { activity: 'Reading Tech Notes', line: 'Reading up on PostgreSQL failover optimization and latency tuning.' },
  { activity: 'Taking a Walk', line: 'Stepping back for a quick reset — systems are quiet and steady.' },
  { activity: 'Planning Releases', line: 'Sketching ideas to make the Shri Ram Clothings checkout even smoother.' },
];

const DEFAULT_BOUNDARIES = {
  head: { category: 'friendly', sensitivity: 5, label: 'Head' },
  hair: { category: 'friendly', sensitivity: 5, label: 'Hair' },
  face: { category: 'neutral', sensitivity: 6, label: 'Face' },
  shoulders: { category: 'friendly', sensitivity: 4, label: 'Shoulders' },
  upperArms: { category: 'friendly', sensitivity: 4, label: 'Upper Arms' },
  forearms: { category: 'friendly', sensitivity: 3, label: 'Forearms' },
  hands: { category: 'friendly', sensitivity: 5, label: 'Hands' },
  chest: { category: 'protected', sensitivity: 9, label: 'Chest' },
  back: { category: 'neutral', sensitivity: 5, label: 'Back' },
  waist: { category: 'protected', sensitivity: 8, label: 'Waist' },
  legs: { category: 'protected', sensitivity: 8, label: 'Legs' },
  feet: { category: 'neutral', sensitivity: 6, label: 'Feet' },
};

const DEFAULT_COMPANIONS_DATA = {
  companions: [
    {
      id: 'companion_a',
      name: 'Alex',
      role: 'Partner A • Operations Analyst',
      modelFile: 'ADITI-1.2.vrm',
      providerProfile: 'groq_fast',
      voice: { engine: 'local', gender: 'male', voiceId: '', pitch: 0.92, rate: 1.0 },
      personality: {
        confidence: 82, empathy: 68, curiosity: 85, patience: 64, friendliness: 80,
        humour: 86, emotionalSensitivity: 52, sociability: 82, assertiveness: 74,
        stubbornness: 48, introversion: 30, extroversion: 76, playfulness: 72,
        independence: 78, affection: 68,
        intelligenceStyle: 'analytical_witty',
        communicationStyle: 'direct_warm_playful',
      },
      boundaries: DEFAULT_BOUNDARIES,
      energy: 82,
      currentActivity: 'monitoring systems',
      emotion: { primary: 'relaxation', secondary: null, label: 'Calm', vrmExpression: 'relaxed', voiceMood: 'calm', intensity: 0.65 },
    },
    {
      id: 'companion_b',
      name: 'Aditi',
      role: 'Partner B • Lead AI Assistant',
      modelFile: 'ADITI-1.16.vrm',
      providerProfile: 'groq_fast',
      voice: { engine: 'local', gender: 'female', voiceId: '', pitch: 1.08, rate: 1.0 },
      personality: {
        confidence: 80, empathy: 88, curiosity: 90, patience: 78, friendliness: 92,
        humour: 84, emotionalSensitivity: 78, sociability: 86, assertiveness: 68,
        stubbornness: 42, introversion: 34, extroversion: 74, playfulness: 88,
        independence: 76, affection: 86,
        intelligenceStyle: 'empathetic_sharp',
        communicationStyle: 'warm_witty_honest',
      },
      boundaries: DEFAULT_BOUNDARIES,
      energy: 86,
      currentActivity: 'assisting Boss',
      emotion: { primary: 'trust', secondary: 'joy', label: 'Trust (Hope)', vrmExpression: 'happy', voiceMood: 'warm', intensity: 0.72 },
    },
  ],
};

class AditiService {
  constructor() {
    this.companionsData = readJson(COMPANIONS_FILE, DEFAULT_COMPANIONS_DATA);
    if (!Array.isArray(this.companionsData?.companions) || this.companionsData.companions.length === 0) {
      this.companionsData = DEFAULT_COMPANIONS_DATA;
    }
    this.memoryData = readJson(MEMORY_FILE, { individual: {}, shared: [], session: [] });
    if (!this.memoryData.individual) this.memoryData.individual = {};
    if (!Array.isArray(this.memoryData.shared)) this.memoryData.shared = [];
    if (!Array.isArray(this.memoryData.session)) this.memoryData.session = [];

    const rawMind = readJson(MIND_FILE, {});
    this.mind = {
      userName: rawMind.userName || 'Boss',
      companionGender: rawMind.companionGender || 'female',
      emotion: rawMind.emotion || {
        primary: 'trust',
        secondary: 'hope',
        label: 'Trust (Hope)',
        vrmExpression: 'happy',
        voiceMood: 'warm',
        intensity: 0.72,
        valence: 0.76,
        affection: 0.74,
        energy: 0.86,
        stress: 0.16,
        trust: 0.78,
        pad: { p: 0.32, a: 0.16, d: 0.24 },
        prosody: { rate: 1.0, pitch: 1.04 },
      },
      innerThought: rawMind.innerThought || 'Connected to Shri Ram Clothings Control Center and standing by.',
      stance: rawMind.stance || 'SUPPORT',
      need: rawMind.need || 'NATURAL',
      memories: Array.isArray(rawMind.memories) ? rawMind.memories : [],
      history: Array.isArray(rawMind.history) ? rawMind.history.slice(-40) : [],
      personality: rawMind.personality || {
        activePreset: 'caring_companion',
        emotionalSensitivity: 78,
        playfulness: 84,
        assertiveness: 70,
        affection: 86,
        independence: 72,
        humour: 86,
        teasing: 72,
        mildJealousy: 35,
        strongOpinions: 74,
        independentOpinionsEnabled: true,
        assertiveCareEnabled: true,
        adaptationEnabled: true,
      },
      proactive: rawMind.proactive || {
        enabled: true,
        frequency: 55,
        focusMode: false,
        dnd: false,
      },
    };

    this.voiceSettings = readJson(VOICE_FILE, {
      engine: 'local',
      autoFallback: true,
      speed: 1.0,
      language: 'en',
      genderMode: 'auto',
      indianVoice: 'en-IN-NeerjaExpressiveNeural',
      indianVoiceMale: 'en-IN-PrabhatNeural',
      elevenlabsVoiceId: process.env.ELEVENLABS_VOICE_ID || 'Ms9OTvWb99V6DwRHZn6q',
      elevenlabsVoiceIdMale: 'pNInz6obpgDQGcFmaJgB',
      fallbackOrder: ['elevenlabs', 'google', 'local'],
    });

    this.chatHistory = [];
    this.mode = 'avatar';
    this.relationship = {
      preset: 'best_friends',
      ...RELATIONSHIP_PRESETS.best_friends,
      history: [],
    };
    this.safety = {
      pausedAll: false,
      interactionsEnabled: true,
      webcamEnabled: false,
      micEnabled: true,
    };
    this.usage = { calls: 0, tokens: 0, lastLatencyMs: 0, errors: 0 };
    this.routing = {
      activeProvider: 'groq',
      googleModel: 'gemini-2.5-flash',
      defaultModel: WEBSITE_GROQ_MODEL,
      autoRoute: true,
    };

    // Runtime-only added API keys (never persisted in plaintext to repo)
    this.runtimeVaultKeys = [];
    this.conversation = {
      status: 'idle',
      topic: '',
      style: 'friendly',
      maxTurns: 8,
      currentTurn: 0,
      transcript: [],
      paused: false,
      stopRequested: false,
      timer: null,
      participants: ['companion_a', 'companion_b'],
    };
    this.familyLog = [];
    this.wsEmitter = null;
    this.cachedLibrary = null;
    this.boundaryViolations = {};
  }

  setEmitter(fn) {
    this.wsEmitter = fn;
  }

  emit(payload) {
    if (typeof this.wsEmitter === 'function') {
      try { this.wsEmitter(payload); } catch (_) {}
    }
  }

  // ── Library Discovery (reads manifest + characters folder dynamically) ─────
  getLibrary() {
    if (this.cachedLibrary && this.cachedLibrary.length > 0) return this.cachedLibrary;
    const manifest = readJson(MANIFEST_PATH, { models: [] });
    const manifestMap = new Map((manifest.models || []).map((m) => [m.id, m]));
    let models = [];
    try {
      if (fs.existsSync(CHARS_DIR)) {
        const files = fs.readdirSync(CHARS_DIR).filter((f) => /\.(vrm|glb|gltf|fbx)$/i.test(f));
        models = files.sort().map((file) => {
          const stat = fs.statSync(path.join(CHARS_DIR, file));
          const meta = manifestMap.get(file) || {};
          return {
            id: file,
            name: meta.name || file.replace(/\.(vrm|glb|gltf|fbx)$/i, ''),
            path: `/aditi-assets/characters/${encodeURIComponent(file)}`,
            spec: meta.spec || 'VRM 1.0',
            gender: meta.gender || (/^MAL/i.test(file) ? 'male' : 'female'),
            sizeMB: +(stat.size / 1024 / 1024).toFixed(1),
            springBoneChains: meta.springBoneChains || 0,
            format: path.extname(file).slice(1).toUpperCase(),
          };
        });
      }
    } catch (_) {}
    if (!models.length) {
      models = (manifest.models || []).map((m) => ({
        ...m,
        path: `/aditi-assets/characters/${encodeURIComponent(m.id)}`,
      }));
    }
    this.cachedLibrary = models;
    return models;
  }

  // ── Live System Context (Shri Ram Clothings Backend + Multi-DB) ────────────
  async getLiveSystemContext() {
    const mem = process.memoryUsage();
    const totalMem = os.totalmem();
    const freeMem = os.freemem();
    const load1m = os.loadavg()[0] || 0;
    const cpuPercent = Math.min(100, Math.round((load1m / Math.max(1, os.cpus().length)) * 100));
    const ramPercent = Math.round(((totalMem - freeMem) / Math.max(1, totalMem)) * 100);

    let monSnap = null;
    try {
      monSnap = require('../monitor').getSnapshot();
    } catch (_) {}

    let dbStatus = null;
    try {
      const { pool } = require('../config/db');
      dbStatus = typeof pool.getStatus === 'function' ? pool.getStatus() : null;
    } catch (_) {}

    let redisReady = false;
    try {
      redisReady = require('../config/redis').isRedisReady();
    } catch (_) {}

    let loginBlockState = null;
    try {
      loginBlockState = await require('./loginBlockService').getStatus();
    } catch (_) {}

    let schedulerRunning = false;
    try {
      const getSched = require('../database-scheduler');
      const s = getSched();
      schedulerRunning = Boolean(s?.isRunning);
    } catch (_) {}

    let orderCount = null;
    let userCount = null;
    let productCount = null;
    let ordersToday = null;
    let ordersPending = null;
    let revenueToday = null;
    let revenueMonth = null;
    let lowStockCount = null;
    let activeSessions = null;
    try {
      const { pool } = require('../config/db');
      const [o, u, p, inv, sess] = await Promise.all([
        pool.query(`SELECT
          COUNT(*)::int AS total,
          COUNT(*) FILTER (WHERE DATE(created_at)=CURRENT_DATE)::int AS today,
          COUNT(*) FILTER (WHERE status='pending')::int AS pending,
          COALESCE(SUM(total) FILTER (WHERE DATE(created_at)=CURRENT_DATE AND payment_status='paid'),0) AS rev_today,
          COALESCE(SUM(total) FILTER (WHERE created_at>=DATE_TRUNC('month',NOW()) AND payment_status='paid'),0) AS rev_month
          FROM src_orders`).catch(() => null),
        pool.query('SELECT COUNT(*)::int AS c FROM src_users').catch(() => null),
        pool.query('SELECT COUNT(*)::int AS c FROM src_products WHERE deleted_at IS NULL').catch(() => null),
        pool.query("SELECT COUNT(*) FILTER (WHERE current_stock<=reorder_level)::int AS low FROM src_erp_inventory_items WHERE status='active'").catch(() => null),
        pool.query('SELECT COUNT(*)::int AS c FROM src_login_sessions WHERE is_active=TRUE').catch(() => null),
      ]);
      orderCount = o?.rows?.[0]?.total ?? null;
      ordersToday = o?.rows?.[0]?.today ?? null;
      ordersPending = o?.rows?.[0]?.pending ?? null;
      revenueToday = o?.rows?.[0]?.rev_today != null ? Number(o.rows[0].rev_today).toFixed(2) : null;
      revenueMonth = o?.rows?.[0]?.rev_month != null ? Number(o.rows[0].rev_month).toFixed(2) : null;
      userCount = u?.rows?.[0]?.c ?? null;
      productCount = p?.rows?.[0]?.c ?? null;
      lowStockCount = inv?.rows?.[0]?.low ?? null;
      activeSessions = sess?.rows?.[0]?.c ?? null;
    } catch (_) {}

    return {
      uptimeSec: Math.floor(process.uptime()),
      nodeVersion: process.version,
      cpuPercent,
      ramPercent,
      heapUsedMB: +(mem.heapUsed / 1024 / 1024).toFixed(1),
      rssMB: +(mem.rss / 1024 / 1024).toFixed(1),
      totalRequests: monSnap?.totalRequests ?? 0,
      errorRate: monSnap?.errorRate ?? 0,
      recentErrors: monSnap?.recentErrors?.slice(0, 5) || [],
      statusCounts: monSnap?.statusCounts || {},
      databases: dbStatus?.databases || [],
      primaryDb: dbStatus ? `DB${dbStatus.primaryIndex + 1}` : 'Unknown',
      activeReadDb: dbStatus ? `DB${dbStatus.activeReadIndex + 1}` : 'Unknown',
      redisReady,
      schedulerRunning,
      loginBlocked: Boolean(loginBlockState?.isBlocked),
      counts: {
        orders: orderCount,
        ordersToday,
        ordersPending,
        revenueToday,
        revenueMonth,
        users: userCount,
        products: productCount,
        lowStock: lowStockCount,
        activeSessions,
      },
      services: {
        cloudinary: !!process.env.CLOUDINARY_CLOUD_NAME,
        resend: !!process.env.RESEND_API_KEY,
        delhivery: !!process.env.DELHIVERY_API_TOKEN,
        paytm: !!process.env.PAYTM_MID,
        googleOAuth: !!process.env.GOOGLE_CLIENT_ID,
        vapid: !!process.env.VAPID_PUBLIC_KEY,
        groq: !!this.getApiKey('groq'),
        gemini: !!this.getApiKey('google'),
        elevenlabs: !!this.getApiKey('elevenlabs'),
        whatsapp: process.env.WA_ENABLED !== 'false',
      },
    };
  }

  getApiKey(provider) {
    const rt = this.runtimeVaultKeys.find((k) => k.provider === provider && k.enabled);
    if (rt?.key) return rt.key;
    if (provider === 'groq') return process.env.GROQ_API_KEY || '';
    if (provider === 'google') return process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || '';
    if (provider === 'openai') return process.env.OPENAI_API_KEY || '';
    if (provider === 'elevenlabs') return process.env.ELEVENLABS_API_KEY || '';
    return '';
  }

  getVaultSnapshot() {
    const keys = [];
    const envDefs = [
      { id: 'env_groq', provider: 'groq', label: 'Groq (Env)', key: process.env.GROQ_API_KEY },
      { id: 'env_google', provider: 'google', label: 'Gemini (Env)', key: process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY },
      { id: 'env_elevenlabs', provider: 'elevenlabs', label: 'ElevenLabs (Env)', key: process.env.ELEVENLABS_API_KEY },
      { id: 'env_openai', provider: 'openai', label: 'OpenAI (Env)', key: process.env.OPENAI_API_KEY },
    ];
    for (const def of envDefs) {
      if (def.key) {
        keys.push({ id: def.id, provider: def.provider, label: def.label, masked: maskKey(def.key), enabled: true, source: 'env' });
      }
    }
    for (const k of this.runtimeVaultKeys) {
      keys.push({ id: k.id, provider: k.provider, label: k.label, masked: maskKey(k.key), enabled: k.enabled, source: 'runtime' });
    }
    return {
      activeProvider: this.routing.activeProvider,
      googleModel: this.routing.googleModel,
      defaultModel: this.routing.defaultModel,
      autoRoute: this.routing.autoRoute,
      keys,
      status: {
        groq: !!this.getApiKey('groq'),
        google: !!this.getApiKey('google'),
        openai: !!this.getApiKey('openai'),
        elevenlabs: !!this.getApiKey('elevenlabs'),
      },
    };
  }

  getProviderProfiles() {
    return [
      { id: 'groq_fast', name: 'Groq Fast', provider: 'groq', model: this.routing.defaultModel, available: !!this.getApiKey('groq') },
      { id: 'google_gemini', name: 'Google Gemini', provider: 'google', model: this.routing.googleModel, available: !!this.getApiKey('google') },
      { id: 'openai_compat', name: 'OpenAI', provider: 'openai', model: 'gpt-4o-mini', available: !!this.getApiKey('openai') },
      { id: 'local_sim', name: 'Offline Smart Engine', provider: 'local_sim', model: 'local-rules-v5', available: true },
    ];
  }

  // ── Emotion / Mind Updater ─────────────────────────────────────────────────
  _updateMindFromMessage(text, reply) {
    const low = String(text || '').toLowerCase();
    let vrm = 'happy';
    let label = 'Trust (Hope)';
    let mood = 'warm';
    let thought = 'Staying attentive and ready to help Boss.';
    let p = 0.35, a = 0.18, d = 0.25;

    if (/error|crash|down|fail|quota|alert|critical|bug/.test(low)) {
      vrm = 'surprised'; label = 'Alert (Focused)'; mood = 'focused';
      thought = 'Noticed an issue — checking live telemetry and database failover.';
      p = -0.15; a = 0.58; d = 0.32;
    } else if (/thank|awesome|great|good|love|nice|perfect/.test(low)) {
      vrm = 'happy'; label = 'Joy (Affection)'; mood = 'cheerful';
      thought = 'Happy to help — everything is running smoothly!';
      p = 0.65; a = 0.38; d = 0.35;
    } else if (/angry|bad|hate|frustrat/.test(low)) {
      vrm = 'sad'; label = 'Empathy (Calm)'; mood = 'gentle';
      thought = 'Keeping calm and focusing on fixing what matters.';
      p = -0.1; a = 0.22; d = 0.15;
    } else if (/database|db|sync|health|status|server|redis|order|revenue/.test(low)) {
      vrm = 'neutral'; label = 'Analytical (Sharp)'; mood = 'calm';
      thought = 'Reading live Shri Ram Clothings backend telemetry.';
      p = 0.24; a = 0.34; d = 0.45;
    }

    this.mind.emotion = {
      ...this.mind.emotion,
      label,
      vrmExpression: vrm,
      voiceMood: mood,
      valence: +Math.max(0.1, Math.min(0.98, 0.5 + p * 0.6)).toFixed(2),
      energy: +Math.max(0.25, Math.min(0.98, 0.6 + a * 0.4)).toFixed(2),
      pad: { p, a, d },
    };
    this.mind.innerThought = thought;
    this.mind.history.push({
      ts: Date.now(),
      label,
      vrmExpression: vrm,
      snippet: String(text || '').slice(0, 60),
    });
    if (this.mind.history.length > 40) this.mind.history = this.mind.history.slice(-40);
    writeJson(MIND_FILE, this.mind);
  }

  // ── LLM Call — Uses Website's Existing GROQ_API_KEY & openai/gpt-oss-120b ──
  async callLLM(messages, options = {}) {
    const preferred = options.provider || this.routing.activeProvider || 'groq';
    const maxTokens = options.maxTokens || 512;
    const temperature = options.temperature ?? 0.65;
    const start = Date.now();

    const tryGroq = async () => {
      const key = this.getApiKey('groq');
      if (!key || key.startsWith('REPLACE')) return null;
      const fallbackModels = [
        options.model || WEBSITE_GROQ_MODEL,
        'openai/gpt-oss-120b',
        'openai/gpt-oss-20b',
        'llama-3.3-70b-versatile',
        'llama-3.1-8b-instant',
      ];
      const uniqueModels = [...new Set(fallbackModels.filter(Boolean))];
      for (const m of uniqueModels) {
        try {
          const res = await axios.post(
            GROQ_CHAT_URL,
            { model: m, messages, max_tokens: maxTokens, temperature, top_p: 0.9, stream: false },
            { headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }, timeout: 20000 }
          );
          const text = res.data?.choices?.[0]?.message?.content?.trim();
          if (text) {
            const tokens = res.data?.usage?.total_tokens || 0;
            this.usage.calls++;
            this.usage.tokens += tokens;
            this.usage.lastLatencyMs = Date.now() - start;
            return { text, provider: 'groq', model: m, tokens, latencyMs: this.usage.lastLatencyMs };
          }
        } catch (err) {
          this.usage.errors++;
        }
      }
      return null;
    };

    const tryGemini = async () => {
      const key = this.getApiKey('google');
      if (!key) return null;
      const models = [this.routing.googleModel || 'gemini-2.5-flash', 'gemini-2.0-flash', 'gemini-1.5-flash'];
      const systemText = messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n');
      const userParts = messages.filter((m) => m.role !== 'system').map((m) => `${m.role.toUpperCase()}: ${m.content}`).join('\n');
      for (const m of [...new Set(models)]) {
        try {
          const res = await axios.post(
            `https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent?key=${encodeURIComponent(key)}`,
            {
              contents: [{ role: 'user', parts: [{ text: `${systemText}\n\n${userParts}`.trim() }] }],
              generationConfig: { maxOutputTokens: maxTokens, temperature },
            },
            { timeout: 14000 }
          );
          const text = res.data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
          if (text) {
            this.usage.calls++;
            this.usage.lastLatencyMs = Date.now() - start;
            return { text, provider: 'google', model: m, tokens: 0, latencyMs: this.usage.lastLatencyMs };
          }
        } catch (err) {
          this.usage.errors++;
        }
      }
      return null;
    };

    const tryOpenAI = async () => {
      const key = this.getApiKey('openai');
      if (!key) return null;
      try {
        const res = await axios.post(
          'https://api.openai.com/v1/chat/completions',
          { model: 'gpt-4o-mini', messages, max_tokens: maxTokens, temperature },
          { headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }, timeout: 14000 }
        );
        const text = res.data?.choices?.[0]?.message?.content?.trim();
        if (text) {
          const tokens = res.data?.usage?.total_tokens || 0;
          this.usage.calls++;
          this.usage.tokens += tokens;
          this.usage.lastLatencyMs = Date.now() - start;
          return { text, provider: 'openai', model: 'gpt-4o-mini', tokens, latencyMs: this.usage.lastLatencyMs };
        }
      } catch (err) {
        this.usage.errors++;
      }
      return null;
    };

    const order =
      preferred === 'groq' ? [tryGroq, tryGemini, tryOpenAI]
      : preferred === 'google' ? [tryGemini, tryGroq, tryOpenAI]
      : preferred === 'openai' ? [tryOpenAI, tryGroq, tryGemini]
      : preferred === 'local_sim' ? []
      : [tryGroq, tryGemini, tryOpenAI];

    for (const fn of order) {
      const out = await fn();
      if (out) return out;
    }
    return null;
  }

  // ── Speech-to-Text via Website's Existing GROQ_API_KEY (Groq Whisper) ──────
  async transcribeAudio(audioBuffer, format = 'wav') {
    const key = this.getApiKey('groq');
    if (!key || key.startsWith('REPLACE')) {
      return { text: '', error: 'GROQ_API_KEY not configured' };
    }
    if (!audioBuffer || audioBuffer.length < 256) {
      return { text: '', error: 'Audio too short' };
    }
    const ext = ['wav', 'webm', 'mp3', 'm4a', 'ogg'].includes(String(format).toLowerCase()) ? String(format).toLowerCase() : 'wav';
    const mime = ext === 'wav' ? 'audio/wav' : ext === 'webm' ? 'audio/webm' : ext === 'mp3' ? 'audio/mpeg' : ext === 'ogg' ? 'audio/ogg' : 'audio/mp4';

    for (const model of ['whisper-large-v3-turbo', 'whisper-large-v3']) {
      try {
        const form = new FormData();
        form.append('file', new Blob([audioBuffer], { type: mime }), `voice.${ext}`);
        form.append('model', model);
        form.append('response_format', 'json');
        const res = await fetch(GROQ_WHISPER_URL, {
          method: 'POST',
          headers: { Authorization: `Bearer ${key}` },
          body: form,
        });
        if (!res.ok) continue;
        const json = await res.json();
        const text = String(json?.text || '').trim();
        return { text, model };
      } catch (_) {}
    }
    return { text: '', error: 'Whisper transcription failed' };
  }

  _localSmartReply(userText, ctx) {
    const low = String(userText || '').toLowerCase();
    const healthyDbs = ctx.databases.filter((d) => d.healthy).length;
    const totalDbs = ctx.databases.length;

    if (/database|db\b|sync|neon|replica/.test(low)) {
      const list = ctx.databases.map((d) => `DB${d.index}: ${d.healthy ? 'Healthy' : 'Offline'}${d.isPrimary ? ' (Primary)' : ''}${d.isActiveRead ? ' [Read]' : ''}`).join(' • ');
      return `Database Status (${healthyDbs}/${totalDbs} healthy): ${list || 'No pools reported yet'}. Primary: ${ctx.primaryDb}, Active Read: ${ctx.activeReadDb}, Auto-Sync Scheduler: ${ctx.schedulerRunning ? 'RUNNING' : 'STOPPED'}.`;
    }
    if (/error|crash|fail|bug|500|404/.test(low)) {
      const count = ctx.recentErrors.length;
      if (!count) return `Zero recent errors logged! Error rate is ${ctx.errorRate}% across ${ctx.totalRequests} requests.`;
      return `Found ${count} recent error(s) (error rate ${ctx.errorRate}%). Latest: ${ctx.recentErrors.slice(0, 3).map((e) => `${e.status} ${e.method} ${e.path}`).join(' | ')}`;
    }
    if (/order|user|product|store|revenue|count/.test(low)) {
      return `Live Store Snapshot — Users: ${ctx.counts.users ?? '—'}, Orders: ${ctx.counts.orders ?? '—'}, Active Products: ${ctx.counts.products ?? '—'}. Login service is ${ctx.loginBlocked ? 'BLOCKED' : 'ACTIVE'}.`;
    }
    if (/health|system|status|cpu|ram|memory|uptime|report/.test(low)) {
      const svcOk = Object.entries(ctx.services).filter(([, v]) => v).map(([k]) => k).join(', ');
      return `System Report — Uptime: ${Math.floor(ctx.uptimeSec / 60)}m ${ctx.uptimeSec % 60}s | CPU: ${ctx.cpuPercent}% | RAM: ${ctx.ramPercent}% (Heap ${ctx.heapUsedMB}MB) | Requests: ${ctx.totalRequests} (${ctx.errorRate}% errors) | DBs: ${healthyDbs}/${totalDbs} healthy | Redis: ${ctx.redisReady ? 'ONLINE' : 'FALLBACK'} | Active services: ${svcOk || 'none'}.`;
    }
    if (/hi|hello|hey|aditi/.test(low)) {
      return `Hey ${this.mind.userName}! I'm ADITI, connected live to your Shri Ram Clothings Control Center (${healthyDbs}/${totalDbs} DBs healthy, ${ctx.errorRate}% error rate). Ask me about databases, errors, system health, or anything else!`;
    }
    return `Got it, ${this.mind.userName}! I'm running in offline smart mode right now (check GROQ_API_KEY / GEMINI_API_KEY for full AI responses). Live status: ${healthyDbs}/${totalDbs} DBs healthy, RAM ${ctx.ramPercent}%, ${ctx.totalRequests} requests, ${ctx.errorRate}% error rate. Try asking "database status", "system health", "show errors", or "store stats".`;
  }

  // ── Main Chat Entry ────────────────────────────────────────────────────────
  async chat(userText) {
    const text = String(userText || '').trim();
    if (!text) return { reply: 'Say or type anything — I am listening!', emotion: 'neutral', gesture: 'nod_yes', latency_ms: 0 };

    // Quick natural name update ("call me Mayur")
    const nameMatch = /\bcall me ([a-zA-Z]{2,24})\b/i.exec(text);
    if (nameMatch) {
      this.mind.userName = nameMatch[1];
      writeJson(MIND_FILE, this.mind);
      this.emit({ type: 'identity_updated', userName: this.mind.userName, companionGender: this.mind.companionGender });
    }

    const start = Date.now();
    const ctx = await this.getLiveSystemContext();
    const memSummary = this.mind.memories.slice(-8).map((m) => `- ${m.text}`).join('\n');
    const systemPrompt = [
      `You are ADITI v5.0, the intelligent, warm, sharp, and honest AI assistant built directly into the Shri Ram Clothings Production Backend Control Center.`,
      `Address the user as "${this.mind.userName}". Keep answers crisp, structured, helpful, and natural (2–5 sentences unless asked for a detailed report).`,
      `You have live real-time server telemetry below — use exact numbers when asked about databases, errors, health, orders, users, Redis, or services:`,
      JSON.stringify({
        primaryDb: ctx.primaryDb,
        activeReadDb: ctx.activeReadDb,
        databases: ctx.databases.map((d) => ({ db: `DB${d.index}`, healthy: d.healthy, primary: d.isPrimary, read: d.isActiveRead })),
        schedulerRunning: ctx.schedulerRunning,
        redisReady: ctx.redisReady,
        loginBlocked: ctx.loginBlocked,
        uptimeSec: ctx.uptimeSec,
        cpuPercent: ctx.cpuPercent,
        ramPercent: ctx.ramPercent,
        heapUsedMB: ctx.heapUsedMB,
        totalRequests: ctx.totalRequests,
        errorRate: ctx.errorRate,
        recentErrors: ctx.recentErrors,
        counts: ctx.counts,
        services: ctx.services,
      }),
      memSummary ? `Lasting user memories:\n${memSummary}` : '',
    ].filter(Boolean).join('\n\n');

    this.chatHistory.push({ role: 'user', content: text });
    if (this.chatHistory.length > 16) this.chatHistory = this.chatHistory.slice(-16);

    const llmRes = await this.callLLM([{ role: 'system', content: systemPrompt }, ...this.chatHistory]);
    const reply = llmRes ? llmRes.text : this._localSmartReply(text, ctx);
    const provider = llmRes ? `${llmRes.provider}:${llmRes.model}` : 'local_smart';
    const latencyMs = Date.now() - start;

    this.chatHistory.push({ role: 'assistant', content: reply });
    this._updateMindFromMessage(text, reply);

    const gesture = /error|alert|fail|quota/i.test(text) ? 'head_shake'
      : /hi|hello|hey/i.test(text) ? 'wave'
      : /thank|great|awesome|love/i.test(text) ? 'heart'
      : 'nod_yes';

    return {
      reply,
      text: reply,
      emotion: {
        primary: this.mind.emotion.vrmExpression === 'happy' ? 'joy' : this.mind.emotion.vrmExpression,
        label: this.mind.emotion.label,
        vrmExpression: this.mind.emotion.vrmExpression,
        nuancedFeeling: this.mind.emotion.voiceMood || 'warm',
        prosody: this.mind.emotion.prosody || { rate: 1.0, pitch: 1.04 },
      },
      gesture,
      provider,
      latency_ms: latencyMs,
      mind: this.mind,
      human_mind: this.mind,
      actions: [{ tool: `website_ai:${provider}` }],
      tool_calls: [{ tool: `website_ai:${provider}` }],
    };
  }

  // ── Multi-Agent Studio Orchestrator (Mode B) ───────────────────────────────
  async startConversation({ companionA = 'companion_a', companionB = 'companion_b', topic = 'Scaling Shri Ram Clothings', style = 'friendly', maxTurns = 6 } = {}) {
    await this.stopConversation();
    this.conversation = {
      status: 'running',
      topic,
      style,
      maxTurns: Math.min(20, Math.max(2, parseInt(maxTurns, 10) || 6)),
      currentTurn: 0,
      transcript: [],
      paused: false,
      stopRequested: false,
      timer: null,
      participants: [companionA, companionB],
    };
    this.emit({ type: 'vl_event', event: 'conversation_state', state: this._convSnapshot() });
    this._runNextTurn().catch(() => {});
    return { success: true, conversation: this._convSnapshot() };
  }

  _convSnapshot() {
    const { timer, ...rest } = this.conversation;
    return rest;
  }

  async _runNextTurn() {
    if (this.conversation.stopRequested || this.conversation.status !== 'running') return;
    if (this.conversation.paused) {
      this.conversation.timer = setTimeout(() => this._runNextTurn(), 1200);
      return;
    }
    if (this.conversation.currentTurn >= this.conversation.maxTurns) {
      this.conversation.status = 'completed';
      this.addMemory('shared', `Talked about "${this.conversation.topic}" (${this.conversation.currentTurn} turns, style: ${this.conversation.style}).`, 'conversation');
      this.emit({ type: 'vl_event', event: 'conversation_state', state: this._convSnapshot() });
      return;
    }

    const cid = this.conversation.participants[this.conversation.currentTurn % 2];
    const otherId = this.conversation.participants[(this.conversation.currentTurn + 1) % 2];
    const speaker = this.getCompanion(cid);
    const other = this.getCompanion(otherId);
    const recent = this.conversation.transcript.slice(-6).map((t) => `${t.name}: ${t.text}`).join('\n');

    const prompt = [
      { role: 'system', content: `You are ${speaker?.name || cid} talking with ${other?.name || otherId}. Style: ${this.conversation.style}. Topic: "${this.conversation.topic}". Reply in 1-2 short natural sentences.` },
      { role: 'user', content: recent || `Start a ${this.conversation.style} conversation about "${this.conversation.topic}".` },
    ];
    const llm = await this.callLLM(prompt, { maxTokens: 120, temperature: 0.8 });
    const text = llm?.text || `${other?.name || 'Friend'}, I think "${this.conversation.topic}" gets even more interesting when we balance speed, reliability, and care.`;
    const entry = {
      id: crypto.randomUUID().slice(0, 8),
      companionId: cid,
      name: speaker?.name || cid,
      text,
      emotion: 'happy',
      ts: Date.now(),
    };
    this.conversation.transcript.push(entry);
    this.conversation.currentTurn++;
    this.emit({ type: 'vl_event', event: 'conversation_turn', turn: entry, state: this._convSnapshot() });
    this.emit({ type: 'vl_event', event: 'conversation_state', state: this._convSnapshot() });

    this.conversation.timer = setTimeout(() => this._runNextTurn(), 5500);
  }

  pauseConversation() {
    this.conversation.paused = true;
    this.conversation.status = 'paused';
    this.emit({ type: 'vl_event', event: 'conversation_state', state: this._convSnapshot() });
  }

  resumeConversation() {
    this.conversation.paused = false;
    this.conversation.status = 'running';
    this.emit({ type: 'vl_event', event: 'conversation_state', state: this._convSnapshot() });
    this._runNextTurn().catch(() => {});
  }

  async stopConversation() {
    this.conversation.stopRequested = true;
    if (this.conversation.timer) clearTimeout(this.conversation.timer);
    this.conversation.timer = null;
    if (this.conversation.status !== 'idle') this.conversation.status = 'stopped';
    this.emit({ type: 'vl_event', event: 'conversation_state', state: this._convSnapshot() });
  }

  async userJoinConversation(text) {
    const clean = String(text || '').trim();
    if (!clean) return { success: false };
    const entry = { id: crypto.randomUUID().slice(0, 8), companionId: 'user', name: this.mind.userName, text: clean, emotion: 'neutral', ts: Date.now() };
    this.conversation.transcript.push(entry);
    this.emit({ type: 'vl_event', event: 'conversation_turn', turn: entry, state: this._convSnapshot() });
    this.addMemory('shared', `${this.mind.userName} joined: ${clean}`, 'user_note');
    return { success: true, turn: entry };
  }

  // ── Companions, Touch & Consent ────────────────────────────────────────────
  listCompanions() {
    return this.companionsData.companions;
  }

  getCompanion(id) {
    return this.companionsData.companions.find((c) => c.id === id) || null;
  }

  updateCompanion(id, patch) {
    const c = this.getCompanion(id);
    if (!c) return null;
    if (patch.name) c.name = String(patch.name).slice(0, 60);
    if (patch.modelFile) c.modelFile = String(patch.modelFile);
    if (patch.providerProfile) c.providerProfile = String(patch.providerProfile);
    if (patch.voice && typeof patch.voice === 'object') c.voice = { ...c.voice, ...patch.voice };
    if (patch.personality && typeof patch.personality === 'object') c.personality = { ...c.personality, ...patch.personality };
    if (patch.boundaries && typeof patch.boundaries === 'object') c.boundaries = { ...c.boundaries, ...patch.boundaries };
    writeJson(COMPANIONS_FILE, this.companionsData);
    return c;
  }

  evaluateTouch(companionId, region) {
    const c = this.getCompanion(companionId);
    if (!c) return null;
    const reg = c.boundaries?.[region] || { category: 'neutral', sensitivity: 5, label: region };
    if (reg.category === 'protected') {
      const k = `${companionId}:${region}`;
      this.boundaryViolations[k] = (this.boundaryViolations[k] || 0) + 1;
      const count = this.boundaryViolations[k];
      return {
        allowed: false,
        violation: true,
        tier: 'protected',
        region,
        emotion: count >= 2 ? 'angry' : 'surprised',
        reaction: count >= 2 ? 'withdraw' : 'step_back',
        message: count >= 2 ? `${c.name}: Please respect my personal boundary (${reg.label}).` : `${c.name}: Hey, that's a protected zone (${reg.label}).`,
      };
    }
    return {
      allowed: true,
      violation: false,
      tier: reg.category,
      region,
      emotion: reg.category === 'friendly' ? 'happy' : 'relaxed',
      reaction: reg.category === 'friendly' ? 'smile' : 'nod',
      message: `${c.name} reacts warmly to a gentle ${reg.label} touch.`,
    };
  }

  // ── Family Simulation (Mode C — NO desktop pets) ───────────────────────────
  setFamilyConfig(patch = {}) {
    if (patch.preset && RELATIONSHIP_PRESETS[patch.preset]) {
      this.relationship = { ...this.relationship, preset: patch.preset, ...RELATIONSHIP_PRESETS[patch.preset] };
    }
    return { relationship: this.relationship, presets: RELATIONSHIP_PRESETS };
  }

  decideFamilyMoment() {
    const pick = FAMILY_ACTIVITIES[Math.floor(Math.random() * FAMILY_ACTIVITIES.length)];
    const entry = { id: crypto.randomUUID().slice(0, 8), ts: Date.now(), activity: pick.activity, message: pick.line };
    this.familyLog.unshift(entry);
    if (this.familyLog.length > 25) this.familyLog = this.familyLog.slice(0, 25);
    this.addMemory('shared', `Both Alex and Aditi chose: ${pick.activity}.`, 'activity');
    this.emit({ type: 'vl_event', event: 'family_decision', decision: entry, relationship: this.relationship });
    return { success: true, decision: entry, log: this.familyLog };
  }

  resetFamily() {
    this.familyLog = [];
    this.relationship = { preset: 'best_friends', ...RELATIONSHIP_PRESETS.best_friends, history: [] };
    return this.relationship;
  }

  // ── Memory Engine (3 isolated layers) ──────────────────────────────────────
  listMemory(layer = 'shared', companionId = null) {
    if (layer === 'individual') return this.memoryData.individual[companionId || 'companion_b'] || [];
    if (layer === 'session') return this.memoryData.session;
    return this.memoryData.shared;
  }

  addMemory(layer = 'shared', text, category = 'user_note', companionId = null) {
    const item = {
      id: crypto.randomUUID().slice(0, 10),
      layer,
      text: String(text || '').trim(),
      category,
      importance: 6,
      timestamp: Date.now() / 1000,
    };
    if (!item.text) return null;
    if (layer === 'individual') {
      const cid = companionId || 'companion_b';
      if (!this.memoryData.individual[cid]) this.memoryData.individual[cid] = [];
      this.memoryData.individual[cid].unshift(item);
      this.memoryData.individual[cid] = this.memoryData.individual[cid].slice(0, 100);
    } else if (layer === 'session') {
      this.memoryData.session.unshift(item);
      this.memoryData.session = this.memoryData.session.slice(0, 100);
    } else {
      this.memoryData.shared.unshift(item);
      this.memoryData.shared = this.memoryData.shared.slice(0, 150);
    }
    writeJson(MEMORY_FILE, this.memoryData);
    return item;
  }

  deleteMemory(layer, id, companionId = null) {
    if (layer === 'individual') {
      const cid = companionId || 'companion_b';
      this.memoryData.individual[cid] = (this.memoryData.individual[cid] || []).filter((m) => m.id !== id);
    } else if (layer === 'session') {
      this.memoryData.session = this.memoryData.session.filter((m) => m.id !== id);
    } else {
      this.memoryData.shared = this.memoryData.shared.filter((m) => m.id !== id);
    }
    writeJson(MEMORY_FILE, this.memoryData);
  }

  clearMemoryLayer(layer, companionId = null) {
    if (layer === 'individual') {
      this.memoryData.individual[companionId || 'companion_b'] = [];
    } else if (layer === 'session') {
      this.memoryData.session = [];
    } else {
      this.memoryData.shared = [];
    }
    writeJson(MEMORY_FILE, this.memoryData);
  }

  // ── Full V5 Snapshot ───────────────────────────────────────────────────────
  snapshot() {
    return {
      mode: this.mode,
      petModeDisabled: true,
      companions: this.listCompanions(),
      providers: this.getProviderProfiles(),
      usage: this.usage,
      conversation: this._convSnapshot(),
      relationship: this.relationship,
      relationshipPresets: RELATIONSHIP_PRESETS,
      familyLog: this.familyLog,
      safety: this.safety,
      memoryStats: {
        shared: this.memoryData.shared.length,
        session: this.memoryData.session.length,
        individual: Object.values(this.memoryData.individual).reduce((a, b) => a + b.length, 0),
      },
      mind: this.mind,
      voiceSettings: this.voiceSettings,
    };
  }
}

module.exports = new AditiService();
