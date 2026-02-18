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


_UNSET = object()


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

    async def search_by_username(
        self, q: str, *, exclude_user_id: uuid.UUID | None = None, limit: int = 20
    ) -> list[UserModel]:
        """
        Search users by username (ILIKE). Excludes a user id if given.

        Args:
            q: Search term (min 1 char).
            exclude_user_id: User to exclude (e.g. current user).
            limit: Max results.

        Returns:
            list[UserModel]: Matching users.
        """
        if not q or not q.strip():
            return []
        term = f"%{q.strip()}%"
        stmt = select(UserModel).where(UserModel.username.ilike(term), UserModel.is_active.is_(True))
        if exclude_user_id is not None:
            stmt = stmt.where(UserModel.id != exclude_user_id)
        stmt = stmt.order_by(UserModel.username).limit(limit)
        res = await self._session.execute(stmt)
        return list(res.scalars().unique().all())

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

    async def update_profile(
        self,
        user: UserModel,
        *,
        full_name: str | None | object = _UNSET,
        bio: str | None | object = _UNSET,
        avatar_url: str | None | object = _UNSET,
    ) -> UserModel:
        """
        Update editable profile fields for a user.

        Args:
            user: Target user model.
            full_name: Updated full name (None clears). Ignored when unset.
            bio: Updated biography (None clears). Ignored when unset.
            avatar_url: Updated avatar path/url (None clears). Ignored when unset.

        Returns:
            UserModel: Updated user model.
        """
        if full_name is not _UNSET:
            user.full_name = full_name if isinstance(full_name, str) and full_name.strip() else None
            if self._encryption is not None:
                if user.full_name:
                    user.full_name_encrypted = self._encryption.encrypt_field(
                        user.full_name, context="user:full_name", user_id=user.username
                    )
                else:
                    user.full_name_encrypted = None
        if bio is not _UNSET:
            user.bio = bio if isinstance(bio, str) and bio.strip() else None
        if avatar_url is not _UNSET:
            user.avatar_url = avatar_url if isinstance(avatar_url, str) and avatar_url.strip() else None
        user.updated_at = datetime.utcnow()
        await self._session.flush()
        return user

