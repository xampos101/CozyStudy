"""
Conversations API: DMs and group chats, messages, participants.
"""

from __future__ import annotations

from uuid import UUID

from fastapi import APIRouter, Depends, File, Query, UploadFile
from sqlalchemy.ext.asyncio import AsyncSession

from cozystudy.app.application.services.file_validator import MAX_FILE_SIZE_BYTES, validate_upload
from cozystudy.app.config import get_settings
from cozystudy.app.infrastructure.database.base import get_session
from cozystudy.app.infrastructure.database.repositories.conversation_repository import ConversationRepository
from cozystudy.app.infrastructure.database.repositories.friend_repository import FriendRepository
from cozystudy.app.infrastructure.external.storage.file_storage import LocalFileStorage
from cozystudy.app.infrastructure.security.input_sanitizer import InputSanitizer
from cozystudy.app.presentation.middleware.auth_middleware import get_current_user
from cozystudy.app.presentation.schemas.conversation import (
    AddParticipantRequest,
    ConversationCreateRequest,
    ConversationListResponse,
    ConversationParticipantPublic,
    ConversationPublic,
    ConversationUpdateRequest,
    MessageCreateRequest,
    MessageListResponse,
    MessagePublic,
)
from cozystudy.app.presentation.schemas.friend import UserSummary
from cozystudy.app.shared.exceptions import ForbiddenError, NotFoundError, ValidationError
from cozystudy.app.infrastructure.database.models.user import UserModel


router = APIRouter(prefix="/conversations", tags=["conversations"])

_CONVERSATION_NOT_FOUND = "Conversation not found."


def _user_summary(user) -> UserSummary:
    return UserSummary(id=user.id, username=user.username, full_name=user.full_name, avatar_url=user.avatar_url)


def _message_to_public(msg) -> MessagePublic:
    return MessagePublic(
        id=msg.id,
        conversation_id=msg.conversation_id,
        sender_id=msg.sender_id,
        content=msg.content,
        created_at=msg.created_at,
        sender=_user_summary(msg.sender) if getattr(msg, "sender", None) else None,
    )


def _participant_to_public(participant) -> dict:
    return {
        "user_id": participant.user_id,
        "role": participant.role,
        "user": _user_summary(participant.user) if participant.user else None,
    }


def _conv_to_public(conv, last_message=None) -> ConversationPublic:
    participants = [_participant_to_public(p) for p in (conv.participants or [])]
    creator_id = next((p.user_id for p in (conv.participants or []) if p.role == "creator"), None)
    last_msg = _message_to_public(last_message) if last_message else None
    return ConversationPublic(
        id=conv.id,
        type=conv.type,
        name=conv.name,
        image_url=conv.image_url,
        created_at=conv.created_at,
        updated_at=conv.updated_at,
        participants=[ConversationParticipantPublic(**p) for p in participants],
        creator_id=creator_id,
        last_message=last_msg,
    )


async def _read_upload_limited(upload: UploadFile, *, max_bytes: int) -> bytes:
    chunks = []
    total = 0
    while chunk := await upload.read(64 * 1024):
        total += len(chunk)
        if total > max_bytes:
            raise ValidationError(
                code="file_too_large",
                message="File exceeds maximum allowed size.",
                http_status=400,
            )
        chunks.append(chunk)
    return b"".join(chunks)


@router.get("", response_model=ConversationListResponse)
async def list_conversations(
    session: AsyncSession = Depends(get_session),
    current_user: UserModel = Depends(get_current_user),
) -> ConversationListResponse:
    """List conversations for the current user with last message preview."""
    repo = ConversationRepository(session)
    convs = await repo.list_for_user(current_user.id)
    items = []
    for conv in convs:
        last_msg = await repo.get_last_message(conv.id)
        items.append(_conv_to_public(conv, last_msg))
    return ConversationListResponse(items=items)


