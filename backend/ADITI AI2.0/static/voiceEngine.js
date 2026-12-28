/**
 * ADITI AI 4.0 — Real-Time Hands-Free VoiceEngine
 *
 * Completely redesigned continuous listening & voice output architecture:
 * 1. Continuous 16kHz Mono PCM ring-buffer (NO flaky MediaRecorder start/stop!)
 * 2. 450ms Pre-Roll buffer — NEVER clips the first syllable of a command
 * 3. Runs on Web Audio clock (onaudioprocess) — works even when minimized/unfocused!
 * 4. Strict FSM with generation/turn IDs — zero stale timer or feedback-loop bugs
 * 5. Valid 16-bit PCM WAV encoder for faster & cleaner Groq Whisper STT
 * 6. Bulletproof dual TTS queue (local-voice-safe + 70ms post-cancel gap + GC guard + keep-alive)
 * 7. Post-TTS acoustic echo cooldown (420ms) + instant barge-in cancel
 */

(function () {
  const TARGET_SAMPLE_RATE = 16000;
  const PRE_ROLL_MS = 560;
  const CALIBRATION_MS = 450;
  const MIN_SPEECH_MS = 280;
  const SILENCE_END_MS = 1150;
  const MAX_UTTERANCE_MS = 15000;
  const COOLDOWN_MS = 480;
  const PROCESSING_TIMEOUT_MS = 18000;

  // Downsample Float32 PCM cleanly to 16kHz
  function downsampleBuffer(buffer, inputRate, outputRate) {
    if (outputRate >= inputRate) return buffer;
    const ratio = inputRate / outputRate;
    const newLen = Math.round(buffer.length / ratio);
    const out = new Float32Array(newLen);
    let offsetResult = 0;
    let offsetBuffer = 0;
    while (offsetResult < out.length) {
      const nextOffset = Math.round((offsetResult + 1) * ratio);
      let accum = 0;
      let count = 0;
      for (let i = offsetBuffer; i < nextOffset && i < buffer.length; i++) {
        accum += buffer[i];
        count++;
      }
      out[offsetResult] = count > 0 ? accum / count : 0;
      offsetResult++;
      offsetBuffer = nextOffset;
    }
    return out;
  }

  // Encode Float32 [-1..1] mono PCM into a standard 16-bit PCM WAV Blob
  function encodeWavBase64(samples, sampleRate) {
    const buffer = new ArrayBuffer(44 + samples.length * 2);
    const view = new DataView(buffer);

    const writeStr = (offset, str) => {
      for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
    };

    writeStr(0, 'RIFF');
    view.setUint32(4, 36 + samples.length * 2, true);
    writeStr(8, 'WAVE');
    writeStr(12, 'fmt ');
    view.setUint32(16, 16, true);          // PCM chunk size
    view.setUint16(20, 1, true);           // Linear PCM
    view.setUint16(22, 1, true);           // Mono
    view.setUint32(24, sampleRate, true);  // Sample rate
    view.setUint32(28, sampleRate * 2, true); // Byte rate
    view.setUint16(32, 2, true);           // Block align
    view.setUint16(34, 16, true);          // Bits per sample
    writeStr(36, 'data');
    view.setUint32(40, samples.length * 2, true);

    // Gentle peak normalization ONLY when real speech is present (never amplifies quiet room hiss into hallucinations!)
    let maxAbs = 0;
    for (let i = 0; i < samples.length; i++) {
      const a = Math.abs(samples[i]);
      if (a > maxAbs) maxAbs = a;
    }
    const gain = maxAbs >= 0.018 && maxAbs < 0.42 ? Math.min(3.2, 0.68 / maxAbs) : 1.0;

    let offset = 44;
    for (let i = 0; i < samples.length; i++, offset += 2) {
      const s = Math.max(-1, Math.min(1, samples[i] * gain));
      view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    }

    // Fast chunked base64 conversion
    const bytes = new Uint8Array(buffer);
    let binary = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(binary);
  }

  function splitIntoSentences(text) {
    const clean = (text || '').replace(/[*#_`~]/g, '').replace(/\s+/g, ' ').trim();
    if (!clean) return [];
    // Split on sentence boundaries keeping short snappy spoken chunks
    const parts = clean.match(/[^.!?]+[.!?]*/g) || [clean];
    const merged = [];
    let buf = '';
    for (const p of parts) {
      const s = p.trim();
      if (!s) continue;
      if ((buf + ' ' + s).trim().length <= 160) {
        buf = (buf + ' ' + s).trim();
      } else {
        if (buf) merged.push(buf);
        buf = s;
      }
    }
    if (buf) merged.push(buf);
    return merged;
  }

  class AditiVoiceEngine {
    constructor(opts = {}) {
      this.onStateChange = opts.onStateChange || (() => {});
      this.onLevel = opts.onLevel || (() => {});
      this.onUtterance = opts.onUtterance || (() => {});
      this.onSpeechStart = opts.onSpeechStart || (() => {});
      this.onSpeechEnd = opts.onSpeechEnd || (() => {});
      this.onCancelTurn = opts.onCancelTurn || (() => {});
      this.onError = opts.onError || (() => {});

      this.continuous = opts.continuous !== false;
      this.ttsEngine = opts.ttsEngine || 'local';
      this.sensitivity = Number(opts.sensitivity) || 5; // 1 (strict) .. 10 (sensitive)

      // Strict FSM state
      // 'OFF' | 'CALIBRATING' | 'LISTENING' | 'SPEECH' | 'PROCESSING' | 'SPEAKING' | 'COOLDOWN' | 'MUTED'
      this.state = 'OFF';
      this.activeTurnId = 0;
      this.speechGen = 0;

      // Web Audio Capture
      this.micStream = null;
      this.audioCtx = null;
      this.sourceNode = null;
      this.processorNode = null;
      this.silentGain = null;
      this.isMicReady = false;

      // Adaptive VAD & Ring Buffer (16kHz mono Float32 chunks)
      this.noiseRms = 0.008;
      this.calibrationSamples = [];
      this.calibrationStartMs = 0;
      this.preRollChunks = [];
      this.preRollSamples = 0;
      this.maxPreRollSamples = Math.round((PRE_ROLL_MS / 1000) * TARGET_SAMPLE_RATE);

      this.utteranceChunks = [];
      this.utteranceSamples = 0;
      this.speechStartMs = 0;
      this.lastVoiceMs = 0;
      this.voicedFrames = 0;

      // Timers (all explicitly cancelled on state transition!)
      this._cooldownTimer = null;
      this._processingTimer = null;
      this._ttsDelayTimer = null;
      this._ttsKeepAlive = null;
      this._ttsWatchdog = null;

      // Active TTS refs (prevent GC bug in Chromium!)
      this._activeUtterance = null;
      this._activeAudio = null;
      this._activeAbort = null;
      this._selectedVoice = null;

      this._initVoices();
    }

    _initVoices() {
      if (!('speechSynthesis' in window)) return;
      const pick = () => {
        const voices = window.speechSynthesis.getVoices() || [];
        // Prefer Indian female voices first, then local natural female voices so Electron never fails!
        const local = voices.filter((v) => v.localService);
        const pool = local.length ? local : voices;
        this._selectedVoice =
          pool.find((v) => /neerja|heera|raveena|priya|kavya|veena|lekha|swara|dhwani/i.test(v.name)) ||
          pool.find((v) => /en-in|hi-in/i.test(v.lang) && !/ravi|prabhat|madhur|hemant|male/i.test(v.name)) ||
          pool.find((v) => /natural|aria|jenny|zira|samantha|hazel|susan|female/i.test(v.name)) ||
          pool.find((v) => v.lang && v.lang.toLowerCase().startsWith('en')) ||
          pool[0] ||
          null;
      };
      pick();
      window.speechSynthesis.onvoiceschanged = pick;
    }

    _clearTimers() {
      if (this._cooldownTimer) { clearTimeout(this._cooldownTimer); this._cooldownTimer = null; }
      if (this._processingTimer) { clearTimeout(this._processingTimer); this._processingTimer = null; }
      if (this._ttsDelayTimer) { clearTimeout(this._ttsDelayTimer); this._ttsDelayTimer = null; }
      if (this._ttsKeepAlive) { clearInterval(this._ttsKeepAlive); this._ttsKeepAlive = null; }
      if (this._ttsWatchdog) { clearTimeout(this._ttsWatchdog); this._ttsWatchdog = null; }
    }

    _setState(next, label = null) {
      this.state = next;
      const uiMap = {
        OFF: ['muted', 'MIC OFF'],
        CALIBRATING: ['thinking', 'CALIBRATING MIC...'],
        LISTENING: ['listening', 'LISTENING'],
        SPEECH: ['recording', 'HEARING YOU...'],
        PROCESSING: ['thinking', 'THINKING...'],
        SPEAKING: ['speaking', 'SPEAKING'],
        COOLDOWN: ['listening', 'READY'],
        MUTED: ['muted', 'MIC PAUSED']
      };
      const [cls, defaultLabel] = uiMap[next] || ['muted', next];
      this.onStateChange(next, cls, label || defaultLabel);
    }

    setContinuous(enabled) {
      this.continuous = Boolean(enabled);
      if (!this.isMicReady) return;
      if (this.continuous && (this.state === 'MUTED' || this.state === 'OFF')) {
        this._resetUtterance();
        this._setState('LISTENING');
      } else if (!this.continuous && (this.state === 'LISTENING' || this.state === 'SPEECH')) {
        this._resetUtterance();
        this._setState('MUTED');
      }
    }

    setSensitivity(val) {
      this.sensitivity = Math.max(1, Math.min(10, Number(val) || 5));
    }

    setTtsEngine(engine) {
      const allowed = new Set(['free_indian', 'local', 'google', 'elevenlabs']);
      this.ttsEngine = allowed.has(engine) ? engine : 'free_indian';
    }

    async startMic() {
      this.stopMic();

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        this._setState('OFF', 'NO MIC API');
        this.onError('Microphone API unavailable in this window.');
        return false;
      }

      try {
        // Try full echo-cancellation pipeline first; fall back cleanly if driver rejects constraints
        try {
          this.micStream = await navigator.mediaDevices.getUserMedia({
            audio: {
              echoCancellation: true,
              noiseSuppression: true,
              autoGainControl: true,
              channelCount: 1
            }
          });
        } catch (_e1) {
          this.micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
        }

        // Handle unplugged mic / revoked track gracefully
        const track = this.micStream.getAudioTracks()[0];
        if (track) {
          track.onended = () => {
            this.isMicReady = false;
            this._setState('OFF', 'MIC DISCONNECTED');
            this.onError('Microphone was disconnected.');
          };
        }

        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        this.audioCtx = new AudioCtx();
        if (this.audioCtx.state === 'suspended') {
          await this.audioCtx.resume();
        }

        this.sourceNode = this.audioCtx.createMediaStreamSource(this.micStream);
        // 4096 buffer (~85ms @ 48kHz) — low CPU, rock-solid in background/minimized Electron!
        this.processorNode = this.audioCtx.createScriptProcessor(4096, 1, 1);
        this.silentGain = this.audioCtx.createGain();
        this.silentGain.gain.value = 0;

        this.processorNode.onaudioprocess = (event) => this._handleAudioFrame(event);

        this.sourceNode.connect(this.processorNode);
        this.processorNode.connect(this.silentGain);
        this.silentGain.connect(this.audioCtx.destination);

        this.isMicReady = true;
        this._resetUtterance();

        // Start 420ms ambient noise calibration
        this.calibrationSamples = [];
        this.calibrationStartMs = performance.now();
        this._setState('CALIBRATING');
        return true;
      } catch (err) {
        this.isMicReady = false;
        this._setState('OFF', 'MIC BLOCKED');
        this.onError(err?.name || err?.message || 'Microphone access denied');
        return false;
      }
    }

    stopMic() {
      this._clearTimers();
      this.stopSpeaking();
      this.isMicReady = false;

      if (this.processorNode) {
        try { this.processorNode.onaudioprocess = null; this.processorNode.disconnect(); } catch (e) {}
        this.processorNode = null;
      }
      if (this.sourceNode) {
        try { this.sourceNode.disconnect(); } catch (e) {}
        this.sourceNode = null;
      }
      if (this.silentGain) {
        try { this.silentGain.disconnect(); } catch (e) {}
        this.silentGain = null;
      }
      if (this.audioCtx) {
        try { this.audioCtx.close(); } catch (e) {}
        this.audioCtx = null;
      }
      if (this.micStream) {
        this.micStream.getTracks().forEach((t) => t.stop());
        this.micStream = null;
      }
      this._resetUtterance();
      this._setState('OFF');
    }

    ensureResumed() {
      if (this.audioCtx && this.audioCtx.state === 'suspended') {
        this.audioCtx.resume().catch(() => {});
      }
    }

    _resetUtterance() {
      this.utteranceChunks = [];
      this.utteranceSamples = 0;
      this.voicedFrames = 0;
      this.speechStartMs = 0;
      this.lastVoiceMs = 0;
    }

    _pushPreRoll(pcm16k) {
      this.preRollChunks.push(pcm16k);
      this.preRollSamples += pcm16k.length;
      while (this.preRollSamples > this.maxPreRollSamples && this.preRollChunks.length > 1) {
        const dropped = this.preRollChunks.shift();
        this.preRollSamples -= dropped.length;
      }
    }

    _handleAudioFrame(event) {
      if (!this.isMicReady) return;
      const input = event.inputBuffer.getChannelData(0);
      const inRate = event.inputBuffer.sampleRate || 48000;
      const pcm = downsampleBuffer(input, inRate, TARGET_SAMPLE_RATE);

      // Compute RMS energy & zero-crossing rate (speech signature)
      let sumSq = 0;
      let peak = 0;
      let zc = 0;
      for (let i = 0; i < pcm.length; i++) {
        const s = pcm[i];
        sumSq += s * s;
        const a = Math.abs(s);
        if (a > peak) peak = a;
        if (i > 0 && ((s >= 0 && pcm[i - 1] < 0) || (s < 0 && pcm[i - 1] >= 0))) zc++;
      }
      const rms = Math.sqrt(sumSq / pcm.length);
      const zcr = zc / pcm.length;

      // Dynamic thresholds mapped cleanly from sensitivity 1..10 (tuned for laptop & headset mics)
      const startMult = 3.8 - this.sensitivity * 0.22; // ~3.58 (strict) -> ~1.6 (sensitive)
      const minFloor = 0.0065 + (10 - this.sensitivity) * 0.0012;
      const startThreshold = Math.max(minFloor, this.noiseRms * startMult);
      const keepThreshold = Math.max(minFloor * 0.62, this.noiseRms * (startMult * 0.62));

      // Report live meter to UI
      const normLevel = Math.min(1, rms / Math.max(0.06, startThreshold * 2.8));
      this.onLevel(normLevel, rms, this.noiseRms, this.state === 'SPEECH');

      const now = performance.now();

      // 1. Startup ambient calibration (420ms)
      if (this.state === 'CALIBRATING') {
        this.calibrationSamples.push(rms);
        this._pushPreRoll(pcm);
        if (now - this.calibrationStartMs >= CALIBRATION_MS) {
          // Median RMS avoids initial click skew
          const sorted = this.calibrationSamples.slice().sort((a, b) => a - b);
          const median = sorted[Math.floor(sorted.length / 2)] || 0.006;
          this.noiseRms = Math.max(0.0025, Math.min(0.024, median));
          this._setState(this.continuous ? 'LISTENING' : 'MUTED');
        }
        return;
      }

      // Ignore microphone completely while thinking, speaking, cooling down, or muted
      if (!this.continuous || this.state === 'MUTED' || this.state === 'PROCESSING' || this.state === 'SPEAKING' || this.state === 'COOLDOWN') {
        this.preRollChunks = [];
        this.preRollSamples = 0;
        return;
      }

      // Speech likeness guard: wide safe band so low-register & bright USB mics are never dropped
      const isVoiceLike = zcr > 0.005 && zcr < 0.58;

      // 2. Idle LISTENING — maintain pre-roll ring buffer & asymmetric noise floor
      if (this.state === 'LISTENING') {
        this._pushPreRoll(pcm);

        if (rms > startThreshold && isVoiceLike) {
          this.voicedFrames++;
          // Require 2 consecutive voiced frames (or clear direct speech) to prevent desk-click hallucinations
          if (this.voicedFrames >= 2 || rms > startThreshold * 1.6) {
            this.utteranceChunks = this.preRollChunks.slice();
            this.utteranceSamples = this.preRollSamples;
            this.preRollChunks = [];
            this.preRollSamples = 0;
            this.speechStartMs = now;
            this.lastVoiceMs = now;
            this._setState('SPEECH');
          }
        } else {
          this.voicedFrames = 0;
          // Asymmetric noise-floor adaptation: drop quickly, rise very slowly
          if (rms < this.noiseRms) {
            this.noiseRms = this.noiseRms * 0.88 + rms * 0.12;
          } else if (rms < startThreshold * 0.9) {
            this.noiseRms = this.noiseRms * 0.985 + rms * 0.015;
          }
          this.noiseRms = Math.max(0.003, Math.min(0.045, this.noiseRms));
        }
        return;
      }

      // 3. Active SPEECH — accumulate PCM until silence endpoint or max cap
      if (this.state === 'SPEECH') {
        this.utteranceChunks.push(pcm);
        this.utteranceSamples += pcm.length;

        if (rms > keepThreshold) {
          this.lastVoiceMs = now;
        }

        const totalMs = now - this.speechStartMs;
        const silentMs = now - this.lastVoiceMs;

        if (totalMs >= MAX_UTTERANCE_MS || silentMs >= SILENCE_END_MS) {
          const voicedMs = this.lastVoiceMs - this.speechStartMs + 85;
          if (voicedMs < MIN_SPEECH_MS && totalMs < MAX_UTTERANCE_MS) {
            // Too brief (tap/bump) — silently discard & resume listening
            this._resetUtterance();
            this._setState('LISTENING');
            return;
          }
          this._commitUtterance();
        }
      }
    }

    finishCurrentUtterance() {
      if (this.state === 'SPEECH' && this.utteranceSamples > 0) {
        this._commitUtterance();
        return true;
      }
      return false;
    }

    _commitUtterance() {
      if (!this.utteranceChunks.length) {
        this._resetUtterance();
        this._setState(this.continuous ? 'LISTENING' : 'MUTED');
        return;
      }

      // Merge Float32 PCM chunks into one clean 16kHz buffer
      const merged = new Float32Array(this.utteranceSamples);
      let off = 0;
      for (const c of this.utteranceChunks) {
        merged.set(c, off);
        off += c.length;
      }
      this._resetUtterance();

      const wavB64 = encodeWavBase64(merged, TARGET_SAMPLE_RATE);
      const turnId = this.beginTurn('TRANSCRIBING...');
      this.onUtterance(wavB64, 'wav', turnId);
    }

    /**
     * Begin a new processing turn (voice or text). Invalidates any older timers/responses!
     */
    beginTurn(label = 'THINKING...') {
      this._clearTimers();
      this.stopSpeaking(false);
      this._resetUtterance();
      const turnId = ++this.activeTurnId;
      this._setState('PROCESSING', label);

      this._processingTimer = setTimeout(() => {
        if (this.activeTurnId === turnId && this.state === 'PROCESSING') {
          this.enterCooldown(180);
        }
      }, PROCESSING_TIMEOUT_MS);

      return turnId;
    }

    /**
     * Check if a server response matches the latest active turn (prevents stale overwrite!)
     */
    isTurnCurrent(turnId) {
      if (turnId === undefined || turnId === null) return true;
      return Number(turnId) === this.activeTurnId;
    }

    setProcessingLabel(label, turnId) {
      if (!this.isTurnCurrent(turnId)) return;
      if (this.state === 'PROCESSING') this._setState('PROCESSING', label);
    }

    cancelAll() {
      this._clearTimers();
      this.activeTurnId++;
      this.speechGen++;
      this.stopSpeaking(false);
      this._resetUtterance();
      this.onCancelTurn();
      this.enterCooldown(220);
    }

    enterCooldown(ms = COOLDOWN_MS, hintLabel = null) {
      this._clearTimers();
      this._resetUtterance();
      this.preRollChunks = [];
      this.preRollSamples = 0;

      if (!this.isMicReady) {
        this._setState('OFF');
        return;
      }
      if (!this.continuous) {
        this._setState('MUTED');
        return;
      }
      this._setState('COOLDOWN', hintLabel || 'READY');
      const gen = this.speechGen;
      this._cooldownTimer = setTimeout(() => {
        this._cooldownTimer = null;
        if (this.speechGen !== gen) return;
        if (this.state === 'COOLDOWN') {
          this._setState(this.continuous && this.isMicReady ? 'LISTENING' : 'MUTED');
        }
      }, ms);
    }

    stopSpeaking(notify = true) {
      this.speechGen++;
      if (this._ttsDelayTimer) { clearTimeout(this._ttsDelayTimer); this._ttsDelayTimer = null; }
      if (this._ttsKeepAlive) { clearInterval(this._ttsKeepAlive); this._ttsKeepAlive = null; }
      if (this._ttsWatchdog) { clearTimeout(this._ttsWatchdog); this._ttsWatchdog = null; }

      if (this._activeAbort) {
        try { this._activeAbort.abort(); } catch (e) {}
        this._activeAbort = null;
      }
      if (this._activeAudio) {
        try {
          this._activeAudio.onended = null;
          this._activeAudio.onerror = null;
          this._activeAudio.pause();
          this._activeAudio.src = '';
        } catch (e) {}
        this._activeAudio = null;
      }
      if ('speechSynthesis' in window) {
        try { window.speechSynthesis.cancel(); } catch (e) {}
      }
      this._activeUtterance = null;
      if (notify) this.onSpeechEnd();
    }

    /**
     * Hands-free Voice Output: plays ElevenLabs HD (with abort/fallback) or sentence-queued local TTS.
     * Automatically drains acoustic echo and returns to LISTENING cleanly when done!
     */
    async speak(text, turnId = null, opts = {}) {
      if (turnId !== null && !this.isTurnCurrent(turnId)) return;

      this._clearTimers();
      this.stopSpeaking(false);
      this._resetUtterance();

      const cleanText = (text || '').replace(/[*#_`~]/g, '').trim();
      if (!cleanText) {
        this.enterCooldown(200);
        return;
      }

      const myGen = this.speechGen;
      const emotion = opts.emotion || 'relaxation';
      const prosody = opts.prosody || null;
      this._setState('SPEAKING');
      this.onSpeechStart(cleanText);

      // 1. Server Voice Engine (Free Indian Neural / ElevenLabs HD / Google Gemini TTS via /api/tts)
      if (this.ttsEngine === 'free_indian' || this.ttsEngine === 'elevenlabs' || this.ttsEngine === 'google') {
        const controller = new AbortController();
        this._activeAbort = controller;
        const abortTimer = setTimeout(() => controller.abort(), 7000);
        try {
          const res = await fetch('/api/tts', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ text: cleanText, emotion }),
            signal: controller.signal
          });
          clearTimeout(abortTimer);
          if (this.speechGen !== myGen) return;

          const ct = res.headers.get('content-type') || '';
          if (ct.includes('audio/')) {
            const blob = await res.blob();
            if (this.speechGen !== myGen) return;
            const url = URL.createObjectURL(blob);
            const audio = new Audio(url);
            this._activeAudio = audio;
            this._activeAbort = null;

            const done = () => {
              URL.revokeObjectURL(url);
              if (this._activeAudio === audio) this._activeAudio = null;
              if (this.speechGen === myGen) {
                this.onSpeechEnd();
                this.enterCooldown(COOLDOWN_MS);
              }
            };
            audio.onended = done;
            audio.onerror = () => {
              URL.revokeObjectURL(url);
              this._activeAudio = null;
              if (this.speechGen === myGen) this._speakLocalSentences(cleanText, myGen, prosody);
            };
            this._ttsWatchdog = setTimeout(done, Math.max(5000, cleanText.length * 100 + 4000));
            if (window.aditiAvatar?.onSpeechAudioStart) {
              window.aditiAvatar.onSpeechAudioStart(audio, cleanText);
            }
            await audio.play();
            return;
          }
        } catch (_e) {
          clearTimeout(abortTimer);
          this._activeAbort = null;
          if (this.speechGen !== myGen) return;
        }
      }

      // 2. Bulletproof Local Sentence Queue (70ms post-cancel gap avoids Windows Electron silent drop!)
      this._ttsDelayTimer = setTimeout(() => {
        this._ttsDelayTimer = null;
        if (this.speechGen !== myGen) return;
        this._speakLocalSentences(cleanText, myGen, prosody);
      }, 70);
    }

    _speakLocalSentences(fullText, myGen, prosody = null) {
      if (!('speechSynthesis' in window)) {
        this.onSpeechEnd();
        this.enterCooldown(400);
        return;
      }

      const sentences = splitIntoSentences(fullText);
      if (!sentences.length) {
        this.onSpeechEnd();
        this.enterCooldown(200);
        return;
      }

      // Chromium auto-pause workaround: gently pulse resume() while speaking
      this._ttsKeepAlive = setInterval(() => {
        if (this.speechGen !== myGen) {
          clearInterval(this._ttsKeepAlive);
          this._ttsKeepAlive = null;
          return;
        }
        try {
          if (window.speechSynthesis.paused) window.speechSynthesis.resume();
        } catch (e) {}
      }, 5000);

      let idx = 0;
      const playNext = () => {
        if (this.speechGen !== myGen) return;
        if (idx >= sentences.length) {
          this._activeUtterance = null;
          if (this._ttsKeepAlive) { clearInterval(this._ttsKeepAlive); this._ttsKeepAlive = null; }
          if (this._ttsWatchdog) { clearTimeout(this._ttsWatchdog); this._ttsWatchdog = null; }
          this.onSpeechEnd();
          this.enterCooldown(COOLDOWN_MS);
          return;
        }

        const chunk = sentences[idx++];
        const utt = new SpeechSynthesisUtterance(chunk);
        const pPitch = prosody?.webSpeechPitch || 1.0;
        const pRate = prosody?.webSpeechRate || 1.0;
        if (this._voiceGender === 'male') {
          const allV = window.speechSynthesis.getVoices ? window.speechSynthesis.getVoices() : [];
          const mv = allV.find((v) => /en/i.test(v.lang) && /david|mark|george|daniel|ryan|guy|male|alex|thomas/i.test(v.name));
          if (mv) utt.voice = mv;
          else if (this._selectedVoice) utt.voice = this._selectedVoice;
          utt.pitch = Math.max(0.65, Math.min(1.4, 0.88 * pPitch));
        } else {
          if (this._selectedVoice) utt.voice = this._selectedVoice;
          utt.pitch = Math.max(0.75, Math.min(1.45, 1.06 * pPitch));
        }
        utt.rate = Math.max(0.72, Math.min(1.4, 1.04 * pRate));
        this._activeUtterance = utt; // GC protection!

        let finished = false;
        const nextOnce = () => {
          if (finished) return;
          finished = true;
          if (this._ttsWatchdog) { clearTimeout(this._ttsWatchdog); this._ttsWatchdog = null; }
          playNext();
        };

        utt.onend = nextOnce;
        utt.onerror = nextOnce;
        utt.onboundary = (ev) => {
          if (ev.name === 'word') {
            const wordMatch = chunk.slice(ev.charIndex).match(/^[\w'.,!?;:\-]+/);
            const spokenWord = wordMatch ? wordMatch[0] : chunk.substr(ev.charIndex, 8);
            if (window.aditiAvatar?.onSpokenWord) {
              window.aditiAvatar.onSpokenWord(spokenWord);
            } else if (window.aditiAvatar?.animationController) {
              window.aditiAvatar.animationController.estimatePhonemeFromWord(spokenWord.toLowerCase());
            }
          }
        };

        if (window.aditiAvatar && idx === 1) {
          window.aditiAvatar.onSpeechStart(utt, fullText);
        }

        // Per-sentence safety watchdog so missing onend NEVER freezes listening!
        this._ttsWatchdog = setTimeout(nextOnce, Math.max(3800, chunk.length * 105 + 2500));

        try {
          window.speechSynthesis.speak(utt);
        } catch (_e) {
          nextOnce();
        }
      };

      playNext();
    }
  }

  window.AditiVoiceEngine = AditiVoiceEngine;
})();
