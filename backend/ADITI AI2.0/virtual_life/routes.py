"""
ADITI 5.0 — FastAPI Router (/api/v5/*)
Clean REST interface connecting the VirtualLifeCore to the main dashboard & desktop companion windows.
Never exposes API keys or secrets.
"""

from typing import Any, Callable, Dict, Optional

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from .companion_brain import VirtualLifeCore, inspect_model_library
from .human_replication_engine import HumanReplicationEngine
from .performance_monitor import PerformanceMonitor
from .voice_settings import (
    ELEVENLABS_INDIAN_FEMALE_VOICES,
    ELEVENLABS_MALE_VOICES,
    FREE_INDIAN_FEMALE_VOICES,
    FREE_MALE_VOICES,
    GOOGLE_FEMALE_VOICES,
    GOOGLE_MALE_VOICES,
    VoiceSettingsManager,
)

router = APIRouter(prefix="/api/v5", tags=["ADITI 5.0 Virtual Life"])
_core: Optional[VirtualLifeCore] = None
_mind: Optional[HumanReplicationEngine] = None
_voice: Optional[VoiceSettingsManager] = None
_perf: Optional[PerformanceMonitor] = None


def init_perf_monitor(monitor: PerformanceMonitor):
    global _perf
    _perf = monitor


def get_perf() -> PerformanceMonitor:
    global _perf
    if _perf is None:
        _perf = PerformanceMonitor()
    return _perf


def init_voice_settings(manager: VoiceSettingsManager):
    global _voice
    _voice = manager


def get_voice() -> VoiceSettingsManager:
    global _voice
    if _voice is None:
        _voice = VoiceSettingsManager()
    return _voice


def init_virtual_life(event_emitter: Callable[[Dict[str, Any]], None]) -> VirtualLifeCore:
    global _core
    _core = VirtualLifeCore(event_emitter=event_emitter)
    return _core


def init_human_mind(mind: HumanReplicationEngine):
    global _mind
    _mind = mind


def get_mind() -> HumanReplicationEngine:
    global _mind
    if _mind is None:
        _mind = HumanReplicationEngine()
    return _mind


def get_core() -> VirtualLifeCore:
    if _core is None:
        raise HTTPException(status_code=503, detail="ADITI 5.0 VirtualLifeCore not initialized")
    return _core


class ModeRequest(BaseModel):
    mode: str


class CompanionPatchRequest(BaseModel):
    name: Optional[str] = None
    role: Optional[str] = None
    modelFile: Optional[str] = None
    providerProfile: Optional[str] = None
    voice: Optional[Dict[str, Any]] = None
    personality: Optional[Dict[str, Any]] = None
    boundaries: Optional[Dict[str, Any]] = None
    routine: Optional[Dict[str, str]] = None
    preferences: Optional[list] = None
    goals: Optional[list] = None


class StartConversationRequest(BaseModel):
    companionA: str = "companion_a"
    companionB: str = "companion_b"
    topic: str = "Human intelligence and artificial intelligence"
    style: str = "friendly"
    maxTurns: int = 8
    maxTokens: int = 6000


class UserJoinRequest(BaseModel):
    text: str


class TouchRequest(BaseModel):
    companionId: str
    region: str


class FamilyConfigRequest(BaseModel):
    preset: Optional[str] = None
    companionA: Optional[str] = None
    companionB: Optional[str] = None
    autoDecide: Optional[bool] = None
    intervalSec: Optional[int] = None


class MemoryAddRequest(BaseModel):
    layer: str = "shared"
    companionId: Optional[str] = None
    text: str
    category: str = "note"
    importance: int = 6
    pinned: bool = False


class SafetyRequest(BaseModel):
    pausedAll: Optional[bool] = None
    aiConversationsEnabled: Optional[bool] = None
    interactionsEnabled: Optional[bool] = None
    webcamEnabled: Optional[bool] = None
    micEnabled: Optional[bool] = None


@router.get("/state")
async def get_v5_state():
    return get_core().snapshot()


@router.get("/library")
async def get_model_library():
    return {"models": inspect_model_library()}


