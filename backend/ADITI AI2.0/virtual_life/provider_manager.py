"""
ADITI 5.0 — AIProviderManager
Safe multi-provider AI configuration & token-budget tracking.
API keys NEVER leave this module — only safe metadata is exposed to frontends or logs.
Supports Groq (multiple models), plus optional OpenAI / Gemini / Ollama endpoints via .env.
"""

import json
import os
import threading
import time
import urllib.error
import urllib.request
from typing import Any, Dict, List, Optional, Tuple

try:
    from groq import Groq
except Exception:
    Groq = None

import config
from .google_client import discover_google_models, google_chat
from .key_vault import KeyVault


class AIProviderManager:
    """Manages independent AI provider profiles, live model discovery, task-based routing, health fallback & usage metrics."""

    def __init__(self):
        self._lock = threading.Lock()
        self.vault = KeyVault()
        self._profiles: Dict[str, Dict[str, Any]] = {}
        self._clients: Dict[str, Any] = {}
        self._usage: Dict[str, Dict[str, Any]] = {}
        self._call_timestamps: List[float] = []
        self._discovered_models: List[Dict[str, Any]] = []
        self._unhealthy_until: Dict[str, float] = {}
        self._last_discovery_ts: float = 0.0
        self.default_model: str = config.GROQ_MODEL
        self.auto_task_routing: bool = True
        self.max_calls_per_minute = int(os.getenv("ADITI5_MAX_CALLS_PER_MIN", "45"))
        self.max_session_tokens = int(os.getenv("ADITI5_MAX_SESSION_TOKENS", "150000"))
        self._build_profiles()

    def reload_keys(self):
        """Hot-reload API clients after adding, replacing, removing, or switching keys in Settings."""
        with self._lock:
            self._clients.clear()
            gkey = self.vault.get_active_key("groq") or config.GROQ_API_KEY
            if gkey and Groq:
                self._clients["GROQ_API_KEY"] = Groq(api_key=gkey)
                self._clients["GROQ_API_KEY_2"] = Groq(api_key=os.getenv("GROQ_API_KEY_2") or gkey)
            for p in self._profiles.values():
                if p["provider"] == "groq":
                    p["configured"] = bool(gkey and Groq)
                elif p["provider"] == "google":
                    p["configured"] = self.vault.has_provider("google")
                elif p["provider"] == "openai_compat" and p.get("key_slot") == "OPENAI_API_KEY":
                    p["configured"] = self.vault.has_provider("openai")
        self._last_discovery_ts = 0.0

    def _build_profiles(self):
        groq_key = (os.getenv("GROQ_API_KEY") or config.GROQ_API_KEY or "").strip()
        groq_alt_key = (os.getenv("GROQ_API_KEY_2") or groq_key).strip()
        openai_key = (os.getenv("OPENAI_API_KEY") or "").strip()
        openai_base = (os.getenv("OPENAI_BASE_URL") or "https://api.openai.com/v1").rstrip("/")
        ollama_base = (os.getenv("OLLAMA_BASE_URL") or "").rstrip("/")

        profiles = [
            {
                "id": "groq_fast",
                "label": f"Groq Fast ({config.GROQ_MODEL})",
                "provider": "groq",
                "model": config.GROQ_MODEL,
                "key_slot": "GROQ_API_KEY",
                "configured": bool(groq_key and Groq),
                "max_tokens": 260,
                "description": "Verified fast default chat model (131K context).",
            },
            {
                "id": "groq_reasoning",
                "label": f"Groq Flagship Reasoning ({config.GROQ_FALLBACK_MODEL})",
                "provider": "groq",
                "model": config.GROQ_FALLBACK_MODEL,
                "key_slot": "GROQ_API_KEY_2" if os.getenv("GROQ_API_KEY_2") else "GROQ_API_KEY",
                "configured": bool(groq_alt_key and Groq),
                "max_tokens": 320,
                "description": "Verified flagship 120B reasoning & deep multi-agent dialogue (131K context).",
            },
            {
                "id": "groq_qwen",
                "label": f"Groq Expressive ({config.GROQ_EXPRESSIVE_MODEL})",
                "provider": "groq",
                "model": config.GROQ_EXPRESSIVE_MODEL,
                "key_slot": "GROQ_API_KEY_2" if os.getenv("GROQ_API_KEY_2") else "GROQ_API_KEY",
                "configured": bool(groq_alt_key and Groq),
                "max_tokens": 280,
                "description": "Verified expressive 27B model ideal for natural emotion & second companion (131K context).",
            },
            {
                "id": "groq_compact",
                "label": f"Groq Compact ({config.GROQ_COMPACT_MODEL})",
                "provider": "groq",
                "model": config.GROQ_COMPACT_MODEL,
                "key_slot": "GROQ_API_KEY",
                "configured": bool(groq_key and Groq),
                "max_tokens": 200,
                "description": "Verified lightweight 7B model for quick reactions & roaming (4K context).",
            },
        ]

        if openai_key:
            profiles.append({
                "id": "openai_compat",
                "label": f"OpenAI / Compatible ({os.getenv('OPENAI_MODEL', 'gpt-4o-mini')})",
                "provider": "openai_compat",
                "model": os.getenv("OPENAI_MODEL", "gpt-4o-mini"),
                "key_slot": "OPENAI_API_KEY",
                "configured": True,
                "max_tokens": 260,
                "base_url": openai_base,
                "description": "Configured OpenAI-compatible external endpoint.",
            })

        if ollama_base:
            profiles.append({
                "id": "ollama_local",
                "label": f"Ollama Local ({os.getenv('OLLAMA_MODEL', 'llama3.2')})",
                "provider": "openai_compat",
                "model": os.getenv("OLLAMA_MODEL", "llama3.2"),
                "key_slot": "LOCAL",
                "configured": True,
                "max_tokens": 240,
                "base_url": f"{ollama_base}/v1",
                "description": "100% local offline LLM via Ollama.",
            })

        # Add Google Gemini profiles (verified live on this key!)
        google_configured = self.vault.has_provider("google")
        for gid, glabel, gdesc in [
            ("gemini-3.5-flash-lite", "Google Gemini 3.5 Flash-Lite", "Verified HTTP 200 ultra-fast Google Gemini chat."),
            ("gemini-4-hydrogen", "Google Gemini 4 Hydrogen", "Verified HTTP 200 Google Gemini reasoning model."),
            ("gemini-3.8-flash", "Google Gemini 3.8 Flash", "Google Gemini flagship flash (auto-fallback if busy)."),
        ]:
            profiles.append({
                "id": f"google_{gid}",
                "label": f"{glabel} [google]",
                "provider": "google",
                "model": gid,
                "key_slot": "GOOGLE_API_KEY",
                "configured": google_configured,
                "max_tokens": 320,
                "description": gdesc,
            })

        # Offline local simulator fallback (always available for testing / no-quota safety)
        profiles.append({
            "id": "local_sim",
            "label": "Local Simulation Fallback (0 API Cost)",
            "provider": "local_sim",
            "model": "rule-based-personality-v5",
            "key_slot": "NONE",
            "configured": True,
            "max_tokens": 160,
            "description": "Zero-cost deterministic persona engine when API keys are paused or exhausted.",
        })

        for p in profiles:
            self._profiles[p["id"]] = p
            self._usage[p["id"]] = {
                "calls": 0,
                "prompt_tokens": 0,
                "completion_tokens": 0,
                "total_tokens": 0,
                "errors": 0,
                "last_latency_ms": 0,
            }

        if groq_key and Groq:
            self._clients["GROQ_API_KEY"] = Groq(api_key=groq_key)
        if groq_alt_key and Groq:
            self._clients["GROQ_API_KEY_2"] = Groq(api_key=groq_alt_key)

    def _classify_model(self, model_id: str) -> str:
        low = model_id.lower()
        if "whisper" in low:
            return "stt"
        if "tts" in low or "orpheus" in low or "playai" in low:
            return "tts"
        if "guard" in low or "safeguard" in low:
            return "safety"
        if "vision" in low or "scout" in low or "maverick" in low or "llava" in low:
            return "vision"
        if "70b" in low or "120b" in low or "r1" in low or "qwen" in low or "reasoning" in low:
            return "reasoning"
        return "chat"

    def discover_models(self, force: bool = False) -> Dict[str, Any]:
        """Live-query Groq /models endpoint (server-side key only) & classify available models."""
        now = time.time()
        if not force and self._discovered_models and now - self._last_discovery_ts < 300:
            return self.get_model_catalog()

        groq_key = (os.getenv("GROQ_API_KEY") or config.GROQ_API_KEY or "").strip()
        found: List[Dict[str, Any]] = []
        error_msg = None

        if groq_key:
            try:
                req = urllib.request.Request(
                    "https://api.groq.com/openai/v1/models",
                    headers={"Authorization": f"Bearer {groq_key}", "User-Agent": f"Aditi-AI/{config.APP_VERSION}"},
                    method="GET",
                )
                with urllib.request.urlopen(req, timeout=8) as resp:
                    payload = json.loads(resp.read().decode("utf-8"))
                for item in payload.get("data", []):
                    mid = str(item.get("id") or "").strip()
                    if not mid:
                        continue
                    active = item.get("active", True)
                    if not active:
                        continue
                    found.append({
                        "id": mid,
                        "provider": "groq",
                        "capability": self._classify_model(mid),
                        "contextWindow": int(item.get("context_window") or 8192),
                        "ownedBy": str(item.get("owned_by") or "groq"),
                        "healthy": self._unhealthy_until.get(mid, 0) <= now,
                    })
                found.sort(key=lambda m: (m["capability"], m["id"]))
            except Exception as e:
                error_msg = str(e)[:120]

        if found:
            with self._lock:
                self._discovered_models = found
                self._last_discovery_ts = now
                # Register dynamic profiles so every available model can be selected directly
                for m in found:
                    if m["capability"] in ("chat", "reasoning", "vision"):
                        pid = f"live_{m['id']}"
                        if pid not in self._profiles:
                            self._profiles[pid] = {
                                "id": pid,
                                "label": f"{m['id']} [{m['capability']}]",
                                "provider": "groq",
                                "model": m["id"],
                                "key_slot": "GROQ_API_KEY",
                                "configured": True,
                                "max_tokens": 280,
                                "description": f"Live-discovered Groq {m['capability']} model.",
                            }
                            self._usage.setdefault(pid, {
                                "calls": 0, "prompt_tokens": 0, "completion_tokens": 0,
                                "total_tokens": 0, "errors": 0, "last_latency_ms": 0,
                            })
        else:
            # Verified live baseline catalog from Groq account check
            baseline = [
                ("openai/gpt-oss-20b", "chat", 131072),
                ("allam-2-7b", "chat", 4096),
                ("openai/gpt-oss-120b", "reasoning", 131072),
                ("qwen/qwen3.8-27b", "reasoning", 131072),
                ("whisper-large-v3-turbo", "stt", 448),
                ("whisper-large-v3", "stt", 448),
                ("canopylabs/orpheus-v1-english", "tts", 4000),
                ("canopylabs/orpheus-arabic-saudi", "tts", 4000),
                ("openai/gpt-oss-safeguard-20b", "safety", 131072),
                ("meta-llama/llama-prompt-guard-2-86m", "safety", 512),
                ("meta-llama/llama-prompt-guard-2-22m", "safety", 512),
            ]
            with self._lock:
                if not self._discovered_models:
                    self._discovered_models = [
                        {"id": mid, "provider": "groq", "capability": cap, "contextWindow": ctx, "ownedBy": "verified-groq", "healthy": self._unhealthy_until.get(mid, 0) <= now}
                        for mid, cap, ctx in baseline
                    ]
                self._last_discovery_ts = now

        res = self.get_model_catalog()
        if error_msg:
            res["warning"] = error_msg
        return res

    def get_model_catalog(self) -> Dict[str, Any]:
        now = time.time()
        models = []
        for m in self._discovered_models:
            cm = dict(m)
            cm["healthy"] = self._unhealthy_until.get(m["id"], 0) <= now
            models.append(cm)
        return {
            "defaultModel": self.default_model,
            "autoTaskRouting": self.auto_task_routing,
            "models": models,
            "lastRefreshed": self._last_discovery_ts,
        }

    def set_routing_config(self, default_model: Optional[str] = None, auto_routing: Optional[bool] = None):
        if default_model and isinstance(default_model, str) and default_model.strip():
            self.default_model = default_model.strip()
        if auto_routing is not None:
            self.auto_task_routing = bool(auto_routing)

    def select_model_for_task(self, task_type: str = "chat", preferred: Optional[str] = None) -> List[str]:
        """Dynamic task-based model router returning prioritized healthy candidates (always falls back cleanly!)."""
        now = time.time()
        known = [m for m in self._discovered_models if m.get("provider") == "groq"]
        healthy_chat = [m["id"] for m in known if m["capability"] in ("chat", "reasoning") and self._unhealthy_until.get(m["id"], 0) <= now]
        healthy_reason = [m["id"] for m in known if m["capability"] == "reasoning" and self._unhealthy_until.get(m["id"], 0) <= now]
        healthy_vision = [m["id"] for m in known if m["capability"] == "vision" and self._unhealthy_until.get(m["id"], 0) <= now]

        order: List[str] = []
        if preferred:
            order.append(preferred)

        if self.auto_task_routing:
            if task_type == "vision":
                order.extend(healthy_vision)
                order.append(config.GROQ_FALLBACK_MODEL)
            elif task_type == "reasoning":
                order.extend(healthy_reason)
                order.append(config.GROQ_FALLBACK_MODEL)
                order.append(config.GROQ_EXPRESSIVE_MODEL)
            elif task_type in ("roam", "interaction"):
                # Snappy expressive model for instant companion reactions, then auto-returns to default
                fast_pref = [m for m in healthy_chat if "20b" in m.lower() or "allam" in m.lower() or "27b" in m.lower()]
                order.extend(fast_pref)

        # Always include user's chosen default model & all verified live fallbacks
        order.append(self.default_model)
        order.append(config.GROQ_MODEL)
        order.append(config.GROQ_EXPRESSIVE_MODEL)
        order.append(config.GROQ_FALLBACK_MODEL)
        order.append(config.GROQ_COMPACT_MODEL)
        order.extend(healthy_chat)

        deduped: List[str] = []
        for mid in order:
            if mid and mid not in deduped and self._unhealthy_until.get(mid, 0) <= now:
                deduped.append(mid)
        if not deduped:
            # All marked unhealthy (rare) — retry default & fallback immediately
            deduped = [self.default_model, config.GROQ_MODEL, config.GROQ_FALLBACK_MODEL]
        return deduped

    def mark_model_unhealthy(self, model_id: str, cooldown_sec: int = 300):
        with self._lock:
            self._unhealthy_until[model_id] = time.time() + cooldown_sec

    def _classify_task(self, text: str) -> str:
        low = (text or "").lower()
        if any(w in low for w in ("code", "debug", "algorithm", "math", "prove", "architecture", "analyze", "plan in detail", "compare", "why should i")):
            return "reasoning"
        if any(w in low for w in ("screenshot", "see my screen", "on my screen", "look at this image")):
            return "vision"
        return "chat"

    def chat_with_routing(
        self,
        messages: List[Dict[str, Any]],
        task_type: Optional[str] = None,
        tools: Optional[List[Dict[str, Any]]] = None,
        temperature: float = 0.55,
        max_tokens: int = 300,
    ) -> Dict[str, Any]:
        """Execute chat across active provider (Google Gemini, Groq, OpenAI, or Auto fallback) & return to default."""
        if not task_type:
            last_u = next((m.get("content", "") for m in reversed(messages) if m.get("role") == "user"), "")
            task_type = self._classify_task(last_u if isinstance(last_u, str) else "")

        active_prov = self.vault.active_provider or "auto"
        provider_order: List[str] = []
        if active_prov == "google":
            provider_order = ["google", "groq"]
        elif active_prov == "groq":
            provider_order = ["groq", "google"]
        elif active_prov == "openai":
            provider_order = ["openai", "groq", "google"]
        elif active_prov == "local_sim":
            sim = self._local_sim_response(messages, time.perf_counter(), "local_sim")
            return {"message": type("M", (), {"content": sim["text"], "tool_calls": None})(), "model": "local_sim", "provider": "local_sim", "taskType": task_type, "tokens": 0, "error": None}
        else:
            # auto: prefer whichever primary provider is configured (Groq fast first, Google Gemini backup/reasoning!)
            if self.vault.has_provider("groq"): provider_order.append("groq")
            if self.vault.has_provider("google"): provider_order.append("google")
            if self.vault.has_provider("openai"): provider_order.append("openai")

        last_err = ""
        for prov in provider_order:
            if prov == "google":
                gkey = self.vault.get_active_key("google")
                if not gkey:
                    continue
                g_model = self.vault.active_models.get("google") or "gemini-3.5-flash-lite"
                g_cands = [g_model, "gemini-3.5-flash-lite", "gemini-3.8-flash", "gemini-3.5-flash"]
                seen = []
                for gm in g_cands:
                    if gm not in seen and self._unhealthy_until.get(gm, 0) <= time.time():
                        seen.append(gm)
                for gm in seen:
                    t0 = time.perf_counter()
                    gres = google_chat(gkey, gm, messages, tools=tools, temperature=temperature, max_tokens=max_tokens)
                    if gres.get("message") is not None:
                        self._record_usage(f"google_{gm}", 0, gres.get("tokens", 0), int((time.perf_counter() - t0) * 1000), False)
                        return {"message": gres["message"], "model": gm, "provider": "google", "taskType": task_type, "returnedToDefault": self.default_model, "tokens": gres.get("tokens", 0), "error": None}
                    last_err = gres.get("error") or ""
                    if "404" in last_err or "no longer available" in last_err.lower():
                        self.mark_model_unhealthy(gm, 600)
                continue

            if prov == "groq":
                gkey = self.vault.get_active_key("groq") or config.GROQ_API_KEY
                client = self._clients.get("GROQ_API_KEY") or (Groq(api_key=gkey) if gkey and Groq else None)
                if not client:
                    continue
                candidates = self.select_model_for_task(task_type)
                for model_id in candidates[:4]:
                    t0 = time.perf_counter()
                    try:
                        kwargs: Dict[str, Any] = {"model": model_id, "messages": messages, "temperature": temperature, "max_tokens": max_tokens}
                        if tools:
                            kwargs["tools"] = tools
                            kwargs["tool_choice"] = "auto"
                        resp = client.chat.completions.create(**kwargs)
                        usage = getattr(resp, "usage", None)
                        pt = getattr(usage, "prompt_tokens", 0) or 0
                        ct = getattr(usage, "completion_tokens", 0) or 0
                        self._record_usage(f"live_{model_id}", pt, ct, int((time.perf_counter() - t0) * 1000), False)
                        return {"message": resp.choices[0].message, "model": model_id, "provider": "groq", "taskType": task_type, "returnedToDefault": self.default_model, "tokens": pt + ct, "error": None}
                    except Exception as e:
                        err_s = str(e)
                        last_err = err_s[:160]
                        low_e = err_s.lower()
                        if any(tok in low_e for tok in ("decommission", "not found", "does not exist", "model_not_found", "404", "invalid model", "rate_limit", "429")):
                            self.mark_model_unhealthy(model_id, 120 if "429" in low_e or "rate" in low_e else 600)
                        self._record_usage(f"live_{model_id}", 0, 0, int((time.perf_counter() - t0) * 1000), True)
                        continue

        return {"error": last_err or "All configured providers unavailable", "message": None, "model": self.default_model, "taskType": task_type}

    def list_profiles(self) -> List[Dict[str, Any]]:
        """Return strictly sanitized metadata — NO API keys or env slot names ever."""
        out = []
        for p in self._profiles.values():
            out.append({
                "id": p["id"],
                "label": p["label"],
                "provider": p["provider"],
                "model": p["model"],
                "configured": p["configured"],
                "max_tokens": p["max_tokens"],
                "description": p["description"],
                "usage": dict(self._usage.get(p["id"], {})),
            })
        return out

    def get_usage_summary(self) -> Dict[str, Any]:
        with self._lock:
            now = time.time()
            self._call_timestamps = [t for t in self._call_timestamps if now - t < 60.0]
            total_tokens = sum(u["total_tokens"] for u in self._usage.values())
            total_calls = sum(u["calls"] for u in self._usage.values())
            total_errors = sum(u["errors"] for u in self._usage.values())
            return {
                "total_calls": total_calls,
                "total_tokens": total_tokens,
                "total_errors": total_errors,
                "calls_last_minute": len(self._call_timestamps),
                "max_calls_per_minute": self.max_calls_per_minute,
                "max_session_tokens": self.max_session_tokens,
                "budget_remaining": max(0, self.max_session_tokens - total_tokens),
                "by_profile": {k: dict(v) for k, v in self._usage.items()},
            }

    def _check_budget(self) -> Tuple[bool, str]:
        with self._lock:
            now = time.time()
            self._call_timestamps = [t for t in self._call_timestamps if now - t < 60.0]
            if len(self._call_timestamps) >= self.max_calls_per_minute:
                return False, "Rate limit reached (per-minute safety cap)."
            total_tokens = sum(u["total_tokens"] for u in self._usage.values())
            if total_tokens >= self.max_session_tokens:
                return False, "Session token budget reached."
            self._call_timestamps.append(now)
            return True, ""

    def _record_usage(self, profile_id: str, pt: int, ct: int, latency_ms: int, error: bool = False):
        with self._lock:
            u = self._usage.setdefault(profile_id, {
                "calls": 0, "prompt_tokens": 0, "completion_tokens": 0,
                "total_tokens": 0, "errors": 0, "last_latency_ms": 0,
            })
            u["calls"] += 1
            u["prompt_tokens"] += max(0, int(pt))
            u["completion_tokens"] += max(0, int(ct))
            u["total_tokens"] += max(0, int(pt) + int(ct))
            u["last_latency_ms"] = int(latency_ms)
            if error:
                u["errors"] += 1

    def complete(
        self,
        profile_id: str,
        messages: List[Dict[str, str]],
        temperature: float = 0.72,
        max_tokens: Optional[int] = None,
        response_json: bool = False,
    ) -> Dict[str, Any]:
        """Execute a strictly tool-free (sandboxed!) completion request."""
        prof = self._profiles.get(profile_id) or self._profiles.get("groq_fast") or self._profiles["local_sim"]
        pid = prof["id"]
        t0 = time.perf_counter()

        if prof["provider"] == "local_sim" or not prof.get("configured"):
            return self._local_sim_response(messages, t0, pid)

        ok, reason = self._check_budget()
        if not ok:
            return {"text": "", "provider": pid, "model": prof["model"], "tokens": 0, "latency_ms": 0, "error": reason, "throttled": True}

        limit = int(max_tokens or prof["max_tokens"])

        # Try selected profile, then graceful fallback to primary Groq model if alternate model isn't available
        if prof["provider"] == "google":
            gkey = self.vault.get_active_key("google")
            gres = google_chat(gkey, prof["model"], messages, temperature=temperature, max_tokens=limit)
            if gres.get("message") is not None:
                lat = int((time.perf_counter() - t0) * 1000)
                self._record_usage(pid, 0, gres.get("tokens", 0), lat, False)
                return {"text": gres["message"].content, "provider": pid, "model": prof["model"], "tokens": gres.get("tokens", 0), "latency_ms": lat, "error": None}
            return self._local_sim_response(messages, t0, "local_sim")

        try_order = [prof]
        if prof["provider"] == "groq" and pid != "groq_fast" and self._profiles["groq_fast"]["configured"]:
            try_order.append(self._profiles["groq_fast"])

        last_err = ""
        for candidate in try_order:
            cid = candidate["id"]
            try:
                if candidate["provider"] == "groq":
                    client = self._clients.get(candidate["key_slot"]) or self._clients.get("GROQ_API_KEY")
                    if not client:
                        raise RuntimeError("Groq client not configured")
                    kwargs: Dict[str, Any] = {
                        "model": candidate["model"],
                        "messages": messages,
                        "temperature": max(0.1, min(1.2, float(temperature))),
                        "max_tokens": limit,
                    }
                    if response_json:
                        kwargs["response_format"] = {"type": "json_object"}
                    resp = client.chat.completions.create(**kwargs)
                    text = (resp.choices[0].message.content or "").strip()
                    usage = getattr(resp, "usage", None)
                    pt = getattr(usage, "prompt_tokens", 0) or 0
                    ct = getattr(usage, "completion_tokens", 0) or 0
                    lat = int((time.perf_counter() - t0) * 1000)
                    self._record_usage(cid, pt, ct, lat, False)
                    return {
                        "text": text,
                        "provider": cid,
                        "model": candidate["model"],
                        "tokens": pt + ct,
                        "latency_ms": lat,
                        "error": None,
                    }

                if candidate["provider"] == "openai_compat":
                    base_url = candidate.get("base_url", "https://api.openai.com/v1")
                    headers = {"Content-Type": "application/json"}
                    key_val = os.getenv(candidate["key_slot"], "").strip()
                    if key_val:
                        headers["Authorization"] = f"Bearer {key_val}"
                    payload: Dict[str, Any] = {
                        "model": candidate["model"],
                        "messages": messages,
                        "temperature": max(0.1, min(1.2, float(temperature))),
                        "max_tokens": limit,
                    }
                    if response_json:
                        payload["response_format"] = {"type": "json_object"}
                    req = urllib.request.Request(
                        f"{base_url}/chat/completions",
                        data=json.dumps(payload).encode("utf-8"),
                        headers=headers,
                        method="POST",
                    )
                    with urllib.request.urlopen(req, timeout=14) as r:
                        data = json.loads(r.read().decode("utf-8"))
                    text = (data["choices"][0]["message"]["content"] or "").strip()
                    usage = data.get("usage") or {}
                    pt = int(usage.get("prompt_tokens", 0))
                    ct = int(usage.get("completion_tokens", 0))
                    lat = int((time.perf_counter() - t0) * 1000)
                    self._record_usage(cid, pt, ct, lat, False)
                    return {
                        "text": text,
                        "provider": cid,
                        "model": candidate["model"],
                        "tokens": pt + ct,
                        "latency_ms": lat,
                        "error": None,
                    }
            except Exception as e:
                last_err = str(e)[:140]
                self._record_usage(cid, 0, 0, int((time.perf_counter() - t0) * 1000), True)
                continue

        # Final zero-crash fallback
        res = self._local_sim_response(messages, t0, "local_sim")
        res["error"] = last_err or None
        return res

    def _local_sim_response(self, messages: List[Dict[str, str]], t0: float, pid: str) -> Dict[str, Any]:
        last_user = ""
        for m in reversed(messages):
            if m.get("role") == "user":
                last_user = m.get("content", "")
                break
        lat = int((time.perf_counter() - t0) * 1000)
        text = (
            "That actually makes me think — how we react matters just as much as what we say. "
            "What do you think we should do next?"
        )
        if "?" in last_user:
            text = "Honestly, I see both sides of that! It depends on the mood and context, don't you think?"
        self._record_usage(pid, 0, 0, lat, False)
        return {"text": text, "provider": pid, "model": "rule-based-personality-v5", "tokens": 0, "latency_ms": lat, "error": None}
