"""
Authentication repository (refresh tokens, rate limits).
"""

from __future__ import annotations

import hashlib
import hmac
import uuid
from datetime import datetime, timedelta, timezone

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from cozystudy.app.infrastructure.database.models.auth import RateLimitModel, RefreshTokenModel, UserConsentModel


class AuthRepository:
    """
    Repository for auth-related persistence.

    Args:
        session: AsyncSession instance.
    """

    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    @staticmethod
    def hash_token(token: str) -> str:
        """
        Hash a refresh token for storage.

        Args:
            token: Raw refresh token.

        Returns:
            str: Hex digest.
        """

        return hashlib.sha256(token.encode("utf-8")).hexdigest()

    @staticmethod
    def constant_time_equals(a: str, b: str) -> bool:
        """
        Constant-time string comparison.

        Args:
            a: First string.
            b: Second string.

        Returns:
            bool: True if equal.
        """

        return hmac.compare_digest(a, b)

    async def store_refresh_token(
        self,
        user_id: uuid.UUID,
        token_hash: str,
        expires_at: datetime,
        ip_address: str | None,
        user_agent: str | None,
    ) -> RefreshTokenModel:
        """
        Store a hashed refresh token.

        Args:
            user_id: User UUID.
            token_hash: Hash of refresh token.
            expires_at: Expiration timestamp.
            ip_address: Optional IP address.
            user_agent: Optional user agent.

        Returns:
            RefreshTokenModel: Stored row.
        """

        row = RefreshTokenModel(
            user_id=user_id,
            token_hash=token_hash,
            expires_at=expires_at,
            ip_address=ip_address,
            user_agent=user_agent,
        )
        self._session.add(row)
        await self._session.flush()
        return row

    async def get_refresh_token_by_hash(self, token_hash: str) -> RefreshTokenModel | None:
        """
        Fetch a refresh token row by hash.

        Args:
            token_hash: Token hash.

        Returns:
            RefreshTokenModel | None: Row if found.
        """

        res = await self._session.execute(select(RefreshTokenModel).where(RefreshTokenModel.token_hash == token_hash))
        return res.scalar_one_or_none()

    async def revoke_refresh_token(self, row: RefreshTokenModel) -> None:
        """
        Revoke a refresh token row.

        Args:
            row: RefreshTokenModel row.

        Returns:
            None
        """

        row.revoked_at = datetime.now(timezone.utc)
        await self._session.flush()

    async def cleanup_expired_refresh_tokens(self, now: datetime | None = None) -> int:
        """
        Delete expired refresh token rows.

        Args:
            now: Current timestamp (UTC). If None, uses now().

        Returns:
            int: Number of deleted rows.
        """

        now = now or datetime.now(timezone.utc)
        res = await self._session.execute(delete(RefreshTokenModel).where(RefreshTokenModel.expires_at < now))
        return int(res.rowcount or 0)

    async def increment_rate_limit(
        self,
        user_id: uuid.UUID,
        endpoint: str,
        window_seconds: int,
        max_requests: int,
        now: datetime | None = None,
    ) -> tuple[bool, int, datetime]:
        """
        Increment a per-user rate limit counter in DB (simple fixed window).

        Args:
            user_id: User UUID.
            endpoint: Logical endpoint key (e.g., 'ai_chat').
            window_seconds: Window size.
            max_requests: Maximum allowed per window.
            now: Current timestamp (UTC). If None, uses now().

        Returns:
            tuple[bool, int, datetime]: (allowed, current_count, window_start)
        """

        now = now or datetime.now(timezone.utc)
        window_start = now - timedelta(seconds=(now.timestamp() % window_seconds))

        res = await self._session.execute(
            select(RateLimitModel).where(
                RateLimitModel.user_id == user_id,
                RateLimitModel.endpoint == endpoint,
                RateLimitModel.window_start == window_start,
            )
        )
        row = res.scalar_one_or_none()
        if row is None:
            row = RateLimitModel(user_id=user_id, endpoint=endpoint, window_start=window_start, request_count=1)
            self._session.add(row)
            await self._session.flush()
            return True, 1, window_start

        row.request_count = int(row.request_count) + 1
        await self._session.flush()
        allowed = row.request_count <= max_requests
        return allowed, int(row.request_count), window_start

    async def upsert_user_consent(
        self,
        *,
        user_id: uuid.UUID,
        consent_type: str,
        version: str,
        granted: bool,
        ip_address: str | None,
    ) -> UserConsentModel:
        """
        Upsert a consent record for a user/version/type tuple.
        """
        existing = await self._session.execute(
            select(UserConsentModel).where(
                UserConsentModel.user_id == user_id,
                UserConsentModel.consent_type == consent_type,
                UserConsentModel.version == version,
            )
        )
        row = existing.scalar_one_or_none()
        if row is None:
            row = UserConsentModel(
                user_id=user_id,
                consent_type=consent_type,
                version=version,
                granted=granted,
                ip_address=ip_address,
            )
            self._session.add(row)
            await self._session.flush()
            return row
        row.granted = granted
        row.ip_address = ip_address
        row.granted_at = datetime.now(timezone.utc)
        await self._session.flush()
        return row

    async def list_user_consents(self, user_id: uuid.UUID) -> list[UserConsentModel]:
        """
        List consent records for a user.
        """
        res = await self._session.execute(
            select(UserConsentModel)
            .where(UserConsentModel.user_id == user_id)
            .order_by(UserConsentModel.granted_at.desc())
        )
        return list(res.scalars().all())

