"""
Rooms API routes (v1): create, list, join, get.
"""

from __future__ import annotations

import asyncio
import json
import logging
import re
import secrets
import string
import uuid
from datetime import UTC, datetime
from pathlib import Path
from uuid import UUID

from fastapi import APIRouter, Depends, File, Query, UploadFile
from sqlalchemy.ext.asyncio import AsyncSession

from cozystudy.app.application.services.file_validator import MAX_FILE_SIZE_BYTES, validate_upload
from cozystudy.app.application.services.notebooklm_proxy_service import NotebookLMProxyService
from cozystudy.app.application.services.podcast_tts_service import (
    generate_podcast_mp3,
    generate_single_voice_mp3,
    strip_speaker_labels,
)
from cozystudy.app.config import get_settings
from cozystudy.app.domain.value_objects.room_code import RoomCode
from cozystudy.app.infrastructure.database.base import get_session
from cozystudy.app.infrastructure.database.repositories.room_chat_repository import RoomChatRepository
from cozystudy.app.infrastructure.database.repositories.room_knowledge_repository import RoomKnowledgeRepository
from cozystudy.app.infrastructure.database.repositories.room_repository import RoomRepository
from cozystudy.app.infrastructure.websocket.room_manager import room_manager
from cozystudy.app.infrastructure.external.storage.file_storage import LocalFileStorage
from cozystudy.app.infrastructure.security.audit_logger import AuditLogger
from cozystudy.app.infrastructure.security.password_handler import hash_password, verify_password
from cozystudy.app.infrastructure.security.input_sanitizer import InputSanitizer
from cozystudy.app.infrastructure.external.ai.openai_client import LLMMessage, OpenAICompatibleClient
from cozystudy.app.presentation.middleware.auth_middleware import get_current_user
from cozystudy.app.presentation.schemas.ai import (
    AIChatSessionPublic,
    AIChatSessionsListResponse,
    RoomAIArtifactPublic,
    RoomAIArtifactsListResponse,
    RoomAIChatRequest,
    RoomAIChatResponse,
    RoomAIPodcastSaveRequest,
    RoomAICitation,
    RoomKnowledgeSourcePublic,
    RoomKnowledgeSourcesListResponse,
)
from cozystudy.app.presentation.schemas.room import (
    RoomChatListResponse,
    RoomChatMessagePublic,
    RoomChatSendRequest,
    RoomCreateRequest,
    RoomJoinRequest,
    RoomUpdateRequest,
    RoomParticipantPublic,
    RoomPreviewPublic,
    RoomPublic,
    RoomsListResponse,
)
from cozystudy.app.infrastructure.database.models.study_room import StudyRoomModel
from cozystudy.app.infrastructure.database.models.user import UserModel
from cozystudy.app.application.use_cases.ai.chat_with_room_knowledge import chat_with_room_knowledge
from cozystudy.app.infrastructure.database.repositories.ai_chat_repository import AIChatRepository
from cozystudy.app.shared.exceptions import AppError, ForbiddenError, NotFoundError, ValidationError, ConflictError


router = APIRouter(prefix="/rooms", tags=["rooms"])
_log = logging.getLogger(__name__)
_BACKGROUND_TASKS: set[asyncio.Task] = set()


def _chunk_text(text: str, *, chunk_size: int = 1000, overlap: int = 100) -> list[str]:
    """Split text into overlapping chunks."""
    if chunk_size <= overlap:
        chunk_size, overlap = 1000, 100
    chunks: list[str] = []
    i = 0
    while i < len(text):
        chunk = text[i : i + chunk_size].strip()
        if chunk:
            chunks.append(chunk)
        i += chunk_size - overlap
    return chunks


async def _read_upload_limited(upload: UploadFile, *, max_bytes: int) -> bytes:
    """Read an upload into memory with a strict size cap."""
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


def _parse_flashcards_json(raw: str) -> dict | None:
    """
    Parse LLM output into normalized flashcards JSON.
    Handles markdown code fences (```json ... ```), wrapper objects, and list/object shapes.
    Fallback: extract first JSON array [...] or object {...} from the raw string and parse.
    """
    text = raw.strip()
    if not text:
        return None
    # Strip markdown code fences
    fence = re.compile(r"^```(?:json)?\s*\n?", re.IGNORECASE)
    text = fence.sub("", text)
    text = re.sub(r"\n?```\s*$", "", text)
    text = text.strip()
    if not text:
        return None
    try:
        parsed = json.loads(text)
    except json.JSONDecodeError:
        # Fallback: find first [...] or {...} in the string and parse that
        for pattern in (r"\[[\s\S]*\]", r"\{[\s\S]*\}"):
            match = re.search(pattern, text)
            if match:
                try:
                    parsed = json.loads(match.group(0))
                    break
                except json.JSONDecodeError:
                    continue
        else:
            return None
    cards: list[dict] = []
    if isinstance(parsed, list):
        cards = parsed
    elif isinstance(parsed, dict):
        cards = parsed.get("flashcards") or parsed.get("cards") or []
        if not isinstance(cards, list):
            # Single object with question/answer
            if isinstance(parsed.get("question"), str) and isinstance(parsed.get("answer"), str):
                cards = [parsed]
            else:
                cards = []
    else:
        return None
    normalized: list[dict] = []
    for item in cards:
        if not isinstance(item, dict):
            continue
        q = item.get("question") or item.get("q")
        a = item.get("answer") or item.get("a")
        if q is not None and a is not None:
            normalized.append({"question": str(q).strip(), "answer": str(a).strip()})
    if not normalized:
        return None
    return {"flashcards": normalized}


