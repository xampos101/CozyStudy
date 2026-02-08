"""
WebSocket endpoints for real-time study rooms.

Endpoint:
    /api/v1/ws/rooms/{room_id}
"""

from __future__ import annotations

from typing import Any, Literal
from uuid import UUID

from fastapi import APIRouter, WebSocket, WebSocketDisconnect
from pydantic import BaseModel, Field

from cozystudy.app.infrastructure.database.base import SESSIONMAKER
from cozystudy.app.infrastructure.database.repositories.room_repository import RoomRepository
from cozystudy.app.infrastructure.security.jwt_handler import verify_access_token
from cozystudy.app.infrastructure.websocket.room_manager import room_manager
from cozystudy.app.shared.logging import get_logger


router = APIRouter(prefix="/ws", tags=["websocket"])
_log = get_logger(component="ws_rooms")


class WSMessage(BaseModel):
    """
    WebSocket message envelope.

    Args:
        type: Event type.
        payload: Event payload.
    """

    type: Literal["chat_message", "pomodoro_start", "presence_ping"]
    payload: dict[str, Any] = Field(default_factory=dict)


@router.websocket("/rooms/{room_id}")
async def ws_room(websocket: WebSocket, room_id: UUID) -> None:
    """
    Real-time room WebSocket handler.

    Auth:
        Uses `access_token` cookie (HttpOnly JWT).

    Args:
        websocket: WebSocket connection.
        room_id: Room UUID.

    Returns:
        None
    """

    try:
        token = websocket.cookies.get("access_token")
        if not token:
            await websocket.close(code=1008)
            return

        claims = verify_access_token(token)
        user_id = claims.user_id

        async with SESSIONMAKER() as session:
            is_member = await RoomRepository(session).is_member(room_id, user_id)
            if not is_member:
                await websocket.close(code=1008)
                return

        await room_manager.connections.connect(room_id, websocket, user_id)
        await room_manager.on_connect(room_id)
        await room_manager.broadcast(room_id, {"type": "presence", "payload": {"user_id": str(user_id), "status": "joined"}})

        while True:
            data = await websocket.receive_json()
            msg = WSMessage.model_validate(data)

            # Basic safety: keep payload small; enforce in production with max_size + stricter schemas.
            if len(str(msg.payload)) > 10000:
                await websocket.close(code=1009)  # message too big
                return

            await room_manager.broadcast(room_id, {"type": msg.type, "payload": {**msg.payload, "user_id": str(user_id)}})
    except WebSocketDisconnect:
        await room_manager.connections.disconnect(room_id, websocket)
        _log.info("ws_disconnect", room_id=str(room_id))
    except Exception:
        # Do not leak internal errors over WS.
        try:
            await room_manager.connections.disconnect(room_id, websocket)
        finally:
            await websocket.close(code=1011)

