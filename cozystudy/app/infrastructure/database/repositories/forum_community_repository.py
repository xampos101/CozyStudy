"""
Forum community repository: CRUD for Reddit-style communities.
"""

from __future__ import annotations

import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from cozystudy.app.infrastructure.database.models.forum_community import ForumCommunityModel


class ForumCommunityRepository:
    """
    Repository for forum communities.

    Args:
        session: AsyncSession instance.
    """

    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def create(
        self,
        *,
        name: str,
        slug: str,
        description: str | None = None,
        owner_id: uuid.UUID,
    ) -> ForumCommunityModel:
        """
        Create a forum community.

        Args:
            name: Display name.
            slug: URL-safe unique slug.
            description: Optional description.
            owner_id: Owner user UUID.

        Returns:
            ForumCommunityModel: Created community.
        """
        community = ForumCommunityModel(
            name=name,
            slug=slug,
            description=description,
            owner_id=owner_id,
        )
        self._session.add(community)
        await self._session.flush()
        return community

    async def get_by_id(self, community_id: uuid.UUID) -> ForumCommunityModel | None:
        """
        Fetch a community by id.

        Args:
            community_id: Community UUID.

        Returns:
            ForumCommunityModel | None: Community if found.
        """
        stmt = (
            select(ForumCommunityModel)
            .where(ForumCommunityModel.id == community_id)
            .options(selectinload(ForumCommunityModel.owner))
        )
        res = await self._session.execute(stmt)
        return res.scalar_one_or_none()

    async def get_by_slug(self, slug: str) -> ForumCommunityModel | None:
        """
        Fetch a community by slug.

        Args:
            slug: Community slug.

        Returns:
            ForumCommunityModel | None: Community if found.
        """
        stmt = (
            select(ForumCommunityModel)
            .where(ForumCommunityModel.slug == slug)
            .options(selectinload(ForumCommunityModel.owner))
        )
        res = await self._session.execute(stmt)
        return res.scalar_one_or_none()

    async def list_communities(
        self,
        *,
        limit: int = 50,
        offset: int = 0,
        search: str | None = None,
    ) -> list[ForumCommunityModel]:
        """
        List communities with optional search by name/slug.

        Args:
            limit: Max results.
            offset: Offset.
            search: Optional search term (ILIKE on name and slug).

        Returns:
            list[ForumCommunityModel]: Communities.
        """
        stmt = (
            select(ForumCommunityModel)
            .options(selectinload(ForumCommunityModel.owner))
            .order_by(ForumCommunityModel.name.asc())
            .limit(limit)
            .offset(offset)
        )
        if search and search.strip():
            term = f"%{search.strip()}%"
            stmt = stmt.where(
                ForumCommunityModel.name.ilike(term) | ForumCommunityModel.slug.ilike(term)
            )
        res = await self._session.execute(stmt)
        return list(res.scalars().unique().all())

    async def slug_exists(self, slug: str, exclude_id: uuid.UUID | None = None) -> bool:
        """
        Check if a slug is already taken.

        Args:
            slug: Slug to check.
            exclude_id: Optional community id to exclude (for updates).

        Returns:
            bool: True if slug exists.
        """
        stmt = select(ForumCommunityModel).where(ForumCommunityModel.slug == slug)
        if exclude_id:
            stmt = stmt.where(ForumCommunityModel.id != exclude_id)
        res = await self._session.execute(stmt)
        return res.scalar_one_or_none() is not None