def _generate_room_code() -> str:
    """Generate a unique room code (6-10 chars, uppercase alphanumeric)."""
    chars = string.ascii_uppercase + string.digits
    return "".join(secrets.choice(chars) for _ in range(8))


def _room_to_public(room, participants: list | None = None) -> RoomPublic:
    """Convert room model to RoomPublic with participants and optional owner_username."""
    part_list: list[RoomParticipantPublic] = []
    if participants is not None:
        for m in participants:
            part_list.append(
                RoomParticipantPublic(
                    id=m.user.id,
                    username=m.user.username,
                    full_name=m.user.full_name,
                    is_online=bool(m.is_online),
                )
            )
    else:
        for m in room.members:
            part_list.append(
                RoomParticipantPublic(
                    id=m.user.id,
                    username=m.user.username,
                    full_name=m.user.full_name,
                    is_online=bool(m.is_online),
                )
            )
    owner_username: str | None = None
    if hasattr(room, "owner") and room.owner is not None:
        owner_username = getattr(room.owner, "username", None)
    return RoomPublic(
        id=room.id,
        owner_id=room.owner_id,
        owner_username=owner_username,
        name=room.name,
        description=room.description,
        max_participants=room.max_participants,
        is_public=room.is_public,
        room_code=room.room_code,
        study_duration_minutes=room.session_duration_minutes,
        break_duration_minutes=room.break_duration_minutes,
        background_image_url=room.background_image_url,
        created_at=room.created_at,
        participants=part_list,
    )


async def _room_to_public_with_online(room) -> RoomPublic:
    """Convert room to RoomPublic and set online_count from WebSocket connections."""
    public = _room_to_public(room)
    count = await room_manager.connections.get_connection_count(room.id)
    return public.model_copy(update={"online_count": count})


@router.post("", response_model=RoomPublic)
async def create_room(
    req: RoomCreateRequest,
    session: AsyncSession = Depends(get_session),
    current_user: UserModel = Depends(get_current_user),
) -> RoomPublic:
    """
    Create a new study room.
    """
    repo = RoomRepository(session)

    for _ in range(10):
        room_code = _generate_room_code()
        try:
            RoomCode(room_code)
        except ValueError:
            continue

        existing = await repo.get_by_code(room_code)
        if existing is None:
            break
    else:
        raise ValidationError(
            code="room_code_generation_failed",
            message="Could not generate unique room code.",
            http_status=500,
        )

    password_hash: str | None = None
    if not req.is_public and req.password and req.password.strip():
        password_hash = hash_password(req.password)

    room = await repo.create_room(
        owner_id=current_user.id,
        name=req.name,
        description=req.description,
        max_participants=req.max_participants,
        is_public=req.is_public,
        room_code=room_code,
        study_duration_minutes=req.study_duration_minutes,
        break_duration_minutes=req.break_duration_minutes,
        password_hash=password_hash,
    )
    await repo.add_member(room.id, current_user.id, role="owner")
    await session.commit()
    room = await repo.get_by_id(room.id)
    return await _room_to_public_with_online(room)


@router.delete("/{room_id}", status_code=204)
async def delete_room(
    room_id: UUID,
    session: AsyncSession = Depends(get_session),
    current_user: UserModel = Depends(get_current_user),
) -> None:
    """
    Delete a room. Only the owner can delete.
    """
    repo = RoomRepository(session)
    room = await repo.get_by_id(room_id)
    if room is None:
        raise NotFoundError(
            code="room_not_found",
            message="Room not found.",
            http_status=404,
        )
    if room.owner_id != current_user.id:
        raise ForbiddenError(
            code="not_room_owner",
            message="Only the room owner can delete this room.",
            http_status=403,
        )
    await repo.delete_room(room_id)
    await session.commit()


@router.patch("/{room_id}", response_model=RoomPublic)
async def update_room(
    room_id: UUID,
    req: RoomUpdateRequest,
    session: AsyncSession = Depends(get_session),
    current_user: UserModel = Depends(get_current_user),
) -> RoomPublic:
    """
    Update mutable room settings. Only owner can update.
    """
    if (
        req.study_duration_minutes is None
        and req.break_duration_minutes is None
        and req.background_image_url is None
    ):
        raise ValidationError(
            code="no_update_fields",
            message="Provide at least one field to update.",
            http_status=400,
        )

    repo = RoomRepository(session)
    room = await repo.get_by_id(room_id)
    if room is None:
        raise NotFoundError(
            code="room_not_found",
            message="Room not found.",
            http_status=404,
        )
    if room.owner_id != current_user.id:
        raise ForbiddenError(
            code="not_room_owner",
            message="Only the room owner can update this room.",
            http_status=403,
        )

    await repo.update_room(
        room,
        study_duration_minutes=req.study_duration_minutes,
        break_duration_minutes=req.break_duration_minutes,
        background_image_url=req.background_image_url,
    )
    await session.commit()
    room = await repo.get_by_id(room_id)
    return await _room_to_public_with_online(room)


