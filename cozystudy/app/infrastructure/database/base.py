"""
SQLAlchemy async engine/session setup.

Security notes:
- Use parameterized queries via SQLAlchemy to prevent SQL injection.
"""

from __future__ import annotations

from collections.abc import AsyncIterator

from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.orm import DeclarativeBase

from cozystudy.app.config import get_settings


class Base(DeclarativeBase):
    """Declarative base for ORM models."""


def create_engine() -> AsyncEngine:
    """
    Create the async SQLAlchemy engine.

    Returns:
        AsyncEngine: Configured engine.
    """

    settings = get_settings()
    return create_async_engine(
        settings.database_url,
        pool_pre_ping=True,
        future=True,
    )


ENGINE: AsyncEngine = create_engine()
SESSIONMAKER: async_sessionmaker[AsyncSession] = async_sessionmaker(bind=ENGINE, expire_on_commit=False)


async def get_session() -> AsyncIterator[AsyncSession]:
    """
    FastAPI dependency that yields an AsyncSession.

    Yields:
        AsyncSession: Database session.
    """

    async with SESSIONMAKER() as session:
        yield session

