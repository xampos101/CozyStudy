"""
Spotify integration domain entity.

Tokens must be encrypted at rest; raw tokens should not be stored in logs.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime
from uuid import UUID


@dataclass(slots=True)
class SpotifyConnection:
    """
    Represents a user's Spotify OAuth connection.

    Args:
        id: Connection UUID.
        user_id: User UUID.
        access_token: Encrypted access token (ciphertext).
        refresh_token: Encrypted refresh token (ciphertext).
        token_expires_at: Expiration timestamp.
        spotify_user_id: Optional Spotify user id.
        spotify_username: Optional Spotify username.
        scope: Granted scopes as a string.
        created_at: Creation timestamp.
        updated_at: Update timestamp.
    """

    id: UUID
    user_id: UUID
    access_token: str
    refresh_token: str
    token_expires_at: datetime
    spotify_user_id: str | None = None
    spotify_username: str | None = None
    scope: str | None = None
    created_at: datetime | None = None
    updated_at: datetime | None = None

