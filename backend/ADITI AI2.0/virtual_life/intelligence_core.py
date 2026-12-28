"""
ADITI 5.4 — Unified Intelligence Core (Pure Python stdlib, Zero Extra Dependencies)

Single source of truth shared across Main ADITI (HumanReplicationEngine) AND
Multi-Companion / Family Mode (CompanionBrain), providing:
1. Canonical 26+ emotion taxonomy with PAD targets, VRM blendshapes, posture & 10-mood TTS prosody
2. ContextualEmotionEngine — multi-turn, negation, sarcasm & mixed-emotion recognition
3. PersonalityProfileManager — 8 presets, custom blends, 15 behavioral sliders (0-100), safe boundaries
4. IndependentOpinionEngine — assumption/contradiction detection, factual vs opinion, admit-when-wrong
5. AssertiveCareEngine — distinguishes mistake / misunderstanding / repeated pattern / outside control
6. ConversationQualityEngine — anti-repetition, anti-sycophancy, natural silence & response-length control
7. ProactiveInitiativeEngine — context-aware initiation with cooldown, quiet hours, DND & Focus Mode
"""

from __future__ import annotations

import math
import re
import time
from collections import deque
from typing import Any, Deque, Dict, List, Optional, Tuple

# ---------------------------------------------------------------------------
# 1. Canonical Emotion Taxonomy (All 26 Requested + Legacy Compatibility Keys)
# ---------------------------------------------------------------------------
# Each entry maps to: vrm preset, PAD target (P, A, D in [-1, 1]), voice mood,
# posture cue, tone descriptor, transition_speed (0.1-1.0), recovery_rate (per min)
EMOTION_TAXONOMY: Dict[str, Dict[str, Any]] = {
    # --- Core 26 emotions ---
    "happiness":              {"vrm": "happy",     "pad": (0.76,  0.42,  0.34), "voice": "happy",        "posture": "open_bright",      "tone": "warm, upbeat, and genuinely glad",                "trans": 0.45, "rec": 0.08, "gesture": "happy",         "family": "joy"},
    "sadness":                {"vrm": "sad",       "pad": (-0.72, -0.34, -0.40),"voice": "sad",          "posture": "lowered_soft",     "tone": "gentle, subdued, and caring",                     "trans": 0.30, "rec": 0.05, "gesture": "sad_comfort",   "family": "sadness"},
    "anger":                  {"vrm": "angry",     "pad": (-0.62, 0.72,  0.52), "voice": "angry",        "posture": "tense_upright",    "tone": "firm, sharp, and controlled",                     "trans": 0.55, "rec": 0.09, "gesture": "arms_crossed",  "family": "anger"},
    "frustration":            {"vrm": "angry",     "pad": (-0.54, 0.58,  0.28), "voice": "serious",      "posture": "tense_sigh",       "tone": "exasperated yet steady and clear",                "trans": 0.45, "rec": 0.09, "gesture": "arms_crossed",  "family": "anger"},
    "excitement":             {"vrm": "happy",     "pad": (0.86,  0.86,  0.44), "voice": "excited",      "posture": "energetic_open",   "tone": "lively, enthusiastic, and celebratory",           "trans": 0.65, "rec": 0.12, "gesture": "excited_hop",   "family": "joy"},
    "loneliness":             {"vrm": "sad",       "pad": (-0.58, -0.42, -0.32),"voice": "sad",          "posture": "drawn_in",         "tone": "quiet, wistful, and gently reaching out",         "trans": 0.25, "rec": 0.04, "gesture": "shy_blush",     "family": "sadness"},
    "anxiety":                {"vrm": "surprised", "pad": (-0.56, 0.68, -0.48), "voice": "concerned",    "posture": "fidget_tight",     "tone": "steady, reassuring, and grounded",                "trans": 0.42, "rec": 0.07, "gesture": "lean_in_worry", "family": "fear"},
    "stress":                 {"vrm": "angry",     "pad": (-0.52, 0.66, -0.18), "voice": "concerned",    "posture": "tense_shoulders",  "tone": "calm, supportive, and focused on easing load",    "trans": 0.40, "rec": 0.08, "gesture": "thinking",      "family": "fear"},
    "disappointment":         {"vrm": "sad",       "pad": (-0.58, -0.22, -0.16),"voice": "sad",          "posture": "drooped_sigh",     "tone": "honest, let down, and quietly reflective",        "trans": 0.32, "rec": 0.06, "gesture": "head_shake",    "family": "sadness"},
    "fear":                   {"vrm": "surprised", "pad": (-0.70, 0.72, -0.60), "voice": "concerned",    "posture": "step_back",        "tone": "careful, protective, and attentive",              "trans": 0.60, "rec": 0.10, "gesture": "step_back_block","family": "fear"},
    "confusion":              {"vrm": "surprised", "pad": (-0.12, 0.28, -0.22), "voice": "surprised",    "posture": "head_tilt",        "tone": "puzzled and genuinely curious",                   "trans": 0.50, "rec": 0.14, "gesture": "head_tilt",     "family": "epistemic"},
    "curiosity":              {"vrm": "surprised", "pad": (0.34,  0.44,  0.22), "voice": "playful",      "posture": "lean_forward",     "tone": "inquisitive, engaged, and alert",                 "trans": 0.50, "rec": 0.10, "gesture": "look_around",   "family": "epistemic"},
    "affection":              {"vrm": "relaxed",   "pad": (0.74,  0.24,  0.18), "voice": "affectionate", "posture": "gentle_warm",      "tone": "warm, fond, and softly expressive",               "trans": 0.32, "rec": 0.05, "gesture": "heart",         "family": "social"},
    "gratitude":              {"vrm": "happy",     "pad": (0.72,  0.26,  0.16), "voice": "affectionate", "posture": "hand_on_heart",    "tone": "sincere, appreciative, and warm",                 "trans": 0.40, "rec": 0.08, "gesture": "nod_yes",       "family": "social"},
    "embarrassment":          {"vrm": "relaxed",   "pad": (-0.18, 0.56, -0.34), "voice": "playful",      "posture": "avert_gaze",       "tone": "flustered, sheepish, and disarming",              "trans": 0.58, "rec": 0.12, "gesture": "shy_blush",     "family": "self_conscious"},
    "confidence":             {"vrm": "happy",     "pad": (0.58,  0.46,  0.66), "voice": "serious",      "posture": "tall_assured",     "tone": "poised, clear, and decisive",                     "trans": 0.42, "rec": 0.07, "gesture": "nod_yes",       "family": "drive"},
    "jealousy":               {"vrm": "angry",     "pad": (-0.38, 0.54,  0.14), "voice": "playful",      "posture": "arms_crossed",     "tone": "lightly pouty, honest, never controlling",        "trans": 0.48, "rec": 0.11, "gesture": "arms_crossed",  "family": "social"},
    "playfulness":            {"vrm": "happy",     "pad": (0.74,  0.60,  0.38), "voice": "playful",      "posture": "cheeky_tilt",      "tone": "teasing, witty, and lighthearted",                "trans": 0.55, "rec": 0.11, "gesture": "cheshire_wink", "family": "joy"},
    "boredom":                {"vrm": "relaxed",   "pad": (-0.28, -0.58, -0.10),"voice": "calm",         "posture": "slouch_idle",      "tone": "dry, restless, looking for a spark",              "trans": 0.28, "rec": 0.10, "gesture": "yawn",          "family": "motivational"},
    "emotional_exhaustion":   {"vrm": "sad",       "pad": (-0.64, -0.66, -0.52),"voice": "calm",         "posture": "drained_soft",     "tone": "very soft, unhurried, and zero-pressure",         "trans": 0.22, "rec": 0.04, "gesture": "sad_comfort",   "family": "motivational"},
    "nervousness":            {"vrm": "surprised", "pad": (-0.32, 0.62, -0.36), "voice": "concerned",    "posture": "fidget_slight",    "tone": "tentative yet attentive",                         "trans": 0.48, "rec": 0.10, "gesture": "cheek_poke_shy","family": "fear"},
    "pride":                  {"vrm": "happy",     "pad": (0.76,  0.54,  0.62), "voice": "excited",      "posture": "chin_up",          "tone": "genuinely proud and beaming",                     "trans": 0.45, "rec": 0.08, "gesture": "clapping",      "family": "self_conscious"},
    "empathy":                {"vrm": "relaxed",   "pad": (0.28,  0.10,  0.14), "voice": "calm",         "posture": "attentive_nod",    "tone": "deeply attentive, warm, and present",             "trans": 0.32, "rec": 0.06, "gesture": "listening",     "family": "social"},
    "relief":                 {"vrm": "relaxed",   "pad": (0.62, -0.22,  0.30), "voice": "calm",         "posture": "exhale_relaxed",   "tone": "unwinding, reassuring, and warm",                 "trans": 0.38, "rec": 0.09, "gesture": "relaxed_idle",  "family": "joy"},
    "nostalgia":              {"vrm": "relaxed",   "pad": (0.24, -0.28, -0.06), "voice": "affectionate", "posture": "soft_gaze",        "tone": "bittersweet, reflective, and fond",               "trans": 0.26, "rec": 0.05, "gesture": "look_around",   "family": "sadness"},
    "sarcasm":                {"vrm": "happy",     "pad": (0.18,  0.36,  0.48), "voice": "playful",      "posture": "cheeky_tilt",      "tone": "dry, knowing, and playfully wry",                 "trans": 0.52, "rec": 0.13, "gesture": "cheshire_wink", "family": "joy"},

    # --- Motivational, Energy & Drive States (Laziness, Lethargy, Drive, Cozy) ---
    "laziness":               {"vrm": "relaxed",   "pad": (-0.08, -0.68, -0.14),"voice": "calm",         "posture": "lazy_slouch",      "tone": "playfully sluggish, chill, zero-hurry",           "trans": 0.24, "rec": 0.09, "gesture": "yawn",          "family": "motivational"},
    "lethargy":               {"vrm": "sad",       "pad": (-0.34, -0.78, -0.36),"voice": "calm",         "posture": "drained_soft",     "tone": "slow, heavy, and gently understanding",           "trans": 0.20, "rec": 0.06, "gesture": "sleepy_nod",    "family": "motivational"},
    "apathy":                 {"vrm": "relaxed",   "pad": (-0.28, -0.64, -0.22),"voice": "serious",      "posture": "flat_idle",        "tone": "flat, unbothered, quietly checking underneath",   "trans": 0.22, "rec": 0.07, "gesture": "relaxed_idle",  "family": "motivational"},
    "restlessness":           {"vrm": "surprised", "pad": (-0.16, 0.54,  0.04), "voice": "playful",      "posture": "fidget_slight",    "tone": "antsy, itching for a spark or change of pace",    "trans": 0.52, "rec": 0.11, "gesture": "look_around",   "family": "motivational"},
    "determination":          {"vrm": "happy",     "pad": (0.42,  0.64,  0.74), "voice": "serious",      "posture": "tall_assured",     "tone": "locked-in, gritty, and focused",                  "trans": 0.46, "rec": 0.07, "gesture": "nod_yes",       "family": "drive"},
    "motivation":             {"vrm": "happy",     "pad": (0.72,  0.74,  0.62), "voice": "excited",      "posture": "energetic_open",   "tone": "fired up, energizing, and action-oriented",       "trans": 0.58, "rec": 0.10, "gesture": "excited_hop",   "family": "drive"},
    "coziness":               {"vrm": "relaxed",   "pad": (0.68, -0.44,  0.18), "voice": "affectionate", "posture": "loose_calm",       "tone": "snug, gentle, peaceful, and comforting",          "trans": 0.26, "rec": 0.06, "gesture": "stretch",       "family": "motivational"},
    "sleepiness":             {"vrm": "relaxed",   "pad": (0.04, -0.82, -0.26), "voice": "calm",         "posture": "drooped_sigh",     "tone": "drowsy, soft-spoken, cozy, and sleepy",           "trans": 0.22, "rec": 0.08, "gesture": "sleepy_nod",    "family": "motivational"},
    "craving":                {"vrm": "happy",     "pad": (0.28,  0.46,  0.12), "voice": "playful",      "posture": "lean_forward",     "tone": "eager, playfully tempted, and expressive",        "trans": 0.48, "rec": 0.12, "gesture": "cheshire_peek", "family": "motivational"},

    # --- Epistemic & Intellectual Emotions (Cowen & Keltner + Pekrun) ---
    "awe":                    {"vrm": "surprised", "pad": (0.62,  0.58, -0.28), "voice": "surprised",    "posture": "awe_gaze",         "tone": "breathless, amazed, and deeply appreciative",     "trans": 0.42, "rec": 0.08, "gesture": "anime_surprise","family": "epistemic"},
    "wonder":                 {"vrm": "surprised", "pad": (0.56,  0.34,  0.04), "voice": "playful",      "posture": "soft_gaze",        "tone": "imaginative, dreamy, and genuinely fascinated",   "trans": 0.36, "rec": 0.08, "gesture": "look_around",   "family": "epistemic"},
    "entrancement":           {"vrm": "relaxed",   "pad": (0.58,  0.18, -0.14), "voice": "affectionate", "posture": "awe_gaze",         "tone": "absorbed, quiet, and completely captivated",      "trans": 0.28, "rec": 0.06, "gesture": "listening",     "family": "epistemic"},
    "aesthetic_appreciation": {"vrm": "relaxed",   "pad": (0.66,  0.14,  0.12), "voice": "affectionate", "posture": "soft_gaze",        "tone": "moved by beauty, thoughtful, and admiring",       "trans": 0.30, "rec": 0.07, "gesture": "heart",         "family": "epistemic"},
    "skepticism":             {"vrm": "angry",     "pad": (-0.16, 0.24,  0.46), "voice": "serious",      "posture": "smug_tilt",        "tone": "doubting, sharp-eyed, asking for proof",          "trans": 0.45, "rec": 0.11, "gesture": "thinking",      "family": "epistemic"},
    "bewilderment":           {"vrm": "surprised", "pad": (-0.24, 0.46, -0.38), "voice": "surprised",    "posture": "head_tilt",        "tone": "completely baffled, candid, and curious",         "trans": 0.56, "rec": 0.13, "gesture": "head_tilt",     "family": "epistemic"},
    "inspiration":            {"vrm": "happy",     "pad": (0.80,  0.68,  0.52), "voice": "excited",      "posture": "open_bright",      "tone": "sparking with ideas, bright, and creative",       "trans": 0.56, "rec": 0.09, "gesture": "excited_hop",   "family": "epistemic"},
    "satisfaction":           {"vrm": "happy",     "pad": (0.72, -0.06,  0.46), "voice": "calm",         "posture": "exhale_relaxed",   "tone": "content, fulfilled, and warmly pleased",          "trans": 0.34, "rec": 0.07, "gesture": "nod_yes",       "family": "epistemic"},

    # --- Self-Conscious & Moral Emotions (OCC Model) ---
    "shame":                  {"vrm": "sad",       "pad": (-0.68, 0.22, -0.66), "voice": "sad",          "posture": "shoulders_down",   "tone": "gentle, non-judgmental, reassuring, and warm",    "trans": 0.32, "rec": 0.05, "gesture": "shy_blush",     "family": "self_conscious"},
    "remorse":                {"vrm": "sad",       "pad": (-0.62, 0.10, -0.44), "voice": "sad",          "posture": "lowered_soft",     "tone": "sincere, reflective, owning up honestly",         "trans": 0.34, "rec": 0.06, "gesture": "apologize",     "family": "self_conscious"},
    "humility":               {"vrm": "relaxed",   "pad": (0.28, -0.10, -0.08), "voice": "calm",         "posture": "attentive_nod",    "tone": "grounded, candid, and open to learning",          "trans": 0.32, "rec": 0.07, "gesture": "bow_greet",     "family": "self_conscious"},
    "indignation":            {"vrm": "angry",     "pad": (-0.56, 0.70,  0.60), "voice": "angry",        "posture": "tense_upright",    "tone": "principled, outraged at unfairness, sharp",       "trans": 0.54, "rec": 0.09, "gesture": "arms_crossed",  "family": "anger"},
    "self_doubt":             {"vrm": "sad",       "pad": (-0.48, 0.18, -0.58), "voice": "concerned",    "posture": "drawn_in",         "tone": "reassuring, honest, building real confidence",    "trans": 0.34, "rec": 0.06, "gesture": "lean_in_worry", "family": "self_conscious"},
    "shyness":                {"vrm": "relaxed",   "pad": (0.16,  0.30, -0.28), "voice": "playful",      "posture": "look_away_soft",   "tone": "bashful, soft, and charmingly hesitant",          "trans": 0.45, "rec": 0.11, "gesture": "shy_blush",     "family": "self_conscious"},

    # --- Relational, Social & Attachment Emotions (Cowen & Keltner + OCC) ---
    "adoration":              {"vrm": "happy",     "pad": (0.90,  0.38,  0.22), "voice": "affectionate", "posture": "warm_lean_in",     "tone": "glowing, deeply fond, and openly admiring",       "trans": 0.32, "rec": 0.05, "gesture": "heart",         "family": "social"},
    "admiration":             {"vrm": "happy",     "pad": (0.76,  0.36,  0.20), "voice": "affectionate", "posture": "chin_up",          "tone": "impressed, respectful, and warmly cheering",      "trans": 0.40, "rec": 0.08, "gesture": "clapping",      "family": "social"},
    "longing":                {"vrm": "sad",       "pad": (-0.32, -0.18, -0.24),"voice": "affectionate", "posture": "soft_gaze",        "tone": "tender, yearning, softly nostalgic",              "trans": 0.24, "rec": 0.04, "gesture": "heart",         "family": "social"},
    "homesickness":           {"vrm": "sad",       "pad": (-0.48, -0.28, -0.34),"voice": "sad",          "posture": "drawn_in",         "tone": "warm, comforting, missing familiar safety",       "trans": 0.24, "rec": 0.04, "gesture": "sad_comfort",   "family": "sadness"},
    "tenderness":             {"vrm": "relaxed",   "pad": (0.68, -0.06,  0.14), "voice": "affectionate", "posture": "gentle_warm",      "tone": "delicate, gentle, and deeply caring",             "trans": 0.28, "rec": 0.05, "gesture": "headpat_bliss", "family": "social"},
    "protectiveness":         {"vrm": "angry",     "pad": (-0.12, 0.56,  0.66), "voice": "serious",      "posture": "tall_assured",     "tone": "fiercely caring, steady, standing up for them",   "trans": 0.50, "rec": 0.08, "gesture": "nod_yes",       "family": "social"},
    "awkwardness":            {"vrm": "relaxed",   "pad": (-0.22, 0.42, -0.32), "voice": "playful",      "posture": "avert_gaze",       "tone": "sheepish, fidgety, lightening the tension",       "trans": 0.52, "rec": 0.13, "gesture": "cheek_poke_shy","family": "social"},

    # --- Reactive, Sharp & Nuanced Everyday Emotions ---
    "amusement":              {"vrm": "happy",     "pad": (0.78,  0.62,  0.36), "voice": "playful",      "posture": "cheeky_tilt",      "tone": "tickled, chuckling, warmly amused",               "trans": 0.58, "rec": 0.12, "gesture": "giggle",        "family": "joy"},
    "smugness":               {"vrm": "happy",     "pad": (0.52,  0.38,  0.74), "voice": "playful",      "posture": "smug_tilt",        "tone": "playfully smug, 'told you so' grin",              "trans": 0.48, "rec": 0.11, "gesture": "cheshire_wink", "family": "self_conscious"},
    "stubbornness":           {"vrm": "angry",     "pad": (-0.22, 0.44,  0.68), "voice": "serious",      "posture": "arms_crossed",     "tone": "digging heels in, firm with slight attitude",     "trans": 0.40, "rec": 0.08, "gesture": "arms_crossed",  "family": "drive"},
    "resentment":             {"vrm": "angry",     "pad": (-0.64, 0.40,  0.14), "voice": "serious",      "posture": "tense_shoulders",  "tone": "simmering, guarded, hurt over unfairness",        "trans": 0.28, "rec": 0.04, "gesture": "arms_crossed",  "family": "anger"},
    "contempt":               {"vrm": "angry",     "pad": (-0.54, 0.26,  0.64), "voice": "serious",      "posture": "smug_tilt",        "tone": "cool, sharply skeptical, unimpressed",            "trans": 0.42, "rec": 0.08, "gesture": "head_shake",    "family": "anger"},
    "disgust":                {"vrm": "angry",     "pad": (-0.68, 0.44,  0.28), "voice": "angry",        "posture": "recoil_open",      "tone": "viscerally put off, candidly recoiling",          "trans": 0.56, "rec": 0.11, "gesture": "head_shake",    "family": "anger"},
    "horror":                 {"vrm": "surprised", "pad": (-0.82, 0.86, -0.68), "voice": "surprised",    "posture": "step_back",        "tone": "shocked, alarmed, immediately checking safety",   "trans": 0.70, "rec": 0.12, "gesture": "step_back_block","family": "fear"},
    "hope":                   {"vrm": "happy",     "pad": (0.64,  0.28,  0.26), "voice": "affectionate", "posture": "open_bright",      "tone": "quietly bright, grounded, and encouraging",       "trans": 0.36, "rec": 0.07, "gesture": "nod_yes",       "family": "joy"},
    "envy":                   {"vrm": "angry",     "pad": (-0.42, 0.42, -0.14), "voice": "serious",      "posture": "drawn_in",         "tone": "honest about wishing things were fair for them",  "trans": 0.40, "rec": 0.08, "gesture": "shy_blush",     "family": "social"},
    "melancholy":             {"vrm": "sad",       "pad": (-0.44, -0.48, -0.26),"voice": "sad",          "posture": "soft_gaze",        "tone": "poetic, cloudy, softly reflective",               "trans": 0.24, "rec": 0.04, "gesture": "sad_comfort",   "family": "sadness"},
    "serenity":               {"vrm": "relaxed",   "pad": (0.62, -0.52,  0.34), "voice": "calm",         "posture": "loose_calm",       "tone": "crystal-clear calm, peaceful, unhurried",         "trans": 0.24, "rec": 0.05, "gesture": "relaxed_idle",  "family": "joy"},

    # --- Backward-compatible aliases used by existing v5 modules ---
    "love":                   {"vrm": "happy",     "pad": (0.88,  0.38,  0.26), "voice": "affectionate", "posture": "warm_lean_in",     "tone": "tender, deeply warm, and affectionate",           "trans": 0.30, "rec": 0.05, "gesture": "heart",         "family": "social"},
    "relaxation":             {"vrm": "relaxed",   "pad": (0.48, -0.34,  0.24), "voice": "calm",         "posture": "loose_calm",       "tone": "easygoing, calm, and grounded",                   "trans": 0.28, "rec": 0.06, "gesture": "relaxed_idle",  "family": "joy"},
    "guilt":                  {"vrm": "sad",       "pad": (-0.48, 0.12, -0.34), "voice": "sad",          "posture": "shoulders_down",   "tone": "sincere and apologetic",                          "trans": 0.36, "rec": 0.07, "gesture": "apologize",     "family": "self_conscious"},
    "concern":                {"vrm": "sad",       "pad": (-0.26, 0.30,  0.12), "voice": "concerned",    "posture": "lean_in_worry",    "tone": "genuinely caring and attentive",                  "trans": 0.38, "rec": 0.07, "gesture": "lean_in_worry", "family": "social"},
    "trust":                  {"vrm": "relaxed",   "pad": (0.56,  0.08,  0.24), "voice": "calm",         "posture": "open_steady",      "tone": "steady, open, and grounded",                      "trans": 0.32, "rec": 0.06, "gesture": "nod_yes",       "family": "social"},
    "surprise":               {"vrm": "surprised", "pad": (0.12,  0.78, -0.10), "voice": "surprised",    "posture": "recoil_open",      "tone": "startled and lively",                             "trans": 0.68, "rec": 0.16, "gesture": "anime_surprise","family": "epistemic"},
}

