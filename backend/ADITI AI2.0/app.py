import asyncio
import base64
import io
import json
import multiprocessing
import os
import random
import re
import sys
import time
import urllib.error
import urllib.request
from typing import Any, Dict, List, Optional, Set

from fastapi import FastAPI, File, HTTPException, UploadFile, WebSocket, WebSocketDisconnect
from fastapi.responses import FileResponse, JSONResponse, Response
from fastapi.staticfiles import StaticFiles
from groq import Groq
from pydantic import BaseModel

import automation
import config
import desktop_vision
from virtual_life import routes as vl_routes
from virtual_life.human_replication_engine import HumanReplicationEngine
from virtual_life.intelligence_core import get_voice_prosody
from virtual_life.performance_monitor import PerformanceMonitor
from virtual_life.voice_settings import VoiceSettingsManager

app = FastAPI(title=f"{config.APP_NAME} {config.APP_VERSION} — {config.APP_EDITION}")


@app.middleware("http")
async def disable_ui_cache(request, call_next):
    response = await call_next(request)
    p = request.url.path or ""
    if p == "/" or (p.startswith("/static/") and p.endswith((".html", ".js", ".css"))):
        response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate, max-age=0"
        response.headers["Pragma"] = "no-cache"
    return response

BASE_DIR = getattr(sys, "_MEIPASS", os.path.dirname(os.path.abspath(__file__)))
STATIC_DIR = os.path.join(BASE_DIR, "static")
COMPANION_DIR = os.path.join(BASE_DIR, "companion")
if not os.path.isdir(STATIC_DIR):
    STATIC_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "static")
if not os.path.isdir(COMPANION_DIR):
    COMPANION_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "companion")
os.makedirs(STATIC_DIR, exist_ok=True)
app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")
if os.path.isdir(COMPANION_DIR):
    app.mount("/companion", StaticFiles(directory=COMPANION_DIR), name="companion")

# Groq Client Initialization (graceful if key unset)
groq_client = Groq(api_key=config.GROQ_API_KEY) if config.GROQ_API_KEY else None

# Active WebSocket clients & main asyncio loop (for overlay events & timers)
active_websockets: Set[WebSocket] = set()
_main_loop: Optional[asyncio.AbstractEventLoop] = None

# Conversation History
conversation_history: List[Dict[str, Any]] = [
    {"role": "system", "content": config.SYSTEM_PROMPT}
]

# Only filter classic Whisper pure-silence/YouTube-subtitle hallucinations (NEVER drop real speech!)
PHANTOM_TRANSCRIPTS = {
    "", ".", "..", "...",
    "thanks for watching",
    "thank you for watching",
    "subtitles by",
    "please subscribe",
    "like and subscribe",
    "mbc",
}


def reset_conversation_history():
    global conversation_history
    conversation_history = [{"role": "system", "content": config.SYSTEM_PROMPT}]


def trim_history():
    """Keep system prompt + recent COMPLETE user/assistant turns (never split a tool_calls/tool pair!)."""
    global conversation_history
    if len(conversation_history) <= 18:
        return
    sys_msg = conversation_history[0]
    tail = conversation_history[-14:]
    # Drop leading orphan tool/assistant messages until we land on a clean user turn
    while tail and tail[0].get("role") != "user":
        tail.pop(0)
    conversation_history = [sys_msg] + tail


async def broadcast_json(payload: Dict[str, Any]):
    dead = []
    for ws in list(active_websockets):
        try:
            await ws.send_json(payload)
        except Exception:
            dead.append(ws)
    for ws in dead:
        active_websockets.discard(ws)


def _threadsafe_broadcast(payload: Dict[str, Any]):
    if _main_loop and _main_loop.is_running():
        asyncio.run_coroutine_threadsafe(broadcast_json(payload), _main_loop)


# Hook desktop_vision overlay events & automation timers into WebSocket broadcast
desktop_vision.register_overlay_emitter(
    lambda evt: _threadsafe_broadcast({"type": "overlay_event", "event": evt})
)
automation.register_timer_callback(
    lambda msg: _threadsafe_broadcast({
        "type": "timer_alert",
        "text": msg,
        "gesture": "wave",
        "timestamp": automation.system_control("get_time").get("time", ""),
    })
)
automation.register_companion_callback(
    lambda cmd: _threadsafe_broadcast({
        "type": "companion_command",
        "command": cmd,
    })
)


def _dispatch_inbuilt_browser(payload: Dict[str, Any]) -> bool:
    if not active_websockets:
        return False
    _threadsafe_broadcast({
        "type": "open_browser",
        "url": payload.get("url", "https://www.youtube.com"),
        "title": payload.get("title", ""),
        "autoplay": bool(payload.get("autoplay", False)),
    })
    return True


automation.register_browser_callback(_dispatch_inbuilt_browser)


# Mount ADITI 5.0 Virtual Life + ADITI 5.4 Human Mind + Unified Voice Settings + Perf Monitor
human_mind = HumanReplicationEngine()
voice_settings = VoiceSettingsManager()
perf_monitor = PerformanceMonitor()
vl_routes.init_human_mind(human_mind)
vl_routes.init_voice_settings(voice_settings)
vl_routes.init_perf_monitor(perf_monitor)
app.include_router(vl_routes.router)
vl_core = vl_routes.init_virtual_life(lambda evt: _threadsafe_broadcast(evt))

# Restore recent conversation context for cross-restart continuity!
if human_mind.recent_dialog:
    conversation_history = [{"role": "system", "content": config.SYSTEM_PROMPT}] + list(human_mind.recent_dialog[-12:])


@app.on_event("startup")
async def on_startup():
    global _main_loop
    _main_loop = asyncio.get_running_loop()


GREETING_PATTERNS = [
    r"^(hi|hello|hey|yo|hii+)(\s+aditi)?$",
    r"^good\s+(morning|afternoon|evening)(\s+aditi)?$",
    r"^are\s+you\s+there(\s+aditi)?$",
    r"^what'?s\s+up(\s+aditi)?$",
    r"^aditi$",
]