@router.get("/discover", response_model=RoomsListResponse)
async def discover_rooms(
    session: AsyncSession = Depends(get_session),
    current_user: UserModel = Depends(get_current_user),
    limit: int = Query(default=20, ge=1, le=100),
    min_online: int = Query(default=0, ge=0, le=100),
    search: str | None = Query(default=None, max_length=100),
    is_public: bool | None = Query(default=None),
    study_duration_minutes: int | None = Query(default=None, ge=1, le=180),
    break_duration_minutes: int | None = Query(default=None, ge=1, le=60),
    max_participants: int | None = Query(default=None, ge=2, le=50),
) -> RoomsListResponse:
    """
    List rooms for discovery. By default returns public rooms the user is not in.
    With min_online >= 1 returns only active rooms. Optional filters: search (room name or owner username),
    is_public, study/break duration, max_participants. Private rooms appear only if the user is a member.
    """
    repo = RoomRepository(session)
    # (a) Public rooms the user is not a member of (with optional filters)
    public_rooms = await repo.list_public_discover_filtered(
        exclude_user_id=current_user.id,
        limit=100,
        search=search.strip() if search and search.strip() else None,
        study_duration_minutes=study_duration_minutes,
        break_duration_minutes=break_duration_minutes,
        max_participants=max_participants,
    )
    # (b) Rooms the user is a member of (for including active private rooms in "show all")
    my_rooms = await repo.list_by_user(current_user.id, limit=100, offset=0)
    my_room_ids = {r.id for r in my_rooms}
    public_room_ids = {r.id for r in public_rooms}
    # Build candidate list: public discover + my rooms not already in public list (e.g. private)
    candidates: list[StudyRoomModel] = list(public_rooms)
    for r in my_rooms:
        if r.id not in public_room_ids:
            candidates.append(r)
    # Get online counts
    counts = await asyncio.gather(
        *[room_manager.connections.get_connection_count(r.id) for r in candidates]
    )
    # Build (room, count) and filter by min_online
    with_count = [(r, c) for r, c in zip(candidates, counts) if c >= min_online]
    # Apply is_public filter: True = only public, False = only private (and must be member), None = both
    if is_public is True:
        with_count = [(r, c) for r, c in with_count if r.is_public]
    elif is_public is False:
        with_count = [(r, c) for r, c in with_count if not r.is_public and r.id in my_room_ids]
    # Deduplicate by room id (keep first occurrence)
    seen: set[UUID] = set()
    deduped: list[tuple[StudyRoomModel, int]] = []
    for r, c in with_count:
        if r.id not in seen:
            seen.add(r.id)
            deduped.append((r, c))
    # Sort by online count descending
    deduped.sort(key=lambda x: -x[1])
    # Limit
    deduped = deduped[:limit]
    items = [
        _room_to_public(r).model_copy(update={"online_count": c})
        for r, c in deduped
    ]
    return RoomsListResponse(items=items)


@router.get("/{room_id}/preview", response_model=RoomPreviewPublic)
async def get_room_preview(
    room_id: UUID,
    session: AsyncSession = Depends(get_session),
    current_user: UserModel = Depends(get_current_user),
) -> RoomPreviewPublic:
    """
    Get room preview for non-members (invite/join flow).
    Returns 404 if user is already a member (use get_room instead).
    """
    repo = RoomRepository(session)
    room = await repo.get_by_id(room_id)
    if room is None:
        raise NotFoundError(
            code="room_not_found",
            message="Room not found.",
            http_status=404,
        )
    is_member = await repo.is_member(room.id, current_user.id)
    if is_member:
        raise NotFoundError(
            code="room_not_found",
            message="Use the full room endpoint for members.",
            http_status=404,
        )
    online_count = await room_manager.connections.get_connection_count(room.id)
    return RoomPreviewPublic(
        id=room.id,
        name=room.name,
        description=room.description,
        is_public=room.is_public,
        room_code=room.room_code,
        participant_count=len(room.members),
        max_participants=room.max_participants,
        study_duration_minutes=room.session_duration_minutes,
        break_duration_minutes=room.break_duration_minutes,
        background_image_url=room.background_image_url,
        online_count=online_count,
    )


@router.post("/{room_id}/join", response_model=RoomPublic)
async def join_room_by_id(
    room_id: UUID,
    session: AsyncSession = Depends(get_session),
    current_user: UserModel = Depends(get_current_user),
) -> RoomPublic:
    """
    Join a public room by id. Only works for public rooms.
    For private rooms, use POST /join with room code.
    """
    repo = RoomRepository(session)
    room = await repo.get_by_id(room_id)
    if room is None:
        raise NotFoundError(
            code="room_not_found",
            message="Room not found.",
            http_status=404,
        )
    if not room.is_public:
        raise ForbiddenError(
            code="room_private",
            message="This room is private. Use the room code to join.",
            http_status=403,
        )
    already_member = await repo.is_member(room.id, current_user.id)
    if already_member:
        room = await repo.get_by_id(room_id)
        return await _room_to_public_with_online(room)
    member_count = len(room.members)
    if member_count >= room.max_participants:
        raise ConflictError(
            code="room_full",
            message="Room is full.",
            http_status=409,
        )
    await repo.add_member(room.id, current_user.id, role="member")
    await session.commit()
    room = await repo.get_by_id(room.id)
    return await _room_to_public_with_online(room)


@router.get("", response_model=RoomsListResponse)
async def list_rooms(
    session: AsyncSession = Depends(get_session),
    current_user: UserModel = Depends(get_current_user),
) -> RoomsListResponse:
    """
    List rooms the current user is a member of.
    """
    repo = RoomRepository(session)
    rooms = await repo.list_by_user(current_user.id, limit=50, offset=0)
    counts = await asyncio.gather(
        *[room_manager.connections.get_connection_count(r.id) for r in rooms]
    )
    items = [
        _room_to_public(r).model_copy(update={"online_count": c})
        for r, c in zip(rooms, counts)
    ]
    return RoomsListResponse(items=items)


