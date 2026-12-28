"""
ADITI 5.2 — Google Gemini REST Client (Chat, Reasoning, Tool Calling, Vision, TTS Voice, STT)
Zero extra pip dependencies — pure Python stdlib urllib so it works reliably everywhere!
Converts OpenAI-style messages/tools seamlessly and wraps Gemini raw PCM audio into valid WAV.
"""

import base64
import io
import json
import re
import struct
import urllib.error
import urllib.request
from typing import Any, Dict, List, Optional, Tuple

BASE_URL = "https://generativelanguage.googleapis.com/v1beta"


def _classify_gemini(mid: str) -> str:
    low = mid.lower()
    if "tts" in low:
        return "tts"
    if "transcribe" in low:
        return "stt"
    if "embedding" in low:
        return "embedding"
    if "image" in low or "banana" in low or "imagen" in low:
        return "image"
    if "live" in low or "native-audio" in low:
        return "live_audio"
    if "pro" in low or "argon" in low or "carbon" in low or "hydrogen" in low or "neon" in low:
        return "reasoning"
    return "chat"


def discover_google_models(api_key: str) -> Dict[str, Any]:
    """Query Google's live /v1beta/models endpoint and classify every model."""
    if not api_key:
        return {"models": [], "error": "No Google API key configured"}
    url = f"{BASE_URL}/models?key={api_key}&pageSize=100"
    req = urllib.request.Request(url, headers={"User-Agent": "Aditi-AI/5.2"}, method="GET")
    try:
        with urllib.request.urlopen(req, timeout=12) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        out = []
        for m in data.get("models", []):
            raw_name = m.get("name", "")
            mid = raw_name.replace("models/", "")
            methods = m.get("supportedGenerationMethods", [])
            if not mid:
                continue
            cap = _classify_gemini(mid)
            if "generateContent" not in methods and cap not in ("live_audio", "embedding"):
                continue
            out.append({
                "id": mid,
                "provider": "google",
                "capability": cap,
                "methods": methods,
                "contextWindow": int(m.get("inputTokenLimit") or 32768),
                "displayName": m.get("displayName") or mid,
                "healthy": True,
            })
        out.sort(key=lambda x: (x["capability"], x["id"]))
        return {"models": out, "count": len(out), "error": None}
    except urllib.error.HTTPError as he:
        err = he.read().decode("utf-8", errors="ignore")[:160]
        return {"models": [], "error": f"HTTP {he.code}: {err}"}
    except Exception as e:
        return {"models": [], "error": str(e)[:140]}


