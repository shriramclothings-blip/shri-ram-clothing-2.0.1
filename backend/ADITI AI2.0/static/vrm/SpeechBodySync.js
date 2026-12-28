/**
 * ADITI 5.6 — Human Co-Speech Body Language & Laban Movement Engine
 *
 * Research-grounded in:
 * - McNeill (1992) co-speech gesture taxonomy: beat, deictic, iconic, metaphoric
 * - Cassell et al. BEAT (Behavior Expression Animation Toolkit)
 * - Laban Movement Analysis (LMA): Weight, Time, Space, Flow & Kinesphere
 *
 * Zero external dependencies & zero per-frame allocations.
 * Drives word-by-word full-body synchronization across Main Avatar, Desktop Companion,
 * and DualVRMStage regardless of TTS engine (edge-tts, ElevenLabs, Gemini TTS, Web Speech).
 */

const SELF_WORDS = new Set(['i', "i'm", "i've", "i'll", "i'd", 'me', 'my', 'mine', 'myself', 'personally', 'honestly']);
const YOU_WORDS = new Set(['you', "you're", "you've", "you'll", 'your', 'yours', 'yourself']);
const DEICTIC_WORDS = new Set(['here', 'there', 'this', 'that', 'these', 'those', 'look', 'see', 'over', 'right']);
const QUESTION_WORDS = new Set(['why', 'what', 'how', 'who', 'where', 'when', 'maybe', 'perhaps', 'depends', 'unsure']);
const YES_WORDS = new Set(['yes', 'yeah', 'yep', 'exactly', 'definitely', 'absolutely', 'true', 'right', 'agree', 'sure', 'certainly', 'indeed', 'totally']);
const NO_WORDS = new Set(['no', 'nope', 'never', "don't", 'dont', 'disagree', 'wrong', 'not', 'stop', "can't", 'cant', "won't", 'wont', 'refuse', 'unlikely']);
const COUNT_WORDS = new Set(['first', 'second', 'third', 'fourth', 'one', 'two', 'three', 'next', 'also', 'plus', 'another', 'finally', 'lastly']);
const HEART_WORDS = new Set(['love', 'heart', 'care', 'caring', 'miss', 'missed', 'sorry', 'thank', 'thanks', 'grateful', 'proud', 'adore', 'feel', 'feeling', 'lonely', 'hurt', 'warm', 'hug', 'sweet', 'tender', 'cherish', 'appreciate']);
const THINK_WORDS = new Set(['think', 'thinking', 'wonder', 'wondering', 'hmm', 'consider', 'suppose', 'curious', 'imagine', 'idea', 'theory', 'maybe', 'actually', 'because', 'understand', 'analyze']);
const EMPHASIS_WORDS = new Set(['really', 'very', 'always', 'seriously', 'important', 'listen', 'wait', 'wow', 'amazing', 'huge', 'must', 'need', 'please', 'remember', 'promise', 'big', 'strong', 'sharp', 'clear', 'every', 'real']);
const LAUGH_WORDS = new Set(['haha', 'hahaha', 'hehe', 'hehehe', 'lol', 'funny', 'joke', 'kidding', 'tease', 'wink', 'hilarious', 'giggle']);
const WAVE_WORDS = new Set(['hi', 'hey', 'hello', 'bye', 'goodbye', 'welcome', 'morning', 'evening', 'greetings']);
const TIRED_WORDS = new Set(['lazy', 'tired', 'sleepy', 'exhausted', 'yawn', 'sigh', 'rest', 'break', 'slow', 'chill', 'cozy', 'bored']);
const EXCITED_WORDS = new Set(['excited', 'awesome', 'yay', 'woohoo', 'incredible', 'fantastic', 'nailed', 'congrats', 'celebrate', 'win', 'won', 'brilliant', 'epic', 'fired']);

/**
 * Classify a single spoken word into a McNeill/BEAT co-speech gesture cue + vowel shape.
 */