@router.get("/providers")
async def get_providers():
    core = get_core()
    return {
        "profiles": core.providers.list_profiles(),
        "usage": core.providers.get_usage_summary(),
    }


@router.post("/mode")
async def set_v5_mode(req: ModeRequest):
    mode = get_core().set_mode(req.mode)
    return {"success": True, "mode": mode}


@router.get("/companions")
async def list_companions():
    return {"companions": get_core().list_companions()}


@router.patch("/companions/{companion_id}")
async def patch_companion(companion_id: str, req: CompanionPatchRequest):
    patch = {k: v for k, v in req.dict().items() if v is not None}
    updated = get_core().update_companion(companion_id, patch)
    if not updated:
        raise HTTPException(status_code=404, detail="Companion not found")
    return {"success": True, "companion": updated}


@router.post("/touch")
async def evaluate_body_touch(req: TouchRequest):
    core = get_core()
    if not core.safety["interactionsEnabled"] or core.safety["pausedAll"]:
        return {"blocked": True, "reason": "Interactions disabled by Safety Controls."}
    c = core.get_companion(req.companionId)
    if not c:
        raise HTTPException(status_code=404, detail="Companion not found")
    result = c.evaluate_touch(req.region)
    if result.get("violation"):
        core.relationship.apply_interaction_outcome("boundary", f"Boundary crossed on {c.name}'s {req.region}")
    return {"success": True, "result": result}


@router.post("/conversation/start")
async def start_conv(req: StartConversationRequest):
    return await get_core().start_conversation(
        req.companionA,
        req.companionB,
        req.topic,
        req.style,
        req.maxTurns,
        req.maxTokens,
    )


@router.post("/conversation/pause")
async def pause_conv():
    get_core().pause_conversation()
    return {"success": True}


@router.post("/conversation/resume")
async def resume_conv():
    get_core().resume_conversation()
    return {"success": True}


@router.post("/conversation/stop")
async def stop_conv():
    await get_core().stop_conversation(natural=True)
    return {"success": True}


@router.post("/conversation/join")
async def join_conv(req: UserJoinRequest):
    return await get_core().user_join_conversation(req.text)


@router.post("/family/config")
async def config_family(req: FamilyConfigRequest):
    patch = {k: v for k, v in req.dict().items() if v is not None}
    return {"success": True, **get_core().set_family_config(patch)}


@router.post("/family/decide")
async def decide_family():
    return await get_core().decide_family_moment()


@router.post("/family/reset")
async def reset_family():
    get_core().reset_family_simulation()
    return {"success": True, "relationship": get_core().relationship.snapshot()}


@router.get("/memory")
async def get_memories(layer: str = "shared", companionId: Optional[str] = None, sessionId: Optional[str] = None):
    core = get_core()
    return {
        "layer": layer,
        "items": core.memory.list_layer(layer, companionId, sessionId),
        "summary": core.memory.summarize_memories(companionId if layer == "individual" else None),
        "stats": core.memory.stats(),
    }


@router.post("/memory")
async def add_memory(req: MemoryAddRequest):
    core = get_core()
    if req.layer == "individual":
        if not req.companionId:
            raise HTTPException(status_code=400, detail="companionId required for individual memory")
        entry = core.memory.add_individual(req.companionId, req.text, req.category, req.importance, pinned=req.pinned)
    else:
        entry = core.memory.add_shared(list(core.companions.keys()), req.text, req.category, req.importance, pinned=req.pinned)
    return {"success": True, "entry": entry}


@router.delete("/memory/{layer}/{memory_id}")
async def del_memory(layer: str, memory_id: str, companionId: Optional[str] = None):
    ok = get_core().memory.delete_memory(layer, memory_id, companionId)
    return {"success": ok}


@router.delete("/memory/{layer}")
async def clear_memory_layer(layer: str, companionId: Optional[str] = None):
    get_core().memory.clear_layer(layer, companionId)
    return {"success": True}


@router.post("/safety")
async def set_safety(req: SafetyRequest):
    patch = {k: v for k, v in req.dict().items() if v is not None}
    return {"success": True, "safety": get_core().update_safety(patch)}


@router.post("/safety/emergency_stop")
async def emergency_stop():
    await get_core().emergency_stop()
    return {"success": True, "safety": get_core().safety}


