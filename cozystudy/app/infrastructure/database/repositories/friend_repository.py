"""
Friend request repository.
"""

from __future__ import annotations

import uuid

from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from cozystudy.app.infrastructure.database.models.friend_request import FriendRequestModel
from cozystudy.app.infrastructure.database.models.user import UserModel


class FriendRepository:
    """
    Repository for friend requests and friend list.
    """

    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def create_request(self, sender_id: uuid.UUID, receiver_id: uuid.UUID) -> FriendRequestModel:
        """Create a pending friend request. Caller must ensure no duplicate and not self."""
        req = FriendRequestModel(sender_id=sender_id, receiver_id=receiver_id, status="pending")
        self._session.add(req)
        await self._session.flush()
        await self._session.refresh(req)
        return req

    async def get_pending_between(self, user_a: uuid.UUID, user_b: uuid.UUID) -> FriendRequestModel | None:
        """Get pending request between two users (either direction)."""
        stmt = select(FriendRequestModel).where(
            FriendRequestModel.status == "pending",
            or_(
                (FriendRequestModel.sender_id == user_a) & (FriendRequestModel.receiver_id == user_b),
                (FriendRequestModel.sender_id == user_b) & (FriendRequestModel.receiver_id == user_a),
            ),
        )
        result = await self._session.execute(stmt)
        return result.scalar_one_or_none()

    async def get_by_id(self, request_id: uuid.UUID) -> FriendRequestModel | None:
        """Get a friend request by id (with sender and receiver loaded)."""
        stmt = (
            select(FriendRequestModel)
            .options(
                selectinload(FriendRequestModel.sender),
                selectinload(FriendRequestModel.receiver),
            )
            .where(FriendRequestModel.id == request_id)
        )
        result = await self._session.execute(stmt)
        return result.scalar_one_or_none()

    async def list_requests_for_user(
        self, user_id: uuid.UUID, direction: str = "incoming"
    ) -> list[FriendRequestModel]:
        """List pending requests: incoming (receiver_id=user), outgoing (sender_id=user), or all."""
        stmt = (
            select(FriendRequestModel)
            .options(
                selectinload(FriendRequestModel.sender),
                selectinload(FriendRequestModel.receiver),
            )
            .where(FriendRequestModel.status == "pending")
        )
        if direction == "incoming":
            stmt = stmt.where(FriendRequestModel.receiver_id == user_id)
        elif direction == "outgoing":
            stmt = stmt.where(FriendRequestModel.sender_id == user_id)
        else:
            stmt = stmt.where(
                (FriendRequestModel.sender_id == user_id) | (FriendRequestModel.receiver_id == user_id)
            )
        stmt = stmt.order_by(FriendRequestModel.created_at.desc())
        result = await self._session.execute(stmt)
        return list(result.scalars().unique().all())

    async def accept_request(self, request_id: uuid.UUID, user_id: uuid.UUID) -> FriendRequestModel | None:
        """Accept a request; only receiver can. Returns updated request or None if not found/wrong user."""
        req = await self.get_by_id(request_id)
        if req is None or req.receiver_id != user_id or req.status != "pending":
            return None
        req.status = "accepted"
        await self._session.flush()
        await self._session.refresh(req)
        return req

    async def reject_request(self, request_id: uuid.UUID, user_id: uuid.UUID) -> FriendRequestModel | None:
        """Reject a request; only receiver can. Returns updated request or None."""
        req = await self.get_by_id(request_id)
        if req is None or req.receiver_id != user_id or req.status != "pending":
            return None
        req.status = "rejected"
        await self._session.flush()
        await self._session.refresh(req)
        return req

    async def are_friends(self, user_id_1: uuid.UUID, user_id_2: uuid.UUID) -> bool:
        """True if there is an accepted request between the two users."""
        stmt = select(FriendRequestModel).where(
            FriendRequestModel.status == "accepted",
            or_(
                (FriendRequestModel.sender_id == user_id_1) & (FriendRequestModel.receiver_id == user_id_2),
                (FriendRequestModel.sender_id == user_id_2) & (FriendRequestModel.receiver_id == user_id_1),
            ),
        )
        result = await self._session.execute(stmt)
        return result.scalar_one_or_none() is not None

    async def list_friends(self, user_id: uuid.UUID) -> list[UserModel]:
        """List users who are friends with user_id (accepted request in either direction)."""
        # Other user id: if I'm sender, friend is receiver; if I'm receiver, friend is sender
        sub_sent = select(FriendRequestModel.receiver_id).where(
            FriendRequestModel.sender_id == user_id, FriendRequestModel.status == "accepted"
        )
        sub_received = select(FriendRequestModel.sender_id).where(
            FriendRequestModel.receiver_id == user_id, FriendRequestModel.status == "accepted"
        )
        stmt = select(UserModel).where(
            or_(UserModel.id.in_(sub_sent), UserModel.id.in_(sub_received))
        )
        result = await self._session.execute(stmt)
        return list(result.scalars().unique().all())