@router.post("", response_model=ConversationPublic)
async def create_conversation(
    body: ConversationCreateRequest,
    session: AsyncSession = Depends(get_session),
    current_user: UserModel = Depends(get_current_user),
) -> ConversationPublic:
    """Create a DM (with a friend) or group (name + list of friends)."""
    repo = ConversationRepository(session)
    friend_repo = FriendRepository(session)
    if body.type == "dm":
        if not body.other_user_id:
            raise ValidationError(
                code="other_user_required",
                message="other_user_id is required for DM.",
                http_status=400,
            )
        if body.other_user_id == current_user.id:
            raise ValidationError(
                code="cannot_dm_self",
                message="You cannot start a DM with yourself.",
                http_status=400,
            )
        if not await friend_repo.are_friends(current_user.id, body.other_user_id):
            raise ForbiddenError(
                code="not_friends",
                message="You can only start a DM with a friend.",
                http_status=403,
            )
        conv = await repo.get_or_create_dm(current_user.id, body.other_user_id)
    else:
        name = (body.name or "").strip() or "Group"
        participant_ids = list(body.participant_user_ids or [])
        for uid in participant_ids:
            if uid == current_user.id:
                continue
            if not await friend_repo.are_friends(current_user.id, uid):
                raise ValidationError(
                    code="not_friends",
                    message="All participants must be your friends.",
                    http_status=400,
                )
        conv = await repo.create_group(current_user.id, name, participant_ids)
    await session.commit()
    conv = await repo.get_by_id(conv.id) or conv
    last_msg = await repo.get_last_message(conv.id)
    return _conv_to_public(conv, last_msg)


@router.get("/{conversation_id}", response_model=ConversationPublic)
async def get_conversation(
    conversation_id: UUID,
    session: AsyncSession = Depends(get_session),
    current_user: UserModel = Depends(get_current_user),
) -> ConversationPublic:
    """Get a conversation (participants only)."""
    repo = ConversationRepository(session)
    conv = await repo.get_by_id(conversation_id)
    if conv is None:
        raise NotFoundError(code="conversation_not_found", message=_CONVERSATION_NOT_FOUND, http_status=404)
    if not await repo.is_participant(conversation_id, current_user.id):
        raise NotFoundError(code="conversation_not_found", message=_CONVERSATION_NOT_FOUND, http_status=404)
    last_msg = await repo.get_last_message(conversation_id)
    return _conv_to_public(conv, last_msg)


@router.patch("/{conversation_id}", response_model=ConversationPublic)
async def update_conversation(
    conversation_id: UUID,
    body: ConversationUpdateRequest,
    session: AsyncSession = Depends(get_session),
    current_user: UserModel = Depends(get_current_user),
) -> ConversationPublic:
    """Update group name and/or image_url (creator only)."""
    repo = ConversationRepository(session)
    conv = await repo.get_by_id(conversation_id)
    if conv is None:
        raise NotFoundError(code="conversation_not_found", message=_CONVERSATION_NOT_FOUND, http_status=404)
    if conv.type != "group":
        raise ValidationError(
            code="dm_not_updatable",
            message="Only group conversations can be updated.",
            http_status=400,
        )
    if not await repo.is_creator(conversation_id, current_user.id):
        raise ForbiddenError(
            code="not_creator",
            message="Only the group creator can update the conversation.",
            http_status=403,
        )
    updates = {}
    if body.name is not None:
        updates["name"] = body.name
    if body.image_url is not None:
        updates["image_url"] = body.image_url
    if updates:
        await repo.update_conversation(conversation_id, name=updates.get("name"), image_url=updates.get("image_url"))
    await session.commit()
    conv = await repo.get_by_id(conversation_id) or conv
    last_msg = await repo.get_last_message(conversation_id)
    return _conv_to_public(conv, last_msg)


@router.post("/{conversation_id}/participants", response_model=ConversationPublic)
async def add_participant(
    conversation_id: UUID,
    body: AddParticipantRequest,
    session: AsyncSession = Depends(get_session),
    current_user: UserModel = Depends(get_current_user),
) -> ConversationPublic:
    """Add a participant (creator only; must be friend)."""
    repo = ConversationRepository(session)
    friend_repo = FriendRepository(session)
    conv = await repo.get_by_id(conversation_id)
    if conv is None:
        raise NotFoundError(code="conversation_not_found", message=_CONVERSATION_NOT_FOUND, http_status=404)
    if conv.type != "group":
        raise ValidationError(
            code="dm_no_participants",
            message="DMs cannot have participants added.",
            http_status=400,
        )
    if not await repo.is_creator(conversation_id, current_user.id):
        raise ForbiddenError(
            code="not_creator",
            message="Only the group creator can add participants.",
            http_status=403,
        )
    if not await friend_repo.are_friends(current_user.id, body.user_id):
        raise ValidationError(
            code="not_friends",
            message="You can only add friends to the group.",
            http_status=400,
        )
    added = await repo.add_participant(conversation_id, body.user_id)
    if not added:
        raise ValidationError(
            code="already_participant",
            message="User is already in the conversation.",
            http_status=400,
        )
    await session.commit()
    conv = await repo.get_by_id(conversation_id) or conv
    last_msg = await repo.get_last_message(conversation_id)
    return _conv_to_public(conv, last_msg)


