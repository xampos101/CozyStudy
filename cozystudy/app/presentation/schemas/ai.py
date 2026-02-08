"""
AI API schemas.
"""

from __future__ import annotations

from uuid import UUID

from pydantic import BaseModel, Field


class AIChatRequest(BaseModel):
    """
    AI chat request payload.
    """

    prompt: str = Field(min_length=1, max_length=8000)
    note_id: UUID | None = None
    chat_session_id: UUID | None = None


class AIChatResponse(BaseModel):
    """
    AI chat response payload.
    """

    chat_session_id: UUID
    response: str