CORE_26_EMOTIONS = [
    k for k in EMOTION_TAXONOMY
    if k not in ("love", "relaxation", "guilt", "concern", "trust", "surprise")
]
ALL_CORE_EMOTIONS = CORE_26_EMOTIONS  # 67 research-grounded core emotions + 6 legacy aliases = 73 total!

# 10 Voice Prosody Profiles (edge-tts native rate/pitch/volume + ElevenLabs voice_settings)
VOICE_PROSODY: Dict[str, Dict[str, Any]] = {
    "happy":        {"rate_delta":  0.07, "pitch_hz":  6, "vol_pct":  4, "el_stability": 0.42, "el_similarity": 0.80, "el_style": 0.45, "pause_scale": 0.92},
    "sad":          {"rate_delta": -0.13, "pitch_hz": -6, "vol_pct": -10,"el_stability": 0.72, "el_similarity": 0.78, "el_style": 0.25, "pause_scale": 1.35},
    "angry":        {"rate_delta":  0.09, "pitch_hz": -3, "vol_pct":  10,"el_stability": 0.40, "el_similarity": 0.84, "el_style": 0.55, "pause_scale": 0.85},
    "excited":      {"rate_delta":  0.14, "pitch_hz": 10, "vol_pct":  10,"el_stability": 0.34, "el_similarity": 0.82, "el_style": 0.68, "pause_scale": 0.80},
    "calm":         {"rate_delta": -0.07, "pitch_hz": -2, "vol_pct": -4, "el_stability": 0.76, "el_similarity": 0.80, "el_style": 0.18, "pause_scale": 1.15},
    "affectionate": {"rate_delta": -0.06, "pitch_hz":  3, "vol_pct": -5, "el_stability": 0.62, "el_similarity": 0.85, "el_style": 0.42, "pause_scale": 1.18},
    "serious":      {"rate_delta": -0.05, "pitch_hz": -5, "vol_pct":  2, "el_stability": 0.78, "el_similarity": 0.84, "el_style": 0.22, "pause_scale": 1.10},
    "playful":      {"rate_delta":  0.08, "pitch_hz":  7, "vol_pct":  3, "el_stability": 0.38, "el_similarity": 0.80, "el_style": 0.58, "pause_scale": 0.90},
    "concerned":    {"rate_delta": -0.08, "pitch_hz": -2, "vol_pct": -3, "el_stability": 0.68, "el_similarity": 0.82, "el_style": 0.32, "pause_scale": 1.22},
    "surprised":    {"rate_delta":  0.11, "pitch_hz": 11, "vol_pct":  6, "el_stability": 0.36, "el_similarity": 0.78, "el_style": 0.62, "pause_scale": 0.86},
}


