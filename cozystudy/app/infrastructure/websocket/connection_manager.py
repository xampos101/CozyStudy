"""
WebSocket connection manager for rooms.

Security notes:
- Always validate and authorize connections (room membership).
- Enforce message size limits and schema validation in handlers.
"""

from __future__ import annotations

import asyncio
import json
from collections import defaultdict
from dataclasses import dataclass
from typing import Any
from uuid import UUID

from fastapi import WebSocket

from cozystudy.app.shared.logging import get_logger


@dataclass(slots=True)
class ConnectionInfo:
    """
    Tracks a single WebSocket connection.

    Args:
        websocket: WebSocket instance.
        user_id: Connected user UUID.
    """

    websocket: WebSocket
    user_id: UUID


class ConnectionManager:
    """
    In-memory room connection manager.

    For horizontal scaling, pair this with a Redis Pub/Sub broker.
    """

    def __init__(self) -> None:
        self._log = get_logger(component="ws_manager")
        self._rooms: dict[UUID, list[ConnectionInfo]] = defaultdict(list)
        self._lock = asyncio.Lock()

    async def connect(self, room_id: UUID, websocket: WebSocket, user_id: UUID) -> None:
        """
        Accept and register a WebSocket connection.

        Args:
            room_id: Room UUID.
            websocket: WebSocket instance.
            user_id: User UUID.

        Returns:
            None
        """

        await websocket.accept()
        async with self._lock:
            self._rooms[room_id].append(ConnectionInfo(websocket=websocket, user_id=user_id))
        self._log.info("ws_connected", room_id=str(room_id), user_id=str(user_id))

    async def disconnect(self, room_id: UUID, websocket: WebSocket) -> None:
        """
        Remove a connection from a room.

        Args:
            room_id: Room UUID.
            websocket: WebSocket instance.

        Returns:
            None
        """

        async with self._lock:
            conns = self._rooms.get(room_id, [])
            self._rooms[room_id] = [c for c in conns if c.websocket is not websocket]
            if not self._rooms[room_id]:
                self._rooms.pop(room_id, None)
        self._log.info("ws_disconnected", room_id=str(room_id))

    async def get_user_id(self, room_id: UUID, websocket: WebSocket) -> UUID | None:
        """
        Resolve the user id for a websocket connection in a room.

        Args:
            room_id: Room UUID.
            websocket: WebSocket instance.

        Returns:
            UUID | None: Connected user id if found.
        """

        async with self._lock:
            conns = self._rooms.get(room_id, [])
            for conn in conns:
                if conn.websocket is websocket:
                    return conn.user_id
        return None

    async def get_connection_count(self, room_id: UUID) -> int:
        """
        Return the number of unique users currently connected to the room.

        Args:
            room_id: Room UUID.

        Returns:
            int: Count of unique user_ids with an active connection.
        """
        async with self._lock:
            conns = self._rooms.get(room_id, [])
            return len({c.user_id for c in conns})

    async def has_user(self, room_id: UUID, user_id: UUID) -> bool:
        """
        Check whether a user currently has an active websocket in a room.

        Args:
            room_id: Room UUID.
            user_id: User UUID.

        Returns:
            bool: True when user is connected to the room.
        """

        async with self._lock:
            return any(conn.user_id == user_id for conn in self._rooms.get(room_id, []))

    async def broadcast_json(self, room_id: UUID, message: dict[str, Any]) -> None:
        """
        Broadcast a JSON message to all clients in a room.

        Args:
            room_id: Room UUID.
            message: JSON-serializable dict.

        Returns:
            None
        """

        payload = json.dumps(message, ensure_ascii=False)
        await self.broadcast_text(room_id, payload)

    async def broadcast_text(self, room_id: UUID, message: str) -> None:
        """
        Broadcast a text message to all clients in a room.

        Args:
            room_id: Room UUID.
            message: Message string.

        Returns:
            None
        """

        async with self._lock:
            conns = list(self._rooms.get(room_id, []))

        if not conns:
            return

        # Best-effort send; drop failing sockets.
        to_drop: list[WebSocket] = []
        for c in conns:
            try:
                await c.websocket.send_text(message)
            except Exception:
                to_drop.append(c.websocket)

        for ws in to_drop:
            await self.disconnect(room_id, ws)