def is_greeting(text: str) -> bool:
    clean = re.sub(r"[^a-zA-Z\s]", "", text).strip().lower()
    return any(re.match(pat, clean) for pat in GREETING_PATTERNS)


def try_fast_intent(user_text: str) -> Optional[Dict[str, Any]]:
    """0ms local fast-path for instant everyday commands (bypasses LLM round-trip!)."""
    low = re.sub(r"[^a-z0-9\s]", "", user_text.lower()).strip()
    low = re.sub(r"^(aditi|hey aditi|ok aditi)\s+", "", low).strip()

    # Use user's live custom name everywhere (default "Boss", updates immediately when user says "call me Mayur"!)
    uname = human_mind.user_name

    if low in ("stop", "cancel", "halt", "abort", "clear overlay", "clear screen annotations"):
        desktop_vision.trigger_emergency_stop()
        return {"text": f"Stopped and cleared overlays, {uname}.", "actions": [{"tool": "overlay_annotate", "args": {"action": "clear"}, "result": {"success": True}}], "gesture": "salute", "fast": True}

    if is_greeting(user_text):
        replies = [
            f"Hey {uname}! I'm right here. How are you feeling today?",
            f"Hello {uname}! Good to hear your voice — what's on your mind?",
            f"Right here, {uname}! Go ahead, I'm listening.",
        ]
        reply = random.choice(replies)
        return {"text": reply, "actions": [], "gesture": "wave", "fast": True}

    if re.search(r"\b(what time is it|current time|tell me the time|time now)\b", low):
        t = automation.system_control("get_time")
        return {"text": t["message"].replace("Boss", uname), "actions": [{"tool": "system_control", "args": {"action": "get_time"}, "result": t}], "gesture": "present", "fast": True}

    # Instant Weather Fast-Path!
    if re.search(r"\b(weather|temperature|forecast|is it raining|how hot|how cold)\b", low):
        city_match = re.search(r"\bin\s+([a-z\s]{2,30})$", low)
        city = city_match.group(1).strip() if city_match else ""
        city = re.sub(r"\b(today|now|tonight|right now|outside|currently)\b", "", city).strip()
        w = automation.get_weather(city)
        msg_txt = (w["message"] if w.get("success") else w.get("message", f"Could not fetch live weather, {uname}.")).replace("Boss", uname)
        return {
            "text": msg_txt,
            "actions": [{"tool": "get_weather", "args": {"city": city}, "result": w}],
            "gesture": w.get("gesture", "present"),
            "fast": True,
        }

    if re.search(r"\b(pause music|resume music|play pause|pause playback)\b", low):
        r = automation.media_control("play_pause")
        return {"text": r["message"], "actions": [{"tool": "media_control", "args": {"action": "play_pause"}, "result": r}], "gesture": "salute", "fast": True}

    if re.search(r"\b(next song|next track|skip song)\b", low):
        r = automation.media_control("next_track")
        return {"text": f"Skipping to the next track, {uname}.", "actions": [{"tool": "media_control", "args": {"action": "next_track"}, "result": r}], "gesture": "salute", "fast": True}

    if re.search(r"\b(volume up|louder|turn up volume)\b", low):
        r = automation.system_control("volume_up")
        return {"text": r["message"], "actions": [{"tool": "system_control", "args": {"action": "volume_up"}, "result": r}], "gesture": "salute", "fast": True}

    if re.search(r"\b(volume down|quieter|turn down volume)\b", low):
        r = automation.system_control("volume_down")
        return {"text": r["message"], "actions": [{"tool": "system_control", "args": {"action": "volume_down"}, "result": r}], "gesture": "salute", "fast": True}

    if re.search(r"\b(open browser|show browser|inbuilt browser)\b", low):
        _dispatch_inbuilt_browser({"url": "https://www.youtube.com", "title": "YouTube"})
        return {"text": f"Opening my inbuilt browser for you, {uname}.", "actions": [{"tool": "open_website", "args": {"url": "https://www.youtube.com"}, "result": {"success": True}}], "gesture": "present", "fast": True}

    # Instant Full-Body Pose / Action Commands (syncs Main Avatar + Desktop Companion!)
    body_cmd_map = [
        (r"\b(sit down|please sit|have a seat|take a seat|^sit$)\b", "sit", "sitting", f"Taking a seat, {uname}!"),
        (r"\b(stand up|get up|^stand$)\b", "wake_up", "stand", f"Standing right up, {uname}!"),
        (r"\b(go to sleep|take a nap|^sleep$)\b", "sleep", "sleeping", f"Going to sleep for a bit, {uname}."),
        (r"\b(wake up|good morning wake)\b", "wake_up", "wave", f"I'm wide awake, {uname}!"),
        (r"\b(do a dance|dance for me|^dance$)\b", "dance", "dance", f"Watch this, {uname}!"),
        (r"\b(stretch|big stretch)\b", "stretch", "stretch", f"Mmm, that feels so good!"),
        (r"\b(wave hello|wave at me|^wave$)\b", "wave", "wave", f"Hey there, {uname}!"),
        (r"\b(bow down|take a bow|^bow$)\b", "bow_greet", "bow_greet", f"At your service, {uname}!"),
        (r"\b(clap|applaud)\b", "clapping", "clapping", f"Bravo, {uname}!"),
        (r"\b(shrug)\b", "shrug", "shrug", f"Honestly, who knows, {uname}?"),
        (r"\b(nod yes|^nod$)\b", "nod_yes", "nod_yes", f"Got it, {uname}!"),
        (r"\b(shake your head)\b", "head_shake", "head_shake", f"Nope, not happening!"),
        (r"\b(cross your arms)\b", "arms_crossed", "arms_crossed", f"Hmph — arms crossed!"),
        (r"\b(read a book|read something)\b", "read", "reading", f"Cozying up with a good book, {uname}."),
        (r"\b(drink coffee|have coffee|grab coffee)\b", "coffee", "drinking", f"Time for a warm cup of coffee!"),
        (r"\b(jump|^hop$)\b", "jump", "excited_hop", f"Hop!"),
    ]
    for pat, comp_act, av_gesture, msg in body_cmd_map:
        if re.search(pat, low):
            _threadsafe_broadcast({"type": "companion_command", "command": {"action": comp_act, "emotion": "happy"}})
            return {"text": msg, "actions": [{"tool": "companion_control", "args": {"action": comp_act}, "result": {"success": True}}], "gesture": av_gesture, "fast": True}

    if re.search(r"\b(mute audio|mute volume|unmute)\b", low):
        r = automation.system_control("volume_mute")
        return {"text": r["message"], "actions": [{"tool": "system_control", "args": {"action": "volume_mute"}, "result": r}], "gesture": "salute", "fast": True}

    return None


