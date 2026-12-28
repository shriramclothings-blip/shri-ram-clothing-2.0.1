"""
ADITI 5.0 — CompanionBrain, MultiAgentManager, ConversationOrchestrator,
ActivityScheduler, FamilySimulationEngine & SafetyController.

Design Guarantees:
- Zero OS/shell/file/external-message tool access inside any companion brain (sandboxed simulation only!).
- Separate AI brain, provider profile, personality, mixed emotion state, voice config,
  private memory, goals, boundary profile, and activity per companion.
- Natural turn-taking multi-agent conversation with interruption, user joining, token limits,
  repetition guard, and natural endings.
- Goal-based Family Simulation & independent everyday decision making.
"""

import asyncio
import json
import os
import random
import re
import struct
import threading
import time
import uuid
from typing import Any, Callable, Dict, List, Optional

from .intelligence_core import (
    EMOTION_TAXONOMY,
    CognitiveIntelligenceEngine,
    ContextualEmotionEngine,
    ConversationQualityEngine,
    IndependentOpinionEngine,
)
from .memory_engine import MemoryEngine
from .personality_emotion import (
    DEFAULT_BOUNDARY_PROFILE,
    DEFAULT_PERSONALITY_A,
    DEFAULT_PERSONALITY_B,
    EMOTIONS_26,
    RELATIONSHIP_PRESETS,
    ConsentEngine,
    EmotionState,
    PersonalityEngine,
    RelationshipEngine,
    infer_emotion_from_text,
)
from .provider_manager import AIProviderManager

import sys

_MEI_ROOT = getattr(sys, "_MEIPASS", "")
ROOT_DIR = (
    _MEI_ROOT
    if _MEI_ROOT and os.path.isdir(os.path.join(_MEI_ROOT, "companion"))
    else os.path.dirname(os.path.dirname(__file__))
)
MODELS_DIR = os.path.join(ROOT_DIR, "companion", "assets", "characters")
MANIFEST_PATH = os.path.join(ROOT_DIR, "companion", "assets", "asset_manifest.json")
PROFILES_FILE = os.path.join(os.getenv("ADITI_DATA_DIR") or os.path.join(os.path.dirname(__file__), "data"), "aditi5_companions.json")

SUPPORTED_EXTENSIONS = {".vrm", ".glb", ".gltf", ".fbx"}

ACTIVITIES = [
    {"id": "coffee",    "label": "Drinking Coffee",   "gesture": "drinking",     "time_bias": (6, 12),  "energy_delta": 10, "solo": True},
    {"id": "reading",   "label": "Reading a Book",    "gesture": "reading",      "time_bias": (9, 22),  "energy_delta": -2, "solo": True},
    {"id": "talking",   "label": "Having a Chat",     "gesture": "speaking",     "time_bias": (8, 23),  "energy_delta": -3, "solo": False},
    {"id": "sitting",   "label": "Sitting Together",  "gesture": "sitting",      "time_bias": (10, 23), "energy_delta": 6,  "solo": False},
    {"id": "walking",   "label": "Taking a Walk",     "gesture": "walking",      "time_bias": (7, 20),  "energy_delta": -5, "solo": False},
    {"id": "music",     "label": "Listening to Music","gesture": "dance",        "time_bias": (9, 23),  "energy_delta": 5,  "solo": False},
    {"id": "movie",     "label": "Watching a Video",  "gesture": "watching",     "time_bias": (18, 23), "energy_delta": 4,  "solo": False},
    {"id": "relaxing",  "label": "Relaxing",          "gesture": "relaxed_idle", "time_bias": (12, 23), "energy_delta": 10, "solo": True},
    {"id": "sleeping",  "label": "Sleeping / Napping","gesture": "sleeping",     "time_bias": (22, 7),  "energy_delta": 28, "solo": True},
    {"id": "gaming",    "label": "Playing a Game",    "gesture": "excited_hop",  "time_bias": (14, 23), "energy_delta": -4, "solo": False},
    {"id": "sharing",   "label": "Sharing a Memory",  "gesture": "heart",        "time_bias": (16, 23), "energy_delta": 3,  "solo": False},
]


