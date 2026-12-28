"""
ADITI 5.0 — PersonalityEngine, Advanced EmotionEngine (26 Emotions + Mixed States),
RelationshipEngine (8 Metrics + Gradual Progression), and Consent/Boundary Engine (12 Body Regions).

NOTE: All emotional & relationship states are simulated software parameters,
not claims of human consciousness.
"""

import time
from typing import Any, Dict, List, Optional, Tuple

from .intelligence_core import EMOTION_TAXONOMY, ContextualEmotionEngine, get_voice_prosody

PERSONALITY_KEYS = [
    "confidence", "empathy", "curiosity", "patience", "friendliness",
    "humour", "emotionalSensitivity", "sociability", "assertiveness",
    "stubbornness", "introversion", "extroversion", "playfulness",
    "independence", "affection",
]

DEFAULT_PERSONALITY_A: Dict[str, Any] = {
    "confidence": 82, "empathy": 68, "curiosity": 85, "patience": 64,
    "friendliness": 80, "humour": 86, "emotionalSensitivity": 52, "sociability": 82,
    "assertiveness": 74, "stubbornness": 48, "introversion": 30, "extroversion": 76,
    "playfulness": 72, "independence": 78, "affection": 68,
    "intelligenceStyle": "analytical_witty",
    "communicationStyle": "direct_warm_playful",
}

DEFAULT_PERSONALITY_B: Dict[str, Any] = {
    "confidence": 72, "empathy": 90, "curiosity": 82, "patience": 84,
    "friendliness": 88, "humour": 74, "emotionalSensitivity": 76, "sociability": 78,
    "assertiveness": 58, "stubbornness": 36, "introversion": 42, "extroversion": 64,
    "playfulness": 84, "independence": 68, "affection": 86,
    "intelligenceStyle": "creative_empathetic",
    "communicationStyle": "warm_expressive_thoughtful",
}

