"""
Refresh token rotation use case.
"""

from __future__ import annotations

import secrets
from datetime import datetime, timedelta, timezone

from sqlalchemy.ext.asyncio import AsyncSession

from cozystudy.app.config import get_settings
from cozystudy.app.infrastructure.database.repositories.auth_repository import AuthRepository
from cozystudy.app.infrastructure.security.jwt_handler import create_access_token
from cozystudy.app.shared.exceptions import AuthError


async def rotate_refresh_token(
    session: AsyncSession,
    *,
    refresh_token_raw: str,
    ip_address: str | None,
    user_agent: str | None,
) -> tuple[str, str]:
    """
    Rotate a refresh token and return a new access token + refresh token.

    Args:
        session: Database session.
        refresh_token_raw: Refresh token from HttpOnly cookie.
        ip_address: Optional client IP (for audit).
        user_agent: Optional user-agent (for audit).

    Returns:
        tuple[str, str]: (new_access_token_jwt, new_refresh_token_raw)

    Raises:
        AuthError: If refresh token is missing/invalid/revoked/expired.
    """

    if not refresh_token_raw:
        raise AuthError(code="refresh_missing", message="Refresh token is missing.", http_status=401)

    auth_repo = AuthRepository(session)
    token_hash = auth_repo.hash_token(refresh_token_raw)
    row = await auth_repo.get_refresh_token_by_hash(token_hash)
    if row is None:
        raise AuthError(code="refresh_invalid", message="Refresh token is invalid.", http_status=401)
    if row.revoked_at is not None:
        raise AuthError(code="refresh_revoked", message="Refresh token is revoked.", http_status=401)

    now = datetime.now(timezone.utc)
    if row.expires_at < now:
        raise AuthError(code="refresh_expired", message="Refresh token expired.", http_status=401)

    # Revoke old token (rotation).
    await auth_repo.revoke_refresh_token(row)

    new_refresh_token = secrets.token_urlsafe(48)
    settings = get_settings()
    expires_at = now + timedelta(seconds=int(settings.jwt_refresh_ttl_seconds))
    await auth_repo.store_refresh_token(
        user_id=row.user_id,
        token_hash=auth_repo.hash_token(new_refresh_token),
        expires_at=expires_at,
        ip_address=ip_address,
        user_agent=user_agent,
    )

    access_token = create_access_token(row.user_id, now=now)
    await session.commit()
    return access_token, new_refresh_token

