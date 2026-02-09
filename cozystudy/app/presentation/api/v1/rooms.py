"""
Rooms API routes (v1): create, list, join, get.
"""

from __future__ import annotations

import secrets
import string
from uuid import UUID

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from cozystudy.app.domain.value_objects.room_code import RoomCode
from cozystudy.app.infrastructure.database.base import get_session
from cozystudy.app.infrastructure.database.repositories.room_chat_repository import RoomChatRepository
from cozystudy.app.infrastructure.database.repositories.room_repository import RoomRepository
from cozystudy.app.presentation.middleware.auth_middleware import get_current_user
from cozystudy.app.presentation.schemas.room import (
    RoomChatListResponse,
    RoomChatMessagePublic,
    RoomChatSendRequest,
    RoomCreateRequest,
    RoomJoinRequest,
    RoomParticipantPublic,
    RoomPreviewPublic,
    RoomPublic,
    RoomsListResponse,
)
from cozystudy.app.infrastructure.database.models.user import UserModel
from cozystudy.app.shared.exceptions import ForbiddenError, NotFoundError, ValidationError, ConflictError


router = APIRouter(prefix="/rooms", tags=["rooms"])


def _generate_room_code() -> str:
    """Generate a unique room code (6-10 chars, uppercase alphanumeric)."""
    chars = string.ascii_uppercase + string.digits
    return "".join(secrets.choice(chars) for _ in range(8))


def _room_to_public(room, participants: list | None = None) -> RoomPublic:
    """Convert room model to RoomPublic with participants."""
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
    return RoomPublic(
        id=room.id,
        owner_id=room.owner_id,
        name=room.name,
        description=room.description,
        max_participants=room.max_participants,
        is_public=room.is_public,
        room_code=room.room_code,
        created_at=room.created_at,
        participants=part_list,
    )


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

    room = await repo.create_room(
        owner_id=current_user.id,
        name=req.name,
        description=req.description,
        max_participants=req.max_participants,
        is_public=req.is_public,
        room_code=room_code,
    )
    await repo.add_member(room.id, current_user.id, role="owner")
    await session.commit()
    room = await repo.get_by_id(room.id)
    return _room_to_public(room)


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


@router.get("/discover", response_model=RoomsListResponse)
async def discover_rooms(
    session: AsyncSession = Depends(get_session),
    current_user: UserModel = Depends(get_current_user),
    limit: int = 20,
) -> RoomsListResponse:
    """
    List public rooms the user is not a member of (for discovery).
    """
    repo = RoomRepository(session)
    rooms = await repo.list_public_discover(exclude_user_id=current_user.id, limit=limit)
    items = [_room_to_public(r) for r in rooms]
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
    return RoomPreviewPublic(
        id=room.id,
        name=room.name,
        description=room.description,
        is_public=room.is_public,
        room_code=room.room_code,
        participant_count=len(room.members),
        max_participants=room.max_participants,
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
        return _room_to_public(room)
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
    return _room_to_public(room)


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
    items = [_room_to_public(r) for r in rooms]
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

    already_member = await repo.is_member(room.id, current_user.id)
    if already_member:
        room = await repo.get_by_code(room_code_raw)
        return _room_to_public(room)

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
    return _room_to_public(room)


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
    msg = await chat_repo.create_message(room_id, current_user.id, req.content)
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

    return _room_to_public(room)