@router.post("/join", response_model=RoomPublic)
async def join_room(
    req: RoomJoinRequest,
    session: AsyncSession = Depends(get_session),
    current_user: UserModel = Depends(get_current_user),
) -> RoomPublic:
    """
    Join a room by room code.
    """
    room_code_raw = req.room_code.strip().upper()
    try:
        RoomCode(room_code_raw)
    except ValueError as e:
        raise ValidationError(
            code="invalid_room_code",
            message=str(e),
            http_status=400,
        )

    repo = RoomRepository(session)
    room = await repo.get_by_code(room_code_raw)
    if room is None:
        raise NotFoundError(
            code="room_not_found",
            message="Room not found with that code.",
            http_status=404,
        )

    if not room.is_public:
        if not (req.password and req.password.strip()):
            raise ForbiddenError(
                code="password_required",
                message="Password required to join this room.",
                http_status=403,
            )
        if not room.password_hash or not verify_password(req.password, room.password_hash):
            raise ForbiddenError(
                code="wrong_password",
                message="Wrong password.",
                http_status=403,
            )

    already_member = await repo.is_member(room.id, current_user.id)
    if already_member:
        room = await repo.get_by_code(room_code_raw)
        return await _room_to_public_with_online(room)

    member_count = len(room.members)
    if member_count >= room.max_participants:
        raise ConflictError(
            code="room_full",
            message="Room is full.",
            http_status=409,
        )

    await repo.add_member(room.id, current_user.id, role="member")
    await session.commit()
    room = await repo.get_by_id(room.id)
    return await _room_to_public_with_online(room)


@router.get("/{room_id}/chat", response_model=RoomChatListResponse)
async def get_room_chat(
    room_id: UUID,
    session: AsyncSession = Depends(get_session),
    current_user: UserModel = Depends(get_current_user),
    limit: int = 50,
    before_id: UUID | None = None,
) -> RoomChatListResponse:
    """Get room chat messages. Members only."""
    repo = RoomRepository(session)
    is_member = await repo.is_member(room_id, current_user.id)
    if not is_member:
        raise NotFoundError(
            code="room_not_found",
            message="Room not found.",
            http_status=404,
        )
    chat_repo = RoomChatRepository(session)
    messages = await chat_repo.list_messages(room_id, limit=limit, before_id=before_id)
    items = [
        RoomChatMessagePublic(
            id=m.id,
            user_id=m.user_id,
            username=m.user.username,
            content=m.content,
            created_at=m.created_at,
        )
        for m in messages
    ]
    return RoomChatListResponse(items=items)


@router.post("/{room_id}/chat", response_model=RoomChatMessagePublic)
async def send_room_chat(
    room_id: UUID,
    req: RoomChatSendRequest,
    session: AsyncSession = Depends(get_session),
    current_user: UserModel = Depends(get_current_user),
) -> RoomChatMessagePublic:
    """Send a chat message. Members only."""
    repo = RoomRepository(session)
    is_member = await repo.is_member(room_id, current_user.id)
    if not is_member:
        raise NotFoundError(
            code="room_not_found",
            message="Room not found.",
            http_status=404,
        )
    chat_repo = RoomChatRepository(session)
    msg = await chat_repo.create_message(
        room_id,
        current_user.id,
        InputSanitizer.sanitize_markdown(req.content),
    )
    await session.commit()
    return RoomChatMessagePublic(
        id=msg.id,
        user_id=msg.user_id,
        username=current_user.username,
        content=msg.content,
        created_at=msg.created_at,
    )


@router.get("/{room_id}", response_model=RoomPublic)
async def get_room(
    room_id: UUID,
    session: AsyncSession = Depends(get_session),
    current_user: UserModel = Depends(get_current_user),
) -> RoomPublic:
    """
    Get room details. User must be a member.
    """
    repo = RoomRepository(session)
    room = await repo.get_by_id(room_id)
    if room is None:
        raise NotFoundError(
            code="room_not_found",
            message="Room not found.",
            http_status=404,
        )

    is_member = await repo.is_member(room.id, current_user.id)
    if not is_member:
        raise NotFoundError(
            code="room_not_found",
            message="Room not found.",
            http_status=404,
        )

    return await _room_to_public_with_online(room)


@router.post("/{room_id}/background", response_model=RoomPublic)
async def upload_room_background(
    room_id: UUID,
    file: UploadFile = File(...),
    session: AsyncSession = Depends(get_session),
    current_user: UserModel = Depends(get_current_user),
) -> RoomPublic:
    """
    Upload a custom room background image. Only owner can update.
    """
    repo = RoomRepository(session)
    room = await repo.get_by_id(room_id)
    if room is None:
        raise NotFoundError(
            code="room_not_found",
            message="Room not found.",
            http_status=404,
        )
    if room.owner_id != current_user.id:
        raise ForbiddenError(
            code="not_room_owner",
            message="Only the room owner can update this room background.",
            http_status=403,
        )

    content = await _read_upload_limited(file, max_bytes=MAX_FILE_SIZE_BYTES)
    validated = validate_upload(content=content, declared_mime=file.content_type)
    if not validated.mime_type.startswith("image/"):
        raise ValidationError(
            code="background_type_not_allowed",
            message="Only image files are allowed for room backgrounds.",
            http_status=400,
        )

    storage = LocalFileStorage(root_dir=get_settings().upload_root_dir)
    stored = storage.save_bytes(
        content=content,
        original_filename=file.filename or "background",
        subdir=f"rooms/{room_id}/backgrounds",
    )
    await repo.update_room(room, background_image_url=stored.relative_path)
    await session.commit()
    refreshed = await repo.get_by_id(room_id)
    return await _room_to_public_with_online(refreshed)


