"""
Repository base class for SQLAlchemy.

Security notes:
- Always rely on SQLAlchemy parameter binding (no string concatenation).
"""

from __future__ import annotations

from typing import Generic, TypeVar

from sqlalchemy.ext.asyncio import AsyncSession


TModel = TypeVar("TModel")


class BaseRepository(Generic[TModel]):
    """
    Base repository providing access to an AsyncSession.

    Args:
        session: SQLAlchemy AsyncSession.
    """

    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    @property
    def session(self) -> AsyncSession:
        """
        Return the underlying AsyncSession.

        Returns:
            AsyncSession: Database session.
        """

        return self._session

