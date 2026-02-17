"""
Todo API schemas.
"""

from __future__ import annotations

from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


class TodoCreateRequest(BaseModel):
    """Create todo payload."""

    title: str = Field(min_length=1, max_length=255)
    description: str | None = Field(default=None, max_length=2000)
    room_id: UUID | None = None
    priority: int = Field(default=0, ge=0, le=2)


class TodoUpdateRequest(BaseModel):
    """Update todo payload."""

    title: str | None = Field(default=None, min_length=1, max_length=255)
    description: str | None = Field(default=None, max_length=2000)
    priority: int | None = Field(default=None, ge=0, le=2)


class TodoPublic(BaseModel):
    """Public todo payload."""

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    user_id: UUID
    room_id: UUID | None
    title: str
    description: str | None
    is_completed: bool
    priority: int
    due_date: datetime | None
    created_at: datetime
    updated_at: datetime
    completed_at: datetime | None


class TodosListResponse(BaseModel):
    """List of todos response."""

    items: list[TodoPublic]
