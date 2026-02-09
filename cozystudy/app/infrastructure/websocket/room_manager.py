"""
Room manager for WebSocket rooms, with optional Redis Pub/Sub.

If REDIS_URL is configured, events are published to Redis so multiple API
instances can broadcast to connected clients across processes.
"""

from __future__ import annotations

import asyncio
import json
from collections.abc import Awaitable, Callable
from typing import Any
from uuid import UUID

from redis.asyncio import Redis

from cozystudy.app.config import get_settings
from cozystudy.app.infrastructure.websocket.connection_manager import ConnectionManager
from cozystudy.app.shared.logging import get_logger


class RoomManager:
    """
    Coordinates room broadcasts with optional Redis Pub/Sub.
    """

    def __init__(self) -> None:
        self._log = get_logger(component="ws_room_manager")
        self._conn_mgr = ConnectionManager()
        self._redis: Redis | None = None
        self._listener_tasks: dict[UUID, asyncio.Task[None]] = {}
        self._lock = asyncio.Lock()
        self._last_pomodoro: dict[UUID, dict[str, Any]] = {}
        self._pomodoro_paused: dict[UUID, bool] = {}

        settings = get_settings()
        if settings.redis_url:
            self._redis = Redis.from_url(str(settings.redis_url), decode_responses=True)

    @property
    def connections(self) -> ConnectionManager:
        """
        Access the underlying in-memory connection manager.

        Returns:
            ConnectionManager: Connection manager instance.
        """

        return self._conn_mgr

    def _channel(self, room_id: UUID) -> str:
        return f"room:{room_id}"

    async def _ensure_listener(self, room_id: UUID) -> None:
        if self._redis is None:
            return
        async with self._lock:
            if room_id in self._listener_tasks:
                return
            self._listener_tasks[room_id] = asyncio.create_task(self._listen_room(room_id))

    async def _listen_room(self, room_id: UUID) -> None:
        """
        Listen to Redis room channel and broadcast to local connections.

        Args:
            room_id: Room UUID.

        Returns:
            None
        """

        assert self._redis is not None
        pubsub = self._redis.pubsub()
        channel = self._channel(room_id)
        await pubsub.subscribe(channel)
        self._log.info("redis_subscribed", room_id=str(room_id), channel=channel)

        try:
            async for msg in pubsub.listen():
                if msg is None:
                    continue
                if msg.get("type") != "message":
                    continue
                data = msg.get("data")
                if not isinstance(data, str):
                    continue
                try:
                    payload = json.loads(data)
                except Exception:
                    continue
                await self._conn_mgr.broadcast_json(room_id, payload)
        finally:
            try:
                await pubsub.unsubscribe(channel)
            finally:
                await pubsub.close()

    async def broadcast(self, room_id: UUID, message: dict[str, Any]) -> None:
        """
        Broadcast a message to a room.

        Args:
            room_id: Room UUID.
            message: JSON-serializable message.

        Returns:
            None
        """

        # Always broadcast to local connections.
        await self._conn_mgr.broadcast_json(room_id, message)

        # If Redis configured, publish so other instances can broadcast too.
        if self._redis is not None:
            try:
                await self._redis.publish(self._channel(room_id), json.dumps(message, ensure_ascii=False))
            except Exception:
                self._log.warning("redis_publish_failed", room_id=str(room_id))

    async def on_connect(self, room_id: UUID) -> None:
        """
        Hook called when a new connection is established for a room.

        Args:
            room_id: Room UUID.

        Returns:
            None
        """

        await self._ensure_listener(room_id)

    def set_pomodoro_state(self, room_id: UUID, payload: dict[str, Any], *, paused: bool = False) -> None:
        """
        Cache the last pomodoro state for new joiners.

        Args:
            room_id: Room UUID.
            payload: Pomodoro payload to broadcast.
            paused: Whether the timer is currently paused.

        Returns:
            None
        """

        self._last_pomodoro[room_id] = payload
        self._pomodoro_paused[room_id] = paused

    def clear_pomodoro_state(self, room_id: UUID) -> None:
        """
        Clear cached pomodoro state for a room.

        Args:
            room_id: Room UUID.

        Returns:
            None
        """

        self._last_pomodoro.pop(room_id, None)
        self._pomodoro_paused.pop(room_id, None)

    def get_pomodoro_state(self, room_id: UUID) -> tuple[dict[str, Any] | None, bool]:
        """
        Get cached pomodoro state for a room.

        Args:
            room_id: Room UUID.

        Returns:
            tuple: (payload, paused)
        """

        return self._last_pomodoro.get(room_id), self._pomodoro_paused.get(room_id, False)


room_manager = RoomManager()

