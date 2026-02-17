"""
Note ORM models.
"""

from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import Boolean, DateTime, ForeignKey, String, Text, func
from sqlalchemy.dialects.postgresql import ARRAY, UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from cozystudy.app.infrastructure.database.base import Base


class NoteModel(Base):
    """
    SQLAlchemy model for `notes`.
    """

    __tablename__ = "notes"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    title: Mapped[str] = mapped_column(String(500), nullable=False)
    content: Mapped[str] = mapped_column(Text, nullable=False)
    title_encrypted: Mapped[str | None] = mapped_column(Text, nullable=True)
    content_encrypted: Mapped[str | None] = mapped_column(Text, nullable=True)
    is_encrypted: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default="false", index=True)
    content_type: Mapped[str] = mapped_column(String(50), nullable=False, server_default="markdown")
    tags: Mapped[list[str] | None] = mapped_column(ARRAY(Text), nullable=True)
    is_public: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default="false", index=True)
    is_shared_to_forum: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default="false", index=True)
    forum_post_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), ForeignKey("forum_posts.id", ondelete="SET NULL"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())
    last_accessed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())

    user = relationship("UserModel", lazy="joined")
    attachments = relationship("NoteAttachmentModel", back_populates="note", cascade="all, delete-orphan")
    forum_post = relationship("ForumPostModel", foreign_keys=[forum_post_id], lazy="joined")


class NoteAttachmentModel(Base):
    """
    SQLAlchemy model for `note_attachments`.
    """

    __tablename__ = "note_attachments"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    note_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("notes.id", ondelete="CASCADE"), nullable=False, index=True)
    file_name: Mapped[str] = mapped_column(String(255), nullable=False)
    file_path: Mapped[str] = mapped_column(Text, nullable=False)
    file_size: Mapped[int] = mapped_column(nullable=False)
    mime_type: Mapped[str] = mapped_column(String(100), nullable=False)
    uploaded_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())
    
    # RAG fields for PDF indexing
    is_indexed: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default="false", index=True)
    vector_index_path: Mapped[str | None] = mapped_column(Text, nullable=True)
    text_chunk_count: Mapped[int | None] = mapped_column(nullable=True)
    index_error: Mapped[str | None] = mapped_column(Text, nullable=True)

    note = relationship("NoteModel", back_populates="attachments")

