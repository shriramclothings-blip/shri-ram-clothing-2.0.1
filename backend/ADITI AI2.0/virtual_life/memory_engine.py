"""
ADITI 5.0 — MemoryEngine
Three strict, isolated memory layers with summarization, prioritized retrieval,
retention/forgetting policies, and user-controlled deletion.

Layers:
1. individual[companion_id] — PRIVATE memories; never automatically disclosed to another companion.
2. shared — Shared conversations, activities, decisions & relationship events.
3. session[session_id] — Temporary buffer used during an active conversation or activity.
"""

import json
import os
import re
import threading
import time
import uuid
from typing import Any, Dict, List, Optional

DATA_DIR = os.getenv("ADITI_DATA_DIR") or os.path.join(os.path.dirname(__file__), "data")
MEMORY_FILE = os.path.join(DATA_DIR, "aditi5_memory.json")


def _tokenize(text: str) -> set:
    return {w for w in re.findall(r"[a-z0-9]{3,}", (text or "").lower()) if w not in {"the", "and", "for", "that", "this", "with", "you", "are", "was", "have", "not", "but"}}


class MemoryEngine:
    def __init__(self, file_path: str = MEMORY_FILE, max_individual: int = 120, max_shared: int = 160):
        self._lock = threading.Lock()
        self.file_path = file_path
        self.max_individual = max_individual
        self.max_shared = max_shared
        self.individual: Dict[str, List[Dict[str, Any]]] = {}
        self.shared: List[Dict[str, Any]] = []
        self.session: Dict[str, List[Dict[str, Any]]] = {}
        self._load()

    def _load(self):
        try:
            if os.path.exists(self.file_path):
                with open(self.file_path, "r", encoding="utf-8") as f:
                    data = json.load(f)
                self.individual = data.get("individual", {}) or {}
                self.shared = data.get("shared", []) or []
        except Exception as e:
            print(f"[ADITI 5 Memory] load warning: {e}")

    def _save(self):
        try:
            os.makedirs(os.path.dirname(self.file_path), exist_ok=True)
            with open(self.file_path, "w", encoding="utf-8") as f:
                json.dump({
                    "individual": self.individual,
                    "shared": self.shared,
                    "updated_at": time.time(),
                }, f, indent=2)
        except Exception as e:
            print(f"[ADITI 5 Memory] save warning: {e}")

    def _prune(self, bucket: List[Dict[str, Any]], cap: int) -> List[Dict[str, Any]]:
        if len(bucket) <= cap:
            return bucket
        # Retain highest-priority + newest items (forgetting low-importance old memories first)
        now = time.time()
        def score(item):
            age_days = max(0.0, (now - item.get("timestamp", now)) / 86400.0)
            return item.get("importance", 5) * 1.4 - age_days * 0.25 + (item.get("pinned", False) and 25 or 0)
        keep = sorted(bucket, key=score, reverse=True)[:cap]
        keep.sort(key=lambda x: x.get("timestamp", 0))
        return keep

    def add_individual(
        self,
        companion_id: str,
        text: str,
        category: str = "experience",
        importance: int = 5,
        emotion: str = "neutral",
        pinned: bool = False,
    ) -> Dict[str, Any]:
        entry = {
            "id": str(uuid.uuid4())[:10],
            "layer": "individual",
            "companion_id": companion_id,
            "text": (text or "").strip()[:360],
            "category": category,
            "importance": max(1, min(10, int(importance))),
            "emotion": emotion,
            "pinned": bool(pinned),
            "timestamp": time.time(),
        }
        if not entry["text"]:
            return entry
        with self._lock:
            bucket = self.individual.setdefault(companion_id, [])
            bucket.append(entry)
            self.individual[companion_id] = self._prune(bucket, self.max_individual)
            self._save()
        return entry

    def add_shared(
        self,
        participants: List[str],
        text: str,
        category: str = "shared_event",
        importance: int = 6,
        emotion: str = "neutral",
        pinned: bool = False,
    ) -> Dict[str, Any]:
        entry = {
            "id": str(uuid.uuid4())[:10],
            "layer": "shared",
            "participants": list(participants),
            "text": (text or "").strip()[:360],
            "category": category,
            "importance": max(1, min(10, int(importance))),
            "emotion": emotion,
            "pinned": bool(pinned),
            "timestamp": time.time(),
        }
        if not entry["text"]:
            return entry
        with self._lock:
            self.shared.append(entry)
            self.shared = self._prune(self.shared, self.max_shared)
            self._save()
        return entry

    def add_session(self, session_id: str, speaker: str, text: str):
        with self._lock:
            buf = self.session.setdefault(session_id, [])
            buf.append({"id": str(uuid.uuid4())[:8], "speaker": speaker, "text": (text or "")[:320], "timestamp": time.time()})
            if len(buf) > 40:
                self.session[session_id] = buf[-40:]

    def clear_session(self, session_id: str):
        with self._lock:
            self.session.pop(session_id, None)

    def retrieve_for_companion(self, companion_id: str, query: str = "", limit: int = 5) -> Dict[str, List[Dict[str, Any]]]:
        """Strictly returns ONLY this companion's private memories + shared memories (NEVER another's private data)."""
        q_tokens = _tokenize(query)
        now = time.time()

        def rank(items: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
            scored = []
            for it in items:
                it_tokens = _tokenize(it.get("text", ""))
                overlap = len(q_tokens & it_tokens) if q_tokens else 0
                recency = max(0.0, 1.0 - (now - it.get("timestamp", now)) / (86400.0 * 14.0))
                val = overlap * 3.0 + it.get("importance", 5) * 0.55 + recency * 2.0 + (4.0 if it.get("pinned") else 0.0)
                scored.append((val, it))
            scored.sort(key=lambda x: x[0], reverse=True)
            return [x[1] for x in scored[:limit]]

        with self._lock:
            priv = rank(self.individual.get(companion_id, []))
            shrd = rank([m for m in self.shared if not m.get("participants") or companion_id in m.get("participants", [])])
        return {"private": priv, "shared": shrd}

    def summarize_memories(self, companion_id: Optional[str] = None) -> str:
        with self._lock:
            if companion_id:
                items = self.individual.get(companion_id, [])[-8:]
                if not items:
                    return "No private memories recorded yet."
                return " | ".join(f"[{m['category']}] {m['text']}" for m in items)
            items = self.shared[-8:]
            if not items:
                return "No shared memories recorded yet."
            return " | ".join(f"[{m['category']}] {m['text']}" for m in items)

    def list_layer(self, layer: str, companion_id: Optional[str] = None, session_id: Optional[str] = None) -> List[Dict[str, Any]]:
        with self._lock:
            if layer == "individual":
                if companion_id:
                    return list(reversed(self.individual.get(companion_id, [])))
                all_m = []
                for cid, arr in self.individual.items():
                    all_m.extend(arr)
                return sorted(all_m, key=lambda x: x.get("timestamp", 0), reverse=True)
            if layer == "shared":
                return list(reversed(self.shared))
            if layer == "session":
                if session_id:
                    return list(self.session.get(session_id, []))
                return []
        return []

    def delete_memory(self, layer: str, memory_id: str, companion_id: Optional[str] = None) -> bool:
        with self._lock:
            if layer == "individual":
                targets = [companion_id] if companion_id else list(self.individual.keys())
                for cid in targets:
                    before = len(self.individual.get(cid, []))
                    self.individual[cid] = [m for m in self.individual.get(cid, []) if m.get("id") != memory_id]
                    if len(self.individual[cid]) != before:
                        self._save()
                        return True
            elif layer == "shared":
                before = len(self.shared)
                self.shared = [m for m in self.shared if m.get("id") != memory_id]
                if len(self.shared) != before:
                    self._save()
                    return True
        return False

    def clear_layer(self, layer: str, companion_id: Optional[str] = None):
        with self._lock:
            if layer == "individual":
                if companion_id:
                    self.individual[companion_id] = []
                else:
                    self.individual = {}
                self._save()
            elif layer == "shared":
                self.shared = []
                self._save()
            elif layer == "session":
                self.session = {}

    def stats(self) -> Dict[str, Any]:
        with self._lock:
            return {
                "individual_counts": {k: len(v) for k, v in self.individual.items()},
                "shared_count": len(self.shared),
                "active_sessions": len(self.session),
            }