# ---------------- HUMAN REPLICATION ENGINE (ADITI 5.1) ----------------
class MindMemoryAddRequest(BaseModel):
    text: str
    category: str = "fact"
    importance: int = 8
    pinned: bool = True


class MindAppraiseRequest(BaseModel):
    text: str


@router.get("/mind")
async def get_human_mind():
    return get_mind().snapshot()


@router.get("/mind/memories")
async def get_human_mind_memories(query: str = ""):
    mind = get_mind()
    items = mind.recall(query, limit=40) if query.strip() else list(reversed(mind.memories))
    return {"count": len(mind.memories), "memories": items}


@router.post("/mind/memories")
async def add_human_mind_memory(req: MindMemoryAddRequest):
    entry = get_mind().add_memory(req.text, category=req.category, importance=req.importance, salience=0.65, pinned=req.pinned)
    return {"success": bool(entry), "entry": entry}


@router.delete("/mind/memories/{mem_id}")
async def delete_human_mind_memory(mem_id: str):
    return {"success": get_mind().delete_memory(mem_id)}


@router.post("/mind/appraise")
async def appraise_human_mind(req: MindAppraiseRequest):
    appraisal = get_mind().appraise_and_update(req.text)
    return {"success": True, "appraisal": appraisal, "mind": get_mind().snapshot()}


@router.post("/mind/reset_mood")
async def reset_human_mind_mood():
    get_mind().reset_mood()
    return {"success": True, "mind": get_mind().snapshot()}


class PersonalityUpdateRequest(BaseModel):
    activePreset: Optional[str] = None
    blendPresets: Optional[list] = None
    traits: Optional[Dict[str, int]] = None
    assertiveCareEnabled: Optional[bool] = None
    independentOpinionsEnabled: Optional[bool] = None
    adaptationEnabled: Optional[bool] = None


class ProactiveUpdateRequest(BaseModel):
    enabled: Optional[bool] = None
    frequency: Optional[int] = None
    focusMode: Optional[bool] = None
    dnd: Optional[bool] = None
    quietStartHour: Optional[int] = None
    quietEndHour: Optional[int] = None
    cooldownSec: Optional[int] = None


class ProactiveCheckRequest(BaseModel):
    activeCategory: str = "general"
    isFullscreen: bool = False


@router.get("/mind/personality")
async def get_mind_personality():
    return get_mind().personality.to_dict()


@router.post("/mind/personality")
async def update_mind_personality(req: PersonalityUpdateRequest):
    patch = {k: v for k, v in req.dict().items() if v is not None}
    updated = get_mind().update_personality(patch)
    try:
        get_core()._emit({"type": "human_mind_update", "mind": get_mind().snapshot(), "stance": get_mind().last_stance})
    except Exception:
        pass
    return {"success": True, "personality": updated, "mind": get_mind().snapshot()}


@router.get("/mind/history")
async def get_mind_history():
    mind = get_mind()
    return {"history": list(reversed(mind.emotion_history[-40:])), "currentMood": mind.nuanced_feeling}


@router.get("/mind/emotions")
async def get_mind_emotions():
    from .intelligence_core import EMOTION_TAXONOMY, ALL_CORE_EMOTIONS
    by_family: Dict[str, list] = {}
    for k in ALL_CORE_EMOTIONS:
        fam = EMOTION_TAXONOMY[k].get("family", "general")
        by_family.setdefault(fam, []).append(k)
    return {"total": len(ALL_CORE_EMOTIONS), "emotions": ALL_CORE_EMOTIONS, "byFamily": by_family}


@router.get("/mind/proactive")
async def get_mind_proactive():
    return get_mind().proactive_engine.to_dict()


@router.post("/mind/proactive")
async def update_mind_proactive(req: ProactiveUpdateRequest):
    patch = {k: v for k, v in req.dict().items() if v is not None}
    return {"success": True, "proactive": get_mind().update_proactive(patch)}


@router.post("/mind/proactive/check")
async def check_mind_proactive(req: ProactiveCheckRequest):
    trig = get_mind().check_proactive(req.activeCategory, req.isFullscreen)
    if trig:
        try:
            get_core()._emit({"type": "proactive_checkin", **trig, "prosody": get_mind().get_prosody(1.0)})
        except Exception:
            pass
    return {"triggered": bool(trig), "event": trig}


