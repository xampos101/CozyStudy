"""
Room chat repository.
"""

from __future__ import annotations

import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from cozystudy.app.infrastructure.database.models.room_chat import RoomChatMessageModel
from cozystudy.app.infrastructure.database.models.user import UserModel


class RoomChatRepository:
    """Repository for room chat messages."""

    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def create_message(
        self,
        room_id: uuid.UUID,
        user_id: uuid.UUID,
        content: str,
    ) -> RoomChatMessageModel:
        """Create a room chat message."""
        msg = RoomChatMessageModel(
            room_id=room_id,
            user_id=user_id,
            content=content,
        )
        self._session.add(msg)
        await self._session.flush()
        return msg

    async def list_messages(
        self,
        room_id: uuid.UUID,
        limit: int = 50,
        before_id: uuid.UUID | None = None,
    ) -> list[RoomChatMessageModel]:
        """List room chat messages, oldest first. Returns last `limit` messages."""
        stmt = (
            select(RoomChatMessageModel)
            .options(selectinload(RoomChatMessageModel.user))
            .where(RoomChatMessageModel.room_id == room_id)
            .order_by(RoomChatMessageModel.created_at.desc())
            .limit(limit)
        )
        if before_id is not None:
            ts_subq = (
                select(RoomChatMessageModel.created_at)
                .where(RoomChatMessageModel.id == before_id, RoomChatMessageModel.room_id == room_id)
                .scalar_subquery()
            )
            stmt = stmt.where(RoomChatMessageModel.created_at < ts_subq)
        res = await self._session.execute(stmt)
        rows = list(res.scalars().all())
        rows.reverse()
        return rows