def _get_live_groq_client() -> Optional[Groq]:
    """Always resolve the latest active Groq key from KeyVault (falls back to startup client / .env)."""
    try:
        key = vl_core.providers.vault.get_active_key("groq") or config.GROQ_API_KEY
    except Exception:
        key = config.GROQ_API_KEY
    if not key:
        return groq_client
    try:
        cached = getattr(_get_live_groq_client, "_cached", None)
        if cached and cached[0] == key:
            return cached[1]
        cli = Groq(api_key=key)
        _get_live_groq_client._cached = (key, cli)
        return cli
    except Exception:
        return groq_client


def transcribe_audio_groq(audio_bytes: bytes, format_ext: str = "wav") -> str:
    """Strict verbatim multilingual STT (NO translation, NO biasing prompt, NO rewriting!).
    Tries highest-accuracy Whisper large-v3 first (auto-language or user's chosen language),
    with whisper-large-v3-turbo & Google Gemini verbatim STT fallback.
    """
    if not audio_bytes or len(audio_bytes) < 400:
        return ""
    ext = (format_ext or "wav").lower().strip(".")
    fname = f"voice_input.{ext}"
    last_err = ""

    try:
        vault = vl_core.providers.vault
        active_prov = vault.active_provider or "auto"
        gkey = vault.get_active_key("google")
        g_model = vault.active_models.get("google") or "gemini-3.5-flash-lite"
        user_lang = str(voice_settings.settings.get("language") or "auto").strip().lower()
    except Exception:
        active_prov = "auto"
        gkey = ""
        g_model = "gemini-3.5-flash-lite"
        user_lang = "auto"

    # Only pass `language` when explicitly chosen by user; NEVER force "en" or translate!
    explicit_lang = user_lang if user_lang and user_lang != "auto" else None

    def _try_groq() -> str:
        nonlocal last_err
        cli = _get_live_groq_client()
        if not cli:
            last_err = "no_groq_key"
            return ""
        # Highest word-for-word accuracy FIRST: whisper-large-v3 -> whisper-large-v3-turbo
        for model_name in (config.WHISPER_ACCURATE_MODEL, config.WHISPER_MODEL):
            try:
                kwargs: Dict[str, Any] = {
                    "file": (fname, audio_bytes),
                    "model": model_name,
                    "temperature": 0.0,
                    "response_format": "verbose_json",
                }
                if explicit_lang:
                    kwargs["language"] = explicit_lang
                # NOTE: Deliberately NO `prompt=` keyword list — biasing prompts make Whisper invent wrong words!
                transcription = cli.audio.transcriptions.create(**kwargs)
                text = (getattr(transcription, "text", None) or "").strip()
                segments = getattr(transcription, "segments", None) or []
                if text and segments:
                    avg_no_speech = sum(
                        float(s.get("no_speech_prob", 0.0) if isinstance(s, dict) else getattr(s, "no_speech_prob", 0.0))
                        for s in segments
                    ) / len(segments)
                    if avg_no_speech > 0.92 and len(text.split()) <= 3:
                        text = ""
                if text:
                    return text
            except Exception as e1:
                last_err = str(e1)[:120]
                try:
                    fb_kwargs: Dict[str, Any] = {
                        "file": (fname, audio_bytes),
                        "model": model_name,
                        "temperature": 0.0,
                    }
                    if explicit_lang:
                        fb_kwargs["language"] = explicit_lang
                    transcription = cli.audio.transcriptions.create(**fb_kwargs)
                    text = (getattr(transcription, "text", None) or "").strip()
                    if text:
                        return text
                except Exception as e2:
                    last_err = str(e2)[:120]
                    continue
        return ""

    def _try_google() -> str:
        nonlocal last_err
        if not gkey:
            return ""
        from virtual_life.google_client import google_transcribe_wav
        txt, err = google_transcribe_wav(gkey, audio_bytes, ext, g_model, language_hint=user_lang)
        if err:
            last_err = err[:120]
        return (txt or "").strip()

    # Groq Whisper large-v3 is vastly better at verbatim word-for-word transcription than generative LLMs;
    # fall back to strict-verbatim Google Gemini STT whenever Groq is unavailable or returns empty!
    order = (_try_groq, _try_google) if active_prov != "google_stt_only" else (_try_google, _try_groq)
    for fn in order:
        res = fn()
        if res:
            return res

    if last_err:
        print(f"[STT Warning]: {last_err}")
    return ""


