"""
Study room repository.
"""

from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from cozystudy.app.infrastructure.database.models.study_room import RoomMemberModel, StudyRoomModel


class RoomRepository:
    """
    Repository for study room persistence.

    Args:
        session: AsyncSession instance.
    """

    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def get_by_id(self, room_id: uuid.UUID) -> StudyRoomModel | None:
        """
        Fetch a room by id.

        Args:
            room_id: Room UUID.

        Returns:
            StudyRoomModel | None: Room if found.
        """

        res = await self._session.execute(select(StudyRoomModel).where(StudyRoomModel.id == room_id))
        return res.scalar_one_or_none()

    async def get_by_code(self, room_code: str) -> StudyRoomModel | None:
        """
        Fetch a room by join code.

        Args:
            room_code: Room code.

        Returns:
            StudyRoomModel | None: Room if found.
        """

        res = await self._session.execute(select(StudyRoomModel).where(StudyRoomModel.room_code == room_code))
        return res.scalar_one_or_none()

    async def create_room(
        self,
        owner_id: uuid.UUID,
        name: str,
        description: str | None,
        max_participants: int,
        is_public: bool,
        room_code: str,
    ) -> StudyRoomModel:
        """
        Create a study room.

        Args:
            owner_id: Owner user UUID.
            name: Room name.
            description: Optional description.
            max_participants: Maximum participants.
            is_public: Public flag.
            room_code: Join code (already validated/generated).

        Returns:
            StudyRoomModel: Created room.
        """

        now = datetime.utcnow()
        room = StudyRoomModel(
            owner_id=owner_id,
            name=name,
            description=description,
            max_participants=max_participants,
            is_public=is_public,
            room_code=room_code,
            created_at=now,
            updated_at=now,
        )
        self._session.add(room)
        await self._session.flush()
        return room

    async def add_member(self, room_id: uuid.UUID, user_id: uuid.UUID, role: str = "member") -> RoomMemberModel:
        """
        Add a user as a room member.

        Args:
            room_id: Room UUID.
            user_id: User UUID.
            role: Member role.

        Returns:
            RoomMemberModel: Created membership.
        """

        member = RoomMemberModel(room_id=room_id, user_id=user_id, role=role)
        self._session.add(member)
        await self._session.flush()
        return member

    async def is_member(self, room_id: uuid.UUID, user_id: uuid.UUID) -> bool:
        """
        Check if a user is a member of a room.

        Args:
            room_id: Room UUID.
            user_id: User UUID.

        Returns:
            bool: True if member, else False.
        """

        res = await self._session.execute(
            select(RoomMemberModel.id).where(RoomMemberModel.room_id == room_id, RoomMemberModel.user_id == user_id)
        )
        return res.first() is not None

