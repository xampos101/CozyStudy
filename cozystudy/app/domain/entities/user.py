"""
User domain entity.

This entity is persistence-agnostic and contains only domain-relevant state.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime
from uuid import UUID

from cozystudy.app.domain.value_objects.email import Email


@dataclass(slots=True)
class User:
    """
    Represents an end-user of CozyStudy.

    Args:
        id: User UUID.
        email: Validated email.
        username: Public handle.
        password_hash: Hashed password (never store raw password).
        full_name: Optional display name.
        avatar_url: Optional avatar URL.
        bio: Optional short biography.
        is_active: Active flag.
        is_verified: Verification flag.
        created_at: Creation timestamp.
        updated_at: Last update timestamp.
        last_login: Last login timestamp.
    """

    id: UUID
    email: Email
    username: str
    password_hash: str
    full_name: str | None = None
    avatar_url: str | None = None
    bio: str | None = None
    is_active: bool = True
    is_verified: bool = False
    created_at: datetime | None = None
    updated_at: datetime | None = None
    last_login: datetime | None = None

    def deactivate(self) -> None:
        """
        Deactivate the user account.

        Returns:
            None
        """

        self.is_active = False

    def mark_verified(self) -> None:
        """
        Mark the user as verified.

        Returns:
            None
        """

        self.is_verified = True

