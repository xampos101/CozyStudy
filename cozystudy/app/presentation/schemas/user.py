"""
User API schemas.
"""

from __future__ import annotations

from datetime import datetime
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
    is_active: bool
    is_verified: bool
    created_at: datetime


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

