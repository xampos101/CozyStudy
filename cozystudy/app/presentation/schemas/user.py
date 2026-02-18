"""
User API schemas.
"""

from __future__ import annotations

from datetime import datetime
from typing import Literal
from typing import Any
from uuid import UUID

from pydantic import BaseModel, ConfigDict, EmailStr, Field


class UserPublic(BaseModel):
    """
    Public user payload.
    """

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    email: EmailStr
    username: str = Field(min_length=3, max_length=50)
    full_name: str | None = None
    avatar_url: str | None = None
    bio: str | None = None
    is_active: bool
    is_verified: bool
    created_at: datetime


class UserProfileUpdateRequest(BaseModel):
    """Patch payload for editable profile fields."""

    full_name: str | None = Field(default=None, max_length=255)
    bio: str | None = Field(default=None, max_length=500)


class UserPomodoroCompleteRequest(BaseModel):
    """Payload used when a user completes one pomodoro work session."""

    started_at: datetime
    duration_minutes: int = Field(default=25, ge=1, le=180)
    session_type: Literal["pomodoro"] = "pomodoro"
    room_id: UUID | None = None


class UserStatsPublic(BaseModel):
    """Streak and progression stats for the authenticated user."""

    current_streak: int = Field(default=0, ge=0)
    longest_streak: int = Field(default=0, ge=0)
    total_completed_pomodoros: int = Field(default=0, ge=0)
    pet_stage: str


class UserSearchResult(BaseModel):
    """Minimal user info for search (no email)."""

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    username: str
    avatar_url: str | None = None


class UserConsentUpsertRequest(BaseModel):
    """Payload for creating/updating a consent record."""

    consent_type: str = Field(min_length=1, max_length=50)
    version: str = Field(min_length=1, max_length=20)
    granted: bool


class UserConsentPublic(BaseModel):
    """Public payload for consent records."""

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    user_id: UUID
    consent_type: str
    version: str
    granted: bool
    granted_at: datetime
    ip_address: str | None = None


class UserConsentsListResponse(BaseModel):
    """List response for user consents."""

    items: list[UserConsentPublic]


class UserDataExportResponse(BaseModel):
    """GDPR export payload wrapper."""

    data: dict[str, Any]

