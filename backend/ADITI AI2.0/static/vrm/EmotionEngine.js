/**
 * ADITI AI 4.3 — Modular Continuous Emotion & Personality Engine
 *
 * Features:
 * - 13 nuanced emotions mapped to VRM 1.0 blendshape mixes + posture/gaze hints
 * - Continuous 5D Mood Vector: valence, arousal, affection, energy, patience
 * - Organic mood decay toward a warm, cheerful baseline
 * - Body-part touch personality reactions (headpat bliss, cheek poke blush,
 *   tickle giggle, hair flip, shoulder tap, rapid-poke tsundere pout!)
 * - Clean multi-layer expression mixer (emotion + blink/wink + lip-sync vowels)
 */

export const EMOTION_PROFILES = {
  neutral:              { happy: 0.14, angry: 0.0,  sad: 0.0,  relaxed: 0.18, surprised: 0.0,  label: 'CALM' },
  happy:                { happy: 0.85, angry: 0.0,  sad: 0.0,  relaxed: 0.15, surprised: 0.0,  label: 'HAPPY' },
  happiness:            { happy: 0.85, angry: 0.0,  sad: 0.0,  relaxed: 0.15, surprised: 0.0,  label: 'HAPPY' },
  affectionate:         { happy: 0.62, angry: 0.0,  sad: 0.0,  relaxed: 0.58, surprised: 0.0,  label: 'AFFECTIONATE' },
  affection:            { happy: 0.62, angry: 0.0,  sad: 0.0,  relaxed: 0.58, surprised: 0.0,  label: 'AFFECTIONATE' },
  excited:              { happy: 1.0,  angry: 0.0,  sad: 0.0,  relaxed: 0.0,  surprised: 0.32, label: 'EXCITED' },
  excitement:           { happy: 1.0,  angry: 0.0,  sad: 0.0,  relaxed: 0.0,  surprised: 0.32, label: 'EXCITED' },
  playful:              { happy: 0.78, angry: 0.0,  sad: 0.0,  relaxed: 0.28, surprised: 0.12, label: 'PLAYFUL' },
  playfulness:          { happy: 0.78, angry: 0.0,  sad: 0.0,  relaxed: 0.28, surprised: 0.12, label: 'PLAYFUL' },
  shy:                  { happy: 0.24, angry: 0.0,  sad: 0.18, relaxed: 0.5,  surprised: 0.16, label: 'SHY' },
  embarrassment:        { happy: 0.18, angry: 0.0,  sad: 0.20, relaxed: 0.48, surprised: 0.28, label: 'EMBARRASSED' },
  caring:               { happy: 0.42, angry: 0.0,  sad: 0.0,  relaxed: 0.68, surprised: 0.0,  label: 'CARING' },
  empathy:              { happy: 0.32, angry: 0.0,  sad: 0.18, relaxed: 0.66, surprised: 0.0,  label: 'EMPATHETIC' },
  curious:              { happy: 0.28, angry: 0.0,  sad: 0.0,  relaxed: 0.0,  surprised: 0.45, label: 'CURIOUS' },
  curiosity:            { happy: 0.28, angry: 0.0,  sad: 0.0,  relaxed: 0.0,  surprised: 0.45, label: 'CURIOUS' },
  confusion:            { happy: 0.0,  angry: 0.18, sad: 0.08, relaxed: 0.0,  surprised: 0.50, label: 'CONFUSED' },
  thinking:             { happy: 0.0,  angry: 0.08, sad: 0.06, relaxed: 0.22, surprised: 0.0,  label: 'THINKING' },
  surprised:            { happy: 0.08, angry: 0.0,  sad: 0.0,  relaxed: 0.0,  surprised: 0.95, label: 'SURPRISED' },
  fear:                 { happy: 0.0,  angry: 0.0,  sad: 0.30, relaxed: 0.0,  surprised: 0.78, label: 'FEAR' },
  nervousness:          { happy: 0.06, angry: 0.0,  sad: 0.25, relaxed: 0.0,  surprised: 0.52, label: 'NERVOUS' },
  anxiety:              { happy: 0.0,  angry: 0.10, sad: 0.38, relaxed: 0.0,  surprised: 0.58, label: 'ANXIOUS' },
  stress:               { happy: 0.0,  angry: 0.38, sad: 0.30, relaxed: 0.0,  surprised: 0.18, label: 'STRESSED' },
  sleepy:               { happy: 0.05, angry: 0.0,  sad: 0.14, relaxed: 0.85, surprised: 0.0,  label: 'SLEEPY' },
  boredom:              { happy: 0.0,  angry: 0.08, sad: 0.22, relaxed: 0.65, surprised: 0.0,  label: 'BORED' },
  relief:               { happy: 0.48, angry: 0.0,  sad: 0.0,  relaxed: 0.78, surprised: 0.0,  label: 'RELIEVED' },
  nostalgia:            { happy: 0.28, angry: 0.0,  sad: 0.28, relaxed: 0.58, surprised: 0.0,  label: 'NOSTALGIC' },
  gratitude:            { happy: 0.74, angry: 0.0,  sad: 0.0,  relaxed: 0.44, surprised: 0.0,  label: 'GRATEFUL' },
  pride:                { happy: 0.82, angry: 0.0,  sad: 0.0,  relaxed: 0.32, surprised: 0.12, label: 'PROUD' },
  confidence:           { happy: 0.52, angry: 0.0,  sad: 0.0,  relaxed: 0.40, surprised: 0.0,  label: 'CONFIDENT' },
  sarcasm:              { happy: 0.46, angry: 0.22, sad: 0.0,  relaxed: 0.25, surprised: 0.0,  label: 'SARCASTIC' },
  sad:                  { happy: 0.0,  angry: 0.0,  sad: 0.85, relaxed: 0.1,  surprised: 0.0,  label: 'SAD' },
  sadness:              { happy: 0.0,  angry: 0.0,  sad: 0.85, relaxed: 0.1,  surprised: 0.0,  label: 'SAD' },
  loneliness:           { happy: 0.0,  angry: 0.0,  sad: 0.72, relaxed: 0.22, surprised: 0.0,  label: 'LONELY' },
  disappointment:       { happy: 0.0,  angry: 0.18, sad: 0.72, relaxed: 0.0,  surprised: 0.0,  label: 'DISAPPOINTED' },
  emotional_exhaustion: { happy: 0.0,  angry: 0.0,  sad: 0.70, relaxed: 0.50, surprised: 0.0,  label: 'EXHAUSTED' },
  pouty:                { happy: 0.0,  angry: 0.72, sad: 0.22, relaxed: 0.0,  surprised: 0.0,  label: 'POUTY' },
  jealousy:             { happy: 0.0,  angry: 0.62, sad: 0.26, relaxed: 0.0,  surprised: 0.0,  label: 'JEALOUS' },
  frustration:          { happy: 0.0,  angry: 0.74, sad: 0.20, relaxed: 0.0,  surprised: 0.0,  label: 'FRUSTRATED' },
  anger:                { happy: 0.0,  angry: 0.88, sad: 0.12, relaxed: 0.0,  surprised: 0.0,  label: 'ANGRY' },
  concern:                { happy: 0.0,  angry: 0.12, sad: 0.45, relaxed: 0.25, surprised: 0.22, label: 'CONCERNED' },
  relaxation:             { happy: 0.22, angry: 0.0,  sad: 0.0,  relaxed: 0.72, surprised: 0.0,  label: 'CALM' },
  // Motivational / Energy / Drive States
  laziness:               { happy: 0.08, angry: 0.0,  sad: 0.14, relaxed: 0.88, surprised: 0.0,  label: 'LAZY' },
  lethargy:               { happy: 0.0,  angry: 0.0,  sad: 0.34, relaxed: 0.78, surprised: 0.0,  label: 'LETHARGIC' },
  apathy:                 { happy: 0.0,  angry: 0.08, sad: 0.22, relaxed: 0.56, surprised: 0.0,  label: 'APATHETIC' },
  restlessness:           { happy: 0.0,  angry: 0.18, sad: 0.10, relaxed: 0.0,  surprised: 0.54, label: 'RESTLESS' },
  determination:          { happy: 0.36, angry: 0.22, sad: 0.0,  relaxed: 0.20, surprised: 0.0,  label: 'DETERMINED' },
  motivation:             { happy: 0.88, angry: 0.0,  sad: 0.0,  relaxed: 0.0,  surprised: 0.28, label: 'MOTIVATED' },
  coziness:               { happy: 0.52, angry: 0.0,  sad: 0.0,  relaxed: 0.90, surprised: 0.0,  label: 'COZY' },
  sleepiness:             { happy: 0.05, angry: 0.0,  sad: 0.12, relaxed: 0.92, surprised: 0.0,  label: 'SLEEPY' },
  craving:                { happy: 0.44, angry: 0.0,  sad: 0.0,  relaxed: 0.18, surprised: 0.36, label: 'CRAVING' },
  // Epistemic / Intellectual Emotions
  awe:                    { happy: 0.42, angry: 0.0,  sad: 0.0,  relaxed: 0.12, surprised: 0.86, label: 'AWE' },
  wonder:                 { happy: 0.46, angry: 0.0,  sad: 0.0,  relaxed: 0.34, surprised: 0.52, label: 'WONDER' },
  entrancement:           { happy: 0.36, angry: 0.0,  sad: 0.0,  relaxed: 0.72, surprised: 0.32, label: 'ENTRANCED' },
  aesthetic_appreciation: { happy: 0.62, angry: 0.0,  sad: 0.0,  relaxed: 0.64, surprised: 0.16, label: 'ADMIRING' },
  skepticism:             { happy: 0.0,  angry: 0.36, sad: 0.0,  relaxed: 0.24, surprised: 0.22, label: 'SKEPTICAL' },
  bewilderment:           { happy: 0.0,  angry: 0.10, sad: 0.14, relaxed: 0.0,  surprised: 0.88, label: 'BEWILDERED' },
  inspiration:            { happy: 0.86, angry: 0.0,  sad: 0.0,  relaxed: 0.18, surprised: 0.46, label: 'INSPIRED' },
  satisfaction:           { happy: 0.68, angry: 0.0,  sad: 0.0,  relaxed: 0.62, surprised: 0.0,  label: 'SATISFIED' },
  // Self-Conscious & Moral
  shame:                  { happy: 0.0,  angry: 0.10, sad: 0.78, relaxed: 0.18, surprised: 0.0,  label: 'ASHAMED' },
  remorse:                { happy: 0.0,  angry: 0.0,  sad: 0.82, relaxed: 0.16, surprised: 0.0,  label: 'REMORSEFUL' },
  humility:               { happy: 0.22, angry: 0.0,  sad: 0.08, relaxed: 0.66, surprised: 0.0,  label: 'HUMBLE' },
  indignation:            { happy: 0.0,  angry: 0.82, sad: 0.0,  relaxed: 0.0,  surprised: 0.18, label: 'INDIGNANT' },
  self_doubt:             { happy: 0.0,  angry: 0.0,  sad: 0.62, relaxed: 0.16, surprised: 0.22, label: 'DOUBTFUL' },
  shyness:                { happy: 0.24, angry: 0.0,  sad: 0.18, relaxed: 0.50, surprised: 0.16, label: 'SHY' },
  // Relational & Social
  adoration:              { happy: 0.84, angry: 0.0,  sad: 0.0,  relaxed: 0.58, surprised: 0.08, label: 'ADORING' },
  admiration:             { happy: 0.72, angry: 0.0,  sad: 0.0,  relaxed: 0.42, surprised: 0.22, label: 'ADMIRING' },
  longing:                { happy: 0.10, angry: 0.0,  sad: 0.54, relaxed: 0.46, surprised: 0.0,  label: 'LONGING' },
  homesickness:           { happy: 0.0,  angry: 0.0,  sad: 0.68, relaxed: 0.34, surprised: 0.0,  label: 'HOMESICK' },
  tenderness:             { happy: 0.48, angry: 0.0,  sad: 0.08, relaxed: 0.76, surprised: 0.0,  label: 'TENDER' },
  protectiveness:         { happy: 0.08, angry: 0.42, sad: 0.0,  relaxed: 0.28, surprised: 0.08, label: 'PROTECTIVE' },
  awkwardness:            { happy: 0.18, angry: 0.08, sad: 0.18, relaxed: 0.24, surprised: 0.32, label: 'AWKWARD' },
  // Reactive & Nuanced
  amusement:              { happy: 0.90, angry: 0.0,  sad: 0.0,  relaxed: 0.24, surprised: 0.14, label: 'AMUSED' },
  smugness:               { happy: 0.56, angry: 0.16, sad: 0.0,  relaxed: 0.38, surprised: 0.0,  label: 'SMUG' },
  stubbornness:           { happy: 0.0,  angry: 0.58, sad: 0.10, relaxed: 0.14, surprised: 0.0,  label: 'STUBBORN' },
  resentment:             { happy: 0.0,  angry: 0.68, sad: 0.36, relaxed: 0.0,  surprised: 0.0,  label: 'RESENTFUL' },
  contempt:               { happy: 0.0,  angry: 0.62, sad: 0.0,  relaxed: 0.22, surprised: 0.0,  label: 'CONTEMPT' },
  disgust:                { happy: 0.0,  angry: 0.74, sad: 0.22, relaxed: 0.0,  surprised: 0.18, label: 'DISGUSTED' },
  horror:                 { happy: 0.0,  angry: 0.12, sad: 0.42, relaxed: 0.0,  surprised: 0.96, label: 'HORRIFIED' },
  hope:                   { happy: 0.58, angry: 0.0,  sad: 0.0,  relaxed: 0.52, surprised: 0.12, label: 'HOPEFUL' },
  envy:                   { happy: 0.0,  angry: 0.48, sad: 0.38, relaxed: 0.0,  surprised: 0.0,  label: 'ENVIOUS' },
  melancholy:             { happy: 0.0,  angry: 0.0,  sad: 0.58, relaxed: 0.48, surprised: 0.0,  label: 'MELANCHOLIC' },
  serenity:               { happy: 0.34, angry: 0.0,  sad: 0.0,  relaxed: 0.88, surprised: 0.0,  label: 'SERENE' }
};

