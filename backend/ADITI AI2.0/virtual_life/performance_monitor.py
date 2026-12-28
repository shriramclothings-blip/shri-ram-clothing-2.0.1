"""
ADITI 5.4 — PerformanceMonitor, TTL Cache & In-Flight Request Deduplicator (Pure stdlib)

Gives ADITI real runtime profiling telemetry (latency p50/p95, cache hit ratio,
dedup savings, RAM/CPU when psutil is present) without any heavy dependencies.
"""

from __future__ import annotations

import hashlib
import threading
import time
from collections import deque
from typing import Any, Deque, Dict, Optional, Tuple


class PerformanceMonitor:
    def __init__(self, max_samples: int = 120):
        self._lock = threading.Lock()
        self.started_at = time.time()
        self._latencies: Deque[int] = deque(maxlen=max_samples)
        self._cache: Dict[str, Tuple[float, Any]] = {}
        self._cache_hits = 0
        self._cache_misses = 0
        self._dedup_hits = 0
        self._total_requests = 0
        self._recent_request_key = ""
        self._recent_request_ts = 0.0
        self._recent_request_val: Any = None
        self._max_cache_items = 64

    def record_latency(self, ms: int):
        with self._lock:
            self._total_requests += 1
            self._latencies.append(max(0, int(ms)))

    def cache_get(self, key: str) -> Tuple[bool, Any]:
        now = time.time()
        with self._lock:
            item = self._cache.get(key)
            if item and item[0] > now:
                self._cache_hits += 1
                return True, item[1]
            if item:
                self._cache.pop(key, None)
            self._cache_misses += 1
            return False, None

    def cache_set(self, key: str, value: Any, ttl_sec: float = 180.0):
        now = time.time()
        with self._lock:
            if len(self._cache) >= self._max_cache_items:
                # Drop soonest-to-expire entries first
                expired = [k for k, (exp, _) in self._cache.items() if exp <= now]
                for k in expired:
                    self._cache.pop(k, None)
                if len(self._cache) >= self._max_cache_items:
                    oldest = min(self._cache.items(), key=lambda kv: kv[1][0])[0]
                    self._cache.pop(oldest, None)
            self._cache[key] = (now + ttl_sec, value)

    @staticmethod
    def hash_key(text: str, extra: str = "") -> str:
        return hashlib.blake2b(f"{text.strip().lower()}|{extra}".encode("utf-8"), digest_size=8).hexdigest()

    def check_duplicate(self, text: str, window_sec: float = 2.0) -> Tuple[bool, Any]:
        """Prevent accidental double-submit API calls (e.g. mic bounce or double Enter)."""
        key = self.hash_key(text)
        now = time.time()
        with self._lock:
            if key == self._recent_request_key and (now - self._recent_request_ts) <= window_sec and self._recent_request_val is not None:
                self._dedup_hits += 1
                return True, self._recent_request_val
            return False, None

    def remember_recent(self, text: str, result: Any):
        with self._lock:
            self._recent_request_key = self.hash_key(text)
            self._recent_request_ts = time.time()
            self._recent_request_val = result

    def snapshot(self) -> Dict[str, Any]:
        with self._lock:
            lats = sorted(self._latencies)
            n = len(lats)
            p50 = lats[n // 2] if n else 0
            p95 = lats[min(n - 1, int(n * 0.95))] if n else 0
            avg = int(sum(lats) / n) if n else 0
            hits = self._cache_hits
            misses = self._cache_misses
            hit_rate = round(hits / max(1, hits + misses) * 100, 1)
            cache_items = len(self._cache)
            dedup = self._dedup_hits
            total_req = self._total_requests

        mem_mb = None
        cpu_pct = None
        try:
            import psutil
            proc = psutil.Process()
            mem_mb = round(proc.memory_info().rss / (1024 * 1024), 1)
            cpu_pct = round(psutil.cpu_percent(interval=None), 1)
        except Exception:
            pass

        return {
            "uptimeSec": int(time.time() - self.started_at),
            "totalRequests": total_req,
            "latencyAvgMs": avg,
            "latencyP50Ms": p50,
            "latencyP95Ms": p95,
            "cacheItems": cache_items,
            "cacheHits": hits,
            "cacheMisses": misses,
            "cacheHitRate": hit_rate,
            "dedupSaved": dedup,
            "processRamMB": mem_mb,
            "systemCpuPct": cpu_pct,
        }