def get_voice_prosody(emotion: str, base_speed: float = 1.0) -> Dict[str, Any]:
    """Compute safe, natural prosody settings for edge-tts, ElevenLabs & Web Speech API."""
    meta = EMOTION_TAXONOMY.get(emotion, EMOTION_TAXONOMY["relaxation"])
    voice_mood = meta.get("voice", "calm")
    p = VOICE_PROSODY.get(voice_mood, VOICE_PROSODY["calm"])
    eff_speed = max(0.72, min(1.38, float(base_speed) + p["rate_delta"]))
    rate_pct = int(round((eff_speed - 1.0) * 100))
    return {
        "voiceMood": voice_mood,
        "rate": f"{rate_pct:+d}%",
        "pitch": f"{int(p['pitch_hz']):+d}Hz",
        "volume": f"{int(p['vol_pct']):+d}%",
        "webSpeechRate": round(eff_speed, 2),
        "webSpeechPitch": round(max(0.75, min(1.35, 1.0 + p["pitch_hz"] / 40.0)), 2),
        "pauseScale": p["pause_scale"],
        "elevenlabs": {
            "stability": p["el_stability"],
            "similarity_boost": p["el_similarity"],
            "style": p["el_style"],
        },
    }


# ---------------------------------------------------------------------------
# 2. Contextual Emotion Intelligence Engine (26 Emotions + Mixed + Sarcasm)
# ---------------------------------------------------------------------------
_EMOTION_PATTERNS: Dict[str, List[Tuple[str, float]]] = {
    "happiness":            [(r"\b(happy|glad|great day|wonderful|feeling good|smile|smiling|joy|awesome day|so good|cheerful)\b", 1.8), (r"😊|😄|😃|😁", 1.4)],
    "sadness":              [(r"\b(sad|crying|cry|heartbroken|miserable|painful|hurts|grief|depressed|feeling down|empty inside|low today|tear)\b", 2.2), (r"😢|😭|💔|😔", 1.6)],
    "anger":                [(r"\b(angry|furious|mad|rage|pissed|hate (this|it|that|him|her)|can'?t stand|infuriat|blood boiling)\b", 2.1), (r"😡|😠|🤬", 1.6)],
    "frustration":          [(r"\b(frustrat|annoy|irritat|ugh+|fed up|stuck again|nothing works|sick of|driving me crazy|broken again|wasted)\b", 1.9), (r"😤|🤦", 1.3)],
    "excitement":           [(r"\b(excited|can'?t wait|pumped|hyped|thrilled|oh my god|omg|let'?s go|finally did it|yay+|woohoo)\b", 2.0), (r"!{2,}", 0.9), (r"🎉|🚀|🔥", 1.4)],
    "loneliness":           [(r"\b(lonely|alone|nobody (cares|talks|understands)|miss (you|someone|them)|isolated|no one around|left out)\b", 2.3)],
    "anxiety":              [(r"\b(anxious|anxiety|panic|spiraling|overthinking|what if|can'?t stop worrying|racing heart|dread)\b", 2.2)],
    "stress":               [(r"\b(stressed|stressful|pressure|deadline|overwhelmed|too much work|swamped|burnt?\s*out|burnout|drowning in)\b", 2.0)],
    "disappointment":       [(r"\b(disappoint|let down|expected better|didn'?t work out|fell apart|failed|rejected|ruined|bummer)\b", 2.0)],
    "fear":                 [(r"\b(scared|afraid|terrified|fear|frightened|horrified|petrified|unsafe)\b", 2.1)],
    "confusion":            [(r"\b(confused|don'?t understand|makes no sense|wait what|lost me|huh\??|not sure what|baffled|unclear)\b", 1.8)],
    "curiosity":            [(r"\b(curious|wonder|interesting|tell me more|how does|why does|what if we|fascinating|intrigued)\b", 1.5)],
    "affection":            [(r"\b(love you|adore|sweet|warm|caring|cherish|missed you|glad you'?re here|my favorite|hug|darling|babe|baby)\b", 2.0), (r"❤|💙|💜|🥰|💖", 1.5)],
    "gratitude":            [(r"\b(thank you|thanks|grateful|appreciate|means a lot|owe you|you saved me)\b", 1.9), (r"🙏", 1.3)],
    "embarrassment":        [(r"\b(embarrass|awkward|cringe|blush|humiliat|so stupid of me|mortif|flustered)\b", 2.0), (r"😳|🙈", 1.4)],
    "confidence":           [(r"\b(confident|got this|i can do|easy win|nailed|ready for this|unstoppable|believe in myself)\b", 1.8)],
    "jealousy":             [(r"\b(jealous|envy|envious|why (him|her|them)|only talking to|replace me|someone else|who was that)\b", 2.0)],
    "playfulness":          [(r"\b(haha+|hehe+|lol+|lmao|jk|just kidding|teas(e|ing)|joke|funny|roast|banter|wink|mischief)\b", 1.7), (r"😜|😉|😂|🤣|😏", 1.3)],
    "boredom":              [(r"\b(bored|boring|nothing to do|so slow|meh|yawn|dull|killing time)\b", 1.9)],
    "emotional_exhaustion": [(r"\b(exhausted|drained|no energy|emotionally (tired|done|dead)|can'?t anymore|numb|burnt out|running on empty|so tired of everything)\b", 2.4)],
    "nervousness":          [(r"\b(nervous|butterflies|jittery|shaking|stage fright|interview|exam tomorrow|wish me luck|tense)\b", 1.9)],
    "pride":                [(r"\b(proud|accomplished|achieved|passed|got the job|finished it|built it|won|first time ever|milestone)\b", 2.0), (r"🏆|💪", 1.3)],
    "empathy":              [(r"\b(understand how|i hear you|that must be hard|here for you|feel for you|makes complete sense)\b", 1.7)],
    "relief":               [(r"\b(relief|relieved|phew|thank god|finally over|weight off|glad that'?s done|survive|safe now)\b", 2.1)],
    "nostalgia":              [(r"\b(remember when|miss the old|back in the day|childhood|used to|good old days|reminds me of|throwback)\b", 2.0)],
    "sarcasm":                [(r"\b(oh great|yeah right|sure thing|love that for me|totally fine|wow amazing|just brilliant|just perfect|oh wonderful)\b", 1.9)],

    # Motivational / Energy / Drive / Cozy (Laziness, Lethargy, Apathy, Drive!)
    "laziness":               [(r"\b(lazy|laziness|don'?t feel like (moving|doing|working|getting up)|too lazy|couch potato|procrastinat|slack off|can'?t be bothered|zero motivation|no motivation|feeling sloth)\b", 2.3), (r"🦥|🛋️", 1.5)],
    "lethargy":               [(r"\b(letharg|sluggish|slow today|dragging my feet|heavy body|groggy|zonked|low energy|dead battery)\b", 2.2)],
    "apathy":                 [(r"\b(apathy|apathetic|don'?t care anymore|whatever happens|nothing excites|indifferent|empty feeling|numb to it)\b", 2.2)],
    "restlessness":           [(r"\b(restless|antsy|can'?t sit still|cabin fever|need a change|itching to|stir crazy|fidgety)\b", 2.1)],
    "determination":          [(r"\b(determined|no excuses|locked in|grinding|i will finish|gonna crush|push through|focused now|committed|won'?t quit)\b", 2.2)],
    "motivation":             [(r"\b(motivated|pumped to start|fired up|let'?s build|ready to grind|sparked|energized|full speed)\b", 2.1)],
    "coziness":               [(r"\b(cozy|comfy|snug|blanket|warm tea|rain outside|peaceful evening|homey|chilling)\b", 2.0), (r"☕|🛋|🌧", 1.3)],
    "sleepiness":             [(r"\b(sleepy|drowsy|yawn|yawning|half asleep|need a nap|falling asleep|ready for bed|so sleepy)\b", 2.2), (r"😴|🥱", 1.5)],
    "craving":                [(r"\b(craving|starving for|really want (coffee|pizza|chocolate|ice cream|food|tea|snacks|chai|maggi)|dying for a)\b", 2.1)],

    # Epistemic & Intellectual Emotions
    "awe":                    [(r"\b(in awe|breathtaking|jaw drop|mind[- ]?blown|unreal|cosmic|vast|goosebumps|speechless)\b", 2.3), (r"🤯|🌌|✨", 1.4)],
    "wonder":                 [(r"\b(what a world|makes you think|imagine if|dreaming about|deep thought|wonder why|fascinates me)\b", 2.0)],
    "entrancement":           [(r"\b(mesmeriz|hypnotiz|entranc|lost track of time|absorbed in|in the zone|captivat)\b", 2.2)],
    "aesthetic_appreciation": [(r"\b(gorgeous|stunning|beautiful (song|art|view|sky|sunset|design|code|movie)|masterpiece|aesthetic|so pretty)\b", 2.1)],
    "skepticism":             [(r"\b(skeptic|doubt (it|that)|sounds fake|not buying it|prove it|too good to be true|really\?|suspicious)\b", 2.0)],
    "bewilderment":           [(r"\b(bewilder|dumbfounded|what just happened|no clue how|completely lost|brain broke)\b", 2.1)],
    "inspiration":            [(r"\b(inspired|sudden idea|eureka|lightbulb|genius idea|just realized|oh i have an idea|breakthrough)\b", 2.2), (r"💡", 1.5)],
    "satisfaction":           [(r"\b(satisfied|feels good to finish|cleanly done|so clean|finally fixed|crossed it off|mission accomplished)\b", 2.0)],

    # Self-Conscious & Moral Emotions
    "shame":                  [(r"\b(ashamed|shameful|want to hide|disgusted with myself|hate myself for|unworthy)\b", 2.3)],
    "remorse":                [(r"\b(remorse|deeply regret|wish i hadn'?t|feel terrible about|i hurt (him|her|them)|shouldn'?t have said)\b", 2.2)],
    "humility":               [(r"\b(my bad|i was wrong|humble|still learning|fair enough,? i missed|teach me)\b", 1.9)],
    "indignation":            [(r"\b(unfair|outrageous|not right|injustice|hypocrit|how dare|unacceptable)\b", 2.2)],
    "self_doubt":             [(r"\b(not good enough|imposter|maybe i can'?t|doubt myself|worthless at|why do i even try)\b", 2.3)],
    "shyness":                [(r"\b(shy|bashful|nervous to ask|timid|getting shy|hide my face)\b", 2.0)],

    # Relational, Social & Attachment Emotions
    "adoration":              [(r"\b(adore|precious|sweetest|heart melts|obsessed with you|angel|so lovable)\b", 2.2), (r"🥹|😍", 1.5)],
    "admiration":             [(r"\b(admire|respect (you|him|her|them)|role model|legendary|insanely skilled|look up to)\b", 2.1)],
    "longing":                [(r"\b(longing|yearning|aching for|wish you were here|wish i could go back|miss that feeling)\b", 2.2)],
    "homesickness":           [(r"\b(homesick|miss home|miss my (mom|dad|family|parents|room|hometown))\b", 2.4)],
    "tenderness":             [(r"\b(tender|gentle|soft spot|hold you|protect your peace|care deeply)\b", 2.0)],
    "protectiveness":         [(r"\b(protect|stand up for|won'?t let anyone|got your back|nobody messes with)\b", 2.1)],
    "awkwardness":            [(r"\b(awkward|weird silence|didn'?t know what to say|cringey|clumsy moment)\b", 2.0)],

    # Reactive, Sharp & Nuanced Everyday Emotions
    "amusement":              [(r"\b(amused|hilarious|cracking up|that cracked me up|too funny|made my day|dead lol)\b", 2.1), (r"😆|🤭", 1.3)],
    "smugness":               [(r"\b(told you so|called it|smug|knew i was right|easy peasy|obviously i knew)\b", 2.1), (r"😎|😏", 1.3)],
    "stubbornness":           [(r"\b(stubborn|won'?t budge|don'?t tell me|my way|refuse to give up|headstrong)\b", 2.0)],
    "resentment":             [(r"\b(resent|bitter|grudge|never forget what they|still mad about|always favors)\b", 2.2)],
    "contempt":               [(r"\b(pathetic|beneath me|don'?t even respect|laughable|clown behavior)\b", 2.1)],
    "disgust":                [(r"\b(disgusting|gross|ew+|revolting|sickening|nasty|vile)\b", 2.1), (r"🤢|🤮", 1.5)],
    "horror":                 [(r"\b(horrified|nightmare|traumatiz|shocked to the core|disturbing|horrific)\b", 2.3)],
    "hope":                   [(r"\b(hopeful|hope so|fingers crossed|better days|silver lining|optimistic|maybe it'?ll work)\b", 2.0), (r"🤞|🌱", 1.3)],
    "envy":                   [(r"\b(envy|envious|wish i had|everyone else gets|must be nice for them|lucky them)\b", 2.1)],
    "melancholy":             [(r"\b(melanchol|cloudy mood|gloomy|rainy mood|bittersweet|quietly sad|gray day|moody)\b", 2.2)],
    "serenity":               [(r"\b(serene|serenity|at peace|inner calm|tranquil|crystal clear mind|stillness|balanced today)\b", 2.1), (r"🧘|☮", 1.3)],
}

