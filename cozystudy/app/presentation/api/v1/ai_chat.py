"""
AI chat API routes (v1).
"""

from __future__ import annotations

import asyncio
import logging
from datetime import UTC, datetime
from uuid import UUID

from fastapi import APIRouter, Depends, File, UploadFile
from sqlalchemy.ext.asyncio import AsyncSession

from cozystudy.app.application.services.file_validator import MAX_FILE_SIZE_BYTES, validate_upload
from cozystudy.app.application.services.notebooklm_proxy_service import NotebookLMProxyService
from cozystudy.app.application.use_cases.ai.chat_with_note import chat_with_note
from cozystudy.app.config import get_settings
from cozystudy.app.infrastructure.database.base import SESSIONMAKER, get_session
from cozystudy.app.infrastructure.database.repositories.ai_chat_repository import AIChatRepository
from cozystudy.app.infrastructure.external.storage.file_storage import LocalFileStorage
from cozystudy.app.presentation.middleware.auth_middleware import get_current_user
from cozystudy.app.presentation.schemas.ai import (
    AIChatAttachmentPublic,
    AIChatAttachmentsListResponse,
    AIChatMessagesListResponse,
    AIChatRequest,
    AIChatResponse,
    AIChatSessionsListResponse,
)
from cozystudy.app.shared.exceptions import AppError, AuthError, NotFoundError, ValidationError


router = APIRouter(prefix="/ai", tags=["ai"])
_log = logging.getLogger(__name__)
_BACKGROUND_TASKS: set[asyncio.Task] = set()


async def _read_upload_limited(upload: UploadFile, *, max_bytes: int) -> bytes:
    """
    Read an upload into memory with a strict size cap.

    Args:
        upload: UploadFile.
        max_bytes: Maximum allowed bytes.

    Returns:
        bytes: File bytes.

    Raises:
        ValidationError: If file exceeds the maximum size.
    """
    chunks: list[bytes] = []
    total = 0
    while True:
        chunk = await upload.read(1024 * 256)
        if not chunk:
            break
        total += len(chunk)
        if total > max_bytes:
            raise ValidationError(code="upload_too_large", message="File is too large.", http_status=400)
        chunks.append(chunk)
    return b"".join(chunks)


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

    settings = get_settings()
    if settings.notebooklm_enabled and (req.action is None or req.action == "chat"):
        try:
            repo = AIChatRepository(session)
            active_session = None
            if req.chat_session_id is not None:
                active_session = await repo.get_session(req.chat_session_id)
                if active_session is None:
                    raise NotFoundError(code="chat_session_not_found", message="Chat session not found.", http_status=404)
                if active_session.user_id != current_user.id:
                    raise AuthError(code="chat_session_forbidden", message="Not allowed to access this chat session.", http_status=403)
            else:
                active_session = await repo.create_session(
                    user_id=current_user.id,
                    note_id=req.note_id,
                    title=req.prompt[:80],
                    model_name="notebooklm-proxy",
                    room_id=req.room_id,
                    scope="personal",
                )
            active_session.updated_at = datetime.now(UTC).replace(tzinfo=None)
            await repo.add_message(session_id=active_session.id, role="user", content=req.prompt, tokens_used=None)
            query_result = await NotebookLMProxyService(settings).query(req.prompt)
            await repo.add_message(
                session_id=active_session.id,
                role="assistant",
                content=query_result["answer"],
                tokens_used=None,
                citations_json=query_result["citations"] or None,
            )
            await session.commit()
            return AIChatResponse(chat_session_id=active_session.id, response=query_result["answer"], note_id=req.note_id)
        except (AppError, OSError, TimeoutError) as e:
            _log.warning("notebooklm_fallback_ai_chat: %s", str(e))
            # Fall through to chat_with_note below

    chat_session_id, assistant, created_note_id = await chat_with_note(
        session,
        user_id=current_user.id,
        prompt=req.prompt,
        note_id=req.note_id,
        chat_session_id=req.chat_session_id,
        room_id=req.room_id,
        auto_save_note=req.auto_save_note,
        action=req.action or "chat",
    )
    return AIChatResponse(chat_session_id=chat_session_id, response=assistant, note_id=created_note_id)


