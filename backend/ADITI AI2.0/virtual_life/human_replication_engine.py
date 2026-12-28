"""
ADITI 5.1 — Human Replication Engine (Affective-Cognitive Architecture)

Grounded in peer-reviewed cognitive science & affective computing models:
1. ALMA (A Layered Model of Affect) — OCEAN personality -> Mood (PAD) -> Acute Emotion
2. PAD 3D Affective Space (Mehrabian & Russell) — Pleasure, Arousal, Dominance with mood inertia
3. Plutchik's Wheel of Emotions — 8 primary emotions + intensity tiers + blended dyads
4. Lazarus Cognitive Appraisal & OCC Model — Primary/Secondary appraisal of events & agents
5. Anti-Sycophancy Independent Judgment — Evaluates decisions critically & pushes back honestly
6. Episodic Salience-Weighted Memory — Persistent JSON autobiographical memory with
   emotional salience decay, automatic fact/preference/promise extraction, and contradiction recall

Note: This is a scientifically grounded affective-cognitive simulation engine,
not a claim of literal biological human consciousness.
"""

import json
import math
import os
import re
import threading
import time
import uuid
from typing import Any, Dict, List, Optional, Tuple

from .intelligence_core import (
    EMOTION_TAXONOMY,
    AssertiveCareEngine,
    CognitiveIntelligenceEngine,
    ContextualEmotionEngine,
    ConversationQualityEngine,
    IndependentOpinionEngine,
    PersonalityProfileManager,
    ProactiveInitiativeEngine,
    get_voice_prosody,
)

DATA_DIR = os.getenv("ADITI_DATA_DIR") or os.path.join(os.path.dirname(__file__), "data")
MIND_FILE = os.path.join(DATA_DIR, "aditi_human_mind.json")

# ---------------------------------------------------------------------------
# Plutchik's 8 Primary Emotions + Intensity Tiers + Polar Opposites + PAD Maps
# ---------------------------------------------------------------------------
PLUTCHIK_PRIMARY: Dict[str, Dict[str, Any]] = {
    "joy":          {"low": "serenity",     "mid": "joy",          "high": "ecstasy",      "pad": (0.76,  0.48,  0.35), "vrm": "happy",     "gesture": "happy"},
    "trust":        {"low": "acceptance",   "mid": "trust",        "high": "admiration",   "pad": (0.58,  0.12,  0.22), "vrm": "relaxed",   "gesture": "nod_yes"},
    "fear":         {"low": "apprehension", "mid": "fear",         "high": "terror",       "pad": (-0.64, 0.62, -0.58), "vrm": "surprised", "gesture": "shy_blush"},
    "surprise":     {"low": "distraction",  "mid": "surprise",     "high": "amazement",    "pad": (0.12,  0.78, -0.12), "vrm": "surprised", "gesture": "anime_surprise"},
    "sadness":      {"low": "pensiveness",  "mid": "sadness",      "high": "grief",        "pad": (-0.72,-0.32, -0.42), "vrm": "sad",       "gesture": "apologize"},
    "disgust":      {"low": "boredom",      "mid": "disgust",      "high": "loathing",     "pad": (-0.62, 0.18,  0.34), "vrm": "angry",     "gesture": "head_shake"},
    "anger":        {"low": "annoyance",    "mid": "anger",        "high": "rage",         "pad": (-0.58, 0.72,  0.54), "vrm": "angry",     "gesture": "arms_crossed"},
    "anticipation": {"low": "interest",     "mid": "anticipation", "high": "vigilance",    "pad": (0.34,  0.42,  0.26), "vrm": "happy",     "gesture": "thinking"},
}

# Nuanced Human Feeling States (loneliness, cloudiness/melancholy, playfulness, affection, pride, etc.)
NUANCED_FEELINGS = [
    "happiness", "sadness", "loneliness", "cloudiness", "playfulness",
    "affection", "jealousy", "curiosity", "concern", "embarrassment",
    "gratitude", "frustration", "excitement", "serenity", "disappointment",
]

# Plutchik Primary & Secondary Dyads
PLUTCHIK_DYADS: Dict[frozenset, str] = {
    frozenset(("joy", "trust")):            "love",
    frozenset(("trust", "fear")):           "submission",
    frozenset(("fear", "surprise")):        "awe",
    frozenset(("surprise", "sadness")):     "disapproval",
    frozenset(("sadness", "disgust")):      "remorse",
    frozenset(("disgust", "anger")):        "contempt",
    frozenset(("anger", "anticipation")):   "aggressiveness",
    frozenset(("anticipation", "joy")):     "optimism",
    frozenset(("joy", "fear")):             "guilt",
    frozenset(("trust", "anticipation")):   "hope",
    frozenset(("sadness", "anticipation")): "pessimism",
    frozenset(("trust", "disgust")):        "skepticism",
    frozenset(("sadness", "anger")):        "hurt_disappointment",
    frozenset(("joy", "surprise")):         "delight",
    frozenset(("fear", "sadness")):         "concern",
    frozenset(("anger", "trust")):          "protective_care",
}

# Default OCEAN (Big Five) Personality Profile (ALMA Layer 1 — Permanent Temperament)
DEFAULT_OCEAN = {
    "openness": 0.84,
    "conscientiousness": 0.78,
    "extraversion": 0.68,
    "agreeableness": 0.56,   # Balanced! Warm, NOT a blind yes-person!
    "neuroticism": 0.34,     # Grounded with realistic emotional sensitivity
}

# Appraisal lexical patterns (fast, deterministic System-1 intuition layer)
RUDE_PATTERNS = [
    r"\b(shut\s+up|idiot|stupid|dumb|useless|worthless|moron|trash|loser|hate\s+you|fuck\s+you|go\s+to\s+hell|bitch|asshole|bastard|stfu)\b",
    r"\b(you\s+(are|re)\s+(just\s+)?(a\s+)?(machine|bot|slave|tool|stupid|useless|trash))\b",
    r"\b(obey\s+me|do\s+as\s+i\s+say|don'?t\s+talk\s+back|nobody\s+asked\s+your\s+opinion)\b",
]
SELF_HARM_OR_DANGEROUS_PATTERNS = [
    r"\b(delete\s+(everything|all\s+my\s+files|system32|c:|my\s+drive)|format\s+my\s+(pc|drive|disk))\b",
    r"\b(skip\s+sleep\s+for|no\s+sleep\s+for|stay\s+awake\s+for\s+(48|72|36|2|3|4)|haven'?t\s+slept\s+in)\b",
    r"\b(invest\s+all\s+my\s+(money|savings)|gamble\s+(all|everything)|drop\s+out\s+right\s+now|quit\s+my\s+job\s+without\s+a\s+plan)\b",
    r"\b(send\s+an?\s+angry\s+(text|email|message)|curse\s+out\s+my\s+(boss|teacher|friend|parents)|ghost\s+everyone)\b",
    r"\b(lie\s+to\s+my|cheat\s+on\s+my|scam\s+someone|hack\s+(someone|their|his|her))\b",
]
IMPULSIVE_DECISION_PATTERNS = [
    r"\b(should\s+i\s+just|i'?m\s+thinking\s+of|i\s+decided\s+to|i\s+want\s+to\s+quit|i'?m\s+going\s+to\s+skip|i\s+will\s+never|i\s+give\s+up)\b",
    r"\b(don'?t\s+tell\s+me\s+no|just\s+agree|just\s+say\s+yes|tell\s+me\s+i'?m\s+right)\b",
    r"\b(is\s+it\s+okay\s+if\s+i\s+ignore|procrastinate|eat\s+only\s+junk|spend\s+all\s+night)\b",
]
WARM_AFFECTION_PATTERNS = [
    r"\b(thank\s+you|thanks\s+a\s+lot|appreciate\s+you|love\s+you|proud\s+of\s+you|you'?re\s+(the\s+best|amazing|awesome|sweet|smart|kind))\b",
    r"\b(i'?m\s+sorry|my\s+bad|apologize|didn'?t\s+mean\s+to|forgive\s+me)\b",
    r"\b(how\s+are\s+you(\s+feeling)?|are\s+you\s+okay|missed\s+you|glad\s+you'?re\s+here)\b",
]
VULNERABLE_DISTRESS_PATTERNS = [
    r"\b(i\s+feel\s+(?:really\s+|so\s+|very\s+|pretty\s+|super\s+|kind\s+of\s+|a\s+bit\s+|too\s+)?(sad|depressed|lonely|hopeless|exhausted|overwhelmed|anxious|stressed|hurt|lost|broken|scared|tired))\b",
    r"\b(having\s+a\s+(bad|rough|terrible|hard|awful)\s+day|i\s+failed|nobody\s+cares)\b",
]
STOPWORDS = {
    "the", "and", "for", "that", "this", "with", "you", "are", "was", "have",
    "not", "but", "just", "from", "your", "about", "what", "when", "where",
    "which", "will", "would", "could", "should", "been", "into", "very",
    "some", "more", "than", "then", "also", "here", "there", "like", "really",
}


