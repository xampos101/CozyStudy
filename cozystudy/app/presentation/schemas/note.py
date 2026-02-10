"""
Note API schemas.
"""

from __future__ import annotations

from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


class NoteCreateRequest(BaseModel):
    """
    Create note payload.
    """

    title: str = Field(min_length=1, max_length=500)
    content: str = Field(min_length=1, max_length=1_000_000)
    content_type: str = Field(default="markdown", max_length=50)
    tags: list[str] | None = None
    is_public: bool = False


class NoteUpdateRequest(BaseModel):
    """
    Update note payload.
    """

    title: str = Field(min_length=1, max_length=500)
    content: str = Field(min_length=1, max_length=1_000_000)
    tags: list[str] | None = None


class NoteAttachmentPublic(BaseModel):
    """
    Note attachment payload.
    """

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    file_name: str
    file_path: str
    file_size: int
    mime_type: str
    uploaded_at: datetime
    
    # RAG fields for PDF indexing
    is_indexed: bool = False
    text_chunk_count: int | None = None
    index_error: str | None = None


class NotePublic(BaseModel):
    """
    Note payload.
    """

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    user_id: UUID
    title: str
    content: str
    content_type: str
    tags: list[str] | None
    is_public: bool
    is_shared_to_forum: bool
    forum_post_id: UUID | None
    created_at: datetime
    updated_at: datetime


class NotesListResponse(BaseModel):
    """
    List notes response.
    """

    items: list[NotePublic]

