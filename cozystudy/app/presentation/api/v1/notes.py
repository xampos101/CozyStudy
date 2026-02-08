"""
Notes API routes (v1): CRUD + secure attachments.
"""

from __future__ import annotations

from uuid import UUID

from fastapi import APIRouter, Depends, File, UploadFile
from sqlalchemy.ext.asyncio import AsyncSession

from cozystudy.app.application.services.file_validator import MAX_FILE_SIZE_BYTES, validate_upload
from cozystudy.app.config import get_settings
from cozystudy.app.infrastructure.database.base import get_session
from cozystudy.app.infrastructure.database.repositories.note_repository import NoteRepository
from cozystudy.app.infrastructure.external.storage.file_storage import LocalFileStorage
from cozystudy.app.infrastructure.security.sanitizer import sanitize_html
from cozystudy.app.presentation.middleware.auth_middleware import get_current_user
from cozystudy.app.presentation.schemas.note import NoteAttachmentPublic, NoteCreateRequest, NotePublic, NotesListResponse
from cozystudy.app.shared.exceptions import NotFoundError, ValidationError


router = APIRouter(prefix="/notes", tags=["notes"])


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


@router.get("", response_model=NotesListResponse)
async def list_notes(
    session: AsyncSession = Depends(get_session),
    current_user=Depends(get_current_user),
) -> NotesListResponse:
    """
    List current user's notes.

    Args:
        session: DB session.
        current_user: Current user.

    Returns:
        NotesListResponse: Notes list.
    """

    notes = await NoteRepository(session).list_by_user(current_user.id, limit=50, offset=0)
    return NotesListResponse(items=[NotePublic.model_validate(n) for n in notes])


@router.post("", response_model=NotePublic)
async def create_note(
    req: NoteCreateRequest,
    session: AsyncSession = Depends(get_session),
    current_user=Depends(get_current_user),
) -> NotePublic:
    """
    Create a note.

    Args:
        req: Create payload.
        session: DB session.
        current_user: Current user.

    Returns:
        NotePublic: Created note.
    """

    content = req.content
    if req.content_type.lower() == "html":
        content = sanitize_html(content)

    note = await NoteRepository(session).create(
        user_id=current_user.id,
        title=req.title,
        content=content,
        content_type=req.content_type,
        tags=req.tags,
        is_public=req.is_public,
    )
    await session.commit()
    return NotePublic.model_validate(note)


@router.post("/{note_id}/attachments", response_model=NoteAttachmentPublic)
async def upload_attachment(
    note_id: UUID,
    file: UploadFile = File(...),
    session: AsyncSession = Depends(get_session),
    current_user=Depends(get_current_user),
) -> NoteAttachmentPublic:
    """
    Upload an attachment for a note (malicious upload protections applied).

    Args:
        note_id: Note UUID.
        file: Uploaded file.
        session: DB session.
        current_user: Current user.

    Returns:
        NoteAttachmentPublic: Attachment record.
    """

    note = await NoteRepository(session).get_by_id(note_id)
    if note is None or note.user_id != current_user.id:
        raise NotFoundError(code="note_not_found", message="Note not found.", http_status=404)

    content = await _read_upload_limited(file, max_bytes=MAX_FILE_SIZE_BYTES)
    validated = validate_upload(content=content, declared_mime=file.content_type)

    storage = LocalFileStorage(root_dir=get_settings().upload_root_dir)
    stored = storage.save_bytes(content=content, original_filename=file.filename or "upload", subdir=str(note_id))

    attachment = await NoteRepository(session).add_attachment(
        note_id=note_id,
        file_name=file.filename or "upload",
        file_path=stored.relative_path,
        file_size=validated.size_bytes,
        mime_type=validated.mime_type,
    )
    await session.commit()
    return NoteAttachmentPublic.model_validate(attachment)

