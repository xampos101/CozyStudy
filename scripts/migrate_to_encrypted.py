"""
Backfill encrypted fields for existing records.

Usage:
    python -m scripts.migrate_to_encrypted --batch-size 200
"""

from __future__ import annotations

import argparse
import asyncio
from typing import Iterable, TypeVar

from sqlalchemy import select

from cozystudy.app.infrastructure.database.base import SESSIONMAKER
from cozystudy.app.infrastructure.database.models.ai_chat import AIChatMessageModel, AIChatSessionModel
from cozystudy.app.infrastructure.database.models.forum_post import ForumPostCommentModel, ForumPostModel
from cozystudy.app.infrastructure.database.models.note import NoteModel
from cozystudy.app.infrastructure.database.models.room_chat import RoomChatMessageModel
from cozystudy.app.infrastructure.database.models.user import UserModel
from cozystudy.app.infrastructure.security.data_encryption import DataEncryptionService


T = TypeVar("T")


def _chunks(items: list[T], size: int) -> Iterable[list[T]]:
    for i in range(0, len(items), size):
        yield items[i : i + size]


async def _migrate_users(enc: DataEncryptionService, *, batch_size: int) -> int:
    changed = 0
    async with SESSIONMAKER() as session:
        rows = list((await session.scalars(select(UserModel))).all())
        for batch in _chunks(rows, batch_size):
            for row in batch:
                if row.email and not row.email_encrypted:
                    row.email_encrypted = enc.encrypt_field(row.email, context="user:email", user_id=row.username)
                if row.full_name and not row.full_name_encrypted:
                    row.full_name_encrypted = enc.encrypt_field(row.full_name, context="user:full_name", user_id=row.username)
                if row.email_encrypted or row.full_name_encrypted:
                    row.is_personal_encrypted = True
                    changed += 1
            await session.commit()
    return changed


async def _migrate_notes(enc: DataEncryptionService, *, batch_size: int) -> int:
    changed = 0
    async with SESSIONMAKER() as session:
        rows = list((await session.scalars(select(NoteModel))).all())
        for batch in _chunks(rows, batch_size):
            for row in batch:
                if not row.title_encrypted:
                    row.title_encrypted = enc.encrypt_field(row.title, context="note:title", user_id=str(row.user_id))
                if not row.content_encrypted:
                    row.content_encrypted = enc.encrypt_field(row.content, context="note:content", user_id=str(row.user_id))
                row.is_encrypted = True
                changed += 1
            await session.commit()
    return changed


async def _migrate_room_chat(enc: DataEncryptionService, *, batch_size: int) -> int:
    changed = 0
    async with SESSIONMAKER() as session:
        rows = list((await session.scalars(select(RoomChatMessageModel))).all())
        for batch in _chunks(rows, batch_size):
            for row in batch:
                if not row.content_encrypted:
                    row.content_encrypted = enc.encrypt_field(
                        row.content,
                        context="room_chat:content",
                        user_id=str(row.user_id),
                    )
                row.is_encrypted = True
                changed += 1
            await session.commit()
    return changed


async def _migrate_ai_chat(enc: DataEncryptionService, *, batch_size: int) -> int:
    changed = 0
    async with SESSIONMAKER() as session:
        rows = list((await session.scalars(select(AIChatMessageModel))).all())
        for batch in _chunks(rows, batch_size):
            for row in batch:
                if not row.content_encrypted:
                    session_row = await session.get(AIChatSessionModel, row.session_id)
                    owner_id = str(session_row.user_id) if session_row is not None else ""
                    if owner_id:
                        row.content_encrypted = enc.encrypt_field(row.content, context="ai_chat:content", user_id=owner_id)
                row.is_encrypted = row.content_encrypted is not None
                changed += 1
            await session.commit()
    return changed


async def _migrate_forum(enc: DataEncryptionService, *, batch_size: int) -> int:
    changed = 0
    async with SESSIONMAKER() as session:
        posts = list((await session.scalars(select(ForumPostModel))).all())
        for batch in _chunks(posts, batch_size):
            for row in batch:
                if row.content and not row.content_encrypted:
                    row.content_encrypted = enc.encrypt_field(
                        row.content,
                        context="forum_post:content",
                        user_id=str(row.author_id),
                    )
                row.is_encrypted = row.content_encrypted is not None
                changed += 1
            await session.commit()

        comments = list((await session.scalars(select(ForumPostCommentModel))).all())
        for batch in _chunks(comments, batch_size):
            for row in batch:
                if not row.content_encrypted:
                    row.content_encrypted = enc.encrypt_field(
                        row.content,
                        context="forum_comment:content",
                        user_id=str(row.author_id),
                    )
                row.is_encrypted = True
                changed += 1
            await session.commit()
    return changed


async def main(batch_size: int) -> None:
    enc = DataEncryptionService.from_settings()
    users_changed = await _migrate_users(enc, batch_size=batch_size)
    notes_changed = await _migrate_notes(enc, batch_size=batch_size)
    room_chat_changed = await _migrate_room_chat(enc, batch_size=batch_size)
    ai_chat_changed = await _migrate_ai_chat(enc, batch_size=batch_size)
    forum_changed = await _migrate_forum(enc, batch_size=batch_size)
    print(
        "Backfill completed",
        {
            "users": users_changed,
            "notes": notes_changed,
            "room_chat": room_chat_changed,
            "ai_chat": ai_chat_changed,
            "forum": forum_changed,
        },
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Backfill encrypted columns.")
    parser.add_argument("--batch-size", type=int, default=200, help="Rows processed per commit.")
    args = parser.parse_args()
    asyncio.run(main(batch_size=args.batch_size))