const TOUCH_RESPONSES = {
  head: {
    reactions: [
      { emotion: 'affectionate', gesture: 'headpat_bliss', line: 'Ehehe~ headpats! I love that, Boss!' },
      { emotion: 'happy',        gesture: 'headpat_bliss', line: 'Mmm~ your hand is so warm!' },
      { emotion: 'shy',          gesture: 'shy_blush',     line: 'Keep doing that and I’ll get spoiled~' }
    ],
    moodDelta: { affection: 8, valence: 10, patience: 18, energy: 2 }
  },
  hair: {
    reactions: [
      { emotion: 'playful', gesture: 'hair_flip', line: 'Fabulous breeze mode activated~' },
      { emotion: 'happy',   gesture: 'hair_flip', line: 'Soft, right? Just brushed it!' },
      { emotion: 'shy',     gesture: 'cheshire_wink', line: 'Careful, don’t mess up my twin-tails~' }
    ],
    moodDelta: { affection: 4, valence: 5, patience: 6, arousal: 4 }
  },
  face: {
    reactions: [
      { emotion: 'shy',       gesture: 'cheek_poke_shy', line: 'H-hey! Don’t poke my cheek~' },
      { emotion: 'surprised', gesture: 'anime_surprise', line: 'Boop! Caught me off guard!' },
      { emotion: 'playful',   gesture: 'cheshire_wink',  line: 'Boop right back, Boss~' }
    ],
    moodDelta: { affection: 3, arousal: 10, patience: -8 }
  },
  leftShoulder: {
    reactions: [
      { emotion: 'curious', gesture: 'look_around', line: 'Yes, Boss? Tap-tap!' },
      { emotion: 'happy',   gesture: 'nod_yes',     line: 'I’m listening, Boss!' }
    ],
    moodDelta: { valence: 3, arousal: 4 }
  },
  rightShoulder: {
    reactions: [
      { emotion: 'curious', gesture: 'cheshire_peek', line: 'Ooh, you need me?' },
      { emotion: 'playful', gesture: 'wave',          line: 'Right here, Boss~' }
    ],
    moodDelta: { valence: 3, arousal: 4 }
  },
  leftHand: {
    reactions: [
      { emotion: 'happy',   gesture: 'heart',      line: 'Sending good vibes right back!' },
      { emotion: 'playful', gesture: 'peace_sign', line: 'High five, Boss!' }
    ],
    moodDelta: { affection: 6, valence: 7, energy: 4 }
  },
  rightHand: {
    reactions: [
      { emotion: 'excited', gesture: 'clapping',   line: 'Yay! High five!' },
      { emotion: 'happy',   gesture: 'peace_sign', line: 'Peace, Boss!' }
    ],
    moodDelta: { affection: 6, valence: 7, energy: 4 }
  },
  chest: {
    reactions: [
      { emotion: 'playful',   gesture: 'tickle_giggle', line: 'Aah! That tickles, Boss!' },
      { emotion: 'shy',       gesture: 'shy_blush',     line: 'H-hey, watch it! *giggle*' },
      { emotion: 'surprised', gesture: 'head_shake',    line: 'No tickling during work hours!' }
    ],
    moodDelta: { arousal: 14, patience: -14, valence: -2 }
  },
  belly: {
    reactions: [
      { emotion: 'playful', gesture: 'tickle_giggle', line: 'Hehehe stop, I’m ticklish!' },
      { emotion: 'excited', gesture: 'excited_hop',   line: 'Eek! Surprise tickle!' }
    ],
    moodDelta: { arousal: 12, patience: -10 }
  },
  legs: {
    reactions: [
      { emotion: 'surprised', gesture: 'anime_surprise', line: 'Whoa! Watch the dress, Boss!' },
      { emotion: 'playful',   gesture: 'spin_twirl',     line: 'Trying to make me dance?' }
    ],
    moodDelta: { arousal: 8, patience: -6 }
  },
  feet: {
    reactions: [
      { emotion: 'surprised', gesture: 'excited_hop', line: 'Ack! Don’t step on my shoes!' },
      { emotion: 'playful',   gesture: 'cat_paw',     line: 'My turn to dodge!' }
    ],
    moodDelta: { arousal: 10, patience: -8 }
  }
};

