"""
AI chat API routes (v1).
"""

from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from cozystudy.app.application.use_cases.ai.chat_with_note import chat_with_note
from cozystudy.app.infrastructure.database.base import get_session
from cozystudy.app.presentation.middleware.auth_middleware import get_current_user
from cozystudy.app.presentation.schemas.ai import AIChatRequest, AIChatResponse


router = APIRouter(prefix="/ai", tags=["ai"])


@router.post("/chat", response_model=AIChatResponse)
async def ai_chat(
    req: AIChatRequest,
    session: AsyncSession = Depends(get_session),
    current_user=Depends(get_current_user),
) -> AIChatResponse:
    """
    Chat with the AI assistant (optionally with note context).

    Args:
        req: Chat request.
        session: Database session.
        current_user: Authenticated user.

    Returns:
        AIChatResponse: Assistant response with chat session id.
    """

    chat_session_id, assistant = await chat_with_note(
        session,
        user_id=current_user.id,
        prompt=req.prompt,
        note_id=req.note_id,
        chat_session_id=req.chat_session_id,
    )
    return AIChatResponse(chat_session_id=chat_session_id, response=assistant)