@router.get("/sessions", response_model=AIChatSessionsListResponse)
async def list_chat_sessions(
    session: AsyncSession = Depends(get_session),
    current_user=Depends(get_current_user),
) -> AIChatSessionsListResponse:
    """
    List current user's chat sessions.

    Args:
        session: Database session.
        current_user: Authenticated user.

    Returns:
        AIChatSessionsListResponse: List of sessions.
    """
    repo = AIChatRepository(session)
    sessions = await repo.list_sessions_by_user(current_user.id, limit=50, offset=0)
    from cozystudy.app.presentation.schemas.ai import AIChatSessionPublic
    return AIChatSessionsListResponse(items=[AIChatSessionPublic.model_validate(s) for s in sessions])


@router.get("/sessions/{session_id}/messages", response_model=AIChatMessagesListResponse)
async def list_chat_messages(
    session_id: UUID,
    session: AsyncSession = Depends(get_session),
    current_user=Depends(get_current_user),
) -> AIChatMessagesListResponse:
    """
    List messages for a chat session.

    Args:
        session_id: Session UUID.
        session: Database session.
        current_user: Authenticated user.

    Returns:
        AIChatMessagesListResponse: List of messages.

    Raises:
        NotFoundError: If session doesn't exist.
        AuthError: If session doesn't belong to user.
    """
    repo = AIChatRepository(session)
    chat_session = await repo.get_session(session_id)
    
    if chat_session is None:
        raise NotFoundError(code="chat_session_not_found", message="Chat session not found.", http_status=404)
    
    if chat_session.user_id != current_user.id:
        raise AuthError(code="chat_session_forbidden", message="Not allowed to access this chat session.", http_status=403)
    
    messages = await repo.list_messages_by_session(session_id, limit=100, offset=0)
    from cozystudy.app.presentation.schemas.ai import AIChatMessagePublic
    return AIChatMessagesListResponse(items=[AIChatMessagePublic.model_validate(m) for m in messages])


@router.get("/sessions/{session_id}/attachments", response_model=AIChatAttachmentsListResponse)
async def list_chat_attachments(
    session_id: UUID,
    session: AsyncSession = Depends(get_session),
    current_user=Depends(get_current_user),
) -> AIChatAttachmentsListResponse:
    """
    List attachments for a chat session.

    Args:
        session_id: Session UUID.
        session: Database session.
        current_user: Authenticated user.

    Returns:
        AIChatAttachmentsListResponse: List of attachments.

    Raises:
        NotFoundError: If session doesn't exist.
        AuthError: If session doesn't belong to user.
    """
    repo = AIChatRepository(session)
    chat_session = await repo.get_session(session_id)
    if chat_session is None:
        raise NotFoundError(code="chat_session_not_found", message="Chat session not found.", http_status=404)
    if chat_session.user_id != current_user.id:
        raise AuthError(code="chat_session_forbidden", message="Not allowed to access this chat session.", http_status=403)
    attachments = await repo.list_attachments_by_session(session_id)
    return AIChatAttachmentsListResponse(items=[AIChatAttachmentPublic.model_validate(a) for a in attachments])


@router.delete("/sessions/{session_id}")
async def delete_chat_session(
    session_id: UUID,
    db_session: AsyncSession = Depends(get_session),
    current_user=Depends(get_current_user),
) -> dict[str, str]:
    """
    Delete a chat session.

    Args:
        session_id: Session UUID.
        db_session: Database session.
        current_user: Authenticated user.

    Returns:
        dict: Status message.

    Raises:
        NotFoundError: If session doesn't exist.
        AuthError: If session doesn't belong to user.
    """
    repo = AIChatRepository(db_session)
    chat_session = await repo.get_session(session_id)
    
    if chat_session is None:
        raise NotFoundError(code="chat_session_not_found", message="Chat session not found.", http_status=404)
    
    if chat_session.user_id != current_user.id:
        raise AuthError(code="chat_session_forbidden", message="Not allowed to access this chat session.", http_status=403)
    
    await repo.delete_session(session_id)
    await db_session.commit()
    
    return {"status": "deleted"}


