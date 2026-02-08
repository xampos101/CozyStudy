"""
Spotify connection repository.
"""

from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from cozystudy.app.infrastructure.database.models.spotify import SpotifyConnectionModel


class SpotifyRepository:
    """
    Repository for Spotify connections.

    Args:
        session: AsyncSession instance.
    """

    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def get_by_user_id(self, user_id: uuid.UUID) -> SpotifyConnectionModel | None:
        """
        Fetch a Spotify connection by user id.

        Args:
            user_id: User UUID.

        Returns:
            SpotifyConnectionModel | None: Connection if found.
        """

        res = await self._session.execute(select(SpotifyConnectionModel).where(SpotifyConnectionModel.user_id == user_id))
        return res.scalar_one_or_none()

    async def upsert_connection(
        self,
        *,
        user_id: uuid.UUID,
        access_token_enc: str,
        refresh_token_enc: str,
        token_expires_at: datetime,
        spotify_user_id: str | None,
        spotify_username: str | None,
        scope: str | None,
    ) -> SpotifyConnectionModel:
        """
        Create or update a Spotify connection for a user.

        Args:
            user_id: User UUID.
            access_token_enc: Encrypted access token.
            refresh_token_enc: Encrypted refresh token.
            token_expires_at: Expiration timestamp.
            spotify_user_id: Optional Spotify user id.
            spotify_username: Optional Spotify username.
            scope: Optional scopes string.

        Returns:
            SpotifyConnectionModel: Upserted row.
        """

        existing = await self.get_by_user_id(user_id)
        now = datetime.utcnow()
        if existing is None:
            row = SpotifyConnectionModel(
                user_id=user_id,
                access_token=access_token_enc,
                refresh_token=refresh_token_enc,
                token_expires_at=token_expires_at,
                spotify_user_id=spotify_user_id,
                spotify_username=spotify_username,
                scope=scope,
                created_at=now,
                updated_at=now,
            )
            self._session.add(row)
            await self._session.flush()
            return row

        existing.access_token = access_token_enc
        existing.refresh_token = refresh_token_enc
        existing.token_expires_at = token_expires_at
        existing.spotify_user_id = spotify_user_id
        existing.spotify_username = spotify_username
        existing.scope = scope
        existing.updated_at = now
        await self._session.flush()
        return existing