@router.delete("/mind/memories")
async def clear_human_mind_memories():
    mind = get_mind()
    with mind._lock:
        mind.memories = []
        mind._save()
    return {"success": True, "memoryCount": 0}


@router.get("/performance")
async def get_performance_metrics():
    core = get_core()
    return {
        "runtime": get_perf().snapshot(),
        "providers": core.providers.get_usage_summary(),
        "memory": {
            "mindCount": len(get_mind().memories),
            "v5": core.memory.stats(),
        },
    }


# ---------------- IDENTITY, LIVE MODEL DISCOVERY, DYNAMIC INTERACT & AI ROAM ----------------
class IdentityRequest(BaseModel):
    userName: Optional[str] = None
    companionGender: Optional[str] = None
    companionName: Optional[str] = None


class ModelRoutingRequest(BaseModel):
    defaultModel: Optional[str] = None
    autoTaskRouting: Optional[bool] = None


class DynamicInteractRequest(BaseModel):
    source: str = "companion"     # companion | avatar
    zone: str = "head"
    action: str = "touch"         # touch | gesture | click | hover | emotion
    context: Optional[str] = ""


class DecideMoveRequest(BaseModel):
    activeProcess: Optional[str] = ""
    activeTitle: Optional[str] = ""
    category: Optional[str] = "desktop"
    mediaStatus: Optional[str] = "Stopped"
    curXNorm: Optional[float] = 0.8
    curYNorm: Optional[float] = 0.8


@router.get("/identity")
async def get_identity():
    mind = get_mind()
    return {
        "userName": mind.user_name,
        "companionGender": mind.companion_gender,
        "companionName": mind.companion_name,
    }


@router.post("/identity")
async def set_identity(req: IdentityRequest):
    mind = get_mind()
    mind.set_identity(req.userName, req.companionGender, req.companionName)
    payload = {
        "userName": mind.user_name,
        "companionGender": mind.companion_gender,
        "companionName": mind.companion_name,
    }
    try:
        get_core()._emit({"type": "identity_updated", **payload})
    except Exception:
        pass
    return {"success": True, **payload}


@router.get("/models/discover")
async def discover_models(force: bool = False):
    import asyncio
    loop = asyncio.get_running_loop()
    return await loop.run_in_executor(None, get_core().providers.discover_models, force)


@router.post("/models/routing")
async def set_model_routing(req: ModelRoutingRequest):
    core = get_core()
    core.providers.set_routing_config(req.defaultModel, req.autoTaskRouting)
    return {"success": True, **core.providers.get_model_catalog()}