export function classifyWordForBody(rawWord = '') {
  const original = String(rawWord || '').trim();
  const hasQuestion = original.includes('?');
  const hasExclaim = original.includes('!');
  const hasPause = /[,.;:—\-]/.test(original);
  const w = original.toLowerCase().replace(/[^a-z']/g, '');

  // Quick dominant vowel estimate for natural VRM mouth shape (aa, ih, ou, ee, oh)
  let vowel = 'aa';
  if (/[oo|u|w]/.test(w) && /(oo|ou|you|do|to|who|no|so|go)/.test(w)) vowel = 'ou';
  else if (/(ee|ea|ie|y\b)/.test(w)) vowel = 'ee';
  else if (/(o\b|oh|or|on|ok|now|know)/.test(w)) vowel = 'oh';
  else if (/(i|in|is|it|if|hi|with|this)/.test(w)) vowel = 'ih';
  else vowel = 'aa';

  if (!w) {
    return { gesture: hasPause ? 'pause_breathe' : 'beat_soft', vowel, emphasis: 0.25, hasPause, hasQuestion, hasExclaim };
  }

  if (WAVE_WORDS.has(w)) return { gesture: 'wave_greet', vowel, emphasis: 0.85, hasPause, hasQuestion, hasExclaim };
  if (LAUGH_WORDS.has(w)) return { gesture: 'laugh_bright', vowel, emphasis: 0.9, hasPause, hasQuestion, hasExclaim };
  if (EXCITED_WORDS.has(w)) return { gesture: 'excited_burst', vowel, emphasis: 0.95, hasPause, hasQuestion, hasExclaim };
  if (HEART_WORDS.has(w)) return { gesture: 'hand_on_heart', vowel, emphasis: 0.78, hasPause, hasQuestion, hasExclaim };
  if (NO_WORDS.has(w)) return { gesture: 'head_shake_no', vowel, emphasis: 0.88, hasPause, hasQuestion, hasExclaim };
  if (YES_WORDS.has(w)) return { gesture: 'head_nod_yes', vowel, emphasis: 0.82, hasPause, hasQuestion, hasExclaim };
  if (hasQuestion || QUESTION_WORDS.has(w)) return { gesture: 'shrug_question', vowel, emphasis: 0.8, hasPause, hasQuestion: true, hasExclaim };
  if (COUNT_WORDS.has(w)) return { gesture: 'count_enum', vowel, emphasis: 0.76, hasPause, hasQuestion, hasExclaim };
  if (SELF_WORDS.has(w)) return { gesture: 'point_self', vowel, emphasis: 0.65, hasPause, hasQuestion, hasExclaim };
  if (YOU_WORDS.has(w)) return { gesture: 'point_you', vowel, emphasis: 0.68, hasPause, hasQuestion, hasExclaim };
  if (THINK_WORDS.has(w)) return { gesture: 'think_chin', vowel, emphasis: 0.62, hasPause, hasQuestion, hasExclaim };
  if (TIRED_WORDS.has(w)) return { gesture: 'lazy_sigh', vowel, emphasis: 0.52, hasPause, hasQuestion, hasExclaim };
  if (EMPHASIS_WORDS.has(w) || hasExclaim) return { gesture: 'beat_emphasis', vowel, emphasis: 0.92, hasPause, hasQuestion, hasExclaim };
  if (DEICTIC_WORDS.has(w)) return { gesture: 'point_there', vowel, emphasis: 0.66, hasPause, hasQuestion, hasExclaim };

  // Long content words naturally receive subtle rhythmic beat flicks
  const emph = w.length >= 7 ? 0.68 : (w.length >= 5 ? 0.48 : 0.3);
  return {
    gesture: w.length >= 7 ? 'beat_emphasis' : (hasPause ? 'pause_breathe' : 'beat_soft'),
    vowel,
    emphasis: emph,
    hasPause,
    hasQuestion,
    hasExclaim,
  };
}

/**
 * Laban Movement Analysis (LMA) Effort + Kinesphere parameters for every emotion family.
 * Governs hips, legs/knees, spine, chest, shoulders, arms, wrists, head & fingers globally!
 */
export function getLabanEmotionParams(emotion = 'neutral') {
  const e = String(emotion || 'neutral').toLowerCase();

  // High-energy positive / celebratory
  if (['excited', 'excitement', 'motivation', 'inspiration', 'amusement', 'laughing'].includes(e)) {
    return { family: 'joy_high', speed: 1.45, weight: -0.25, expansion: 1.32, spineX: -0.04, shoulderY: 0.04, headX: -0.04, headZ: 0.06, hipDrop: 0.0, kneeFlex: 0.06, sway: 1.45, handMode: 'open', legStance: 0.06 };
  }
  // Warm happy / proud / confident / determined
  if (['happy', 'happiness', 'pride', 'confidence', 'determination', 'satisfaction', 'hope', 'smugness'].includes(e)) {
    return { family: 'joy_assured', speed: 1.12, weight: -0.1, expansion: 1.15, spineX: -0.03, shoulderY: -0.02, headX: -0.03, headZ: 0.04, hipDrop: 0.0, kneeFlex: 0.02, sway: 1.05, handMode: 'relaxed', legStance: 0.05 };
  }
  // Playful / teasing / sarcastic / curious / craving
  if (['playful', 'playfulness', 'sarcasm', 'craving', 'restlessness'].includes(e)) {
    return { family: 'playful', speed: 1.28, weight: -0.15, expansion: 1.18, spineX: 0.02, shoulderY: 0.03, headX: -0.01, headZ: 0.11, hipDrop: -0.01, kneeFlex: 0.05, sway: 1.35, handMode: 'relaxed', legStance: 0.06 };
  }
  // Affectionate / tender / cozy / serenity / gratitude / adoration / admiration
  if (['affection', 'affectionate', 'love', 'adoration', 'tenderness', 'gratitude', 'admiration', 'caring', 'empathy', 'coziness', 'serenity', 'relief', 'aesthetic_appreciation', 'entrancement'].includes(e)) {
    return { family: 'warm', speed: 0.82, weight: -0.05, expansion: 0.96, spineX: 0.03, shoulderY: -0.03, headX: 0.03, headZ: 0.08, hipDrop: -0.01, kneeFlex: 0.04, sway: 0.85, handMode: 'soft', legStance: 0.03 };
  }
  // Epistemic: curiosity / wonder / awe / confusion / bewilderment / thinking
  if (['curious', 'curiosity', 'wonder', 'awe', 'confusion', 'bewilderment', 'thinking', 'surprised', 'surprise'].includes(e)) {
    return { family: 'epistemic', speed: 1.06, weight: -0.08, expansion: 1.06, spineX: 0.05, shoulderY: 0.04, headX: -0.03, headZ: 0.12, hipDrop: 0.0, kneeFlex: 0.03, sway: 0.9, handMode: 'open', legStance: 0.04 };
  }
  // Sad / lonely / melancholy / disappointment / remorse / shame / homesickness / longing / self_doubt
  if (['sad', 'sadness', 'loneliness', 'melancholy', 'nostalgia', 'disappointment', 'guilt', 'remorse', 'shame', 'homesickness', 'longing', 'self_doubt', 'concern'].includes(e)) {
    return { family: 'sad', speed: 0.62, weight: 0.45, expansion: 0.68, spineX: 0.14, shoulderY: -0.10, headX: 0.14, headZ: 0.05, hipDrop: -0.025, kneeFlex: 0.09, sway: 0.55, handMode: 'soft', legStance: 0.01 };
  }
  // Lazy / lethargic / sleepy / bored / apathy / emotional_exhaustion
  if (['laziness', 'lethargy', 'sleepy', 'sleepiness', 'boredom', 'apathy', 'emotional_exhaustion'].includes(e)) {
    return { family: 'lazy', speed: 0.48, weight: 0.65, expansion: 0.72, spineX: 0.12, shoulderY: -0.13, headX: 0.12, headZ: 0.12, hipDrop: -0.04, kneeFlex: 0.14, sway: 0.45, handMode: 'limp', legStance: 0.03 };
  }
  // Anger / indignation / frustration / stubbornness / resentment / contempt / jealousy / pouty / protectiveness / disgust
  if (['angry', 'anger', 'indignation', 'frustration', 'stubbornness', 'resentment', 'contempt', 'jealousy', 'pouty', 'protectiveness', 'disgust', 'skepticism'].includes(e)) {
    return { family: 'anger', speed: 1.38, weight: 0.55, expansion: 1.12, spineX: 0.05, shoulderY: 0.08, headX: 0.02, headZ: -0.04, hipDrop: -0.015, kneeFlex: 0.07, sway: 0.5, handMode: 'fist', legStance: 0.11 };
  }
  // Anxiety / nervousness / stress / fear / horror / shy / embarrassment / awkwardness
  if (['anxiety', 'nervousness', 'stress', 'fear', 'horror', 'shy', 'shyness', 'embarrassment', 'awkwardness', 'humility'].includes(e)) {
    return { family: 'guarded', speed: 1.15, weight: 0.18, expansion: 0.64, spineX: 0.07, shoulderY: 0.11, headX: 0.06, headZ: -0.06, hipDrop: -0.02, kneeFlex: 0.11, sway: 1.2, handMode: 'soft', legStance: -0.01 };
  }

  // Calm / neutral baseline
  return { family: 'calm', speed: 0.92, weight: 0.0, expansion: 0.95, spineX: 0.0, shoulderY: 0.0, headX: 0.0, headZ: 0.03, hipDrop: 0.0, kneeFlex: 0.03, sway: 0.85, handMode: 'relaxed', legStance: 0.03 };
}

/**
 * Timed Word-by-Word Driver for server-synthesized audio (edge-tts, ElevenLabs, Gemini TTS).
 * Aligns each spoken word + punctuation pause smoothly to audio playback progress.
 */
export function buildWordTimeline(text = '', estimatedDurationMs = null) {
  const tokens = String(text || '')
    .replace(/[*#_`~]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean);
  if (!tokens.length) return { items: [], totalMs: 0 };

  const weights = tokens.map((tok) => {
    let wt = Math.max(2.2, tok.replace(/[^a-zA-Z0-9]/g, '').length * 0.72 + 1.4);
    if (/[.!?]/.test(tok)) wt += 4.2;
    else if (/[,;:\-—]/.test(tok)) wt += 2.2;
    return wt;
  });
  const totalWeight = weights.reduce((a, b) => a + b, 0);
  // Natural speech pace ~155 WPM if audio duration unknown
  const totalMs = Math.max(900, estimatedDurationMs || Math.round(tokens.length * 365 + totalWeight * 18));

  let cursor = 0;
  const items = tokens.map((tok, i) => {
    const dur = (weights[i] / totalWeight) * totalMs;
    const item = { word: tok, startMs: cursor, endMs: cursor + dur, cue: classifyWordForBody(tok) };
    cursor += dur;
    return item;
  });
  return { items, totalMs };
}

/**
 * Schedule word-by-word body-sync callbacks using performance.now() (or optional Audio element clock).
 * Returns a cancel() function so barge-in or turn cancellation stops gestures instantly.
 */
export function startWordSyncDriver(text, onCue, { audioEl = null, durationMs = null } = {}) {
  let stopped = false;
  let rafId = null;
  let lastIdx = -1;
  let timeline = buildWordTimeline(text, durationMs);
  const startWall = performance.now();

  const tick = () => {
    if (stopped) return;
    // Dynamically rescale timeline once HTMLAudioElement reports its exact duration!
    if (audioEl && Number.isFinite(audioEl.duration) && audioEl.duration > 0.2) {
      const exactMs = audioEl.duration * 1000;
      if (Math.abs(exactMs - timeline.totalMs) > 250) {
        timeline = buildWordTimeline(text, exactMs);
      }
    }
    const elapsedMs = audioEl && Number.isFinite(audioEl.currentTime) && !audioEl.paused
      ? audioEl.currentTime * 1000
      : (performance.now() - startWall);

    let idx = timeline.items.findIndex((it) => elapsedMs >= it.startMs && elapsedMs < it.endMs);
    if (idx === -1 && elapsedMs >= timeline.totalMs) {
      stopped = true;
      return;
    }
    if (idx >= 0 && idx !== lastIdx) {
      lastIdx = idx;
      const it = timeline.items[idx];
      try { onCue(it.word, it.cue); } catch (_e) {}
    }
    rafId = requestAnimationFrame(tick);
  };

  rafId = requestAnimationFrame(tick);
  return () => {
    stopped = true;
    if (rafId !== null) cancelAnimationFrame(rafId);
  };
}
