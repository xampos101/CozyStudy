"""
AI chat with optional note context.

Includes cost-safety controls:
- Per-user rate limiting (fixed window).
- Token usage tracking.
"""

from __future__ import annotations

import uuid

from sqlalchemy.ext.asyncio import AsyncSession

from cozystudy.app.config import get_settings
from cozystudy.app.infrastructure.database.repositories.ai_chat_repository import AIChatRepository
from cozystudy.app.infrastructure.database.repositories.auth_repository import AuthRepository
from cozystudy.app.infrastructure.database.repositories.note_repository import NoteRepository
from cozystudy.app.infrastructure.external.ai.openai_client import LLMMessage, OpenAICompatibleClient
from cozystudy.app.shared.exceptions import AuthError, NotFoundError, RateLimitError


async def chat_with_note(
    session: AsyncSession,
    *,
    user_id: uuid.UUID,
    prompt: str,
    note_id: uuid.UUID | None,
    chat_session_id: uuid.UUID | None,
) -> tuple[uuid.UUID, str]:
    """
    Send a user prompt to the LLM with optional note context.

    Args:
        session: Database session.
        user_id: Authenticated user UUID.
        prompt: User prompt.
        note_id: Optional note UUID (context).
        chat_session_id: Optional existing chat session UUID.

    Returns:
        tuple[uuid.UUID, str]: (chat_session_id, assistant_response)

    Raises:
        RateLimitError: If rate limit is exceeded.
        NotFoundError: If note does not exist or is not accessible.
        AuthError: If session is not owned by user.
    """

    # Rate limit: 50 requests/hour per user on ai_chat.
    allowed, count, _window = await AuthRepository(session).increment_rate_limit(
        user_id=user_id,
        endpoint="ai_chat",
        window_seconds=3600,
        max_requests=50,
    )
    if not allowed:
        raise RateLimitError(code="ai_rate_limited", message="AI rate limit exceeded. Try again later.", http_status=429)

    note_text = None
    if note_id is not None:
        note = await NoteRepository(session).get_by_id(note_id)
        if note is None or note.user_id != user_id:
            raise NotFoundError(code="note_not_found", message="Note not found.", http_status=404)
        note_text = note.content

    settings = get_settings()
    model_name = settings.llm_default_model
    client = OpenAICompatibleClient()

    chat_repo = AIChatRepository(session)
    if chat_session_id is None:
        chat_session = await chat_repo.create_session(user_id=user_id, note_id=note_id, title=None, model_name=model_name)
        chat_session_id = chat_session.id
    else:
        existing = await chat_repo.get_session(chat_session_id)
        if existing is None:
            raise NotFoundError(code="chat_session_not_found", message="Chat session not found.", http_status=404)
        if existing.user_id != user_id:
            raise AuthError(code="chat_session_forbidden", message="Not allowed to access this chat session.", http_status=403)

    # Store user message first (tokens unknown at this point).
    await chat_repo.add_message(session_id=chat_session_id, role="user", content=prompt, tokens_used=None)

    system_prefix = (
        "You are CozyStudy, an AI study assistant. Be concise, accurate, and safe. "
        "If asked for sensitive or dangerous content, refuse. "
        "If the user asks about a note, use the provided note content as context."
    )
    messages: list[LLMMessage] = [LLMMessage(role="system", content=system_prefix)]
    if note_text:
        messages.append(LLMMessage(role="system", content=f"NOTE_CONTEXT:\n{note_text}"))
    messages.append(LLMMessage(role="user", content=prompt))

    result = await client.chat_completion(model=model_name, messages=messages)
    assistant = result.content.strip()
    tokens = result.total_tokens if isinstance(result.total_tokens, int) else None

    await chat_repo.add_message(session_id=chat_session_id, role="assistant", content=assistant, tokens_used=tokens)
    await session.commit()
    return chat_session_id, assistant

