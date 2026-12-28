/**
 * ADITI 4.0 — EmotionController
 * 10 expressive personality states linked to facial features, posture & mood decay.
 */
(function () {
  const PROFILES = {
    happy:     { eyeSmile: 0.72, browY: 0.2,  browAngle: 0.08,  mouthForm: 0.85, blush: 0.38, pupilScale: 1.06, aura: '#00e5ff' },
    excited:   { eyeSmile: 0.55, browY: 0.45, browAngle: 0.16,  mouthForm: 0.95, blush: 0.52, pupilScale: 1.15, aura: '#facc15' },
    curious:   { eyeSmile: 0.12, browY: 0.32, browAngle: 0.22,  mouthForm: 0.28, blush: 0.12, pupilScale: 1.08, aura: '#38bdf8' },
    sleepy:    { eyeSmile: 0.15, browY: -0.2, browAngle: -0.1,  mouthForm: 0.05, blush: 0.18, pupilScale: 0.92, aura: '#818cf8' },
    relaxed:   { eyeSmile: 0.48, browY: 0.05, browAngle: -0.05, mouthForm: 0.55, blush: 0.22, pupilScale: 1.0,  aura: '#34d399' },
    confused:  { eyeSmile: 0.0,  browY: 0.15, browAngle: -0.25, mouthForm: -0.15,blush: 0.1,  pupilScale: 0.96, aura: '#fbbf24' },
    surprised: { eyeSmile: 0.0,  browY: 0.58, browAngle: 0.28,  mouthForm: 0.05, blush: 0.24, pupilScale: 1.12, aura: '#fb923c' },
    sad:       { eyeSmile: -0.1, browY: -0.25,browAngle: -0.35, mouthForm: -0.35,blush: 0.08, pupilScale: 0.95, aura: '#94a3b8' },
    playful:   { eyeSmile: 0.65, browY: 0.28, browAngle: 0.14,  mouthForm: 0.78, blush: 0.46, pupilScale: 1.08, aura: '#f472b6' },
    focused:   { eyeSmile: 0.04, browY: -0.12,browAngle: -0.16, mouthForm: 0.18, blush: 0.06, pupilScale: 0.98, aura: '#a855f7' }
  };

  class EmotionController {
    constructor() {
      this.emotion = 'relaxed';
      this.intensity = 0.8;
      this.decayTimer = 0;
      this.current = { ...PROFILES.relaxed };
      this.target = { ...PROFILES.relaxed };
    }

    setEmotion(name, intensity = 0.85, holdSeconds = 12) {
      const key = PROFILES[name] ? name : 'relaxed';
      this.emotion = key;
      this.intensity = Math.max(0.3, Math.min(1.0, intensity));
      this.decayTimer = holdSeconds;
      const p = PROFILES[key];
      this.target = { ...p };
    }

    update(dt) {
      if (this.decayTimer > 0) {
        this.decayTimer -= dt;
        if (this.decayTimer <= 0 && this.emotion !== 'relaxed') {
          this.setEmotion('relaxed', 0.7, 0);
        }
      }
      const speed = Math.min(1, dt * 6.5);
      for (const k of Object.keys(this.current)) {
        if (typeof this.current[k] === 'number') {
          this.current[k] += (this.target[k] - this.current[k]) * speed;
        } else {
          this.current[k] = this.target[k];
        }
      }
    }

    getParams() {
      return this.current;
    }

    getEmotion() {
      return this.emotion;
    }
  }

  window.EmotionController = EmotionController;
})();
