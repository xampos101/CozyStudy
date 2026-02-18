"""
Alembic environment configuration (async).

Reads DATABASE_URL from environment via app Settings.
"""

from __future__ import annotations

import asyncio
from logging.config import fileConfig

from alembic import context
from sqlalchemy import pool
from sqlalchemy.engine import Connection
from sqlalchemy.ext.asyncio import async_engine_from_config

from cozystudy.app.config import get_settings
from cozystudy.app.infrastructure.database.base import Base

# Ensure all models are imported so metadata is complete.
from cozystudy.app.infrastructure.database.models import (  # noqa: F401
    ai_chat,
    auth,
    conversation,
    forum_community,
    forum_post,
    friend_request,
    note,
    room_chat,
    spotify,
    study_room,
    todo,
    user,
)


config = context.config

if config.config_file_name is not None:
    fileConfig(config.config_file_name)

target_metadata = Base.metadata


def run_migrations_offline() -> None:
    """
    Run migrations in 'offline' mode.

    Returns:
        None
    """

    settings = get_settings()
    url = settings.database_url
    context.configure(
        url=url,
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
        compare_type=True,
    )

    with context.begin_transaction():
        context.run_migrations()


def do_run_migrations(connection: Connection) -> None:
    """
    Run migrations with a provided connection.

    Args:
        connection: SQLAlchemy connection.

    Returns:
        None
    """

    context.configure(connection=connection, target_metadata=target_metadata, compare_type=True)

    with context.begin_transaction():
        context.run_migrations()


async def run_migrations_online() -> None:
    """
    Run migrations in 'online' mode (async engine).

    Returns:
        None
    """

    settings = get_settings()

    alembic_cfg = config.get_section(config.config_ini_section) or {}
    alembic_cfg["sqlalchemy.url"] = settings.database_url

    connectable = async_engine_from_config(
        alembic_cfg,
        prefix="sqlalchemy.",
        poolclass=pool.NullPool,
    )

    async with connectable.connect() as connection:
        await connection.run_sync(do_run_migrations)

    await connectable.dispose()


if context.is_offline_mode():
    run_migrations_offline()
else:
    asyncio.run(run_migrations_online())

