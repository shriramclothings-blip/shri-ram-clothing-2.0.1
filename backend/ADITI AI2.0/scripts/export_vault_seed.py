"""
ADITI 5.0 — Non-Destructive Vault Seed Exporter
Snapshots the currently configured API keys, active provider, active voice provider,
and model defaults from virtual_life/data/aditi_key_vault.json (and .env if missing)
into virtual_life/data/aditi_key_vault_seed.json for bundling into compiled builds.

SECURITY: NEVER prints raw API keys or secrets to stdout or logs!
"""

import hashlib
import json
import os
import time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA_DIR = os.path.join(ROOT, "virtual_life", "data")
LIVE_VAULT = os.path.join(DATA_DIR, "aditi_key_vault.json")
SEED_VAULT = os.path.join(DATA_DIR, "aditi_key_vault_seed.json")
ENV_PATH = os.path.join(ROOT, ".env")


def _fingerprint(provider: str, key: str) -> str:
    h = hashlib.sha256(f"{provider.strip().lower()}:{key.strip()}".encode("utf-8")).hexdigest()
    return h[:20]


def _read_env_file(path: str) -> dict:
    out = {}
    if not os.path.exists(path):
        return out
    try:
        with open(path, "r", encoding="utf-8") as f:
            for line in f:
                s = line.strip()
                if s and not s.startswith("#") and "=" in s:
                    k, v = s.split("=", 1)
                    out[k.strip()] = v.strip()
    except Exception:
        pass
    return out


def export_seed() -> dict:
    os.makedirs(DATA_DIR, exist_ok=True)
    live = {}
    if os.path.exists(LIVE_VAULT):
        with open(LIVE_VAULT, "r", encoding="utf-8") as f:
            live = json.load(f)

    existing_seed = {}
    if os.path.exists(SEED_VAULT):
        try:
            with open(SEED_VAULT, "r", encoding="utf-8") as f:
                existing_seed = json.load(f)
        except Exception:
            existing_seed = {}

    env = _read_env_file(ENV_PATH)

    merged_keys = []
    seen_fps = set()

    # Keep previously seeded keys first so re-running never accidentally drops a pre-configured key
    for src_key in list(existing_seed.get("keys") or []) + list(live.get("keys") or []):
        prov = str(src_key.get("provider") or "").lower().strip()
        raw = str(src_key.get("key") or "").strip()
        if not prov or len(raw) < 8:
            continue
        fp = _fingerprint(prov, raw)
        if fp in seen_fps:
            continue
        seen_fps.add(fp)
        merged_keys.append({
            "id": str(src_key.get("id") or fp[:10]),
            "provider": prov,
            "label": str(src_key.get("label") or f"{prov.capitalize()} (Pre-configured)")[:50],
            "key": raw,
            "base_url": str(src_key.get("base_url") or "").strip(),
            "bundled": True,
            "fingerprint": fp,
            "added_at": float(src_key.get("added_at") or time.time()),
        })

    # Also ensure any .env keys not yet inside live vault are preserved in the seed
    env_candidates = [
        ("groq", "Primary Groq (.env)", env.get("GROQ_API_KEY", ""), ""),
        ("groq", "Secondary Groq (.env)", env.get("GROQ_API_KEY_2", ""), ""),
        ("google", "Primary Google Gemini (.env)", env.get("GOOGLE_API_KEY", ""), ""),
        ("elevenlabs", "Primary ElevenLabs (.env)", env.get("ELEVENLABS_API_KEY", ""), ""),
        ("openai", "Primary OpenAI (.env)", env.get("OPENAI_API_KEY", ""), env.get("OPENAI_BASE_URL", "")),
    ]
    for prov, label, raw, base_url in env_candidates:
        raw = (raw or "").strip()
        if len(raw) < 8:
            continue
        fp = _fingerprint(prov, raw)
        if fp in seen_fps:
            continue
        seen_fps.add(fp)
        merged_keys.append({
            "id": fp[:10],
            "provider": prov,
            "label": label,
            "key": raw,
            "base_url": (base_url or "").strip(),
            "bundled": True,
            "fingerprint": fp,
            "added_at": time.time(),
        })

    # Determine active key IDs strictly from merged keys
    active_key_id = {}
    for prov, kid in (live.get("active_key_id") or existing_seed.get("active_key_id") or {}).items():
        if any(k["id"] == kid and k["provider"] == prov for k in merged_keys):
            active_key_id[prov] = kid
    for k in merged_keys:
        active_key_id.setdefault(k["provider"], k["id"])

    seed_payload = {
        "schema_version": 2,
        "keys": merged_keys,
        "active_key_id": active_key_id,
        "active_provider": str(live.get("active_provider") or existing_seed.get("active_provider") or "auto"),
        "active_voice_provider": str(live.get("active_voice_provider") or existing_seed.get("active_voice_provider") or "free_indian"),
        "active_models": dict(live.get("active_models") or existing_seed.get("active_models") or {}),
        "exported_at": time.time(),
    }

    with open(SEED_VAULT, "w", encoding="utf-8") as f:
        json.dump(seed_payload, f, indent=2)

    # Also tag existing live vault entries as bundled=True for any matching seed fingerprint (non-destructive)
    if os.path.exists(LIVE_VAULT):
        changed = False
        for rec in live.get("keys") or []:
            prov = str(rec.get("provider") or "").lower().strip()
            raw = str(rec.get("key") or "").strip()
            if prov and raw and _fingerprint(prov, raw) in seen_fps:
                if not rec.get("bundled"):
                    rec["bundled"] = True
                    changed = True
                if not rec.get("fingerprint"):
                    rec["fingerprint"] = _fingerprint(prov, raw)
                    changed = True
        if changed:
            with open(LIVE_VAULT, "w", encoding="utf-8") as f:
                json.dump(live, f, indent=2)

    # Print ONLY safe summary counts (never secrets!)
    by_prov = {}
    for k in merged_keys:
        by_prov[k["provider"]] = by_prov.get(k["provider"], 0) + 1
    print(f"[VaultSeed] Exported {len(merged_keys)} pre-configured API key(s) -> {SEED_VAULT}")
    print(f"[VaultSeed] Providers: {by_prov} | active={seed_payload['active_provider']} | voice={seed_payload['active_voice_provider']}")
    return {"count": len(merged_keys), "providers": by_prov, "seed_path": SEED_VAULT}


if __name__ == "__main__":
    export_seed()
