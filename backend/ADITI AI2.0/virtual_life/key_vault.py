"""
ADITI 5.3 — Persistent Multi-Device Multi-Provider API Key Vault
Supports adding, replacing, removing, switching & masking API keys for:
- Google Gemini (chat, reasoning, vision, TTS voice, STT transcribe)
- Groq (chat, reasoning, Whisper STT)
- ElevenLabs (HD TTS voice)
- OpenAI / OpenAI-compatible endpoints

MULTI-DEVICE PERSISTENCE ARCHITECTURE:
1. Bundled Seed Vault (`virtual_life/data/aditi_key_vault_seed.json`):
   Contains pre-configured API keys & defaults shipped with compiled builds.
2. Persistent User Vault (`ADITI_DATA_DIR/aditi_key_vault.json` when installed/packaged,
   or `virtual_life/data/aditi_key_vault.json` in local dev).
3. Non-Destructive Additive Merge on Startup:
   - Uses SHA-256 `(provider, key)` fingerprints so duplicates are never created.
   - Pre-configured bundled keys are ALWAYS preserved/merged back if missing on a new device.
   - New API keys added by the user on any device are saved safely and NEVER overwritten.
   - Built-in pre-configured keys are protected against accidental deletion (`bundled: true`).

SECURITY GUARANTEE:
Full API keys are stored ONLY on disk inside the vault JSON (and .env),
and are NEVER returned to frontends, Electron renderers, API list endpoints, or logs.
"""

import hashlib
import json
import os
import threading
import time
import uuid
from typing import Any, Dict, List, Optional

import sys

_MEI_BASE = getattr(sys, "_MEIPASS", "")
BUNDLED_DATA_DIR = (
    os.path.join(_MEI_BASE, "virtual_life", "data")
    if _MEI_BASE and os.path.isdir(os.path.join(_MEI_BASE, "virtual_life", "data"))
    else os.path.join(os.path.dirname(__file__), "data")
)
USER_DATA_DIR = os.getenv("ADITI_DATA_DIR") or BUNDLED_DATA_DIR
VAULT_FILE = os.path.join(USER_DATA_DIR, "aditi_key_vault.json")
SEED_FILE = os.getenv("ADITI_SEED_FILE") or os.path.join(BUNDLED_DATA_DIR, "aditi_key_vault_seed.json")

SUPPORTED_PROVIDERS = ("google", "groq", "elevenlabs", "openai")
VALID_AI_PROVIDERS = ("auto", "google", "groq", "openai", "local_sim")
VALID_VOICE_PROVIDERS = ("free_indian", "local", "google", "elevenlabs")


def mask_key(raw: str) -> str:
    s = (raw or "").strip()
    if not s:
        return "(empty)"
    if len(s) <= 6:
        return "••••••"
    return f"••••••{s[-4:]}"


def key_fingerprint(provider: str, raw_key: str) -> str:
    h = hashlib.sha256(f"{(provider or '').strip().lower()}:{(raw_key or '').strip()}".encode("utf-8")).hexdigest()
    return h[:20]