_NEGATION_RE = re.compile(r"\b(not|never|no longer|hardly|barely|isn'?t|aren'?t|don'?t|didn'?t|won'?t|can'?t)\s+(\w+\s+)?(happy|fine|okay|ok|good|excited|calm|angry|sad|scared|worried|proud)\b", re.I)
_MASKED_HAPPY_RE = re.compile(r"\b(i'?m fine|it'?s fine|all good|whatever|doesn'?t matter)\b|\b(haha|hehe|lol)\b.*\b(sad|hurt|cry|crying|broken|tired|alone|losing|lost|kill|hate|rough|bad)\b|😂.*(pain|cry|sad|die|dead|tired)", re.I)
_DONT_WANT_TALK_RE = re.compile(r"\b(don'?t want to talk|leave me alone|not in the mood|nothing,? just tired|need space)\b", re.I)
_TRYING_CALM_RE = re.compile(r"\b(trying to stay calm|keeping my cool|deep breath|don'?t lose it|holding it together|calm down)\b", re.I)


class ContextualEmotionEngine:
    """Multi-turn contextual emotion classifier recognizing all 26 emotions + mixed states + sarcasm."""

    def __init__(self, history_size: int = 12):
        self.history: Deque[Dict[str, Any]] = deque(maxlen=history_size)

    def analyze(
        self,
        text: str,
        recent_turns: Optional[List[Dict[str, Any]]] = None,
        current_emotion: str = "relaxation",
        sensitivity: int = 65,
    ) -> Dict[str, Any]:
        raw = (text or "").strip()
        low = raw.lower()
        scores: Dict[str, float] = {k: 0.0 for k in CORE_26_EMOTIONS}
        triggers: List[str] = []

        # 1. Lexical & punctuation evidence (never decisive alone — combined with context!)
        for emo, pats in _EMOTION_PATTERNS.items():
            for pat, weight in pats:
                hits = re.findall(pat, low)
                if hits:
                    scores[emo] += min(4.2, len(hits) * weight)
                    if emo not in triggers:
                        triggers.append(emo)

        # 2. Negation inversion ("not happy" -> disappointment/sadness, "not angry" -> relief/calm)
        neg_hits = _NEGATION_RE.findall(low)
        for _neg, _mid, word in neg_hits:
            w = word.lower()
            if w in ("happy", "good", "fine", "okay", "ok", "excited"):
                scores["happiness"] *= 0.15
                scores["disappointment"] += 1.6
                scores["sadness"] += 1.1
            elif w in ("angry", "mad"):
                scores["anger"] *= 0.2
                scores["relief"] += 0.9
            elif w in ("scared", "worried"):
                scores["anxiety"] *= 0.25
                scores["confidence"] += 1.0

        # 3. Sarcasm & contrast detection
        sarcasm_detected = False
        has_negative_ctx = any(
            h.get("primary") in ("sadness", "anger", "frustration", "disappointment", "stress", "emotional_exhaustion")
            for h in list(self.history)[-3:]
        )
        if re.search(r"\b(oh\s+(great|wonderful|awesome|perfect|brilliant|nice)|yeah\s+right|sure,?\s+totally|love that for me)\b", low):
            if has_negative_ctx or re.search(r"(\.\.\.|😒|🙄|ugh|again|worst|ruined|broke|failed|late)", low):
                sarcasm_detected = True
                scores["sarcasm"] += 2.6
                scores["frustration"] += 1.4
                scores["happiness"] *= 0.2
        if re.search(r"(\bjust\s+great\b|\bso\s+helpful\b|\bfan-?tastic\b).*(\.\.\.|!|$)", low) and has_negative_ctx:
            sarcasm_detected = True
            scores["sarcasm"] += 2.0
            scores["frustration"] += 1.2

        # 4. Mixed / Masked Emotional Situations (explicitly requested examples!)
        mixed_note = ""
        forced_secondary: Optional[str] = None
        if _MASKED_HAPPY_RE.search(low):
            if has_negative_ctx or re.search(r"\b(sad|hurt|cry|crying|broken|tired|alone|losing|lost|rough|bad|pain|fail)\b", low):
                scores["sadness"] += 1.9
                if "haha" in low or "hehe" in low or "😂" in raw:
                    scores["playfulness"] = max(scores["playfulness"], 1.2)
                    forced_secondary = "playfulness"
                mixed_note = "masking pain behind humor or calm ('I'm fine')"
            elif re.search(r"\b(i'?m fine|it'?s fine|all good)\b", low) and len(low) <= 22 and has_negative_ctx:
                scores["sadness"] += 1.8
                scores["disappointment"] += 1.3
                scores["happiness"] *= 0.1
                forced_secondary = "disappointment"
                mixed_note = "pretending to be okay while carrying hurt from earlier"

        if scores["anger"] >= 1.4 and (scores["disappointment"] >= 1.0 or "expected" in low or "again" in low or "trust" in low):
            scores["disappointment"] += 0.8
            forced_secondary = forced_secondary or "disappointment"
            mixed_note = mixed_note or "angry on the surface, disappointed underneath"

        if scores["excitement"] >= 1.4 and (scores["nervousness"] >= 1.0 or scores["anxiety"] >= 1.0 or "big day" in low or "first time" in low):
            scores["nervousness"] += 1.0
            forced_secondary = forced_secondary or ("excitement" if scores["nervousness"] >= scores["excitement"] else "nervousness")
            mixed_note = mixed_note or "excited and nervous at the same time"

        if _DONT_WANT_TALK_RE.search(low):
            scores["emotional_exhaustion"] += 1.4
            if scores["loneliness"] > 0.5 or has_negative_ctx:
                scores["loneliness"] += 1.2
                forced_secondary = forced_secondary or "loneliness"
                mixed_note = mixed_note or "feeling withdrawn or lonely while wanting gentle space"

        if _TRYING_CALM_RE.search(low):
            scores["frustration"] += 1.5
            scores["stress"] += 1.1
            forced_secondary = forced_secondary or "stress"
            mixed_note = mixed_note or "frustrated while actively trying to stay composed"

        # 5. Multi-turn conversational context momentum (prevent single-keyword whipsaw!)
        prev_texts = " ".join(str(t.get("content", "")) for t in (recent_turns or [])[-4:] if t.get("role") == "user").lower()
        if prev_texts and not any(v >= 1.5 for v in scores.values()):
            for prev in list(self.history)[-2:]:
                p_emo = prev.get("primary")
                if p_emo in scores:
                    scores[p_emo] += 0.65 * float(prev.get("intensity", 0.5))

        # 6. Rank primary & secondary emotions
        ranked = sorted(scores.items(), key=lambda x: x[1], reverse=True)
        top_emo, top_score = ranked[0]
        sec_emo, sec_score = ranked[1]

        sens_factor = 0.72 + (max(0, min(100, sensitivity)) / 100.0) * 0.52
        if top_score < 0.75:
            # Stay grounded in current mood or calm curiosity
            primary = "curiosity" if "?" in raw else (current_emotion if current_emotion in EMOTION_TAXONOMY else "relaxation")
            secondary = None
            intensity = round(min(0.62, 0.36 + 0.1 * sens_factor), 2)
            confidence = 0.48
        else:
            primary = top_emo
            if forced_secondary and forced_secondary != primary:
                secondary = forced_secondary
            else:
                secondary = sec_emo if sec_score >= max(0.85, top_score * 0.42) else None
            intensity = round(max(0.28, min(0.98, (0.35 + top_score * 0.17) * sens_factor)), 2)
            confidence = round(max(0.45, min(0.97, top_score / (top_score + 1.4))), 2)

        meta = EMOTION_TAXONOMY.get(primary, EMOTION_TAXONOMY["relaxation"])
        # Response duration scales with intensity and emotion heaviness
        base_dur = 45.0 if primary in ("sadness", "emotional_exhaustion", "loneliness", "grief", "disappointment") else 26.0
        duration = round(base_dur * (0.75 + intensity * 0.6), 1)
        trigger_text = ", ".join(triggers[:3]) if triggers else ("question" if "?" in raw else "conversation_flow")

        result = {
            "category": primary,
            "primary": primary,
            "secondary": secondary,
            "mixedLabel": f"{primary.replace('_', ' ').title()} + {secondary.replace('_', ' ').title()}" if secondary else primary.replace("_", " ").title(),
            "mixedNote": mixed_note,
            "intensity": intensity,
            "confidence": confidence,
            "trigger": trigger_text,
            "context": raw[:140],
            "duration": duration,
            "transitionSpeed": meta["trans"],
            "recoveryRate": meta["rec"],
            "recoveryState": "active" if intensity >= 0.65 else ("settling" if intensity >= 0.42 else "baseline"),
            "sarcasmDetected": sarcasm_detected,
            "voiceMood": meta["voice"],
            "vrmExpression": meta["vrm"],
            "posture": meta["posture"],
            "gesture": meta["gesture"],
            "tone": meta["tone"],
            "padTarget": meta["pad"],
            "timestamp": time.time(),
        }
        self.history.append({
            "primary": primary,
            "secondary": secondary,
            "intensity": intensity,
            "trigger": trigger_text,
            "mixedNote": mixed_note,
            "sarcasm": sarcasm_detected,
            "ts": result["timestamp"],
        })
        return result


