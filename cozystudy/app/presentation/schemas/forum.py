"""
Forum API schemas.
"""

from __future__ import annotations

from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, model_validator


class ForumCommunityCreateRequest(BaseModel):
    """Create forum community payload."""

    name: str = Field(min_length=1, max_length=100)
    slug: str = Field(min_length=1, max_length=100)
    description: str | None = Field(default=None, max_length=2000)


class ForumCommunityPublic(BaseModel):
    """Forum community payload."""

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    name: str
    slug: str
    description: str | None = None
    owner_id: UUID
    created_at: datetime
    updated_at: datetime
    owner: "ForumPostAuthor | None" = None


class ForumCommunityListResponse(BaseModel):
    """Forum communities list response."""

    items: list[ForumCommunityPublic]


class ForumPostCreateRequest(BaseModel):
    """
    Create forum post payload.
    Either note_id or content must be provided (or both).
    """

    note_id: UUID | None = None
    title: str = Field(min_length=1, max_length=500)
    content: str | None = Field(default=None, max_length=1_000_000)
    excerpt: str | None = Field(default=None, max_length=2000)
    category: str = Field(default="general", max_length=50)
    community_id: UUID | None = None

    @model_validator(mode="after")
    def check_content_or_note(self) -> "ForumPostCreateRequest":
        """Validate that at least note_id or content is provided."""
        if not self.note_id and not self.content:
            raise ValueError("Either note_id or content must be provided.")
        return self


class ForumVoteRequest(BaseModel):
    """Vote payload (upvote=1, downvote=-1, remove=0)."""

    value: int = Field(ge=-1, le=1)


class ForumPostAuthor(BaseModel):
    """Author summary for forum post."""

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    username: str


class ForumPostAttachmentPublic(BaseModel):
    """Forum post attachment payload."""

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    post_id: UUID
    file_name: str
    file_path: str
    file_size: int
    mime_type: str
    uploaded_at: datetime


class ForumPostCommentPublic(BaseModel):
    """Forum post comment payload."""

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    post_id: UUID
    parent_comment_id: UUID | None = None
    author_id: UUID
    content: str
    score: int = 0
    user_vote: int = 0  # 1, -1, or 0
    created_at: datetime
    updated_at: datetime
    author: ForumPostAuthor | None = None
    attachments: list["ForumPostCommentAttachmentPublic"] = []


class ForumPostCommentAttachmentPublic(BaseModel):
    """Forum post comment attachment payload."""

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    comment_id: UUID
    file_name: str
    file_path: str
    file_size: int
    mime_type: str
    uploaded_at: datetime


class ForumPostCommentCreateRequest(BaseModel):
    """Create comment payload."""

    content: str = Field(min_length=1, max_length=5000)
    parent_comment_id: UUID | None = None


class ForumPostPublic(BaseModel):
    """
    Forum post payload (list/detail).
    """

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    note_id: UUID | None = None
    author_id: UUID
    title: str
    content: str | None = None
    excerpt: str | None
    category: str
    community_id: UUID | None = None
    community: ForumCommunityPublic | None = None
    view_count: int
    score: int = 0
    user_vote: int = 0  # 1, -1, or 0
    comment_count: int = 0
    created_at: datetime
    updated_at: datetime
    author: ForumPostAuthor | None = None
    attachments: list[ForumPostAttachmentPublic] = []
    comments: list[ForumPostCommentPublic] = []


class ForumPostListResponse(BaseModel):
    """
    Forum posts list response.
    """

    items: list[ForumPostPublic]
    total: int


class ForumCommentsListResponse(BaseModel):
    """
    Forum comments list response.
    """

    items: list[ForumPostCommentPublic]
    total: int
