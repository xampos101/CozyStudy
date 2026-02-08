"""
Forum (NotesHUB) ORM models.
"""

from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, Integer, String, Text, UniqueConstraint, func
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from cozystudy.app.infrastructure.database.base import Base


class ForumPostModel(Base):
    """
    SQLAlchemy model for `forum_posts`.
    """

    __tablename__ = "forum_posts"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    note_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("notes.id", ondelete="CASCADE"), nullable=False, index=True)
    author_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    title: Mapped[str] = mapped_column(String(500), nullable=False)
    excerpt: Mapped[str | None] = mapped_column(Text, nullable=True)
    category: Mapped[str] = mapped_column(String(50), nullable=False, server_default="general", index=True)
    view_count: Mapped[int] = mapped_column(Integer, nullable=False, server_default="0")
    like_count: Mapped[int] = mapped_column(Integer, nullable=False, server_default="0")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())

    note = relationship("NoteModel", lazy="joined")
    author = relationship("UserModel", lazy="joined")
    likes = relationship("ForumPostLikeModel", back_populates="post", cascade="all, delete-orphan")


class ForumPostLikeModel(Base):
    """
    SQLAlchemy model for `forum_post_likes`.
    """

    __tablename__ = "forum_post_likes"
    __table_args__ = (UniqueConstraint("post_id", "user_id", name="uq_forum_post_likes_post_user"),)

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    post_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("forum_posts.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())

    post = relationship("ForumPostModel", back_populates="likes")
    user = relationship("UserModel", lazy="joined")

