"""
Conversation and message repository.
"""

from __future__ import annotations

import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from cozystudy.app.infrastructure.database.models.conversation import (
    ConversationModel,
    ConversationParticipantModel,
    MessageModel,
)


class ConversationRepository:
    """
    Repository for conversations, participants, and messages.
    """

    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def create_dm(self, user_id_1: uuid.UUID, user_id_2: uuid.UUID) -> ConversationModel:
        """Create a new DM between two users (caller should use get_or_create_dm to avoid duplicates)."""
        conv = ConversationModel(type="dm", name=None, image_url=None)
        self._session.add(conv)
        await self._session.flush()
        self._session.add(ConversationParticipantModel(conversation_id=conv.id, user_id=user_id_1, role="creator"))
        self._session.add(ConversationParticipantModel(conversation_id=conv.id, user_id=user_id_2, role="member"))
        await self._session.flush()
        await self._session.refresh(conv)
        return conv

    async def get_or_create_dm(self, user_id_1: uuid.UUID, user_id_2: uuid.UUID) -> ConversationModel:
        """Get existing DM or create new one."""
        # Find DM where both are participants
        stmt = (
            select(ConversationModel)
            .join(ConversationParticipantModel, ConversationParticipantModel.conversation_id == ConversationModel.id)
            .where(ConversationModel.type == "dm")
        )
        result = await self._session.execute(stmt)
        convs = result.scalars().unique().all()
        for c in convs:
            part_stmt = select(ConversationParticipantModel).where(ConversationParticipantModel.conversation_id == c.id)
            pres = await self._session.execute(part_stmt)
            users = {p.user_id for p in pres.scalars().all()}
            if users == {user_id_1, user_id_2}:
                return c
        return await self.create_dm(user_id_1, user_id_2)

    async def create_group(
        self, creator_id: uuid.UUID, name: str, participant_user_ids: list[uuid.UUID]
    ) -> ConversationModel:
        """Create a group conversation. Creator is added with role=creator; participants with role=member."""
        conv = ConversationModel(type="group", name=name or "Group", image_url=None)
        self._session.add(conv)
        await self._session.flush()
        self._session.add(ConversationParticipantModel(conversation_id=conv.id, user_id=creator_id, role="creator"))
        for uid in participant_user_ids:
            if uid != creator_id:
                self._session.add(ConversationParticipantModel(conversation_id=conv.id, user_id=uid, role="member"))
        await self._session.flush()
        await self._session.refresh(conv)
        return conv

    async def get_by_id(self, conversation_id: uuid.UUID, load_participants: bool = True) -> ConversationModel | None:
        """Get conversation by id. Optionally load participants with user."""
        stmt = select(ConversationModel).where(ConversationModel.id == conversation_id)
        if load_participants:
            stmt = stmt.options(selectinload(ConversationModel.participants).selectinload(ConversationParticipantModel.user))
        result = await self._session.execute(stmt)
        return result.scalar_one_or_none()

    async def is_participant(self, conversation_id: uuid.UUID, user_id: uuid.UUID) -> bool:
        """Check if user is a participant."""
        stmt = select(ConversationParticipantModel).where(
            ConversationParticipantModel.conversation_id == conversation_id,
            ConversationParticipantModel.user_id == user_id,
        )
        result = await self._session.execute(stmt)
        return result.scalar_one_or_none() is not None

    async def is_creator(self, conversation_id: uuid.UUID, user_id: uuid.UUID) -> bool:
        """Check if user is the creator of the conversation."""
        stmt = select(ConversationParticipantModel).where(
            ConversationParticipantModel.conversation_id == conversation_id,
            ConversationParticipantModel.user_id == user_id,
            ConversationParticipantModel.role == "creator",
        )
        result = await self._session.execute(stmt)
        return result.scalar_one_or_none() is not None

    async def list_for_user(self, user_id: uuid.UUID) -> list[ConversationModel]:
        """List conversations the user participates in, with participants and last message order."""
        stmt = (
            select(ConversationModel)
            .join(ConversationParticipantModel, ConversationParticipantModel.conversation_id == ConversationModel.id)
            .where(ConversationParticipantModel.user_id == user_id)
            .options(selectinload(ConversationModel.participants).selectinload(ConversationParticipantModel.user))
            .order_by(ConversationModel.updated_at.desc())
        )
        result = await self._session.execute(stmt)
        return list(result.scalars().unique().all())

    async def update_conversation(
        self, conversation_id: uuid.UUID, name: str | None = None, image_url: str | None = None
    ) -> ConversationModel | None:
        """Update conversation name and/or image_url (group only). Returns updated or None."""
        conv = await self.get_by_id(conversation_id, load_participants=False)
        if conv is None:
            return None
        if name is not None:
            conv.name = name
        if image_url is not None:
            conv.image_url = image_url
        await self._session.flush()
        await self._session.refresh(conv)
        return conv

    async def add_participant(self, conversation_id: uuid.UUID, user_id: uuid.UUID) -> bool:
        """Add a participant. Returns True if added. Caller must check creator and friend."""
        existing = await self._session.execute(
            select(ConversationParticipantModel).where(
                ConversationParticipantModel.conversation_id == conversation_id,
                ConversationParticipantModel.user_id == user_id,
            )
        )
        if existing.scalar_one_or_none() is not None:
            return False
        self._session.add(ConversationParticipantModel(conversation_id=conversation_id, user_id=user_id, role="member"))
        await self._session.flush()
        return True

    async def remove_participant(self, conversation_id: uuid.UUID, user_id: uuid.UUID) -> bool:
        """Remove a participant. Creator can remove others; any can leave (remove self). Returns True if removed."""
        stmt = select(ConversationParticipantModel).where(
            ConversationParticipantModel.conversation_id == conversation_id,
            ConversationParticipantModel.user_id == user_id,
        )
        result = await self._session.execute(stmt)
        row = result.scalar_one_or_none()
        if row is None:
            return False
        await self._session.delete(row)
        await self._session.flush()
        return True

    async def add_message(self, conversation_id: uuid.UUID, sender_id: uuid.UUID, content: str) -> MessageModel:
        """Add a message. Caller must verify sender is participant."""
        msg = MessageModel(conversation_id=conversation_id, sender_id=sender_id, content=content)
        self._session.add(msg)
        await self._session.flush()
        # Update conversation updated_at
        conv = await self.get_by_id(conversation_id, load_participants=False)
        if conv:
            conv.updated_at = msg.created_at
            await self._session.flush()
        await self._session.refresh(msg)
        if msg.sender:
            await self._session.refresh(msg.sender)
        return msg

    async def list_messages(
        self, conversation_id: uuid.UUID, limit: int = 50, before_id: uuid.UUID | None = None
    ) -> list[MessageModel]:
        """List messages in conversation, newest first. If before_id given, return older than that."""
        stmt = (
            select(MessageModel)
            .where(MessageModel.conversation_id == conversation_id)
            .options(selectinload(MessageModel.sender))
            .order_by(MessageModel.created_at.desc())
            .limit(limit)
        )
        if before_id is not None:
            sub = select(MessageModel.created_at).where(MessageModel.id == before_id).scalar_subquery()
            stmt = stmt.where(MessageModel.created_at < sub)
        result = await self._session.execute(stmt)
        msgs = list(result.scalars().unique().all())
        msgs.reverse()
        return msgs

    async def get_last_message(self, conversation_id: uuid.UUID) -> MessageModel | None:
        """Get the most recent message in a conversation (for list preview)."""
        stmt = (
            select(MessageModel)
            .where(MessageModel.conversation_id == conversation_id)
            .options(selectinload(MessageModel.sender))
            .order_by(MessageModel.created_at.desc())
            .limit(1)
        )
        result = await self._session.execute(stmt)
        return result.scalar_one_or_none()