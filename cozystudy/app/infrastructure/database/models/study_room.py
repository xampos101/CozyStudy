"""
Study room ORM models.
"""

from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import JSON, Boolean, DateTime, ForeignKey, Integer, String, Text, UniqueConstraint, func
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from cozystudy.app.infrastructure.database.base import Base


class StudyRoomModel(Base):
    """
    SQLAlchemy model for `study_rooms`.
    """

    __tablename__ = "study_rooms"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    description: Mapped[str | None] = mapped_column(String, nullable=True)
    owner_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    max_participants: Mapped[int] = mapped_column(Integer, nullable=False, server_default="10")
    is_public: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default="true", index=True)
    room_code: Mapped[str] = mapped_column(String(10), nullable=False, unique=True, index=True)
    current_session_type: Mapped[str] = mapped_column(String(20), nullable=False, server_default="pomodoro")
    session_start_time: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    session_duration_minutes: Mapped[int] = mapped_column(Integer, nullable=False, server_default="25")
    break_duration_minutes: Mapped[int] = mapped_column(Integer, nullable=False, server_default="5")
    background_image_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    password_hash: Mapped[str | None] = mapped_column(String(255), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())

    owner = relationship("UserModel", lazy="joined")
    members = relationship("RoomMemberModel", back_populates="room", cascade="all, delete-orphan")
    chat_messages = relationship(
        "RoomChatMessageModel",
        back_populates="room",
        cascade="all, delete-orphan",
    )
    knowledge_sources = relationship("RoomKnowledgeSourceModel", back_populates="room", cascade="all, delete-orphan")
    ai_artifacts = relationship("RoomAIArtifactModel", back_populates="room", cascade="all, delete-orphan")


class RoomMemberModel(Base):
    """
    SQLAlchemy model for `room_members`.
    """

    __tablename__ = "room_members"
    __table_args__ = (UniqueConstraint("room_id", "user_id", name="uq_room_members_room_user"),)

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    room_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("study_rooms.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    role: Mapped[str] = mapped_column(String(20), nullable=False, server_default="member")
    joined_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())
    last_active: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())
    is_online: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default="false")

    room = relationship("StudyRoomModel", back_populates="members")
    user = relationship("UserModel", lazy="joined")


class RoomKnowledgeSourceModel(Base):
    """Room-level source documents used for grounded AI."""

    __tablename__ = "room_knowledge_sources"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    room_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("study_rooms.id", ondelete="CASCADE"), nullable=False, index=True
    )
    owner_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    source_type: Mapped[str] = mapped_column(String(30), nullable=False)
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    file_path: Mapped[str | None] = mapped_column(Text, nullable=True)
    status: Mapped[str] = mapped_column(String(20), nullable=False, server_default="ready")
    chunk_count: Mapped[int] = mapped_column(Integer, nullable=False, server_default="0")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())

    room = relationship("StudyRoomModel", back_populates="knowledge_sources")
    owner = relationship("UserModel", lazy="joined")
    chunks = relationship("RoomKnowledgeChunkModel", back_populates="source", cascade="all, delete-orphan")


class RoomKnowledgeChunkModel(Base):
    """Text chunks for room knowledge retrieval."""

    __tablename__ = "room_knowledge_chunks"
    __table_args__ = (UniqueConstraint("source_id", "chunk_index", name="uq_room_knowledge_chunks_source_idx"),)

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    source_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("room_knowledge_sources.id", ondelete="CASCADE"), nullable=False, index=True
    )
    chunk_index: Mapped[int] = mapped_column(Integer, nullable=False)
    chunk_text: Mapped[str] = mapped_column(Text, nullable=False)
    page_number: Mapped[int | None] = mapped_column(Integer, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())

    source = relationship("RoomKnowledgeSourceModel", back_populates="chunks")


class RoomAIArtifactModel(Base):
    """Generated room AI artifacts (study guide/flashcards/quiz/audio)."""

    __tablename__ = "room_ai_artifacts"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    room_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("study_rooms.id", ondelete="CASCADE"), nullable=False, index=True
    )
    created_by: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    artifact_type: Mapped[str] = mapped_column(String(30), nullable=False, index=True)
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    content_markdown: Mapped[str | None] = mapped_column(Text, nullable=True)
    content_json: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    audio_file_path: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())

    room = relationship("StudyRoomModel", back_populates="ai_artifacts")
    creator = relationship("UserModel", lazy="joined")