@router.post("/{room_id}/ai/sources/upload", response_model=RoomKnowledgeSourcePublic)
async def upload_room_ai_source(
    room_id: UUID,
    file: UploadFile = File(...),
    session: AsyncSession = Depends(get_session),
    current_user: UserModel = Depends(get_current_user),
) -> RoomKnowledgeSourcePublic:
    """Upload a room knowledge source (pdf/txt/md) for grounded AI."""
    room_repo = RoomRepository(session)
    if not await room_repo.is_member(room_id, current_user.id):
        raise NotFoundError(code="room_not_found", message="Room not found.", http_status=404)

    content = await _read_upload_limited(file, max_bytes=MAX_FILE_SIZE_BYTES)
    validated = validate_upload(content=content, declared_mime=file.content_type)
    storage = LocalFileStorage(root_dir=get_settings().upload_root_dir)
    stored = storage.save_bytes(
        content=content,
        original_filename=file.filename or "source",
        subdir=f"rooms/{room_id}/ai_sources",
    )

    knowledge_repo = RoomKnowledgeRepository(session)
    source = await knowledge_repo.create_source(
        room_id=room_id,
        owner_id=current_user.id,
        source_type="pdf" if validated.mime_type == "application/pdf" else "text",
        title=file.filename or "source",
        file_path=stored.relative_path,
        status="ready",
    )

    extracted_text = ""
    if validated.mime_type == "application/pdf":
        try:
            import fitz

            doc = fitz.open(stored.absolute_path)
            pages = [doc[i].get_text() for i in range(len(doc))]
            doc.close()
            extracted_text = "\n\n".join(x for x in pages if x and x.strip())
        except Exception as exc:
            raise ValidationError(code="pdf_extract_failed", message=f"Could not parse PDF: {exc}", http_status=400) from exc
    else:
        try:
            extracted_text = content.decode("utf-8", errors="ignore")
        except Exception:
            extracted_text = ""
    if not extracted_text.strip():
        raise ValidationError(code="source_empty", message="Source has no extractable text.", http_status=400)

    chunks = _chunk_text(extracted_text, chunk_size=1000, overlap=120)
    await knowledge_repo.add_chunks(source_id=source.id, chunks=chunks)
    await AuditLogger(session).log_data_access(
        user_id=current_user.id,
        action="room_ai_source_upload",
        resource_type="room_knowledge_source",
        resource_id=source.id,
        metadata={"room_id": str(room_id), "source_type": source.source_type, "chunk_count": len(chunks)},
    )
    await session.commit()
    if get_settings().notebooklm_enabled:
        task = asyncio.create_task(_notebooklm_ingest_background_room(stored.absolute_path, room_id))
        _BACKGROUND_TASKS.add(task)
        task.add_done_callback(_BACKGROUND_TASKS.discard)
    return RoomKnowledgeSourcePublic.model_validate(source)


@router.get("/{room_id}/ai/sources", response_model=RoomKnowledgeSourcesListResponse)
async def list_room_ai_sources(
    room_id: UUID,
    session: AsyncSession = Depends(get_session),
    current_user: UserModel = Depends(get_current_user),
) -> RoomKnowledgeSourcesListResponse:
    """List room knowledge sources."""
    room_repo = RoomRepository(session)
    if not await room_repo.is_member(room_id, current_user.id):
        raise NotFoundError(code="room_not_found", message="Room not found.", http_status=404)
    items = await RoomKnowledgeRepository(session).list_sources_by_room(room_id)
    return RoomKnowledgeSourcesListResponse(items=[RoomKnowledgeSourcePublic.model_validate(x) for x in items])


