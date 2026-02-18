"""
Forum ORM models: posts, attachments, comments, likes.
"""

from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, SmallInteger, String, Text, UniqueConstraint, func
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from cozystudy.app.infrastructure.database.base import Base


class ForumPostModel(Base):
    """
    SQLAlchemy model for `forum_posts`.
    Supports both note-based (note_id set) and standalone (content set) posts.
    """

    __tablename__ = "forum_posts"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    note_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("notes.id", ondelete="CASCADE"), nullable=True, index=True
    )
    author_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    title: Mapped[str] = mapped_column(String(500), nullable=False)
    content: Mapped[str | None] = mapped_column(Text, nullable=True)
    content_encrypted: Mapped[str | None] = mapped_column(Text, nullable=True)
    is_encrypted: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default="false", index=True)
    excerpt: Mapped[str | None] = mapped_column(Text, nullable=True)
    category: Mapped[str] = mapped_column(String(50), nullable=False, server_default="general", index=True)
    community_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("forum_communities.id", ondelete="SET NULL"), nullable=True, index=True
    )
    view_count: Mapped[int] = mapped_column(Integer, nullable=False, server_default="0")
    score: Mapped[int] = mapped_column(Integer, nullable=False, server_default="0")
    comment_count: Mapped[int] = mapped_column(Integer, nullable=False, server_default="0")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())

    note = relationship("NoteModel", foreign_keys=[note_id], lazy="joined")
    author = relationship("UserModel", lazy="joined")
    community = relationship("ForumCommunityModel", back_populates="posts", lazy="joined")
    votes = relationship("ForumPostVoteModel", back_populates="post", cascade="all, delete-orphan")
    attachments = relationship("ForumPostAttachmentModel", back_populates="post", cascade="all, delete-orphan")
    comments = relationship("ForumPostCommentModel", back_populates="post", cascade="all, delete-orphan")


class ForumPostVoteModel(Base):
    """
    SQLAlchemy model for `forum_post_votes` (upvote/downvote).
    """

    __tablename__ = "forum_post_votes"
    __table_args__ = (UniqueConstraint("post_id", "user_id", name="uq_forum_post_votes_post_user"),)

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    post_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("forum_posts.id", ondelete="CASCADE"), nullable=False, index=True
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    value: Mapped[int] = mapped_column(SmallInteger, nullable=False)  # 1 or -1
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())

    post = relationship("ForumPostModel", back_populates="votes")
    user = relationship("UserModel", lazy="joined")


class ForumPostAttachmentModel(Base):
    """
    SQLAlchemy model for `forum_post_attachments`.
    """

    __tablename__ = "forum_post_attachments"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    post_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("forum_posts.id", ondelete="CASCADE"), nullable=False, index=True
    )
    file_name: Mapped[str] = mapped_column(String(255), nullable=False)
    file_path: Mapped[str] = mapped_column(Text, nullable=False)
    file_size: Mapped[int] = mapped_column(nullable=False)
    mime_type: Mapped[str] = mapped_column(String(100), nullable=False)
    uploaded_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())

    post = relationship("ForumPostModel", back_populates="attachments")


class ForumPostCommentModel(Base):
    """
    SQLAlchemy model for `forum_post_comments`.
    """

    __tablename__ = "forum_post_comments"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    post_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("forum_posts.id", ondelete="CASCADE"), nullable=False, index=True
    )
    parent_comment_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("forum_post_comments.id", ondelete="SET NULL"), nullable=True, index=True
    )
    author_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    content: Mapped[str] = mapped_column(Text, nullable=False)
    content_encrypted: Mapped[str | None] = mapped_column(Text, nullable=True)
    is_encrypted: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default="false", index=True)
    score: Mapped[int] = mapped_column(Integer, nullable=False, server_default="0")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())

    post = relationship("ForumPostModel", back_populates="comments")
    parent = relationship(
        "ForumPostCommentModel",
        remote_side="ForumPostCommentModel.id",
        back_populates="replies",
    )
    replies = relationship(
        "ForumPostCommentModel",
        back_populates="parent",
        cascade="all, delete-orphan",
    )
    author = relationship("UserModel", lazy="joined")
    votes = relationship("ForumPostCommentVoteModel", back_populates="comment", cascade="all, delete-orphan")
    attachments = relationship(
        "ForumPostCommentAttachmentModel",
        back_populates="comment",
        cascade="all, delete-orphan",
    )


class ForumPostCommentAttachmentModel(Base):
    """
    SQLAlchemy model for `forum_post_comment_attachments`.
    """

    __tablename__ = "forum_post_comment_attachments"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    comment_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("forum_post_comments.id", ondelete="CASCADE"), nullable=False, index=True
    )
    file_name: Mapped[str] = mapped_column(String(255), nullable=False)
    file_path: Mapped[str] = mapped_column(Text, nullable=False)
    file_size: Mapped[int] = mapped_column(nullable=False)
    mime_type: Mapped[str] = mapped_column(String(100), nullable=False)
    uploaded_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())

    comment = relationship("ForumPostCommentModel", back_populates="attachments")


class ForumPostCommentVoteModel(Base):
    """
    SQLAlchemy model for `forum_post_comment_votes` (upvote/downvote).
    """

    __tablename__ = "forum_post_comment_votes"
    __table_args__ = (UniqueConstraint("comment_id", "user_id", name="uq_forum_comment_votes_comment_user"),)

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    comment_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("forum_post_comments.id", ondelete="CASCADE"), nullable=False, index=True
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    value: Mapped[int] = mapped_column(SmallInteger, nullable=False)  # 1 or -1
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())

    comment = relationship("ForumPostCommentModel", back_populates="votes")
    user = relationship("UserModel", lazy="joined")
