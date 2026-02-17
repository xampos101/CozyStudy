"""
WebSocket endpoints for real-time study rooms.

Endpoint:
    /api/v1/ws/rooms/{room_id}
"""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Literal
from uuid import UUID

from fastapi import APIRouter, WebSocket, WebSocketDisconnect
from pydantic import BaseModel, Field

from cozystudy.app.infrastructure.database.base import SESSIONMAKER
from cozystudy.app.infrastructure.database.repositories.room_chat_repository import RoomChatRepository
from cozystudy.app.infrastructure.database.repositories.room_repository import RoomRepository
from cozystudy.app.infrastructure.database.repositories.user_repository import UserRepository
from cozystudy.app.infrastructure.security.input_sanitizer import InputSanitizer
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

    type: Literal[
        "chat_message",
        "pomodoro_start",
        "pomodoro_reset",
        "pomodoro_pause",
        "presence_ping",
        "voice_join",
        "voice_leave",
        "voice_mute_user",
        "webrtc_offer",
        "webrtc_answer",
        "webrtc_ice",
        "ai_shared_message",
        "ai_shared_typing",
        "ai_shared_citations",
    ]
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
        # Cookie is not sent on cross-origin WebSocket (e.g. frontend :3000, backend :8000); allow query fallback.
        token = websocket.cookies.get("access_token") or websocket.query_params.get("access_token")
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

        last_pomodoro, paused = room_manager.get_pomodoro_state(room_id)
        if last_pomodoro:
            await websocket.send_json({"type": "pomodoro_start", "payload": last_pomodoro})
            if paused:
                await websocket.send_json({"type": "pomodoro_pause", "payload": {"user_id": str(user_id)}})

        while True:
            data = await websocket.receive_json()
            msg = WSMessage.model_validate(data)

            # Basic safety: keep payload small; enforce in production with max_size + stricter schemas.
            if len(str(msg.payload)) > 10000:
                await websocket.close(code=1009)  # message too big
                return

            if msg.type == "chat_message":
                payload = {"user_id": str(user_id)}
                content = msg.payload.get("content")
                if isinstance(content, str) and 1 <= len(content) <= 2000:
                    safe_content = InputSanitizer.sanitize_markdown(content)
                    async with SESSIONMAKER() as session:
                        chat_repo = RoomChatRepository(session)
                        user_repo = UserRepository(session)
                        user = await user_repo.get_by_id(user_id)
                        username = user.username if user else "unknown"
                        chat_msg = await chat_repo.create_message(room_id, user_id, safe_content)
                        await session.commit()
                        payload["id"] = str(chat_msg.id)
                        payload["username"] = username
                        payload["content"] = safe_content
                        payload["created_at"] = chat_msg.created_at.isoformat()
                    await room_manager.broadcast(room_id, {"type": msg.type, "payload": payload})
                else:
                    _log.warning("ws_chat_invalid", room_id=str(room_id), user_id=str(user_id))
            elif msg.type == "pomodoro_start":
                duration = msg.payload.get("duration_minutes")
                session_type = msg.payload.get("session_type")
                client_started_at_raw = msg.payload.get("started_at")
                if (
                    isinstance(duration, (int, float))
                    and duration > 0
                    and isinstance(session_type, str)
                    and session_type in {"pomodoro", "short_break", "long_break"}
                ):
                    started_at_dt = datetime.now(timezone.utc)
                    if isinstance(client_started_at_raw, str):
                        try:
                            normalized_started_at = client_started_at_raw.replace("Z", "+00:00")
                            parsed_started_at = datetime.fromisoformat(normalized_started_at)
                            if parsed_started_at.tzinfo is None:
                                parsed_started_at = parsed_started_at.replace(tzinfo=timezone.utc)
                            started_at_dt = parsed_started_at.astimezone(timezone.utc)
                        except ValueError:
                            _log.warning(
                                "ws_pomodoro_invalid_started_at",
                                room_id=str(room_id),
                                user_id=str(user_id),
                            )
                    started_at = started_at_dt.isoformat()
                    payload = {
                        "duration_minutes": float(duration),
                        "started_at": started_at,
                        "session_type": session_type,
                        "user_id": str(user_id),
                    }
                    room_manager.set_pomodoro_state(room_id, payload, paused=False)
                    await room_manager.broadcast(room_id, {"type": msg.type, "payload": payload})
                else:
                    _log.warning("ws_pomodoro_invalid", room_id=str(room_id), user_id=str(user_id))
            elif msg.type == "pomodoro_pause":
                payload = {"user_id": str(user_id)}
                last_payload, _paused = room_manager.get_pomodoro_state(room_id)
                if last_payload:
                    room_manager.set_pomodoro_state(room_id, last_payload, paused=True)
                await room_manager.broadcast(room_id, {"type": msg.type, "payload": payload})
            elif msg.type == "pomodoro_reset":
                room_manager.clear_pomodoro_state(room_id)
                await room_manager.broadcast(room_id, {"type": msg.type, "payload": {"user_id": str(user_id)}})
            elif msg.type == "voice_mute_user":
                target_user_id = msg.payload.get("target_user_id")
                if not isinstance(target_user_id, str):
                    _log.warning("ws_voice_mute_invalid_target", room_id=str(room_id), user_id=str(user_id))
                    continue
                async with SESSIONMAKER() as session:
                    room = await RoomRepository(session).get_by_id(room_id)
                    if room is None or room.owner_id != user_id:
                        _log.warning("ws_voice_mute_forbidden", room_id=str(room_id), user_id=str(user_id))
                        continue
                await room_manager.broadcast(
                    room_id,
                    {
                        "type": msg.type,
                        "payload": {"user_id": str(user_id), "target_user_id": target_user_id},
                    },
                )
            elif msg.type in {"webrtc_offer", "webrtc_answer", "webrtc_ice"}:
                target_user_id_raw = msg.payload.get("target_user_id")
                if not isinstance(target_user_id_raw, str):
                    _log.warning("ws_webrtc_invalid_target", room_id=str(room_id), user_id=str(user_id))
                    continue
                try:
                    target_user_id = UUID(target_user_id_raw)
                except ValueError:
                    _log.warning("ws_webrtc_invalid_target_uuid", room_id=str(room_id), user_id=str(user_id))
                    continue
                target_online = await room_manager.connections.has_user(room_id, target_user_id)
                if not target_online:
                    _log.warning(
                        "ws_webrtc_target_offline",
                        room_id=str(room_id),
                        user_id=str(user_id),
                        target_user_id=target_user_id_raw,
                    )
                    continue
                payload = {**msg.payload, "user_id": str(user_id)}
                await room_manager.broadcast(room_id, {"type": msg.type, "payload": payload})
            elif msg.type in {"ai_shared_message", "ai_shared_typing", "ai_shared_citations"}:
                payload = {**msg.payload, "user_id": str(user_id)}
                await room_manager.broadcast(room_id, {"type": msg.type, "payload": payload})
            else:
                payload = {**msg.payload, "user_id": str(user_id)}
                await room_manager.broadcast(room_id, {"type": msg.type, "payload": payload})
    except WebSocketDisconnect:
        disconnected_user_id = await room_manager.connections.get_user_id(room_id, websocket)
        if disconnected_user_id is not None:
            await room_manager.broadcast(
                room_id,
                {"type": "presence", "payload": {"user_id": str(disconnected_user_id), "status": "left"}},
            )
        await room_manager.connections.disconnect(room_id, websocket)
        _log.info("ws_disconnect", room_id=str(room_id))
    except Exception:
        # Do not leak internal errors over WS.
        _log.exception("ws_error", room_id=str(room_id))
        try:
            disconnected_user_id = await room_manager.connections.get_user_id(room_id, websocket)
            if disconnected_user_id is not None:
                await room_manager.broadcast(
                    room_id,
                    {"type": "presence", "payload": {"user_id": str(disconnected_user_id), "status": "left"}},
                )
            await room_manager.connections.disconnect(room_id, websocket)
        finally:
            await websocket.close(code=1011)

