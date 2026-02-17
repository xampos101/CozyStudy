"""
Study room API schemas.
"""

from __future__ import annotations

from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


class RoomParticipantPublic(BaseModel):
    """Public participant info in a room."""

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    username: str
    full_name: str | None = None
    is_online: bool = False


class RoomCreateRequest(BaseModel):
    """Create room payload."""

    name: str = Field(min_length=1, max_length=255)
    description: str | None = Field(default=None, max_length=500)
    max_participants: int = Field(default=10, ge=2, le=50)
    is_public: bool = True
    study_duration_minutes: int = Field(default=25, ge=1, le=180)
    break_duration_minutes: int = Field(default=5, ge=1, le=60)


class RoomJoinRequest(BaseModel):
    """Join room by code payload."""

    room_code: str = Field(min_length=6, max_length=10)


class RoomUpdateRequest(BaseModel):
    """Update room settings payload."""

    study_duration_minutes: int | None = Field(default=None, ge=1, le=180)
    break_duration_minutes: int | None = Field(default=None, ge=1, le=60)
    background_image_url: str | None = Field(default=None, max_length=500)


class RoomPublic(BaseModel):
    """Public room payload."""

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    owner_id: UUID
    name: str
    description: str | None
    max_participants: int
    is_public: bool
    room_code: str
    study_duration_minutes: int
    break_duration_minutes: int
    background_image_url: str | None = None
    created_at: datetime
    participants: list[RoomParticipantPublic] = Field(default_factory=list)


class RoomsListResponse(BaseModel):
    """List of rooms response."""

    items: list[RoomPublic]


class RoomChatMessagePublic(BaseModel):
    """Room chat message for API."""

    id: UUID
    user_id: UUID
    username: str
    content: str
    created_at: datetime


class RoomChatListResponse(BaseModel):
    """Paginated room chat messages."""

    items: list[RoomChatMessagePublic]


class RoomChatSendRequest(BaseModel):
    """Send chat message payload."""

    content: str = Field(min_length=1, max_length=2000)


class RoomPreviewPublic(BaseModel):
    """Room preview for non-members (invite/join flow)."""

    id: UUID
    name: str
    description: str | None
    is_public: bool
    room_code: str
    participant_count: int
    max_participants: int
    study_duration_minutes: int
    break_duration_minutes: int
    background_image_url: str | None = None
