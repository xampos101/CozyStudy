"""
Note domain entity.

Notes are user-generated content; rendering/sanitization belongs to application/infrastructure layers.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime
from uuid import UUID


@dataclass(slots=True)
class Note:
    """
    Represents a personal note and optionally a shared NotesHUB post.

    Args:
        id: Note UUID.
        user_id: Owner user UUID.
        title: Note title.
        content: Raw note content (markdown/plain).
        content_type: Content type identifier.
        tags: Optional list of tags.
        is_public: Public visibility flag.
        is_shared_to_forum: NotesHUB sharing flag.
        forum_post_id: Optional linked forum post UUID.
        created_at: Creation timestamp.
        updated_at: Update timestamp.
        last_accessed_at: Last accessed timestamp.
    """

    id: UUID
    user_id: UUID
    title: str
    content: str
    content_type: str = "markdown"
    tags: list[str] | None = None
    is_public: bool = False
    is_shared_to_forum: bool = False
    forum_post_id: UUID | None = None
    created_at: datetime | None = None
    updated_at: datetime | None = None
    last_accessed_at: datetime | None = None

    def share_to_forum(self, forum_post_id: UUID) -> None:
        """
        Mark note as shared to NotesHUB.

        Args:
            forum_post_id: Created forum post UUID.

        Returns:
            None
        """

        self.is_shared_to_forum = True
        self.forum_post_id = forum_post_id