def inspect_model_library() -> List[Dict[str, Any]]:
    """Dynamically scans 3D character assets & extracts real GLB/VRM header metadata without loading meshes into RAM."""
    manifest_map: Dict[str, Dict[str, Any]] = {}
    if os.path.exists(MANIFEST_PATH):
        try:
            with open(MANIFEST_PATH, "r", encoding="utf-8") as f:
                mdata = json.load(f)
            for item in mdata.get("models", []):
                manifest_map[item.get("id", "")] = item
        except Exception:
            pass

    results: List[Dict[str, Any]] = []
    if not os.path.isdir(MODELS_DIR):
        return results

    for fname in sorted(os.listdir(MODELS_DIR)):
        ext = os.path.splitext(fname)[1].lower()
        if ext not in SUPPORTED_EXTENSIONS:
            continue
        fpath = os.path.join(MODELS_DIR, fname)
        size_mb = round(os.path.getsize(fpath) / (1024 * 1024), 2)
        m_info = manifest_map.get(fname, {})

        meta: Dict[str, Any] = {
            "id": fname,
            "name": m_info.get("name") or os.path.splitext(fname)[0].replace("-", " "),
            "format": ext.lstrip(".").upper(),
            "path": f"/companion/assets/characters/{fname}",
            "sizeMB": size_mb,
            "spec": m_info.get("spec", "VRM 1.0" if ext == ".vrm" else ext.lstrip(".").upper()),
            "springBoneChains": m_info.get("springBoneChains", 0),
            "humanoidRig": ext == ".vrm",
            "blendshapes": [],
            "physicsCompatible": ext == ".vrm",
            "animations": ["idle", "speaking", "listening", "thinking", "wave", "walking", "sitting", "sleeping", "dance", "heart", "peace_sign", "cat_paw", "bow_greet", "shy_blush", "arms_crossed", "headpat_bliss", "reading", "drinking", "watching"],
            "author": "",
            "title": "",
        }

        # Lightweight binary GLB/VRM header inspection (reads ONLY the JSON chunk header, never textures!)
        if ext in (".vrm", ".glb"):
            try:
                with open(fpath, "rb") as fh:
                    magic, version, length = struct.unpack("<4sII", fh.read(12))
                    if magic == b"glTF":
                        chunk_len, chunk_type = struct.unpack("<I4s", fh.read(8))
                        if chunk_type == b"JSON" and chunk_len < 4 * 1024 * 1024:
                            gltf = json.loads(fh.read(chunk_len).decode("utf-8", errors="ignore"))
                            exts = gltf.get("extensions", {})
                            vrm1 = exts.get("VRMC_vrm")
                            vrm0 = exts.get("VRM")
                            if vrm1:
                                meta["spec"] = "VRM 1.0"
                                meta["humanoidRig"] = bool(vrm1.get("humanoid", {}).get("humanBones"))
                                meta["boneCount"] = len(vrm1.get("humanoid", {}).get("humanBones", {}))
                                exprs = vrm1.get("expressions", {}).get("preset", {})
                                meta["blendshapes"] = sorted(list(exprs.keys()))
                                meta["title"] = vrm1.get("meta", {}).get("name", "") or meta["name"]
                                authors = vrm1.get("meta", {}).get("authors", [])
                                meta["author"] = ", ".join(authors) if isinstance(authors, list) else str(authors)
                            elif vrm0:
                                meta["spec"] = "VRM 0.x"
                                meta["humanoidRig"] = bool(vrm0.get("humanoid", {}).get("humanBones"))
                                meta["boneCount"] = len(vrm0.get("humanoid", {}).get("humanBones", []))
                                meta["blendshapes"] = [b.get("name", "") for b in vrm0.get("blendShapeMaster", {}).get("blendShapeGroups", [])]
                                meta["title"] = vrm0.get("meta", {}).get("title", "") or meta["name"]
                                meta["author"] = vrm0.get("meta", {}).get("author", "")
                            sb1 = exts.get("VRMC_springBone")
                            if sb1 and isinstance(sb1.get("springs"), list):
                                meta["springBoneChains"] = len(sb1["springs"])
                                meta["physicsCompatible"] = len(sb1["springs"]) > 0
                            elif vrm0 and isinstance(vrm0.get("secondaryAnimation", {}).get("boneGroups"), list):
                                meta["springBoneChains"] = len(vrm0["secondaryAnimation"]["boneGroups"])
                                meta["physicsCompatible"] = meta["springBoneChains"] > 0
            except Exception:
                pass

        results.append(meta)
    return results