@router.delete("/{conversation_id}/participants/{user_id}", status_code=204)
async def remove_participant(
    conversation_id: UUID,
    user_id: UUID,
    session: AsyncSession = Depends(get_session),
    current_user: UserModel = Depends(get_current_user),
) -> None:
    """Remove a participant (creator can remove anyone; user can leave by removing self)."""
    repo = ConversationRepository(session)
    conv = await repo.get_by_id(conversation_id, load_participants=False)
    if conv is None:
        raise NotFoundError(code="conversation_not_found", message=_CONVERSATION_NOT_FOUND, http_status=404)
    is_creator = await repo.is_creator(conversation_id, current_user.id)
    if user_id != current_user.id and not is_creator:
        raise ForbiddenError(
            code="cannot_remove_other",
            message="Only the creator can remove other participants.",
            http_status=403,
        )
    removed = await repo.remove_participant(conversation_id, user_id)
    if not removed:
        raise NotFoundError(
            code="participant_not_found",
            message="Participant not found in this conversation.",
            http_status=404,
        )
    await session.commit()


@router.post("/{conversation_id}/messages", response_model=MessagePublic)
async def send_message(
    conversation_id: UUID,
    body: MessageCreateRequest,
    session: AsyncSession = Depends(get_session),
    current_user: UserModel = Depends(get_current_user),
) -> MessagePublic:
    """Send a message (participants only). Content sanitized and length-limited."""
    repo = ConversationRepository(session)
    if not await repo.is_participant(conversation_id, current_user.id):
        raise NotFoundError(code="conversation_not_found", message=_CONVERSATION_NOT_FOUND, http_status=404)
    content = InputSanitizer.sanitize_plain_text(body.content)
    if not content:
        raise ValidationError(
            code="empty_content",
            message="Message content cannot be empty.",
            http_status=400,
        )
    msg = await repo.add_message(conversation_id, current_user.id, content)
    await session.commit()
    await session.refresh(msg)
    if getattr(msg, "sender", None) is None:
        sender = await session.get(UserModel, msg.sender_id)
        if sender:
            msg.sender = sender
    return _message_to_public(msg)


@router.get("/{conversation_id}/messages", response_model=MessageListResponse)
async def list_messages(
    conversation_id: UUID,
    limit: int = Query(50, ge=1, le=100),
    before_id: UUID | None = Query(None),
    session: AsyncSession = Depends(get_session),
    current_user: UserModel = Depends(get_current_user),
) -> MessageListResponse:
    """List messages (participants only), newest first; before_id for pagination."""
    repo = ConversationRepository(session)
    if not await repo.is_participant(conversation_id, current_user.id):
        raise NotFoundError(code="conversation_not_found", message=_CONVERSATION_NOT_FOUND, http_status=404)
    msgs = await repo.list_messages(conversation_id, limit=limit, before_id=before_id)
    return MessageListResponse(items=[_message_to_public(m) for m in msgs])


@router.post("/{conversation_id}/image", response_model=ConversationPublic)
async def upload_conversation_image(
    conversation_id: UUID,
    file: UploadFile = File(...),
    session: AsyncSession = Depends(get_session),
    current_user: UserModel = Depends(get_current_user),
) -> ConversationPublic:
    """Upload group image (creator only)."""
    repo = ConversationRepository(session)
    conv = await repo.get_by_id(conversation_id, load_participants=False)
    if conv is None:
        raise NotFoundError(code="conversation_not_found", message=_CONVERSATION_NOT_FOUND, http_status=404)
    if conv.type != "group":
        raise ValidationError(
            code="dm_no_image",
            message="Only group conversations have an image.",
            http_status=400,
        )
    if not await repo.is_creator(conversation_id, current_user.id):
        raise ForbiddenError(
            code="not_creator",
            message="Only the group creator can upload the image.",
            http_status=403,
        )
    content = await _read_upload_limited(file, max_bytes=MAX_FILE_SIZE_BYTES)
    validate_upload(content=content, declared_mime=file.content_type)
    if not (file.content_type or "").startswith("image/"):
        raise ValidationError(
            code="image_required",
            message="Only image files are allowed.",
            http_status=400,
        )
    storage = LocalFileStorage(root_dir=get_settings().upload_root_dir)
    stored = storage.save_bytes(
        content=content,
        original_filename=file.filename or "image",
        subdir=f"conversations/{conversation_id}",
    )
    await repo.update_conversation(conversation_id, image_url=stored.relative_path)
    await session.commit()
    conv = await repo.get_by_id(conversation_id) or conv
    last_msg = await repo.get_last_message(conversation_id)
    return _conv_to_public(conv, last_msg)