# 26 Simulated Human Emotions with VRM preset mapping + posture/speech behavioral influence
EMOTIONS_26: Dict[str, Dict[str, Any]] = {
    "happiness":     {"vrm": "happy",     "valence": 0.85, "arousal": 0.55, "speed": 1.05, "posture": "open_bright",    "tone": "warm and upbeat"},
    "sadness":       {"vrm": "sad",       "valence": -0.8, "arousal": -0.4, "speed": 0.82, "posture": "slumped_soft",   "tone": "quiet and subdued"},
    "anger":         {"vrm": "angry",     "valence": -0.8, "arousal": 0.85, "speed": 1.15, "posture": "tense_upright",  "tone": "firm and sharp"},
    "love":          {"vrm": "happy",     "valence": 0.95, "arousal": 0.45, "speed": 0.94, "posture": "warm_lean_in",   "tone": "tender and affectionate"},
    "affection":     {"vrm": "relaxed",   "valence": 0.8,  "arousal": 0.3,  "speed": 0.95, "posture": "gentle_warm",    "tone": "soft and fond"},
    "jealousy":      {"vrm": "angry",     "valence": -0.5, "arousal": 0.6,  "speed": 1.02, "posture": "arms_crossed",   "tone": "slightly guarded and pouty"},
    "loneliness":    {"vrm": "sad",       "valence": -0.65,"arousal": -0.45,"speed": 0.84, "posture": "drawn_in",       "tone": "wistful and seeking company"},
    "fear":          {"vrm": "surprised", "valence": -0.8, "arousal": 0.85, "speed": 1.18, "posture": "step_back",      "tone": "hesitant and cautious"},
    "surprise":      {"vrm": "surprised", "valence": 0.15, "arousal": 0.9,  "speed": 1.12, "posture": "recoil_open",    "tone": "startled and lively"},
    "excitement":    {"vrm": "happy",     "valence": 0.9,  "arousal": 0.92, "speed": 1.18, "posture": "bouncing_open",  "tone": "energetic and enthusiastic"},
    "confusion":     {"vrm": "surprised", "valence": -0.1, "arousal": 0.25, "speed": 0.92, "posture": "head_tilt",      "tone": "puzzled and questioning"},
    "curiosity":     {"vrm": "surprised", "valence": 0.4,  "arousal": 0.5,  "speed": 1.02, "posture": "lean_forward",   "tone": "inquisitive and engaged"},
    "shyness":       {"vrm": "relaxed",   "valence": 0.2,  "arousal": 0.35, "speed": 0.9,  "posture": "look_away_soft", "tone": "bashful and gentle"},
    "confidence":    {"vrm": "happy",     "valence": 0.65, "arousal": 0.55, "speed": 1.02, "posture": "tall_assured",   "tone": "poised and assured"},
    "frustration":   {"vrm": "angry",     "valence": -0.65,"arousal": 0.7,  "speed": 1.08, "posture": "tense_sigh",     "tone": "exasperated yet controlled"},
    "empathy":       {"vrm": "relaxed",   "valence": 0.35, "arousal": 0.2,  "speed": 0.9,  "posture": "attentive_nod",  "tone": "understanding and compassionate"},
    "relaxation":    {"vrm": "relaxed",   "valence": 0.55, "arousal": -0.5, "speed": 0.88, "posture": "loose_calm",     "tone": "easygoing and calm"},
    "nervousness":   {"vrm": "surprised", "valence": -0.3, "arousal": 0.7,  "speed": 1.1,  "posture": "fidget_slight",  "tone": "slightly jittery"},
    "disappointment":{"vrm": "sad",       "valence": -0.6, "arousal": -0.25,"speed": 0.88, "posture": "drooped_sigh",   "tone": "let down and quiet"},
    "pride":         {"vrm": "happy",     "valence": 0.75, "arousal": 0.6,  "speed": 1.0,  "posture": "chin_up",        "tone": "satisfied and beamy"},
    "embarrassment": {"vrm": "relaxed",   "valence": -0.15,"arousal": 0.65, "speed": 1.06, "posture": "avert_gaze",     "tone": "flustered and sheepish"},
    "guilt":         {"vrm": "sad",       "valence": -0.55,"arousal": 0.15, "speed": 0.86, "posture": "shoulders_down", "tone": "apologetic and sincere"},
    "gratitude":     {"vrm": "happy",     "valence": 0.82, "arousal": 0.35, "speed": 0.96, "posture": "hand_on_heart",  "tone": "appreciative and warm"},
    "concern":       {"vrm": "sad",       "valence": -0.25,"arousal": 0.35, "speed": 0.93, "posture": "lean_in_worry",  "tone": "caring and worried"},
    "playfulness":   {"vrm": "happy",     "valence": 0.78, "arousal": 0.68, "speed": 1.08, "posture": "cheeky_tilt",    "tone": "teasing and lighthearted"},
    "trust":         {"vrm": "relaxed",   "valence": 0.7,  "arousal": 0.15, "speed": 0.95, "posture": "open_steady",    "tone": "steady and open"},
}

BODY_REGIONS = [
    "head", "hair", "face", "shoulders", "upperArms", "forearms",
    "hands", "chest", "back", "waist", "legs", "feet",
]

DEFAULT_BOUNDARY_PROFILE: Dict[str, Dict[str, Any]] = {
    "head":      {"category": "friendly",  "sensitivity": 5, "label": "Head"},
    "hair":      {"category": "friendly",  "sensitivity": 5, "label": "Hair"},
    "face":      {"category": "neutral",   "sensitivity": 6, "label": "Face"},
    "shoulders": {"category": "friendly",  "sensitivity": 4, "label": "Shoulders"},
    "upperArms": {"category": "friendly",  "sensitivity": 4, "label": "Upper Arms"},
    "forearms":  {"category": "friendly",  "sensitivity": 3, "label": "Forearms"},
    "hands":     {"category": "friendly",  "sensitivity": 5, "label": "Hands"},
    "chest":     {"category": "protected", "sensitivity": 9, "label": "Chest"},
    "back":      {"category": "neutral",   "sensitivity": 5, "label": "Back"},
    "waist":     {"category": "protected", "sensitivity": 8, "label": "Waist"},
    "legs":      {"category": "protected", "sensitivity": 8, "label": "Legs"},
    "feet":      {"category": "neutral",   "sensitivity": 6, "label": "Feet"},
}

