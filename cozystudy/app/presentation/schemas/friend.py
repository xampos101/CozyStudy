"""
Friend request and friend list schemas.
"""

from __future__ import annotations

from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


class UserSummary(BaseModel):
    """Minimal user info for friend/request display."""

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    username: str
    full_name: str | None = None
    avatar_url: str | None = None


class FriendRequestCreateRequest(BaseModel):
    """Payload for sending a friend request."""

    receiver_id: UUID


class FriendRequestPublic(BaseModel):
    """Public friend request with sender/receiver summary."""

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    sender_id: UUID
    receiver_id: UUID
    status: str
    created_at: datetime
    sender: UserSummary | None = None
    receiver: UserSummary | None = None


class FriendPublic(BaseModel):
    """Friend entry with optional online status."""

    user: UserSummary
    online: bool = False


class FriendListResponse(BaseModel):
    """List of friends with online status."""

    items: list[FriendPublic]


class FriendRequestListResponse(BaseModel):
    """List of friend requests."""

    items: list[FriendRequestPublic]
