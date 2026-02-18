"""
AI API schemas.
"""

from __future__ import annotations

from datetime import datetime
from typing import Any, Literal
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


class RoomAICitation(BaseModel):
    """Citation entry for room-grounded answers."""

    source_id: UUID
    title: str
    chunk_index: int
    page_number: int | None = None
    quote: str


class RoomAIChatRequest(BaseModel):
    """Room AI chat request payload."""

    question: str = Field(min_length=1, max_length=8000)
    scope: Literal["shared", "personal"] = "personal"
    thread_id: UUID | None = None
    audio_style: Literal["overview", "podcast"] | None = None


class RoomAIPodcastSaveRequest(BaseModel):
    """Request to save a podcast artifact (backend generates MP3 from script)."""

    script: str = Field(min_length=1, max_length=12000)
    title: str | None = Field(None, max_length=200)


class RoomAIChatResponse(BaseModel):
    """Room AI chat response with citations."""

    thread_id: UUID
    scope: Literal["shared", "personal"]
    answer: str
    citations: list[RoomAICitation]
    source: Literal["notebooklm", "room_sources"] | None = None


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
    room_id: UUID | None = None
    scope: str = "personal"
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
    citations_json: list[dict[str, Any]] | None = None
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


class AIChatAttachmentsListResponse(BaseModel):
    """
    List of chat session attachments.
    """

    items: list[AIChatAttachmentPublic]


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


class RoomKnowledgeSourcePublic(BaseModel):
    """Room knowledge source payload."""

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    room_id: UUID
    owner_id: UUID
    source_type: str
    title: str
    file_path: str | None
    status: str
    chunk_count: int
    created_at: datetime


class RoomKnowledgeSourcesListResponse(BaseModel):
    """List response for room knowledge sources."""

    items: list[RoomKnowledgeSourcePublic]


class RoomAIArtifactPublic(BaseModel):
    """Room AI artifact payload."""

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    room_id: UUID
    created_by: UUID
    artifact_type: str
    title: str
    content_markdown: str | None = None
    content_json: dict[str, Any] | None = None
    audio_file_path: str | None = None
    created_at: datetime


class RoomAIArtifactsListResponse(BaseModel):
    """List response for room AI artifacts."""

    items: list[RoomAIArtifactPublic]


class NotebookLMQueryRequest(BaseModel):
    """NotebookLM query request payload."""

    question: str = Field(min_length=1, max_length=8000)


class NotebookLMCitation(BaseModel):
    """NotebookLM citation entry."""

    title: str
    quote: str


class NotebookLMQueryResponse(BaseModel):
    """NotebookLM query response payload."""

    answer: str
    raw_response: str
    citations: list[NotebookLMCitation]


class NotebookLMMindMapRequest(BaseModel):
    """NotebookLM mind-map request payload."""

    summary: str = Field(min_length=1, max_length=20000)
    highlights: list[str] = Field(default_factory=list, max_length=200)


class NotebookLMMindMapResponse(BaseModel):
    """NotebookLM mind-map response payload."""

    mind_map: str