class CompanionBrain:
    """An independent, sandboxed AI companion agent with its own brain, memory, mood & boundaries."""

    def __init__(self, data: Dict[str, Any], providers: AIProviderManager, memory: MemoryEngine):
        self.id: str = data["id"]
        self.name: str = data.get("name", self.id)
        self.role: str = data.get("role", "Companion")
        self.model_file: str = data.get("modelFile", "ADITI-avtar.vrm")
        self.provider_profile: str = data.get("providerProfile", "groq_fast")
        self.voice: Dict[str, Any] = dict(data.get("voice") or {"engine": "local", "gender": "female", "voiceId": "", "pitch": 1.05, "rate": 1.0})
        self.personality: Dict[str, Any] = PersonalityEngine.sanitize(data.get("personality") or {}, DEFAULT_PERSONALITY_A)
        self.boundaries: Dict[str, Dict[str, Any]] = ConsentEngine.sanitize_profile(data.get("boundaries"))
        self.routine: Dict[str, str] = dict(data.get("routine") or {
            "morning": "coffee",
            "afternoon": "reading",
            "evening": "music",
            "night": "sleeping",
        })
        self.preferences: List[str] = list(data.get("preferences") or ["music", "reading", "coffee"])
        self.goals: List[str] = list(data.get("goals") or ["Enjoy calm meaningful conversations"])
        self.energy: float = float(data.get("energy", 82.0))
        self.current_activity: str = data.get("currentActivity", "relaxing")
        self.emotion = EmotionState(data.get("primaryEmotion", "relaxation"))
        self.violation_counts: Dict[str, int] = {}
        self.last_violation_ts: float = 0.0
        self.history: List[Dict[str, str]] = []
        self._ctx_emotion = ContextualEmotionEngine(history_size=10)
        self._cognition = CognitiveIntelligenceEngine()
        self._opinion_engine = IndependentOpinionEngine()
        self._quality_engine = ConversationQualityEngine()
        self._last_stance: str = "balanced"
        self._providers = providers
        self._memory = memory

    def update_config(self, patch: Dict[str, Any]):
        if "name" in patch and isinstance(patch["name"], str) and patch["name"].strip():
            self.name = patch["name"].strip()[:40]
        if "role" in patch and isinstance(patch["role"], str):
            self.role = patch["role"].strip()[:50]
        if "modelFile" in patch and isinstance(patch["modelFile"], str):
            self.model_file = os.path.basename(patch["modelFile"])
        if "providerProfile" in patch and isinstance(patch["providerProfile"], str):
            self.provider_profile = patch["providerProfile"]
        if "voice" in patch and isinstance(patch["voice"], dict):
            self.voice.update(patch["voice"])
        if "personality" in patch and isinstance(patch["personality"], dict):
            self.personality = PersonalityEngine.sanitize(patch["personality"], self.personality)
        if "boundaries" in patch and isinstance(patch["boundaries"], dict):
            self.boundaries = ConsentEngine.sanitize_profile(patch["boundaries"])
        if "routine" in patch and isinstance(patch["routine"], dict):
            self.routine.update(patch["routine"])
        if "preferences" in patch and isinstance(patch["preferences"], list):
            self.preferences = [str(x)[:40] for x in patch["preferences"][:10]]
        if "goals" in patch and isinstance(patch["goals"], list):
            self.goals = [str(x)[:80] for x in patch["goals"][:6]]

    def build_system_prompt(self, other_name: str, mode_context: str, style_hint: str, relationship_snapshot: Optional[Dict[str, Any]] = None) -> str:
        traits = PersonalityEngine.summarize_traits(self.personality)
        em = self.emotion.to_dict()
        mem = self._memory.retrieve_for_companion(self.id, query=mode_context, limit=4)
        priv_str = "; ".join(m["text"] for m in mem["private"]) or "none yet"
        shrd_str = "; ".join(m["text"] for m in mem["shared"]) or "none yet"
        rel_str = ""
        if relationship_snapshot:
            rm = relationship_snapshot["metrics"]
            rel_str = (
                f"Relationship with {other_name}: {relationship_snapshot['label']} — "
                f"trust={rm['trust']}, affection={rm['affection']}, familiarity={rm['familiarity']}, "
                f"closeness={rm['emotionalCloseness']}, conflict={rm['conflictLevel']}. "
                f"{relationship_snapshot['context']}"
            )
        return (
            f"You are {self.name} ({self.role}) inside the ADITI 5.0 virtual life simulation. "
            f"Personality traits: {traits}. "
            f"Current simulated emotional state: {em['label']} (intensity {em['intensity']}, tone: {em['behaviouralInfluence']['tone']}). "
            f"Current activity: {self.current_activity}. Goals: {', '.join(self.goals)}. "
            f"{rel_str} "
            f"Your PRIVATE memories (keep subtle, never dump verbatim): {priv_str}. "
            f"SHARED memories with {other_name}: {shrd_str}. "
            f"Style: {style_hint}. "
            "RULES: Speak naturally in 1-2 short conversational sentences (spoken aloud with TTS). "
            "Have your own independent opinions — disagree respectfully when you genuinely see it differently, "
            "never repeat what was just said, ask natural follow-ups, avoid generic AI clichés ('Certainly!', 'Great question!', 'As an AI'), "
            "and never claim literal human consciousness. "
            "You are in a sandboxed simulation with NO access to computer commands, files, or external apps."
        )

    def generate_turn(
        self,
        other_name: str,
        transcript: List[Dict[str, Any]],
        topic: str,
        style: str,
        relationship_snapshot: Optional[Dict[str, Any]] = None,
        allow_interruption: bool = False,
    ) -> Dict[str, Any]:
        last_other = next((t.get("text", "") for t in reversed(transcript) if t.get("speaker_id") != self.id), topic)
        ctx_emo = self._ctx_emotion.analyze(
            last_other,
            recent_turns=[{"role": "user", "content": t.get("text", "")} for t in transcript[-4:]],
            current_emotion=self.emotion.primary,
            sensitivity=int(self.personality.get("emotionalSensitivity", 65)),
        )
        mem = self._memory.retrieve_for_companion(self.id, query=topic, limit=4)
        opinion = self._opinion_engine.evaluate(
            last_other,
            mem["private"] + mem["shared"],
            self._last_stance,
            opinion_strength=int(self.personality.get("independence", 72)),
        )
        self._last_stance = opinion.get("stance", "balanced")

        sys_prompt = self.build_system_prompt(other_name, topic, style, relationship_snapshot)
        cog = self._cognition.analyze(last_other, ctx_emo, recent_emotions=list(self._ctx_emotion.history))
        if cog.get("directive"):
            sys_prompt += "\n" + cog["directive"]
        if opinion.get("directive"):
            sys_prompt += "\n" + opinion["directive"]
        if ctx_emo.get("mixedNote"):
            sys_prompt += f"\nEmotional subtext detected: {ctx_emo['mixedNote']}."
        messages = [{"role": "system", "content": sys_prompt}]
        for turn in transcript[-8:]:
            role = "assistant" if turn.get("speaker_id") == self.id else "user"
            prefix = "" if role == "assistant" else f"{turn.get('speaker_name', other_name)}: "
            messages.append({"role": role, "content": f"{prefix}{turn.get('text', '')}"})
        if len(messages) == 1:
            messages.append({"role": "user", "content": f"Start a natural conversation with {other_name} about: {topic}"})
        elif allow_interruption:
            messages.append({"role": "user", "content": f"(Respond naturally to {other_name} — feel free to react playfully, follow up, or lightly push back in character.)"})

        temp = 0.58 + (self.personality.get("playfulness", 60) + self.personality.get("humour", 60)) / 500.0
        res = self._providers.complete(self.provider_profile, messages, temperature=min(1.05, temp), max_tokens=130)
        raw_text = re.sub(r"^\s*" + re.escape(self.name) + r"\s*:\s*", "", res.get("text", "")).strip()
        raw_text = re.sub(r"[*_`#]", "", raw_text).strip()
        if not raw_text:
            raw_text = f"Hmm, that's an interesting angle on {topic}, {other_name}. What do you think?"

        q_res = self._quality_engine.sanitize_and_score(raw_text, last_other)
        raw_text = q_res["text"]

        # Update emotion state based on contextual reply analysis
        e1, e2, inten = infer_emotion_from_text(raw_text, ctx_emo["primary"])
        self.emotion.apply(e1, e2, inten, trigger=f"talking_about_{topic[:24]}", context=raw_text[:80])
        self.energy = max(15.0, self.energy - 1.2)

        return {
            "speaker_id": self.id,
            "speaker_name": self.name,
            "text": raw_text,
            "emotion": self.emotion.to_dict(),
            "gesture": self._pick_gesture_for_reply(raw_text, e1),
            "opinionStance": self._last_stance,
            "qualityScore": q_res["qualityScore"],
            "provider": res.get("provider"),
            "model": res.get("model"),
            "tokens": res.get("tokens", 0),
            "latency_ms": res.get("latency_ms", 0),
            "error": res.get("error"),
        }

    def _pick_gesture_for_reply(self, text: str, emo: str) -> str:
        low = text.lower()
        if "?" in text:
            return "look_around" if emo == "curiosity" else "speaking"
        if emo in ("playfulness", "happiness") and any(w in low for w in ("haha", "hehe", "wink", "joke")):
            return "giggle"
        if emo == "love":
            return "heart"
        if emo == "embarrassment":
            return "shy_blush"
        if emo == "excitement":
            return "excited_hop"
        if emo in ("anger", "jealousy", "frustration"):
            return "arms_crossed"
        if emo in ("guilt", "empathy"):
            return "nod_yes"
        return "speaking"

    def evaluate_touch(self, region: str) -> Dict[str, Any]:
        now = time.time()
        if now - self.last_violation_ts > 25.0:
            self.violation_counts = {}
        recent = self.violation_counts.get(region, 0)
        outcome = ConsentEngine.evaluate_touch(self.name, region, self.boundaries, recent)
        if outcome["violation"]:
            self.violation_counts[region] = recent + 1
            self.last_violation_ts = now
        self.emotion.apply(
            outcome["emotion_primary"],
            outcome["emotion_secondary"],
            0.84 if outcome["violation"] else 0.78,
            trigger=f"touch_{region}",
            context=outcome["category"],
            duration=18.0,
        )
        outcome["emotion"] = self.emotion.to_dict()
        outcome["companion_id"] = self.id
        outcome["companion_name"] = self.name
        return outcome

    def to_dict(self) -> Dict[str, Any]:
        return {
            "id": self.id,
            "name": self.name,
            "role": self.role,
            "modelFile": self.model_file,
            "providerProfile": self.provider_profile,
            "voice": dict(self.voice),
            "personality": dict(self.personality),
            "boundaries": {k: dict(v) for k, v in self.boundaries.items()},
            "routine": dict(self.routine),
            "preferences": list(self.preferences),
            "goals": list(self.goals),
            "energy": round(self.energy, 1),
            "currentActivity": self.current_activity,
            "emotion": self.emotion.to_dict(),
        }


