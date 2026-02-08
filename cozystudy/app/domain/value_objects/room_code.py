"""
RoomCode value object.

Room codes are designed for easy sharing/typing and joining rooms.
"""

from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True, slots=True)
class RoomCode:
    """
    Validated room code.

    Args:
        value: Uppercase room code (8-10 chars).
    """

    value: str

    def __post_init__(self) -> None:
        """
        Validate room code constraints.

        Raises:
            ValueError: If room code is invalid.
        """

        if not self.value:
            raise ValueError("Room code is required.")
        v = self.value.strip()
        if v != v.upper():
            raise ValueError("Room code must be uppercase.")
        if len(v) < 6 or len(v) > 10:
            raise ValueError("Room code length must be between 6 and 10 characters.")
        if not v.isalnum():
            raise ValueError("Room code must be alphanumeric.")

