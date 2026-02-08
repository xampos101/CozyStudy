"""
AI chat domain entities.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime
from uuid import UUID


@dataclass(slots=True)
class AIChatSession:
    """
    Represents an AI chat session, optionally bound to a note context.

    Args:
        id: Session UUID.
        user_id: User UUID.
        note_id: Optional note UUID (context).
        title: Optional title.
        model_name: Model identifier.
        created_at: Creation timestamp.
        updated_at: Update timestamp.
        last_message_at: Last message timestamp.
    """

    id: UUID
    user_id: UUID
    note_id: UUID | None
    title: str | None = None
    model_name: str = "gpt-4"
    created_at: datetime | None = None
    updated_at: datetime | None = None
    last_message_at: datetime | None = None


@dataclass(slots=True)
class AIChatMessage:
    """
    Represents a single AI chat message.

    Args:
        id: Message UUID.
        session_id: Session UUID.
        role: 'user'|'assistant'|'system'
        content: Message content (raw).
        tokens_used: Optional token count for cost tracking.
        created_at: Creation timestamp.
    """

    id: UUID
    session_id: UUID
    role: str
    content: str
    tokens_used: int | None = None
    created_at: datetime | None = None

