"""
In-memory presence store for online user IDs.

Used by GET /friends to show online/offline. For horizontal scaling, replace with Redis.
"""

from __future__ import annotations

import asyncio
from uuid import UUID


class PresenceStore:
    """Thread-safe set of online user IDs."""

    def __init__(self) -> None:
        self._online: set[UUID] = set()
        self._lock = asyncio.Lock()

    async def add(self, user_id: UUID) -> None:
        async with self._lock:
            self._online.add(user_id)

    async def remove(self, user_id: UUID) -> None:
        async with self._lock:
            self._online.discard(user_id)

    def is_online(self, user_id: UUID) -> bool:
        return user_id in self._online

    def online_ids(self) -> set[UUID]:
        """Return a copy of online user IDs (no lock for read-only)."""
        return set(self._online)


# Singleton used by WebSocket and friends API
presence_store = PresenceStore()
