"""
Room-grounded AI chat with citations.
"""

from __future__ import annotations

import re
import uuid
from dataclasses import dataclass

from sqlalchemy.ext.asyncio import AsyncSession

from cozystudy.app.config import get_settings
from cozystudy.app.application.use_cases.ai.image_request import maybe_handle_image_request
from cozystudy.app.infrastructure.database.repositories.ai_chat_repository import AIChatRepository
from cozystudy.app.infrastructure.database.repositories.room_knowledge_repository import RoomKnowledgeRepository
from cozystudy.app.infrastructure.external.ai.openai_client import LLMMessage, OpenAICompatibleClient


@dataclass(slots=True)
class RetrievedChunk:
    source_id: uuid.UUID
    source_title: str
    chunk_index: int
    page_number: int | None
    text: str
    score: float


def _tokenize(text: str) -> set[str]:
    return {x for x in re.findall(r"[A-Za-z0-9Α-Ωα-ω_]+", text.lower()) if len(x) > 2}


def _rank_chunks(query: str, rows: list[tuple]) -> list[RetrievedChunk]:
    q_tokens = _tokenize(query)
    ranked: list[RetrievedChunk] = []
    for chunk, source in rows:
        c_tokens = _tokenize(chunk.chunk_text)
        overlap = len(q_tokens.intersection(c_tokens))
        if overlap <= 0:
            continue
        ranked.append(
            RetrievedChunk(
                source_id=source.id,
                source_title=source.title,
                chunk_index=int(chunk.chunk_index),
                page_number=chunk.page_number,
                text=chunk.chunk_text,
                score=float(overlap),
            )
        )
    ranked.sort(key=lambda x: x.score, reverse=True)
    return ranked


async def chat_with_room_knowledge(
    session: AsyncSession,
    *,
    user_id: uuid.UUID,
    room_id: uuid.UUID,
    prompt: str,
    scope: str = "personal",
    chat_session_id: uuid.UUID | None = None,
) -> tuple[uuid.UUID, str, list[dict]]:
    """
    Generate a room-grounded answer with citations.

    Returns:
        tuple[chat_session_id, answer, citations]
    """
    repo = AIChatRepository(session)
    knowledge_repo = RoomKnowledgeRepository(session)

    if chat_session_id is None:
        chat_session = await repo.create_session(
            user_id=user_id,
            note_id=None,
            title=None,
            model_name=get_settings().llm_default_model,
            room_id=room_id,
            scope=scope,
        )
    else:
        chat_session = await repo.get_room_session(chat_session_id, room_id)
        if chat_session is None:
            raise ValueError("Room chat session not found.")
        if chat_session.scope == "personal" and chat_session.user_id != user_id:
            raise ValueError("Not allowed to use this personal room thread.")

    rows = await knowledge_repo.list_chunks_with_source(room_id)
    ranked = _rank_chunks(prompt, rows)[:6]

    await repo.add_message(
        session_id=chat_session.id,
        role="user",
        content=prompt,
        tokens_used=None,
    )

    client = OpenAICompatibleClient()
    settings = get_settings()
    image_markdown = await maybe_handle_image_request(
        prompt=prompt,
        client=client,
        model=settings.llm_default_model,
    )
    if image_markdown is not None:
        citations: list[dict] = []
        await repo.add_message(
            session_id=chat_session.id,
            role="assistant",
            content=image_markdown,
            tokens_used=None,
            citations_json=citations,
        )
        await session.commit()
        return chat_session.id, image_markdown, citations

    if not ranked:
        # Short/greeting messages: reply as a friendly LLM instead of "no evidence"
        prompt_lower = prompt.strip().lower()
        is_short_or_greeting = (
            len(prompt_lower) <= 30
            or prompt_lower in ("γεια", "γεια σου", "hello", "hi", "hey")
            or prompt_lower.startswith(("γεια ", "hello ", "hi ", "hey "))
        )
        tokens_used = None
        if is_short_or_greeting:
            fallback_system = (
                "You are CozyStudy Room AI. The user sent a short message or greeting. "
                "Reply briefly and friendly in Greek. Invite them to ask about their uploaded sources."
            )
            result = await client.chat_completion(
                model=settings.llm_default_model,
                messages=[
                    LLMMessage(role="system", content=fallback_system),
                    LLMMessage(role="user", content=prompt),
                ],
            )
            response = result.content.strip()
            if isinstance(result.total_tokens, int):
                tokens_used = result.total_tokens
            citations = []
        else:
            response = (
                "Δεν βρέθηκε σχετικό evidence στις πηγές του room για αυτή την ερώτηση. "
                "Ανέβασε περισσότερες σημειώσεις/αρχεία ή κάνε πιο συγκεκριμένη ερώτηση."
            )
            citations = []
        await repo.add_message(
            session_id=chat_session.id,
            role="assistant",
            content=response,
            tokens_used=tokens_used,
            citations_json=citations,
        )
        await session.commit()
        return chat_session.id, response, citations

    context_blocks = []
    citations: list[dict] = []
    for i, item in enumerate(ranked, start=1):
        context_blocks.append(
            f"[{i}] source={item.source_title} chunk={item.chunk_index} page={item.page_number}\n{item.text}"
        )
        quote = item.text[:280]
        citations.append(
            {
                "source_id": str(item.source_id),
                "title": item.source_title,
                "chunk_index": item.chunk_index,
                "page_number": item.page_number,
                "quote": quote,
            }
        )

    system_prompt = (
        "You are CozyStudy Room AI. Answer ONLY using provided sources. "
        "If evidence is insufficient, say it clearly. Keep answer concise and educational. "
        "Cite evidence by [1], [2] markers."
    )
    user_prompt = (
        f"Question:\n{prompt}\n\n"
        f"Evidence:\n{chr(10).join(context_blocks)}\n\n"
        "Return a grounded answer in Greek."
    )

    result = await client.chat_completion(
        model=settings.llm_default_model,
        messages=[
            LLMMessage(role="system", content=system_prompt),
            LLMMessage(role="user", content=user_prompt),
        ],
    )
    response = result.content.strip()

    await repo.add_message(
        session_id=chat_session.id,
        role="assistant",
        content=response,
        tokens_used=result.total_tokens if isinstance(result.total_tokens, int) else None,
        citations_json=citations,
    )
    await session.commit()
    return chat_session.id, response, citations

