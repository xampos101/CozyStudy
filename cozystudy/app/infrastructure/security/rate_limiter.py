"""
Rate limiting service with Redis support and in-memory fallback.
"""

from __future__ import annotations

import asyncio
import time
from collections import defaultdict
from dataclasses import dataclass, field

from redis.asyncio import Redis

from cozystudy.app.config import get_settings


@dataclass(slots=True)
class RateLimiter:
    """
    Fixed-window rate limiter.

    Uses Redis when available and enabled. Falls back to process-local memory.
    """

    _redis: Redis | None = None
    _memory_counts: dict[str, tuple[int, int]] = field(default_factory=dict)
    _lock: asyncio.Lock = field(default_factory=asyncio.Lock)

    LIMITS: dict[str, tuple[int, int]] = field(
        default_factory=lambda: {
            "POST:/api/v1/notes": (50, 3600),
            "POST:/api/v1/rooms/{room_id}/chat": (100, 3600),
            "POST:/api/v1/forum": (20, 3600),
            "POST:/api/v1/auth/login": (5, 300),
            "POST:/api/v1/ai/chat": (50, 3600),
            "POST:/api/v1/audio/podcast": (20, 3600),
            "POST:/api/v1/rooms/{room_id}/ai/chat": (60, 3600),
            "POST:/api/v1/rooms/{room_id}/ai/artifacts/{type}": (30, 3600),
            "POST:/api/v1/rooms/{room_id}/ai/audio-overview": (10, 3600),
        }
    )

    async def initialize(self) -> None:
        """Initialize Redis client if enabled."""
        settings = get_settings()
        if not settings.enable_redis_rate_limiting:
            return
        if not settings.redis_url:
            return
        self._redis = Redis.from_url(settings.redis_url, encoding="utf-8", decode_responses=True)
        try:
            await self._redis.ping()
        except Exception:
            self._redis = None

    async def check(self, *, key: str, max_requests: int, window_seconds: int) -> tuple[bool, int]:
        """
        Increment and check a fixed-window bucket.

        Returns:
            tuple[bool, int]: (allowed, current_count)
        """
        if self._redis is not None:
            try:
                return await self._check_redis(key=key, max_requests=max_requests, window_seconds=window_seconds)
            except Exception:
                # Graceful fallback to in-memory to preserve availability.
                pass
        return await self._check_memory(key=key, max_requests=max_requests, window_seconds=window_seconds)

    async def _check_redis(self, *, key: str, max_requests: int, window_seconds: int) -> tuple[bool, int]:
        now = int(time.time())
        window = now // window_seconds
        bucket_key = f"rl:{key}:{window}"
        assert self._redis is not None
        count = await self._redis.incr(bucket_key)
        if count == 1:
            await self._redis.expire(bucket_key, window_seconds)
        return count <= max_requests, int(count)

    async def _check_memory(self, *, key: str, max_requests: int, window_seconds: int) -> tuple[bool, int]:
        now = int(time.time())
        window = now // window_seconds
        mem_key = f"{key}:{window}"
        async with self._lock:
            # Best-effort cleanup of old windows.
            for old_key in tuple(self._memory_counts.keys()):
                if old_key.startswith(f"{key}:"):
                    _count, old_window = self._memory_counts[old_key]
                    if old_window < window - 2:
                        self._memory_counts.pop(old_key, None)
            count, _existing_window = self._memory_counts.get(mem_key, (0, window))
            count += 1
            self._memory_counts[mem_key] = (count, window)
            return count <= max_requests, count

