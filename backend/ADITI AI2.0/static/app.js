/**
 * ADITI AI 3.0 — Real-Time Voice Engine, Adaptive VAD, Skydive Control & Romeo Overlay Bridge
 *
 * Key Continuous Listening Fixes:
 * - Adaptive noise-floor calibration (ignores fans, hums & steady background noise)
 * - Voice-band energy detection (250Hz - 3500Hz bins only)
 * - Minimum speech gate (280ms) + crisp silence endpointing (780ms)
 * - Hard maximum utterance cap (8.5s) so it NEVER records endlessly
 * - Watchdog recovery timers on PROCESSING & SPEAKING so UI never gets stuck
 * - Instant barge-in interrupt & emergency stop
 */

(function () {
  let ws = null;
  let reconnectTimer = null;
  let pingTimer = null;
  let currentView = 'avatar';
  let currentState = 'INIT';
  let liveMicLevel = 0;

  // Settings (persisted in localStorage)
  const rawSavedTts = localStorage.getItem('aditi_tts_engine');
  const validTtsEngines = new Set(['free_indian', 'local', 'google', 'elevenlabs']);
  const initialTtsEngine = validTtsEngines.has(rawSavedTts) ? rawSavedTts : 'free_indian';
  if (rawSavedTts && !validTtsEngines.has(rawSavedTts)) localStorage.setItem('aditi_tts_engine', 'free_indian');

  const settings = {
    continuous: localStorage.getItem('aditi_continuous') !== 'false',
    ttsEngine: initialTtsEngine,
    vadSensitivity: parseInt(localStorage.getItem('aditi_vad_sens') || '5', 10),
    overlayEnabled: localStorage.getItem('aditi_overlay') !== 'false',
    alwaysOnTop: false
  };

  // Dedicated Hands-Free Real-Time Voice Engine (16kHz PCM WAV + Pre-Roll + Strict FSM)
  const voiceEngine = new window.AditiVoiceEngine({
    continuous: settings.continuous,
    ttsEngine: settings.ttsEngine,
    sensitivity: settings.vadSensitivity,
    onStateChange: (fsmState, cssClass, label) => {
      currentState = fsmState;
      setStatus(cssClass, label);
    },
    onLevel: (normLevel, rms, noiseFloor, isRecording) => {
      liveMicLevel = normLevel;
      if (meterFill) meterFill.style.width = `${Math.min(100, Math.round(normLevel * 100))}%`;
      if (meterLabel) {
        const db = rms > 0.0001 ? Math.round(20 * Math.log10(rms)) : -60;
        meterLabel.textContent = isRecording ? 'REC' : `${db}dB`;
      }
    },
    onUtterance: async (wavB64, format, turnId) => {
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'audio_data', audio: wavB64, format, turn_id: turnId }));
        return;
      }
      // Automatic HTTP fallback when WebSocket is temporarily reconnecting!
      try {
        const bin = atob(wavB64);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        const form = new FormData();
        form.append('file', new Blob([bytes], { type: 'audio/wav' }), `voice.${format || 'wav'}`);
        const res = await fetch('/api/transcribe', { method: 'POST', body: form });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const data = await res.json();
        const txt = (data.text || '').trim();
        if (!voiceEngine.isTurnCurrent(turnId)) return;
        if (txt.length >= 2) {
          appendMessage('user', txt);
          voiceEngine.setProcessingLabel('THINKING...', turnId);
          const cr = await fetch('/api/chat', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ text: txt })
          });
          if (cr.ok) handleServerMessage({ type: 'response', turn_id: turnId, ...(await cr.json()) });
          else voiceEngine.enterCooldown(400, 'CHAT ERROR');
        } else {
          voiceEngine.enterCooldown(900, "DIDN'T CATCH THAT");
        }
      } catch (_e) {
        if (voiceEngine.isTurnCurrent(turnId)) voiceEngine.enterCooldown(900, 'VOICE RETRYING');
      }
    },
    onSpeechStart: (cleanText) => {
      if (window.electronAPI?.companion?.sendSpeechSync) {
        window.electronAPI.companion.sendSpeechSync({ speaking: true, text: cleanText });
      }
    },
    onSpeechEnd: () => {
      if (window.aditiAvatar) window.aditiAvatar.onSpeechEnd();
      if (window.electronAPI?.companion?.sendSpeechSync) {
        window.electronAPI.companion.sendSpeechSync({ speaking: false });
      }
    },
    onCancelTurn: () => {
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'cancel_turn' }));
      }
    },
    onError: (msg) => {
      appendMessage('aditi', `Microphone notice: ${msg}. Click the Mic button to retry.`);
    }
  });

  // Live Screen Preview State
  let liveScreenTimer = null;
  let lastScreenMeta = { width: 1920, height: 1080 };

  // DOM Elements
  const statusPill = document.getElementById('hud-status-pill');
  const statusText = document.getElementById('hud-status-text');
  const stopPill = document.getElementById('btn-stop-pill');
  const holoCore = document.getElementById('holo-core');
  const micBtn = document.getElementById('hud-mic-btn');
  const meterFill = document.getElementById('meter-bar-fill');
  const meterLabel = document.getElementById('mic-meter-label');
  const transcriptBox = document.getElementById('transcript-box');
  const textInput = document.getElementById('hud-text-input');
  const waveformBox = document.getElementById('waveform-box');
  const latencyBadge = document.getElementById('latency-badge');
  const cpuElem = document.getElementById('telemetry-cpu');
  const ramElem = document.getElementById('telemetry-ram');
  const batElem = document.getElementById('telemetry-battery');
  const timeElem = document.getElementById('telemetry-time');
  const connElem = document.getElementById('telemetry-conn');

  // Waveform Bars
  const NUM_BARS = 28;
  const bars = [];
  if (waveformBox) {
    waveformBox.innerHTML = '';
    for (let i = 0; i < NUM_BARS; i++) {
      const b = document.createElement('div');
      b.className = 'wave-bar';
      waveformBox.appendChild(b);
      bars.push(b);
    }
  }

  function setStatus(stateClass, label) {
    if (statusPill) statusPill.className = `status-pill ${stateClass}`;
    if (statusText) statusText.textContent = label || stateClass.toUpperCase();
    if (holoCore) holoCore.className = `holo-orb ${stateClass}`;

    if (stopPill) {
      stopPill.classList.toggle('visible', ['recording', 'thinking', 'speaking'].includes(stateClass));
    }

    if (micBtn) {
      micBtn.className = stateClass === 'muted'
        ? 'mic-btn muted'
        : stateClass === 'recording'
          ? 'mic-btn recording'
          : 'mic-btn';
    }

    if (window.aditiAvatar) {
      if (stateClass === 'listening') window.aditiAvatar.onListeningStart();
      else if (stateClass === 'thinking') window.aditiAvatar.onThinkingStart();
    }
  }

  // Waveform Animation (GPU scaleY, 15 FPS low-power cap!)
  let lastWaveTs = 0;
  function animateWaveform(ts) {
    requestAnimationFrame(animateWaveform);
    if (document.hidden || currentView === 'companion' || ts - lastWaveTs < 66) return;
    lastWaveTs = ts;

    const barCls = currentState === 'SPEAKING'
      ? 'wave-bar speaking'
      : currentState === 'PROCESSING' || currentState === 'CALIBRATING'
        ? 'wave-bar thinking'
        : currentState === 'SPEECH'
          ? 'wave-bar recording'
          : 'wave-bar';

    const t = ts * 0.004;
    for (let i = 0; i < NUM_BARS; i++) {
      const dist = Math.abs(i - NUM_BARS / 2) / (NUM_BARS / 2);
      const env = 1 - Math.pow(dist, 1.35);
      let scale = 0.14;

      if (currentState === 'SPEAKING') {
        scale = 0.18 + Math.abs(Math.sin(t * 2.4 + i * 0.36) * Math.cos(t * 1.2 + i * 0.18)) * 0.82 * env;
      } else if (currentState === 'PROCESSING' || currentState === 'CALIBRATING') {
        scale = 0.16 + Math.abs(Math.cos(t * 2.8 + i * 0.42)) * 0.65 * env;
      } else if (currentState === 'LISTENING' || currentState === 'SPEECH') {
        const wave = 0.65 + 0.35 * Math.sin(t * 4.5 + i * 0.7);
        scale = 0.14 + liveMicLevel * 0.86 * env * wave;
      }
      bars[i].style.transform = `scaleY(${scale.toFixed(3)})`;
      if (bars[i].className !== barCls) bars[i].className = barCls;
    }
  }
  requestAnimationFrame(animateWaveform);

  window.grantMicrophoneAccess = async function () {
    await voiceEngine.startMic();
  };

  window.toggleListeningOrSpeak = function () {
    voiceEngine.ensureResumed();
    if (voiceEngine.state === 'SPEAKING' || voiceEngine.state === 'PROCESSING') {
      window.emergencyStop();
      return;
    }
    if (!voiceEngine.isMicReady) {
      settings.continuous = true;
      localStorage.setItem('aditi_continuous', 'true');
      const chk = document.getElementById('opt-continuous');
      if (chk) chk.checked = true;
      voiceEngine.setContinuous(true);
      voiceEngine.startMic();
      return;
    }
    if (voiceEngine.state === 'SPEECH') {
      // Early-commit current utterance for instant reply
      voiceEngine.finishCurrentUtterance();
      return;
    }
    settings.continuous = !settings.continuous;
    localStorage.setItem('aditi_continuous', String(settings.continuous));
    const chk = document.getElementById('opt-continuous');
    if (chk) chk.checked = settings.continuous;
    voiceEngine.setContinuous(settings.continuous);
  };

  window.emergencyStop = function () {
    voiceEngine.cancelAll();
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'stop_task' }));
    } else {
      fetch('/api/stop', { method: 'POST' }).catch(() => {});
    }
    if (window.electronAPI && window.electronAPI.sendOverlayEvent) {
      window.electronAPI.sendOverlayEvent({ type: 'clear' });
      window.electronAPI.sendOverlayEvent({ type: 'cursor_hide' });
    }
    if (window.aditiAvatar) window.aditiAvatar.setGesture('salute', 1.8);
  };

  // Ensure AudioContext resumes cleanly on user gesture
  window.addEventListener('pointerdown', () => voiceEngine.ensureResumed());

  // WebSocket Connection with 15s keep-alive ping
  function connectWebSocket() {
    const loc = window.location;
    const proto = loc.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${proto}//${loc.host || 'localhost:8000'}/ws/assistant?role=main`;

    try {
      ws = new WebSocket(url);

      ws.onopen = () => {
        if (connElem) connElem.textContent = 'LIVE';
        if (reconnectTimer) { clearTimeout(reconnectTimer); reconnectTimer = null; }
        if (pingTimer) clearInterval(pingTimer);
        pingTimer = setInterval(() => {
          if (ws && ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'ping' }));
          }
        }, 15000);
      };

      ws.onmessage = (event) => {
        try {
          handleServerMessage(JSON.parse(event.data));
        } catch (e) {}
      };

      ws.onclose = () => {
        if (connElem) connElem.textContent = 'SYNC';
        if (pingTimer) { clearInterval(pingTimer); pingTimer = null; }
        reconnectTimer = setTimeout(connectWebSocket, 1800);
      };

      ws.onerror = () => {};
    } catch (e) {
      reconnectTimer = setTimeout(connectWebSocket, 1800);
    }
  }

  function handleServerMessage(data) {
    if (data.type === 'connected') {
      if (data.telemetry) updateTelemetryUI(data.telemetry);
      if (data.screen) lastScreenMeta = data.screen;
      return;
    }

    if (data.type === 'vl_event') {
      if (window.v5Studio?.handleWsEvent) window.v5Studio.handleWsEvent(data);
      return;
    }

    if (data.type === 'human_mind_update' && data.mind) {
      updateHumanMindUI(data.mind);
      return;
    }

    if (data.type === 'identity_updated') {
      const nameEl = document.getElementById('opt-user-name');
      const genEl = document.getElementById('opt-gender');
      if (nameEl && data.userName) nameEl.value = data.userName;
      if (genEl && data.companionGender) {
        genEl.value = data.companionGender;
        voiceEngine._voiceGender = data.companionGender;
      }
      return;
    }

    if (data.type === 'companion_voice_reply' && data.text) {
      appendMessage('aditi', data.text, [{ tool: `interact:${data.zone || 'touch'}` }]);
      if (data.mind) updateHumanMindUI(data.mind);
      if (data.gesture && window.aditiAvatar) window.aditiAvatar.setGesture(data.gesture, 3.6);
      if (data.emotion && window.aditiAvatar) window.aditiAvatar.setEmotion(data.emotion === 'angry' ? 'anger' : data.emotion, 0.88);
      voiceEngine.speak(data.text, null, { emotion: data.emotion || data.nuancedFeeling || 'playfulness', prosody: data.mind?.emotion?.prosody });
      return;
    }

    if (data.type === 'proactive_checkin' && data.text) {
      appendMessage('aditi', data.text, [{ tool: `proactive:${data.reason || 'checkin'}` }]);
      if (window.aditiAvatar) {
        if (data.emotion) window.aditiAvatar.setEmotion(data.emotion, 0.78);
        if (data.gesture) window.aditiAvatar.setGesture(data.gesture, 3.4);
      }
      voiceEngine.speak(data.text, null, { emotion: data.emotion || 'curiosity', prosody: data.prosody });
      return;
    }

    if (data.type === 'overlay_event') {
      if (window.electronAPI && window.electronAPI.sendOverlayEvent) {
        window.electronAPI.sendOverlayEvent(data.event);
      }
      return;
    }

    if (data.type === 'companion_command') {
      if (window.electronAPI?.companion?.sendCommand) {
        window.electronAPI.companion.sendCommand(data.command);
      }
      return;
    }

    if (data.type === 'open_browser' && data.url) {
      window.openInBrowser(data.url, true);
      return;
    }

    if (data.type === 'media_bridge_event') {
      if (window.electronAPI?.companion?.sendMediaBridge) {
        window.electronAPI.companion.sendMediaBridge(data.media);
      }
      return;
    }

    if (data.type === 'timer_alert') {
      appendMessage('aditi', data.text, [], 0);
      if (window.aditiAvatar) window.aditiAvatar.setGesture('wave', 3.5);
      voiceEngine.speak(data.text);
      return;
    }

    if (data.type === 'transcription') {
      if (!voiceEngine.isTurnCurrent(data.turn_id)) return;
      appendMessage('user', data.text);
      return;
    }

    if (data.type === 'status') {
      if (data.turn_id !== undefined && !voiceEngine.isTurnCurrent(data.turn_id)) return;
      if (data.status === 'thinking') {
        voiceEngine.setProcessingLabel('THINKING...', data.turn_id);
      } else if (data.status === 'listening' && voiceEngine.state !== 'SPEAKING') {
        const hint = data.reason === 'empty' ? "DIDN'T CATCH THAT" : (data.reason === 'error' ? 'VOICE ERROR' : null);
        voiceEngine.enterCooldown(hint ? 950 : 180, hint);
      }
      return;
    }

    if (data.type === 'response') {
      if (data.turn_id !== undefined && !voiceEngine.isTurnCurrent(data.turn_id)) return;
      if (data.latency_ms !== undefined && latencyBadge) {
        latencyBadge.textContent = `${data.latency_ms}ms`;
      }
      if (data.human_mind) updateHumanMindUI(data.human_mind);
      appendMessage('aditi', data.text, data.actions || [], data.latency_ms);
      if (window.aditiAvatar) {
        window.aditiAvatar.onAIResponse(data.text, data.actions || [], data.gesture || null, data.emotion || data.human_mind?.emotion || null);
      }
      voiceEngine.speak(data.text, data.turn_id ?? null, {
        emotion: data.emotion?.nuancedFeeling || data.emotion?.primary || 'relaxation',
        prosody: data.prosody || data.emotion?.prosody || null
      });
    }
  }

  function escapeHtml(s) {
    return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  let activeUserName = 'YOU';

  function appendMessage(role, text, actions = [], latencyMs = null) {
    if (!transcriptBox) return;
    const div = document.createElement('div');
    div.className = `msg ${role}`;

    const label = role === 'user' ? activeUserName.toUpperCase() : 'ADITI';
    const metaRight = latencyMs !== null && role === 'aditi' ? `<span>${latencyMs}ms</span>` : '';
    let actionsHtml = '';
    if (actions && actions.length) {
      actionsHtml = '<div class="action-tags">' + actions.map((a) => {
        return `<span class="action-tag">${escapeHtml(a.tool.replace(/_/g, ' ').toUpperCase())}</span>`;
      }).join('') + '</div>';
    }

    div.innerHTML = `<div class="msg-meta"><strong>${label}</strong>${metaRight}</div><div>${escapeHtml(text)}</div>${actionsHtml}`;
    transcriptBox.appendChild(div);
    transcriptBox.scrollTop = transcriptBox.scrollHeight;
  }

  function handleUserInput(text) {
    const clean = (text || '').trim();
    if (!clean) return;
    appendMessage('user', clean);
    const turnId = voiceEngine.beginTurn('THINKING...');

    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'text', text: clean, turn_id: turnId }));
    } else {
      fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: clean })
      })
      .then((r) => r.json())
      .then((data) => handleServerMessage({ type: 'response', turn_id: turnId, ...data }))
      .catch(() => voiceEngine.enterCooldown(200));
    }
  }

  window.sendQuickCommand = (cmd) => handleUserInput(cmd);

  window.sendManualMessage = () => {
    if (!textInput) return;
    const v = textInput.value.trim();
    if (!v) return;
    textInput.value = '';
    handleUserInput(v);
  };

  window.resetConversation = () => {
    fetch('/api/reset', { method: 'POST' }).catch(() => {});
    if (transcriptBox) {
      transcriptBox.innerHTML = '<div class="msg aditi"><div class="msg-meta"><strong>ADITI</strong><span>FRESH</span></div><div>Conversation cleared, Boss. Ready for your next task.</div></div>';
    }
  };

  // Telemetry
  function updateTelemetryUI(status) {
    if (cpuElem && status.cpu !== undefined) cpuElem.textContent = `${status.cpu}%`;
    if (ramElem && status.ram_percent !== undefined) ramElem.textContent = `${status.ram_percent}%`;
    if (batElem && status.battery !== undefined) {
      const b = String(status.battery);
      batElem.textContent = b.includes('%') ? b.split(' ')[0] : 'AC';
    }
  }

  function pollTelemetry() {
    if (document.hidden) return;
    fetch('/api/system_info')
      .then((r) => r.json())
      .then((data) => {
        if (data.status) updateTelemetryUI(data.status);
        if (data.time && timeElem) timeElem.textContent = data.time.time || '--:--';
        if (data.screen) lastScreenMeta = data.screen;
      })
      .catch(() => {});
  }

  // View Mode Switcher (Avatar | Core | Skydive | Companion | Browser)
  window.switchViewMode = function (mode) {
    currentView = mode;
    const wsEl = document.getElementById('workspace');
    const avatarStage = document.getElementById('aditi-avatar-stage');
    const gestureRow = document.getElementById('gesture-quick-row');
    const coreStage = document.getElementById('hologram-rig');
    const skydiveStage = document.getElementById('skydive-stage');
    const companionStage = document.getElementById('companion-stage');
    const browserStage = document.getElementById('browser-stage');
    const liveStatusRow = document.getElementById('live-status-row');
    const waveBox = document.getElementById('waveform-box');

    const studioStage = document.getElementById('studio-stage');
    const familyStage = document.getElementById('family-stage');
    const libraryStage = document.getElementById('library-stage');

    const map = {
      avatar: document.getElementById('btn-view-avatar'),
      core: document.getElementById('btn-view-core'),
      skydive: document.getElementById('btn-view-skydive'),
      companion: document.getElementById('btn-view-companion'),
      browser: document.getElementById('btn-view-browser'),
      studio: document.getElementById('btn-view-studio'),
      family: document.getElementById('btn-view-family'),
      library: document.getElementById('btn-view-library')
    };
    Object.entries(map).forEach(([k, btn]) => {
      if (btn) btn.classList.toggle('active', k === mode);
    });

    avatarStage?.classList.toggle('hidden-stage', mode !== 'avatar');
    document.getElementById('mood-strip')?.classList.toggle('hidden-stage', mode !== 'avatar');
    document.getElementById('human-mind-hud')?.classList.toggle('hidden-stage', mode !== 'avatar');
    gestureRow?.classList.toggle('hidden-stage', mode !== 'avatar');
    coreStage?.classList.toggle('hidden-stage', mode !== 'core');
    skydiveStage?.classList.toggle('hidden-stage', mode !== 'skydive');
    companionStage?.classList.toggle('hidden-stage', mode !== 'companion');
    browserStage?.classList.toggle('hidden-stage', mode !== 'browser');
    studioStage?.classList.toggle('hidden-stage', mode !== 'studio');
    familyStage?.classList.toggle('hidden-stage', mode !== 'family');
    libraryStage?.classList.toggle('hidden-stage', mode !== 'library');
    const hideAudioRow = ['companion', 'browser', 'studio', 'family', 'library'].includes(mode);
    liveStatusRow?.classList.toggle('hidden-stage', hideAudioRow);
    waveBox?.classList.toggle('hidden-stage', hideAudioRow);
    wsEl?.classList.toggle('skydive-active', mode === 'skydive' || mode === 'companion');
    wsEl?.classList.toggle('browser-active', mode === 'browser');
    wsEl?.classList.toggle('v5-active', ['studio', 'family', 'library'].includes(mode));

    if (mode === 'avatar' && window.aditiAvatar) {
      if (window.aditiAvatar.resume) window.aditiAvatar.resume();
      else if (window.aditiAvatar.renderer) setTimeout(() => window.aditiAvatar.renderer.resize(), 60);
    } else if (window.aditiAvatar && window.aditiAvatar.pause) {
      // Pause WebGL 3D loop when Avatar tab is hidden (huge GPU/battery saving!)
      window.aditiAvatar.pause();
    }
    if (window.v5Studio?.onTabActivated) window.v5Studio.onTabActivated(mode);
    if (mode === 'skydive') {
      window.refreshWindows();
    }
    if (mode === 'companion') {
      loadCompanionSettingsUI();
    }
  };

  // Living Companion Dashboard Helpers
  window.companionAction = (act) => {
    if (!window.electronAPI?.companion) return;
    if (act === 'show') window.electronAPI.companion.show();
    if (act === 'hide') window.electronAPI.companion.hide();
  };

  window.companionCmd = (cmd) => {
    if (window.electronAPI?.companion?.sendCommand) {
      window.electronAPI.companion.sendCommand(cmd);
    } else {
      fetch('/api/companion/command', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(cmd)
      }).catch(() => {});
    }
  };

  async function loadCompanionSettingsUI() {
    if (!window.electronAPI?.companion) return;
    try {
      const snap = await window.electronAPI.companion.getSnapshot();
      const s = snap.settings || {};
      const setChk = (id, v) => { const el = document.getElementById(id); if (el) el.checked = Boolean(v); };
      const setVal = (id, v) => { const el = document.getElementById(id); if (el && v !== undefined) el.value = String(v); };

      setChk('c-enabled', s.general?.enabled);
      setChk('c-startup', s.general?.startWithWindows);
      setChk('c-ontop', s.general?.alwaysOnTop);
      setChk('c-taskbar', s.general?.taskbarMode);
      setChk('c-multi', s.general?.multiMonitor);
      setChk('c-roam', s.behaviour?.independentMovement);
      setChk('c-activities', s.behaviour?.randomActivities);
      setChk('c-follow', s.behaviour?.followMouse);
      setVal('c-freq', s.behaviour?.activityFrequency);
      setVal('c-model', s.animation?.model || localStorage.getItem('aditi_vrm_model') || 'ADITI-avtar.vrm');
      setVal('c-outfit', s.animation?.outfit);
      setVal('c-scale', s.animation?.scale);
      setVal('c-speed', s.animation?.walkSpeed);
      setChk('c-mouse', s.interaction?.mouseInteractions);
      setChk('c-media', s.interaction?.mediaAwareness);
      setChk('c-winaware', s.privacy?.windowAwareness);
      setChk('c-bridge', s.privacy?.browserIntegration);
      setChk('c-webcam', s.privacy?.webcamPermission && s.interaction?.gestureRecognition);
      setChk('c-lowpower', s.performance?.lowPowerMode);
      setVal('c-fps', s.performance?.targetFps);

      const st = document.getElementById('comp-live-status');
      if (st && snap.awareness) {
        st.textContent = `Active: ${snap.awareness.process || 'Desktop'} • Media: ${snap.media?.status || 'Stopped'}`;
      }
    } catch (e) {}
  }

  function bindCompanionSettingsUI() {
    if (!window.electronAPI?.companion) return;
    const upd = (patch) => window.electronAPI.companion.updateSettings(patch);
    const bindChk = (id, fn) => {
      const el = document.getElementById(id);
      if (el) el.onchange = () => upd(fn(el.checked));
    };
    const bindVal = (id, fn) => {
      const el = document.getElementById(id);
      if (el) el.onchange = () => upd(fn(el.value));
    };

    bindChk('c-enabled', (v) => ({ general: { enabled: v } }));
    bindChk('c-startup', (v) => ({ general: { startWithWindows: v } }));
    bindChk('c-ontop', (v) => ({ general: { alwaysOnTop: v } }));
    bindChk('c-taskbar', (v) => ({ general: { taskbarMode: v } }));
    bindChk('c-multi', (v) => ({ general: { multiMonitor: v } }));
    bindChk('c-roam', (v) => ({ behaviour: { independentMovement: v } }));
    bindChk('c-activities', (v) => ({ behaviour: { randomActivities: v } }));
    bindChk('c-follow', (v) => ({ behaviour: { followMouse: v } }));
    bindVal('c-freq', (v) => ({ behaviour: { activityFrequency: parseInt(v, 10) } }));
    const cModel = document.getElementById('c-model');
    if (cModel) {
      cModel.onchange = () => {
        window.selectVRMModel(cModel.value);
      };
    }
    bindVal('c-outfit', (v) => ({ animation: { outfit: v } }));
    bindVal('c-scale', (v) => ({ animation: { scale: parseFloat(v) } }));
    bindVal('c-speed', (v) => ({ animation: { walkSpeed: parseFloat(v) } }));
    const cProps = document.getElementById('c-props');
    if (cProps) {
      cProps.onchange = () => window.setPropPreset(cProps.value);
    }
    bindChk('c-mouse', (v) => ({ interaction: { mouseInteractions: v } }));
    bindChk('c-media', (v) => ({ interaction: { mediaAwareness: v } }));
    bindChk('c-winaware', (v) => ({ privacy: { windowAwareness: v } }));
    bindChk('c-bridge', (v) => ({ privacy: { browserIntegration: v } }));
    bindChk('c-webcam', (v) => ({ privacy: { webcamPermission: v }, interaction: { gestureRecognition: v } }));
    bindChk('c-lowpower', (v) => ({ performance: { lowPowerMode: v } }));
    bindVal('c-fps', (v) => ({ performance: { targetFps: parseInt(v, 10) } }));

    window.electronAPI.companion.onAwareness?.((info) => {
      const st = document.getElementById('comp-live-status');
      if (st) st.textContent = `Active: ${info.process || 'Desktop'} (${info.category}) • Idle: ${info.idleSeconds}s`;
    });
  }

  // Skydive Live Screen Feed
  async function fetchScreenFrame() {
    if (document.hidden || currentView !== 'skydive') return;
    try {
      const res = await fetch('/api/screen/frame');
      if (!res.ok) return;
      const data = await res.json();
      if (data.image) {
        const img = document.getElementById('screen-preview-img');
        const ph = document.getElementById('screen-placeholder');
        if (img) {
          img.src = `data:image/jpeg;base64,${data.image}`;
          img.classList.remove('hidden-stage');
        }
        if (ph) ph.classList.add('hidden-stage');
        lastScreenMeta = { width: data.width, height: data.height };
      }
    } catch (e) {}
  }

  window.toggleLiveScreen = function () {
    const btn = document.getElementById('btn-live-stream');
    if (liveScreenTimer) {
      clearInterval(liveScreenTimer);
      liveScreenTimer = null;
      if (btn) btn.querySelector('span').textContent = 'Start Live Feed';
    } else {
      fetchScreenFrame();
      liveScreenTimer = setInterval(fetchScreenFrame, 900);
      if (btn) btn.querySelector('span').textContent = 'Pause Feed';
    }
  };

  window.runScreenOCR = async function () {
    if (window.aditiAvatar) window.aditiAvatar.setGesture('scanning', 3.5);
    appendMessage('user', 'Scan screen with OCR');
    try {
      const res = await fetch('/api/screen/ocr', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ highlight: true })
      });
      const data = await res.json();
      if (data.success) {
        const snippet = (data.text_preview || '').slice(0, 260) || '(No readable text detected)';
        appendMessage('aditi', `Read ${data.line_count} lines from your screen:\n${snippet}`, [{ tool: 'read_screen_text' }]);
      } else {
        appendMessage('aditi', `OCR scan failed: ${data.error || 'Unavailable'}`);
      }
    } catch (e) {
      appendMessage('aditi', 'Could not reach OCR service, Boss.');
    }
  };

  window.testRomeoCursor = function () {
    if (window.aditiAvatar) window.aditiAvatar.setGesture('pointing', 3.0);
    if (window.electronAPI && window.electronAPI.triggerOverlayDemo) {
      window.electronAPI.triggerOverlayDemo();
    } else {
      fetch('/api/overlay/command', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'cursor_move', x: 640, y: 360, label: 'ADITI • Romeo AI Cursor' })
      }).catch(() => {});
    }
  };

  window.clearOverlay = function () {
    if (window.electronAPI && window.electronAPI.sendOverlayEvent) {
      window.electronAPI.sendOverlayEvent({ type: 'clear' });
      window.electronAPI.sendOverlayEvent({ type: 'cursor_hide' });
    }
    fetch('/api/overlay/command', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'clear' })
    }).catch(() => {});
  };

  window.refreshWindows = async function () {
    const bar = document.getElementById('windows-bar');
    if (!bar) return;
    try {
      const res = await fetch('/api/windows');
      const data = await res.json();
      const wins = (data.windows || []).slice(0, 10);
      bar.innerHTML = `<button type="button" class="win-chip" onclick="window.refreshWindows()">Refresh</button>` +
        wins.map((t) => {
          const short = escapeHtml(t.length > 26 ? t.slice(0, 26) + '...' : t);
          const safe = escapeHtml(t.replace(/'/g, ''));
          return `<button type="button" class="win-chip" onclick="window.sendQuickCommand('Focus window ${safe}')" title="${escapeHtml(t)}">${short}</button>`;
        }).join('');
    } catch (e) {}
  };

  // Click on Skydive live screen preview -> move Romeo AI cursor directly to that exact desktop coordinate!
  const previewWrap = document.getElementById('screen-preview-wrap');
  if (previewWrap) {
    previewWrap.addEventListener('click', (e) => {
      const img = document.getElementById('screen-preview-img');
      if (!img || img.classList.contains('hidden-stage')) return;
      const rect = img.getBoundingClientRect();
      const relX = (e.clientX - rect.left) / rect.width;
      const relY = (e.clientY - rect.top) / rect.height;
      const targetX = Math.round(relX * lastScreenMeta.width);
      const targetY = Math.round(relY * lastScreenMeta.height);
      const virtualOnly = document.getElementById('chk-virtual-only')?.checked ?? true;

      if (window.aditiAvatar) window.aditiAvatar.setGesture('pointing', 2.4);
      fetch('/api/cursor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'click',
          x: targetX,
          y: targetY,
          label: virtualOnly ? `ADITI • (${targetX}, ${targetY})` : 'ADITI • Clicking',
          virtual_only: virtualOnly
        })
      })
      .then((r) => r.json())
      .then((data) => {
        if (data.message) appendMessage('aditi', data.message, [{ tool: 'cursor_action' }], 0);
      })
      .catch(() => {});
    });
  }

  // Settings & Window Helpers
  window.toggleSettings = (open) => {
    document.getElementById('settings-backdrop')?.classList.toggle('open', open);
    document.getElementById('settings-drawer')?.classList.toggle('open', open);
  };

  window.toggleCompactMode = () => {
    const next = !document.body.classList.contains('compact');
    document.body.classList.toggle('compact', next);
    if (window.electronAPI && window.electronAPI.toggleCompact) {
      window.electronAPI.toggleCompact(next);
    }
    setTimeout(() => {
      if (window.aditiAvatar && window.aditiAvatar.renderer) window.aditiAvatar.renderer.resize();
    }, 150);
  };

  // Dynamic safe model filename guard (accepts ANY valid .vrm/.glb/.gltf/.fbx — NEVER silently resets new models!)
  const SAFE_MODEL_FILE_RE = /^[A-Za-z0-9._-]+\.(vrm|glb|gltf|fbx)$/i;

  function sanitizeModelFile(modelFile) {
    const base = String(modelFile || '').trim();
    return SAFE_MODEL_FILE_RE.test(base) && !base.includes('..') ? base : 'ADITI-avtar.vrm';
  }

  async function syncModelDropdowns() {
    try {
      let models = [];
      try {
        const r = await fetch('/api/v5/models');
        if (r.ok) {
          const d = await r.json();
          if (Array.isArray(d.models)) models = d.models;
        }
      } catch (_e) {}
      if (!models.length) {
        const mr = await fetch('/companion/assets/asset_manifest.json');
        if (mr.ok) {
          const md = await mr.json();
          if (Array.isArray(md.models)) models = md.models;
        }
      }
      if (!models.length) return;
      const saved = sanitizeModelFile(localStorage.getItem('aditi_vrm_model') || 'ADITI-avtar.vrm');
      for (const selId of ['opt-vrm-model', 'c-model']) {
        const sel = document.getElementById(selId);
        if (!sel) continue;
        const current = sel.value || saved;
        sel.innerHTML = models
          .map((m) => {
            const id = m.id || m.file || '';
            const label = m.name || id.replace(/\.(vrm|glb|gltf|fbx)$/i, '');
            return `<option value="${escapeHtml(id)}">${escapeHtml(label)}</option>`;
          })
          .join('');
        sel.value = models.some((m) => (m.id || m.file) === current) ? current : saved;
      }
    } catch (_e) {}
  }

  window.selectVRMModel = (modelFile) => {
    const clean = sanitizeModelFile(modelFile);
    localStorage.setItem('aditi_vrm_model', clean);
    const optEl = document.getElementById('opt-vrm-model');
    const compEl = document.getElementById('c-model');
    if (optEl) optEl.value = clean;
    if (compEl) compEl.value = clean;
    if (window.aditiAvatar?.setModel) window.aditiAvatar.setModel(clean);
    if (window.electronAPI?.companion?.updateSettings) {
      window.electronAPI.companion.updateSettings({ animation: { model: clean } });
    }
  };

  // Bind Settings Inputs
  function initSettingsUI() {
    const modelSel = document.getElementById('opt-vrm-model');
    const cont = document.getElementById('opt-continuous');
    const tts = document.getElementById('opt-tts-engine');
    const sens = document.getElementById('opt-vad-sens');
    const ovl = document.getElementById('opt-overlay');
    const ontop = document.getElementById('opt-ontop');

    if (modelSel) {
      modelSel.value = sanitizeModelFile(localStorage.getItem('aditi_vrm_model') || 'ADITI-avtar.vrm');
      modelSel.onchange = () => window.selectVRMModel(modelSel.value);
    }
    syncModelDropdowns();
    if (window.electronAPI?.companion?.onSettingsChanged) {
      window.electronAPI.companion.onSettingsChanged((s) => {
        const m = s?.animation?.model;
        if (m && m !== localStorage.getItem('aditi_vrm_model')) {
          localStorage.setItem('aditi_vrm_model', m);
          if (modelSel) modelSel.value = m;
          const compEl = document.getElementById('c-model');
          if (compEl) compEl.value = m;
          if (window.aditiAvatar?.setModel) window.aditiAvatar.setModel(m);
        }
      });
    }

    if (cont) {
      cont.checked = settings.continuous;
      cont.onchange = () => {
        settings.continuous = cont.checked;
        localStorage.setItem('aditi_continuous', String(cont.checked));
        voiceEngine.setContinuous(cont.checked);
      };
    }
    if (tts) {
      tts.value = settings.ttsEngine;
      tts.onchange = () => {
        settings.ttsEngine = tts.value;
        localStorage.setItem('aditi_tts_engine', tts.value);
        voiceEngine.setTtsEngine(tts.value);
        window.saveVoiceSettings({ engine: tts.value });
      };
    }
    if (sens) {
      sens.value = String(settings.vadSensitivity);
      sens.oninput = () => {
        settings.vadSensitivity = parseInt(sens.value, 10);
        localStorage.setItem('aditi_vad_sens', sens.value);
        voiceEngine.setSensitivity(settings.vadSensitivity);
      };
    }
    if (ovl) {
      ovl.checked = settings.overlayEnabled;
      ovl.onchange = () => {
        settings.overlayEnabled = ovl.checked;
        localStorage.setItem('aditi_overlay', String(ovl.checked));
        if (window.electronAPI && window.electronAPI.toggleOverlay) {
          window.electronAPI.toggleOverlay(ovl.checked);
        }
      };
    }
    if (ontop) {
      ontop.onchange = () => {
        if (window.electronAPI && window.electronAPI.setAlwaysOnTop) {
          window.electronAPI.setAlwaysOnTop(ontop.checked);
        }
      };
    }

    // Username, Gender, 3D Props & Live AI Model Routing Settings
    const nameEl = document.getElementById('opt-user-name');
    if (nameEl) {
      nameEl.onchange = () => window.setUserName(nameEl.value);
    }
    const genEl = document.getElementById('opt-gender');
    if (genEl) {
      genEl.onchange = () => window.setCompanionGender(genEl.value);
    }
    const propsEl = document.getElementById('opt-props');
    if (propsEl) {
      propsEl.value = localStorage.getItem('aditi_props') || 'none';
      propsEl.onchange = () => window.setPropPreset(propsEl.value);
    }
    const mugEl = document.getElementById('opt-coffee-mug');
    if (mugEl) {
      mugEl.checked = localStorage.getItem('aditi_coffee_mug') === 'true';
      mugEl.onchange = () => window.toggleCoffeeMug(mugEl.checked);
    }
    const aiModEl = document.getElementById('opt-ai-model');
    if (aiModEl) {
      aiModEl.onchange = () => window.setDefaultAIModel(aiModEl.value);
    }
    const autoRtEl = document.getElementById('opt-auto-route');
    if (autoRtEl) {
      autoRtEl.onchange = () => window.setAutoTaskRouting(autoRtEl.checked);
    }
    const actProvEl = document.getElementById('opt-active-provider');
    if (actProvEl) {
      actProvEl.onchange = () => window.vaultSetActiveProvider(actProvEl.value);
    }
    const gModEl = document.getElementById('opt-google-model');
    if (gModEl) {
      gModEl.onchange = () => window.vaultSetGoogleModel(gModEl.value);
    }

    // Unified Voice Studio Controls (ElevenLabs / Gemini / Local)
    const fbEl = document.getElementById('opt-voice-fallback');
    if (fbEl) fbEl.onchange = () => window.saveVoiceSettings({ autoFallback: fbEl.checked });
    const spEl = document.getElementById('opt-voice-speed');
    if (spEl) spEl.onchange = () => window.saveVoiceSettings({ speed: parseFloat(spEl.value) });
    const lgEl = document.getElementById('opt-voice-lang');
    if (lgEl) lgEl.onchange = () => window.saveVoiceSettings({ language: lgEl.value });
    const vgEl = document.getElementById('opt-voice-gender-mode');
    if (vgEl) vgEl.onchange = () => window.saveVoiceSettings({ voiceGenderMode: vgEl.value });
    const ivEl = document.getElementById('opt-indian-voice');
    if (ivEl) ivEl.onchange = () => window.saveVoiceSettings({ indianVoice: ivEl.value });
    const ivmEl = document.getElementById('opt-indian-voice-male');
    if (ivmEl) ivmEl.onchange = () => window.saveVoiceSettings({ indianVoiceMale: ivmEl.value });
    const elPresetEl = document.getElementById('el-voice-preset');
    const elVidEl = document.getElementById('el-voice-id');
    const syncElVoice = async (rawVal) => {
      const res = await fetch('/api/v5/voice/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ elevenlabsVoiceId: rawVal })
      });
      if (res.ok) {
        const data = await res.json();
        const vid = data?.settings?.elevenlabsVoiceId;
        if (vid) {
          if (elVidEl) elVidEl.value = vid;
          if (elPresetEl) elPresetEl.value = vid;
        }
      }
    };
    if (elPresetEl) elPresetEl.onchange = () => syncElVoice(elPresetEl.value);
    if (elVidEl) elVidEl.onchange = () => syncElVoice(elVidEl.value);

    const elPresetMaleEl = document.getElementById('el-voice-preset-male');
    const elVidMaleEl = document.getElementById('el-voice-id-male');
    const syncElMaleVoice = async (rawVal) => {
      const res = await fetch('/api/v5/voice/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ elevenlabsVoiceIdMale: rawVal })
      });
      if (res.ok) {
        const data = await res.json();
        const vid = data?.settings?.elevenlabsVoiceIdMale;
        if (vid) {
          if (elVidMaleEl) elVidMaleEl.value = vid;
          if (elPresetMaleEl) elPresetMaleEl.value = vid;
        }
      }
    };
    if (elPresetMaleEl) elPresetMaleEl.onchange = () => syncElMaleVoice(elPresetMaleEl.value);
    if (elVidMaleEl) elVidMaleEl.onchange = () => syncElMaleVoice(elVidMaleEl.value);
  }

  // ---------------- Unified Voice & ElevenLabs Settings UI ----------------
  window.openElevenLabsApiPage = (section = 'keys') => {
    const urls = {
      keys: 'https://elevenlabs.io/app/settings/api-keys',
      voices: 'https://elevenlabs.io/app/voice-library',
      docs: 'https://elevenlabs.io/developers'
    };
    const targetUrl = urls[section] || urls.keys;
    if (window.electronAPI?.openExternal) {
      window.electronAPI.openExternal(targetUrl);
    } else {
      window.open(targetUrl, '_blank', 'noopener,noreferrer');
    }
    const provSel = document.getElementById('vault-add-provider');
    const lblInp = document.getElementById('vault-add-label');
    const keyInp = document.getElementById('vault-add-key');
    const msg = document.getElementById('vault-status-msg');
    if (provSel) provSel.value = 'elevenlabs';
    if (lblInp && !lblInp.value.trim()) lblInp.value = 'My ElevenLabs Voice';
    if (msg) msg.textContent = 'Opened ElevenLabs — paste your API key above and click Add Key.';
    if (keyInp) {
      keyInp.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setTimeout(() => keyInp.focus(), 150);
    }
  };

  window.saveVoiceSettings = async (patch) => {
    try {
      await fetch('/api/v5/voice/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch)
      });
    } catch (e) {}
  };

  window.loadVoiceSettingsUI = async () => {
    try {
      const res = await fetch('/api/v5/voice/settings');
      if (!res.ok) return;
      const data = await res.json();
      const s = data.settings || {};

      const setV = (id, v) => { const el = document.getElementById(id); if (el && v !== undefined) el.value = String(v); };

      // Populate Free Female Voice dropdown (includes grouped Male options too if desired)
      const ivEl = document.getElementById('opt-indian-voice');
      if (ivEl && Array.isArray(data.freeIndianVoices) && data.freeIndianVoices.length) {
        ivEl.innerHTML = data.freeIndianVoices
          .map((v) => `<option value="${escapeHtml(v.id)}">${escapeHtml(v.name)}</option>`)
          .join('');
      }
      // Populate Free Unlimited Male Voice dropdown from backend catalog
      const ivmEl = document.getElementById('opt-indian-voice-male');
      if (ivmEl && Array.isArray(data.freeMaleVoices) && data.freeMaleVoices.length) {
        ivmEl.innerHTML = data.freeMaleVoices
          .map((v) => `<option value="${escapeHtml(v.id)}">${escapeHtml(v.name)}</option>`)
          .join('');
      }
      // Populate ElevenLabs Female Presets dropdown
      const elPresetEl = document.getElementById('el-voice-preset');
      if (elPresetEl && Array.isArray(data.elevenlabsIndianVoices) && data.elevenlabsIndianVoices.length) {
        elPresetEl.innerHTML = data.elevenlabsIndianVoices
          .map((v) => `<option value="${escapeHtml(v.id)}">${escapeHtml(v.name)}</option>`)
          .join('') + '<option value="">Custom Voice ID...</option>';
      }
      // Populate ElevenLabs Male Presets dropdown
      const elPresetMaleEl = document.getElementById('el-voice-preset-male');
      if (elPresetMaleEl && Array.isArray(data.elevenlabsMaleVoices) && data.elevenlabsMaleVoices.length) {
        elPresetMaleEl.innerHTML = data.elevenlabsMaleVoices
          .map((v) => `<option value="${escapeHtml(v.id)}">${escapeHtml(v.name)}</option>`)
          .join('') + '<option value="">Custom Male Voice ID...</option>';
      }

      const engine = s.engine || 'free_indian';
      setV('opt-tts-engine', engine);
      settings.ttsEngine = engine;
      localStorage.setItem('aditi_tts_engine', engine);
      voiceEngine.setTtsEngine(engine);

      setV('opt-voice-gender-mode', s.voiceGenderMode || 'auto');
      setV('opt-indian-voice', s.indianVoice || 'en-IN-NeerjaExpressiveNeural');
      setV('opt-indian-voice-male', s.indianVoiceMale || 'en-IN-PrabhatNeural');
      setV('opt-voice-speed', s.speed || 1.0);
      setV('opt-voice-lang', s.language || 'auto');
      setV('el-voice-id', s.elevenlabsVoiceId || 'Ms9OTvWb99V6DwRHZn6q');
      if (elPresetEl) {
        const hasMatch = Array.from(elPresetEl.options).some((o) => o.value === s.elevenlabsVoiceId);
        elPresetEl.value = hasMatch ? s.elevenlabsVoiceId : '';
      }
      const maleElId = s.elevenlabsVoiceIdMale || 'pNInz6obpgDQGcFmaJgB';
      setV('el-voice-id-male', maleElId);
      if (elPresetMaleEl) {
        const hasMaleMatch = Array.from(elPresetMaleEl.options).some((o) => o.value === maleElId);
        elPresetMaleEl.value = hasMaleMatch ? maleElId : '';
      }
      const fb = document.getElementById('opt-voice-fallback');
      if (fb) fb.checked = s.autoFallback !== false;

      const badge = document.getElementById('el-key-badge');
      if (badge) {
        if (data.elevenlabsConfigured) {
          badge.textContent = 'API KEY READY';
          badge.style.color = '#34d399';
        } else {
          badge.textContent = 'NO KEY — CLICK GET API';
          badge.style.color = '#fda4af';
        }
      }
    } catch (e) {}
  };

  window.vaultTestElevenLabs = async () => {
    const badge = document.getElementById('el-key-badge');
    const msg = document.getElementById('vault-status-msg');
    if (badge) { badge.textContent = 'VERIFYING...'; badge.style.color = '#fbbf24'; }
    try {
      const res = await fetch('/api/v5/vault/test/elevenlabs', { method: 'POST' });
      const data = await res.json();
      if (data.success) {
        if (badge) { badge.textContent = data.message || 'API KEY READY'; badge.style.color = '#34d399'; }
        if (msg) msg.textContent = data.message || 'ElevenLabs API verified!';
      } else {
        if (badge) { badge.textContent = 'KEY ERROR'; badge.style.color = '#fda4af'; }
        if (msg) msg.textContent = data.error || 'No valid ElevenLabs key configured.';
      }
    } catch (e) {
      if (badge) { badge.textContent = 'CHECK FAILED'; badge.style.color = '#fda4af'; }
    }
  };

  window.testSelectedVoice = () => {
    const uname = document.getElementById('opt-user-name')?.value || 'Boss';
    const eng = document.getElementById('opt-tts-engine')?.value || 'free_indian';
    voiceEngine.setTtsEngine(eng);
    voiceEngine.speak(`Hey ${uname}! Testing my active voice right now — everything sounds clear and ready!`);
  };

  // ---------------- Multi-Provider API Key Vault UI ----------------
  window.loadVaultUI = async () => {
    try {
      const res = await fetch('/api/v5/vault');
      if (!res.ok) return;
      const v = await res.json();
      const ap = document.getElementById('opt-active-provider');
      if (ap) ap.value = v.activeProvider || 'auto';
      const gm = document.getElementById('opt-google-model');
      if (gm && v.activeModels?.google) gm.value = v.activeModels.google;
      const box = document.getElementById('vault-keys-list');
      if (!box) return;
      const keys = v.keys || [];
      if (!keys.length) {
        box.innerHTML = '<div style="font-size:10px;color:#64748b;">No keys saved yet.</div>';
        return;
      }
      box.innerHTML = keys.map((k) => `
        <div style="display:flex;align-items:center;justify-content:space-between;gap:5px;padding:4px 6px;border-radius:7px;background:rgba(255,255,255,0.04);border:1px solid ${k.active ? 'rgba(255,255,255,0.34)' : 'rgba(255,255,255,0.07)'};font-size:10px;">
          <span style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">
            <strong style="color:${k.active ? '#ffffff' : 'rgba(255,255,255,0.72)'};">[${escapeHtml(k.provider)}]</strong> ${escapeHtml(k.label)} <span style="color:rgba(255,255,255,0.42);">${escapeHtml(k.masked)}</span>
            ${k.bundled ? `<span style="margin-left:4px;padding:1px 4px;border-radius:4px;background:rgba(255,255,255,0.08);border:1px solid rgba(255,255,255,0.16);color:rgba(255,255,255,0.72);font-size:8px;letter-spacing:0.08em;">BUILT-IN</span>` : ''}
          </span>
          <span style="display:flex;gap:3px;flex-shrink:0;">
            ${k.active ? '' : `<button type="button" class="gesture-chip" style="padding:1px 5px;font-size:9px;" onclick="window.vaultUseKey('${k.provider}','${k.id}')">Use</button>`}
            ${k.bundled ? '' : `<button type="button" class="gesture-chip" style="padding:1px 5px;font-size:9px;" onclick="window.vaultReplaceKey('${k.id}','${escapeHtml(k.label)}')">Replace</button>`}
            ${k.bundled ? `<span style="font-size:8px;color:rgba(255,255,255,0.38);padding:2px 4px;" title="Pre-configured key protected across installs">LOCKED</span>` : `<button type="button" class="gesture-chip" style="padding:1px 5px;font-size:9px;color:#fda4af;" onclick="window.vaultDeleteKey('${k.id}')">Del</button>`}
          </span>
        </div>
      `).join('');
    } catch (e) {}
  };

  window.vaultAddKey = async () => {
    const prov = document.getElementById('vault-add-provider')?.value || 'google';
    const label = document.getElementById('vault-add-label')?.value?.trim() || `${prov} Key`;
    const keyInp = document.getElementById('vault-add-key');
    const apiKey = (keyInp?.value || '').trim();
    const msg = document.getElementById('vault-status-msg');
    if (!apiKey || apiKey.length < 8) {
      if (msg) msg.textContent = 'Enter a valid API key first.';
      return;
    }
    const res = await fetch('/api/v5/vault/keys', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ provider: prov, label, apiKey, makeActive: true })
    });
    if (keyInp) keyInp.value = '';
    if (res.ok) {
      if (msg) msg.textContent = `Saved & activated ${prov} key!`;
      window.loadVaultUI();
      window.loadVoiceSettingsUI();
    } else {
      if (msg) msg.textContent = 'Could not save key.';
    }
  };

  window.vaultReplaceKey = async (keyId, label) => {
    const replacement = window.prompt(`Paste the new API key to replace "${label}":`);
    if (!replacement || replacement.trim().length < 8) return;
    const res = await fetch(`/api/v5/vault/keys/${keyId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ apiKey: replacement.trim(), label })
    });
    const msg = document.getElementById('vault-status-msg');
    if (res.ok) {
      if (msg) msg.textContent = `Replaced key "${label}"!`;
      window.loadVaultUI();
      window.loadVoiceSettingsUI();
    }
  };

  window.vaultDeleteKey = async (keyId) => {
    const res = await fetch(`/api/v5/vault/keys/${keyId}`, { method: 'DELETE' });
    const msg = document.getElementById('vault-status-msg');
    if (res.ok) {
      if (msg) msg.textContent = 'Key removed.';
    } else {
      let detail = 'Pre-configured key is protected.';
      try { const d = await res.json(); if (d.detail) detail = d.detail; } catch (_e) {}
      if (msg) msg.textContent = detail;
    }
    window.loadVaultUI();
    window.loadVoiceSettingsUI();
  };

  window.vaultUseKey = async (provider, keyId) => {
    await fetch('/api/v5/vault/active', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ provider, keyId })
    });
    window.loadVaultUI();
  };

  window.vaultSetActiveProvider = async (activeProvider) => {
    await fetch('/api/v5/vault/active', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ activeProvider })
    });
    const msg = document.getElementById('vault-status-msg');
    if (msg) msg.textContent = `Switched AI provider to ${activeProvider}`;
  };

  window.vaultSetGoogleModel = async (modelId) => {
    await fetch('/api/v5/vault/active', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ modelSlot: 'google', modelId })
    });
  };

  window.vaultTestActive = async () => {
    const ap = document.getElementById('opt-active-provider')?.value || 'google';
    const prov = ap === 'auto' || ap === 'local_sim' ? 'google' : ap;
    const msg = document.getElementById('vault-status-msg');
    if (msg) msg.textContent = `Testing ${prov}...`;
    try {
      const res = await fetch(`/api/v5/vault/test/${prov}`, { method: 'POST' });
      const data = await res.json();
      if (data.success) {
        const cnt = (data.models || []).length;
        if (msg) msg.textContent = `${prov} OK! ${cnt ? cnt + ' models live' : (data.message || '')}`;
      } else {
        if (msg) msg.textContent = `${prov} error: ${(data.error || 'failed').slice(0, 60)}`;
      }
    } catch (e) {
      if (msg) msg.textContent = 'Test request failed.';
    }
  };

  window.setUserName = async (raw) => {
    const clean = (raw || '').trim() || 'Boss';
    await fetch('/api/v5/identity', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userName: clean })
    });
  };

  window.setCompanionGender = async (gender) => {
    const g = gender === 'male' ? 'male' : 'female';
    voiceEngine._voiceGender = g;
    await fetch('/api/v5/identity', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ companionGender: g })
    });
  };

  window.setPropPreset = (preset) => {
    localStorage.setItem('aditi_props', preset);
    const p1 = document.getElementById('opt-props');
    const p2 = document.getElementById('c-props');
    if (p1) p1.value = preset;
    if (p2) p2.value = preset;
    if (window.aditiAvatar?.setProps) window.aditiAvatar.setProps(preset);
    if (window.electronAPI?.companion?.updateSettings) {
      window.electronAPI.companion.updateSettings({ animation: { props: preset } });
    }
  };

  window.toggleCoffeeMug = (enabled) => {
    localStorage.setItem('aditi_coffee_mug', String(Boolean(enabled)));
    if (window.aditiAvatar?.setCoffeeMug) window.aditiAvatar.setCoffeeMug(enabled);
    if (window.electronAPI?.companion?.updateSettings) {
      window.electronAPI.companion.updateSettings({ animation: { coffeeMug: Boolean(enabled) } });
    }
  };

  window.loadLiveModels = async (force = false) => {
    const sel = document.getElementById('opt-ai-model');
    const st = document.getElementById('opt-models-status');
    if (st) st.textContent = 'Probing Groq models...';
    try {
      const res = await fetch(`/api/v5/models/discover?force=${force ? 'true' : 'false'}`);
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const data = await res.json();
      const list = (data.models || []).filter((m) => ['chat', 'reasoning', 'vision'].includes(m.capability));
      if (sel && list.length) {
        sel.innerHTML = list.map((m) =>
          `<option value="${escapeHtml(m.id)}" ${m.id === data.defaultModel ? 'selected' : ''}>${escapeHtml(m.id)} [${m.capability}]${m.healthy ? '' : ' (cooldown)'}</option>`
        ).join('');
      }
      const autoEl = document.getElementById('opt-auto-route');
      if (autoEl) autoEl.checked = Boolean(data.autoTaskRouting);
      if (st) st.textContent = `${list.length} models ready${data.warning ? ' (cached)' : ' (live)'}`;
    } catch (e) {
      if (st) st.textContent = 'Using fallback catalog';
    }
  };

  window.setDefaultAIModel = async (modelId) => {
    await fetch('/api/v5/models/routing', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ defaultModel: modelId })
    });
  };

  window.setAutoTaskRouting = async (enabled) => {
    await fetch('/api/v5/models/routing', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ autoTaskRouting: Boolean(enabled) })
    });
  };

  // Keyboard shortcuts inside app
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && (currentState === 'SPEAKING' || currentState === 'PROCESSING')) {
      window.emergencyStop();
    } else if (e.code === 'Space' && document.activeElement !== textInput && currentState === 'SPEAKING') {
      e.preventDefault();
      window.emergencyStop();
    }
  });

  // Electron global shortcut bridge
  if (window.electronAPI && window.electronAPI.onShortcut) {
    window.electronAPI.onShortcut((action) => {
      if (action === 'scan') {
        window.switchViewMode('skydive');
        window.runScreenOCR();
      } else if (action === 'stop') {
        window.emergencyStop();
      } else if (action === 'open_companion_settings') {
        window.switchViewMode('companion');
      } else if (action === 'focus_input') {
        textInput?.focus();
      } else if (action.startsWith('tab:')) {
        window.switchViewMode(action.split(':')[1]);
      }
    });
  }

  if (window.electronAPI && window.electronAPI.onCompactChanged) {
    window.electronAPI.onCompactChanged((isCompact) => {
      document.body.classList.toggle('compact', Boolean(isCompact));
      setTimeout(() => {
        if (window.aditiAvatar && window.aditiAvatar.renderer) window.aditiAvatar.renderer.resize();
      }, 150);
    });
  }

  // Inbuilt Browser Controls (Electron <webview>, stays alive for background music!)
  let browserMuted = false;
  let browserReady = false;
  let browserCurrentUrl = 'https://www.youtube.com';

  function getWebview() {
    return document.getElementById('inbuilt-browser');
  }

  function normalizeUrlInput(raw) {
    const s = (raw || '').trim();
    if (!s) return 'https://www.youtube.com';
    if (/^https?:\/\//i.test(s)) return s;
    if (s.includes('.') && !s.includes(' ')) return `https://${s}`;
    return `https://www.google.com/search?q=${encodeURIComponent(s)}`;
  }

  window.openInBrowser = (rawUrl, autoSwitch = true) => {
    const url = normalizeUrlInput(rawUrl);
    browserCurrentUrl = url;
    const urlInput = document.getElementById('browser-url-input');
    if (urlInput) urlInput.value = url;
    if (autoSwitch) window.switchViewMode('browser');
    const wv = getWebview();
    if (wv) {
      if (browserReady && typeof wv.loadURL === 'function') {
        try { wv.loadURL(url); } catch (e) { wv.src = url; }
      } else {
        wv.src = url;
      }
    }
  };

  window.browserGoFromBar = () => {
    const urlInput = document.getElementById('browser-url-input');
    if (urlInput) window.openInBrowser(urlInput.value, false);
  };

  window.browserBack = () => {
    const wv = getWebview();
    if (wv && typeof wv.canGoBack === 'function' && wv.canGoBack()) wv.goBack();
  };

  window.browserForward = () => {
    const wv = getWebview();
    if (wv && typeof wv.canGoForward === 'function' && wv.canGoForward()) wv.goForward();
  };

  window.browserReload = () => {
    const wv = getWebview();
    if (wv && typeof wv.reload === 'function') wv.reload();
  };

  window.browserToggleMute = () => {
    const wv = getWebview();
    if (!wv || typeof wv.setAudioMuted !== 'function') return;
    browserMuted = !browserMuted;
    wv.setAudioMuted(browserMuted);
    document.getElementById('btn-browser-mute')?.classList.toggle('active', browserMuted);
  };

  window.browserPopOut = () => {
    const url = browserCurrentUrl || 'https://www.youtube.com';
    if (window.electronAPI?.openExternal) window.electronAPI.openExternal(url);
    else window.open(url, '_blank');
  };

  function initInbuiltBrowser() {
    const wv = getWebview();
    const urlInput = document.getElementById('browser-url-input');
    const dot = document.getElementById('browser-status-dot');
    if (!wv) return;
    if (urlInput) urlInput.value = browserCurrentUrl;

    wv.addEventListener('dom-ready', () => { browserReady = true; });
    wv.addEventListener('did-start-loading', () => dot?.classList.add('loading'));
    wv.addEventListener('did-stop-loading', () => dot?.classList.remove('loading'));
    wv.addEventListener('did-navigate', (e) => {
      browserCurrentUrl = e.url;
      if (urlInput && document.activeElement !== urlInput) urlInput.value = e.url;
    });
    wv.addEventListener('did-navigate-in-page', (e) => {
      if (e.isMainFrame) {
        browserCurrentUrl = e.url;
        if (urlInput && document.activeElement !== urlInput) urlInput.value = e.url;
      }
    });
    // Notify companion when YouTube music starts/pauses inside inbuilt browser!
    wv.addEventListener('media-started-playing', () => {
      if (window.electronAPI?.companion?.sendMediaBridge) {
        window.electronAPI.companion.sendMediaBridge({
          source: browserCurrentUrl.includes('spotify') ? 'Spotify' : 'YouTube',
          event: 'started',
          title: typeof wv.getTitle === 'function' ? wv.getTitle() : ''
        });
      }
    });
    wv.addEventListener('media-paused', () => {
      if (window.electronAPI?.companion?.sendMediaBridge) {
        window.electronAPI.companion.sendMediaBridge({
          source: browserCurrentUrl.includes('spotify') ? 'Spotify' : 'YouTube',
          event: 'paused'
        });
      }
    });
  }

  // Human Replication Engine (ADITI 5.1) Live HUD & Persistent Memory Controls
  function fmtPad(n) {
    const v = Number(n || 0);
    return (v >= 0 ? '+' : '') + v.toFixed(2);
  }

  function updateHumanMindUI(mind) {
    if (!mind) return;
    const emEl = document.getElementById('mind-emotion-pill');
    const stEl = document.getElementById('mind-stance-badge');
    const thEl = document.getElementById('mind-inner-thought');
    const padEl = document.getElementById('mind-pad-readout');
    const ndEl = document.getElementById('mind-needs-readout');
    const cntEl = document.getElementById('mind-mem-count');

    if (emEl && mind.emotion) emEl.textContent = mind.emotion.displayLabel || mind.emotion.primary;
    if (stEl && mind.lastStance) {
      stEl.textContent = mind.lastStance.replace(/_/g, ' ').toUpperCase();
      stEl.className = `mind-stance-badge ${mind.lastStance}`;
    }
    if (thEl && mind.innerThought) thEl.textContent = `"${mind.innerThought}"`;
    if (padEl && mind.moodPAD) {
      padEl.textContent = `P:${fmtPad(mind.moodPAD.pleasure)} A:${fmtPad(mind.moodPAD.arousal)} D:${fmtPad(mind.moodPAD.dominance)}`;
    }
    if (ndEl && mind.needs) {
      ndEl.textContent = `STRESS:${Math.round(mind.needs.stress || 0)}% TRUST:${Math.round(mind.needs.trust_in_user || 0)}%`;
    }
    if (cntEl) cntEl.textContent = String(mind.memoryCount || 0);
    if (mind.userName) {
      activeUserName = mind.userName;
      const nEl = document.getElementById('opt-user-name');
      if (nEl && document.activeElement !== nEl) nEl.value = mind.userName;
    }
    const vmEl = document.getElementById('mind-voice-mood');
    if (vmEl && (mind.voiceMood || mind.emotion?.voiceMood)) {
      vmEl.textContent = `VOICE:${String(mind.voiceMood || mind.emotion.voiceMood).toUpperCase()}`;
    }
    const needEl = document.getElementById('mind-need-readout');
    if (needEl && mind.lastCognition?.unspokenNeed) {
      needEl.textContent = `NEED:${String(mind.lastCognition.unspokenNeed).replace(/_/g, ' ').toUpperCase()}`;
    }
    if (mind.personality) syncPersonalityUI(mind.personality);
    if (mind.proactive) syncProactiveUI(mind.proactive);
    if (mind.companionGender) {
      const gEl = document.getElementById('opt-gender');
      if (gEl) gEl.value = mind.companionGender;
      voiceEngine._voiceGender = mind.companionGender;
    }
    if (window.aditiAvatar?.engine && mind.emotion?.nuancedFeeling) {
      window.aditiAvatar.setEmotion(mind.emotion.nuancedFeeling, Math.max(0.45, mind.emotion.intensity || mind.emotion.primaryIntensity || 0.72));
    }
    if (document.getElementById('mind-mem-drawer')?.classList.contains('open')) {
      renderMindMemories(mind.topMemories || []);
    }
    if (document.getElementById('mind-history-drawer')?.classList.contains('open')) {
      renderMindHistory(mind.emotionHistory || []);
    }
  }

  function renderMindHistory(items) {
    const list = document.getElementById('mind-history-list');
    if (!list) return;
    if (!items || !items.length) {
      list.innerHTML = '<div class="mind-mem-item"><span>No mood shifts recorded yet.</span></div>';
      return;
    }
    list.innerHTML = items.slice(0, 15).map((h) => {
      const ts = h.ts ? new Date(h.ts * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '';
      return `<div class="mind-mem-item"><span><strong style="color:#67e8f9;">${escapeHtml(h.mixedLabel || h.emotion)}</strong> (${escapeHtml(h.stance || '')}) — ${escapeHtml(h.trigger || '')}</span><span style="color:#64748b;font-size:9px;">${ts}</span></div>`;
    }).join('');
  }

  function syncPersonalityUI(p) {
    const preset = document.getElementById('pi-preset');
    if (preset && p.activePreset && document.activeElement !== preset) preset.value = p.activePreset;
    const t = p.traits || {};
    for (const k of ['emotionalSensitivity', 'playfulness', 'assertiveness', 'affection', 'independence', 'humour', 'teasing', 'mildJealousy', 'strongOpinions']) {
      const sl = document.getElementById(`pi-${k}`);
      const vl = document.getElementById(`pi-val-${k}`);
      if (sl && t[k] !== undefined && document.activeElement !== sl) sl.value = String(t[k]);
      if (vl && t[k] !== undefined) vl.textContent = String(t[k]);
    }
    const op = document.getElementById('pi-opinions-on'); if (op) op.checked = p.independentOpinionsEnabled !== false;
    const ca = document.getElementById('pi-care-on'); if (ca) ca.checked = p.assertiveCareEnabled !== false;
    const ad = document.getElementById('pi-adapt-on'); if (ad) ad.checked = p.adaptationEnabled !== false;
  }

  function syncProactiveUI(pr) {
    const en = document.getElementById('pro-enabled'); if (en) en.checked = pr.enabled !== false;
    const fq = document.getElementById('pro-freq'); if (fq && document.activeElement !== fq) fq.value = String(pr.frequency ?? 55);
    const fv = document.getElementById('pro-val-freq'); if (fv) fv.textContent = String(pr.frequency ?? 55);
    const fo = document.getElementById('pro-focus'); if (fo) fo.checked = Boolean(pr.focusMode);
    const dn = document.getElementById('pro-dnd'); if (dn) dn.checked = Boolean(pr.dnd);
  }

  window.toggleMindHistory = async () => {
    const dr = document.getElementById('mind-history-drawer');
    if (!dr) return;
    const opening = !dr.classList.contains('open');
    dr.classList.toggle('open', opening);
    if (opening) {
      try {
        const res = await fetch('/api/v5/mind/history');
        if (res.ok) renderMindHistory((await res.json()).history || []);
      } catch (e) {}
    }
  };

  window.clearAllMindMemories = async () => {
    if (!confirm('Clear all saved conversational memories?')) return;
    await fetch('/api/v5/mind/memories', { method: 'DELETE' });
    await refreshHumanMind();
    renderMindMemories([]);
  };

  let _piTimer = null;
  window.onPiSlider = (key, val) => {
    const vl = document.getElementById(`pi-val-${key}`);
    if (vl) vl.textContent = String(val);
    clearTimeout(_piTimer);
    _piTimer = setTimeout(() => {
      window.savePersonalitySetting({ traits: { [key]: parseInt(val, 10) } });
    }, 260);
  };

  window.savePersonalitySetting = async (patch) => {
    try {
      const res = await fetch('/api/v5/mind/personality', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch)
      });
      if (res.ok) {
        const d = await res.json();
        if (d.mind) updateHumanMindUI(d.mind);
      }
    } catch (e) {}
  };

  let _proTimer = null;
  window.onProFreq = (val) => {
    const fv = document.getElementById('pro-val-freq');
    if (fv) fv.textContent = String(val);
    clearTimeout(_proTimer);
    _proTimer = setTimeout(() => window.saveProactiveSetting({ frequency: parseInt(val, 10) }), 260);
  };

  window.saveProactiveSetting = async (patch) => {
    try {
      await fetch('/api/v5/mind/proactive', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch)
      });
    } catch (e) {}
  };

  window.refreshPerfMonitor = async () => {
    const el = document.getElementById('perf-monitor-readout');
    if (!el) return;
    try {
      const res = await fetch('/api/v5/performance');
      if (!res.ok) return;
      const d = await res.json();
      const r = d.runtime || {};
      const p = d.providers || {};
      el.innerHTML =
        `Latency Avg/P50/P95: <strong style="color:#67e8f9;">${r.latencyAvgMs || 0}/${r.latencyP50Ms || 0}/${r.latencyP95Ms || 0}ms</strong><br/>` +
        `Dedup Saved: <strong style="color:#34d399;">${r.dedupSaved || 0}</strong> • Cache Hit: <strong>${r.cacheHitRate || 0}%</strong><br/>` +
        `API Calls: <strong>${p.total_calls || 0}</strong> • Tokens: <strong>${p.total_tokens || 0}</strong><br/>` +
        `RAM: <strong>${r.processRamMB != null ? r.processRamMB + ' MB' : 'N/A'}</strong> • CPU: <strong>${r.systemCpuPct != null ? r.systemCpuPct + '%' : 'N/A'}</strong>`;
    } catch (e) {
      el.textContent = 'Metrics unavailable';
    }
  };

  async function checkProactiveTick() {
    if (document.hidden || currentState === 'SPEAKING' || currentState === 'PROCESSING') return;
    try {
      await fetch('/api/v5/mind/proactive/check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ activeCategory: 'general', isFullscreen: false })
      });
    } catch (e) {}
  }

  function renderMindMemories(items) {
    const list = document.getElementById('mind-mem-list');
    if (!list) return;
    if (!items || !items.length) {
      list.innerHTML = '<div class="mind-mem-item"><span>No saved memories yet — talk naturally or teach one below!</span></div>';
      return;
    }
    list.innerHTML = items.map((m) => `
      <div class="mind-mem-item">
        <span>[${escapeHtml(m.category)}] ${escapeHtml(m.text)}</span>
        <button type="button" class="icon-btn" style="width:16px;height:16px;font-size:10px;" onclick="window.deleteHumanMindMemory('${m.id}')">×</button>
      </div>
    `).join('');
  }

  async function refreshHumanMind() {
    try {
      const res = await fetch('/api/v5/mind');
      if (res.ok) updateHumanMindUI(await res.json());
    } catch (e) {}
  }

  window.toggleMindMemories = async () => {
    const dr = document.getElementById('mind-mem-drawer');
    if (!dr) return;
    const opening = !dr.classList.contains('open');
    dr.classList.toggle('open', opening);
    if (opening) {
      try {
        const res = await fetch('/api/v5/mind/memories');
        if (res.ok) {
          const data = await res.json();
          renderMindMemories(data.memories || []);
        }
      } catch (e) {}
    }
  };

  window.teachHumanMindMemory = async () => {
    const inp = document.getElementById('mind-mem-input');
    const text = (inp?.value || '').trim();
    if (!text) return;
    if (inp) inp.value = '';
    await fetch('/api/v5/mind/memories', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, category: 'fact', importance: 9, pinned: true })
    });
    await refreshHumanMind();
    const res = await fetch('/api/v5/mind/memories');
    if (res.ok) renderMindMemories((await res.json()).memories || []);
  };

  window.deleteHumanMindMemory = async (id) => {
    await fetch(`/api/v5/mind/memories/${id}`, { method: 'DELETE' });
    await refreshHumanMind();
    const res = await fetch('/api/v5/mind/memories');
    if (res.ok) renderMindMemories((await res.json()).memories || []);
  };

  window.resetHumanMindMood = async () => {
    const res = await fetch('/api/v5/mind/reset_mood', { method: 'POST' });
    if (res.ok) {
      const data = await res.json();
      updateHumanMindUI(data.mind);
    }
  };

  // Boot
  window.addEventListener('DOMContentLoaded', () => {
    initSettingsUI();
    bindCompanionSettingsUI();
    initInbuiltBrowser();
    if (window.aditiAvatar) window.aditiAvatar.init('#aditi-avatar-stage');
    window.switchViewMode('avatar');
    connectWebSocket();
    pollTelemetry();
    refreshHumanMind();
    window.loadLiveModels(false);
    window.loadVaultUI();
    window.loadVoiceSettingsUI();
    setTimeout(() => {
      const savedProps = localStorage.getItem('aditi_props');
      if (savedProps && savedProps !== 'none' && window.aditiAvatar?.setProps) window.aditiAvatar.setProps(savedProps);
      if (localStorage.getItem('aditi_coffee_mug') === 'true' && window.aditiAvatar?.setCoffeeMug) window.aditiAvatar.setCoffeeMug(true);
    }, 1200);
    setInterval(pollTelemetry, 10000);
    setInterval(checkProactiveTick, 300000); // Gentle 5-min proactive check (cooldown/quiet/focus enforced server-side)
    window.refreshPerfMonitor();
    window.grantMicrophoneAccess();
  });
})();