@router.post("/{room_id}/ai/chat", response_model=RoomAIChatResponse)
async def room_ai_chat(
    room_id: UUID,
    req: RoomAIChatRequest,
    session: AsyncSession = Depends(get_session),
    current_user: UserModel = Depends(get_current_user),
) -> RoomAIChatResponse:
    """Room-grounded AI chat with citations."""
    room_repo = RoomRepository(session)
    if not await room_repo.is_member(room_id, current_user.id):
        raise NotFoundError(code="room_not_found", message="Room not found.", http_status=404)
    settings = get_settings()
    if settings.notebooklm_enabled:
        repo = AIChatRepository(session)
        thread = None
        if req.thread_id is not None:
            thread = await repo.get_room_session(req.thread_id, room_id)
            if thread is None:
                raise NotFoundError(code="room_ai_thread_not_found", message="Thread not found.", http_status=404)
            if thread.scope == "personal" and thread.user_id != current_user.id:
                raise NotFoundError(code="room_ai_thread_not_found", message="Thread not found.", http_status=404)
        else:
            thread = await repo.create_session(
                user_id=current_user.id,
                note_id=None,
                title=req.question[:80],
                model_name="notebooklm-proxy",
                room_id=room_id,
                scope=req.scope,
            )

        thread.updated_at = datetime.now(UTC).replace(tzinfo=None)
        try:
            query_result = await NotebookLMProxyService(settings).query(req.question)
        except AppError:
            raise
        except OSError as e:
            _log.warning("notebooklm_unavailable_room_ai room_id=%s: %s", room_id, str(e))
            thread_id, answer, citations = await chat_with_room_knowledge(
                session,
                user_id=current_user.id,
                room_id=room_id,
                prompt=req.question,
                scope=req.scope,
                chat_session_id=thread.id,
            )
            await AuditLogger(session).log_data_access(
                user_id=current_user.id,
                action="room_ai_chat",
                resource_type="room_ai_thread",
                resource_id=thread_id,
                metadata={"room_id": str(room_id), "scope": req.scope, "citations_count": len(citations), "source": "room_sources"},
            )
            await session.commit()
            return RoomAIChatResponse(
                thread_id=thread_id,
                scope=req.scope,
                answer=answer,
                citations=[RoomAICitation.model_validate(c) for c in citations],
                source="room_sources",
            )

        await repo.add_message(session_id=thread.id, role="user", content=req.question, tokens_used=None)
        source_zero = uuid.UUID("00000000-0000-0000-0000-000000000000")
        citations_payload: list[dict] = []
        response_citations: list[RoomAICitation] = []
        for idx, citation in enumerate(query_result["citations"]):
            payload = {
                "source_id": source_zero,
                "title": citation.get("title", "NotebookLM Source"),
                "chunk_index": idx,
                "page_number": None,
                "quote": citation.get("quote", ""),
            }
            citations_payload.append(payload)
            response_citations.append(RoomAICitation.model_validate(payload))

        await repo.add_message(
            session_id=thread.id,
            role="assistant",
            content=query_result["answer"],
            tokens_used=None,
            citations_json=citations_payload or None,
        )
        await AuditLogger(session).log_data_access(
            user_id=current_user.id,
            action="room_ai_chat",
            resource_type="room_ai_thread",
            resource_id=thread.id,
            metadata={"room_id": str(room_id), "scope": req.scope, "citations_count": len(response_citations)},
        )
        await session.commit()
        return RoomAIChatResponse(
            thread_id=thread.id,
            scope=req.scope,
            answer=query_result["answer"],
            citations=response_citations,
            source="notebooklm",
        )

    thread_id, answer, citations = await chat_with_room_knowledge(
        session,
        user_id=current_user.id,
        room_id=room_id,
        prompt=req.question,
        scope=req.scope,
        chat_session_id=req.thread_id,
    )
    await AuditLogger(session).log_data_access(
        user_id=current_user.id,
        action="room_ai_chat",
        resource_type="room_ai_thread",
        resource_id=thread_id,
        metadata={"room_id": str(room_id), "scope": req.scope, "citations_count": len(citations)},
    )
    await session.commit()
    return RoomAIChatResponse(
        thread_id=thread_id,
        scope=req.scope,
        answer=answer,
        citations=[RoomAICitation.model_validate(c) for c in citations],
        source="room_sources",
    )


async def _notebooklm_ingest_background_room(file_path: str, room_id: UUID) -> None:
    """Background task to ingest room sources in NotebookLM pipeline."""
    try:
        await NotebookLMProxyService().process_file(file_path)
        _log.info("notebooklm_ingest_completed_room", room_id=str(room_id), file_path=file_path)
    except Exception:
        _log.exception("notebooklm_ingest_failed_room", room_id=str(room_id), file_path=file_path)


@router.get("/{room_id}/ai/threads", response_model=AIChatSessionsListResponse)
async def list_room_ai_threads(
    room_id: UUID,
    scope: str = Query("personal"),
    session: AsyncSession = Depends(get_session),
    current_user: UserModel = Depends(get_current_user),
) -> AIChatSessionsListResponse:
    """List room AI threads by scope."""
    if scope not in {"shared", "personal"}:
        raise ValidationError(code="invalid_scope", message="scope must be shared or personal", http_status=400)
    room_repo = RoomRepository(session)
    if not await room_repo.is_member(room_id, current_user.id):
        raise NotFoundError(code="room_not_found", message="Room not found.", http_status=404)
    items = await AIChatRepository(session).list_room_sessions(
        room_id=room_id,
        user_id=current_user.id,
        scope=scope,
        limit=50,
        offset=0,
    )
    return AIChatSessionsListResponse(items=[AIChatSessionPublic.model_validate(x) for x in items])


