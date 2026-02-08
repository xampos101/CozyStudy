"""
AI chat repository.
"""

from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from cozystudy.app.infrastructure.database.models.ai_chat import AIChatMessageModel, AIChatSessionModel


class AIChatRepository:
    """
    Repository for AI chat sessions and messages.

    Args:
        session: AsyncSession instance.
    """

    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def get_session(self, session_id: uuid.UUID) -> AIChatSessionModel | None:
        """
        Fetch a chat session by id.

        Args:
            session_id: Session UUID.

        Returns:
            AIChatSessionModel | None: Session if found.
        """

        res = await self._session.execute(select(AIChatSessionModel).where(AIChatSessionModel.id == session_id))
        return res.scalar_one_or_none()

    async def create_session(self, *, user_id: uuid.UUID, note_id: uuid.UUID | None, title: str | None, model_name: str) -> AIChatSessionModel:
        """
        Create a chat session.

        Args:
            user_id: User UUID.
            note_id: Optional note UUID.
            title: Optional title.
            model_name: Model name.

        Returns:
            AIChatSessionModel: Created session.
        """

        now = datetime.utcnow()
        s = AIChatSessionModel(user_id=user_id, note_id=note_id, title=title, model_name=model_name, created_at=now, updated_at=now, last_message_at=now)
        self._session.add(s)
        await self._session.flush()
        return s

    async def add_message(
        self,
        *,
        session_id: uuid.UUID,
        role: str,
        content: str,
        tokens_used: int | None,
    ) -> AIChatMessageModel:
        """
        Add a message to a session.

        Args:
            session_id: Session UUID.
            role: Role.
            content: Content.
            tokens_used: Optional token count.

        Returns:
            AIChatMessageModel: Created message.
        """

        m = AIChatMessageModel(session_id=session_id, role=role, content=content, tokens_used=tokens_used)
        self._session.add(m)
        await self._session.flush()
        return m