def _infer_gesture_from_actions(actions: List[Dict[str, Any]], reply_text: str) -> str:
    if actions:
        for a in reversed(actions):
            res = a.get("result") or {}
            if res.get("gesture"):
                return res["gesture"]
        last_tool = actions[-1].get("tool", "")
        if last_tool in ("read_screen_text",):
            return "scanning"
        if last_tool in ("click_screen_text", "cursor_action", "overlay_annotate", "window_control"):
            return "pointing"
        if last_tool in ("keyboard_action", "run_command", "send_message", "clipboard_control"):
            return "typing"
        if last_tool in ("play_music",):
            return "celebrate"
        return "present"

    low = (reply_text or "").lower()
    if any(k in low for k in ("hello", "hey boss", "greetings", "goodbye", "good morning", "good evening")):
        return "wave"
    if any(k in low for k in ("sorry", "apolog", "couldn't", "unable")):
        return "apologize"
    if any(k in low for k in ("awesome", "fantastic", "done!", "enjoy", "great!")):
        return "celebrate"
    if any(k in low for k in ("right away", "on it", "standing by", "ready")):
        return "salute"
    return "speaking"


def process_ai_response(user_input: str) -> dict:
    """Fast hybrid pipeline: dedup → 0ms fast-path → Unified Intelligence Core → LLM Router → Quality Guard."""
    global conversation_history
    t0 = time.perf_counter()
    clean_input = user_input.strip()

    # -1. Deduplicate accidental double-submit (mic bounce / double Enter within 2s)
    is_dup, cached_dup = perf_monitor.check_duplicate(clean_input, window_sec=2.0)
    if is_dup and cached_dup:
        return dict(cached_dup, deduplicated=True)

    # 0. Auto-detect & persist custom username ("call me Mayur", "my name is Om", etc.)!
    new_name = human_mind.detect_and_apply_name_change(clean_input)
    if new_name:
        ack = f"Got it, {new_name}! I've updated your name in my settings and memory — I'll always call you {new_name} from now on."
        conversation_history.append({"role": "user", "content": clean_input})
        conversation_history.append({"role": "assistant", "content": ack})
        trim_history()
        _threadsafe_broadcast({
            "type": "identity_updated",
            "userName": human_mind.user_name,
            "companionGender": human_mind.companion_gender,
            "companionName": human_mind.companion_name,
        })
        mind_snap = human_mind.snapshot()
        _threadsafe_broadcast({"type": "human_mind_update", "mind": mind_snap, "stance": "support"})
        lat = int((time.perf_counter() - t0) * 1000)
        perf_monitor.record_latency(lat)
        out = {
            "text": ack,
            "actions": [],
            "gesture": "wave",
            "emotion": mind_snap["emotion"],
            "prosody": human_mind.get_prosody(1.0),
            "human_mind": mind_snap,
            "latency_ms": lat,
        }
        perf_monitor.remember_recent(clean_input, out)
        return out

    # 1. Instant 0ms fast-path (skip fast-path for rude/risky/decision checks so Human Mind handles them!)
    fast = try_fast_intent(clean_input)
    if fast is not None:
        app_quick = human_mind.appraise_and_update(clean_input)
        conversation_history.append({"role": "user", "content": clean_input})
        conversation_history.append({"role": "assistant", "content": fast["text"]})
        trim_history()
        lat = int((time.perf_counter() - t0) * 1000)
        perf_monitor.record_latency(lat)
        fast["latency_ms"] = lat
        fast["human_mind"] = human_mind.snapshot()
        fast["emotion"] = fast["human_mind"]["emotion"]
        fast["prosody"] = human_mind.get_prosody(1.0)
        _threadsafe_broadcast({"type": "human_mind_update", "mind": fast["human_mind"], "stance": app_quick["stance"]})
        perf_monitor.remember_recent(clean_input, fast)
        return fast

    # 2. Run Unified Intelligence Core (26-Emotion Context + Mixed/Sarcasm + ALMA Convex Mood + Opinion + Assertive Care)
    appraisal = human_mind.appraise_and_update(clean_input)
    mind_context = human_mind.build_prompt_context(appraisal)
    stance_gesture_map = {
        "boundary": "arms_crossed",
        "firm_no": "head_shake",
        "disagree": "head_shake",
        "challenge": "thinking",
        "lecture": "arms_crossed",
        "admit_wrong": "nod_yes",
        "celebrate": "clapping",
        "playful": "cheshire_wink",
        "caution": "thinking",
        "empathy": "nod_yes",
    }

    if not groq_client and not vl_core.providers.vault.has_provider("google"):
        lat = int((time.perf_counter() - t0) * 1000)
        perf_monitor.record_latency(lat)
        mind_snap = human_mind.snapshot()
        return {
            "text": f"No AI provider key is configured yet, {human_mind.user_name}. (Inner appraisal: {appraisal['innerThought']})",
            "actions": [],
            "gesture": stance_gesture_map.get(appraisal["stance"], "apologize"),
            "emotion": mind_snap["emotion"],
            "prosody": human_mind.get_prosody(1.0),
            "human_mind": mind_snap,
            "latency_ms": lat,
        }

    conversation_history.append({"role": "user", "content": clean_input})
    trim_history()
    executed_actions = []

    def _build_llm_messages():
        """Inject transient unified intelligence context into system prompt without bloating history."""
        if not conversation_history:
            return [{"role": "system", "content": config.SYSTEM_PROMPT + mind_context}]
        msgs = list(conversation_history)
        msgs[0] = {"role": "system", "content": config.SYSTEM_PROMPT + mind_context}
        return msgs

    # 3. Dynamic Task-Based Model Router with Auto-Fallback & Return to Default Model!
    # Adapt max_tokens dynamically to match casual vs thoughtful conversation length
    len_mode = appraisal.get("lengthMode", "balanced")
    dyn_max_tokens = {"casual_short": 140, "balanced": 240, "thoughtful_warm": 320, "thoughtful": 380}.get(len_mode, 260)
    routed = vl_core.providers.chat_with_routing(
        messages=_build_llm_messages(),
        tools=config.TOOLS,
        temperature=0.62 if appraisal["stance"] in ("playful", "celebrate") else 0.52,
        max_tokens=dyn_max_tokens,
    )
    msg = routed.get("message")
    used_model = routed.get("model") or config.GROQ_MODEL
    if msg is None:
        lat = int((time.perf_counter() - t0) * 1000)
        perf_monitor.record_latency(lat)
        mind_snap = human_mind.snapshot()
        return {
            "text": f"I hit a quick snag connecting, {human_mind.user_name}: {str(routed.get('error') or 'Unavailable')[:120]}",
            "actions": [],
            "gesture": "apologize",
            "emotion": mind_snap["emotion"],
            "prosody": human_mind.get_prosody(1.0),
            "human_mind": mind_snap,
            "model_used": used_model,
            "latency_ms": lat,
        }

    try:
        if msg.tool_calls:
            serialized_calls = []
            for tc in msg.tool_calls:
                serialized_calls.append({
                    "id": tc.id,
                    "type": "function",
                    "function": {
                        "name": tc.function.name,
                        "arguments": tc.function.arguments or "{}",
                    },
                })
            conversation_history.append({
                "role": "assistant",
                "content": msg.content or "",
                "tool_calls": serialized_calls,
            })
            for tool_call in msg.tool_calls:
                fn_name = tool_call.function.name
                try:
                    fn_args = json.loads(tool_call.function.arguments)
                except Exception:
                    fn_args = {}

                if fn_name == "send_message":
                    recip = (fn_args.get("recipient") or "").strip()
                    body = (fn_args.get("message") or "").strip()
                    if not recip or not body:
                        ask = (
                            f"What message would you like to send to {recip}, {human_mind.user_name}?" if recip
                            else (f"Who should I send that message to, {human_mind.user_name}?" if body
                                  else f"Who would you like to message, and what should I say, {human_mind.user_name}?")
                        )
                        conversation_history.append({"role": "assistant", "content": ask})
                        return {"text": ask, "actions": [], "gesture": "thinking", "human_mind": human_mind.snapshot(), "latency_ms": int((time.perf_counter() - t0) * 1000)}

                tool_result = automation.execute_tool(fn_name, fn_args)
                executed_actions.append({"tool": fn_name, "args": fn_args, "result": tool_result})
                conversation_history.append({
                    "role": "tool",
                    "tool_call_id": tool_call.id,
                    "name": fn_name,
                    "content": json.dumps(tool_result),
                })

            final_routed = vl_core.providers.chat_with_routing(
                messages=_build_llm_messages(),
                task_type="chat",
                temperature=0.52,
                max_tokens=dyn_max_tokens,
            )
            final_msg = final_routed.get("message")
            raw_final = (final_msg.content if final_msg else None) or f"Done, {human_mind.user_name}."
            final_text = human_mind.sanitize_reply(clean_input, raw_final)
            conversation_history.append({"role": "assistant", "content": final_text})
            human_mind.record_reply(clean_input, final_text)
            mind_snap = human_mind.snapshot()
            _threadsafe_broadcast({"type": "human_mind_update", "mind": mind_snap, "stance": appraisal["stance"]})
            lat = int((time.perf_counter() - t0) * 1000)
            perf_monitor.record_latency(lat)
            out = {
                "text": final_text,
                "actions": executed_actions,
                "gesture": stance_gesture_map.get(appraisal["stance"]) or _infer_gesture_from_actions(executed_actions, final_text),
                "emotion": mind_snap["emotion"],
                "prosody": human_mind.get_prosody(1.0),
                "human_mind": mind_snap,
                "model_used": final_routed.get("model") or used_model,
                "latency_ms": lat,
            }
            perf_monitor.remember_recent(clean_input, out)
            return out

        raw_reply = msg.content or f"I'm right here, {human_mind.user_name}."
        reply_text = human_mind.sanitize_reply(clean_input, raw_reply)
        conversation_history.append({"role": "assistant", "content": reply_text})
        human_mind.record_reply(clean_input, reply_text)
        mind_snap = human_mind.snapshot()
        _threadsafe_broadcast({"type": "human_mind_update", "mind": mind_snap, "stance": appraisal["stance"]})
        lat = int((time.perf_counter() - t0) * 1000)
        perf_monitor.record_latency(lat)
        out = {
            "text": reply_text,
            "actions": [],
            "gesture": stance_gesture_map.get(appraisal["stance"]) or appraisal["emotion"].get("gesture") or _infer_gesture_from_actions([], reply_text),
            "emotion": mind_snap["emotion"],
            "prosody": human_mind.get_prosody(1.0),
            "human_mind": mind_snap,
            "model_used": used_model,
            "latency_ms": lat,
        }
        perf_monitor.remember_recent(clean_input, out)
        return out
    except Exception as e:
        lat = int((time.perf_counter() - t0) * 1000)
        perf_monitor.record_latency(lat)
        return {
            "text": f"I hit a quick snag connecting, {human_mind.user_name}: {str(e)[:120]}",
            "actions": [],
            "gesture": "apologize",
            "human_mind": human_mind.snapshot(),
            "latency_ms": lat,
        }

    return {"text": f"Standing by, {human_mind.user_name}.", "actions": [], "gesture": "salute", "latency_ms": 0}