@router.post("/{room_id}/ai/artifacts/{artifact_type}", response_model=RoomAIArtifactPublic)
async def generate_room_ai_artifact(
    room_id: UUID,
    artifact_type: str,
    req: RoomAIChatRequest,
    session: AsyncSession = Depends(get_session),
    current_user: UserModel = Depends(get_current_user),
) -> RoomAIArtifactPublic:
    """Generate room AI artifact: study-guide, flashcards, quiz."""
    if artifact_type not in {"study-guide", "flashcards", "quiz"}:
        raise ValidationError(code="artifact_type_invalid", message="Unsupported artifact type.", http_status=400)
    room_repo = RoomRepository(session)
    if not await room_repo.is_member(room_id, current_user.id):
        raise NotFoundError(code="room_not_found", message="Room not found.", http_status=404)

    knowledge_repo = RoomKnowledgeRepository(session)
    rows = await knowledge_repo.list_chunks_with_source(room_id)
    chunks_text = "\n\n".join(chunk.chunk_text for chunk, _source in rows[:20])
    if not chunks_text.strip():
        raise ValidationError(code="no_sources", message="No room sources available.", http_status=400)

    if artifact_type == "study-guide":
        instruction = "Create a concise study guide with sections and key points."
    elif artifact_type == "flashcards":
        instruction = (
            "Create 12 flashcards. Output only a JSON array of objects with keys 'question' and 'answer'. "
            "No markdown code fences, no other text. Example: [{\"question\": \"...\", \"answer\": \"...\"}]."
        )
    else:
        instruction = (
            "Create a short quiz of 10 questions with answers in markdown. "
            "One question per block: a line starting with '1. ' or '1) ' for the question, "
            "then exactly one line starting with '**Answer:**' or '**Απάντηση:**' for the answer. "
            "Do not use other formats."
        )

    client = OpenAICompatibleClient()
    llm = await client.chat_completion(
        model=get_settings().llm_default_model,
        messages=[
            LLMMessage(role="system", content="You are CozyStudy Room AI. Use only provided sources."),
            LLMMessage(role="user", content=f"{instruction}\n\nTopic: {req.question}\n\nSources:\n{chunks_text}"),
        ],
    )
    content = llm.content.strip()
    content_json: dict | None = None
    if artifact_type == "flashcards":
        content_json = _parse_flashcards_json(content)

    artifact = await knowledge_repo.create_artifact(
        room_id=room_id,
        created_by=current_user.id,
        artifact_type=artifact_type,
        title=f"{artifact_type} - {req.question[:60]}",
        content_markdown=content,
        content_json=content_json,
    )
    await AuditLogger(session).log_data_access(
        user_id=current_user.id,
        action="room_ai_artifact_generate",
        resource_type="room_ai_artifact",
        resource_id=artifact.id,
        metadata={"room_id": str(room_id), "artifact_type": artifact_type},
    )
    await session.commit()
    return RoomAIArtifactPublic.model_validate(artifact)


@router.post("/{room_id}/ai/audio-overview", response_model=RoomAIArtifactPublic)
async def generate_room_audio_overview(
    room_id: UUID,
    req: RoomAIChatRequest,
    session: AsyncSession = Depends(get_session),
    current_user: UserModel = Depends(get_current_user),
) -> RoomAIArtifactPublic:
    """
    Generate an audio overview script and store as artifact.
    """
    room_repo = RoomRepository(session)
    if not await room_repo.is_member(room_id, current_user.id):
        raise NotFoundError(code="room_not_found", message="Room not found.", http_status=404)

    knowledge_repo = RoomKnowledgeRepository(session)
    rows = await knowledge_repo.list_chunks_with_source(room_id)
    chunks_text = "\n\n".join(chunk.chunk_text for chunk, _source in rows[:20])
    if not chunks_text.strip():
        raise ValidationError(code="no_sources", message="No room sources available.", http_status=400)

    is_podcast_script = getattr(req, "audio_style", None) == "podcast"
    if is_podcast_script:
        system_prompt = (
            "Έγραψε σύντομο σενάριο podcast στα Ελληνικά με βάση τις πηγές. "
            "Μορφή: συζήτηση 2 ατόμων που συζητούν πάνω στο θέμα. "
            "Μην δίνουν λύσεις ή οδηγίες· απλά συζήτηση και ανταλλαγή απόψεων και ερωτήσεων. "
            "Κάθε φράση μια πρόταση ή δύο (όχι μακριές παράγραφους). "
            "Μην συμπεριλαμβάνεις ετικέτες ομιλητή (π.χ. Ομιλητής 1, Speaker 1)· έξοδος μόνο ο διάλογος, μια φράση ανά γραμμή."
        )
    else:
        system_prompt = (
            "Create a short podcast-style script in Greek from the provided study sources. "
            "Do not include speaker labels (e.g. Speaker 1, Εκφωνητής 1); output only the spoken dialogue."
        )

    client = OpenAICompatibleClient()
    llm = await client.chat_completion(
        model=get_settings().llm_default_model,
        messages=[
            LLMMessage(role="system", content=system_prompt),
            LLMMessage(role="user", content=f"Topic: {req.question}\n\nSources:\n{chunks_text}"),
        ],
    )
    script = strip_speaker_labels(llm.content.strip())
    upload_root = Path(get_settings().upload_root_dir).resolve()
    audio_dir = upload_root / "rooms" / str(room_id) / "ai_audio"
    audio_dir.mkdir(parents=True, exist_ok=True)

    rel_path: str | None = None
    if not is_podcast_script:
        try:
            audio_bytes = await generate_single_voice_mp3(script)
        except Exception:
            _log.exception("room_ai_audio_tts_failed room_id=%s user_id=%s", str(room_id), str(current_user.id))
            raise
        audio_path = audio_dir / f"overview_{uuid.uuid4().hex}_{current_user.id}.mp3"
        audio_path.write_bytes(audio_bytes)
        rel_path = str(audio_path.relative_to(upload_root)).replace("\\", "/")

    artifact = await knowledge_repo.create_artifact(
        room_id=room_id,
        created_by=current_user.id,
        artifact_type="audio_overview",
        title=f"audio overview - {req.question[:60]}" if not is_podcast_script else f"podcast script - {req.question[:60]}",
        content_markdown=script,
        audio_file_path=rel_path,
    )
    await AuditLogger(session).log_data_access(
        user_id=current_user.id,
        action="room_ai_audio_generate",
        resource_type="room_ai_artifact",
        resource_id=artifact.id,
        metadata={"room_id": str(room_id), "artifact_type": "audio_overview"},
    )
    await session.commit()
    return RoomAIArtifactPublic.model_validate(artifact)