@router.post("/sessions/{session_id}/upload", response_model=AIChatAttachmentPublic)
async def upload_chat_attachment(
    session_id: UUID,
    file: UploadFile = File(...),
    db_session: AsyncSession = Depends(get_session),
    current_user=Depends(get_current_user),
) -> AIChatAttachmentPublic:
    """
    Upload an attachment to a chat session.

    Args:
        session_id: Session UUID.
        file: Uploaded file.
        db_session: Database session.
        current_user: Authenticated user.

    Returns:
        AIChatAttachmentPublic: Attachment record.

    Raises:
        NotFoundError: If session doesn't exist.
        AuthError: If session doesn't belong to user.
    """
    repo = AIChatRepository(db_session)
    chat_session = await repo.get_session(session_id)
    
    if chat_session is None:
        raise NotFoundError(code="chat_session_not_found", message="Chat session not found.", http_status=404)
    
    if chat_session.user_id != current_user.id:
        raise AuthError(code="chat_session_forbidden", message="Not allowed to access this chat session.", http_status=403)
    
    content = await _read_upload_limited(file, max_bytes=MAX_FILE_SIZE_BYTES)
    validated = validate_upload(content=content, declared_mime=file.content_type)
    
    storage = LocalFileStorage(root_dir=get_settings().upload_root_dir)
    stored = storage.save_bytes(content=content, original_filename=file.filename or "upload", subdir=f"ai_chat/{session_id}")
    
    attachment = await repo.add_attachment(
        session_id=session_id,
        file_name=file.filename or "upload",
        file_path=stored.relative_path,
        file_size=validated.size_bytes,
        mime_type=validated.mime_type,
    )
    await db_session.commit()
    
    settings = get_settings()
    if settings.notebooklm_enabled:
        task = asyncio.create_task(_notebooklm_ingest_background_chat(stored.absolute_path))
        _BACKGROUND_TASKS.add(task)
        task.add_done_callback(_BACKGROUND_TASKS.discard)

    # Background task: If PDF, trigger local RAG indexing
    if validated.mime_type == "application/pdf":
        task = asyncio.create_task(_index_pdf_background_chat(attachment.id, stored.absolute_path))
        _BACKGROUND_TASKS.add(task)
        task.add_done_callback(_BACKGROUND_TASKS.discard)
    
    return AIChatAttachmentPublic.model_validate(attachment)


async def _index_pdf_background_chat(attachment_id: UUID, pdf_path: str) -> None:
    """
    Background task to index a PDF attachment for RAG (chat session).

    Args:
        attachment_id: Attachment UUID.
        pdf_path: Absolute path to the uploaded PDF file.
    """
    _log.info("rag_indexing_started_chat attachment_id=%s", str(attachment_id))

    try:
        from cozystudy.app.application.services.rag_service import RAGService

        settings = get_settings()
        rag_service = RAGService(settings)

        result = await rag_service.index_pdf_attachment(
            pdf_path=pdf_path,
            attachment_id=attachment_id,
            chunk_size=1000,
            overlap=100,
        )

        async with SESSIONMAKER() as session:
            repo = AIChatRepository(session)
            await repo.update_attachment_index_status(
                attachment_id=attachment_id,
                is_indexed=result["success"],
                vector_index_path=result["index_path"],
                text_chunk_count=result["chunk_count"],
                index_error=result["error"],
            )
            await session.commit()

        if result["success"]:
            _log.info("rag_indexing_completed_chat attachment_id=%s chunks=%s", str(attachment_id), result["chunk_count"])
        else:
            _log.error("rag_indexing_failed_chat attachment_id=%s error=%s", str(attachment_id), result["error"])

    except Exception as e:
        _log.exception("rag_indexing_exception_chat attachment_id=%s", str(attachment_id))

        try:
            async with SESSIONMAKER() as session:
                repo = AIChatRepository(session)
                await repo.update_attachment_index_status(
                    attachment_id=attachment_id,
                    is_indexed=False,
                    index_error=str(e),
                )
                await session.commit()
        except Exception:
            _log.exception("rag_db_update_failed_chat attachment_id=%s", str(attachment_id))


async def _notebooklm_ingest_background_chat(file_path: str) -> None:
    """Background task to ingest uploaded files into NotebookLM pipeline."""
    try:
        await NotebookLMProxyService().process_file(file_path)
        _log.info("notebooklm_ingest_completed_chat file_path=%s", file_path)
    except Exception:
        _log.exception("notebooklm_ingest_failed_chat file_path=%s", file_path)

