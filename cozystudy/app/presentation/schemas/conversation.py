"""
Conversation and message API schemas.
"""

from __future__ import annotations

from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field

from cozystudy.app.presentation.schemas.friend import UserSummary


class ConversationParticipantPublic(BaseModel):
    """Participant in a conversation with user summary and role."""

    model_config = ConfigDict(from_attributes=True)

    user_id: UUID
    role: str  # member | creator
    user: UserSummary | None = None


class ConversationCreateRequest(BaseModel):
    """Create conversation: DM or group."""

    type: str = Field(..., pattern="^(dm|group)$")
    other_user_id: UUID | None = None  # for dm
    name: str | None = Field(default=None, max_length=255)  # for group
    participant_user_ids: list[UUID] = Field(default_factory=list)  # for group (friends to add)


class ConversationUpdateRequest(BaseModel):
    """Update group name and/or image (creator only)."""

    name: str | None = Field(default=None, max_length=255)
    image_url: str | None = Field(default=None, max_length=500)


class ConversationPublic(BaseModel):
    """Public conversation with participants and optional last message."""

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    type: str
    name: str | None = None
    image_url: str | None = None
    created_at: datetime
    updated_at: datetime
    participants: list[ConversationParticipantPublic] = []
    creator_id: UUID | None = None
    last_message: "MessagePublic | None" = None


class ConversationListResponse(BaseModel):
    """List of conversations with last message preview."""

    items: list[ConversationPublic]


class MessagePublic(BaseModel):
    """Public message in a conversation."""

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    conversation_id: UUID
    sender_id: UUID
    content: str
    created_at: datetime
    sender: UserSummary | None = None


class MessageCreateRequest(BaseModel):
    """Send a message."""

    content: str = Field(min_length=1, max_length=10_000)


class MessageListResponse(BaseModel):
    """Paginated messages."""

    items: list[MessagePublic]


class AddParticipantRequest(BaseModel):
    """Add a participant to a group (creator only)."""

    user_id: UUID


ConversationPublic.model_rebuild()
