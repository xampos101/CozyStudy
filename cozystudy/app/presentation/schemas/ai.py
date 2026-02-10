"""
AI API schemas.
"""

from __future__ import annotations

from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


class AIChatRequest(BaseModel):
    """
    AI chat request payload.
    """

    prompt: str = Field(min_length=1, max_length=8000)
    note_id: UUID | None = None
    chat_session_id: UUID | None = None
    room_id: UUID | None = None
    auto_save_note: bool = False
    action: Literal["chat", "summarize", "roadmap", "create_todos"] | None = None


class AIChatResponse(BaseModel):
    """
    AI chat response payload.
    """

    chat_session_id: UUID
    response: str
    note_id: UUID | None = None


class AIChatSessionPublic(BaseModel):
    """
    Chat session public payload.
    """

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    user_id: UUID
    note_id: UUID | None
    title: str | None
    model_name: str
    created_at: datetime
    updated_at: datetime
    last_message_at: datetime


class AIChatMessagePublic(BaseModel):
    """
    Chat message public payload.
    """

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    session_id: UUID
    role: str
    content: str
    tokens_used: int | None
    created_at: datetime


class AIChatAttachmentPublic(BaseModel):
    """
    Chat attachment public payload.
    """

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    session_id: UUID
    file_name: str
    file_path: str
    file_size: int
    mime_type: str
    uploaded_at: datetime
    
    # RAG fields
    is_indexed: bool = False
    text_chunk_count: int | None = None
    index_error: str | None = None


class AIChatSessionsListResponse(BaseModel):
    """
    List of chat sessions.
    """

    items: list[AIChatSessionPublic]


class AIChatMessagesListResponse(BaseModel):
    """
    List of chat messages.
    """

    items: list[AIChatMessagePublic]

