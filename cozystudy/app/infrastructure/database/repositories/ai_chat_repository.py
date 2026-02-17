"""
AI chat repository.
"""

from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from cozystudy.app.infrastructure.database.models.ai_chat import AIChatAttachmentModel, AIChatMessageModel, AIChatSessionModel
from cozystudy.app.infrastructure.security.data_encryption import DataEncryptionService
from cozystudy.app.shared.exceptions import AppError


class AIChatRepository:
    """
    Repository for AI chat sessions and messages.

    Args:
        session: AsyncSession instance.
    """

    def __init__(self, session: AsyncSession) -> None:
        self._session = session
        self._encryption: DataEncryptionService | None = None
        try:
            self._encryption = DataEncryptionService.from_settings()
        except AppError:
            self._encryption = None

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

    async def create_session(
        self,
        *,
        user_id: uuid.UUID,
        note_id: uuid.UUID | None,
        title: str | None,
        model_name: str,
        room_id: uuid.UUID | None = None,
        scope: str = "personal",
    ) -> AIChatSessionModel:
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
        s = AIChatSessionModel(
            user_id=user_id,
            room_id=room_id,
            scope=scope,
            note_id=note_id,
            title=title,
            model_name=model_name,
            created_at=now,
            updated_at=now,
            last_message_at=now,
        )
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
        citations_json: list[dict] | None = None,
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

        session_row = await self.get_session(session_id)
        owner_id = str(session_row.user_id) if session_row is not None else ""
        m = AIChatMessageModel(
            session_id=session_id,
            role=role,
            content=content,
            citations_json=citations_json,
            content_encrypted=(
                self._encryption.encrypt_field(content, context="ai_chat:content", user_id=owner_id)
                if self._encryption is not None and owner_id
                else None
            ),
            is_encrypted=self._encryption is not None and bool(owner_id),
            tokens_used=tokens_used,
        )
        self._session.add(m)
        await self._session.flush()
        if session_row is not None:
            session_row.last_message_at = datetime.utcnow()
            session_row.updated_at = datetime.utcnow()
            await self._session.flush()
        return m

    async def get_room_session(self, session_id: uuid.UUID, room_id: uuid.UUID) -> AIChatSessionModel | None:
        """Fetch a room-scoped chat session by id."""
        res = await self._session.execute(
            select(AIChatSessionModel).where(AIChatSessionModel.id == session_id, AIChatSessionModel.room_id == room_id)
        )
        return res.scalar_one_or_none()

    async def list_room_sessions(
        self,
        *,
        room_id: uuid.UUID,
        user_id: uuid.UUID,
        scope: str,
        limit: int = 50,
        offset: int = 0,
    ) -> list[AIChatSessionModel]:
        """List room sessions for shared/personal scope visibility."""
        stmt = (
            select(AIChatSessionModel)
            .where(AIChatSessionModel.room_id == room_id, AIChatSessionModel.scope == scope)
            .order_by(AIChatSessionModel.last_message_at.desc())
            .limit(limit)
            .offset(offset)
        )
        if scope == "personal":
            stmt = stmt.where(AIChatSessionModel.user_id == user_id)
        res = await self._session.execute(stmt)
        return list(res.scalars().all())

    async def list_sessions_by_user(
        self,
        user_id: uuid.UUID,
        limit: int = 50,
        offset: int = 0,
    ) -> list[AIChatSessionModel]:
        """
        List chat sessions for a user, ordered by last_message_at desc.

        Args:
            user_id: User UUID.
            limit: Maximum number of sessions to return.
            offset: Offset for pagination.

        Returns:
            list[AIChatSessionModel]: List of sessions.
        """
        res = await self._session.execute(
            select(AIChatSessionModel)
            .where(AIChatSessionModel.user_id == user_id)
            .order_by(AIChatSessionModel.last_message_at.desc())
            .limit(limit)
            .offset(offset)
        )
        return list(res.scalars().all())

    async def list_messages_by_session(
        self,
        session_id: uuid.UUID,
        limit: int = 100,
        offset: int = 0,
    ) -> list[AIChatMessageModel]:
        """
        List messages for a session, ordered by created_at asc.

        Args:
            session_id: Session UUID.
            limit: Maximum number of messages to return.
            offset: Offset for pagination.

        Returns:
            list[AIChatMessageModel]: List of messages.
        """
        res = await self._session.execute(
            select(AIChatMessageModel)
            .where(AIChatMessageModel.session_id == session_id)
            .order_by(AIChatMessageModel.created_at.asc())
            .limit(limit)
            .offset(offset)
        )
        return list(res.scalars().all())

    async def delete_session(self, session_id: uuid.UUID) -> int:
        """
        Delete a chat session (cascades to messages and attachments).

        Args:
            session_id: Session UUID.

        Returns:
            int: Number of rows deleted (should be 1 if found).
        """
        res = await self._session.execute(
            delete(AIChatSessionModel).where(AIChatSessionModel.id == session_id)
        )
        return int(res.rowcount or 0)

    async def add_attachment(
        self,
        session_id: uuid.UUID,
        file_name: str,
        file_path: str,
        file_size: int,
        mime_type: str,
    ) -> AIChatAttachmentModel:
        """
        Add an attachment to a chat session.

        Args:
            session_id: Session UUID.
            file_name: Original file name.
            file_path: Storage path.
            file_size: Size in bytes.
            mime_type: MIME type.

        Returns:
            AIChatAttachmentModel: Created attachment record.
        """
        attachment = AIChatAttachmentModel(
            session_id=session_id,
            file_name=file_name,
            file_path=file_path,
            file_size=file_size,
            mime_type=mime_type,
        )
        self._session.add(attachment)
        await self._session.flush()
        return attachment

    async def get_attachment_by_id(self, attachment_id: uuid.UUID) -> AIChatAttachmentModel | None:
        """
        Fetch an attachment by ID.

        Args:
            attachment_id: Attachment UUID.

        Returns:
            AIChatAttachmentModel | None: Attachment if found.
        """
        res = await self._session.execute(
            select(AIChatAttachmentModel).where(AIChatAttachmentModel.id == attachment_id)
        )
        return res.scalar_one_or_none()

    async def list_attachments_by_session(self, session_id: uuid.UUID) -> list[AIChatAttachmentModel]:
        """
        List all attachments for a session.

        Args:
            session_id: Session UUID.

        Returns:
            list[AIChatAttachmentModel]: List of attachments.
        """
        res = await self._session.execute(
            select(AIChatAttachmentModel)
            .where(AIChatAttachmentModel.session_id == session_id)
            .order_by(AIChatAttachmentModel.uploaded_at.desc())
        )
        return list(res.scalars().all())

    async def list_indexed_attachments(self, session_id: uuid.UUID) -> list[AIChatAttachmentModel]:
        """
        List successfully indexed PDF attachments for a session.

        Args:
            session_id: Session UUID.

        Returns:
            list[AIChatAttachmentModel]: List of indexed attachments.
        """
        res = await self._session.execute(
            select(AIChatAttachmentModel)
            .where(
                AIChatAttachmentModel.session_id == session_id,
                AIChatAttachmentModel.mime_type == "application/pdf",
                AIChatAttachmentModel.is_indexed == True,  # noqa: E712
            )
            .order_by(AIChatAttachmentModel.uploaded_at.desc())
        )
        return list(res.scalars().all())

    async def update_attachment_index_status(
        self,
        attachment_id: uuid.UUID,
        is_indexed: bool,
        vector_index_path: str | None = None,
        text_chunk_count: int | None = None,
        index_error: str | None = None,
    ) -> AIChatAttachmentModel | None:
        """
        Update RAG indexing status for an attachment.

        Args:
            attachment_id: Attachment UUID.
            is_indexed: Whether indexing succeeded.
            vector_index_path: Path to FAISS index file.
            text_chunk_count: Number of text chunks extracted.
            index_error: Error message if indexing failed.

        Returns:
            AIChatAttachmentModel | None: Updated attachment if found.
        """
        attachment = await self.get_attachment_by_id(attachment_id)
        if not attachment:
            return None

        attachment.is_indexed = is_indexed
        attachment.vector_index_path = vector_index_path
        attachment.text_chunk_count = text_chunk_count
        attachment.index_error = index_error
        await self._session.flush()
        return attachment

