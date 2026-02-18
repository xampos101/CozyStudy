"""
Study room repository.
"""

from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import delete, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from cozystudy.app.infrastructure.database.models.study_room import RoomMemberModel, StudyRoomModel
from cozystudy.app.infrastructure.database.models.user import UserModel

# Eager load members + user for each member (avoids lazy load -> MissingGreenlet in async).
_ROOM_LOAD_OPTIONS = (
    selectinload(StudyRoomModel.members).selectinload(RoomMemberModel.user),
)
# Load owner for discover/list when owner_username is needed.
_ROOM_LOAD_OPTIONS_WITH_OWNER = (
    selectinload(StudyRoomModel.members).selectinload(RoomMemberModel.user),
    selectinload(StudyRoomModel.owner),
)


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

        res = await self._session.execute(
            select(StudyRoomModel).options(*_ROOM_LOAD_OPTIONS).where(StudyRoomModel.id == room_id)
        )
        return res.scalar_one_or_none()

    async def get_by_code(self, room_code: str) -> StudyRoomModel | None:
        """
        Fetch a room by join code.

        Args:
            room_code: Room code.

        Returns:
            StudyRoomModel | None: Room if found.
        """

        res = await self._session.execute(
            select(StudyRoomModel).options(*_ROOM_LOAD_OPTIONS).where(StudyRoomModel.room_code == room_code)
        )
        return res.scalar_one_or_none()

    async def create_room(
        self,
        owner_id: uuid.UUID,
        name: str,
        description: str | None,
        max_participants: int,
        is_public: bool,
        room_code: str,
        study_duration_minutes: int = 25,
        break_duration_minutes: int = 5,
        background_image_url: str | None = None,
        password_hash: str | None = None,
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
            study_duration_minutes: Work session duration in minutes.
            break_duration_minutes: Break session duration in minutes.
            background_image_url: Optional custom room background image path.
            password_hash: Optional bcrypt hash for private room join password.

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
            session_duration_minutes=study_duration_minutes,
            break_duration_minutes=break_duration_minutes,
            background_image_url=background_image_url,
            password_hash=password_hash,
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

    async def list_by_user(self, user_id: uuid.UUID, limit: int = 50, offset: int = 0) -> list[StudyRoomModel]:
        """
        List rooms the user is a member of.

        Args:
            user_id: User UUID.
            limit: Max results.
            offset: Skip count.

        Returns:
            list[StudyRoomModel]: Rooms.
        """

        stmt = (
            select(StudyRoomModel)
            .options(*_ROOM_LOAD_OPTIONS_WITH_OWNER)
            .join(RoomMemberModel, RoomMemberModel.room_id == StudyRoomModel.id)
            .where(RoomMemberModel.user_id == user_id)
            .order_by(StudyRoomModel.updated_at.desc())
            .limit(limit)
            .offset(offset)
        )
        res = await self._session.execute(stmt)
        return list(res.scalars().all())

    async def delete_room(self, room_id: uuid.UUID) -> bool:
        """
        Delete a room by id. Cascade deletes members.

        Args:
            room_id: Room UUID.

        Returns:
            bool: True if deleted, False if not found.
        """
        res = await self._session.execute(delete(StudyRoomModel).where(StudyRoomModel.id == room_id))
        return res.rowcount > 0

    async def list_public_discover(self, exclude_user_id: uuid.UUID, limit: int = 20) -> list[StudyRoomModel]:
        """
        List public rooms the user is NOT a member of (for discovery).

        Args:
            exclude_user_id: User to exclude (their rooms / rooms they're in).
            limit: Max results.

        Returns:
            list[StudyRoomModel]: Public rooms.
        """
        subq = select(RoomMemberModel.room_id).where(RoomMemberModel.user_id == exclude_user_id)
        stmt = (
            select(StudyRoomModel)
            .options(*_ROOM_LOAD_OPTIONS)
            .where(StudyRoomModel.is_public.is_(True))
            .where(StudyRoomModel.id.not_in(subq))
            .order_by(StudyRoomModel.updated_at.desc())
            .limit(limit)
        )
        res = await self._session.execute(stmt)
        return list(res.scalars().all())

    async def list_public_discover_filtered(
        self,
        exclude_user_id: uuid.UUID,
        limit: int = 100,
        search: str | None = None,
        study_duration_minutes: int | None = None,
        break_duration_minutes: int | None = None,
        max_participants: int | None = None,
    ) -> list[StudyRoomModel]:
        """
        List public rooms the user is NOT a member of, with optional filters.
        Loads owner for owner_username. Used by active discover (min_online applied in API).

        Args:
            exclude_user_id: User to exclude (their rooms / rooms they're in).
            limit: Max results.
            search: Optional ILIKE on room name or owner username.
            study_duration_minutes: Optional exact match.
            break_duration_minutes: Optional exact match.
            max_participants: Optional max cap (rooms where max_participants <= value).

        Returns:
            list[StudyRoomModel]: Public rooms with owner loaded.
        """
        subq = select(RoomMemberModel.room_id).where(RoomMemberModel.user_id == exclude_user_id)
        stmt = (
            select(StudyRoomModel)
            .options(*_ROOM_LOAD_OPTIONS_WITH_OWNER)
            .where(StudyRoomModel.is_public.is_(True))
            .where(StudyRoomModel.id.not_in(subq))
        )
        if search and search.strip():
            term = f"%{search.strip()}%"
            stmt = stmt.join(StudyRoomModel.owner).where(
                or_(
                    StudyRoomModel.name.ilike(term),
                    UserModel.username.ilike(term),
                )
            )
        if study_duration_minutes is not None:
            stmt = stmt.where(StudyRoomModel.session_duration_minutes == study_duration_minutes)
        if break_duration_minutes is not None:
            stmt = stmt.where(StudyRoomModel.break_duration_minutes == break_duration_minutes)
        if max_participants is not None:
            stmt = stmt.where(StudyRoomModel.max_participants <= max_participants)
        stmt = stmt.order_by(StudyRoomModel.updated_at.desc()).limit(limit)
        res = await self._session.execute(stmt)
        return list(res.scalars().all())

    async def update_room(
        self,
        room: StudyRoomModel,
        *,
        study_duration_minutes: int | None = None,
        break_duration_minutes: int | None = None,
        background_image_url: str | None = None,
    ) -> StudyRoomModel:
        """
        Update mutable room settings.

        Args:
            room: Existing room ORM model.
            study_duration_minutes: Optional updated study duration.
            break_duration_minutes: Optional updated break duration.
            background_image_url: Optional updated room background image path.

        Returns:
            StudyRoomModel: Updated room model.
        """

        if study_duration_minutes is not None:
            room.session_duration_minutes = study_duration_minutes
        if break_duration_minutes is not None:
            room.break_duration_minutes = break_duration_minutes
        if background_image_url is not None:
            room.background_image_url = background_image_url
        room.updated_at = datetime.utcnow()
        await self._session.flush()
        return room