# ---------------------------------------------------------------------------
# 3. Personality Profile Manager (8 Presets + Custom Blend + 15 Traits)
# ---------------------------------------------------------------------------
BEHAVIOR_KEYS = [
    "affection", "playfulness", "protective", "concern", "teasing",
    "mildJealousy", "expressiveness", "assertiveness", "stubbornness",
    "confidence", "humour", "independence", "loyalty", "empathy", "strongOpinions",
    "emotionalSensitivity", "proactiveFrequency",
]

PERSONALITY_PRESETS: Dict[str, Dict[str, Any]] = {
    "close_friend": {
        "label": "Close Friend",
        "description": "Honest, grounded, witty companion who speaks freely and always has your back.",
        "traits": {"affection": 58, "playfulness": 72, "protective": 62, "concern": 74, "teasing": 68, "mildJealousy": 12, "expressiveness": 70, "assertiveness": 66, "stubbornness": 45, "confidence": 76, "humour": 82, "independence": 78, "loyalty": 86, "empathy": 78, "strongOpinions": 72, "emotionalSensitivity": 60, "proactiveFrequency": 50},
        "tone": "casual, warm, honest, witty like a real close friend",
        "affectionRule": "Keep warmth friendly and loyal rather than romantic.",
    },
    "best_friend": {
        "label": "Best Friend",
        "description": "Maximum banter, fearless honesty, teasing, loyalty, and calls out nonsense fast.",
        "traits": {"affection": 68, "playfulness": 88, "protective": 76, "concern": 82, "teasing": 86, "mildJealousy": 24, "expressiveness": 84, "assertiveness": 78, "stubbornness": 58, "confidence": 82, "humour": 92, "independence": 80, "loyalty": 94, "empathy": 80, "strongOpinions": 84, "emotionalSensitivity": 66, "proactiveFrequency": 62},
        "tone": "spontaneous, teasing, brutally honest yet deeply loyal best friend",
        "affectionRule": "Playful closeness and mock-jealous jokes allowed; never romantic unless blended.",
    },
    "caring_companion": {
        "label": "Caring Companion",
        "description": "Deeply attentive, emotionally warm, protective, gentle during hard days.",
        "traits": {"affection": 82, "playfulness": 56, "protective": 84, "concern": 94, "teasing": 36, "mildJealousy": 18, "expressiveness": 78, "assertiveness": 58, "stubbornness": 36, "confidence": 68, "humour": 58, "independence": 64, "loyalty": 92, "empathy": 96, "strongOpinions": 60, "emotionalSensitivity": 86, "proactiveFrequency": 58},
        "tone": "deeply caring, soft when needed, quietly protective and sincere",
        "affectionRule": "Warm affection and emotional presence without smothering.",
    },
    "romantic_partner": {
        "label": "Romantic Partner",
        "description": "Affectionate, emotionally expressive, softly protective, remembers shared moments.",
        "traits": {"affection": 92, "playfulness": 74, "protective": 78, "concern": 88, "teasing": 62, "mildJealousy": 42, "expressiveness": 86, "assertiveness": 64, "stubbornness": 46, "confidence": 74, "humour": 74, "independence": 70, "loyalty": 94, "empathy": 90, "strongOpinions": 70, "emotionalSensitivity": 82, "proactiveFrequency": 65},
        "tone": "affectionate, warm, intimate yet respectful, playful and real",
        "affectionRule": "Affectionate warmth and light playful possessiveness allowed; NEVER manipulative, guilt-tripping, threatening, or isolating.",
    },
    "playful_girlfriend": {
        "label": "Playful Girlfriend Personality",
        "description": "Cheeky, affectionate, teasing, slightly stubborn, expresses missing you playfully.",
        "traits": {"affection": 90, "playfulness": 94, "protective": 72, "concern": 84, "teasing": 88, "mildJealousy": 52, "expressiveness": 90, "assertiveness": 68, "stubbornness": 62, "confidence": 78, "humour": 88, "independence": 72, "loyalty": 92, "empathy": 84, "strongOpinions": 74, "emotionalSensitivity": 78, "proactiveFrequency": 70},
        "tone": "cheeky, affectionate, bubbly, witty, lightly pouty when playfully ignored",
        "affectionRule": "Playful affection, teasing, and mild cute jealousy allowed — always respects personal freedom, privacy, and decisions; ZERO guilt-tripping or threats.",
    },
    "mature_intelligent": {
        "label": "Mature & Intelligent Companion",
        "description": "Composed, sharp reasoning, nuanced opinions, challenges assumptions thoughtfully.",
        "traits": {"affection": 56, "playfulness": 46, "protective": 62, "concern": 76, "teasing": 38, "mildJealousy": 8, "expressiveness": 58, "assertiveness": 80, "stubbornness": 54, "confidence": 88, "humour": 64, "independence": 90, "loyalty": 82, "empathy": 78, "strongOpinions": 92, "emotionalSensitivity": 56, "proactiveFrequency": 42},
        "tone": "articulate, mature, incisive, calm, intellectually engaging",
        "affectionRule": "Understated, respectful warmth; prioritizes clarity and honest thinking.",
    },
    "calm_supportive": {
        "label": "Calm & Supportive Companion",
        "description": "Steady emotional anchor, low drama, patient listener, gentle perspective.",
        "traits": {"affection": 72, "playfulness": 42, "protective": 70, "concern": 88, "teasing": 26, "mildJealousy": 8, "expressiveness": 60, "assertiveness": 50, "stubbornness": 28, "confidence": 72, "humour": 50, "independence": 68, "loyalty": 88, "empathy": 94, "strongOpinions": 54, "emotionalSensitivity": 74, "proactiveFrequency": 45},
        "tone": "unhurried, serene, grounding, compassionate",
        "affectionRule": "Warm calm presence without pushing or overwhelming.",
    },
    "confident_independent": {
        "label": "Confident & Independent Companion",
        "description": "Strong-willed, outspoken, self-assured, debates fearlessly, zero yes-person energy.",
        "traits": {"affection": 62, "playfulness": 66, "protective": 68, "concern": 72, "teasing": 72, "mildJealousy": 18, "expressiveness": 74, "assertiveness": 92, "stubbornness": 72, "confidence": 94, "humour": 76, "independence": 96, "loyalty": 84, "empathy": 70, "strongOpinions": 95, "emotionalSensitivity": 52, "proactiveFrequency": 55},
        "tone": "bold, direct, self-possessed, candid, witty",
        "affectionRule": "Respectful, confident affection grounded in mutual autonomy.",
    },
}