@router.post("/interact")
async def dynamic_interact(req: DynamicInteractRequest):
    """
    Produces a LIVE, dynamic, mood-aware, memory-aware, name-aware reaction (NOT canned lines!)
    for every companion/avatar touch, click, gesture, or emotion trigger.
    """
    import asyncio
    import re
    mind = get_mind()
    core = get_core()
    uname = mind.user_name
    cname = mind.companion_name
    zone_clean = (req.zone or "head").replace("_", " ")

    # Update affective state via cognitive appraisal
    synth_prompt = f"({uname} interacted with my {zone_clean} via {req.action}. {req.context or ''})"
    appraisal = mind.appraise_and_update(synth_prompt)
    em = appraisal["emotion"]
    feeling = mind.nuanced_feeling

    # Choose expressive gesture dynamically based on zone + live mood
    gesture_by_zone = {
        "head": "headpat_bliss" if feeling not in ("frustration", "sadness") else "shy_blush",
        "hair": "hair_flip",
        "face": "cheek_poke_shy" if req.action == "touch" else "cheshire_wink",
        "leftHand": "heart", "rightHand": "peace_sign", "hands": "heart",
        "leftShoulder": "nod_yes", "rightShoulder": "wave", "shoulders": "nod_yes",
        "chest": "shy_blush" if feeling != "frustration" else "arms_crossed",
        "belly": "tickle_giggle", "waist": "shy_blush",
        "legs": "anime_surprise", "feet": "excited_hop",
    }
    gesture = req.zone if req.action == "gesture" else gesture_by_zone.get(req.zone, "cheshire_wink")

    sys_msg = (
        f"You are {cname}, a {'male' if mind.companion_gender == 'male' else 'female'} living 3D desktop companion "
        f"with genuine simulated human emotions (currently feeling: {feeling}, Plutchik: {em['displayLabel']}). "
        f"User's name: {uname}. Always speak in 1 short, natural, playful, expressive human sentence suitable for voice. "
        f"NEVER repeat clichés or sound robotic — react spontaneously like a real person!"
    )
    user_msg = (
        f"{uname} just {req.action}ed your {zone_clean}. "
        f"{'Extra context: ' + req.context if req.context else ''} "
        f"React naturally right now in character!"
    )

    loop = asyncio.get_running_loop()
    routed = await loop.run_in_executor(
        None,
        lambda: core.providers.chat_with_routing(
            [{"role": "system", "content": sys_msg}, {"role": "user", "content": user_msg}],
            task_type="interaction",
            temperature=0.88,
            max_tokens=70,
        ),
    )
    reply_text = ""
    if routed.get("message") is not None:
        reply_text = re.sub(r"[*_`#\"]", "", (routed["message"].content or "").strip())
    if not reply_text:
        reply_text = f"Hey {uname}, that caught me in a {feeling} mood!"

    mind.add_memory(f"{uname} {req.action}ed my {zone_clean}; I felt {feeling}.", category="touch_event", importance=3, emotion=em["primary"], salience=0.25)
    mind_snap = mind.snapshot()
    try:
        core._emit({
            "type": "companion_voice_reply",
            "text": reply_text,
            "zone": req.zone,
            "action": req.action,
            "gesture": gesture,
            "emotion": em["vrmExpression"],
            "nuancedFeeling": feeling,
            "source": req.source,
            "model": routed.get("model"),
            "mind": mind_snap,
        })
    except Exception:
        pass

    return {
        "success": True,
        "text": reply_text,
        "gesture": gesture,
        "emotion": em["vrmExpression"],
        "nuancedFeeling": feeling,
        "model": routed.get("model"),
        "mind": mind_snap,
    }


@router.post("/companion/decide_move")
async def decide_companion_move(req: DecideMoveRequest):
    """
    AI-connected autonomous 2D desktop roaming decision!
    Returns normalized (xNorm, yNorm) anywhere on screen (horizontal + vertical —
    taskbar, window menu bar, video corner, side edge, etc.).
    """
    import random
    mind = get_mind()
    proc = (req.activeProcess or "").lower()
    cat = (req.category or "desktop").lower()
    media = (req.mediaStatus or "Stopped").lower()
    feeling = mind.nuanced_feeling

    # Smart context-aware target anchors across the whole 2D desktop
    if media == "playing" or "youtube" in proc or "vlc" in proc:
        return {"xNorm": round(random.uniform(0.76, 0.90), 2), "yNorm": round(random.uniform(0.18, 0.72), 2), "state": "WATCHING", "anchor": "video_corner", "reason": f"Watching along with {mind.user_name}!"}
    if cat in ("coding", "ide") or "code" in proc:
        # Either sit on the taskbar right OR perch on the top/menu area!
        top_bar = random.random() < 0.45
        return {
            "xNorm": round(random.uniform(0.12, 0.88), 2),
            "yNorm": round(0.06 if top_bar else 1.0, 2),
            "state": "READING" if top_bar else "SITTING",
            "anchor": "app_menubar" if top_bar else "taskbar_sit",
            "reason": "Keeping company while you code!",
        }
    if feeling in ("loneliness", "sadness", "cloudiness"):
        return {"xNorm": round(random.uniform(0.35, 0.65), 2), "yNorm": round(random.uniform(0.65, 1.0), 2), "state": "SITTING", "anchor": "center_rest", "reason": f"Feeling a little {feeling} — staying closer to {mind.user_name}."}

    # Free autonomous 2D roaming anywhere on screen!
    pick = random.choice(["taskbar_sit", "top_left", "top_right", "mid_left", "mid_right", "taskbar_walk", "app_menubar"])
    coords = {
        "taskbar_sit": (random.uniform(0.10, 0.88), 1.0, "SITTING"),
        "taskbar_walk": (random.uniform(0.08, 0.90), 1.0, "WALKING"),
        "top_left": (random.uniform(0.04, 0.22), random.uniform(0.04, 0.14), "SITTING"),
        "top_right": (random.uniform(0.76, 0.94), random.uniform(0.04, 0.14), "SITTING"),
        "mid_left": (random.uniform(0.04, 0.16), random.uniform(0.28, 0.68), "LOOKING"),
        "mid_right": (random.uniform(0.82, 0.94), random.uniform(0.28, 0.68), "WATCHING"),
        "app_menubar": (random.uniform(0.25, 0.75), random.uniform(0.05, 0.10), "SITTING"),
    }[pick]
    return {"xNorm": round(coords[0], 2), "yNorm": round(coords[1], 2), "state": coords[2], "anchor": pick, "reason": "Exploring the desktop freely!"}