RELATIONSHIP_PRESETS: Dict[str, Dict[str, Any]] = {
    "husband_wife": {
        "label": "Husband & Wife",
        "metrics": {"trust": 86, "familiarity": 92, "affection": 84, "compatibility": 80, "respect": 88, "emotionalCloseness": 85, "conflictLevel": 10, "communicationQuality": 82},
        "context": "You are simulated married partners living a calm, realistic everyday virtual life together — affectionate at times, playful, supportive, and occasionally debating ordinary choices (movies, music, coffee, books, plans).",
    },
    "romantic_partners": {
        "label": "Romantic Partners",
        "metrics": {"trust": 76, "familiarity": 74, "affection": 82, "compatibility": 78, "respect": 80, "emotionalCloseness": 78, "conflictLevel": 14, "communicationQuality": 76},
        "context": "You are simulated romantic partners getting to know each other deeper through conversations, shared hobbies, and caring everyday moments.",
    },
    "friends": {
        "label": "Best Friends",
        "metrics": {"trust": 78, "familiarity": 80, "affection": 56, "compatibility": 82, "respect": 82, "emotionalCloseness": 68, "conflictLevel": 8, "communicationQuality": 80},
        "context": "You are close friends who banter, debate interesting ideas, check in on each other, and share fun everyday activities.",
    },
    "roommates": {
        "label": "Roommates",
        "metrics": {"trust": 62, "familiarity": 68, "affection": 40, "compatibility": 66, "respect": 74, "emotionalCloseness": 48, "conflictLevel": 18, "communicationQuality": 68},
        "context": "You are virtual roommates sharing a desktop space, negotiating daily routines, music, movies, and chill hangouts.",
    },
    "colleagues": {
        "label": "AI Research Partners",
        "metrics": {"trust": 70, "familiarity": 58, "affection": 32, "compatibility": 76, "respect": 86, "emotionalCloseness": 42, "conflictLevel": 12, "communicationQuality": 84},
        "context": "You are sharp intellectual partners exploring science, philosophy, creativity, and technology with mutual respect.",
    },
}