@router.post("/{room_id}/ai/podcast", response_model=RoomAIArtifactPublic)
async def save_room_ai_podcast(
    room_id: UUID,
    req: RoomAIPodcastSaveRequest,
    session: AsyncSession = Depends(get_session),
    current_user: UserModel = Depends(get_current_user),
) -> RoomAIArtifactPublic:
    """
    Generate podcast MP3 from script and save as room AI artifact (artifact_type=podcast).
    """
    room_repo = RoomRepository(session)
    if not await room_repo.is_member(room_id, current_user.id):
        raise NotFoundError(code="room_not_found", message="Room not found.", http_status=404)

    try:
        audio_bytes = await generate_podcast_mp3(req.script)
    except Exception:
        _log.exception("room_ai_podcast_tts_failed room_id=%s user_id=%s", str(room_id), str(current_user.id))
        raise

    upload_root = Path(get_settings().upload_root_dir).resolve()
    audio_dir = upload_root / "rooms" / str(room_id) / "ai_audio"
    audio_dir.mkdir(parents=True, exist_ok=True)
    audio_path = audio_dir / f"podcast_{uuid.uuid4().hex}_{current_user.id}.mp3"
    audio_path.write_bytes(audio_bytes)
    rel_path = str(audio_path.relative_to(upload_root)).replace("\\", "/")

    title = (req.title or "Podcast").strip()[:200] or "Podcast"
    knowledge_repo = RoomKnowledgeRepository(session)
    artifact = await knowledge_repo.create_artifact(
        room_id=room_id,
        created_by=current_user.id,
        artifact_type="podcast",
        title=title,
        content_markdown=req.script,
        audio_file_path=rel_path,
    )
    await AuditLogger(session).log_data_access(
        user_id=current_user.id,
        action="room_ai_podcast_save",
        resource_type="room_ai_artifact",
        resource_id=artifact.id,
        metadata={"room_id": str(room_id), "artifact_type": "podcast"},
    )
    await session.commit()
    return RoomAIArtifactPublic.model_validate(artifact)


@router.get("/{room_id}/ai/artifacts", response_model=RoomAIArtifactsListResponse)
async def list_room_ai_artifacts(
    room_id: UUID,
    artifact_type: str | None = Query(None),
    session: AsyncSession = Depends(get_session),
    current_user: UserModel = Depends(get_current_user),
) -> RoomAIArtifactsListResponse:
    """List generated room AI artifacts."""
    room_repo = RoomRepository(session)
    if not await room_repo.is_member(room_id, current_user.id):
        raise NotFoundError(code="room_not_found", message="Room not found.", http_status=404)
    items = await RoomKnowledgeRepository(session).list_artifacts_by_room(room_id, artifact_type=artifact_type)
    return RoomAIArtifactsListResponse(items=[RoomAIArtifactPublic.model_validate(x) for x in items])


@router.get("/{room_id}/ai/artifacts/{artifact_id}", response_model=RoomAIArtifactPublic)
async def get_room_ai_artifact(
    room_id: UUID,
    artifact_id: UUID,
    session: AsyncSession = Depends(get_session),
    current_user: UserModel = Depends(get_current_user),
) -> RoomAIArtifactPublic:
    """Get one generated room AI artifact."""
    room_repo = RoomRepository(session)
    if not await room_repo.is_member(room_id, current_user.id):
        raise NotFoundError(code="room_not_found", message="Room not found.", http_status=404)

    artifact = await RoomKnowledgeRepository(session).get_artifact_by_room(room_id=room_id, artifact_id=artifact_id)
    if artifact is None:
        raise NotFoundError(code="artifact_not_found", message="Artifact not found.", http_status=404)
    return RoomAIArtifactPublic.model_validate(artifact)


@router.delete("/{room_id}/ai/artifacts/{artifact_id}")
async def delete_room_ai_artifact(
    room_id: UUID,
    artifact_id: UUID,
    session: AsyncSession = Depends(get_session),
    current_user: UserModel = Depends(get_current_user),
) -> dict[str, str]:
    """Delete one generated room AI artifact."""
    room_repo = RoomRepository(session)
    if not await room_repo.is_member(room_id, current_user.id):
        raise NotFoundError(code="room_not_found", message="Room not found.", http_status=404)

    knowledge_repo = RoomKnowledgeRepository(session)
    artifact = await knowledge_repo.get_artifact_by_room(room_id=room_id, artifact_id=artifact_id)
    if artifact is None:
        raise NotFoundError(code="artifact_not_found", message="Artifact not found.", http_status=404)

    if artifact.audio_file_path:
        upload_root = Path(get_settings().upload_root_dir).resolve()
        artifact_abs_path = (upload_root / artifact.audio_file_path).resolve()
        try:
            if artifact_abs_path.is_file() and str(artifact_abs_path).startswith(str(upload_root)):
                artifact_abs_path.unlink(missing_ok=True)
        except Exception:
            _log.exception("room_ai_artifact_audio_delete_failed", room_id=str(room_id), artifact_id=str(artifact_id))

    await knowledge_repo.delete_artifact_by_room(room_id=room_id, artifact_id=artifact_id)
    await AuditLogger(session).log_data_access(
        user_id=current_user.id,
        action="room_ai_artifact_delete",
        resource_type="room_ai_artifact",
        resource_id=artifact_id,
        metadata={"room_id": str(room_id), "artifact_type": artifact.artifact_type},
    )
    await session.commit()
    return {"status": "deleted"}