# Request Models
class ChatRequest(BaseModel):
    text: str


class TTSRequest(BaseModel):
    text: str
    voice_id: Optional[str] = None
    emotion: Optional[str] = None


class ActionRequest(BaseModel):
    action: str
    value: Optional[str] = None


class OverlayRequest(BaseModel):
    type: str = "annotate"
    style: Optional[str] = "box"
    x: Optional[int] = 0
    y: Optional[int] = 0
    width: Optional[int] = 180
    height: Optional[int] = 64
    label: Optional[str] = ""
    color: Optional[str] = "#00e5ff"


class OCRRequest(BaseModel):
    query: Optional[str] = None
    highlight: bool = True


class CursorRequest(BaseModel):
    action: str = "click"
    x: Optional[int] = None
    y: Optional[int] = None
    label: Optional[str] = "ADITI"
    virtual_only: bool = True


# Routes
@app.get("/")
async def serve_index():
    index_file = os.path.join(STATIC_DIR, "index.html")
    if os.path.exists(index_file):
        return FileResponse(index_file)
    return {"message": f"{config.APP_NAME} {config.APP_VERSION} Online"}


@app.get("/api/system_info")
async def get_system_info():
    status = automation.system_control("system_status")
    time_info = automation.system_control("get_time")
    screen = desktop_vision.get_screen_size()
    return {
        "app": config.APP_NAME,
        "version": config.APP_VERSION,
        "edition": config.APP_EDITION,
        "status": status,
        "time": time_info,
        "screen": screen,
    }