export class VRMEmotionEngine {
  constructor(onMoodChange = null) {
    this.onMoodChange = onMoodChange || (() => {});
    this.emotion = 'happy';
    this.intensity = 0.78;
    this.holdTimer = 0;

    // Continuous 5D Mood Vector (0..100)
    this.mood = {
      valence: 76,    // happiness vs sadness
      arousal: 55,    // excited vs sleepy
      affection: 74,  // warmth / bond
      energy: 86,     // peppy vs tired
      patience: 92    // drops on rapid poking -> playful tsundere pout!
    };

    // Blended live VRM expression weights
    this.weights = { happy: 0.65, angry: 0, sad: 0, relaxed: 0.15, surprised: 0 };

    // Rapid touch tracking
    this.recentTouches = [];
    this.lastEmit = 0;
  }

  setEmotion(name, intensity = 0.85, holdSec = 9) {
    const key = EMOTION_PROFILES[name] ? name : 'happy';
    this.emotion = key;
    this.intensity = Math.max(0.25, Math.min(1.0, intensity));
    this.holdTimer = holdSec;

    if (key === 'happy' || key === 'excited') this._nudge({ valence: 5, arousal: 6 });
    if (key === 'affectionate' || key === 'caring') this._nudge({ affection: 4, valence: 4 });
    if (key === 'sleepy') this._nudge({ arousal: -10, energy: -6 });
    if (key === 'sad') this._nudge({ valence: -12 });
    if (key === 'pouty' || key === 'angry') this._nudge({ patience: -12, valence: -6 });

    this._emit(true);
  }

