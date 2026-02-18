"""
WebSocket endpoint for global presence (online status).

Endpoint: /api/v1/ws/presence
On connect: add user_id to presence store. On disconnect: remove.
"""

from __future__ import annotations

from uuid import UUID

from fastapi import APIRouter, WebSocket

from cozystudy.app.infrastructure.security.jwt_handler import verify_access_token
from cozystudy.app.infrastructure.websocket.presence_store import presence_store
from cozystudy.app.shared.logging import get_logger


router = APIRouter(prefix="/ws", tags=["websocket"])
_log = get_logger(component="ws_presence")


@router.websocket("/presence")
async def ws_presence(websocket: WebSocket) -> None:
    """
    Lightweight presence WebSocket. Authenticated user is marked online while connected.
    """
    await websocket.accept()
    user_id: UUID | None = None
    try:
        token = websocket.cookies.get("access_token") or websocket.query_params.get("access_token")
        if not token:
            await websocket.close(code=1008)
            return
        claims = verify_access_token(token)
        user_id = claims.user_id
        await presence_store.add(user_id)
        _log.info("presence_connected", user_id=str(user_id))
        # Keep connection open until client disconnects
        while True:
            await websocket.receive_text()
    except Exception:
        pass
    finally:
        if user_id is not None:
            await presence_store.remove(user_id)
            _log.info("presence_disconnected", user_id=str(user_id))
