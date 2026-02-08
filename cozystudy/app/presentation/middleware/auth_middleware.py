"""
Authentication helpers for FastAPI.

This module provides dependency functions rather than a true middleware,
so handlers can opt-in with Least Privilege.
"""

from __future__ import annotations

from fastapi import Depends, Request
from sqlalchemy.ext.asyncio import AsyncSession

from cozystudy.app.infrastructure.database.base import get_session
from cozystudy.app.infrastructure.database.repositories.user_repository import UserRepository
from cozystudy.app.infrastructure.security.jwt_handler import verify_access_token
from cozystudy.app.shared.exceptions import AuthError


async def get_current_user(request: Request, session: AsyncSession = Depends(get_session)):
    """
    Resolve the current authenticated user from HttpOnly cookie or Authorization header.

    Args:
        request: FastAPI request.
        session: Database session.

    Returns:
        UserModel: Current user ORM model.

    Raises:
        AuthError: If token is missing/invalid, or user is not active.
    """

    token = request.cookies.get("access_token")
    if not token:
        auth_header = request.headers.get("authorization", "")
        if auth_header.lower().startswith("bearer "):
            token = auth_header.split(" ", 1)[1].strip()

    if not token:
        raise AuthError(code="auth_required", message="Authentication required.", http_status=401)

    claims = verify_access_token(token)
    user = await UserRepository(session).get_by_id(claims.user_id)
    if user is None:
        raise AuthError(code="auth_user_missing", message="User does not exist.", http_status=401)
    if not bool(user.is_active):
        raise AuthError(code="account_inactive", message="Account is inactive.", http_status=403)
    return user

