/**
 * ADITI AI 4.3 — Main App 3D VRM Avatar Controller
 * Full-body auto-fitted VRM 1.0 + MToon outlines + VRMEmotionEngine + 3D raycast body-part touch!
 */

import { VRMLivingEngine } from '/aditi-static/vrm/VRMLivingEngine.js';

class AditiVRMAvatar {
  constructor() {
    this.container = null;
    this.engine = null;
    this.emotionDetector = window.EmotionDetector ? new window.EmotionDetector() : null;
    this.emotionBadge = null;
    this.gestureBadge = null;
    this.bubbleEl = null;
    this.bubbleTimer = null;
    this.framing = 'full';
    this.isRunning = true;
    this.animationController = {
      estimatePhonemeFromWord: (word) => {
        if (this.engine) this.engine.estimatePhoneme(word);
      }
    };
    this.renderer = {
      resize: () => { if (this.engine) this.engine.resize(); }
    };
  }

  init(container) {
    this.container = typeof container === 'string' ? document.querySelector(container) : container;
    if (!this.container) return;
    this.container.innerHTML = '';

    this.emotionBadge = document.createElement('div');
    this.emotionBadge.className = 'avatar-emotion-badge emotion-happy';
    this.emotionBadge.innerHTML = '<span class="badge-dot"></span><span>LOADING 0%</span>';

    this.gestureBadge = document.createElement('div');
    this.gestureBadge.className = 'avatar-gesture-badge';
    this.gestureBadge.innerHTML = '<span>INIT</span>';

    this.bubbleEl = document.createElement('div');
    this.bubbleEl.className = 'vrm-bubble';
    this.bubbleEl.style.cssText = 'position:absolute;top:14px;left:50%;transform:translateX(-50%);padding:6px 13px;border-radius:14px;background:rgba(9,14,28,0.9);border:1px solid rgba(0,229,255,0.55);color:#f1f5f9;font-size:11.5px;pointer-events:none;opacity:0;transition:opacity .22s ease;z-index:25;white-space:nowrap;box-shadow:0 6px 20px rgba(0,0,0,0.45);';

    // Framing switcher button
    const frameBtn = document.createElement('button');
    frameBtn.type = 'button';
    frameBtn.className = 'avatar-frame-btn';
    frameBtn.title = 'Toggle Full Body / Portrait';
    frameBtn.innerHTML = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/></svg><span>FULL BODY</span>';
    frameBtn.onclick = (e) => {
      e.stopPropagation();
      this.framing = this.framing === 'full' ? 'half' : 'full';
      if (this.engine) this.engine.setFraming(this.framing);
      frameBtn.querySelector('span').textContent = this.framing === 'full' ? 'FULL BODY' : 'PORTRAIT';
    };

    // Crisp Anime Outline toggle button
    const outlineBtn = document.createElement('button');
    outlineBtn.type = 'button';
    outlineBtn.className = 'avatar-frame-btn';
    outlineBtn.style.top = '42px';
    outlineBtn.title = 'Toggle Anime Outlines';
    outlineBtn.innerHTML = '<span>OUTLINE: ON</span>';
    let outlinesOn = true;
    outlineBtn.onclick = (e) => {
      e.stopPropagation();
      outlinesOn = !outlinesOn;
      if (this.engine) this.engine.setOutlinesEnabled(outlinesOn);
      outlineBtn.querySelector('span').textContent = outlinesOn ? 'OUTLINE: ON' : 'OUTLINE: OFF';
    };

    this.container.appendChild(this.emotionBadge);
    this.container.appendChild(this.gestureBadge);
    this.container.appendChild(this.bubbleEl);
    this.container.appendChild(frameBtn);
    this.container.appendChild(outlineBtn);

    const savedRaw = localStorage.getItem('aditi_vrm_model');
    const savedModel = (!savedRaw || savedRaw === 'ADITI-avtar.vrm') ? 'ADITI-1.16.vrm' : savedRaw;
    localStorage.setItem('aditi_vrm_model', savedModel);
    this.currentModel = savedModel;
    this.engine = new VRMLivingEngine({
      container: this.container,
      modelUrl: `/aditi-assets/characters/${encodeURIComponent(savedModel)}`,
      framing: this.framing,
      isCompanion: false,
      autoCheshire: true,
      windStrength: 1.0,
      outlinesEnabled: true,
      onProgress: (pct) => {
        if (this.emotionBadge && pct < 100) {
          this.emotionBadge.innerHTML = `<span class="badge-dot"></span><span>LOADING ${pct}%</span>`;
        }
      },
      onLoaded: () => {
        this.updateBadges('happy', 'wave');
        this.updateMoodUI(this.engine.getMoodSnapshot());
      },
      onBehaviour: (state, emotion) => {
        this.updateBadges(emotion, state);
      },
      onMoodChange: (snap) => {
        this.updateMoodUI(snap);
      },
      onBodyTouch: (res) => {
        this.updateBadges(res.emotion, `${res.zone}`);
      },
      onBubble: (text, ms) => this.showBubble(text, ms),
      onError: (err) => {
        if (this.emotionBadge) this.emotionBadge.innerHTML = '<span class="badge-dot"></span><span>LOAD ERROR</span>';
        this.showBubble(`VRM load failed: ${err?.message || 'check console'}`, 6000);
      }
    });

    // True 3D Raycast Body-Part Touch -> Dynamic Live AI Voice + Chat + Gesture Reaction!
    this.container.addEventListener('click', (e) => {
      if (e.target.closest('button') || !this.engine) return;
      const touch = this.engine.handleTouch(e.clientX, e.clientY);
      const zone = touch?.zone || 'head';
      fetch('/api/v5/interact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ source: 'avatar', zone, action: touch ? 'touch' : 'click' })
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (d && d.text) {
            this.showBubble(d.text, 4400);
            if (d.emotion) this.engine.setEmotion(d.emotion === 'angry' ? 'pouty' : d.emotion, 0.88, 8);
            if (d.gesture) this.engine.setState(d.gesture, 3.6);
          }
        })
        .catch(() => {
          if (!touch) this.engine.triggerCheshire();
        });
    });
  }

  updateMoodUI(snap) {
    if (!snap || !snap.mood) return;
    const setBar = (id, v) => {
      const el = document.getElementById(id);
      if (el) el.style.width = `${Math.max(0, Math.min(100, v))}%`;
    };
    setBar('mood-affection-fill', snap.mood.affection);
    setBar('mood-energy-fill', snap.mood.energy);
    setBar('mood-valence-fill', snap.mood.valence);
    const lbl = document.getElementById('mood-label-text');
    if (lbl) lbl.textContent = snap.label || snap.emotion.toUpperCase();
  }

  showBubble(text, ms = 3200) {
    if (!this.bubbleEl || !text) return;
    this.bubbleEl.textContent = text;
    this.bubbleEl.style.opacity = '1';
    clearTimeout(this.bubbleTimer);
    this.bubbleTimer = setTimeout(() => {
      if (this.bubbleEl) this.bubbleEl.style.opacity = '0';
    }, ms);
  }

  startLoop() { if (this.engine) this.engine.setPaused(false); }
  pause() { if (this.engine) this.engine.setPaused(true); }
  resume() { if (this.engine) { this.engine.setPaused(false); this.engine.resize(); } }

  onListeningStart() {
    if (!this.engine || this.engine.isSpeaking) return;
    this.engine.setState('listening', 0);
    this.updateBadges(this.engine.emotionEngine.emotion, 'listening');
  }

  onThinkingStart() {
    if (!this.engine) return;
    this.engine.setEmotion('thinking', 0.8);
    this.engine.setState('thinking', 0);
    this.updateBadges('thinking', 'thinking');
  }

  onAIResponse(text, actions = [], suggestedGesture = null, backendEmotion = null) {
    if (!this.engine) return;
    // Prefer the rich backend 26-emotion contextual analysis over simple regex!
    let emotion = backendEmotion?.nuancedFeeling || backendEmotion?.primary || null;
    let intensity = backendEmotion?.primaryIntensity || backendEmotion?.intensity || 0.82;
    if (!emotion && this.emotionDetector) {
      const res = this.emotionDetector.detectEmotion(text, { actions });
      emotion = res.emotion || 'happy';
      intensity = res.intensity || 0.82;
    }
    emotion = emotion || 'happy';
    if (emotion === 'angry') emotion = 'anger';
    this.engine.setEmotion(emotion, Math.max(0.45, Math.min(1.0, intensity)), 10);
    const g = suggestedGesture || backendEmotion?.gesture || 'speaking';
    this.engine.setState(g, g === 'speaking' ? 0 : 4.2);
    this.updateBadges(backendEmotion?.mixedLabel || emotion, g);
  }

  onSpeechStart(utt = null, fullText = '') {
    if (!this.engine) return;
    this.engine.setSpeaking(true, 'aa');
    if (fullText && this.engine.startSpeechWordSync && !utt) {
      this.engine.startSpeechWordSync(fullText);
    }
  }
  onSpeechAudioStart(audioEl, fullText = '') {
    if (!this.engine) return;
    this.engine.setSpeaking(true, 'aa');
    if (fullText && this.engine.startSpeechWordSync) {
      this.engine.startSpeechWordSync(fullText, audioEl);
    }
  }
  onSpokenWord(word) {
    if (this.engine?.onSpokenWord) this.engine.onSpokenWord(word);
  }
  onSpeechEnd() {
    if (!this.engine) return;
    this.engine.stopSpeechWordSync?.();
    this.engine.setSpeaking(false);
  }
  setAudioLevel(amp) { if (this.engine) this.engine.setAudioLevel(amp); }

  setEmotion(emotion, intensity = 0.88) {
    if (this.engine) {
      this.engine.setEmotion(emotion, intensity, 10);
      this.updateBadges(emotion, this.engine.state);
    }
  }

  setGesture(gesture, dur = 3.8) {
    if (!this.engine) return;
    const cheshireIds = ['cheshire_wink', 'cheshire_peek', 'giggle', 'hair_flip', 'stretch', 'shy_blush', 'anime_surprise', 'look_around', 'sleepy_nod', 'spin_twirl', 'heart', 'peace_sign', 'cat_paw', 'yawn'];
    if (cheshireIds.includes(gesture)) this.engine.triggerCheshire(gesture);
    else this.engine.setState(gesture, dur);
  }

  setModel(modelFile) {
    const raw = String(modelFile || '').trim();
    const isSafe = /^[A-Za-z0-9._-]+\.(vrm|glb|gltf|fbx)$/i.test(raw) && !raw.includes('..');
    const clean = isSafe ? raw : 'ADITI-1.16.vrm';
    this.currentModel = clean;
    localStorage.setItem('aditi_vrm_model', clean);
    if (!this.engine) return;
    if (this.emotionBadge) this.emotionBadge.innerHTML = '<span class="badge-dot"></span><span>LOADING 0%</span>';
    this.engine.loadModel(`/aditi-assets/characters/${encodeURIComponent(clean)}`);
  }

  triggerCheshire(id = null) { if (this.engine) this.engine.triggerCheshire(id); }
  setWindStrength(v) { if (this.engine) this.engine.setWindStrength(v); }
  setOutlinesEnabled(on) { if (this.engine) this.engine.setOutlinesEnabled(on); }
  setProps(preset) { if (this.engine?.setPropPreset) this.engine.setPropPreset(preset); }
  setCoffeeMug(on) { if (this.engine?.setCoffeeMug) this.engine.setCoffeeMug(on); }

  updateBadges(emotion, gesture) {
    if (this.emotionBadge) {
      this.emotionBadge.className = `avatar-emotion-badge emotion-${emotion || 'happy'}`;
      this.emotionBadge.innerHTML = `<span class="badge-dot"></span><span>${String(emotion || 'happy').toUpperCase()}</span>`;
    }
    if (this.gestureBadge) {
      this.gestureBadge.innerHTML = `<span>${String(gesture || 'idle').replace(/_/g, ' ').toUpperCase()}</span>`;
    }
  }
}

window.aditiAvatar = new AditiVRMAvatar();