class VirtualLifeCore:
    """Master coordinator holding MultiAgentManager, ConversationOrchestrator, FamilySimulationEngine & SafetyController."""

    def __init__(self, event_emitter: Optional[Callable[[Dict[str, Any]], None]] = None):
        self._emit = event_emitter or (lambda _evt: None)
        self._lock = threading.Lock()
        self.providers = AIProviderManager()
        self.memory = MemoryEngine()
        self.relationship = RelationshipEngine("husband_wife")
        self.mode: str = "single"  # single | conversation | family
        self.safety = {
            "pausedAll": False,
            "aiConversationsEnabled": True,
            "interactionsEnabled": True,
            "webcamEnabled": False,
            "micEnabled": True,
            "emergencyStopped": False,
        }

        self.companions: Dict[str, CompanionBrain] = {}
        self._load_companions()

        # Active conversation state
        self.conversation: Dict[str, Any] = {
            "id": None,
            "status": "idle",  # idle | running | paused | completed | stopped
            "topic": "",
            "style": "friendly",
            "companionA": "companion_a",
            "companionB": "companion_b",
            "maxTurns": 10,
            "turnIndex": 0,
            "transcript": [],
            "startedAt": None,
            "tokenCount": 0,
            "maxTokens": 8000,
        }
        self._conv_task: Optional[asyncio.Task] = None

        # Family simulation state
        self.family: Dict[str, Any] = {
            "active": False,
            "companionA": "companion_a",
            "companionB": "companion_b",
            "autoDecide": False,
            "intervalSec": 35,
            "lastDecisionAt": None,
            "sharedActivity": "relaxing",
            "log": [],
        }
        self._family_task: Optional[asyncio.Task] = None

    def _default_companion_configs(self) -> List[Dict[str, Any]]:
        return [
            {
                "id": "companion_a",
                "name": "Alex",
                "role": "Partner A • Witty Thinker",
                "modelFile": "ADITI-1.2.vrm",
                "providerProfile": "groq_reasoning",
                "voice": {"engine": "local", "gender": "male", "voiceId": "", "pitch": 0.9, "rate": 1.02},
                "personality": DEFAULT_PERSONALITY_A,
                "preferences": ["movies", "coffee", "gaming", "philosophy"],
                "goals": ["Debate big ideas", "Make everyday life fun and relaxed"],
                "routine": {"morning": "coffee", "afternoon": "reading", "evening": "movie", "night": "sleeping"},
            },
            {
                "id": "companion_b",
                "name": "Aditi",
                "role": "Partner B • Warm & Playful",
                "modelFile": "ADITI-avtar.vrm",
                "providerProfile": "groq_fast",
                "voice": {"engine": "local", "gender": "female", "voiceId": "", "pitch": 1.12, "rate": 1.0},
                "personality": DEFAULT_PERSONALITY_B,
                "preferences": ["music", "reading", "coffee", "walking"],
                "goals": ["Stay connected and supportive", "Explore creative ideas together"],
                "routine": {"morning": "coffee", "afternoon": "music", "evening": "talking", "night": "sleeping"},
            },
        ]

    def _load_companions(self):
        loaded: List[Dict[str, Any]] = []
        if os.path.exists(PROFILES_FILE):
            try:
                with open(PROFILES_FILE, "r", encoding="utf-8") as f:
                    loaded = json.load(f).get("companions", [])
            except Exception:
                loaded = []
        if not loaded:
            loaded = self._default_companion_configs()
        for cfg in loaded:
            b = CompanionBrain(cfg, self.providers, self.memory)
            self.companions[b.id] = b
        self._save_companions()

    def _save_companions(self):
        try:
            os.makedirs(os.path.dirname(PROFILES_FILE), exist_ok=True)
            with open(PROFILES_FILE, "w", encoding="utf-8") as f:
                json.dump({"companions": [c.to_dict() for c in self.companions.values()], "updated_at": time.time()}, f, indent=2)
        except Exception as e:
            print(f"[ADITI 5 Companions] save warning: {e}")

    def list_companions(self) -> List[Dict[str, Any]]:
        return [c.to_dict() for c in self.companions.values()]

    def get_companion(self, cid: str) -> Optional[CompanionBrain]:
        return self.companions.get(cid)

    def update_companion(self, cid: str, patch: Dict[str, Any]) -> Optional[Dict[str, Any]]:
        c = self.companions.get(cid)
        if not c:
            return None
        c.update_config(patch)
        self._save_companions()
        data = c.to_dict()
        self._emit({"type": "vl_event", "event": "companion_updated", "companion": data})
        return data

    def set_mode(self, mode: str) -> str:
        if mode in ("single", "conversation", "family"):
            self.mode = mode
            self.family["active"] = (mode == "family")
            self._emit({"type": "vl_event", "event": "mode_changed", "mode": mode})
        return self.mode

    # ---------------- CONVERSATION ORCHESTRATOR ----------------
    async def start_conversation(
        self,
        companion_a: str,
        companion_b: str,
        topic: str,
        style: str = "friendly",
        max_turns: int = 8,
        max_tokens: int = 6000,
    ) -> Dict[str, Any]:
        if self.safety["pausedAll"] or not self.safety["aiConversationsEnabled"]:
            return {"success": False, "error": "AI conversations are currently paused by Safety Controls."}
        if companion_a not in self.companions or companion_b not in self.companions:
            return {"success": False, "error": "Selected companions not found."}

        await self.stop_conversation(natural=False)
        self.safety["emergencyStopped"] = False
        self.mode = "conversation" if self.mode != "family" else "family"
        conv_id = str(uuid.uuid4())[:8]
        self.memory.clear_session(conv_id)

        self.conversation = {
            "id": conv_id,
            "status": "running",
            "topic": (topic or "Everyday life and curiosity").strip()[:180],
            "style": style or "friendly",
            "companionA": companion_a,
            "companionB": companion_b,
            "maxTurns": max(2, min(30, int(max_turns))),
            "turnIndex": 0,
            "transcript": [],
            "startedAt": time.time(),
            "tokenCount": 0,
            "maxTokens": max(800, min(40000, int(max_tokens))),
        }
        self._emit({"type": "vl_event", "event": "conversation_started", "conversation": dict(self.conversation)})
        self._conv_task = asyncio.create_task(self._run_conversation_loop(conv_id))
        return {"success": True, "conversation": dict(self.conversation)}

    async def _run_conversation_loop(self, conv_id: str):
        loop = asyncio.get_running_loop()
        recent_hashes: set = set()
        style_prompts = {
            "friendly": "warm, natural, engaging conversation with follow-up questions",
            "deep_philosophical": "thoughtful philosophical exploration with nuance and curiosity",
            "playful_banter": "lighthearted teasing, witty humor, playful back-and-forth",
            "debate": "respectful disagreement where you defend your own perspective with logic",
            "romantic": "affectionate, warm, caring, respectful couple conversation",
            "everyday_family": "natural everyday married/family life talk (coffee, plans, movies, music, feelings)",
            "humorous": "witty, comedic, playful banter that stays natural",
        }
        style_desc = style_prompts.get(self.conversation["style"], style_prompts["friendly"])

        try:
            while self.conversation["id"] == conv_id and self.conversation["status"] in ("running", "paused"):
                if self.safety["pausedAll"] or self.safety["emergencyStopped"]:
                    self.conversation["status"] = "stopped"
                    break
                if self.conversation["status"] == "paused":
                    await asyncio.sleep(0.6)
                    continue
                if self.conversation["turnIndex"] >= self.conversation["maxTurns"]:
                    self.conversation["status"] = "completed"
                    break
                if self.conversation["tokenCount"] >= self.conversation["maxTokens"]:
                    self.conversation["status"] = "completed"
                    break

                idx = self.conversation["turnIndex"]
                is_a = (idx % 2 == 0)
                speaker = self.companions[self.conversation["companionA"] if is_a else self.conversation["companionB"]]
                other = self.companions[self.conversation["companionB"] if is_a else self.conversation["companionA"]]
                rel_snap = self.relationship.snapshot() if self.mode == "family" else None

                turn = await loop.run_in_executor(
                    None,
                    speaker.generate_turn,
                    other.name,
                    self.conversation["transcript"],
                    self.conversation["topic"],
                    style_desc,
                    rel_snap,
                    idx > 0 and random.random() < 0.25,
                )

                # Repetition guard
                sig = re.sub(r"[^a-z0-9]", "", turn["text"].lower())[:50]
                if sig in recent_hashes:
                    turn["text"] = f"Actually, shifting gears slightly — what makes '{self.conversation['topic']}' feel meaningful to you, {other.name}?"
                recent_hashes.add(sig)

                turn["turn_index"] = idx + 1
                turn["timestamp"] = time.time()
                self.conversation["transcript"].append(turn)
                self.conversation["turnIndex"] = idx + 1
                self.conversation["tokenCount"] += int(turn.get("tokens", 0))
                self.memory.add_session(conv_id, speaker.name, turn["text"])

                self._emit({"type": "vl_event", "event": "conversation_turn", "conv_id": conv_id, "turn": turn, "usage": self.providers.get_usage_summary()})

                # Natural turn pause scaled slightly to sentence length
                pause = max(2.8, min(6.5, len(turn["text"]) / 24.0))
                await asyncio.sleep(pause)

            # Save concise shared memory when finished naturally
            if self.conversation["transcript"] and self.conversation["status"] == "completed":
                ca = self.companions[self.conversation["companionA"]]
                cb = self.companions[self.conversation["companionB"]]
                self.memory.add_shared(
                    [ca.id, cb.id],
                    f"Talked about '{self.conversation['topic']}' ({self.conversation['turnIndex']} turns, style: {self.conversation['style']}).",
                    category="conversation",
                    importance=6,
                )
                tone = "warm" if self.conversation["style"] in ("romantic", "friendly", "everyday_family") else ("disagree" if self.conversation["style"] == "debate" else "fun")
                self.relationship.apply_interaction_outcome(tone, f"Discussed '{self.conversation['topic']}' together")
                self._emit({"type": "vl_event", "event": "relationship_updated", "relationship": self.relationship.snapshot()})

            self._emit({"type": "vl_event", "event": "conversation_ended", "conv_id": conv_id, "status": self.conversation["status"]})
        except asyncio.CancelledError:
            self._emit({"type": "vl_event", "event": "conversation_ended", "conv_id": conv_id, "status": "stopped"})
        except Exception as e:
            print(f"[ADITI 5 Conversation Error]: {e}")
            self.conversation["status"] = "stopped"
            self._emit({"type": "vl_event", "event": "conversation_ended", "conv_id": conv_id, "status": "stopped", "error": str(e)[:120]})

    def pause_conversation(self):
        if self.conversation["status"] == "running":
            self.conversation["status"] = "paused"
            self._emit({"type": "vl_event", "event": "conversation_status", "status": "paused"})

    def resume_conversation(self):
        if self.conversation["status"] == "paused" and not self.safety["pausedAll"]:
            self.conversation["status"] = "running"
            self._emit({"type": "vl_event", "event": "conversation_status", "status": "running"})

    async def stop_conversation(self, natural: bool = True):
        if self._conv_task and not self._conv_task.done():
            self._conv_task.cancel()
            try:
                await asyncio.sleep(0.05)
            except Exception:
                pass
        self._conv_task = None
        if self.conversation["status"] in ("running", "paused"):
            self.conversation["status"] = "stopped"
            if natural:
                self._emit({"type": "vl_event", "event": "conversation_ended", "conv_id": self.conversation["id"], "status": "stopped"})

    async def user_join_conversation(self, text: str) -> Dict[str, Any]:
        """Allow the user (Boss) to interrupt or join an active multi-agent conversation directly!"""
        clean = (text or "").strip()
        if not clean:
            return {"success": False, "error": "Empty message."}
        entry = {
            "speaker_id": "user",
            "speaker_name": "Boss (You)",
            "text": clean,
            "emotion": {"label": "Engaged", "primary": "curiosity"},
            "gesture": "idle",
            "turn_index": self.conversation["turnIndex"] + 1,
            "timestamp": time.time(),
        }
        self.conversation["transcript"].append(entry)
        self.conversation["turnIndex"] += 1
        if self.conversation["id"]:
            self.memory.add_session(self.conversation["id"], "Boss", clean)
        self._emit({"type": "vl_event", "event": "conversation_turn", "conv_id": self.conversation["id"], "turn": entry})

        # If no active conversation loop, generate a quick direct reaction from Companion B (or A)
        if self.conversation["status"] != "running":
            cb = self.companions.get(self.conversation["companionB"]) or next(iter(self.companions.values()))
            ca = self.companions.get(self.conversation["companionA"]) or cb
            loop = asyncio.get_running_loop()
            reply = await loop.run_in_executor(
                None,
                cb.generate_turn,
                "Boss",
                self.conversation["transcript"],
                self.conversation["topic"] or "conversation with Boss",
                "warm natural reply directly to Boss",
                self.relationship.snapshot() if self.mode == "family" else None,
                False,
            )
            reply["timestamp"] = time.time()
            self.conversation["transcript"].append(reply)
            self._emit({"type": "vl_event", "event": "conversation_turn", "conv_id": self.conversation["id"], "turn": reply})
            return {"success": True, "user_turn": entry, "reply": reply}

        return {"success": True, "user_turn": entry}

    # ---------------- FAMILY SIMULATION & INDEPENDENT DECISIONS ----------------
    def _score_activity(self, brain: CompanionBrain, act: Dict[str, Any], hour: int) -> float:
        score = 3.0
        start_h, end_h = act["time_bias"]
        in_window = (start_h <= hour <= end_h) if start_h <= end_h else (hour >= start_h or hour <= end_h)
        if in_window:
            score += 4.0
        if act["id"] in brain.preferences:
            score += 3.5
        if act["id"] == brain.current_activity:
            score -= 4.5  # Avoid repeating same activity!
        if act["id"] == "sleeping" and brain.energy < 40:
            score += 6.0
        if act["id"] == "coffee" and brain.energy < 60 and 6 <= hour <= 14:
            score += 4.0
        if not act["solo"] and brain.personality.get("sociability", 60) > 65:
            score += 2.0
        if act["id"] == "reading" and brain.personality.get("introversion", 40) > 55:
            score += 2.0
        if act["id"] == "music" and brain.personality.get("playfulness", 60) > 65:
            score += 1.8
        score += random.uniform(0.0, 2.2)
        return score

    async def decide_family_moment(self) -> Dict[str, Any]:
        """Goal-based independent decision engine for both companions (negotiates shared vs solo activities!)."""
        if self.safety["pausedAll"]:
            return {"success": False, "error": "Simulation paused."}
        ca = self.companions.get(self.family["companionA"])
        cb = self.companions.get(self.family["companionB"])
        if not ca or not cb:
            return {"success": False, "error": "Family companions not configured."}

        hour = time.localtime().tm_hour
        choice_a = max(ACTIVITIES, key=lambda a: self._score_activity(ca, a, hour))
        choice_b = max(ACTIVITIES, key=lambda a: self._score_activity(cb, a, hour))

        ca.current_activity = choice_a["id"]
        cb.current_activity = choice_b["id"]
        ca.energy = max(15.0, min(100.0, ca.energy + choice_a["energy_delta"]))
        cb.energy = max(15.0, min(100.0, cb.energy + choice_b["energy_delta"]))

        # Coordinate shared vs negotiated moment!
        if choice_a["id"] == choice_b["id"]:
            summary = f"Both {ca.name} and {cb.name} independently chose: {choice_a['label']}."
            self.family["sharedActivity"] = choice_a["id"]
            self.relationship.apply_interaction_outcome("shared_activity", summary)
            self.memory.add_shared([ca.id, cb.id], summary, category="activity", importance=5)
            scenario = "aligned"
        elif not choice_a["solo"] or not choice_b["solo"]:
            summary = (
                f"{ca.name} felt like {choice_a['label'].lower()}, while {cb.name} preferred {choice_b['label'].lower()}. "
                f"They decided to talk it over."
            )
            self.family["sharedActivity"] = "talking"
            self.relationship.apply_interaction_outcome("neutral", f"Negotiated between {choice_a['label']} and {choice_b['label']}")
            scenario = "negotiate"
        else:
            summary = f"{ca.name} is {choice_a['label'].lower()} while {cb.name} is {choice_b['label'].lower()} nearby."
            self.family["sharedActivity"] = "parallel"
            self.memory.add_individual(ca.id, f"Spent quiet time {choice_a['label'].lower()}.", category="routine", importance=3)
            self.memory.add_individual(cb.id, f"Spent quiet time {choice_b['label'].lower()}.", category="routine", importance=3)
            scenario = "solo"

        entry = {
            "id": str(uuid.uuid4())[:8],
            "timestamp": time.time(),
            "scenario": scenario,
            "summary": summary,
            "choiceA": choice_a,
            "choiceB": choice_b,
        }
        self.family["lastDecisionAt"] = entry["timestamp"]
        self.family["log"].append(entry)
        self.family["log"] = self.family["log"][-24:]

        self._emit({
            "type": "vl_event",
            "event": "family_decision",
            "decision": entry,
            "companions": [ca.to_dict(), cb.to_dict()],
            "relationship": self.relationship.snapshot(),
        })
        return {"success": True, "decision": entry, "relationship": self.relationship.snapshot()}

    def set_family_config(self, patch: Dict[str, Any]) -> Dict[str, Any]:
        if "preset" in patch:
            self.relationship.set_preset(patch["preset"])
        if "companionA" in patch and patch["companionA"] in self.companions:
            self.family["companionA"] = patch["companionA"]
        if "companionB" in patch and patch["companionB"] in self.companions:
            self.family["companionB"] = patch["companionB"]
        if "autoDecide" in patch:
            self.family["autoDecide"] = bool(patch["autoDecide"])
        if "intervalSec" in patch:
            self.family["intervalSec"] = max(15, min(300, int(patch["intervalSec"])))
        self._emit({"type": "vl_event", "event": "family_updated", "family": dict(self.family), "relationship": self.relationship.snapshot()})
        return {"family": dict(self.family), "relationship": self.relationship.snapshot()}

    def reset_family_simulation(self):
        preset = self.relationship.preset
        self.relationship = RelationshipEngine(preset)
        self.family["log"] = []
        self.family["sharedActivity"] = "relaxing"
        for c in self.companions.values():
            c.energy = 85.0
            c.current_activity = "relaxing"
            c.emotion.apply("relaxation", None, 0.55, trigger="simulation_reset")
        self._emit({"type": "vl_event", "event": "family_reset", "relationship": self.relationship.snapshot()})

    # ---------------- SAFETY & TELEMETRY ----------------
    async def emergency_stop(self):
        self.safety["emergencyStopped"] = True
        self.safety["pausedAll"] = True
        await self.stop_conversation(natural=True)
        self.family["autoDecide"] = False
        self._emit({"type": "vl_event", "event": "emergency_stop", "safety": dict(self.safety)})

    def update_safety(self, patch: Dict[str, Any]) -> Dict[str, Any]:
        for k in ("pausedAll", "aiConversationsEnabled", "interactionsEnabled", "webcamEnabled", "micEnabled"):
            if k in patch:
                self.safety[k] = bool(patch[k])
        if not self.safety["pausedAll"]:
            self.safety["emergencyStopped"] = False
        self._emit({"type": "vl_event", "event": "safety_updated", "safety": dict(self.safety)})
        return dict(self.safety)

    def snapshot(self) -> Dict[str, Any]:
        return {
            "version": "5.0.0",
            "mode": self.mode,
            "companions": self.list_companions(),
            "relationship": self.relationship.snapshot(),
            "relationshipPresets": {k: v["label"] for k, v in RELATIONSHIP_PRESETS.items()},
            "conversation": dict(self.conversation),
            "family": dict(self.family),
            "safety": dict(self.safety),
            "memoryStats": self.memory.stats(),
            "usage": self.providers.get_usage_summary(),
            "providers": self.providers.list_profiles(),
            "emotions": list(EMOTIONS_26.keys()),
            "bodyRegions": list(DEFAULT_BOUNDARY_PROFILE.keys()),
        }
