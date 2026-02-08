"""
User registration use case.
"""

from __future__ import annotations

from sqlalchemy.ext.asyncio import AsyncSession

from cozystudy.app.infrastructure.database.repositories.user_repository import UserRepository
from cozystudy.app.infrastructure.security.password_handler import hash_password
from cozystudy.app.shared.exceptions import ConflictError, ValidationError


async def register_user(
    session: AsyncSession,
    *,
    email: str,
    username: str,
    password: str,
    full_name: str | None,
) -> object:
    """
    Register a new user.

    Args:
        session: Database session.
        email: Email address.
        username: Username.
        password: Raw password (will be hashed).
        full_name: Optional full name.

    Returns:
        object: Created user model (ORM instance).

    Raises:
        ConflictError: If email/username already exists.
        ValidationError: If inputs are invalid.
    """

    if len(password) < 12:
        raise ValidationError(code="password_policy", message="Password must be at least 12 characters.", http_status=400)

    repo = UserRepository(session)
    if await repo.get_by_email(email) is not None:
        raise ConflictError(code="email_exists", message="Email is already registered.", http_status=409)
    if await repo.get_by_username(username) is not None:
        raise ConflictError(code="username_exists", message="Username is already taken.", http_status=409)

    password_hash = hash_password(password)
    user = await repo.create(email=email, username=username, password_hash=password_hash, full_name=full_name)
    await session.commit()
    return user