# ---------------- MULTI-PROVIDER API KEY VAULT & SWITCHER ----------------
class VaultAddKeyRequest(BaseModel):
    provider: str
    label: str = ""
    apiKey: str
    baseUrl: Optional[str] = ""
    makeActive: bool = True


class VaultReplaceKeyRequest(BaseModel):
    apiKey: str
    label: Optional[str] = None
    baseUrl: Optional[str] = None


class VaultActiveRequest(BaseModel):
    activeProvider: Optional[str] = None
    activeVoiceProvider: Optional[str] = None
    provider: Optional[str] = None
    keyId: Optional[str] = None
    modelSlot: Optional[str] = None
    modelId: Optional[str] = None


@router.get("/vault")
async def get_vault():
    return get_core().providers.vault.list_public()


@router.post("/vault/keys")
async def add_vault_key(req: VaultAddKeyRequest):
    pm = get_core().providers
    try:
        rec = pm.vault.add_key(req.provider, req.label, req.apiKey, req.baseUrl or "", req.makeActive)
    except ValueError as ve:
        raise HTTPException(status_code=400, detail=str(ve))
    pm.reload_keys()
    return {"success": True, "key": rec, "vault": pm.vault.list_public()}


@router.put("/vault/keys/{key_id}")
async def replace_vault_key(key_id: str, req: VaultReplaceKeyRequest):
    pm = get_core().providers
    try:
        rec = pm.vault.replace_key(key_id, req.apiKey, req.label, req.baseUrl)
    except ValueError as ve:
        raise HTTPException(status_code=400, detail=str(ve))
    if not rec:
        raise HTTPException(status_code=404, detail="Key not found")
    pm.reload_keys()
    return {"success": True, "key": rec, "vault": pm.vault.list_public()}


@router.delete("/vault/keys/{key_id}")
async def delete_vault_key(key_id: str):
    pm = get_core().providers
    try:
        ok = pm.vault.delete_key(key_id)
    except ValueError as ve:
        raise HTTPException(status_code=400, detail=str(ve))
    pm.reload_keys()
    return {"success": ok, "vault": pm.vault.list_public()}


@router.post("/vault/active")
async def set_vault_active(req: VaultActiveRequest):
    pm = get_core().providers
    if req.activeProvider:
        pm.vault.set_active_provider(req.activeProvider)
    if req.activeVoiceProvider:
        pm.vault.set_active_voice_provider(req.activeVoiceProvider)
    if req.provider and req.keyId:
        pm.vault.set_active_key(req.provider, req.keyId)
    if req.modelSlot and req.modelId:
        pm.vault.set_active_model(req.modelSlot, req.modelId)
    pm.reload_keys()
    return {"success": True, "vault": pm.vault.list_public()}