def _pcm_to_wav(pcm_bytes: bytes, sample_rate: int = 24000, channels: int = 1, bits: int = 16) -> bytes:
    """Wrap raw linear PCM16 audio returned by Gemini TTS into a playable RIFF/WAV file."""
    if pcm_bytes[:4] == b"RIFF":
        return pcm_bytes
    byte_rate = sample_rate * channels * (bits // 8)
    block_align = channels * (bits // 8)
    data_size = len(pcm_bytes)
    header = struct.pack(
        "<4sI4s4sIHHIIHH4sI",
        b"RIFF",
        36 + data_size,
        b"WAVE",
        b"fmt ",
        16,
        1,
        channels,
        sample_rate,
        byte_rate,
        block_align,
        bits,
        b"data",
        data_size,
    )
    return header + pcm_bytes


def google_tts_wav(
    api_key: str,
    text: str,
    model: str = "gemini-3.8-flash-tts",
    voice_name: str = "Kore",
) -> Tuple[Optional[bytes], Optional[str]]:
    """Synthesize speech using Google Gemini TTS models (returns WAV bytes)."""
    if not api_key or not text.strip():
        return None, "Missing Google API key or text"

    clean_text = re.sub(r"[*#_`~]", "", text).strip()[:1200]
    url = f"{BASE_URL}/models/{model}:generateContent?key={api_key}"
    payload = {
        "contents": [{"parts": [{"text": clean_text}]}],
        "generationConfig": {
            "responseModalities": ["AUDIO"],
            "speechConfig": {
                "voiceConfig": {
                    "prebuiltVoiceConfig": {"voiceName": voice_name or "Kore"}
                }
            },
        },
    }
    req = urllib.request.Request(
        url,
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json", "User-Agent": "Aditi-AI/5.2"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=18) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        parts = data["candidates"][0]["content"]["parts"]
        for p in parts:
            inline = p.get("inlineData") or {}
            if inline.get("data"):
                raw = base64.b64decode(inline["data"])
                mime = inline.get("mimeType", "")
                rate_m = re.search(r"rate=(\d+)", mime)
                sr = int(rate_m.group(1)) if rate_m else 24000
                return _pcm_to_wav(raw, sample_rate=sr), None
        return None, "No audio data returned"
    except urllib.error.HTTPError as he:
        err = he.read().decode("utf-8", errors="ignore")[:180]
        return None, f"HTTP {he.code}: {err}"
    except Exception as e:
        return None, str(e)[:140]


def _convert_messages_to_gemini(messages: List[Dict[str, Any]]) -> Tuple[Optional[Dict[str, Any]], List[Dict[str, Any]]]:
    sys_texts = []
    contents = []
    for m in messages:
        role = m.get("role", "user")
        content = m.get("content") or ""
        if role == "system":
            if content:
                sys_texts.append(str(content))
            continue
        if role == "tool":
            tname = m.get("name") or "tool"
            try:
                parsed = json.loads(content) if isinstance(content, str) else content
            except Exception:
                parsed = {"result": str(content)}
            contents.append({
                "role": "user",
                "parts": [{"functionResponse": {"name": tname, "response": parsed if isinstance(parsed, dict) else {"result": parsed}}}],
            })
            continue
        g_role = "model" if role == "assistant" else "user"
        parts: List[Dict[str, Any]] = []
        if content:
            parts.append({"text": str(content)})
        if m.get("tool_calls"):
            for tc in m["tool_calls"]:
                fn = tc.get("function", {})
                try:
                    args = json.loads(fn.get("arguments") or "{}")
                except Exception:
                    args = {}
                parts.append({"functionCall": {"name": fn.get("name", ""), "args": args}})
        if parts:
            contents.append({"role": g_role, "parts": parts})

    sys_inst = {"parts": [{"text": "\n\n".join(sys_texts)}]} if sys_texts else None
    if not contents:
        contents = [{"role": "user", "parts": [{"text": "Hello"}]}]
    return sys_inst, contents


def _convert_tools_to_gemini(tools: Optional[List[Dict[str, Any]]]) -> Optional[List[Dict[str, Any]]]:
    if not tools:
        return None
    decls = []
    for t in tools:
        fn = t.get("function") if t.get("type") == "function" else t
        if not fn or not fn.get("name"):
            continue
        params = fn.get("parameters") or {"type": "object", "properties": {}}
        decls.append({
            "name": fn["name"],
            "description": fn.get("description", ""),
            "parameters": params,
        })
    return [{"functionDeclarations": decls}] if decls else None


class _ShimFunction:
    def __init__(self, name: str, arguments: str):
        self.name = name
        self.arguments = arguments


class _ShimToolCall:
    def __init__(self, call_id: str, name: str, args_dict: Dict[str, Any]):
        self.id = call_id
        self.function = _ShimFunction(name, json.dumps(args_dict or {}))


class _ShimMessage:
    def __init__(self, content: str, tool_calls: Optional[List[_ShimToolCall]] = None):
        self.content = content
        self.tool_calls = tool_calls or None


def google_chat(
    api_key: str,
    model: str,
    messages: List[Dict[str, Any]],
    tools: Optional[List[Dict[str, Any]]] = None,
    temperature: float = 0.55,
    max_tokens: int = 320,
) -> Dict[str, Any]:
    """Call Google Gemini generateContent and return an OpenAI-compatible message shim."""
    if not api_key:
        return {"error": "No Google API key configured", "message": None, "tokens": 0}

    sys_inst, contents = _convert_messages_to_gemini(messages)
    payload: Dict[str, Any] = {
        "contents": contents,
        "generationConfig": {
            "temperature": max(0.1, min(1.5, float(temperature))),
            "maxOutputTokens": int(max_tokens),
        },
    }
    if sys_inst:
        payload["systemInstruction"] = sys_inst
    g_tools = _convert_tools_to_gemini(tools)
    if g_tools:
        payload["tools"] = g_tools

    url = f"{BASE_URL}/models/{model}:generateContent?key={api_key}"
    req = urllib.request.Request(
        url,
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json", "User-Agent": "Aditi-AI/5.2"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=18) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        cands = data.get("candidates") or []
        if not cands:
            return {"error": "Empty Gemini response", "message": None, "tokens": 0}
        parts = cands[0].get("content", {}).get("parts") or []
        text_chunks = []
        tool_calls = []
        for idx, p in enumerate(parts):
            if "text" in p and p["text"]:
                text_chunks.append(p["text"])
            elif "functionCall" in p:
                fc = p["functionCall"]
                tool_calls.append(_ShimToolCall(f"gcall_{idx}", fc.get("name", ""), fc.get("args") or {}))
        usage = data.get("usageMetadata") or {}
        tokens = int(usage.get("totalTokenCount") or 0)
        return {
            "message": _ShimMessage("\n".join(text_chunks).strip(), tool_calls),
            "tokens": tokens,
            "model": model,
            "error": None,
        }
    except urllib.error.HTTPError as he:
        err = he.read().decode("utf-8", errors="ignore")[:220]
        return {"error": f"HTTP {he.code}: {err}", "message": None, "tokens": 0}
    except Exception as e:
        return {"error": str(e)[:160], "message": None, "tokens": 0}


def google_transcribe_wav(
    api_key: str,
    audio_bytes: bytes,
    format_ext: str = "wav",
    model: str = "gemini-3.5-flash-lite",
    language_hint: str = "auto",
) -> Tuple[str, Optional[str]]:
    """Strict verbatim speech-to-text via Google Gemini (NO translation, NO rewriting, NO additions)."""
    if not api_key or not audio_bytes:
        return "", "Missing Google API key or audio"

    ext = (format_ext or "wav").lower().strip(".")
    mime_map = {
        "wav": "audio/wav",
        "mp3": "audio/mpeg",
        "webm": "audio/webm",
        "ogg": "audio/ogg",
        "m4a": "audio/mp4",
        "flac": "audio/flac",
    }
    mime_type = mime_map.get(ext, "audio/wav")
    b64 = base64.b64encode(audio_bytes).decode("ascii")
    lang_note = (
        f" The speaker is likely using language code '{language_hint}', but transcribe strictly what is actually heard."
        if language_hint and language_hint != "auto"
        else ""
    )
    strict_instruction = (
        "Transcribe the audio word-for-word, verbatim, in the EXACT language and words spoken."
        " DO NOT translate into English or any other language."
        " DO NOT correct grammar, do NOT paraphrase, do NOT summarize, do NOT add or remove any words."
        " If there is only silence or background noise with no intelligible speech, return an empty string."
        " Output ONLY the exact spoken words as plain text."
        + lang_note
    )
    payload = {
        "contents": [{
            "parts": [
                {"text": strict_instruction},
                {"inlineData": {"mimeType": mime_type, "data": b64}},
            ]
        }],
        "generationConfig": {
            "temperature": 0.0,
            "maxOutputTokens": 240,
        },
    }
    # Try preferred live model, then safe fast fallbacks
    candidates = []
    for m in (model, "gemini-3.5-flash-lite", "gemini-2.5-flash", "gemini-2.0-flash"):
        if m and m not in candidates:
            candidates.append(m)

    last_err = ""
    for mid in candidates:
        url = f"{BASE_URL}/models/{mid}:generateContent?key={api_key}"
        req = urllib.request.Request(
            url,
            data=json.dumps(payload).encode("utf-8"),
            headers={"Content-Type": "application/json", "User-Agent": "Aditi-AI/5.6"},
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=14) as resp:
                data = json.loads(resp.read().decode("utf-8"))
            cands = data.get("candidates") or []
            if not cands:
                last_err = f"{mid}: empty candidates"
                continue
            parts = cands[0].get("content", {}).get("parts") or []
            text = " ".join(str(p.get("text") or "").strip() for p in parts if p.get("text")).strip()
            text = re.sub(r'^["\']+|["\']+$', "", text).strip()
            if text.lower() in ('""', "''", "empty", "[silence]", "(silence)", "silence", "no speech"):
                return "", None
            return text, None
        except urllib.error.HTTPError as he:
            last_err = f"{mid} HTTP {he.code}"
            continue
        except Exception as e:
            last_err = f"{mid}: {str(e)[:90]}"
            continue
    return "", last_err or "Google STT unavailable"