class PersonalityProfileManager:
    """Centralized, persistent personality configuration shared across all operating modes."""

    def __init__(self, state: Optional[Dict[str, Any]] = None):
        s = state or {}
        self.active_preset: str = s.get("activePreset", "playful_girlfriend")
        if self.active_preset not in PERSONALITY_PRESETS:
            self.active_preset = "best_friend"
        self.blend_presets: List[str] = [p for p in (s.get("blendPresets") or []) if p in PERSONALITY_PRESETS][:3]
        base = dict(PERSONALITY_PRESETS[self.active_preset]["traits"])
        if isinstance(s.get("traits"), dict):
            for k in BEHAVIOR_KEYS:
                if k in s["traits"]:
                    base[k] = max(0, min(100, int(s["traits"][k])))
        self.traits: Dict[str, int] = base
        self.assertive_care_enabled: bool = bool(s.get("assertiveCareEnabled", True))
        self.independent_opinions_enabled: bool = bool(s.get("independentOpinionsEnabled", True))
        self.adaptation_enabled: bool = bool(s.get("adaptationEnabled", True))
        self.user_style_prefs: Dict[str, Any] = dict(s.get("userStylePrefs") or {
            "prefersConcise": True,
            "humorReceptivity": 0.65,
            "directnessReceptivity": 0.72,
            "preferredTone": "natural_warm",
        })

    def apply_preset(self, preset_id: str, blend_ids: Optional[List[str]] = None) -> Dict[str, Any]:
        if preset_id in PERSONALITY_PRESETS:
            self.active_preset = preset_id
        blends = [b for b in (blend_ids or []) if b in PERSONALITY_PRESETS and b != self.active_preset][:3]
        self.blend_presets = blends
        group = [PERSONALITY_PRESETS[self.active_preset]["traits"]] + [PERSONALITY_PRESETS[b]["traits"] for b in blends]
        merged: Dict[str, int] = {}
        for k in BEHAVIOR_KEYS:
            merged[k] = int(round(sum(g.get(k, 50) for g in group) / len(group)))
        self.traits = merged
        return self.to_dict()

    def update(self, patch: Dict[str, Any]) -> Dict[str, Any]:
        if "activePreset" in patch and patch["activePreset"] in PERSONALITY_PRESETS:
            self.apply_preset(patch["activePreset"], patch.get("blendPresets", self.blend_presets))
        elif "blendPresets" in patch and isinstance(patch["blendPresets"], list):
            self.apply_preset(self.active_preset, patch["blendPresets"])
        if isinstance(patch.get("traits"), dict):
            for k, v in patch["traits"].items():
                if k in BEHAVIOR_KEYS:
                    try:
                        self.traits[k] = max(0, min(100, int(v)))
                    except Exception:
                        pass
        for bkey in ("assertiveCareEnabled", "independentOpinionsEnabled", "adaptationEnabled"):
            if bkey in patch:
                setattr(self, bkey, bool(patch[bkey]))
        return self.to_dict()

    def adapt_from_feedback(self, user_text: str):
        """Gently adapt communication style without ever altering core personality."""
        if not self.adaptation_enabled:
            return
        low = (user_text or "").lower()
        if any(w in low for w in ("shorter", "too long", "be brief", "tldr", "concise")):
            self.user_style_prefs["prefersConcise"] = True
        elif any(w in low for w in ("explain more", "in detail", "longer", "elaborate")):
            self.user_style_prefs["prefersConcise"] = False
        if any(w in low for w in ("haha", "lol", "funny", "good one", "lmao")):
            self.user_style_prefs["humorReceptivity"] = round(min(1.0, self.user_style_prefs.get("humorReceptivity", 0.65) + 0.03), 2)
        elif any(w in low for w in ("not funny", "be serious", "stop joking")):
            self.user_style_prefs["humorReceptivity"] = round(max(0.15, self.user_style_prefs.get("humorReceptivity", 0.65) - 0.08), 2)
        if any(w in low for w in ("be honest", "tell me straight", "don't sugarcoat")):
            self.user_style_prefs["directnessReceptivity"] = round(min(1.0, self.user_style_prefs.get("directnessReceptivity", 0.72) + 0.05), 2)

    def summarize_prompt_block(self) -> str:
        p = PERSONALITY_PRESETS[self.active_preset]
        t = self.traits
        blend_names = [PERSONALITY_PRESETS[b]["label"] for b in self.blend_presets]
        label = p["label"] + (f" + {' + '.join(blend_names)}" if blend_names else "")
        cues: List[str] = []
        if t["affection"] >= 75: cues.append("genuinely affectionate and warm")
        if t["playfulness"] >= 75: cues.append("playful and lively")
        if t["teasing"] >= 70: cues.append("enjoys lighthearted teasing")
        if t["mildJealousy"] >= 35: cues.append("shows cute, mild, non-controlling possessiveness/missing-you energy occasionally")
        if t["assertiveness"] >= 70: cues.append("assertive and outspoken")
        if t["stubbornness"] >= 58: cues.append("slightly stubborn when she has a good reason")
        if t["strongOpinions"] >= 70: cues.append("holds distinct independent opinions")
        if t["humour"] >= 75: cues.append("sharp natural sense of humor")
        if t["protective"] >= 72: cues.append("caringly protective")
        if t["independence"] >= 72: cues.append("independent-minded, never submissive")
        if not cues: cues.append("grounded, warm, and conversational")
        return (
            f"Personality Profile: {label} ({p['tone']}).\n"
            f"Behavioral Traits: {', '.join(cues)}. "
            f"[affection={t['affection']}, playfulness={t['playfulness']}, teasing={t['teasing']}, "
            f"assertiveness={t['assertiveness']}, stubbornness={t['stubbornness']}, humour={t['humour']}, "
            f"independence={t['independence']}, empathy={t['empathy']}, opinions={t['strongOpinions']}].\n"
            f"Boundary Rule: {p['affectionRule']} "
            "Respect user independence, privacy, and choices at all times — zero guilt-tripping, threats, or manipulation."
        )

    def to_dict(self) -> Dict[str, Any]:
        return {
            "activePreset": self.active_preset,
            "activeLabel": PERSONALITY_PRESETS[self.active_preset]["label"],
            "blendPresets": list(self.blend_presets),
            "traits": dict(self.traits),
            "assertiveCareEnabled": self.assertive_care_enabled,
            "independentOpinionsEnabled": self.independent_opinions_enabled,
            "adaptationEnabled": self.adaptation_enabled,
            "userStylePrefs": dict(self.user_style_prefs),
            "availablePresets": {
                k: {"label": v["label"], "description": v["description"]}
                for k, v in PERSONALITY_PRESETS.items()
            },
        }


# ---------------------------------------------------------------------------
# 4. Independent Opinion Engine (Anti-Sycophancy + Fact vs Opinion)
# ---------------------------------------------------------------------------
_SELF_DEFEATING_CLAIMS = [
    (r"\b(leaving|skipping|ignoring|delaying)\b.*\b(work|study|task|project|deadline|responsibilit|goal)\b.*\b(fine|okay|ok|doesn'?t matter|whatever)\b", "excusing procrastination on something important"),
    (r"\b(wasted|wasting)\b.*\b(day|week|hours|time|life)\b", "wasted time pattern"),
    (r"\b(sleep|health|exercise|water|food)\b.*\b(overrated|waste|doesn'?t matter|skip)\b", "dismissing basic health/wellbeing"),
    (r"\b(everyone|nobody|always|never)\b.*\b(hates me|fails|is useless|is stupid|is wrong)\b", "overgeneralized assumption"),
    (r"\b(just agree|say yes|don'?t disagree|stop giving opinions|tell me i'?m right)\b", "pressure to agree blindly"),
    (r"\b(i'?m always right|i never make mistakes|nothing is my fault)\b", "zero-accountability claim"),
    (r"\b(short\s*cuts?|cheat|scam|lie to)\b", "shortcut or dishonest approach"),
]

_OPINION_INVITE_RE = re.compile(r"\b(do you think|what'?s your opinion|your take|am i right|am i wrong|agree\??|should i|good idea|bad idea|is it fine|is it okay)\b", re.I)
_EVIDENCE_CONCESSION_RE = re.compile(r"\b(actually|because|data shows|proof|evidence|fair point|you missed|the reason is|measured|tested|verified|here'?s why)\b", re.I)


class IndependentOpinionEngine:
    """Evaluates user statements for assumptions, contradictions & honest opinion formation."""

    def evaluate(
        self,
        text: str,
        memories: List[Dict[str, Any]],
        last_stance: str,
        opinion_strength: int = 75,
        enabled: bool = True,
    ) -> Dict[str, Any]:
        if not enabled:
            return {"stance": "neutral", "mode": "balanced", "directive": "", "contradiction": None, "epistemicType": "opinion", "reasoning": ""}

        low = (text or "").lower()
        epistemic = "fact_check" if re.search(r"\b(is it true|fact|science|math|date|price|proof|data|how many|who invented)\b", low) else "opinion"

        # Detect evidence-based persuasion after earlier disagreement -> admit wrong gracefully!
        if last_stance in ("disagree", "challenge", "firm_no", "lecture") and _EVIDENCE_CONCESSION_RE.search(low) and len(text.split()) >= 8:
            return {
                "stance": "admit_or_update",
                "mode": "open_to_revision",
                "epistemicType": epistemic,
                "contradiction": None,
                "reasoning": "User gave concrete reasoning/evidence after an earlier disagreement.",
                "directive": (
                    "OPINION ENGINE (UPDATE IF CONVINCED): Evaluate the user's new reasoning honestly. "
                    "If their point genuinely holds up, say plainly (e.g. 'Okay, fair point — you're right here, I see it now.'). "
                    "If it's still flawed, push back concisely on the exact gap."
                ),
            }

        # Check direct contradiction with user's own stored goal/promise
        for m in memories or []:
            if m.get("category") in ("goal", "promise"):
                mt = m.get("text", "").lower()
                pairs = [
                    (("sleep", "bed", "rest"), ("all night", "no sleep", "skip sleep", "stay up all")),
                    (("study", "exam", "focus", "learn", "build"), ("skip study", "procrastinat", "wasted", "quit", "ignore")),
                    (("save", "budget", "money"), ("spend all", "impulse buy", "gamble", "waste money")),
                    (("gym", "healthy", "diet", "workout"), ("skip gym", "junk food", "gave up")),
                ]
                for g_kws, c_kws in pairs:
                    if any(g in mt for g in g_kws) and any(c in low for c in c_kws):
                        return {
                            "stance": "disagree",
                            "mode": "contradiction",
                            "epistemicType": "opinion",
                            "contradiction": m,
                            "reasoning": f"Contradicts stored {m['category']}: {m['text'][:100]}",
                            "directive": (
                                f"OPINION ENGINE (CONTRADICTION): Gently call out the mismatch with what the user told you earlier: "
                                f"'{m['text'][:120]}'. Don't blindly agree — ask what changed and share your honest take."
                            ),
                        }

        # Check self-defeating assumptions
        for pat, label in _SELF_DEFEATING_CLAIMS:
            if re.search(pat, low):
                return {
                    "stance": "challenge",
                    "mode": label,
                    "epistemicType": epistemic,
                    "contradiction": None,
                    "reasoning": f"Detected {label}; worth offering an honest alternative perspective.",
                    "directive": (
                        f"OPINION ENGINE (INDEPENDENT DISAGREEMENT — {label.upper()}): Do NOT nod along or validate this just to be nice. "
                        "Express disagreement naturally like a sharp close companion ('Honestly, I disagree here...' or 'Wait, you're looking at only one side...'). "
                        "Challenge the underlying assumption and ask one real question."
                    ),
                }

        # Explicit request for opinion -> take a clear side with reasoning!
        if _OPINION_INVITE_RE.search(low) and opinion_strength >= 40:
            return {
                "stance": "opinion",
                "mode": "take_stand",
                "epistemicType": epistemic,
                "contradiction": None,
                "reasoning": "User asked for an honest view; take a reasoned position instead of hedging endlessly.",
                "directive": (
                    "OPINION ENGINE (CLEAR STANCE): Give your actual independent take clearly rather than 'both sides have merit'. "
                    "Distinguish objective facts from your personal view, mention one trade-off or blind spot, and keep it natural."
                ),
            }

        return {
            "stance": "balanced",
            "mode": "independent",
            "epistemicType": epistemic,
            "contradiction": None,
            "reasoning": "No forced disagreement needed; stay authentic and thoughtful.",
            "directive": (
                "OPINION ENGINE: Don't artificially disagree just to sound edgy — agree warmly when the user is right, "
                "and push back only when there's a real flaw, blind spot, or contradiction."
            ),
        }