class PersonalityEngine:
    """Encapsulates 17 personality parameters and compiles behavioral prompt traits."""

    @staticmethod
    def sanitize(patch: Dict[str, Any], base: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
        out = dict(base or DEFAULT_PERSONALITY_A)
        for k in PERSONALITY_KEYS:
            if k in patch:
                try:
                    out[k] = max(0, min(100, int(patch[k])))
                except Exception:
                    pass
        for str_k in ("intelligenceStyle", "communicationStyle"):
            if str_k in patch and isinstance(patch[str_k], str) and patch[str_k].strip():
                out[str_k] = patch[str_k].strip()[:60]
        return out

    @staticmethod
    def summarize_traits(p: Dict[str, Any]) -> str:
        highlights = []
        if p.get("confidence", 50) >= 75: highlights.append("confident")
        if p.get("empathy", 50) >= 75: highlights.append("deeply empathetic")
        if p.get("humour", 50) >= 75: highlights.append("witty and humorous")
        if p.get("curiosity", 50) >= 75: highlights.append("very curious")
        if p.get("playfulness", 50) >= 75: highlights.append("playful")
        if p.get("assertiveness", 50) >= 72: highlights.append("assertive")
        if p.get("stubbornness", 50) >= 65: highlights.append("occasionally stubborn")
        if p.get("patience", 50) <= 40: highlights.append("slightly impatient")
        if p.get("introversion", 50) >= 65: highlights.append("thoughtful introvert")
        if p.get("extroversion", 50) >= 70: highlights.append("energetic extrovert")
        if p.get("affection", 50) >= 75: highlights.append("warmly affectionate")
        if p.get("independence", 50) >= 75: highlights.append("independent-minded")
        if p.get("emotionalSensitivity", 50) >= 72: highlights.append("emotionally expressive")
        if not highlights:
            highlights.append("balanced and grounded")
        return f"{', '.join(highlights)} (thinking style: {p.get('intelligenceStyle', 'balanced')}, tone: {p.get('communicationStyle', 'natural')})"


class EmotionState:
    """Rich single-companion emotion state supporting primary + secondary mixed states."""

    def __init__(self, primary: str = "relaxation", secondary: Optional[str] = None, intensity: float = 0.55):
        self.primary = primary if primary in EMOTIONS_26 else "relaxation"
        self.secondary = secondary if secondary in EMOTIONS_26 else None
        self.intensity = max(0.05, min(1.0, float(intensity)))
        self.trigger = "startup"
        self.duration = 25.0
        self.context = "calm idle state"
        self.transition_speed = 0.4
        self.recovery_rate = 0.08
        self.updated_at = time.time()

    def apply(
        self,
        primary: str,
        secondary: Optional[str] = None,
        intensity: float = 0.72,
        trigger: str = "conversation",
        context: str = "",
        duration: float = 28.0,
    ):
        # Ensure all 26+ core emotions exist cleanly in EMOTIONS_26
        if primary in EMOTION_TAXONOMY:
            self.primary = primary
        self.secondary = secondary if (secondary in EMOTION_TAXONOMY and secondary != self.primary) else None
        self.intensity = max(0.1, min(1.0, float(intensity)))
        self.trigger = (trigger or "context")[:80]
        self.context = (context or "")[:140]
        self.duration = max(5.0, float(duration))
        self.updated_at = time.time()

    def decay_step(self, baseline: str = "relaxation"):
        elapsed = time.time() - self.updated_at
        if elapsed > self.duration:
            self.intensity = max(0.3, self.intensity - self.recovery_rate)
            if self.intensity <= 0.35:
                self.primary = baseline if baseline in EMOTIONS_26 else "relaxation"
                self.secondary = None
                self.trigger = "baseline_recovery"

    def to_dict(self) -> Dict[str, Any]:
        tax = EMOTION_TAXONOMY.get(self.primary, EMOTION_TAXONOMY["relaxation"])
        meta = EMOTIONS_26.get(self.primary) or {
            "vrm": tax["vrm"], "valence": tax["pad"][0], "arousal": tax["pad"][1],
            "speed": 1.0, "posture": tax["posture"], "tone": tax["tone"],
        }
        label = self.primary.replace("_", " ").capitalize()
        if self.secondary:
            label = f"{label} + {self.secondary.replace('_', ' ').capitalize()}"
        prosody = get_voice_prosody(self.primary, 1.0)
        return {
            "primary": self.primary,
            "secondary": self.secondary,
            "label": label,
            "vrmExpression": meta["vrm"],
            "voiceMood": prosody["voiceMood"],
            "prosody": prosody,
            "intensity": round(self.intensity, 2),
            "trigger": self.trigger,
            "duration": self.duration,
            "context": self.context,
            "transitionSpeed": tax["trans"],
            "recoveryRate": tax["rec"],
            "behaviouralInfluence": {
                "speed": meta["speed"],
                "posture": meta["posture"],
                "tone": meta["tone"],
                "valence": meta["valence"],
                "arousal": meta["arousal"],
            },
        }


_SHARED_CTX_CLASSIFIER = ContextualEmotionEngine(history_size=10)


def infer_emotion_from_text(text: str, current_primary: str = "relaxation") -> Tuple[str, Optional[str], float]:
    """Contextual emotion analyzer supporting all 26+ emotions, sarcasm & mixed states."""
    res = _SHARED_CTX_CLASSIFIER.analyze(text, current_emotion=current_primary)
    p = res["primary"]
    s = res["secondary"]
    if p not in EMOTIONS_26 and p not in EMOTION_TAXONOMY:
        p = current_primary if current_primary in EMOTIONS_26 else "relaxation"
    if s and s not in EMOTIONS_26 and s not in EMOTION_TAXONOMY:
        s = None
    return (p, s, float(res["intensity"]))


class ConsentEngine:
    """Evaluates body-region interactions against an individual companion's boundary profile."""

    @staticmethod
    def sanitize_profile(profile: Optional[Dict[str, Any]]) -> Dict[str, Dict[str, Any]]:
        out = {k: dict(v) for k, v in DEFAULT_BOUNDARY_PROFILE.items()}
        if not profile:
            return out
        for region, cfg in profile.items():
            if region in out and isinstance(cfg, dict):
                cat = cfg.get("category", out[region]["category"])
                if cat in ("friendly", "neutral", "protected"):
                    out[region]["category"] = cat
                if "sensitivity" in cfg:
                    try:
                        out[region]["sensitivity"] = max(1, min(10, int(cfg["sensitivity"])))
                    except Exception:
                        pass
        return out

    @staticmethod
    def evaluate_touch(
        companion_name: str,
        region: str,
        boundary_profile: Dict[str, Dict[str, Any]],
        recent_violations: int = 0,
        interaction_type: str = "tap",
    ) -> Dict[str, Any]:
        reg = region if region in DEFAULT_BOUNDARY_PROFILE else "shoulders"
        cfg = boundary_profile.get(reg, DEFAULT_BOUNDARY_PROFILE[reg])
        cat = cfg["category"]
        sens = cfg["sensitivity"]

        if cat == "protected":
            if recent_violations >= 2 or sens >= 8:
                return {
                    "category": "unwanted",
                    "region": reg,
                    "severity": "high" if recent_violations >= 2 else "medium",
                    "reaction": "step_back_block",
                    "gesture": "arms_crossed" if recent_violations >= 1 else "head_shake",
                    "emotion_primary": "frustration" if recent_violations >= 2 else "embarrassment",
                    "emotion_secondary": "concern",
                    "line": (
                        f"Please stop touching my {cfg['label'].lower()}. I am uncomfortable with that."
                        if recent_violations >= 1
                        else f"Hey, please respect my personal boundary on my {cfg['label'].lower()}."
                    ),
                    "violation": True,
                }
            return {
                "category": "unwanted",
                "region": reg,
                "severity": "low",
                "reaction": "withdraw",
                "gesture": "shy_blush",
                "emotion_primary": "embarrassment",
                "emotion_secondary": "nervousness",
                "line": f"Um, I'd rather you not touch my {cfg['label'].lower()}, okay?",
                "violation": True,
            }

        if cat == "neutral":
            if recent_violations >= 3:
                return {
                    "category": "unwanted",
                    "region": reg,
                    "severity": "medium",
                    "reaction": "withdraw",
                    "gesture": "head_shake",
                    "emotion_primary": "frustration",
                    "emotion_secondary": None,
                    "line": "That's a bit much — let's keep some space for a second, okay?",
                    "violation": True,
                }
            lines = {
                "face": "Boop! Caught me off guard~",
                "back": "Oh! Didn't see you there.",
                "feet": "Whoa, watch the shoes!",
            }
            return {
                "category": "neutral",
                "region": reg,
                "severity": "none",
                "reaction": "acknowledge",
                "gesture": "anime_surprise" if reg == "face" else "look_around",
                "emotion_primary": "surprise" if reg == "face" else "curiosity",
                "emotion_secondary": "playfulness",
                "line": lines.get(reg, "Oh, hey there!"),
                "violation": False,
            }

        # Friendly / permitted interactions
        friendly_map = {
            "head": ("headpat_bliss", "affection", "happiness", "Mmm, thanks for the gentle headpat!"),
            "hair": ("hair_flip", "playfulness", "happiness", "Nice and neat, right?"),
            "shoulders": ("nod_yes", "trust", "happiness", "Hey! Need something?"),
            "upperArms": ("wave", "happiness", "curiosity", "Right here!"),
            "forearms": ("peace_sign", "playfulness", "trust", "Friendly tap received!"),
            "hands": ("heart", "gratitude", "affection", "High-five / handshake! Nice to connect."),
        }
        g, e1, e2, ln = friendly_map.get(reg, ("wave", "happiness", "trust", "Hey there!"))
        return {
            "category": "friendly",
            "region": reg,
            "severity": "none",
            "reaction": "welcome",
            "gesture": g,
            "emotion_primary": e1,
            "emotion_secondary": e2,
            "line": ln,
            "violation": False,
        }


class RelationshipEngine:
    """Tracks gradual, context-dependent relationship evolution between two companions."""

    def __init__(self, preset: str = "husband_wife"):
        self.preset = preset if preset in RELATIONSHIP_PRESETS else "friends"
        p = RELATIONSHIP_PRESETS[self.preset]
        self.label = p["label"]
        self.context = p["context"]
        self.metrics: Dict[str, float] = {k: float(v) for k, v in p["metrics"].items()}
        self.history: List[Dict[str, Any]] = [{
            "ts": time.time(),
            "event": f"Relationship initialized as {self.label}",
            "delta": {},
        }]

    def set_preset(self, preset: str):
        if preset in RELATIONSHIP_PRESETS:
            self.preset = preset
            p = RELATIONSHIP_PRESETS[preset]
            self.label = p["label"]
            self.context = p["context"]
            self.metrics = {k: float(v) for k, v in p["metrics"].items()}
            self.log_event(f"Switched relationship preset to {self.label}", {})

    def apply_interaction_outcome(self, tone: str, summary: str):
        """Gradual, realistic drift (never huge jumps after a single sentence!)."""
        deltas: Dict[str, float] = {}
        t = (tone or "neutral").lower()
        if t in ("warm", "supportive", "affectionate", "reconcile"):
            deltas = {"trust": 0.9, "affection": 1.1, "emotionalCloseness": 1.0, "conflictLevel": -1.2, "communicationQuality": 0.8}
        elif t in ("fun", "playful", "shared_activity"):
            deltas = {"familiarity": 1.2, "compatibility": 0.7, "affection": 0.6, "emotionalCloseness": 0.6}
        elif t in ("disagree", "debate"):
            deltas = {"conflictLevel": 1.4, "respect": 0.4, "familiarity": 0.6, "communicationQuality": -0.3}
        elif t in ("conflict", "boundary"):
            deltas = {"conflictLevel": 2.4, "trust": -1.2, "emotionalCloseness": -1.0, "communicationQuality": -1.2}
        else:
            deltas = {"familiarity": 0.5, "communicationQuality": 0.3}

        for k, d in deltas.items():
            if k in self.metrics:
                self.metrics[k] = round(max(0.0, min(100.0, self.metrics[k] + d)), 1)

        if summary:
            self.log_event(summary, deltas)

    def log_event(self, text: str, delta: Dict[str, float]):
        self.history.append({"ts": time.time(), "event": text[:160], "delta": delta})
        if len(self.history) > 50:
            self.history = self.history[-50:]

    def snapshot(self) -> Dict[str, Any]:
        return {
            "preset": self.preset,
            "label": self.label,
            "context": self.context,
            "metrics": {k: round(v, 1) for k, v in self.metrics.items()},
            "history": list(reversed(self.history[-16:])),
        }
