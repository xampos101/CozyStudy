"""
User login use case.
"""

from __future__ import annotations

import secrets
from datetime import datetime, timedelta, timezone

from sqlalchemy.ext.asyncio import AsyncSession

from cozystudy.app.config import get_settings
from cozystudy.app.infrastructure.database.repositories.auth_repository import AuthRepository
from cozystudy.app.infrastructure.database.repositories.user_repository import UserRepository
from cozystudy.app.infrastructure.security.jwt_handler import create_access_token
from cozystudy.app.infrastructure.security.password_handler import verify_password
from cozystudy.app.shared.exceptions import AuthError


async def login_user(
    session: AsyncSession,
    *,
    email: str,
    password: str,
    ip_address: str | None,
    user_agent: str | None,
) -> tuple[object, str, str]:
    """
    Authenticate a user and issue new tokens.

    Args:
        session: Database session.
        email: Email address.
        password: Raw password.
        ip_address: Optional client IP (for audit).
        user_agent: Optional user-agent (for audit).

    Returns:
        tuple[object, str, str]: (user_model, access_token_jwt, refresh_token_raw)

    Raises:
        AuthError: If credentials are invalid or user is inactive.
    """

    repo = UserRepository(session)
    user = await repo.get_by_email(email)
    if user is None:
        raise AuthError(code="invalid_credentials", message="Invalid email or password.", http_status=401)
    if not bool(user.is_active):
        raise AuthError(code="account_inactive", message="Account is inactive.", http_status=403)

    if not verify_password(password, user.password_hash):
        raise AuthError(code="invalid_credentials", message="Invalid email or password.", http_status=401)

    now = datetime.now(timezone.utc)
    await repo.update_last_login(user, now)

    access_token = create_access_token(user.id, now=now)

    # Refresh token is opaque (not JWT), stored hashed server-side for revocation/rotation.
    refresh_token = secrets.token_urlsafe(48)
    settings = get_settings()
    expires_at = now + timedelta(seconds=int(settings.jwt_refresh_ttl_seconds))

    auth_repo = AuthRepository(session)
    token_hash = auth_repo.hash_token(refresh_token)
    await auth_repo.store_refresh_token(
        user_id=user.id,
        token_hash=token_hash,
        expires_at=expires_at,
        ip_address=ip_address,
        user_agent=user_agent,
    )

    await session.commit()
    return user, access_token, refresh_token