@app.get("/api/weather")
async def weather_endpoint(city: str = ""):
    loop = asyncio.get_running_loop()
    return await loop.run_in_executor(None, automation.get_weather, city)


@app.post("/api/chat")
async def chat_endpoint(req: ChatRequest):
    if not req.text.strip():
        raise HTTPException(status_code=400, detail="Text cannot be empty")
    loop = asyncio.get_running_loop()
    return await loop.run_in_executor(None, process_ai_response, req.text.strip())


@app.post("/api/transcribe")
async def transcribe_endpoint(file: UploadFile = File(...)):
    contents = await file.read()
    ext = file.filename.split(".")[-1] if file.filename else "webm"
    loop = asyncio.get_running_loop()
    text = await loop.run_in_executor(None, transcribe_audio_groq, contents, ext)
    return {"text": text}


@app.post("/api/tts")
async def tts_endpoint(req: TTSRequest):
    text = req.text.strip()
    if not text:
        raise HTTPException(status_code=400, detail="Text cannot be empty")

    # Universal Smart Fallback Chain across voice engines WITH 10-Mood Emotional Prosody!
    vault = vl_core.providers.vault
    requested_eng = voice_settings.settings.get("engine") or vault.active_voice_provider or "free_indian"
    chain = voice_settings.build_fallback_chain(requested_eng)
    clean_text = re.sub(r"[*#_`~]", "", text).strip()
    target_emo = (req.emotion or human_mind.nuanced_feeling or "relaxation").lower().strip()
    base_speed = float(voice_settings.settings.get("speed") or 1.0)
    prosody = get_voice_prosody(target_emo, base_speed)
    effective_gender = voice_settings.resolve_gender(human_mind.companion_gender)
    loop = asyncio.get_running_loop()
    last_reason = "No cloud voice key active"

    for eng in chain:
        if eng == "local":
            return JSONResponse(status_code=200, content={"fallback": True, "engine": "local", "reason": last_reason, "prosody": prosody})

        if eng == "free_indian":
            try:
                import edge_tts
                if effective_gender == "male":
                    iv = voice_settings.settings.get("indianVoiceMale") or "en-IN-PrabhatNeural"
                else:
                    iv = voice_settings.settings.get("indianVoice") or "en-IN-NeerjaExpressiveNeural"
                comm = edge_tts.Communicate(
                    clean_text[:1500],
                    voice=iv,
                    rate=prosody["rate"],
                    pitch=prosody["pitch"],
                    volume=prosody["volume"],
                )
                buf = bytearray()
                async for chunk in comm.stream():
                    if chunk.get("type") == "audio":
                        buf.extend(chunk["data"])
                if buf:
                    return Response(
                        content=bytes(buf),
                        media_type="audio/mpeg",
                        headers={
                            "X-Voice-Engine": f"free_indian:{iv}",
                            "X-Voice-Mood": prosody["voiceMood"],
                            "X-Voice-Gender": effective_gender,
                        },
                    )
                last_reason = "Free Neural TTS returned empty audio"
            except Exception as ex:
                last_reason = f"Free Neural TTS error: {str(ex)[:90]}"
            continue

        if eng == "google":
            gkey = vault.get_active_key("google")
            if not gkey:
                last_reason = "No Google API key configured"
                continue
            from virtual_life.google_client import google_tts_wav
            voice_name = (
                vault.active_models.get("google_voice_male", "Puck")
                if effective_gender == "male"
                else vault.active_models.get("google_voice_female", "Kore")
            )
            primary_tts = vault.active_models.get("google_tts", "gemini-3.8-flash-tts")
            for tts_model in [primary_tts, "gemini-3.8-flash-lite-tts", "gemini-3.1-flash-tts-preview"]:
                wav_bytes, err = await loop.run_in_executor(None, google_tts_wav, gkey, clean_text, tts_model, voice_name)
                if wav_bytes:
                    return Response(content=wav_bytes, media_type="audio/wav", headers={"X-Voice-Engine": f"google:{tts_model}", "X-Voice-Gender": effective_gender})
                last_reason = f"Google TTS error: {err}"
            continue

        if eng == "elevenlabs":
            from virtual_life.voice_settings import ELEVENLABS_MALE_FALLBACK_ID
            if req.voice_id:
                voice_id = req.voice_id
            elif effective_gender == "male":
                voice_id = voice_settings.settings.get("elevenlabsVoiceIdMale") or "pNInz6obpgDQGcFmaJgB"
            else:
                voice_id = voice_settings.settings.get("elevenlabsVoiceId") or config.ELEVENLABS_VOICE_ID
            fallback_vid = ELEVENLABS_MALE_FALLBACK_ID if effective_gender == "male" else config.ELEVENLABS_FALLBACK_VOICE
            api_key = vault.get_active_key("elevenlabs") or config.ELEVENLABS_API_KEY
            if not api_key:
                last_reason = "No ElevenLabs key configured"
                continue
            headers = {
                "xi-api-key": api_key,
                "Content-Type": "application/json",
                "User-Agent": f"Aditi-AI/{config.APP_VERSION}",
            }
            el_vs = dict(prosody.get("elevenlabs") or {"stability": 0.5, "similarity_boost": 0.8})
            body = json.dumps({
                "text": clean_text[:1500],
                "model_id": config.ELEVENLABS_MODEL_ID,
                "voice_settings": el_vs,
            }).encode("utf-8")
            vid_candidates = [voice_id] if voice_id == fallback_vid else [voice_id, fallback_vid]
            for vid in vid_candidates:
                try:
                    url = f"https://api.elevenlabs.io/v1/text-to-speech/{vid}"
                    req_obj = urllib.request.Request(url, data=body, headers=headers, method="POST")
                    with urllib.request.urlopen(req_obj, timeout=7) as resp:
                        return Response(content=resp.read(), media_type="audio/mpeg", headers={"X-Voice-Engine": "elevenlabs", "X-Voice-Gender": effective_gender})
                except urllib.error.HTTPError as he:
                    if he.code == 402 and vid != fallback_vid:
                        continue
                    last_reason = f"ElevenLabs HTTP {he.code}"
                except Exception as e:
                    last_reason = str(e)[:80]
                    break

    return JSONResponse(status_code=200, content={"fallback": True, "engine": "local", "reason": last_reason})


