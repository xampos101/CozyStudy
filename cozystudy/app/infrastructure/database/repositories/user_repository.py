"""
User repository.
"""

from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from cozystudy.app.infrastructure.database.models.user import UserModel
from cozystudy.app.infrastructure.security.data_encryption import DataEncryptionService
from cozystudy.app.shared.exceptions import AppError


class UserRepository:
    """
    Repository for user persistence.

    Args:
        session: AsyncSession instance.
    """

    def __init__(self, session: AsyncSession) -> None:
        self._session = session
        self._encryption: DataEncryptionService | None = None
        try:
            self._encryption = DataEncryptionService.from_settings()
        except AppError:
            self._encryption = None

    async def get_by_id(self, user_id: uuid.UUID) -> UserModel | None:
        """
        Fetch a user by id.

        Args:
            user_id: User UUID.

        Returns:
            UserModel | None: User if found.
        """

        res = await self._session.execute(select(UserModel).where(UserModel.id == user_id))
        return res.scalar_one_or_none()

    async def get_by_email(self, email: str) -> UserModel | None:
        """
        Fetch a user by email.

        Args:
            email: Email address.

        Returns:
            UserModel | None: User if found.
        """

        res = await self._session.execute(select(UserModel).where(UserModel.email == email))
        return res.scalar_one_or_none()

    async def get_by_username(self, username: str) -> UserModel | None:
        """
        Fetch a user by username.

        Args:
            username: Username.

        Returns:
            UserModel | None: User if found.
        """

        res = await self._session.execute(select(UserModel).where(UserModel.username == username))
        return res.scalar_one_or_none()

    async def create(
        self,
        email: str,
        username: str,
        password_hash: str,
        full_name: str | None = None,
    ) -> UserModel:
        """
        Create a new user.

        Args:
            email: Email address.
            username: Username.
            password_hash: Password hash (bcrypt).
            full_name: Optional full name.

        Returns:
            UserModel: Created user.
        """

        now = datetime.utcnow()
        email_encrypted: str | None = None
        full_name_encrypted: str | None = None
        is_personal_encrypted = False
        if self._encryption is not None:
            email_encrypted = self._encryption.encrypt_field(email, context="user:email", user_id=username)
            if full_name:
                full_name_encrypted = self._encryption.encrypt_field(full_name, context="user:full_name", user_id=username)
            is_personal_encrypted = True
        user = UserModel(
            email=email,
            email_encrypted=email_encrypted,
            username=username,
            password_hash=password_hash,
            full_name=full_name,
            full_name_encrypted=full_name_encrypted,
            is_personal_encrypted=is_personal_encrypted,
            created_at=now,
            updated_at=now,
        )
        self._session.add(user)
        await self._session.flush()
        return user

    async def update_last_login(self, user: UserModel, ts: datetime) -> None:
        """
        Update last_login timestamp for a user.

        Args:
            user: User model.
            ts: Timestamp.

        Returns:
            None
        """

        user.last_login = ts
        await self._session.flush()

