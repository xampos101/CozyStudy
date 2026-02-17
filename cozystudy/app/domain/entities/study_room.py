"""
StudyRoom domain entity.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime
from uuid import UUID

from cozystudy.app.domain.value_objects.room_code import RoomCode


@dataclass(slots=True)
class StudyRoom:
    """
    Represents a real-time study room.

    Args:
        id: Room UUID.
        owner_id: Owner user UUID.
        name: Room name.
        description: Optional room description.
        max_participants: Maximum participants (application should enforce).
        is_public: Whether room is public.
        room_code: Join code.
        current_session_type: 'pomodoro'|'break'|'custom'|'free'
        session_start_time: Timestamp when current session started.
        session_duration_minutes: Duration of session in minutes.
        created_at: Creation timestamp.
        updated_at: Last update timestamp.
    """

    id: UUID
    owner_id: UUID
    name: str
    description: str | None
    max_participants: int
    is_public: bool
    room_code: RoomCode
    current_session_type: str = "pomodoro"
    session_start_time: datetime | None = None
    session_duration_minutes: int = 25
    background_image_url: str | None = None
    created_at: datetime | None = None
    updated_at: datetime | None = None

    def start_session(self, session_type: str, start_time: datetime, duration_minutes: int) -> None:
        """
        Start a room session (e.g., Pomodoro).

        Args:
            session_type: Session type identifier.
            start_time: UTC timestamp for session start.
            duration_minutes: Duration in minutes.

        Returns:
            None
        """

        self.current_session_type = session_type
        self.session_start_time = start_time
        self.session_duration_minutes = duration_minutes