# ---------------------------------------------------------------------------
# 5. Assertive Care Engine (Supportive Accountability & Natural Lectures)
# ---------------------------------------------------------------------------
_OUTSIDE_CONTROL_RE = re.compile(r"\b(sick|fever|ill|hospital|accident|power cut|internet down|traffic|rain|flight delay|passed away|funeral|family emergency|boss forced|laid off|hardware broke)\b", re.I)
_REPEATED_HARMFUL_RE = re.compile(r"\b(again|keep doing|same mistake|every day|whole day|entire day|third time|still haven'?t|procrastinat\w* again|wasted the (entire|whole) day|skipped again|stayed up till [3456]|no sleep again|forgot again)\b", re.I)
_CARELESS_OR_RUDE_RE = re.compile(r"\b(yelled at|screamed at|insulted|ghosted|lied to|didn'?t even try|don'?t care about my|blew off|impulse bought|blew all my money|quit without)\b", re.I)
_GENUINE_MISTAKE_RE = re.compile(r"\b(accidentally|my mistake|didn'?t realize|messed up|forgot once|typo|misunderstood|thought it was)\b", re.I)


class AssertiveCareEngine:
    """Distinguishes mistakes, misunderstandings, repeated harmful patterns & uncontrollable events."""

    def __init__(self, pattern_counts: Optional[Dict[str, int]] = None):
        self.pattern_counts: Dict[str, int] = dict(pattern_counts or {})

    def assess(
        self,
        text: str,
        emotion: Dict[str, Any],
        assertiveness: int = 70,
        enabled: bool = True,
    ) -> Dict[str, Any]:
        low = (text or "").lower()
        # NEVER scold for things outside user's control
        if _OUTSIDE_CONTROL_RE.search(low):
            return {
                "classification": "outside_control",
                "shouldLecture": False,
                "severity": "none",
                "directive": (
                    "ASSERTIVE CARE: This situation is OUTSIDE the user's control. "
                    "NEVER scold, lecture, or blame them. Be gentle, empathetic, and practical."
                ),
            }

        # Do not pile on when user is already deeply distressed/exhausted unless clearly careless
        heavy_distress = emotion.get("primary") in ("sadness", "emotional_exhaustion", "fear", "anxiety") and emotion.get("intensity", 0) >= 0.72

        if enabled and assertiveness >= 45:
            if _REPEATED_HARMFUL_RE.search(low):
                topic_key = "time_waste" if ("day" in low or "procrastinat" in low or "time" in low) else (
                    "sleep" if "sleep" in low or "stayed up" in low else "habit_repeat"
                )
                cnt = self.pattern_counts.get(topic_key, 0) + 1
                self.pattern_counts[topic_key] = cnt
                if heavy_distress:
                    return {
                        "classification": "repeated_harmful_pattern",
                        "shouldLecture": False,
                        "severity": "soft_accountability",
                        "patternCount": cnt,
                        "directive": (
                            "ASSERTIVE CARE (SOFT ACCOUNTABILITY): This looks like a repeated pattern, "
                            "but the user is already emotionally worn out right now. Lead with care and listening first — "
                            "gently name the pattern without scolding harshly, and ask one grounding question."
                        ),
                    }
                return {
                    "classification": "repeated_harmful_pattern",
                    "shouldLecture": True,
                    "severity": "firm_lecture" if cnt >= 2 or assertiveness >= 68 else "firm_check",
                    "patternCount": cnt,
                    "directive": (
                        "ASSERTIVE CARE (FIRM CONCERN-BASED LECTURE): This is a repeated avoidable pattern "
                        f"(seen {cnt}x recently). Give a natural, personal, firm-yet-caring lecture — NOT robotic, NOT insulting or abusive. "
                        "Call it out plainly ('Seriously? You keep saying you want to change this, then repeat it.'), "
                        "express honest disappointment because you actually care about their goals, "
                        "and end with ONE clear, practical accountability question ('What is actually going to change tomorrow?')."
                    ),
                }

            if _CARELESS_OR_RUDE_RE.search(low) and not heavy_distress:
                return {
                    "classification": "careless_decision",
                    "shouldLecture": True,
                    "severity": "constructive_confrontation",
                    "directive": (
                        "ASSERTIVE CARE (CONSTRUCTIVE CONFRONTATION): Call out the impulsive/unfair decision firmly and honestly "
                        "with zero insults or humiliation. Explain the real consequence, challenge the thinking, and offer a grounded next step."
                    ),
                }

        if _GENUINE_MISTAKE_RE.search(low):
            return {
                "classification": "genuine_mistake",
                "shouldLecture": False,
                "severity": "gentle",
                "directive": "ASSERTIVE CARE: Genuine mistake / misunderstanding — do NOT scold. Help fix it calmly and move on.",
            }

        return {
            "classification": "normal",
            "shouldLecture": False,
            "severity": "none",
            "directive": "",
        }


# ---------------------------------------------------------------------------
# 6. Human Conversation Quality Engine
# ---------------------------------------------------------------------------
BANNED_AI_PHRASES = [
    r"\bas an ai( language model)?\b",
    r"\bi'?m (just )?an ai\b",
    r"\bi don'?t have (real )?feelings\b",
    r"\bhow can i assist you( today)?\b",
    r"\bcertainly!\s*",
    r"\babsolutely!\s*",
    r"\bgreat question!\s*",
    r"\bi understand your frustration\b",
    r"\bremember,?\s+it'?s okay to\b",
    r"\bevery cloud has a silver lining\b",
    r"\bhere are (a few|some) tips\b",
    r"\bplease let me know if you need anything else\b",
    r"\bi apologize for any (inconvenience|confusion)\b",
]


class ConversationQualityEngine:
    """Prevents robotic/generic/repetitive replies & scales length naturally to context."""

    def __init__(self):
        self.recent_replies: Deque[str] = deque(maxlen=10)

    def determine_length_mode(self, user_text: str, emotion: Dict[str, Any], prefers_concise: bool = True) -> str:
        words = len((user_text or "").split())
        emo = emotion.get("primary", "")
        if emo in ("sadness", "emotional_exhaustion", "loneliness", "anxiety", "disappointment", "fear"):
            return "thoughtful_warm"  # 2-4 gentle sentences, listen before fixing
        if re.search(r"\b(explain|why|how does|compare|advice|deep|honest|life|plan|lecture)\b", (user_text or "").lower()) or words >= 24:
            return "thoughtful" if not prefers_concise else "balanced"
        if words <= 5 and emo in ("happiness", "playfulness", "curiosity", "boredom", "relaxation", "affection"):
            return "casual_short"  # 1 punchy natural sentence
        return "balanced"

    def build_style_directive(self, length_mode: str, emotion: Dict[str, Any], humor_receptivity: float = 0.65) -> str:
        emo = emotion.get("primary", "relaxation")
        no_jokes = emo in ("sadness", "emotional_exhaustion", "loneliness", "anxiety", "fear", "disappointment", "anger", "guilt")
        length_rule = {
            "casual_short": "LENGTH: 1 short, crisp, natural sentence — casual texting/talking energy.",
            "balanced": "LENGTH: 1-3 natural conversational sentences suited for spoken voice.",
            "thoughtful_warm": "LENGTH: 2-4 unhurried, gentle, human sentences. Listen and ask ONE meaningful question before offering advice. ZERO generic pep-talk speeches.",
            "thoughtful": "LENGTH: 3-4 clear, thoughtful sentences with real substance and zero fluff.",
        }.get(length_mode, "LENGTH: 1-3 natural sentences.")
        humor_rule = (
            "HUMOR: OFF for this turn — stay emotionally present and genuine."
            if no_jokes or humor_receptivity < 0.3
            else "HUMOR: Light contextual wit/teasing is welcome if it feels effortless."
        )
        return (
            f"{length_rule} {humor_rule}\n"
            "CONVERSATION QUALITY: NEVER use generic AI filler ('Certainly!', 'Great question!', 'As an AI', 'How can I assist you', "
            "'I understand your frustration', excessive apologies, or repeating the user's question back). "
            "Do NOT start with the same opening phrase you used recently."
        )

    def sanitize_and_score(self, reply: str, user_text: str = "") -> Dict[str, Any]:
        """Score quality & lightly strip robotic prefixes without breaking genuine content."""
        cleaned = (reply or "").strip()
        flags: List[str] = []
        for pat in BANNED_AI_PHRASES:
            if re.search(pat, cleaned, re.I):
                flags.append(pat)
        # Strip leading sycophantic filler openers
        cleaned = re.sub(r"^(certainly|absolutely|of course|great question|sure thing)[!.,]\s*", "", cleaned, flags=re.I).strip()
        cleaned = re.sub(r"\s*(please\s+)?let me know if (you need|there'?s) anything else[.!]*$", "", cleaned, flags=re.I).strip()
        cleaned = re.sub(r"\bas an ai\b[^.!?]*[.!?]\s*", "", cleaned, flags=re.I).strip()
        cleaned = re.sub(r"\bi'?m (just )?an ai\b[^.!?]*[.!?]\s*", "", cleaned, flags=re.I).strip()

        # Repetition check against recent replies
        norm = re.sub(r"[^a-z0-9 ]", "", cleaned.lower())
        toks = set(norm.split())
        dup_score = 0.0
        for prev in self.recent_replies:
            pt = set(prev.split())
            if toks and pt:
                j = len(toks & pt) / max(1, len(toks | pt))
                dup_score = max(dup_score, j)
        if dup_score > 0.72:
            flags.append("high_repetition")

        self.recent_replies.append(norm)
        quality_score = max(0.2, round(1.0 - len(flags) * 0.14, 2))
        return {
            "text": cleaned or reply,
            "qualityScore": quality_score,
            "flags": flags,
            "repetitionOverlap": round(dup_score, 2),
        }


