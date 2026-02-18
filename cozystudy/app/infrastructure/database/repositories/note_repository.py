"""
Note repository (notes + attachments + NotesHUB sharing).
"""

from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from cozystudy.app.infrastructure.database.models.forum_post import ForumPostModel
from cozystudy.app.infrastructure.database.models.note import NoteAttachmentModel, NoteModel
from cozystudy.app.infrastructure.security.data_encryption import DataEncryptionService
from cozystudy.app.shared.exceptions import AppError


class NoteRepository:
    """
    Repository for note persistence.

    Args:
        session: AsyncSession instance.
    """

    def __init__(self, session: AsyncSession) -> None:
        self._session = session
        self._encryption: DataEncryptionService | None = None
        try:
            self._encryption = DataEncryptionService.from_settings()
        except AppError:
            # Keep compatibility for environments that have not configured field encryption yet.
            self._encryption = None

    async def get_by_id(self, note_id: uuid.UUID) -> NoteModel | None:
        """
        Fetch a note by id.

        Args:
            note_id: Note UUID.

        Returns:
            NoteModel | None: Note if found.
        """

        res = await self._session.execute(select(NoteModel).where(NoteModel.id == note_id))
        return res.scalar_one_or_none()

    async def list_by_user(self, user_id: uuid.UUID, limit: int = 50, offset: int = 0) -> list[NoteModel]:
        """
        List notes for a user.

        Args:
            user_id: User UUID.
            limit: Max results.
            offset: Offset.

        Returns:
            list[NoteModel]: Notes.
        """

        res = await self._session.execute(
            select(NoteModel)
            .where(NoteModel.user_id == user_id)
            .order_by(NoteModel.updated_at.desc())
            .limit(limit)
            .offset(offset)
        )
        return list(res.scalars().all())

    async def create(
        self,
        user_id: uuid.UUID,
        title: str,
        content: str,
        content_type: str = "markdown",
        tags: list[str] | None = None,
        is_public: bool = False,
    ) -> NoteModel:
        """
        Create a note.

        Args:
            user_id: Owner user UUID.
            title: Title.
            content: Content.
            content_type: Content type identifier.
            tags: Optional tags.
            is_public: Public flag.

        Returns:
            NoteModel: Created note.
        """

        now = datetime.utcnow()
        title_encrypted: str | None = None
        content_encrypted: str | None = None
        is_encrypted = False
        if self._encryption is not None:
            title_encrypted = self._encryption.encrypt_field(title, context="note:title", user_id=str(user_id))
            content_encrypted = self._encryption.encrypt_field(content, context="note:content", user_id=str(user_id))
            is_encrypted = True
        note = NoteModel(
            user_id=user_id,
            title=title,
            content=content,
            title_encrypted=title_encrypted,
            content_encrypted=content_encrypted,
            is_encrypted=is_encrypted,
            content_type=content_type,
            tags=tags,
            is_public=is_public,
            created_at=now,
            updated_at=now,
            last_accessed_at=now,
        )
        self._session.add(note)
        await self._session.flush()
        return note

    async def update_content(self, note: NoteModel, title: str, content: str, tags: list[str] | None) -> NoteModel:
        """
        Update note content fields.

        Args:
            note: Existing note.
            title: New title.
            content: New content.
            tags: New tags.

        Returns:
            NoteModel: Updated note.
        """

        note.title = title
        note.content = content
        if self._encryption is not None:
            note.title_encrypted = self._encryption.encrypt_field(title, context="note:title", user_id=str(note.user_id))
            note.content_encrypted = self._encryption.encrypt_field(content, context="note:content", user_id=str(note.user_id))
            note.is_encrypted = True
        note.tags = tags
        note.updated_at = datetime.utcnow()
        await self._session.flush()
        return note

    async def delete(self, note: NoteModel) -> None:
        """
        Delete a note.

        Args:
            note: Existing note model.

        Returns:
            None
        """
        await self._session.delete(note)
        await self._session.flush()

    async def add_attachment(
        self,
        note_id: uuid.UUID,
        file_name: str,
        file_path: str,
        file_size: int,
        mime_type: str,
    ) -> NoteAttachmentModel:
        """
        Add an attachment to a note.

        Args:
            note_id: Note UUID.
            file_name: Original file name.
            file_path: Storage path.
            file_size: Size in bytes.
            mime_type: MIME type.

        Returns:
            NoteAttachmentModel: Created attachment record.
        """

        attachment = NoteAttachmentModel(
            note_id=note_id,
            file_name=file_name,
            file_path=file_path,
            file_size=file_size,
            mime_type=mime_type,
        )
        self._session.add(attachment)
        await self._session.flush()
        return attachment

    async def share_to_forum(
        self,
        note: NoteModel,
        author_id: uuid.UUID,
        title: str,
        excerpt: str | None,
        category: str = "general",
        community_id: uuid.UUID | None = None,
    ) -> ForumPostModel:
        """
        Create a NotesHUB forum post linked to a note.

        Args:
            note: Note model to share.
            author_id: Author user UUID.
            title: Forum post title.
            excerpt: Optional excerpt.
            category: Category.
            community_id: Optional community UUID.

        Returns:
            ForumPostModel: Created forum post.
        """

        now = datetime.utcnow()
        post = ForumPostModel(
            note_id=note.id,
            author_id=author_id,
            title=title,
            excerpt=excerpt,
            category=category,
            community_id=community_id,
            created_at=now,
            updated_at=now,
        )
        self._session.add(post)
        await self._session.flush()

        note.is_shared_to_forum = True
        note.forum_post_id = post.id
        note.updated_at = now
        await self._session.flush()
        return post

    async def get_attachment_by_id(self, attachment_id: uuid.UUID) -> NoteAttachmentModel | None:
        """
        Fetch a note attachment by its ID.

        Args:
            attachment_id: Attachment UUID.

        Returns:
            NoteAttachmentModel | None: Attachment if found.
        """
        res = await self._session.execute(
            select(NoteAttachmentModel).where(NoteAttachmentModel.id == attachment_id)
        )
        return res.scalar_one_or_none()

    async def list_attachments_by_note(self, note_id: uuid.UUID) -> list[NoteAttachmentModel]:
        """
        List all attachments for a note.

        Args:
            note_id: Note UUID.

        Returns:
            list[NoteAttachmentModel]: List of attachments.
        """
        res = await self._session.execute(
            select(NoteAttachmentModel)
            .where(NoteAttachmentModel.note_id == note_id)
            .order_by(NoteAttachmentModel.uploaded_at.desc())
        )
        return list(res.scalars().all())

    async def list_indexed_pdf_attachments(self, note_id: uuid.UUID) -> list[NoteAttachmentModel]:
        """
        List all successfully indexed PDF attachments for a note.

        Args:
            note_id: Note UUID.

        Returns:
            list[NoteAttachmentModel]: List of indexed PDF attachments.
        """
        res = await self._session.execute(
            select(NoteAttachmentModel)
            .where(
                NoteAttachmentModel.note_id == note_id,
                NoteAttachmentModel.mime_type == "application/pdf",
                NoteAttachmentModel.is_indexed == True,  # noqa: E712
            )
            .order_by(NoteAttachmentModel.uploaded_at.desc())
        )
        return list(res.scalars().all())

    async def update_attachment_index_status(
        self,
        attachment_id: uuid.UUID,
        is_indexed: bool,
        vector_index_path: str | None = None,
        text_chunk_count: int | None = None,
        index_error: str | None = None,
    ) -> NoteAttachmentModel | None:
        """
        Update RAG indexing status for an attachment.

        Args:
            attachment_id: Attachment UUID.
            is_indexed: Whether indexing succeeded.
            vector_index_path: Path to FAISS index file.
            text_chunk_count: Number of text chunks extracted.
            index_error: Error message if indexing failed.

        Returns:
            NoteAttachmentModel | None: Updated attachment if found.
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