  _nudge(delta = {}) {
    for (const [k, v] of Object.entries(delta)) {
      if (this.mood[k] !== undefined) {
        this.mood[k] = Math.max(0, Math.min(100, this.mood[k] + v));
      }
    }
  }

  /**
   * Process a 3D raycast body-part touch & return expressive { emotion, gesture, line, zone }
   */
  handleBodyTouch(zone) {
    const now = Date.now();
    this.recentTouches.push({ zone, ts: now });
    this.recentTouches = this.recentTouches.filter((t) => now - t.ts < 5500);

    const cfg = TOUCH_RESPONSES[zone] || TOUCH_RESPONSES.head;
    if (cfg.moodDelta) this._nudge(cfg.moodDelta);

    // Funny tsundere pout when poked rapidly without headpats!
    if (zone !== 'head' && zone !== 'leftHand' && zone !== 'rightHand' &&
        (this.recentTouches.length >= 4 || this.mood.patience < 35)) {
      this.setEmotion('pouty', 0.92, 6.5);
      return {
        zone,
        emotion: 'pouty',
        gesture: 'arms_crossed',
        line: 'Hmph! Too many pokes! Headpats only to apologize!'
      };
    }

    // Calming down from pout with headpat feels extra sweet!
    if (zone === 'head' && this.emotion === 'pouty') {
      this.mood.patience = 85;
      this.setEmotion('affectionate', 0.95, 7);
      return {
        zone,
        emotion: 'affectionate',
        gesture: 'headpat_bliss',
        line: 'Hmph... fine, I forgive you, Boss~'
      };
    }

    const pick = cfg.reactions[Math.floor(Math.random() * cfg.reactions.length)];
    this.setEmotion(pick.emotion, 0.9, 5.5);
    return { zone, ...pick };
  }