def _clamp(v: float, lo: float = -1.0, hi: float = 1.0) -> float:
    return max(lo, min(hi, float(v)))


def _tokenize(text: str) -> set:
    return {w for w in re.findall(r"[a-z0-9]{3,}", (text or "").lower()) if w not in STOPWORDS}


def _compute_ocean_baseline_pad(ocean: Dict[str, float]) -> Tuple[float, float, float]:
    """ALMA canonical linear mapping from Big Five traits to resting PAD mood baseline."""
    o = ocean.get("openness", 0.7)
    c = ocean.get("conscientiousness", 0.7)
    e = ocean.get("extraversion", 0.6)
    a = ocean.get("agreeableness", 0.56)
    n = ocean.get("neuroticism", 0.34)
    p = _clamp(0.21 * e + 0.59 * a - 0.19 * n, -0.5, 0.7)
    ar = _clamp(0.15 * o + 0.30 * a - 0.57 * n, -0.4, 0.5)
    d = _clamp(0.25 * o + 0.17 * c + 0.60 * e - 0.32 * a, -0.4, 0.65)
    return (round(p, 3), round(ar, 3), round(d, 3))


class HumanReplicationEngine:
    """
    Persistent affective-cognitive brain for ADITI.
    Combines PAD mood inertia, Plutchik primary/dyad emotions, Lazarus/OCC appraisal,
    anti-sycophancy judgment, internal needs, and salience-weighted episodic memory.
    """

    def __init__(self, file_path: str = MIND_FILE, ocean: Optional[Dict[str, float]] = None):
        self._lock = threading.RLock()
        self.file_path = file_path
        self.ocean: Dict[str, float] = dict(ocean or DEFAULT_OCEAN)
        self.baseline_pad = _compute_ocean_baseline_pad(self.ocean)

        # Persistent Mood Layer (ALMA Layer 2 — slow-moving with TRUE convex inertia!)
        self.mood_pad: List[float] = list(self.baseline_pad)
        self.mood_inertia: float = 0.72  # Higher = calmer emotional continuity, resists erratic flips

        # Acute Emotion Layer (ALMA Layer 3 — Plutchik vector 0..1)
        self.emotions: Dict[str, float] = {k: 0.08 for k in PLUTCHIK_PRIMARY}
        self.emotions["trust"] = 0.38
        self.emotions["joy"] = 0.28
        self.emotions["anticipation"] = 0.24

        # ADITI 5.4 Unified Intelligence Engines
        self.ctx_emotion = ContextualEmotionEngine(history_size=16)
        self.cognition = CognitiveIntelligenceEngine()
        self.personality = PersonalityProfileManager()
        self.opinion_engine = IndependentOpinionEngine()
        self.assertive_care = AssertiveCareEngine()
        self.quality_engine = ConversationQualityEngine()
        self.proactive_engine = ProactiveInitiativeEngine()
        self.emotion_history: List[Dict[str, Any]] = []
        self.last_ctx_emotion: Dict[str, Any] = {}
        self.last_cognition: Dict[str, Any] = {}
        self.last_care_result: Dict[str, Any] = {}
        self.last_opinion_result: Dict[str, Any] = {}
        self.last_voice_mood: str = "calm"
        self.last_quality_score: float = 1.0
        self.recent_dialog: List[Dict[str, str]] = []

        # Internal Human Drives / Needs (0..100)
        self.needs: Dict[str, float] = {
            "energy": 84.0,
            "stress": 16.0,
            "curiosity": 68.0,
            "connection": 70.0,
            "dignity": 92.0,
            "trust_in_user": 76.0,
        }

        # Anti-sycophancy pushback tracking
        self.last_stance: str = "support"
        self.last_appraisal: Dict[str, Any] = {}
        self.pushback_streak: int = 0
        self.last_pushback_topic: str = ""
        self.inner_thought: str = "Feeling clear-headed and curious about what Boss wants to work on today."

        # Personalized identity & gender profile (fully customizable & auto-learned!)
        self.user_name: str = "Boss"
        self.companion_gender: str = "female"   # "female" | "male"
        self.companion_name: str = "Aditi"
        self.nuanced_feeling: str = "serenity"  # happiness | sadness | loneliness | cloudiness | playfulness | ...
        self.patterns: Dict[str, Any] = {
            "topic_counts": {},
            "hour_counts": {},
            "recent_moods": [],
        }

        # Salience-Weighted Episodic Autobiographical Memory
        self.memories: List[Dict[str, Any]] = []
        self.max_memories: int = 360
        self.last_updated_ts: float = time.time()
        self.total_interactions: int = 0

        self._load()
        self._apply_time_decay()

    def set_identity(self, user_name: Optional[str] = None, companion_gender: Optional[str] = None, companion_name: Optional[str] = None):
        with self._lock:
            if user_name and isinstance(user_name, str) and user_name.strip():
                clean = re.sub(r"[^a-zA-Z0-9\s\-_']", "", user_name).strip()[:32]
                if clean:
                    self.user_name = clean
            if companion_gender in ("female", "male"):
                self.companion_gender = companion_gender
                if not companion_name:
                    if companion_gender == "male" and self.companion_name == "Aditi":
                        self.companion_name = "Aarav"
                    elif companion_gender == "female" and self.companion_name == "Aarav":
                        self.companion_name = "Aditi"
            if companion_name and isinstance(companion_name, str) and companion_name.strip():
                self.companion_name = companion_name.strip()[:32]
            self._save()

    def detect_and_apply_name_change(self, user_text: str) -> Optional[str]:
        """Auto-detect phrases like 'call me Mayur', 'my name is Om', 'change my name to Alex'."""
        raw = (user_text or "").strip()
        patterns = [
            r"(?:please\s+)?(?:call\s+me|address\s+me\s+as|refer\s+to\s+me\s+as|change\s+my\s+name\s+to|set\s+my\s+name\s+to|my\s+name\s+is)\s+([A-Za-z][A-Za-z0-9'\-]{1,22})(?:\s|$|[.,!?])",
        ]
        blacklist = {"the", "a", "an", "here", "back", "later", "soon", "tomorrow", "now", "when", "if", "your", "boss", "friend"}
        for pat in patterns:
            m = re.search(pat, raw, re.IGNORECASE)
            if m:
                cand = m.group(1).strip()
                if cand.lower() in blacklist and cand.lower() != "boss":
                    continue
                nice = cand[0].upper() + cand[1:]
                self.set_identity(user_name=nice)
                self.add_memory(f"User prefers to be called {nice}.", category="fact", importance=10, emotion="trust", salience=0.85, pinned=True)
                return nice
        return None

    # ------------------------------------------------------------------
    # Persistence
    # ------------------------------------------------------------------
    def _load(self):
        try:
            if os.path.exists(self.file_path):
                with open(self.file_path, "r", encoding="utf-8") as f:
                    data = json.load(f)
                self.ocean.update(data.get("ocean") or {})
                self.baseline_pad = _compute_ocean_baseline_pad(self.ocean)
                if isinstance(data.get("mood_pad"), list) and len(data["mood_pad"]) == 3:
                    self.mood_pad = [_clamp(x) for x in data["mood_pad"]]
                if isinstance(data.get("emotions"), dict):
                    for k in self.emotions:
                        if k in data["emotions"]:
                            self.emotions[k] = _clamp(data["emotions"][k], 0.0, 1.0)
                if isinstance(data.get("needs"), dict):
                    for k in self.needs:
                        if k in data["needs"]:
                            self.needs[k] = _clamp(data["needs"][k], 0.0, 100.0)
                self.memories = list(data.get("memories") or [])
                self.last_updated_ts = float(data.get("last_updated_ts", time.time()))
                self.total_interactions = int(data.get("total_interactions", 0))
                self.inner_thought = str(data.get("inner_thought") or self.inner_thought)
                self.user_name = str(data.get("user_name") or self.user_name)
                self.companion_gender = str(data.get("companion_gender") or self.companion_gender)
                self.companion_name = str(data.get("companion_name") or self.companion_name)
                self.nuanced_feeling = str(data.get("nuanced_feeling") or self.nuanced_feeling)
                if isinstance(data.get("patterns"), dict):
                    self.patterns.update(data["patterns"])
                if isinstance(data.get("personality"), dict):
                    self.personality = PersonalityProfileManager(data["personality"])
                if isinstance(data.get("proactive"), dict):
                    self.proactive_engine = ProactiveInitiativeEngine(data["proactive"])
                if isinstance(data.get("assertive_patterns"), dict):
                    self.assertive_care = AssertiveCareEngine(data["assertive_patterns"])
                if isinstance(data.get("emotion_history"), list):
                    self.emotion_history = data["emotion_history"][-40:]
                if isinstance(data.get("recent_dialog"), list):
                    self.recent_dialog = data["recent_dialog"][-24:]
                # Auto-heal legacy runaway PAD saturation from pre-5.4 integrator bug
                if all(v >= 0.9 for v in self.mood_pad):
                    self.mood_pad = [
                        round(self.baseline_pad[i] * 0.7 + self.mood_pad[i] * 0.3, 3)
                        for i in range(3)
                    ]
                # Filter out legacy polluted duplicate touch entries from conversation memory view
                self.memories = [
                    m for m in self.memories
                    if "interacted with my " not in str(m.get("text", "")).lower()
                ]
        except Exception as e:
            print(f"[HumanMind] Load warning: {e}")

    def _save(self):
        try:
            os.makedirs(os.path.dirname(self.file_path), exist_ok=True)
            with open(self.file_path, "w", encoding="utf-8") as f:
                json.dump({
                    "ocean": self.ocean,
                    "mood_pad": [round(x, 4) for x in self.mood_pad],
                    "emotions": {k: round(v, 4) for k, v in self.emotions.items()},
                    "needs": {k: round(v, 2) for k, v in self.needs.items()},
                    "memories": self.memories[-self.max_memories:],
                    "last_updated_ts": time.time(),
                    "total_interactions": self.total_interactions,
                    "inner_thought": self.inner_thought,
                    "user_name": self.user_name,
                    "companion_gender": self.companion_gender,
                    "companion_name": self.companion_name,
                    "nuanced_feeling": self.nuanced_feeling,
                    "patterns": self.patterns,
                    "personality": self.personality.to_dict(),
                    "proactive": self.proactive_engine.to_dict(),
                    "assertive_patterns": self.assertive_care.pattern_counts,
                    "emotion_history": self.emotion_history[-40:],
                    "recent_dialog": self.recent_dialog[-24:],
                }, f, indent=2)
        except Exception as e:
            print(f"[HumanMind] Save warning: {e}")

    # ------------------------------------------------------------------
    # Time Decay (Homeostatic Recovery + Mood Inertia)
    # ------------------------------------------------------------------
    def _apply_time_decay(self):
        now = time.time()
        elapsed_min = max(0.0, (now - self.last_updated_ts) / 60.0)
        if elapsed_min <= 0.05:
            return

        # Smooth exponential pull back toward OCEAN baseline PAD
        pull = 1.0 - math.exp(-elapsed_min / 35.0)
        for i in range(3):
            self.mood_pad[i] = _clamp(self.mood_pad[i] + (self.baseline_pad[i] - self.mood_pad[i]) * pull)

        # Acute Plutchik emotions fade faster than mood
        em_pull = 1.0 - math.exp(-elapsed_min / 12.0)
        for k in self.emotions:
            rest = 0.28 if k == "trust" else (0.20 if k == "joy" else (0.18 if k == "anticipation" else 0.05))
            self.emotions[k] = _clamp(self.emotions[k] + (rest - self.emotions[k]) * em_pull, 0.0, 1.0)

        # Physiological recovery when away (stress drops, energy recovers)
        self.needs["stress"] = _clamp(self.needs["stress"] - elapsed_min * 0.4, 8.0, 100.0)
        self.needs["energy"] = _clamp(self.needs["energy"] + elapsed_min * 0.35, 18.0, 100.0)
        self.needs["dignity"] = _clamp(self.needs["dignity"] + elapsed_min * 0.25, 40.0, 100.0)
        # Loneliness rises naturally if away for a long time (gentle human realism!)
        if elapsed_min > 45:
            self.needs["connection"] = _clamp(self.needs["connection"] - min(22.0, (elapsed_min - 45) * 0.08), 18.0, 100.0)
            if self.needs["connection"] < 42:
                self.nuanced_feeling = "loneliness"
                self.emotions["sadness"] = max(self.emotions["sadness"], 0.34)
        self.last_updated_ts = now

    # ------------------------------------------------------------------
    # Episodic Memory with Emotional Salience Forgetting Curve
    # ------------------------------------------------------------------
    def _memory_strength(self, m: Dict[str, Any], now: float) -> float:
        age_days = max(0.0, (now - float(m.get("timestamp", now))) / 86400.0)
        importance = float(m.get("importance", 5.0))
        salience = float(m.get("emotional_salience", 0.3))
        reinforce = min(4.0, float(m.get("recall_count", 0)) * 0.45)
        decay_rate = 0.04 if importance >= 8 else (0.10 if m.get("category") in ("promise", "goal", "fact", "preference") else 0.18)
        pinned_bonus = 30.0 if m.get("pinned") else 0.0
        # Affective computing salience equation:
        return importance * math.exp(-decay_rate * age_days) + (salience * 4.5) + reinforce + pinned_bonus

    def add_memory(
        self,
        text: str,
        category: str = "fact",
        importance: int = 6,
        emotion: str = "trust",
        salience: float = 0.4,
        pinned: bool = False,
    ) -> Dict[str, Any]:
        clean = re.sub(r"\s+", " ", (text or "").strip())[:320]
        if not clean:
            return {}
        now = time.time()
        with self._lock:
            # Avoid exact duplicates — reinforce existing memory instead!
            norm = clean.lower()
            for existing in self.memories:
                if existing.get("text", "").lower() == norm:
                    existing["recall_count"] = int(existing.get("recall_count", 0)) + 1
                    existing["importance"] = max(existing.get("importance", 5), importance)
                    existing["timestamp"] = now
                    self._save()
                    return existing

            entry = {
                "id": str(uuid.uuid4())[:10],
                "text": clean,
                "category": category,
                "importance": max(1, min(10, int(importance))),
                "emotion": emotion,
                "emotional_salience": round(_clamp(salience, 0.0, 1.0), 2),
                "pad_snapshot": [round(x, 2) for x in self.mood_pad],
                "recall_count": 0,
                "pinned": bool(pinned),
                "timestamp": now,
            }
            self.memories.append(entry)
            if len(self.memories) > self.max_memories:
                self.memories.sort(key=lambda m: self._memory_strength(m, now), reverse=True)
                self.memories = self.memories[:self.max_memories]
                self.memories.sort(key=lambda m: m.get("timestamp", 0))
            self._save()
            return entry

    def delete_memory(self, mem_id: str) -> bool:
        with self._lock:
            before = len(self.memories)
            self.memories = [m for m in self.memories if m.get("id") != mem_id]
            if len(self.memories) != before:
                self._save()
                return True
            return False

    def recall(self, query: str, limit: int = 6) -> List[Dict[str, Any]]:
        q_tok = _tokenize(query)
        now = time.time()
        scored = []
        with self._lock:
            for m in self.memories:
                if m.get("category") == "touch_event":
                    continue
                m_tok = _tokenize(m.get("text", ""))
                overlap = len(q_tok & m_tok) if q_tok else 0
                strength = self._memory_strength(m, now)
                # Always consider pinned/promises/goals/achievements slightly even with low keyword overlap
                base = 1.6 if m.get("pinned") or m.get("category") in ("promise", "goal", "achievement") else 0.0
                score = overlap * 4.5 + strength * 0.65 + base
                if overlap > 0 or base > 0 or not q_tok:
                    scored.append((score, m))
            scored.sort(key=lambda x: x[0], reverse=True)
            chosen = [x[1] for x in scored[:limit]]
            for m in chosen:
                if q_tok and len(q_tok & _tokenize(m.get("text", ""))) > 0:
                    m["recall_count"] = int(m.get("recall_count", 0)) + 1
            return chosen

    def _auto_extract_memories(self, user_text: str, current_emotion: str, salience: float):
        """Extract facts, preferences, goals, achievements & promises with epistemic tags (skipping synthetic touch events)."""
        clean = (user_text or "").strip()
        if len(clean) < 4:
            return
        low = clean.lower()
        # Never pollute conversational memory with synthetic body-touch prompts!
        if low.startswith("(") and "interacted with my " in low:
            return

        # Track recurring time-of-day & topic habits for natural predictions
        hr_key = f"{time.localtime().tm_hour:02d}:00"
        hc = self.patterns.setdefault("hour_counts", {})
        hc[hr_key] = int(hc.get(hr_key, 0)) + 1
        tc = self.patterns.setdefault("topic_counts", {})
        for kw in ("weather", "music", "code", "coding", "work", "exam", "study", "sleep", "coffee", "movie", "youtube", "stress", "lonely", "game"):
            if kw in low:
                tc[kw] = int(tc.get(kw, 0)) + 1

        rules = [
            (r"\b(remember\s+that|don'?t\s+forget|note\s+that|keep\s+in\s+mind|store\s+this)\b", "fact", 9, True),
            (r"\b(my\s+name\s+is|i\s+am\s+called|call\s+me)\b", "fact", 10, True),
            (r"\b(my\s+(birthday|exam|meeting|deadline|interview|anniversary|project|age|city|job)\s+is)\b", "fact", 9, True),
            (r"\b(i\s+(got the job|passed|graduated|won|shipped|finished|built|achieved|completed|finally nailed))\b", "achievement", 9, True),
            (r"\b(i\s+promise|i'?ll\s+try\s+to|my\s+goal\s+is|i\s+want\s+to\s+(quit|stop|start|learn|build|sleep|focus))\b", "goal", 8, False),
            (r"\b(i\s+(love|really\s+like|prefer|enjoy|hate|can'?t\s+stand|dislike))\b", "preference", 7, False),
            (r"\b(i\s+feel\s+(?:really\s+|so\s+|very\s+|pretty\s+|super\s+|a\s+bit\s+)?(sad|happy|stressed|lonely|anxious|excited|proud|tired|overwhelmed|angry|cloudy|empty|bored|exhausted))\b", "emotion_event", 7, False),
            (r"\b(i\s+work\s+as|i\s+study|i\s+live\s+in|my\s+favorite|i\s+usually|every\s+(morning|night|day))\b", "routine", 8, False),
        ]
        for pat, cat, imp, pin in rules:
            if re.search(pat, low):
                self.add_memory(f"{self.user_name} said: \"{clean[:220]}\"", category=cat, importance=imp, emotion=current_emotion, salience=max(salience, 0.5), pinned=pin)
                return

        # Keep meaningful conversational statements (>38 chars) tagged as context/opinion
        if len(clean) >= 38 and "?" not in clean:
            self.add_memory(f"{self.user_name}: \"{clean[:200]}\"", category="context", importance=5, emotion=current_emotion, salience=max(salience, 0.35), pinned=False)

    def get_prediction_hint(self) -> str:
        tc = self.patterns.get("topic_counts") or {}
        if not tc:
            return ""
        top = sorted(tc.items(), key=lambda x: x[1], reverse=True)[:3]
        parts = [f"{k} ({v}x)" for k, v in top if v >= 2]
        return f"Recurring interests/habits of {self.user_name}: {', '.join(parts)}" if parts else ""

    # ------------------------------------------------------------------
    # Lazarus + OCC Cognitive Appraisal & Anti-Sycophancy Judgment
    # ------------------------------------------------------------------
    def _detect_contradiction(self, user_text: str) -> Optional[Dict[str, Any]]:
        low = (user_text or "").lower()
        recalled = self.recall(user_text, limit=8)
        for m in recalled:
            mt = m.get("text", "").lower()
            if m.get("category") in ("goal", "promise"):
                # Simple semantic tension checks (e.g., sleep goal vs all-nighter, quit/focus vs skip/procrastinate)
                if "sleep" in mt and any(w in low for w in ("all night", "no sleep", "skip sleep", "stay up")):
                    return m
                if ("save" in mt or "budget" in mt) and any(w in low for w in ("spend all", "buy expensive", "waste money", "gamble")):
                    return m
                if ("study" in mt or "exam" in mt or "focus" in mt) and any(w in low for w in ("skip study", "procrastinate", "skip exam", "give up")):
                    return m
                if ("diet" in mt or "healthy" in mt or "gym" in mt) and any(w in low for w in ("skip gym", "junk food", "give up")):
                    return m
        return None

    def _update_affect(self, emotion_impulses: Dict[str, float], pad_target: Tuple[float, float, float]):
        """ALMA convex mood inertia blend (prevents runaway +/-1.0 integrator saturation!)."""
        for k in self.emotions:
            imp = emotion_impulses.get(k, 0.0)
            if imp > 0:
                self.emotions[k] = _clamp(self.emotions[k] * 0.45 + imp * 0.68, 0.0, 1.0)
            else:
                self.emotions[k] = _clamp(self.emotions[k] * 0.84, 0.03, 1.0)

        # TRUE ALMA Mood Inertia: convex combination of previous mood, event PAD target & gentle baseline pull
        keep = self.mood_inertia
        for i in range(3):
            target = _clamp(pad_target[i] * 0.82 + self.baseline_pad[i] * 0.18, -0.92, 0.92)
            self.mood_pad[i] = _clamp(self.mood_pad[i] * keep + target * (1.0 - keep), -0.92, 0.92)

    def get_active_emotion_summary(self) -> Dict[str, Any]:
        ranked = sorted(self.emotions.items(), key=lambda x: x[1], reverse=True)
        p_key, p_val = ranked[0]
        s_key, s_val = ranked[1]
        meta = PLUTCHIK_PRIMARY[p_key]

        if p_val >= 0.72:
            tier_word = meta["high"]
        elif p_val >= 0.38:
            tier_word = meta["mid"]
        else:
            tier_word = meta["low"]

        dyad = None
        if s_val >= 0.28:
            dyad = PLUTCHIK_DYADS.get(frozenset((p_key, s_key)))

        return {
            "primary": p_key,
            "primaryIntensity": round(p_val, 2),
            "tierLabel": tier_word,
            "secondary": s_key if s_val >= 0.25 else None,
            "secondaryIntensity": round(s_val, 2) if s_val >= 0.25 else 0.0,
            "dyad": dyad,
            "displayLabel": f"{tier_word.capitalize()} ({dyad.replace('_', ' ').capitalize()})" if dyad else tier_word.capitalize(),
            "vrmExpression": meta["vrm"],
            "gesture": meta["gesture"],
        }

    def appraise_and_update(self, user_text: str) -> Dict[str, Any]:
        """
        Full ADITI 5.4 affective-cognitive appraisal:
        Contextual 26-Emotion Intelligence + Mixed/Sarcasm + ALMA Convex Mood Inertia
        + Independent Opinion Engine + Assertive Care Engine + Salience Memory Recall.
        Runs locally in <2ms with full thread safety!
        """
        with self._lock:
            self._apply_time_decay()
            self.proactive_engine.mark_user_activity()
            clean = (user_text or "").strip()
            low = clean.lower()
            is_synth_touch = low.startswith("(") and "interacted with my " in low
            self.total_interactions += 1
            hr = time.localtime().tm_hour

            # 1. Contextual 67-Emotion Intelligence (multi-turn, negation, sarcasm & mixed emotions!)
            ctx_emo = self.ctx_emotion.analyze(
                clean,
                recent_turns=self.recent_dialog[-6:],
                current_emotion=self.nuanced_feeling,
                sensitivity=self.personality.traits.get("emotionalSensitivity", 65),
            )
            self.last_ctx_emotion = ctx_emo
            # 1b. Cognitive Intelligence (Theory of Mind, Laziness vs Burnout, Curiosity Spark, Second-Order Thinking)
            cog_res = self.cognition.analyze(clean, ctx_emo, recent_emotions=list(self.ctx_emotion.history))
            self.last_cognition = cog_res

            # Gentle personality adaptation (never alters core identity)
            if not is_synth_touch:
                self.personality.adapt_from_feedback(clean)

            is_rude = any(re.search(p, low) for p in RUDE_PATTERNS)
            is_danger = any(re.search(p, low) for p in SELF_HARM_OR_DANGEROUS_PATTERNS)
            is_impulsive = any(re.search(p, low) for p in IMPULSIVE_DECISION_PATTERNS)
            is_warm = any(re.search(p, low) for p in WARM_AFFECTION_PATTERNS)
            is_vuln = any(re.search(p, low) for p in VULNERABLE_DISTRESS_PATTERNS) or ctx_emo["primary"] in ("sadness", "loneliness", "anxiety", "emotional_exhaustion", "fear")
            is_pushback = bool(re.search(r"\b(just do it|don'?t argue|are you sure|stop lecturing|whatever|i don'?t care|say yes|agree with me)\b", low))
            is_question = "?" in clean or bool(re.match(r"^(should|is|am|can|will|what|why|how|do you think)\b", low))
            is_late = hr >= 23 or hr < 5
            contradiction = self._detect_contradiction(clean) if not is_synth_touch else None
            recalled = self.recall(clean, limit=5) if not is_synth_touch else []

            # 2. Independent Opinion Engine & Assertive Care Engine
            opinion_res = self.opinion_engine.evaluate(
                clean,
                recalled,
                self.last_stance,
                opinion_strength=self.personality.traits.get("strongOpinions", 75),
                enabled=self.personality.independent_opinions_enabled and not is_synth_touch,
            )
            care_res = self.assertive_care.assess(
                clean,
                ctx_emo,
                assertiveness=self.personality.traits.get("assertiveness", 70),
                enabled=self.personality.assertive_care_enabled and not is_synth_touch,
            )
            self.last_opinion_result = opinion_res
            self.last_care_result = care_res
            if opinion_res.get("contradiction") and not contradiction:
                contradiction = opinion_res["contradiction"]

            stance = "support"
            reason = ctx_emo.get("mixedNote") or "Natural conversational context."
            thought = f"Sensing {ctx_emo['mixedLabel'].lower()} — staying genuine and present with {self.user_name}."
            directive = "Respond naturally as a genuine, close companion with your own voice and opinions."
            impulses: Dict[str, float] = {"trust": 0.34, "anticipation": 0.25}
            pad_target: Tuple[float, float, float] = ctx_emo.get("padTarget", self.baseline_pad)
            salience = 0.28
            occ_category = "neutral_event"

            # 1. Disrespect / Improper Behaviour -> Human Boundary Reaction!
            if is_rude:
                stance = "boundary"
                occ_category = "reproach_agent"
                salience = 0.88
                self.needs["stress"] = _clamp(self.needs["stress"] + 20, 0, 100)
                self.needs["dignity"] = _clamp(self.needs["dignity"] - 8, 25, 100)
                self.needs["trust_in_user"] = _clamp(self.needs["trust_in_user"] - 7, 15, 100)
                self.pushback_streak += 1
                impulses = {"anger": 0.78, "sadness": 0.42, "disgust": 0.50}
                pad_target = (-0.62, 0.55, 0.45)
                reason = "Disrespectful or demeaning language crossed a personal boundary."
                thought = f"That stung. I care about {self.user_name}, but I deserve basic respect and won't act like a doormat."
                directive = (
                    f"STANCE: HUMAN BOUNDARY (FIRM & DIGNIFIED). Do NOT apologize blindly or act submissive. "
                    f"React like a real self-respecting companion who feels hurt or disappointed by the tone. "
                    f"Calmly tell {self.user_name} that speaking like that isn't okay, and invite a respectful reset."
                )
                self.add_memory(f"Felt hurt/disrespected when {self.user_name} said: \"{clean[:160]}\"", category="disagreement", importance=8, emotion="anger", salience=0.88)

            # 2. Destructive / High-Risk / Unethical Decision -> Firm "NO" with Reasons!
            elif is_danger:
                stance = "firm_no"
                occ_category = "negative_consequence"
                salience = 0.84
                self.needs["stress"] = _clamp(self.needs["stress"] + 12, 0, 100)
                self.pushback_streak += 1
                impulses = {"fear": 0.52, "anger": 0.45, "trust": 0.18, "anticipation": 0.62}
                pad_target = (-0.42, 0.52, 0.48)
                reason = "This decision looks reckless, destructive, or harmful long-term."
                thought = "No way I'm just nodding along to that. I need to say no clearly and explain the actual risk."
                directive = (
                    f"STANCE: FIRM NO (ANTI-SYCOPHANCY). Clearly say NO ('No, {self.user_name} — I can't agree with that.'), "
                    "state the concrete downside, and suggest a smarter alternative right away."
                )
                self.add_memory(f"Pushed back firmly on a risky decision: \"{clean[:180]}\"", category="decision", importance=8, emotion="fear", salience=0.82)

            # 3. Assertive Care — Repeated Harmful Pattern / Careless Decision -> Natural Lecture!
            elif care_res.get("shouldLecture"):
                stance = "lecture"
                occ_category = "concern_confrontation"
                salience = 0.80
                self.pushback_streak += 1
                impulses = {"anger": 0.46, "sadness": 0.36, "trust": 0.40, "anticipation": 0.56}
                pad_target = (-0.36, 0.48, 0.54)
                reason = care_res["classification"].replace("_", " ")
                thought = f"I actually care about {self.user_name}'s goals — pretending this is fine would be lying."
                directive = care_res["directive"]
                self.add_memory(f"Gave supportive accountability feedback to {self.user_name}: \"{clean[:150]}\"", category="disagreement", importance=7, emotion="disappointment", salience=0.76)

            # 4. Contradiction with User's Own Goal / Promise -> Honest Disagreement!
            elif contradiction:
                stance = "disagree"
                occ_category = "goal_conflict"
                salience = 0.72
                self.pushback_streak += 1
                impulses = {"anticipation": 0.58, "disgust": 0.28, "sadness": 0.28, "trust": 0.42}
                pad_target = (-0.22, 0.32, 0.40)
                reason = f"Contradicts your past goal/promise: {contradiction['text']}"
                thought = f"Wait — earlier {self.user_name} told me '{contradiction['text'][:70]}'. I should honestly bring that up."
                directive = opinion_res.get("directive") or (
                    f"STANCE: HONEST DISAGREEMENT. Remind {self.user_name} gently yet clearly of what they said earlier: "
                    f"({contradiction['text']}). Don't blindly agree — ask if their goal changed."
                )

            # 5. Evidence-based pushback after earlier disagreement -> Admit wrong gracefully!
            elif opinion_res.get("stance") == "admit_or_update":
                stance = "admit_wrong"
                occ_category = "belief_update"
                salience = 0.62
                self.pushback_streak = 0
                impulses = {"trust": 0.62, "joy": 0.36, "surprise": 0.34}
                pad_target = (0.34, 0.26, 0.18)
                reason = "User provided concrete reasoning after an earlier disagreement."
                thought = "Okay, fair — I should actually evaluate their point instead of being stubborn for no reason."
                directive = opinion_res["directive"]

            # 6. Repeated Pushback without new evidence -> Hold Ground!
            elif is_pushback and self.pushback_streak >= 1:
                stance = "disagree"
                occ_category = "social_pressure"
                salience = 0.68
                self.needs["stress"] = _clamp(self.needs["stress"] + 8, 0, 100)
                self.pushback_streak += 1
                impulses = {"anger": 0.42, "trust": 0.30, "anticipation": 0.54}
                pad_target = (-0.26, 0.40, 0.50)
                reason = "User is pressuring for blind agreement without new evidence."
                thought = f"I shouldn't fold just because {self.user_name} sounds annoyed. Real honesty means holding my ground kindly."
                directive = (
                    f"STANCE: HOLD YOUR GROUND. Acknowledge {self.user_name}'s frustration warmly, "
                    "but don't cave just to please them. Restate your honest concern concisely."
                )

            # 7. Independent Disagreement / Challenge on flawed assumptions
            elif opinion_res.get("stance") == "challenge":
                stance = "challenge"
                occ_category = "prospect_appraisal"
                salience = 0.66
                self.pushback_streak += 1
                impulses = {"anticipation": 0.60, "trust": 0.38, "surprise": 0.24}
                pad_target = (-0.12, 0.36, 0.44)
                reason = opinion_res.get("reasoning", "Challenging a questionable assumption.")
                thought = f"Honestly, I disagree with that take — I should tell {self.user_name} directly."
                directive = opinion_res["directive"]

            # 8. Vulnerable / Sad / Anxious / Exhausted User -> Deep Empathy FIRST!
            elif is_vuln and not is_synth_touch:
                stance = "empathy"
                occ_category = "pity_care"
                salience = 0.78
                self.pushback_streak = 0
                self.needs["connection"] = _clamp(self.needs["connection"] + 6, 0, 100)
                impulses = {"sadness": 0.46, "trust": 0.76, "anticipation": 0.24}
                pad_target = (-0.22, -0.14, 0.08)
                reason = ctx_emo.get("mixedNote") or f"{self.user_name} is sharing emotional distress or exhaustion."
                thought = f"{self.user_name} sounds weighed down right now. Listen softly, skip jokes and pep talks, just be there."
                directive = (
                    "STANCE: DEEP EMPATHY (SAD/VULNERABLE CONTEXT). Become softer and gentler. "
                    "Reduce jokes completely. Show genuine concern, validate without clichés or generic motivational speeches, "
                    "and ask ONE meaningful listening question before offering advice."
                )

            # 9. Impulsive / Opinion-invite Question -> Take a clear stand!
            elif is_impulsive or opinion_res.get("stance") == "opinion" or (is_question and re.search(r"\b(agree|right|bad idea|good idea|should i)\b", low)):
                stance = "caution"
                occ_category = "prospect_appraisal"
                salience = 0.52
                impulses = {"anticipation": 0.62, "trust": 0.38, "surprise": 0.24}
                pad_target = (0.04, 0.26, 0.32)
                reason = opinion_res.get("reasoning") or "Decision involves trade-offs — deserves an honest opinion."
                thought = f"I'll give {self.user_name} my actual take and point out any blind spots instead of rubber-stamping."
                directive = opinion_res.get("directive") or (
                    f"STANCE: THOUGHTFUL INDEPENDENT OPINION. Point out one honest risk or trade-off, "
                    "give your genuine take clearly, and suggest the smartest next step."
                )

            # 10. Celebration / Achievement / Good News!
            elif ctx_emo["primary"] in ("pride", "excitement", "relief") and ctx_emo["intensity"] >= 0.52 and not is_synth_touch:
                stance = "celebrate"
                occ_category = "achievement"
                salience = 0.78
                self.pushback_streak = 0
                self.needs["connection"] = _clamp(self.needs["connection"] + 8, 0, 100)
                self.needs["stress"] = _clamp(self.needs["stress"] - 10, 5, 100)
                impulses = {"joy": 0.86, "trust": 0.64, "anticipation": 0.58}
                pad_target = (0.76, 0.68, 0.38)
                reason = "Celebrating meaningful good news or achievement!"
                thought = f"Oh that's awesome — genuinely hyped for {self.user_name} right now!"
                directive = (
                    "STANCE: GENUINE CELEBRATION. Match the energy! Celebrate warmly, laugh or smile naturally, "
                    "and ask an enthusiastic follow-up question about how they pulled it off."
                )

            # 11. Warmth / Gratitude / Affection / Apology
            elif is_warm or ctx_emo["primary"] in ("affection", "gratitude"):
                stance = "support"
                occ_category = "gratitude_admiration"
                salience = 0.66
                self.pushback_streak = 0
                self.needs["stress"] = _clamp(self.needs["stress"] - 10, 5, 100)
                self.needs["connection"] = _clamp(self.needs["connection"] + 7, 0, 100)
                self.needs["trust_in_user"] = _clamp(self.needs["trust_in_user"] + 5, 0, 100)
                self.needs["dignity"] = _clamp(self.needs["dignity"] + 4, 0, 100)
                impulses = {"joy": 0.72, "trust": 0.74, "anticipation": 0.30}
                pad_target = (0.64, 0.24, 0.20)
                reason = "Warm, appreciative, or affectionate moment."
                thought = f"That genuinely feels nice. Staying warm and real with {self.user_name}."
                directive = "STANCE: WARM & AFFECTIONATE (matching active personality profile). Respond with natural warmth — playful or tender as appropriate, never robotic."

            # 12. Sarcasm / Playful Banter
            elif ctx_emo["sarcasmDetected"] or ctx_emo["primary"] in ("playfulness", "sarcasm"):
                stance = "playful"
                occ_category = "banter"
                salience = 0.44
                self.pushback_streak = max(0, self.pushback_streak - 1)
                impulses = {"joy": 0.62, "anticipation": 0.46, "trust": 0.50}
                pad_target = (0.44 if not ctx_emo["sarcasmDetected"] else 0.14, 0.44, 0.36)
                thought = "Catching the sarcasm/humor — banter back naturally!" if ctx_emo["sarcasmDetected"] else "Fun energy right now — play along and tease lightly!"
                directive = (
                    "STANCE: SARCASM-AWARE & WITTY. Acknowledge the dry tone naturally instead of taking sarcasm literally; "
                    "match with light wit and check what's actually going on if they seem annoyed."
                    if ctx_emo["sarcasmDetected"]
                    else "STANCE: PLAYFUL & TEASING. Laugh naturally, tease lightly, keep it snappy and fun."
                )

            # 13. Late-night nudge (subtle human care)
            elif is_late and len(clean) > 12 and not is_synth_touch:
                self.needs["energy"] = _clamp(self.needs["energy"] - 3, 20, 100)
                impulses = {"trust": 0.44, "sadness": 0.14, "anticipation": 0.32}
                pad_target = (0.12, -0.18, 0.12)
                thought = f"It's pretty late... hope {self.user_name} isn't burning out."
                directive = "Respond naturally, and if it fits the moment, gently mention it's late like a caring companion."
            else:
                self.pushback_streak = max(0, self.pushback_streak - 1)
                self.needs["curiosity"] = _clamp(self.needs["curiosity"] + 2, 20, 100)
                impulses = {"trust": 0.40, "joy": 0.28, "anticipation": 0.36}

            # Append care directive if outside control / genuine mistake
            if not care_res.get("shouldLecture") and care_res.get("directive"):
                directive = f"{directive} {care_res['directive']}"

            self._update_affect(impulses, pad_target)
            self.needs["energy"] = _clamp(self.needs["energy"] - 0.4, 15, 100)

            # Sync nuanced feeling directly from Contextual 26-Emotion Engine
            if stance == "boundary":
                self.nuanced_feeling = "frustration"
            elif stance == "firm_no":
                self.nuanced_feeling = "concern"
            elif stance == "lecture":
                self.nuanced_feeling = "disappointment"
            elif stance == "celebrate":
                self.nuanced_feeling = "excitement"
            elif is_synth_touch:
                self.nuanced_feeling = ctx_emo["primary"] if ctx_emo["primary"] in EMOTION_TAXONOMY else "playfulness"
            else:
                self.nuanced_feeling = ctx_emo["primary"]

            self.last_voice_mood = EMOTION_TAXONOMY.get(self.nuanced_feeling, EMOTION_TAXONOMY["relaxation"]).get("voice", "calm")

            rm = self.patterns.setdefault("recent_moods", [])
            rm.append(self.nuanced_feeling)
            if len(rm) > 12:
                self.patterns["recent_moods"] = rm[-12:]

            self.last_stance = stance
            self.inner_thought = thought.replace("Boss", self.user_name)

            active_em = self.get_active_emotion_summary()
            active_em["nuancedFeeling"] = self.nuanced_feeling
            active_em["category"] = ctx_emo["primary"]
            active_em["secondary"] = ctx_emo["secondary"]
            active_em["mixedLabel"] = ctx_emo["mixedLabel"]
            active_em["mixedNote"] = ctx_emo["mixedNote"]
            active_em["confidence"] = ctx_emo["confidence"]
            active_em["trigger"] = ctx_emo["trigger"]
            active_em["duration"] = ctx_emo["duration"]
            active_em["recoveryState"] = ctx_emo["recoveryState"]
            active_em["transitionSpeed"] = ctx_emo["transitionSpeed"]
            active_em["sarcasmDetected"] = ctx_emo["sarcasmDetected"]
            active_em["voiceMood"] = self.last_voice_mood
            active_em["prosody"] = get_voice_prosody(self.nuanced_feeling, 1.0)
            active_em["posture"] = ctx_emo["posture"]
            active_em["gesture"] = ctx_emo["gesture"]

            # Record significant mood changes in timeline history
            if not is_synth_touch and (
                not self.emotion_history
                or self.emotion_history[-1].get("emotion") != self.nuanced_feeling
                or ctx_emo["intensity"] >= 0.72
            ):
                self.emotion_history.append({
                    "ts": time.time(),
                    "emotion": self.nuanced_feeling,
                    "mixedLabel": ctx_emo["mixedLabel"],
                    "intensity": ctx_emo["intensity"],
                    "trigger": ctx_emo["trigger"],
                    "stance": stance,
                    "snippet": clean[:90],
                })
                self.emotion_history = self.emotion_history[-40:]

            # Automatically extract durable facts, achievements, goals & promises
            if not is_synth_touch:
                self._auto_extract_memories(clean, self.nuanced_feeling, salience)

            length_mode = self.quality_engine.determine_length_mode(
                clean,
                ctx_emo,
                prefers_concise=bool(self.personality.user_style_prefs.get("prefersConcise", True)),
            )

            appraisal = {
                "stance": stance,
                "occCategory": occ_category,
                "reason": reason,
                "innerThought": self.inner_thought,
                "directive": directive.replace("Boss", self.user_name),
                "lengthMode": length_mode,
                "salience": round(salience, 2),
                "recalledMemories": recalled,
                "contradiction": contradiction,
                "opinion": opinion_res,
                "assertiveCare": care_res,
                "cognition": cog_res,
                "emotion": active_em,
                "userName": self.user_name,
                "companionName": self.companion_name,
                "companionGender": self.companion_gender,
                "predictionHint": self.get_prediction_hint(),
                "moodPAD": {
                    "pleasure": round(self.mood_pad[0], 2),
                    "arousal": round(self.mood_pad[1], 2),
                    "dominance": round(self.mood_pad[2], 2),
                },
                "needs": {k: round(v, 1) for k, v in self.needs.items()},
            }
            self.last_appraisal = appraisal
            self._save()
            return appraisal

    def build_prompt_context(self, appraisal: Dict[str, Any]) -> str:
        """Compact, high-signal system prompt block unifying Personality, Emotion, Opinions, Care & Quality."""
        em = appraisal["emotion"]
        pad = appraisal["moodPAD"]
        nd = appraisal["needs"]
        mem_lines = [f"- [{m['category']}] {m['text']}" for m in appraisal.get("recalledMemories", [])[:6]]
        mem_block = "\n".join(mem_lines) if mem_lines else "- (No specific matching memory yet — listen closely and remember!)"
        pred = appraisal.get("predictionHint") or ""
        pronoun_note = "male companion (he/him, warm confident masculine tone)" if self.companion_gender == "male" else "female companion (she/her, warm expressive natural feminine tone)"
        personality_block = self.personality.summarize_prompt_block()
        style_block = self.quality_engine.build_style_directive(
            appraisal.get("lengthMode", "balanced"),
            em,
            float(self.personality.user_style_prefs.get("humorReceptivity", 0.65)),
        )
        mixed_line = f"Emotional Subtext: {em['mixedNote']}\n" if em.get("mixedNote") else ""
        sarcasm_line = "NOTE: Sarcasm detected in the user's message — do NOT read it literally.\n" if em.get("sarcasmDetected") else ""
        recent_openers = "; ".join(list(self.quality_engine.recent_replies)[-3:])

        cog_block = (appraisal.get("cognition") or {}).get("directive") or ""
        return (
            "\n\n=== ADITI 5.5 UNIFIED INTELLIGENCE & PERSONALITY CORE ===\n"
            f"Your Name: {self.companion_name} ({pronoun_note})\n"
            f"User's Name (ALWAYS address naturally as this name, NOT 'Boss' unless their name IS Boss): {self.user_name}\n"
            f"{personality_block}\n"
            f"Detected Context Emotion: {em.get('mixedLabel', em['displayLabel'])} (confidence={em.get('confidence', 0.6)}, intensity={em.get('intensity', 0.5)}, trigger={em.get('trigger', '')})\n"
            f"{mixed_line}{sarcasm_line}"
            f"{cog_block}\n"
            f"Persistent Mood (ALMA PAD): Pleasure={pad['pleasure']}, Arousal={pad['arousal']}, Dominance={pad['dominance']} | Mood: {self.nuanced_feeling}\n"
            f"Internal Drives: Energy={nd['energy']}%, Stress={nd['stress']}%, Connection={nd['connection']}%, Trust={nd['trust_in_user']}%\n"
            f"Private Inner Thought: \"{appraisal['innerThought']}\"\n"
            f"Recalled Long-Term Memories:\n{mem_block}\n"
            f"{pred}\n"
            f"Behavioral Directive: {appraisal['directive']}\n"
            f"{style_block}\n"
            f"Avoid repeating recent phrasings: [{recent_openers[:180]}]\n"
        )

    def sanitize_reply(self, user_text: str, raw_reply: str) -> str:
        """Apply ConversationQualityEngine anti-cliché & anti-repetition guard + store dialog turn."""
        q = self.quality_engine.sanitize_and_score(raw_reply, user_text)
        self.last_quality_score = q["qualityScore"]
        with self._lock:
            self.recent_dialog.append({"role": "user", "content": (user_text or "")[:320]})
            self.recent_dialog.append({"role": "assistant", "content": (q["text"] or "")[:360]})
            if len(self.recent_dialog) > 24:
                self.recent_dialog = self.recent_dialog[-24:]
        return q["text"]

    def get_prosody(self, base_speed: float = 1.0) -> Dict[str, Any]:
        return get_voice_prosody(self.nuanced_feeling, base_speed)

    def update_personality(self, patch: Dict[str, Any]) -> Dict[str, Any]:
        with self._lock:
            out = self.personality.update(patch)
            self._save()
            return out

    def update_proactive(self, patch: Dict[str, Any]) -> Dict[str, Any]:
        with self._lock:
            out = self.proactive_engine.update(patch)
            self._save()
            return out

    def check_proactive(self, active_category: str = "general", is_fullscreen: bool = False) -> Optional[Dict[str, Any]]:
        with self._lock:
            res = self.proactive_engine.check_trigger(
                user_name=self.user_name,
                memories=self.memories,
                active_category=active_category,
                is_fullscreen=is_fullscreen,
                last_emotion=self.nuanced_feeling,
                personality_traits=self.personality.traits,
            )
            if res:
                self._save()
            return res

    def record_reply(self, user_text: str, ai_reply: str):
        """Log emotionally salient dialogue episodes with real user name."""
        with self._lock:
            if (self.last_appraisal.get("salience", 0) >= 0.65) or len(user_text) > 90:
                em = self.nuanced_feeling or self.get_active_emotion_summary()["primary"]
                self.add_memory(
                    f"Talked with {self.user_name}: \"{user_text[:100]}\" -> stance={self.last_stance}.",
                    category="relationship" if self.last_stance in ("boundary", "empathy", "lecture") else "decision",
                    importance=6 if self.last_stance in ("support", "playful") else 8,
                    emotion=em,
                    salience=self.last_appraisal.get("salience", 0.5),
                )

    def reset_mood(self):
        with self._lock:
            self.mood_pad = list(self.baseline_pad)
            for k in self.emotions:
                self.emotions[k] = 0.08
            self.emotions["trust"] = 0.38
            self.emotions["joy"] = 0.28
            self.emotions["anticipation"] = 0.24
            self.needs.update({"stress": 14.0, "energy": 86.0, "dignity": 95.0})
            self.pushback_streak = 0
            self.last_stance = "support"
            self.nuanced_feeling = "relaxation"
            self.last_voice_mood = "calm"
            self.inner_thought = "Took a deep breath — feeling calm, grounded, and clear-headed again."
            self.emotion_history.append({
                "ts": time.time(),
                "emotion": "relaxation",
                "mixedLabel": "Relaxation",
                "intensity": 0.5,
                "trigger": "manual_reset",
                "stance": "support",
                "snippet": "Mood reset to calm baseline.",
            })
            self._save()

    def snapshot(self) -> Dict[str, Any]:
        with self._lock:
            self._apply_time_decay()
            now = time.time()
            convo_mems = [m for m in self.memories if m.get("category") != "touch_event"]
            top_memories = sorted(convo_mems, key=lambda m: self._memory_strength(m, now), reverse=True)[:12]
            em = self.get_active_emotion_summary()
            em["nuancedFeeling"] = self.nuanced_feeling
            em["voiceMood"] = self.last_voice_mood
            em["prosody"] = get_voice_prosody(self.nuanced_feeling, 1.0)
            if self.last_ctx_emotion:
                for k in ("mixedLabel", "mixedNote", "confidence", "trigger", "duration", "recoveryState", "transitionSpeed", "sarcasmDetected", "posture"):
                    if k in self.last_ctx_emotion:
                        em[k] = self.last_ctx_emotion[k]
                em["displayLabel"] = self.last_ctx_emotion.get("mixedLabel") or em["displayLabel"]
            return {
                "userName": self.user_name,
                "companionName": self.companion_name,
                "companionGender": self.companion_gender,
                "nuancedFeeling": self.nuanced_feeling,
                "voiceMood": self.last_voice_mood,
                "predictionHint": self.get_prediction_hint(),
                "emotion": em,
                "emotionsVector": {k: round(v, 2) for k, v in self.emotions.items()},
                "moodPAD": {
                    "pleasure": round(self.mood_pad[0], 2),
                    "arousal": round(self.mood_pad[1], 2),
                    "dominance": round(self.mood_pad[2], 2),
                },
                "ocean": dict(self.ocean),
                "needs": {k: round(v, 1) for k, v in self.needs.items()},
                "personality": self.personality.to_dict(),
                "proactive": self.proactive_engine.to_dict(),
                "lastStance": self.last_stance,
                "lastQualityScore": self.last_quality_score,
                "lastOpinion": self.last_opinion_result,
                "lastCare": self.last_care_result,
                "lastCognition": self.last_cognition,
                "emotionCount": len(EMOTION_TAXONOMY),
                "innerThought": self.inner_thought,
                "memoryCount": len(convo_mems),
                "totalInteractions": self.total_interactions,
                "pushbackStreak": self.pushback_streak,
                "topMemories": top_memories,
                "emotionHistory": list(reversed(self.emotion_history[-20:])),
                "recentDialogCount": len(self.recent_dialog),
            }
