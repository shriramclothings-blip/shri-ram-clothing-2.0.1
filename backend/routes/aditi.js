'use strict';

/**
 * ADITI 5.0 Express Router — Mounted at /aditi-api
 * ──────────────────────────────────────────────────────────────────────────
 * Implements all REST endpoints expected by ADITI's Obsidian Glass frontend,
 * running natively in Node.js (zero Python/FastAPI required on Render).
 * Desktop Pet / Companion window routes are intentionally disabled.
 */

const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const axios = require('axios');
const router = require('express').Router();
const aditi = require('../services/aditiService');

const ADITI_ROOT = path.join(__dirname, '..', 'ADITI AI2.0');
const ADITI_INDEX = path.join(ADITI_ROOT, 'static', 'index.html');

// ── Serve ADITI HTML transformed for embedded web mode (NO PET SECTION) ───────
function serveAditiHtml(_req, res) {
  if (!fs.existsSync(ADITI_INDEX)) {
    return res.status(404).send('ADITI AI static UI not found.');
  }
  let html = fs.readFileSync(ADITI_INDEX, 'utf8');

  // 1. Rewrite static & character asset paths so they never collide with backend
  html = html
    .replace(/\/static\//g, '/aditi-static/')
    .replace(/\/companion\/assets\//g, '/aditi-assets/');

  // 2. Remove the entire PET / Desktop Companion navigation tab button
  html = html.replace(
    /<button[^>]*id="btn-view-companion"[\s\S]*?<\/button>/i,
    ''
  );

  // 3. Remove the entire PET / Desktop Companion dashboard stage
  html = html.replace(
    /<!-- 4\. Living Desktop Companion[\s\S]*?<!-- 5\. Inbuilt Browser/i,
    '<!-- 5. Inbuilt Browser'
  );

  // 4. Remove ONLY the "Dual Desktop Pets" <label> in Family mode
  html = html.replace(
    /<label[^>]*>(?:(?!<\/label>)[\s\S])*?toggleDualDesktopCompanion(?:(?!<\/label>)[\s\S])*?<\/label>/i,
    ''
  );

  // 5. Remove Electron-only window chrome buttons & compact mini companion button
  html = html.replace(
    /<button[^>]*id="btn-compact"[\s\S]*?<\/button>/i,
    ''
  );
  html = html.replace(/<div class="win-divider"><\/div>[\s\S]*?<\/div>\s*<\/header>/i, '</div>\n    </header>');

  // 6. Replace Electron-only <webview> with a web-safe iframe (no third-party CSP noise on initial load)
  html = html.replace(
    /<webview[\s\S]*?<\/webview>/i,
    `<iframe id="inbuilt-browser" class="browser-webview" src="about:blank" style="border:0;width:100%;height:100%;background:#0a1220;" referrerpolicy="no-referrer" sandbox="allow-scripts allow-same-origin allow-forms allow-popups"></iframe>`
  );

  // 7. Update Browser bookmarks & labels slightly for web-safe browsing
  html = html.replace(
    /title="Open in External Browser"/i,
    'title="Open in New Tab"'
  );

  // 7b. Keep only VRM models actually deployed on disk in #opt-vrm-model dropdown
  const deployedModels = aditi.getLibrary();
  if (deployedModels.length > 0) {
    const optsHtml = deployedModels
      .map((m) => `<option value="${m.id}">${m.name}</option>`)
      .join('\n          ');
    html = html.replace(
      /(<select[^>]*id="opt-vrm-model"[^>]*>)[\s\S]*?(<\/select>)/i,
      `$1\n          ${optsHtml}\n        $2`
    );
  }

  // 8. Inject lightweight compatibility shim BEFORE ADITI's scripts:
  //    • Rewrites /api/* -> /aditi-api/* and /companion/assets/* -> /aditi-assets/*
  //    • Bridges WebSocket('/ws/assistant') onto Socket.IO '/aditi' namespace
  //    • Provides harmless no-op stubs for Electron IPC & pet APIs
  const shim = `
<script src="https://cdn.socket.io/4.7.5/socket.io.min.js"></script>
<style>
  /* Embedded web mode polish — keep full-body 3D avatar unclipped at all widths */
  html, body { background: #04070d !important; }
  .app-shell { border-radius: 0 !important; }
  #btn-view-companion, #companion-stage { display: none !important; }
  .stage-panel .v5-topbar { flex-wrap: wrap; gap: 8px; }
  .aditi-avatar-stage {
    min-height: 380px !important;
    overflow: hidden !important;
    position: relative !important;
  }
  .aditi-avatar-stage canvas {
    display: block !important;
    max-width: 100% !important;
    max-height: 100% !important;
  }
  @media (max-width: 1050px) {
    .workspace {
      overflow-y: auto !important;
    }
    .stage-panel {
      justify-content: flex-start !important;
      overflow-y: visible !important;
      padding-top: 8px !important;
    }
    .aditi-avatar-stage {
      height: 440px !important;
      flex: 0 0 440px !important;
      width: 100% !important;
    }
  }
</style>
<script>
(function () {
  // Upgrade stale default avatar model & voice engine to website-native defaults
  try {
    const curModel = localStorage.getItem('aditi_vrm_model');
    if (!curModel || curModel === 'ADITI-avtar.vrm') {
      localStorage.setItem('aditi_vrm_model', 'ADITI-1.16.vrm');
    }
    const curTts = localStorage.getItem('aditi_tts_engine');
    if (!curTts || curTts === 'free_indian') {
      localStorage.setItem('aditi_tts_engine', 'local');
    }
  } catch (_) {}

  // Rewrite /api/* and /companion/assets/* transparently
  const origFetch = window.fetch.bind(window);
  window.fetch = function (input, init) {
    let url = typeof input === 'string' ? input : (input && input.url) || '';
    if (url.startsWith('/api/')) {
      url = '/aditi-api/' + url.slice(5);
    } else if (url.startsWith('/companion/assets/')) {
      url = '/aditi-assets/' + url.slice(18);
    }
    if (typeof input === 'string') return origFetch(url, init);
    return origFetch(new Request(url, input), init);
  };

  // Bridge WebSocket('/ws/assistant') cleanly onto Socket.IO /aditi namespace
  const NativeWS = window.WebSocket;
  window.WebSocket = function (url, protocols) {
    if (typeof url === 'string' && url.includes('/ws/assistant') && window.io) {
      const sock = window.io('/aditi', { transports: ['websocket', 'polling'] });
      const shimWs = {
        readyState: 0,
        OPEN: 1,
        CLOSED: 3,
        onopen: null,
        onmessage: null,
        onclose: null,
        onerror: null,
        send(raw) {
          try {
            const msg = typeof raw === 'string' ? JSON.parse(raw) : raw;
            sock.emit('aditi_msg', msg);
          } catch (_) {}
        },
        close() {
          shimWs.readyState = 3;
          sock.close();
        }
      };
      sock.on('connect', () => {
        shimWs.readyState = 1;
        if (typeof shimWs.onopen === 'function') shimWs.onopen({ type: 'open' });
      });
      sock.on('disconnect', () => {
        shimWs.readyState = 3;
        if (typeof shimWs.onclose === 'function') shimWs.onclose({ type: 'close' });
      });
      sock.on('aditi_event', (data) => {
        if (typeof shimWs.onmessage === 'function') {
          shimWs.onmessage({ data: JSON.stringify(data) });
        }
      });
      sock.on('connect_error', (err) => {
        if (typeof shimWs.onerror === 'function') shimWs.onerror(err);
      });
      return shimWs;
    }
    return protocols ? new NativeWS(url, protocols) : new NativeWS(url);
  };
  window.WebSocket.OPEN = 1;
  window.WebSocket.CONNECTING = 0;
  window.WebSocket.CLOSING = 2;
  window.WebSocket.CLOSED = 3;

  // Web-safe replacements for Electron-only helpers (zero pet functionality)
  window.addEventListener('DOMContentLoaded', () => {
    window.openInBrowser = function (targetUrl, switchTab) {
      if (switchTab && typeof window.switchViewMode === 'function') window.switchViewMode('browser');
      const bar = document.getElementById('browser-url-input');
      const frame = document.getElementById('inbuilt-browser');
      if (bar) bar.value = targetUrl;
      if (frame && (targetUrl.startsWith('http://') || targetUrl.startsWith('https://'))) {
        try { frame.src = targetUrl; } catch (_) {}
      }
    };
    window.browserGoFromBar = function () {
      const bar = document.getElementById('browser-url-input');
      let val = (bar?.value || '').trim();
      if (!val) return;
      if (!val.startsWith('http://') && !val.startsWith('https://')) {
        val = val.includes('.') && !val.includes(' ')
          ? 'https://' + val
          : 'https://www.google.com/search?igu=1&q=' + encodeURIComponent(val);
      }
      window.openInBrowser(val, false);
    };
    window.browserPopOut = function () {
      const val = document.getElementById('browser-url-input')?.value || document.getElementById('inbuilt-browser')?.src || 'https://shriramclothings.in';
      window.open(val, '_blank', 'noopener');
    };
    window.browserReload = function () {
      const f = document.getElementById('inbuilt-browser');
      if (f) f.src = f.src;
    };
  });
})();
</script>
`;

  html = html.replace('</head>', `${shim}\n</head>`);

  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache');
  res.send(html);
}

// ── Core ADITI REST API ────────────────────────────────────────────────────────
router.get('/system_info', async (_req, res) => {
  try {
    const ctx = await aditi.getLiveSystemContext();
    res.json({
      cpu: ctx.cpuPercent,
      ram: ctx.ramPercent,
      battery: 100,
      charging: true,
      uptime: ctx.uptimeSec,
      time: new Date().toLocaleTimeString('en-IN', { hour12: false, timeZone: 'Asia/Kolkata' }),
      hostname: os.hostname(),
      databases: ctx.databases,
      primaryDb: ctx.primaryDb,
      activeReadDb: ctx.activeReadDb,
      redisReady: ctx.redisReady,
      errorRate: ctx.errorRate,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/weather', (_req, res) => {
  res.json({ summary: 'Weather feed unavailable on backend server — live telemetry mode active.', tempC: null });
});

router.post('/chat', async (req, res) => {
  try {
    const text = req.body?.text || req.body?.message || '';
    const result = await aditi.chat(text);
    res.json(result);
  } catch (err) {
    res.status(500).json({ reply: `Error: ${err.message}`, emotion: 'sad', gesture: 'shrug' });
  }
});

const multer = require('multer');
const uploadAudio = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });

router.post('/transcribe', uploadAudio.single('file'), async (req, res) => {
  try {
    let audioBuf = req.file?.buffer || null;
    let format = 'wav';
    if (req.file?.originalname) {
      const m = /\.([a-z0-9]+)$/i.exec(req.file.originalname);
      if (m) format = m[1].toLowerCase();
    }
    if (!audioBuf && req.body?.audio) {
      audioBuf = Buffer.from(req.body.audio, 'base64');
      format = req.body.format || 'wav';
    }
    if (!audioBuf) return res.json({ text: '', error: 'No audio received' });
    const out = await aditi.transcribeAudio(audioBuf, format);
    res.json(out);
  } catch (err) {
    res.status(500).json({ text: '', error: err.message });
  }
});

router.post('/tts', async (req, res) => {
  const text = String(req.body?.text || '').trim();
  const engine = req.body?.engine || aditi.voiceSettings.engine || 'local';
  const gender = req.body?.gender || aditi.mind.companionGender || 'female';
  const elKey = aditi.getApiKey('elevenlabs');

  if (engine === 'elevenlabs' && elKey && text) {
    try {
      const voiceId = gender === 'male'
        ? (req.body?.voiceId || aditi.voiceSettings.elevenlabsVoiceIdMale || 'pNInz6obpgDQGcFmaJgB')
        : (req.body?.voiceId || aditi.voiceSettings.elevenlabsVoiceId || 'Ms9OTvWb99V6DwRHZn6q');
      const r = await axios.post(
        `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}`,
        {
          text: text.slice(0, 600),
          model_id: process.env.ELEVENLABS_MODEL_ID || 'eleven_multilingual_v2',
          voice_settings: { stability: 0.45, similarity_boost: 0.78 },
        },
        {
          headers: { 'xi-api-key': elKey, 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
          responseType: 'arraybuffer',
          timeout: 12000,
        }
      );
      res.setHeader('Content-Type', 'audio/mpeg');
      return res.send(Buffer.from(r.data));
    } catch (err) {
      // Fall through cleanly to browser TTS fallback
    }
  }
  // Return 204/JSON fallback signal so ADITI's voiceEngine instantly speaks via browser Web Speech
  return res.status(200).json({ fallback: true, engine: 'local' });
});

router.post('/stop', async (_req, res) => {
  await aditi.stopConversation();
  res.json({ success: true });
});

router.post('/reset', (_req, res) => {
  aditi.chatHistory = [];
  res.json({ success: true });
});

router.post('/action', (req, res) => res.json({ success: true, notice: 'Host OS automation is disabled in web Control Center mode.', action: req.body?.action }));
router.get('/windows', (_req, res) => res.json({ windows: [{ id: 'control-center', title: 'Shri Ram Clothings — Control Center (Live)' }] }));
router.get('/screen/frame', (_req, res) => res.status(200).json({ available: false, message: 'Live desktop capture runs only in desktop app mode. Use System/Database tabs for live server monitoring.' }));
router.post('/screen/ocr', (_req, res) => res.json({ text: '', message: 'OCR desktop scan is unavailable in web server mode.' }));
router.post('/cursor', (_req, res) => res.json({ success: true, virtualOnly: true }));
router.post('/overlay/command', (_req, res) => res.json({ success: true }));
router.post('/companion/command', (_req, res) => res.json({ success: false, disabled: true, message: 'Desktop Pet / Companion module is disabled.' }));

// ── ADITI v5 REST API ──────────────────────────────────────────────────────────
router.get('/v5/state', (_req, res) => res.json(aditi.snapshot()));
router.get('/v5/library', (_req, res) => res.json({ models: aditi.getLibrary() }));
router.get('/v5/models', (_req, res) => res.json({ models: aditi.getLibrary() }));
router.get('/v5/providers', (_req, res) => res.json({ profiles: aditi.getProviderProfiles(), usage: aditi.usage }));
router.post('/v5/mode', (req, res) => {
  const mode = String(req.body?.mode || 'avatar');
  aditi.mode = mode === 'companion' ? 'avatar' : mode;
  res.json({ success: true, mode: aditi.mode });
});

router.get('/v5/companions', (_req, res) => res.json({ companions: aditi.listCompanions() }));
router.patch('/v5/companions/:id', (req, res) => {
  const updated = aditi.updateCompanion(req.params.id, req.body || {});
  if (!updated) return res.status(404).json({ error: 'Profile not found' });
  res.json({ success: true, companion: updated });
});

router.post('/v5/touch', (req, res) => {
  if (!aditi.safety.interactionsEnabled || aditi.safety.pausedAll) {
    return res.json({ blocked: true, reason: 'Interactions disabled by Safety Controls.' });
  }
  const result = aditi.evaluateTouch(req.body?.companionId || 'companion_b', req.body?.region || 'head');
  if (!result) return res.status(404).json({ error: 'Profile not found' });
  res.json({ success: true, result });
});

router.post('/v5/conversation/start', async (req, res) => res.json(await aditi.startConversation(req.body || {})));
router.post('/v5/conversation/pause', (_req, res) => { aditi.pauseConversation(); res.json({ success: true }); });
router.post('/v5/conversation/resume', (_req, res) => { aditi.resumeConversation(); res.json({ success: true }); });
router.post('/v5/conversation/stop', async (_req, res) => { await aditi.stopConversation(); res.json({ success: true }); });
router.post('/v5/conversation/join', async (req, res) => res.json(await aditi.userJoinConversation(req.body?.text)));

router.post('/v5/family/config', (req, res) => res.json({ success: true, ...aditi.setFamilyConfig(req.body || {}) }));
router.post('/v5/family/decide', (_req, res) => res.json(aditi.decideFamilyMoment()));
router.post('/v5/family/reset', (_req, res) => res.json({ success: true, relationship: aditi.resetFamily() }));

router.get('/v5/memory', (req, res) => {
  const layer = req.query.layer || 'shared';
  const items = aditi.listMemory(layer, req.query.companionId);
  res.json({ layer, items, stats: aditi.snapshot().memoryStats });
});
router.post('/v5/memory', (req, res) => {
  const item = aditi.addMemory(req.body?.layer || 'shared', req.body?.text, req.body?.category, req.body?.companionId);
  res.json({ success: !!item, item });
});
router.delete('/v5/memory/:layer/:id', (req, res) => {
  aditi.deleteMemory(req.params.layer, req.params.id, req.query.companionId);
  res.json({ success: true });
});
router.delete('/v5/memory/:layer', (req, res) => {
  aditi.clearMemoryLayer(req.params.layer, req.query.companionId);
  res.json({ success: true });
});

router.post('/v5/safety', (req, res) => {
  aditi.safety = { ...aditi.safety, ...(req.body || {}) };
  res.json({ success: true, safety: aditi.safety });
});
router.post('/v5/safety/emergency_stop', async (_req, res) => {
  aditi.safety.pausedAll = true;
  await aditi.stopConversation();
  res.json({ success: true, safety: aditi.safety });
});

// ── Human Mind, Personality, Identity, Proactive ──────────────────────────────
router.get('/v5/mind', (_req, res) => res.json({ mind: aditi.mind, ...aditi.mind }));
router.get('/v5/mind/memories', (_req, res) => res.json({ memories: aditi.mind.memories }));
router.post('/v5/mind/memories', (req, res) => {
  const text = String(req.body?.text || '').trim();
  if (text) {
    aditi.mind.memories.unshift({ id: crypto.randomUUID().slice(0, 8), text, ts: Date.now() });
    aditi.mind.memories = aditi.mind.memories.slice(0, 100);
  }
  res.json({ success: true, memories: aditi.mind.memories });
});
router.delete('/v5/mind/memories/:id', (req, res) => {
  aditi.mind.memories = aditi.mind.memories.filter((m) => m.id !== req.params.id);
  res.json({ success: true, memories: aditi.mind.memories });
});
router.delete('/v5/mind/memories', (_req, res) => {
  aditi.mind.memories = [];
  res.json({ success: true, memories: [] });
});
router.post('/v5/mind/reset_mood', (_req, res) => {
  aditi.mind.emotion = { ...aditi.mind.emotion, label: 'Calm (Reset)', vrmExpression: 'relaxed', valence: 0.72, energy: 0.8, stress: 0.12 };
  aditi.mind.innerThought = 'Mood gently reset. Standing by for Boss.';
  res.json({ success: true, mind: aditi.mind });
});
router.get('/v5/mind/personality', (_req, res) => res.json({ personality: aditi.mind.personality }));
router.post('/v5/mind/personality', (req, res) => {
  aditi.mind.personality = { ...aditi.mind.personality, ...(req.body || {}) };
  res.json({ success: true, personality: aditi.mind.personality });
});
router.get('/v5/mind/history', (_req, res) => res.json({ history: aditi.mind.history }));
router.get('/v5/mind/emotions', (_req, res) => res.json({ emotion: aditi.mind.emotion }));
router.get('/v5/mind/proactive', (_req, res) => res.json({ proactive: aditi.mind.proactive }));
router.post('/v5/mind/proactive', (req, res) => {
  aditi.mind.proactive = { ...aditi.mind.proactive, ...(req.body || {}) };
  res.json({ success: true, proactive: aditi.mind.proactive });
});
router.post('/v5/mind/proactive/check', (_req, res) => res.json({ shouldCheckIn: false }));

router.post('/v5/interact', (req, res) => {
  const zone = req.body?.zone || req.body?.region || 'head';
  const result = aditi.evaluateTouch('companion_b', zone);
  res.json({ success: true, ...result, mind: aditi.mind });
});

router.get('/v5/performance', async (_req, res) => {
  const ctx = await aditi.getLiveSystemContext();
  res.json({
    uptimeSec: ctx.uptimeSec,
    cpuPercent: ctx.cpuPercent,
    ramPercent: ctx.ramPercent,
    heapUsedMB: ctx.heapUsedMB,
    rssMB: ctx.rssMB,
    llmCalls: aditi.usage.calls,
    llmTokens: aditi.usage.tokens,
    lastLatencyMs: aditi.usage.lastLatencyMs,
    llmErrors: aditi.usage.errors,
    primaryDb: ctx.primaryDb,
    healthyDbs: ctx.databases.filter((d) => d.healthy).length,
    totalDbs: ctx.databases.length,
  });
});

router.get('/v5/identity', (_req, res) => res.json({ userName: aditi.mind.userName, companionGender: aditi.mind.companionGender }));
router.post('/v5/identity', (req, res) => {
  if (req.body?.userName) aditi.mind.userName = String(req.body.userName).slice(0, 40);
  if (req.body?.companionGender) aditi.mind.companionGender = req.body.companionGender === 'male' ? 'male' : 'female';
  aditi.emit({ type: 'identity_updated', userName: aditi.mind.userName, companionGender: aditi.mind.companionGender });
  res.json({ success: true, userName: aditi.mind.userName, companionGender: aditi.mind.companionGender });
});

router.get('/v5/models/discover', (_req, res) => {
  const models = [
    { id: 'llama-3.3-70b-versatile', label: 'llama-3.3-70b-versatile [reasoning]' },
    { id: 'llama-3.1-8b-instant', label: 'llama-3.1-8b-instant [fast]' },
    { id: 'openai/gpt-oss-20b', label: 'openai/gpt-oss-20b [chat]' },
    { id: 'openai/gpt-oss-120b', label: 'openai/gpt-oss-120b [reasoning]' },
  ];
  res.json({ success: true, models, active: aditi.routing.defaultModel, available: !!aditi.getApiKey('groq') });
});
router.post('/v5/models/routing', (req, res) => {
  aditi.routing = { ...aditi.routing, ...(req.body || {}) };
  res.json({ success: true, routing: aditi.routing });
});

// ── Key Vault (Masked Only — Never Exposes Secrets) ───────────────────────────
router.get('/v5/vault', (_req, res) => res.json(aditi.getVaultSnapshot()));
router.post('/v5/vault/keys', (req, res) => {
  const { provider, label, key } = req.body || {};
  if (!provider || !key) return res.status(400).json({ error: 'provider and key required' });
  const entry = { id: `rt_${crypto.randomUUID().slice(0, 8)}`, provider, label: label || `${provider} key`, key: String(key).trim(), enabled: true };
  aditi.runtimeVaultKeys.push(entry);
  res.json({ success: true, vault: aditi.getVaultSnapshot() });
});
router.put('/v5/vault/keys/:id', (req, res) => {
  const k = aditi.runtimeVaultKeys.find((x) => x.id === req.params.id);
  if (!k) return res.status(404).json({ error: 'Runtime key not found (env keys are managed in Render).' });
  if (typeof req.body?.enabled === 'boolean') k.enabled = req.body.enabled;
  if (req.body?.label) k.label = String(req.body.label);
  res.json({ success: true, vault: aditi.getVaultSnapshot() });
});
router.delete('/v5/vault/keys/:id', (req, res) => {
  aditi.runtimeVaultKeys = aditi.runtimeVaultKeys.filter((x) => x.id !== req.params.id);
  res.json({ success: true, vault: aditi.getVaultSnapshot() });
});
router.post('/v5/vault/active', (req, res) => {
  if (req.body?.activeProvider) aditi.routing.activeProvider = String(req.body.activeProvider);
  if (req.body?.googleModel) aditi.routing.googleModel = String(req.body.googleModel);
  if (req.body?.defaultModel) aditi.routing.defaultModel = String(req.body.defaultModel);
  res.json({ success: true, vault: aditi.getVaultSnapshot() });
});
router.post('/v5/vault/test/:provider', async (req, res) => {
  const p = req.params.provider;
  if (p === 'elevenlabs') {
    const key = aditi.getApiKey('elevenlabs');
    if (!key) return res.json({ ok: false, message: 'ELEVENLABS_API_KEY not configured (browser TTS fallback active).' });
    try {
      await axios.get('https://api.elevenlabs.io/v1/user', { headers: { 'xi-api-key': key }, timeout: 8000 });
      return res.json({ ok: true, message: 'ElevenLabs API key verified!' });
    } catch (e) {
      return res.json({ ok: false, message: `ElevenLabs check failed: ${e.response?.status || e.message}` });
    }
  }
  const hasKey = !!aditi.getApiKey(p);
  if (!hasKey) return res.json({ ok: false, message: `${p} API key not configured.` });
  const test = await aditi.callLLM([{ role: 'user', content: 'Say OK' }], { provider: p, maxTokens: 10 });
  return res.json({ ok: !!test, message: test ? `${p} responded via ${test.model} in ${test.latencyMs}ms!` : `${p} test failed.` });
});

router.get('/v5/voice/settings', (_req, res) => res.json({ success: true, settings: aditi.voiceSettings, ...aditi.voiceSettings }));
router.post('/v5/voice/settings', (req, res) => {
  aditi.voiceSettings = { ...aditi.voiceSettings, ...(req.body || {}) };
  res.json({ success: true, settings: aditi.voiceSettings, ...aditi.voiceSettings });
});

module.exports = { router, serveAditiHtml };
