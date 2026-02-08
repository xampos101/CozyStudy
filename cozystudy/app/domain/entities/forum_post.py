"""
NotesHUB forum domain entities.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime
from uuid import UUID


@dataclass(slots=True)
class ForumPost:
    """
    Represents a forum post that wraps a shared note.

    Args:
        id: Post UUID.
        note_id: Note UUID.
        author_id: Author user UUID.
        title: Post title.
        excerpt: Optional excerpt.
        category: Category identifier.
        view_count: View count.
        like_count: Like count.
        created_at: Creation timestamp.
        updated_at: Update timestamp.
    """

    id: UUID
    note_id: UUID
    author_id: UUID
    title: str
    excerpt: str | None = None
    category: str = "general"
    view_count: int = 0
    like_count: int = 0
    created_at: datetime | None = None
    updated_at: datetime | None = None