@app.post("/api/action")
async def action_endpoint(req: ActionRequest):
    return automation.system_control(req.action, req.value)


@app.post("/api/stop")
async def stop_endpoint():
    desktop_vision.trigger_emergency_stop()
    return {"success": True, "message": "Stopped active tasks and cleared overlays, Boss."}


@app.get("/api/screen/frame")
async def screen_frame_endpoint():
    loop = asyncio.get_running_loop()
    frame = await loop.run_in_executor(None, desktop_vision.capture_screen_jpeg_b64, 1180, 60)
    if not frame:
        return JSONResponse(status_code=503, content={"error": "Screen capture unavailable"})
    return frame


@app.post("/api/screen/ocr")
async def screen_ocr_endpoint(req: OCRRequest):
    loop = asyncio.get_running_loop()
    return await loop.run_in_executor(None, desktop_vision.run_screen_ocr, req.query, req.highlight)


@app.post("/api/overlay/command")
async def overlay_command_endpoint(req: OverlayRequest):
    evt = req.dict()
    desktop_vision.emit_overlay_event(evt)
    return {"success": True, "event": evt}


@app.post("/api/cursor")
async def cursor_endpoint(req: CursorRequest):
    loop = asyncio.get_running_loop()
    return await loop.run_in_executor(
        None,
        desktop_vision.cursor_action,
        req.action,
        req.x,
        req.y,
        None,
        None,
        -300,
        req.label or "ADITI",
        req.virtual_only,
    )


class CompanionCommandRequest(BaseModel):
    action: str
    emotion: Optional[str] = "happy"
    target: Optional[str] = None
    position: Optional[str] = None
    duration: Optional[int] = 12000
    text: Optional[str] = None


class MediaBridgeEvent(BaseModel):
    source: str = "YouTube"
    event: str = "started"
    title: Optional[str] = ""
    artist: Optional[str] = ""
    url: Optional[str] = ""


@app.post("/api/companion/command")
async def companion_command_endpoint(req: CompanionCommandRequest):
    cmd = req.dict()
    await broadcast_json({"type": "companion_command", "command": cmd})
    return {"success": True, "command": cmd}


@app.post("/api/companion/media_event")
async def companion_media_event_endpoint(req: MediaBridgeEvent):
    payload = req.dict()
    await broadcast_json({"type": "media_bridge_event", "media": payload})
    return {"success": True, "media": payload}


class BrowserOpenRequest(BaseModel):
    url: str
    title: Optional[str] = ""
    autoplay: Optional[bool] = False


@app.post("/api/browser/open")
async def browser_open_endpoint(req: BrowserOpenRequest):
    url = (req.url or "").strip()
    if not url:
        raise HTTPException(status_code=400, detail="URL required")
    if not url.startswith(("http://", "https://")):
        url = f"https://{url}"
    await broadcast_json({"type": "open_browser", "url": url, "title": req.title or "", "autoplay": bool(req.autoplay)})
    return {"success": True, "url": url}


@app.get("/api/windows")
async def list_windows_endpoint():
    return desktop_vision.window_control("list")


@app.get("/api/screenshot/latest")
async def get_latest_screenshot():
    latest_path = os.path.join(STATIC_DIR, "latest_screenshot.png")
    if os.path.exists(latest_path):
        return FileResponse(latest_path, media_type="image/png")
    raise HTTPException(status_code=404, detail="No screenshot captured yet")


@app.post("/api/reset")
async def reset_endpoint():
    reset_conversation_history()
    desktop_vision.overlay_annotate("clear")
    return {"success": True, "message": "Conversation memory cleared, Boss."}