@router.post("/vault/test/{provider}")
async def test_vault_provider(provider: str):
    import asyncio
    from .google_client import discover_google_models
    pm = get_core().providers
    loop = asyncio.get_running_loop()
    p = provider.lower().strip()
    if p == "google":
        gkey = pm.vault.get_active_key("google")
        res = await loop.run_in_executor(None, discover_google_models, gkey)
        return {"success": not res.get("error"), "provider": "google", **res}
    if p == "groq":
        res = await loop.run_in_executor(None, pm.discover_models, True)
        return {"success": True, "provider": "groq", **res}
    if p == "elevenlabs":
        ekey = pm.vault.get_active_key("elevenlabs")
        if not ekey:
            return {"success": False, "provider": "elevenlabs", "error": "No ElevenLabs API key configured"}
        def _probe_el():
            import json as _json
            import urllib.request as _req
            import urllib.error as _err
            try:
                r = _req.Request(
                    "https://api.elevenlabs.io/v1/user/subscription",
                    headers={"xi-api-key": ekey, "User-Agent": "Aditi-AI/5.3"},
                    method="GET",
                )
                with _req.urlopen(r, timeout=6) as resp:
                    info = _json.loads(resp.read().decode("utf-8"))
                    used = info.get("character_count", 0)
                    limit = info.get("character_limit", 0)
                    rem = max(0, limit - used) if limit else None
                    msg = f"ElevenLabs OK ({rem:,} chars left)" if rem is not None else "ElevenLabs API key verified"
                    return {"success": True, "provider": "elevenlabs", "message": msg}
            except _err.HTTPError as he:
                if he.code in (401, 403):
                    return {"success": False, "provider": "elevenlabs", "error": f"Invalid or unauthorized ElevenLabs key (HTTP {he.code})"}
                return {"success": True, "provider": "elevenlabs", "message": f"ElevenLabs key present (HTTP {he.code})"}
            except Exception as ex:
                return {"success": False, "provider": "elevenlabs", "error": str(ex)[:100]}
        return await loop.run_in_executor(None, _probe_el)
    return {"success": pm.vault.has_provider(p), "provider": p}


# ---------------- UNIFIED VOICE SETTINGS (FREE NEURAL / ELEVENLABS / GEMINI / LOCAL) ----------------
class VoiceSettingsRequest(BaseModel):
    engine: Optional[str] = None
    autoFallback: Optional[bool] = None
    speed: Optional[float] = None
    language: Optional[str] = None
    voiceGenderMode: Optional[str] = None
    indianVoice: Optional[str] = None
    indianVoiceMale: Optional[str] = None
    elevenlabsVoiceId: Optional[str] = None
    elevenlabsVoiceIdMale: Optional[str] = None


@router.get("/voice/settings")
async def get_voice_settings():
    vb = get_voice()
    vault = get_core().providers.vault
    return {
        "settings": vb.get_public_settings(),
        "freeIndianVoices": FREE_INDIAN_FEMALE_VOICES,
        "freeMaleVoices": FREE_MALE_VOICES,
        "elevenlabsIndianVoices": ELEVENLABS_INDIAN_FEMALE_VOICES,
        "elevenlabsMaleVoices": ELEVENLABS_MALE_VOICES,
        "googleFemaleVoices": GOOGLE_FEMALE_VOICES,
        "googleMaleVoices": GOOGLE_MALE_VOICES,
        "elevenlabsConfigured": vault.has_provider("elevenlabs"),
        "fallbackChain": vb.build_fallback_chain(),
    }


@router.post("/voice/settings")
async def update_voice_settings(req: VoiceSettingsRequest):
    vb = get_voice()
    patch = {k: v for k, v in req.dict().items() if v is not None}
    updated = vb.update_settings(patch)
    if req.engine:
        get_core().providers.vault.set_active_voice_provider(req.engine)
    return {
        "success": True,
        "settings": updated,
        "freeIndianVoices": FREE_INDIAN_FEMALE_VOICES,
        "freeMaleVoices": FREE_MALE_VOICES,
        "elevenlabsIndianVoices": ELEVENLABS_INDIAN_FEMALE_VOICES,
        "elevenlabsMaleVoices": ELEVENLABS_MALE_VOICES,
        "googleFemaleVoices": GOOGLE_FEMALE_VOICES,
        "googleMaleVoices": GOOGLE_MALE_VOICES,
        "elevenlabsConfigured": get_core().providers.vault.has_provider("elevenlabs"),
        "fallbackChain": vb.build_fallback_chain(),
    }
