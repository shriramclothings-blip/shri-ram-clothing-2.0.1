/**
 * ADITI 5.0 — VoiceController & LipSyncController
 * Independent voice output per companion with ElevenLabs proxy fallback to distinct local
 * Web Speech API voices (male/female pitch/rate selection), ensuring only the intended
 * companion speaks at a time and driving live audio/lip-sync callbacks cleanly.
 */

export class CompanionVoiceController {
  constructor({ onSpeakingChange = () => {}, onLevel = () => {} } = {}) {
    this.onSpeakingChange = onSpeakingChange;
    this.onLevel = onLevel;
    this.muted = false;
    this.activeSpeakerId = null;
    this._currentAudio = null;
    this._levelTimer = null;
    this._speakToken = 0;
    this._voices = [];

    if (typeof window !== 'undefined' && window.speechSynthesis) {
      this._loadVoices();
      window.speechSynthesis.onvoiceschanged = () => this._loadVoices();
    }
  }

  _loadVoices() {
    try {
      this._voices = window.speechSynthesis.getVoices() || [];
    } catch (e) {
      this._voices = [];
    }
  }

  _pickLocalVoice(gender = 'female') {
    if (!this._voices.length) this._loadVoices();
    const en = this._voices.filter((v) => /en/i.test(v.lang));
    const pool = en.length ? en : this._voices;
    if (!pool.length) return null;

    if (gender === 'male') {
      const m = pool.find((v) => /prabhat|ravi|madhur|david|mark|george|daniel|ryan|guy|male|alex|thomas/i.test(v.name));
      return m || pool[0];
    }
    const f = pool.find((v) => /neerja|heera|raveena|priya|kavya|veena|lekha|swara|dhwani/i.test(v.name))
      || pool.find((v) => /en-in|hi-in/i.test(v.lang) && !/ravi|prabhat|madhur|male/i.test(v.name))
      || pool.find((v) => /zira|aria|jenny|sonia|samantha|hazel|female|eva|maya|karen/i.test(v.name));
    return f || pool[Math.min(1, pool.length - 1)];
  }

  stop() {
    this._speakToken++;
    clearInterval(this._levelTimer);
    this._levelTimer = null;
    if (this._currentAudio) {
      try {
        this._currentAudio.pause();
        this._currentAudio.src = '';
      } catch (e) {}
      this._currentAudio = null;
    }
    if (typeof window !== 'undefined' && window.speechSynthesis) {
      try { window.speechSynthesis.cancel(); } catch (e) {}
    }
    if (this.activeSpeakerId) {
      this.onSpeakingChange(this.activeSpeakerId, false, '');
      this.onLevel(this.activeSpeakerId, 0);
      this.activeSpeakerId = null;
    }
  }

  async speak(companionId, text, voiceCfg = {}, emotion = 'relaxation') {
    const clean = String(text || '').replace(/[*_#`]/g, '').trim();
    if (!clean) return;
    this.stop();
    const token = ++this._speakToken;
    this.activeSpeakerId = companionId;
    this.onSpeakingChange(companionId, true, clean);

    if (this.muted) {
      // Simulate silent timed subtitle lip-sync so animations still match reading pace
      const durMs = Math.max(1600, Math.min(7000, clean.length * 55));
      this._startPulseLipSync(companionId, token);
      await new Promise((r) => setTimeout(r, durMs));
      if (token === this._speakToken) this.stop();
      return;
    }

    const engine = voiceCfg.engine || localStorage.getItem('aditi_tts_engine') || 'free_indian';
    if (engine === 'free_indian' || engine === 'google' || engine === 'elevenlabs') {
      try {
        const res = await fetch('/api/tts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: clean, voice_id: voiceCfg.voiceId || undefined, emotion }),
        });
        if (token !== this._speakToken) return;
        const ct = res.headers.get('content-type') || '';
        if (res.ok && ct.includes('audio')) {
          const blob = await res.blob();
          const url = URL.createObjectURL(blob);
          const audio = new Audio(url);
          this._currentAudio = audio;
          this._startPulseLipSync(companionId, token);
          await new Promise((resolve) => {
            audio.onended = resolve;
            audio.onerror = resolve;
            audio.play().catch(resolve);
          });
          URL.revokeObjectURL(url);
          if (token === this._speakToken) this.stop();
          return;
        }
      } catch (e) {}
    }

    // Distinct local Web Speech fallback (0ms latency, zero API cost)
    await new Promise((resolve) => {
      if (typeof window === 'undefined' || !window.speechSynthesis) {
        setTimeout(resolve, 1800);
        return;
      }
      const utter = new SpeechSynthesisUtterance(clean);
      const chosen = this._pickLocalVoice(voiceCfg.gender || 'female');
      if (chosen) utter.voice = chosen;
      const pros = voiceCfg.prosody || {};
      const basePitch = Number(voiceCfg.pitch) || (voiceCfg.gender === 'male' ? 0.9 : 1.12);
      const baseRate = Number(voiceCfg.rate) || 1.0;
      utter.pitch = Math.max(0.65, Math.min(1.5, basePitch * (pros.webSpeechPitch || 1.0)));
      utter.rate = Math.max(0.75, Math.min(1.4, baseRate * (pros.webSpeechRate || 1.0)));
      utter.onend = () => resolve();
      utter.onerror = () => resolve();
      this._startPulseLipSync(companionId, token);
      try {
        window.speechSynthesis.speak(utter);
      } catch (e) {
        resolve();
      }
    });

    if (token === this._speakToken) this.stop();
  }

  _startPulseLipSync(companionId, token) {
    clearInterval(this._levelTimer);
    let t = 0;
    this._levelTimer = setInterval(() => {
      if (token !== this._speakToken) {
        clearInterval(this._levelTimer);
        return;
      }
      t += 0.25;
      const amp = Math.max(0.08, Math.min(1, 0.45 + Math.sin(t * 5.2) * 0.35 + Math.cos(t * 9.7) * 0.2));
      this.onLevel(companionId, amp);
    }, 65);
  }
}