@app.websocket("/ws/assistant")
async def websocket_endpoint(websocket: WebSocket):
    await websocket.accept()
    active_websockets.add(websocket)
    role = websocket.query_params.get("role", "main")
    active_turn_task: Optional[asyncio.Task] = None

    await websocket.send_json({
        "type": "connected",
        "role": role,
        "version": config.APP_VERSION,
        "message": f"{config.APP_NAME} {config.APP_VERSION} online. Ready whenever you are, Boss.",
        "telemetry": automation.system_control("system_status"),
        "screen": desktop_vision.get_screen_size(),
    })

    loop = asyncio.get_running_loop()

    async def safe_send(payload: Dict[str, Any]):
        try:
            await websocket.send_json(payload)
        except Exception:
            pass

    def cancel_active_turn():
        nonlocal active_turn_task
        if active_turn_task and not active_turn_task.done():
            active_turn_task.cancel()
        active_turn_task = None

    async def run_text_turn(user_text: str, turn_id: Any):
        try:
            await safe_send({"type": "status", "status": "thinking", "query": user_text, "turn_id": turn_id})
            result = await loop.run_in_executor(None, process_ai_response, user_text)
            await safe_send({
                "type": "response",
                "status": "speaking",
                "turn_id": turn_id,
                "text": result.get("text", ""),
                "actions": result.get("actions", []),
                "gesture": result.get("gesture", "speaking"),
                "emotion": result.get("emotion"),
                "prosody": result.get("prosody"),
                "human_mind": result.get("human_mind"),
                "latency_ms": result.get("latency_ms", 0),
                "timestamp": automation.system_control("get_time").get("time", ""),
            })
        except asyncio.CancelledError:
            pass
        except Exception as err:
            print(f"[WS Chat Error]: {err}")
            await safe_send({
                "type": "response",
                "status": "speaking",
                "turn_id": turn_id,
                "text": "Sorry Boss, I ran into a quick error. Try that again.",
                "actions": [],
                "gesture": "apologize",
                "timestamp": automation.system_control("get_time").get("time", ""),
            })

    async def run_audio_turn(b64_audio: str, format_ext: str, turn_id: Any):
        try:
            audio_bytes = base64.b64decode(b64_audio)
            transcribed = await loop.run_in_executor(None, transcribe_audio_groq, audio_bytes, format_ext)
            clean_trans = re.sub(r"\s+", " ", (transcribed or "")).strip()
            # Strip punctuation ONLY — NEVER strip Hindi/Marathi/Gujarati/Japanese/Arabic non-Latin characters!
            clean_chars = re.sub(r"[\s.,!?;:\-—\"'()\[\]{}…।]+", "", clean_trans).lower()
            low_phrase = re.sub(r"[.,!?;:\-—\"'()\[\]{}…।]+", "", clean_trans.lower()).strip()

            if clean_trans and len(clean_chars) >= 2 and low_phrase not in PHANTOM_TRANSCRIPTS:
                print(f"[STT] '{clean_trans}' (turn={turn_id})")
                await safe_send({"type": "transcription", "text": clean_trans, "turn_id": turn_id})
                await safe_send({"type": "status", "status": "thinking", "query": clean_trans, "turn_id": turn_id})

                result = await loop.run_in_executor(None, process_ai_response, clean_trans)
                await safe_send({
                    "type": "response",
                    "status": "speaking",
                    "turn_id": turn_id,
                    "text": result.get("text", ""),
                    "actions": result.get("actions", []),
                    "gesture": result.get("gesture", "speaking"),
                    "emotion": result.get("emotion"),
                    "prosody": result.get("prosody"),
                    "human_mind": result.get("human_mind"),
                    "latency_ms": result.get("latency_ms", 0),
                    "timestamp": automation.system_control("get_time").get("time", ""),
                })
            else:
                print(f"[STT] empty/filtered (bytes={len(audio_bytes)}, raw='{clean_trans}', turn={turn_id})")
                await safe_send({"type": "status", "status": "listening", "turn_id": turn_id, "reason": "empty"})
        except asyncio.CancelledError:
            pass
        except Exception as err:
            print(f"[WS Audio Error]: {err}")
            await safe_send({"type": "status", "status": "listening", "turn_id": turn_id, "reason": "error"})

    try:
        while True:
            data = await websocket.receive_json()
            msg_type = data.get("type", "speech")
            turn_id = data.get("turn_id")

            if msg_type in ("stop_task", "cancel_turn"):
                cancel_active_turn()
                if msg_type == "stop_task":
                    desktop_vision.trigger_emergency_stop()
                await safe_send({"type": "status", "status": "listening", "turn_id": turn_id})
                continue

            if msg_type in ("speech", "text"):
                user_text = (data.get("text") or "").strip()
                if not user_text:
                    await safe_send({"type": "status", "status": "listening", "turn_id": turn_id})
                    continue
                cancel_active_turn()
                active_turn_task = asyncio.create_task(run_text_turn(user_text, turn_id))

            elif msg_type == "audio_data":
                b64_audio = data.get("audio", "")
                format_ext = data.get("format", "wav")
                if not b64_audio:
                    await safe_send({"type": "status", "status": "listening", "turn_id": turn_id})
                    continue
                cancel_active_turn()
                active_turn_task = asyncio.create_task(run_audio_turn(b64_audio, format_ext, turn_id))

            elif msg_type == "ping":
                await safe_send({"type": "pong"})

            elif msg_type == "direct_action":
                action = data.get("action", "")
                val = data.get("value")
                res = await loop.run_in_executor(None, automation.system_control, action, val)
                await safe_send({"type": "action_result", "action": action, "result": res})

            elif msg_type == "overlay_command":
                evt = data.get("event") or {}
                desktop_vision.emit_overlay_event(evt)

    except WebSocketDisconnect:
        pass
    except Exception as e:
        print(f"[WS Error]: {e}")
    finally:
        cancel_active_turn()
        active_websockets.discard(websocket)


if __name__ == "__main__":
    multiprocessing.freeze_support()
    # Guard against PyInstaller --noconsole where sys.stdout / sys.stderr are None
    # (otherwise uvicorn crashes immediately with AttributeError: 'NoneType' has no attribute 'isatty')
    if sys.stdout is None or sys.stderr is None:
        log_dir = os.getenv("ADITI_DATA_DIR") or os.path.dirname(os.path.abspath(sys.executable if getattr(sys, "frozen", False) else __file__))
        try:
            os.makedirs(log_dir, exist_ok=True)
            _log_fp = open(os.path.join(log_dir, "backend.log"), "a", encoding="utf-8", buffering=1)
        except Exception:
            _log_fp = io.StringIO()
        if sys.stdout is None:
            sys.stdout = _log_fp
        if sys.stderr is None:
            sys.stderr = _log_fp
    import uvicorn
    # Pass the app object directly (string "app:app" fails inside frozen PyInstaller binaries!)
    # and log_config=None so uvicorn never invokes colorama/isatty on detached GUI handles.
    uvicorn.run(
        app,
        host=config.HOST,
        port=config.PORT,
        reload=False,
        log_config=None,
        access_log=False,
    )