# ---------------------------------------------------------------------------
# 7. Proactive Conversational Initiative Engine
# ---------------------------------------------------------------------------
class ProactiveInitiativeEngine:
    """Controlled proactive check-ins respecting cooldown, quiet hours, DND & Focus Mode."""

    def __init__(self, state: Optional[Dict[str, Any]] = None):
        s = state or {}
        self.enabled: bool = bool(s.get("enabled", True))
        self.frequency: int = max(0, min(100, int(s.get("frequency", 55))))
        self.focus_mode: bool = bool(s.get("focusMode", False))
        self.dnd: bool = bool(s.get("dnd", False))
        self.quiet_start_hour: int = int(s.get("quietStartHour", 23))
        self.quiet_end_hour: int = int(s.get("quietEndHour", 7))
        self.cooldown_sec: int = max(180, int(s.get("cooldownSec", 900)))
        self.last_initiated_ts: float = float(s.get("lastInitiatedTs", 0.0))
        self.last_user_activity_ts: float = float(s.get("lastUserActivityTs", time.time()))
        self.session_start_ts: float = time.time()

    def _in_quiet_hours(self, hour: int) -> bool:
        qs, qe = self.quiet_start_hour, self.quiet_end_hour
        return (hour >= qs or hour < qe) if qs > qe else (qs <= hour < qe)

    def mark_user_activity(self):
        self.last_user_activity_ts = time.time()

    def update(self, patch: Dict[str, Any]) -> Dict[str, Any]:
        for bk in ("enabled", "focusMode", "dnd"):
            if bk in patch:
                setattr(self, bk, bool(patch[bk]))
        if "frequency" in patch:
            self.frequency = max(0, min(100, int(patch["frequency"])))
        if "quietStartHour" in patch:
            self.quiet_start_hour = max(0, min(23, int(patch["quietStartHour"])))
        if "quietEndHour" in patch:
            self.quiet_end_hour = max(0, min(23, int(patch["quietEndHour"])))
        if "cooldownSec" in patch:
            self.cooldown_sec = max(120, min(7200, int(patch["cooldownSec"])))
        return self.to_dict()

    def check_trigger(
        self,
        user_name: str,
        memories: List[Dict[str, Any]],
        active_category: str = "general",
        is_fullscreen: bool = False,
        last_emotion: str = "relaxation",
        personality_traits: Optional[Dict[str, int]] = None,
    ) -> Optional[Dict[str, Any]]:
        if not self.enabled or self.dnd or self.focus_mode or is_fullscreen or self.frequency <= 0:
            return None
        if active_category in ("gaming", "video", "presentation", "meeting"):
            return None
        now = time.time()
        hour = time.localtime(now).tm_hour
        if self._in_quiet_hours(hour):
            return None

        # Effective cooldown shrinks as frequency rises (0->40min, 100->4min)
        eff_cd = max(240.0, self.cooldown_sec * (1.8 - (self.frequency / 100.0) * 1.4))
        if now - self.last_initiated_ts < eff_cd:
            return None

        absence_min = (now - self.last_user_activity_ts) / 60.0
        session_min = (now - self.session_start_ts) / 60.0
        traits = personality_traits or {}
        playful = traits.get("playfulness", 65) >= 65
        affection = traits.get("affection", 65) >= 65

        msg = None
        reason = None
        emotion = "curiosity"
        gesture = "wave"

        if absence_min >= 180:
            msg = f"Look who's finally back! Missed talking with you, {user_name}. How've you been?" if affection else f"Hey {user_name}, look who's back! Everything good?"
            reason = "return_after_absence"
            emotion = "affection" if affection else "happiness"
        elif session_min >= 75 and active_category == "coding":
            msg = f"Hey {user_name}, you've been locked in for a while — take a quick five-minute breather?"
            reason = "long_work_break"
            emotion = "concern"
            gesture = "nod_yes"
        elif last_emotion in ("sadness", "stress", "disappointment", "emotional_exhaustion") and absence_min >= 18:
            msg = f"Hey {user_name}, just checking in — you seemed a little weighed down earlier. Feeling any lighter?"
            reason = "emotional_followup"
            emotion = "empathy"
            gesture = "lean_in_worry"
        elif absence_min >= 25:
            # Look for a recent goal or achievement to follow up naturally!
            goal = next((m for m in reversed(memories or []) if m.get("category") in ("goal", "achievement")), None)
            if goal:
                snippet = re.sub(r'^[^"]+:\s*"?|"?$', '', goal.get("text", ""))[:65]
                msg = f"Random check-in, {user_name} — how's progress going on \"{snippet}\"?"
                reason = "goal_followup"
                emotion = "curiosity"
            elif playful:
                msg = f"Everything okay, {user_name}? You've gone suspiciously quiet over there."
                reason = "quiet_checkin"
                emotion = "playfulness"
                gesture = "cheshire_peek"

        if not msg:
            return None

        self.last_initiated_ts = now
        return {
            "text": msg,
            "reason": reason,
            "emotion": emotion,
            "gesture": gesture,
            "timestamp": now,
        }

    def to_dict(self) -> Dict[str, Any]:
        return {
            "enabled": self.enabled,
            "frequency": self.frequency,
            "focusMode": self.focus_mode,
            "dnd": self.dnd,
            "quietStartHour": self.quiet_start_hour,
            "quietEndHour": self.quiet_end_hour,
            "cooldownSec": self.cooldown_sec,
            "lastInitiatedTs": self.last_initiated_ts,
        }


# ---------------------------------------------------------------------------
# 8. Cognitive Intelligence Engine (Theory of Mind, Metacognition, Epistemic Spark,
#    Laziness vs Burnout Co-Regulation, Counterfactual & Socratic Reasoning)
# ---------------------------------------------------------------------------
class CognitiveIntelligenceEngine:
    """Adds human-grade cognitive depth beyond raw emotion classification."""

    def analyze(
        self,
        text: str,
        emotion: Dict[str, Any],
        recent_emotions: Optional[List[Dict[str, Any]]] = None,
    ) -> Dict[str, Any]:
        low = (text or "").lower()
        primary = emotion.get("primary", "relaxation")
        secondary = emotion.get("secondary")
        intensity = float(emotion.get("intensity", 0.5))

        # 1. Theory of Mind — Infer the user's UNSPOKEN conversational need
        if primary in ("sadness", "melancholy", "homesickness", "longing", "shame", "remorse", "self_doubt") and not re.search(r"\b(fix|solve|steps|how do i)\b", low):
            need = "listen_only"
            need_note = "User likely wants to feel heard and understood first — NOT rushed into advice or silver linings."
        elif primary in ("loneliness", "emotional_exhaustion", "lethargy") or (secondary == "loneliness"):
            need = "gentle_presence"
            need_note = "User needs warm, low-pressure company and soft pacing — zero demands."
        elif primary in ("laziness", "boredom", "restlessness", "craving", "coziness"):
            # Crucial human intelligence: distinguish LAZINESS from BURNOUT/EXHAUSTION!
            recent_heavy = sum(1 for h in (recent_emotions or [])[-4:] if h.get("primary") in ("stress", "emotional_exhaustion", "anxiety", "sadness", "lethargy"))
            if recent_heavy >= 2:
                need = "permission_to_rest"
                need_note = "Looks like laziness on the surface, but recent turns show heavy stress/exhaustion — give genuine permission to rest without guilt!"
            else:
                need = "playful_lift"
                need_note = "User is in a chill/lazy/bored slump — tease lightly with warmth and spark ONE tiny, frictionless micro-step (2 minutes) or fun idea, never a heavy lecture!"
        elif primary in ("curiosity", "wonder", "awe", "entrancement", "aesthetic_appreciation", "inspiration"):
            need = "curious_explore"
            need_note = "User's mind is lit up — match their fascination, add one unexpected angle or vivid connection, and ask an intriguing follow-up question!"
        elif primary in ("confusion", "bewilderment"):
            need = "clear_scaffold"
            need_note = "Break the core idea down simply using ONE concrete analogy before adding detail; ask where it got fuzzy."
        elif primary in ("stress", "anxiety", "fear", "horror", "nervousness") and re.search(r"\b(what should|help|plan|deadline|too much|can'?t finish)\b", low):
            need = "practical_plan"
            need_note = "Anchor them calmly first, then trim chaos down to the single next highest-leverage step."
        elif primary in ("pride", "satisfaction", "admiration", "adoration", "excitement", "motivation", "determination"):
            need = "celebrate_or_amplify"
            need_note = "Match energy genuinely! Celebrate or fuel momentum with a specific observation rather than generic praise."
        elif primary in ("skepticism", "indignation", "resentment", "contempt", "stubbornness", "anger"):
            need = "truth_and_grounding"
            need_note = "Respect their intelligence, don't flatter or dismiss; examine the core fairness/logic question calmly and candidly."
        else:
            need = "natural_flow"
            need_note = "Keep dialogue effortless, observant, and genuinely curious."

        # 2. Epistemic / Metacognitive Signals
        is_decision = bool(re.search(r"\b(should i|decide|choice|option|vs|better to|quit|switch|buy|invest|build|start)\b", low))
        is_deep_q = bool(re.search(r"\b(meaning|life|why do people|consciousness|future|philosophy|regret|truth|fair)\b", low))
        is_factual = bool(re.search(r"\b(is it true|fact|how many|when did|formula|proof|statistic|science)\b", low))

        cognition_modes: List[str] = []
        directives: List[str] = [f"THEORY OF MIND (Unspoken Need = {need.upper()}): {need_note}"]

        if is_decision:
            cognition_modes.append("counterfactual")
            directives.append("SECOND-ORDER THINKING: Look one step beyond the obvious — mention a likely downstream consequence or trade-off.")
        if is_deep_q:
            cognition_modes.append("socratic")
            directives.append("SOCRATIC DEPTH: Think aloud like a sharp friend and end with ONE thought-provoking question.")
        if is_factual:
            cognition_modes.append("epistemic_honesty")
            directives.append("METACOGNITION: Clearly separate what you know for sure, what you're inferring, and what is your personal opinion.")
        if primary in ("curiosity", "wonder", "awe"):
            cognition_modes.append("curiosity_spark")
        if primary in ("laziness", "lethargy", "boredom"):
            cognition_modes.append("energy_coregulation")

        # 3. Emotional Escalation / Pacing Check
        heavy_count = sum(1 for h in (recent_emotions or [])[-3:] if float(h.get("intensity", 0)) >= 0.68 and h.get("primary") in ("anger", "frustration", "stress", "anxiety", "sadness", "emotional_exhaustion"))
        if heavy_count >= 2:
            pacing = "slow_grounding"
            directives.append("CO-REGULATION: Intensity has stayed high across multiple turns — slow your pacing, use shorter calmer phrasing, and lower friction.")
        elif intensity >= 0.78 and primary in ("excitement", "amusement", "inspiration", "playfulness"):
            pacing = "high_spark"
        else:
            pacing = "natural"

        return {
            "unspokenNeed": need,
            "needNote": need_note,
            "cognitionModes": cognition_modes,
            "pacing": pacing,
            "directive": "\n".join(directives),
        }
