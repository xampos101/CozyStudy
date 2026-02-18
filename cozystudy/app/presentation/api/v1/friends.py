"""
Friends API: friend requests and friend list.
"""

from __future__ import annotations

from uuid import UUID

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from cozystudy.app.infrastructure.database.base import get_session
from cozystudy.app.infrastructure.database.repositories.friend_repository import FriendRepository
from cozystudy.app.infrastructure.websocket.presence_store import presence_store
from cozystudy.app.presentation.middleware.auth_middleware import get_current_user
from cozystudy.app.presentation.schemas.friend import (
    FriendListResponse,
    FriendPublic,
    FriendRequestCreateRequest,
    FriendRequestListResponse,
    FriendRequestPublic,
    UserSummary,
)
from cozystudy.app.shared.exceptions import ConflictError, ForbiddenError, NotFoundError, ValidationError


router = APIRouter(prefix="/friends", tags=["friends"])


def _user_summary(user) -> UserSummary:
    return UserSummary(id=user.id, username=user.username, full_name=user.full_name, avatar_url=user.avatar_url)


def _request_to_public(req) -> FriendRequestPublic:
    return FriendRequestPublic(
        id=req.id,
        sender_id=req.sender_id,
        receiver_id=req.receiver_id,
        status=req.status,
        created_at=req.created_at,
        sender=_user_summary(req.sender) if req.sender else None,
        receiver=_user_summary(req.receiver) if req.receiver else None,
    )


@router.post("/requests", response_model=FriendRequestPublic)
async def create_friend_request(
    body: FriendRequestCreateRequest,
    session: AsyncSession = Depends(get_session),
    current_user=Depends(get_current_user),
) -> FriendRequestPublic:
    """Send a friend request. Fails if self, already friends, or duplicate pending."""
    repo = FriendRepository(session)
    if body.receiver_id == current_user.id:
        raise ValidationError(code="cannot_request_self", message="You cannot send a friend request to yourself.", http_status=400)
    if await repo.are_friends(current_user.id, body.receiver_id):
        raise ConflictError(code="already_friends", message="You are already friends.", http_status=409)
    existing = await repo.get_pending_between(current_user.id, body.receiver_id)
    if existing is not None:
        raise ConflictError(
            code="request_exists",
            message="A pending request already exists between you and this user.",
            http_status=409,
        )
    req = await repo.create_request(current_user.id, body.receiver_id)
    await session.commit()
    req = await repo.get_by_id(req.id) or req
    return _request_to_public(req)


@router.get("/requests", response_model=FriendRequestListResponse)
async def list_friend_requests(
    direction: str = Query("incoming", regex="^(incoming|outgoing|all)$"),
    session: AsyncSession = Depends(get_session),
    current_user=Depends(get_current_user),
) -> FriendRequestListResponse:
    """List pending friend requests (incoming, outgoing, or all)."""
    repo = FriendRepository(session)
    requests = await repo.list_requests_for_user(current_user.id, direction=direction)
    items = [_request_to_public(r) for r in requests]
    return FriendRequestListResponse(items=items)


@router.post("/requests/{request_id}/accept", response_model=FriendRequestPublic)
async def accept_friend_request(
    request_id: UUID,
    session: AsyncSession = Depends(get_session),
    current_user=Depends(get_current_user),
) -> FriendRequestPublic:
    """Accept a friend request (receiver only)."""
    repo = FriendRepository(session)
    req = await repo.accept_request(request_id, current_user.id)
    if req is None:
        raise NotFoundError(code="request_not_found", message="Friend request not found or already handled.", http_status=404)
    await session.commit()
    req = await repo.get_by_id(req.id) or req
    return _request_to_public(req)


@router.post("/requests/{request_id}/reject", response_model=FriendRequestPublic)
async def reject_friend_request(
    request_id: UUID,
    session: AsyncSession = Depends(get_session),
    current_user=Depends(get_current_user),
) -> FriendRequestPublic:
    """Reject a friend request (receiver only)."""
    repo = FriendRepository(session)
    req = await repo.reject_request(request_id, current_user.id)
    if req is None:
        raise NotFoundError(code="request_not_found", message="Friend request not found or already handled.", http_status=404)
    await session.commit()
    req = await repo.get_by_id(req.id) or req
    return _request_to_public(req)


@router.get("", response_model=FriendListResponse)
async def list_friends(
    session: AsyncSession = Depends(get_session),
    current_user=Depends(get_current_user),
) -> FriendListResponse:
    """List current user's friends. Online status from presence store."""
    repo = FriendRepository(session)
    friends = await repo.list_friends(current_user.id)
    online_ids = presence_store.online_ids()
    items = [
        FriendPublic(user=_user_summary(u), online=u.id in online_ids)
        for u in friends
    ]
    return FriendListResponse(items=items)
