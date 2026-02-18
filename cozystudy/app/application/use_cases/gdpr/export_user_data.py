"""
GDPR user data export use case.
"""

from __future__ import annotations

import uuid
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from cozystudy.app.infrastructure.database.models.ai_chat import AIChatMessageModel, AIChatSessionModel
from cozystudy.app.infrastructure.database.models.auth import AuditLogModel, UserConsentModel
from cozystudy.app.infrastructure.database.models.forum_post import ForumPostCommentModel, ForumPostModel
from cozystudy.app.infrastructure.database.models.note import NoteModel
from cozystudy.app.infrastructure.database.models.todo import TodoModel
from cozystudy.app.infrastructure.database.models.user import UserModel
from cozystudy.app.shared.exceptions import NotFoundError


async def export_user_data(session: AsyncSession, *, user_id: uuid.UUID) -> dict[str, Any]:
    """
    Export all user-owned data in a single structured payload.

    Args:
        session: Database session.
        user_id: User UUID.

    Returns:
        dict[str, Any]: GDPR export payload.
    """

    user = await session.scalar(select(UserModel).where(UserModel.id == user_id))
    if user is None:
        raise NotFoundError(code="user_not_found", message="User not found.", http_status=404)

    notes = list((await session.scalars(select(NoteModel).where(NoteModel.user_id == user_id))).all())
    todos = list((await session.scalars(select(TodoModel).where(TodoModel.user_id == user_id))).all())
    posts = list((await session.scalars(select(ForumPostModel).where(ForumPostModel.author_id == user_id))).all())
    comments = list((await session.scalars(select(ForumPostCommentModel).where(ForumPostCommentModel.author_id == user_id))).all())
    sessions = list((await session.scalars(select(AIChatSessionModel).where(AIChatSessionModel.user_id == user_id))).all())
    session_ids = [s.id for s in sessions]
    messages: list[AIChatMessageModel] = []
    if session_ids:
        messages = list((await session.scalars(select(AIChatMessageModel).where(AIChatMessageModel.session_id.in_(session_ids)))).all())
    audit_logs = list((await session.scalars(select(AuditLogModel).where(AuditLogModel.user_id == user_id))).all())
    consents = list((await session.scalars(select(UserConsentModel).where(UserConsentModel.user_id == user_id))).all())

    return {
        "user": {
            "id": str(user.id),
            "email": user.email,
            "username": user.username,
            "full_name": user.full_name,
            "avatar_url": user.avatar_url,
            "bio": user.bio,
            "is_active": user.is_active,
            "is_verified": user.is_verified,
            "created_at": user.created_at.isoformat(),
            "updated_at": user.updated_at.isoformat(),
            "last_login": user.last_login.isoformat() if user.last_login else None,
        },
        "notes": [
            {
                "id": str(n.id),
                "title": n.title,
                "content": n.content,
                "tags": n.tags,
                "is_public": n.is_public,
                "created_at": n.created_at.isoformat(),
                "updated_at": n.updated_at.isoformat(),
            }
            for n in notes
        ],
        "todos": [
            {
                "id": str(t.id),
                "title": t.title,
                "description": t.description,
                "is_completed": t.is_completed,
                "priority": t.priority,
                "due_date": t.due_date.isoformat() if t.due_date else None,
                "created_at": t.created_at.isoformat(),
                "updated_at": t.updated_at.isoformat(),
            }
            for t in todos
        ],
        "forum_posts": [
            {
                "id": str(p.id),
                "title": p.title,
                "content": p.content,
                "excerpt": p.excerpt,
                "category": p.category,
                "created_at": p.created_at.isoformat(),
                "updated_at": p.updated_at.isoformat(),
            }
            for p in posts
        ],
        "forum_comments": [
            {
                "id": str(c.id),
                "post_id": str(c.post_id),
                "content": c.content,
                "created_at": c.created_at.isoformat(),
                "updated_at": c.updated_at.isoformat(),
            }
            for c in comments
        ],
        "ai_chat_sessions": [
            {
                "id": str(s.id),
                "note_id": str(s.note_id) if s.note_id else None,
                "title": s.title,
                "model_name": s.model_name,
                "created_at": s.created_at.isoformat(),
                "updated_at": s.updated_at.isoformat(),
            }
            for s in sessions
        ],
        "ai_chat_messages": [
            {
                "id": str(m.id),
                "session_id": str(m.session_id),
                "role": m.role,
                "content": m.content,
                "tokens_used": m.tokens_used,
                "created_at": m.created_at.isoformat(),
            }
            for m in messages
        ],
        "consents": [
            {
                "id": str(c.id),
                "consent_type": c.consent_type,
                "version": c.version,
                "granted": c.granted,
                "granted_at": c.granted_at.isoformat(),
            }
            for c in consents
        ],
        "audit_logs": [
            {
                "id": str(a.id),
                "action": a.action,
                "resource_type": a.resource_type,
                "resource_id": str(a.resource_id) if a.resource_id else None,
                "success": a.success,
                "created_at": a.created_at.isoformat(),
            }
            for a in audit_logs
        ],
    }