class KeyVault:
    def __init__(self, file_path: str = VAULT_FILE, seed_path: Optional[str] = SEED_FILE):
        self._lock = threading.Lock()
        self.file_path = file_path
        self.seed_path = seed_path
        self.keys: List[Dict[str, Any]] = []
        self.active_key_id: Dict[str, str] = {}
        self.active_provider: str = "auto"         # auto | google | groq | openai | local_sim
        self.active_voice_provider: str = "free_indian"  # free_indian | local | google | elevenlabs
        self.active_models: Dict[str, str] = {
            "google": "gemini-3.5-flash-lite",
            "google_tts": "gemini-3.8-flash-tts",
            "google_voice_female": "Kore",
            "google_voice_male": "Puck",
            "groq": "openai/gpt-oss-20b",
            "openai": "gpt-4o-mini",
        }
        self._loaded_existing = False
        self._load()
        self._merge_seed_vault()
        self._seed_from_env()

    def _load(self):
        try:
            if os.path.exists(self.file_path):
                with open(self.file_path, "r", encoding="utf-8") as f:
                    data = json.load(f)
                self._loaded_existing = True
                self.keys = list(data.get("keys") or [])
                self.active_key_id = dict(data.get("active_key_id") or {})
                self.active_provider = str(data.get("active_provider") or "auto")
                self.active_voice_provider = str(data.get("active_voice_provider") or "free_indian")
                if self.active_voice_provider not in VALID_VOICE_PROVIDERS:
                    self.active_voice_provider = "free_indian"
                if isinstance(data.get("active_models"), dict):
                    self.active_models.update(data["active_models"])
        except Exception as e:
            print(f"[KeyVault] Load warning: {e}")

    def _save(self):
        try:
            os.makedirs(os.path.dirname(self.file_path), exist_ok=True)
            tmp_path = self.file_path + ".tmp"
            with open(tmp_path, "w", encoding="utf-8") as f:
                json.dump({
                    "schema_version": 2,
                    "keys": self.keys,
                    "active_key_id": self.active_key_id,
                    "active_provider": self.active_provider,
                    "active_voice_provider": self.active_voice_provider,
                    "active_models": self.active_models,
                    "updated_at": time.time(),
                }, f, indent=2)
            os.replace(tmp_path, self.file_path)
        except Exception as e:
            print(f"[KeyVault] Save warning: {e}")

    def _merge_seed_vault(self):
        """Non-destructively merge pre-configured bundled keys into the persistent vault.
        - Never deletes or overwrites user-added keys on a new device.
        - Always restores missing pre-configured keys marked `bundled: true`.
        - Applies seed provider/model defaults ONLY on fresh installs without existing state.
        """
        if not self.seed_path or not os.path.exists(self.seed_path):
            return
        try:
            with open(self.seed_path, "r", encoding="utf-8") as f:
                seed = json.load(f)
        except Exception as e:
            print(f"[KeyVault] Seed load warning: {e}")
            return

        changed = False
        with self._lock:
            existing_by_fp: Dict[str, Dict[str, Any]] = {}
            for rec in self.keys:
                fp = rec.get("fingerprint") or key_fingerprint(rec.get("provider", ""), rec.get("key", ""))
                if not rec.get("fingerprint"):
                    rec["fingerprint"] = fp
                    changed = True
                existing_by_fp[fp] = rec

            for sk in list(seed.get("keys") or []):
                prov = str(sk.get("provider") or "").lower().strip()
                raw = str(sk.get("key") or "").strip()
                if prov not in SUPPORTED_PROVIDERS or len(raw) < 8:
                    continue
                fp = key_fingerprint(prov, raw)
                if fp in existing_by_fp:
                    # Keep existing record intact, just ensure bundled protection flag is preserved
                    if not existing_by_fp[fp].get("bundled"):
                        existing_by_fp[fp]["bundled"] = True
                        changed = True
                    continue
                kid = str(sk.get("id") or fp[:10])
                # Guard against rare ID collision with a user-added key
                if any(k.get("id") == kid for k in self.keys):
                    kid = f"b-{fp[:8]}"
                rec = {
                    "id": kid,
                    "provider": prov,
                    "label": str(sk.get("label") or f"{prov.capitalize()} (Built-in)")[:50],
                    "key": raw,
                    "base_url": str(sk.get("base_url") or "").strip(),
                    "bundled": True,
                    "fingerprint": fp,
                    "added_at": float(sk.get("added_at") or time.time()),
                }
                self.keys.append(rec)
                existing_by_fp[fp] = rec
                if prov not in self.active_key_id:
                    self.active_key_id[prov] = kid
                changed = True

            # On a brand-new install, inherit active provider / voice / models from seed
            if not self._loaded_existing:
                sp = str(seed.get("active_provider") or "").lower().strip()
                if sp in VALID_AI_PROVIDERS:
                    self.active_provider = sp
                    changed = True
                sv = str(seed.get("active_voice_provider") or "").lower().strip()
                if sv in VALID_VOICE_PROVIDERS:
                    self.active_voice_provider = sv
                    changed = True
                if isinstance(seed.get("active_models"), dict):
                    self.active_models.update(seed["active_models"])
                    changed = True
                if isinstance(seed.get("active_key_id"), dict):
                    for prov, kid in seed["active_key_id"].items():
                        if any(k["id"] == kid and k["provider"] == prov for k in self.keys):
                            self.active_key_id[prov] = kid
                            changed = True
            else:
                # Existing install: only fill in missing model slots or missing active key IDs
                if isinstance(seed.get("active_models"), dict):
                    for mk, mv in seed["active_models"].items():
                        if mk not in self.active_models and mv:
                            self.active_models[mk] = mv
                            changed = True
                for rec in self.keys:
                    self.active_key_id.setdefault(rec["provider"], rec["id"])

            if changed:
                self._save()

    def _seed_from_env(self):
        """Auto-import existing .env keys once (never duplicates if already present)."""
        env_map = [
            ("groq", "Primary Groq (.env)", os.getenv("GROQ_API_KEY", "").strip(), None),
            ("groq", "Secondary Groq (.env)", os.getenv("GROQ_API_KEY_2", "").strip(), None),
            ("google", "Primary Google Gemini (.env)", os.getenv("GOOGLE_API_KEY", "").strip(), None),
            ("elevenlabs", "Primary ElevenLabs (.env)", os.getenv("ELEVENLABS_API_KEY", "").strip(), None),
            ("openai", "Primary OpenAI (.env)", os.getenv("OPENAI_API_KEY", "").strip(), os.getenv("OPENAI_BASE_URL", "").strip() or None),
        ]
        changed = False
        with self._lock:
            existing_fps = {
                (k.get("fingerprint") or key_fingerprint(k["provider"], k["key"]))
                for k in self.keys
            }
            for prov, label, val, base_url in env_map:
                if not val or len(val) < 8:
                    continue
                fp = key_fingerprint(prov, val)
                if fp not in existing_fps:
                    kid = str(uuid.uuid4())[:10]
                    self.keys.append({
                        "id": kid,
                        "provider": prov,
                        "label": label,
                        "key": val,
                        "base_url": base_url or "",
                        "bundled": True,
                        "fingerprint": fp,
                        "added_at": time.time(),
                    })
                    existing_fps.add(fp)
                    self.active_key_id.setdefault(prov, kid)
                    changed = True
            if changed:
                self._save()

    def add_key(self, provider: str, label: str, api_key: str, base_url: str = "", make_active: bool = True) -> Dict[str, Any]:
        prov = (provider or "").lower().strip()
        if prov not in SUPPORTED_PROVIDERS:
            raise ValueError(f"Unsupported provider: {prov}")
        clean_key = (api_key or "").strip()
        if len(clean_key) < 8:
            raise ValueError("API key looks too short.")
        clean_label = (label or f"{prov.capitalize()} Key").strip()[:50]
        fp = key_fingerprint(prov, clean_key)

        with self._lock:
            # Avoid creating duplicate entries if the exact key already exists
            for existing in self.keys:
                if (existing.get("fingerprint") or key_fingerprint(existing["provider"], existing["key"])) == fp:
                    if make_active:
                        self.active_key_id[prov] = existing["id"]
                    self._save()
                    return self._public_record(existing)

            kid = str(uuid.uuid4())[:10]
            rec = {
                "id": kid,
                "provider": prov,
                "label": clean_label,
                "key": clean_key,
                "base_url": (base_url or "").strip(),
                "bundled": False,
                "fingerprint": fp,
                "added_at": time.time(),
            }
            self.keys.append(rec)
            if make_active or prov not in self.active_key_id:
                self.active_key_id[prov] = kid
            self._save()
            return self._public_record(rec)

    def replace_key(self, key_id: str, new_api_key: str, label: Optional[str] = None, base_url: Optional[str] = None) -> Optional[Dict[str, Any]]:
        clean_key = (new_api_key or "").strip()
        if len(clean_key) < 8:
            raise ValueError("Replacement API key looks too short.")
        with self._lock:
            for rec in self.keys:
                if rec["id"] == key_id:
                    if rec.get("bundled"):
                        raise ValueError("Pre-configured built-in keys are protected. Add a new key instead and switch to it anytime.")
                    rec["key"] = clean_key
                    rec["fingerprint"] = key_fingerprint(rec["provider"], clean_key)
                    if label and label.strip():
                        rec["label"] = label.strip()[:50]
                    if base_url is not None:
                        rec["base_url"] = base_url.strip()
                    rec["updated_at"] = time.time()
                    self._save()
                    return self._public_record(rec)
        return None

    def delete_key(self, key_id: str) -> bool:
        with self._lock:
            target = next((k for k in self.keys if k["id"] == key_id), None)
            if not target:
                return False
            if target.get("bundled"):
                raise ValueError("Pre-configured built-in keys are protected and cannot be removed.")
            prov = target["provider"]
            self.keys = [k for k in self.keys if k["id"] != key_id]
            if self.active_key_id.get(prov) == key_id:
                fallback = next((k["id"] for k in self.keys if k["provider"] == prov), None)
                if fallback:
                    self.active_key_id[prov] = fallback
                else:
                    self.active_key_id.pop(prov, None)
            self._save()
            return True

    def set_active_key(self, provider: str, key_id: str) -> bool:
        prov = (provider or "").lower().strip()
        with self._lock:
            if any(k["id"] == key_id and k["provider"] == prov for k in self.keys):
                self.active_key_id[prov] = key_id
                self._save()
                return True
        return False

    def set_active_provider(self, provider: str) -> str:
        p = (provider or "auto").lower().strip()
        if p in VALID_AI_PROVIDERS:
            with self._lock:
                self.active_provider = p
                self._save()
        return self.active_provider

    def set_active_voice_provider(self, vp: str) -> str:
        v = (vp or "local").lower().strip()
        if v in VALID_VOICE_PROVIDERS:
            with self._lock:
                self.active_voice_provider = v
                self._save()
        return self.active_voice_provider

    def set_active_model(self, slot: str, model_id: str):
        if slot and model_id:
            with self._lock:
                self.active_models[slot] = model_id.strip()
                self._save()

    def get_active_key_record(self, provider: str) -> Optional[Dict[str, Any]]:
        """SERVER-SIDE ONLY! Returns full key record."""
        prov = (provider or "").lower().strip()
        with self._lock:
            kid = self.active_key_id.get(prov)
            if kid:
                for rec in self.keys:
                    if rec["id"] == kid and rec["provider"] == prov:
                        return dict(rec)
            for rec in self.keys:
                if rec["provider"] == prov:
                    return dict(rec)
        return None

    def get_active_key(self, provider: str) -> str:
        rec = self.get_active_key_record(provider)
        return rec["key"] if rec else ""

    def has_provider(self, provider: str) -> bool:
        return bool(self.get_active_key(provider))

    def _public_record(self, rec: Dict[str, Any]) -> Dict[str, Any]:
        return {
            "id": rec["id"],
            "provider": rec["provider"],
            "label": rec["label"],
            "masked": mask_key(rec["key"]),
            "baseUrl": rec.get("base_url") or "",
            "active": self.active_key_id.get(rec["provider"]) == rec["id"],
            "bundled": bool(rec.get("bundled", False)),
        }

    def list_public(self) -> Dict[str, Any]:
        with self._lock:
            return {
                "activeProvider": self.active_provider,
                "activeVoiceProvider": self.active_voice_provider,
                "activeModels": dict(self.active_models),
                "configuredProviders": {p: any(k["provider"] == p for k in self.keys) for p in SUPPORTED_PROVIDERS},
                "vaultLocation": os.path.dirname(self.file_path),
                "keys": [self._public_record(k) for k in self.keys],
            }
