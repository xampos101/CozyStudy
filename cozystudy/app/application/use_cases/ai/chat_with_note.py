"""
AI chat with optional note context.

Includes cost-safety controls:
- Per-user rate limiting (fixed window).
- Token usage tracking.

RAG Integration:
- If note has indexed PDF attachments, retrieves relevant chunks.
"""

from __future__ import annotations

import json
import logging
import re
import uuid
from datetime import datetime
from pathlib import Path

from sqlalchemy.ext.asyncio import AsyncSession

from cozystudy.app.config import get_settings
from cozystudy.app.application.use_cases.ai.image_request import maybe_handle_image_request
from cozystudy.app.infrastructure.database.repositories.ai_chat_repository import AIChatRepository
from cozystudy.app.infrastructure.database.repositories.auth_repository import AuthRepository
from cozystudy.app.infrastructure.database.repositories.note_repository import NoteRepository
from cozystudy.app.infrastructure.database.repositories.todo_repository import TodoRepository
from cozystudy.app.infrastructure.external.ai.openai_client import LLMMessage, OpenAICompatibleClient
from cozystudy.app.infrastructure.security.input_sanitizer import InputSanitizer
from cozystudy.app.shared.exceptions import AuthError, NotFoundError, RateLimitError

_log = logging.getLogger(__name__)


def _extract_todo_titles(text: str, *, max_items: int = 12) -> list[str]:
    """
    Extract actionable todo lines from an assistant response.

    Args:
        text: Assistant output.
        max_items: Maximum items to return.

    Returns:
        list[str]: Parsed todo titles.
    """
    items: list[str] = []
    seen: set[str] = set()
    for raw_line in text.splitlines():
        line = raw_line.strip()
        if not line:
            continue
        # Remove common bullet/number prefixes.
        line = re.sub(r"^(\d+[\.\)]\s*|[-*•]\s*)", "", line).strip()
        # Remove common markdown wrappers and leftovers (e.g. **task**, *task*).
        line = re.sub(r"\*\*(.*?)\*\*", r"\1", line)
        line = re.sub(r"(?<!\*)\*([^*]+?)\*(?!\*)", r"\1", line)
        line = re.sub(r"`([^`]+)`", r"\1", line)
        line = re.sub(r"^#+\s*", "", line)
        line = re.sub(r"\*+", "", line).strip()
        line = re.sub(r"\s+", " ", line).strip()
        if not line or len(line) < 4:
            continue
        if len(line) > 255:
            line = line[:252] + "..."
        normalized = line.lower()
        if normalized in seen:
            continue
        seen.add(normalized)
        items.append(line)
        if len(items) >= max_items:
            break
    return items