  update(dt) {
    // Organic mood drift toward warm baseline
    const decay = dt * 0.65;
    this.mood.valence += (72 - this.mood.valence) * decay * 0.12;
    this.mood.arousal += (52 - this.mood.arousal) * decay * 0.12;
    this.mood.patience += (92 - this.mood.patience) * decay * 0.35;

    // Late night sleepy hint
    const hr = new Date().getHours();
    if (hr >= 23 || hr < 6) {
      this.mood.energy = Math.max(25, this.mood.energy - dt * 0.08);
    }

    // Return to mood-driven baseline emotion after holdTimer expires
    if (this.holdTimer > 0) {
      this.holdTimer -= dt;
      if (this.holdTimer <= 0) {
        if (this.mood.energy < 35) this.emotion = 'sleepy';
        else if (this.mood.affection > 80) this.emotion = 'affectionate';
        else if (this.mood.valence > 68) this.emotion = 'happy';
        else if (this.mood.valence < 42) this.emotion = 'sad';
        else this.emotion = 'caring';
        this.intensity = 0.65;
      }
    }

    // Smoothly blend all VRM 1.0 preset expression channels
    const prof = EMOTION_PROFILES[this.emotion] || EMOTION_PROFILES.happy;
    const speed = Math.min(1, dt * 7.5);
    for (const k of ['happy', 'angry', 'sad', 'relaxed', 'surprised']) {
      const target = (prof[k] || 0) * this.intensity;
      this.weights[k] += (target - this.weights[k]) * speed;
    }

    this._emit(false);
  }

  applyToVRM(expressionManager) {
    if (!expressionManager) return;
    for (const k of ['happy', 'angry', 'sad', 'relaxed', 'surprised']) {
      expressionManager.setValue(k, Math.max(0, Math.min(1, this.weights[k] || 0)));
    }
  }

  _emit(force) {
    const now = performance.now();
    if (!force && now - this.lastEmit < 350) return;
    this.lastEmit = now;
    this.onMoodChange(this.getSnapshot());
  }

  getSnapshot() {
    return {
      emotion: this.emotion,
      label: (EMOTION_PROFILES[this.emotion] || EMOTION_PROFILES.happy).label,
      mood: {
        valence: Math.round(this.mood.valence),
        arousal: Math.round(this.mood.arousal),
        affection: Math.round(this.mood.affection),
        energy: Math.round(this.mood.energy),
        patience: Math.round(this.mood.patience)
      }
    };
  }
}
