"""
GDPR user data deletion use case.
"""

from __future__ import annotations

import uuid

from sqlalchemy import delete, update
from sqlalchemy.ext.asyncio import AsyncSession

from cozystudy.app.infrastructure.database.models.ai_chat import AIChatSessionModel
from cozystudy.app.infrastructure.database.models.auth import UserConsentModel
from cozystudy.app.infrastructure.database.models.forum_post import ForumPostCommentModel, ForumPostModel
from cozystudy.app.infrastructure.database.models.note import NoteModel
from cozystudy.app.infrastructure.database.models.todo import TodoModel
from cozystudy.app.infrastructure.database.models.user import UserModel
from cozystudy.app.shared.exceptions import NotFoundError


async def delete_user_data(
    session: AsyncSession,
    *,
    user_id: uuid.UUID,
    hard_delete: bool = False,
) -> None:
    """
    Delete or anonymize user data for GDPR compliance.

    Args:
        session: Database session.
        user_id: User UUID.
        hard_delete: If true, delete the user row and all cascaded data.
    """

    user = await session.get(UserModel, user_id)
    if user is None:
        raise NotFoundError(code="user_not_found", message="User not found.", http_status=404)

    if hard_delete:
        await session.execute(delete(UserModel).where(UserModel.id == user_id))
        return

    # Soft/anonymized delete: keep referential integrity while removing personal footprint.
    anon_email = f"deleted-{user_id}@deleted.local"
    await session.execute(
        update(UserModel)
        .where(UserModel.id == user_id)
        .values(
            email=anon_email,
            full_name=None,
            avatar_url=None,
            bio=None,
            is_active=False,
            is_verified=False,
            email_encrypted=None,
            full_name_encrypted=None,
            is_personal_encrypted=False,
        )
    )

    # Delete high-sensitivity user content for soft delete mode.
    await session.execute(delete(NoteModel).where(NoteModel.user_id == user_id))
    await session.execute(delete(TodoModel).where(TodoModel.user_id == user_id))
    await session.execute(delete(ForumPostCommentModel).where(ForumPostCommentModel.author_id == user_id))
    await session.execute(delete(ForumPostModel).where(ForumPostModel.author_id == user_id))
    await session.execute(delete(AIChatSessionModel).where(AIChatSessionModel.user_id == user_id))
    await session.execute(delete(UserConsentModel).where(UserConsentModel.user_id == user_id))

