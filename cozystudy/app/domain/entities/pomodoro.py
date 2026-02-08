"""
Pomodoro domain entities.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime
from uuid import UUID


@dataclass(slots=True)
class PomodoroSession:
    """
    Represents a Pomodoro session for a user (and optionally a room).

    Args:
        id: Session UUID.
        user_id: User UUID.
        room_id: Optional room UUID.
        duration_minutes: Session duration minutes.
        session_type: 'pomodoro'|'short_break'|'long_break'
        started_at: Start timestamp.
        completed_at: Completion timestamp.
        is_completed: Completion flag.
        notes: Optional user notes.
    """

    id: UUID
    user_id: UUID
    room_id: UUID | None
    duration_minutes: int
    session_type: str
    started_at: datetime
    completed_at: datetime | None = None
    is_completed: bool = False
    notes: str | None = None

    def complete(self, completed_at: datetime) -> None:
        """
        Mark the session completed.

        Args:
            completed_at: Completion timestamp.

        Returns:
            None
        """

        self.is_completed = True
        self.completed_at = completed_at

