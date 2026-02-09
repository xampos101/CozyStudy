"""
Study room ORM models.
"""

from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, String, UniqueConstraint, func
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
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())

    owner = relationship("UserModel", lazy="joined")
    members = relationship("RoomMemberModel", back_populates="room", cascade="all, delete-orphan")
    chat_messages = relationship(
        "RoomChatMessageModel",
        back_populates="room",
        cascade="all, delete-orphan",
    )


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