async def chat_with_note(
    session: AsyncSession,
    *,
    user_id: uuid.UUID,
    prompt: str,
    note_id: uuid.UUID | None,
    chat_session_id: uuid.UUID | None,
    room_id: uuid.UUID | None = None,
    auto_save_note: bool = False,
    action: str = "chat",
) -> tuple[uuid.UUID, str, uuid.UUID | None]:
    """
    Send a user prompt to the LLM with optional note context.

    Args:
        session: Database session.
        user_id: Authenticated user UUID.
        prompt: User prompt.
        note_id: Optional note UUID (context).
        chat_session_id: Optional existing chat session UUID.
        room_id: Optional room UUID for todo placement.
        auto_save_note: Whether to auto-create an AI summary note.
        action: Action type (chat, summarize, roadmap, create_todos).

    Returns:
        tuple[uuid.UUID, str, uuid.UUID | None]: (chat_session_id, assistant_response, created_note_id)

    Raises:
        RateLimitError: If rate limit is exceeded.
        NotFoundError: If note does not exist or is not accessible.
        AuthError: If session is not owned by user.
    """

    prompt = InputSanitizer.sanitize_markdown(prompt)

    # Rate limit: 50 requests/hour per user on ai_chat.
    allowed, _count, _window = await AuthRepository(session).increment_rate_limit(
        user_id=user_id,
        endpoint="ai_chat",
        window_seconds=3600,
        max_requests=50,
    )
    if not allowed:
        raise RateLimitError(code="ai_rate_limited", message="AI rate limit exceeded. Try again later.", http_status=429)

    note_text = None
    pdf_context = ""
    
    # Gather context from note (if provided)
    if note_id is not None:
        note_repo = NoteRepository(session)
        note = await note_repo.get_by_id(note_id)
        if note is None or note.user_id != user_id:
            raise NotFoundError(code="note_not_found", message="Note not found.", http_status=404)
        note_text = note.content
        
        # RAG: Check for indexed PDF attachments in note
        indexed_pdfs = await note_repo.list_indexed_pdf_attachments(note_id)

        if indexed_pdfs:
            _log.info("rag_chat_retrieving_note", note_id=str(note_id), num_pdfs=len(indexed_pdfs))
            settings = get_settings()

            try:
                from cozystudy.app.application.services.rag_service import RAGService
                rag_service = RAGService(settings)

                for pdf_attachment in indexed_pdfs:
                    try:
                        chunks_path = Path(settings.vector_storage_dir) / f"{pdf_attachment.id}_chunks.json"

                        if not chunks_path.exists():
                            _log.warning("rag_chunks_missing", attachment_id=str(pdf_attachment.id))
                            continue

                        with open(chunks_path, "r", encoding="utf-8") as f:
                            pdf_chunks: list[str] = json.load(f)

                        relevant = await rag_service.retrieve_relevant_chunks(
                            query=prompt,
                            attachment_id=pdf_attachment.id,
                            chunks=pdf_chunks,
                            top_k=3,
                        )

                        if relevant:
                            pdf_context += f"\n\n=== PDF: {pdf_attachment.file_name} ===\n"
                            pdf_context += "\n\n".join(relevant)

                    except Exception:
                        _log.exception("rag_retrieval_error", attachment_id=str(pdf_attachment.id))

            except Exception:
                _log.exception("rag_service_error_note", note_id=str(note_id))

    settings = get_settings()
    model_name = settings.llm_default_model
    client = OpenAICompatibleClient()

    chat_repo = AIChatRepository(session)
    
    # Create or get existing session
    if chat_session_id is None:
        chat_session = await chat_repo.create_session(user_id=user_id, note_id=note_id, title=None, model_name=model_name)
        chat_session_id = chat_session.id
    else:
        existing = await chat_repo.get_session(chat_session_id)
        if existing is None:
            raise NotFoundError(code="chat_session_not_found", message="Chat session not found.", http_status=404)
        if existing.user_id != user_id:
            raise AuthError(code="chat_session_forbidden", message="Not allowed to access this chat session.", http_status=403)
    
    # RAG: Check for indexed PDF attachments in chat session
    indexed_chat_pdfs = await chat_repo.list_indexed_attachments(chat_session_id)
    chat_citations: list[dict] = []

    if indexed_chat_pdfs:
        _log.info("rag_chat_retrieving_session", session_id=str(chat_session_id), num_pdfs=len(indexed_chat_pdfs))

        try:
            from cozystudy.app.application.services.rag_service import RAGService
            rag_service = RAGService(settings)

            for pdf_attachment in indexed_chat_pdfs:
                try:
                    chunks_path = Path(settings.vector_storage_dir) / f"{pdf_attachment.id}_chunks.json"

                    if not chunks_path.exists():
                        _log.warning("rag_chunks_missing_chat", attachment_id=str(pdf_attachment.id))
                        continue

                    with open(chunks_path, "r", encoding="utf-8") as f:
                        pdf_chunks: list[str] = json.load(f)

                    relevant = await rag_service.retrieve_relevant_chunks(
                        query=prompt,
                        attachment_id=pdf_attachment.id,
                        chunks=pdf_chunks,
                        top_k=3,
                    )

                    if relevant:
                        pdf_context += f"\n\n=== Chat PDF: {pdf_attachment.file_name} ===\n"
                        pdf_context += "\n\n".join(relevant)
                        for chunk_text in relevant:
                            chunk_index = next((i for i, c in enumerate(pdf_chunks) if c == chunk_text), 0)
                            chat_citations.append({
                                "source_id": str(pdf_attachment.id),
                                "title": pdf_attachment.file_name,
                                "chunk_index": chunk_index,
                                "page_number": None,
                                "quote": (chunk_text[:280] + "…") if len(chunk_text) > 280 else chunk_text,
                            })

                except Exception:
                    _log.exception("rag_retrieval_error_chat", attachment_id=str(pdf_attachment.id))

        except Exception:
            _log.exception("rag_service_error_session", session_id=str(chat_session_id))

    # Load conversation history (last 10 messages for context)
    history_messages = await chat_repo.list_messages_by_session(chat_session_id, limit=10, offset=0)

    # Store user message first (tokens unknown at this point).
    await chat_repo.add_message(session_id=chat_session_id, role="user", content=prompt, tokens_used=None)

    # Image requests return a Pollinations markdown image tag directly.
    if action == "chat":
        image_markdown = await maybe_handle_image_request(prompt=prompt, client=client, model=model_name)
        if image_markdown is not None:
            await chat_repo.add_message(
                session_id=chat_session_id,
                role="assistant",
                content=image_markdown,
                tokens_used=None,
            )
            await session.commit()
            return chat_session_id, image_markdown, None

    # Build system prompt based on action
    if action == "summarize":
        system_prefix = (
            "You are CozyStudy, an AI study assistant. "
            "Create a comprehensive summary of the provided content (notes and PDFs). "
            "Structure your summary with clear headings and bullet points. "
            "Highlight key concepts, important details, and main takeaways."
        )
    elif action == "roadmap":
        system_prefix = (
            "You are CozyStudy, an AI study assistant. "
            "Based on the provided content, create a structured study roadmap. "
            "Break down the material into logical steps, suggest a study order, "
            "estimate time needed for each section, and provide learning tips."
        )
    elif action == "create_todos":
        system_prefix = (
            "You are CozyStudy, an AI study assistant. "
            "Generate a list of specific, actionable study tasks based on the provided content. "
            "Format your response as a numbered list of concrete tasks that can be completed."
        )
    else:  # chat
        system_prefix = (
            "You are CozyStudy, an AI study assistant and tutor. "
            "Help students understand concepts, answer questions, and learn effectively. "
            "Be clear, patient, and encouraging. Break down complex topics into manageable parts. "
            "If the user asks about a note or PDF, use the provided context to answer accurately. "
            "If you don't know something, say so honestly. "
            "Never provide dangerous, harmful, or unethical content."
        )
    
    messages: list[LLMMessage] = [LLMMessage(role="system", content=system_prefix)]
    
    # Add note content if available
    if note_text:
        messages.append(LLMMessage(role="system", content=f"NOTE_CONTENT:\n{note_text}"))
    
    # Add PDF context from RAG if available
    if pdf_context:
        messages.append(LLMMessage(role="system", content=f"PDF_CONTEXT (relevant excerpts):\n{pdf_context}"))
    
    # Add conversation history (multi-turn context)
    for msg in history_messages:
        if msg.role in ("user", "assistant"):
            messages.append(LLMMessage(role=msg.role, content=msg.content))  # type: ignore[arg-type]
    
    # Add current user prompt
    messages.append(LLMMessage(role="user", content=prompt))

    result = await client.chat_completion(model=model_name, messages=messages)
    assistant = result.content.strip()
    tokens = result.total_tokens if isinstance(result.total_tokens, int) else None

    await chat_repo.add_message(
        session_id=chat_session_id,
        role="assistant",
        content=assistant,
        tokens_used=tokens,
        citations_json=chat_citations if chat_citations else None,
    )

    created_note_id: uuid.UUID | None = None

    # If the user requested todo generation, parse assistant output and persist todos.
    if action == "create_todos":
        todo_repo = TodoRepository(session)
        todo_titles = _extract_todo_titles(assistant, max_items=10)
        for title in todo_titles:
            await todo_repo.create(
                user_id=user_id,
                title=title,
                room_id=room_id,
                priority=1,
            )

    # Auto-save a study summary note if enabled.
    if auto_save_note:
        note_repo = NoteRepository(session)
        summary_messages = [
            LLMMessage(
                role="system",
                content=(
                    "You are CozyStudy. Summarize this assistant response into study notes. "
                    "Return concise markdown with sections: Key Points, Action Items, Next Steps."
                ),
            ),
            LLMMessage(role="user", content=assistant),
        ]
        try:
            summary_result = await client.chat_completion(model=model_name, messages=summary_messages)
            summary_content = summary_result.content.strip() or assistant
        except Exception:
            _log.exception("auto_note_summary_failed")
            summary_content = assistant

        timestamp = datetime.utcnow().strftime("%Y-%m-%d %H:%M")
        note = await note_repo.create(
            user_id=user_id,
            title=f"AI Chat - {timestamp}",
            content=summary_content,
            content_type="markdown",
            tags=["ai", "summary"],
            is_public=False,
        )
        created_note_id = note.id

    await session.commit()
    return chat_session_id, assistant, created_note_id


