"""
Repository for room knowledge sources/chunks and AI artifacts.
"""

from __future__ import annotations

import uuid
from datetime import datetime, timezone

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from cozystudy.app.infrastructure.database.models.study_room import (
    RoomAIArtifactModel,
    RoomKnowledgeChunkModel,
    RoomKnowledgeSourceModel,
)


class RoomKnowledgeRepository:
    """Persistence methods for room-level AI knowledge."""

    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def create_source(
        self,
        *,
        room_id: uuid.UUID,
        owner_id: uuid.UUID,
        source_type: str,
        title: str,
        file_path: str | None = None,
        status: str = "ready",
    ) -> RoomKnowledgeSourceModel:
        now = datetime.now(timezone.utc)
        row = RoomKnowledgeSourceModel(
            room_id=room_id,
            owner_id=owner_id,
            source_type=source_type,
            title=title,
            file_path=file_path,
            status=status,
            created_at=now,
            updated_at=now,
        )
        self._session.add(row)
        await self._session.flush()
        return row

    async def list_sources_by_room(self, room_id: uuid.UUID) -> list[RoomKnowledgeSourceModel]:
        res = await self._session.execute(
            select(RoomKnowledgeSourceModel)
            .options(selectinload(RoomKnowledgeSourceModel.owner))
            .where(RoomKnowledgeSourceModel.room_id == room_id)
            .order_by(RoomKnowledgeSourceModel.created_at.desc())
        )
        return list(res.scalars().all())

    async def get_source(self, source_id: uuid.UUID) -> RoomKnowledgeSourceModel | None:
        res = await self._session.execute(
            select(RoomKnowledgeSourceModel)
            .options(selectinload(RoomKnowledgeSourceModel.chunks))
            .where(RoomKnowledgeSourceModel.id == source_id)
        )
        return res.scalar_one_or_none()

    async def add_chunks(
        self,
        *,
        source_id: uuid.UUID,
        chunks: list[str],
        page_numbers: list[int | None] | None = None,
    ) -> int:
        count = 0
        for i, chunk in enumerate(chunks):
            row = RoomKnowledgeChunkModel(
                source_id=source_id,
                chunk_index=i,
                chunk_text=chunk,
                page_number=(page_numbers[i] if page_numbers and i < len(page_numbers) else None),
            )
            self._session.add(row)
            count += 1
        source = await self.get_source(source_id)
        if source is not None:
            source.chunk_count = int(source.chunk_count or 0) + count
            source.updated_at = datetime.now(timezone.utc)
        await self._session.flush()
        return count

    async def list_chunks_by_room(self, room_id: uuid.UUID) -> list[RoomKnowledgeChunkModel]:
        res = await self._session.execute(
            select(RoomKnowledgeChunkModel)
            .join(RoomKnowledgeSourceModel, RoomKnowledgeSourceModel.id == RoomKnowledgeChunkModel.source_id)
            .where(RoomKnowledgeSourceModel.room_id == room_id)
            .order_by(RoomKnowledgeSourceModel.created_at.desc(), RoomKnowledgeChunkModel.chunk_index.asc())
        )
        return list(res.scalars().all())

    async def list_chunks_with_source(self, room_id: uuid.UUID) -> list[tuple[RoomKnowledgeChunkModel, RoomKnowledgeSourceModel]]:
        res = await self._session.execute(
            select(RoomKnowledgeChunkModel, RoomKnowledgeSourceModel)
            .join(RoomKnowledgeSourceModel, RoomKnowledgeSourceModel.id == RoomKnowledgeChunkModel.source_id)
            .where(RoomKnowledgeSourceModel.room_id == room_id)
            .order_by(RoomKnowledgeSourceModel.created_at.desc(), RoomKnowledgeChunkModel.chunk_index.asc())
        )
        return list(res.all())

    async def create_artifact(
        self,
        *,
        room_id: uuid.UUID,
        created_by: uuid.UUID,
        artifact_type: str,
        title: str,
        content_markdown: str | None = None,
        content_json: dict | None = None,
        audio_file_path: str | None = None,
    ) -> RoomAIArtifactModel:
        row = RoomAIArtifactModel(
            room_id=room_id,
            created_by=created_by,
            artifact_type=artifact_type,
            title=title,
            content_markdown=content_markdown,
            content_json=content_json,
            audio_file_path=audio_file_path,
        )
        self._session.add(row)
        await self._session.flush()
        return row

    async def list_artifacts_by_room(self, room_id: uuid.UUID, artifact_type: str | None = None) -> list[RoomAIArtifactModel]:
        stmt = (
            select(RoomAIArtifactModel)
            .options(selectinload(RoomAIArtifactModel.creator))
            .where(RoomAIArtifactModel.room_id == room_id)
            .order_by(RoomAIArtifactModel.created_at.desc())
        )
        if artifact_type:
            stmt = stmt.where(RoomAIArtifactModel.artifact_type == artifact_type)
        res = await self._session.execute(stmt)
        return list(res.scalars().all())

    async def get_artifact_by_room(
        self,
        *,
        room_id: uuid.UUID,
        artifact_id: uuid.UUID,
    ) -> RoomAIArtifactModel | None:
        """Fetch one artifact by room and id."""
        res = await self._session.execute(
            select(RoomAIArtifactModel)
            .options(selectinload(RoomAIArtifactModel.creator))
            .where(
                RoomAIArtifactModel.room_id == room_id,
                RoomAIArtifactModel.id == artifact_id,
            )
        )
        return res.scalar_one_or_none()

    async def delete_artifact_by_room(
        self,
        *,
        room_id: uuid.UUID,
        artifact_id: uuid.UUID,
    ) -> int:
        """Delete one artifact by room and id."""
        res = await self._session.execute(
            delete(RoomAIArtifactModel).where(
                RoomAIArtifactModel.room_id == room_id,
                RoomAIArtifactModel.id == artifact_id,
            )
        )
        return int(res.rowcount or 0)

