"""
Forum repository: posts, attachments, comments, votes.
"""

from __future__ import annotations

import uuid
from datetime import datetime, timedelta, timezone

from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from cozystudy.app.infrastructure.database.models.forum_post import (
    ForumPostAttachmentModel,
    ForumPostCommentAttachmentModel,
    ForumPostCommentModel,
    ForumPostCommentVoteModel,
    ForumPostModel,
    ForumPostVoteModel,
)
from cozystudy.app.infrastructure.security.data_encryption import DataEncryptionService
from cozystudy.app.shared.exceptions import AppError

ForumPostSort = str  # "new" | "top" | "hot"


class ForumRepository:
    """
    Repository for forum posts, attachments, comments and likes.

    Args:
        session: AsyncSession instance.
    """

    def __init__(self, session: AsyncSession) -> None:
        self._session = session
        self._encryption: DataEncryptionService | None = None
        try:
            self._encryption = DataEncryptionService.from_settings()
        except AppError:
            self._encryption = None

    # ------------------------------------------------------------------
    # Posts
    # ------------------------------------------------------------------

    async def list_posts(
        self,
        *,
        limit: int = 20,
        offset: int = 0,
        category: str | None = None,
        community_id: uuid.UUID | None = None,
        community_slug: str | None = None,
        sort: ForumPostSort = "new",
        search: str | None = None,
        top_time: str | None = None,
    ) -> tuple[list[ForumPostModel], int]:
        """
        List forum posts with optional filters and sort.

        Args:
            limit: Max results.
            offset: Offset.
            category: Optional category filter.
            community_id: Optional filter by community id.
            community_slug: Optional filter by community slug (resolved to id).
            sort: "new" (created_at desc), "top" (score desc), "hot" (score desc, created_at desc).
            search: Optional search term; matches title or excerpt (ILIKE).
            top_time: When sort is "top", optional filter: "day", "week", "month", or "all".

        Returns:
            tuple: (list of posts, total count).
        """
        from cozystudy.app.infrastructure.database.models.forum_community import ForumCommunityModel

        base = select(ForumPostModel).options(
            selectinload(ForumPostModel.author),
            selectinload(ForumPostModel.community),
        )
        count_stmt = select(func.count()).select_from(ForumPostModel)

        if category:
            base = base.where(ForumPostModel.category == category)
            count_stmt = count_stmt.where(ForumPostModel.category == category)
        if community_id:
            base = base.where(ForumPostModel.community_id == community_id)
            count_stmt = count_stmt.where(ForumPostModel.community_id == community_id)
        if community_slug:
            base = base.join(ForumCommunityModel).where(ForumCommunityModel.slug == community_slug)
            count_stmt = count_stmt.join(ForumCommunityModel).where(ForumCommunityModel.slug == community_slug)

        search_term = search.strip() if search else ""
        if search_term:
            pattern = f"%{search_term}%"
            search_filter = or_(
                ForumPostModel.title.ilike(pattern),
                ForumPostModel.excerpt.ilike(pattern),
            )
            base = base.where(search_filter)
            count_stmt = count_stmt.where(search_filter)

        if sort == "top" and top_time and top_time != "all":
            now = datetime.now(timezone.utc)
            if top_time == "day":
                since = now - timedelta(days=1)
            elif top_time == "week":
                since = now - timedelta(weeks=1)
            elif top_time == "month":
                since = now - timedelta(days=30)
            else:
                since = None
            if since is not None:
                base = base.where(ForumPostModel.created_at >= since)
                count_stmt = count_stmt.where(ForumPostModel.created_at >= since)

        total = (await self._session.execute(count_stmt)).scalar_one()

        if sort == "top":
            order = ForumPostModel.score.desc()
        elif sort == "hot":
            order = (ForumPostModel.score.desc(), ForumPostModel.created_at.desc())
        else:
            order = ForumPostModel.created_at.desc()

        if isinstance(order, tuple):
            stmt = base.order_by(*order).limit(limit).offset(offset)
        else:
            stmt = base.order_by(order).limit(limit).offset(offset)
        res = await self._session.execute(stmt)
        return list(res.scalars().unique().all()), total

    async def get_by_id(
        self,
        post_id: uuid.UUID,
        *,
        load_note: bool = True,
        load_attachments: bool = False,
        load_comments: bool = False,
        load_community: bool = False,
    ) -> ForumPostModel | None:
        """
        Fetch a forum post by id.

        Args:
            post_id: Post UUID.
            load_note: Whether to load the related note.
            load_attachments: Whether to load attachments.
            load_comments: Whether to load comments.
            load_community: Whether to load community (and its owner).

        Returns:
            ForumPostModel | None: Post if found.
        """
        stmt = select(ForumPostModel).where(ForumPostModel.id == post_id)
        stmt = stmt.options(selectinload(ForumPostModel.author))
        if load_note:
            stmt = stmt.options(selectinload(ForumPostModel.note))
        if load_attachments:
            stmt = stmt.options(selectinload(ForumPostModel.attachments))
        if load_comments:
            stmt = stmt.options(
                selectinload(ForumPostModel.comments)
                .selectinload(ForumPostCommentModel.author),
                selectinload(ForumPostModel.comments)
                .selectinload(ForumPostCommentModel.attachments),
            )
        if load_community:
            from cozystudy.app.infrastructure.database.models.forum_community import ForumCommunityModel
            stmt = stmt.options(
                selectinload(ForumPostModel.community).selectinload(ForumCommunityModel.owner)
            )
        res = await self._session.execute(stmt)
        return res.scalar_one_or_none()

    async def create_post(
        self,
        *,
        author_id: uuid.UUID,
        title: str,
        content: str | None = None,
        note_id: uuid.UUID | None = None,
        excerpt: str | None = None,
        category: str = "general",
        community_id: uuid.UUID | None = None,
    ) -> ForumPostModel:
        """
        Create a forum post (standalone or note-based).

        Args:
            author_id: Author user UUID.
            title: Post title.
            content: Post body text (for standalone posts).
            note_id: Optional note UUID (for note-based posts).
            excerpt: Optional excerpt.
            category: Category string.
            community_id: Optional community UUID.

        Returns:
            ForumPostModel: Created post.
        """
        now = datetime.utcnow()
        post = ForumPostModel(
            author_id=author_id,
            title=title,
            content=content,
            content_encrypted=(
                self._encryption.encrypt_field(content, context="forum_post:content", user_id=str(author_id))
                if self._encryption is not None and content
                else None
            ),
            is_encrypted=self._encryption is not None and content is not None,
            note_id=note_id,
            excerpt=excerpt,
            category=category,
            community_id=community_id,
            created_at=now,
            updated_at=now,
        )
        self._session.add(post)
        await self._session.flush()
        return post

    async def delete_post(self, post: ForumPostModel) -> None:
        """
        Delete a forum post.

        Args:
            post: Forum post model.
        """
        await self._session.delete(post)
        await self._session.flush()

    async def get_user_post_vote(self, post_id: uuid.UUID, user_id: uuid.UUID) -> int:
        """
        Get the current user vote on a post (1, -1, or 0 if none).

        Args:
            post_id: Post UUID.
            user_id: User UUID.

        Returns:
            int: 1, -1, or 0.
        """
        stmt = select(ForumPostVoteModel).where(
            ForumPostVoteModel.post_id == post_id,
            ForumPostVoteModel.user_id == user_id,
        )
        res = await self._session.execute(stmt)
        row = res.scalar_one_or_none()
        return row.value if row else 0

    async def set_post_vote(
        self,
        post_id: uuid.UUID,
        user_id: uuid.UUID,
        value: int,
    ) -> None:
        """
        Set or remove vote on a post. Value 0 removes the vote.

        Args:
            post_id: Post UUID.
            user_id: User UUID.
            value: 1, -1, or 0 (remove).
        """
        stmt = select(ForumPostVoteModel).where(
            ForumPostVoteModel.post_id == post_id,
            ForumPostVoteModel.user_id == user_id,
        )
        res = await self._session.execute(stmt)
        existing = res.scalar_one_or_none()
        if value == 0:
            if existing:
                await self._session.delete(existing)
                await self._session.flush()
            return
        if value not in (1, -1):
            return
        if existing:
            existing.value = value
            await self._session.flush()
        else:
            vote = ForumPostVoteModel(post_id=post_id, user_id=user_id, value=value)
            self._session.add(vote)
            await self._session.flush()

    # ------------------------------------------------------------------
    # Attachments
    # ------------------------------------------------------------------

    async def add_attachment(
        self,
        post_id: uuid.UUID,
        file_name: str,
        file_path: str,
        file_size: int,
        mime_type: str,
    ) -> ForumPostAttachmentModel:
        """
        Add an attachment to a forum post.

        Args:
            post_id: Post UUID.
            file_name: Original file name.
            file_path: Storage path.
            file_size: Size in bytes.
            mime_type: MIME type.

        Returns:
            ForumPostAttachmentModel: Created attachment record.
        """
        attachment = ForumPostAttachmentModel(
            post_id=post_id,
            file_name=file_name,
            file_path=file_path,
            file_size=file_size,
            mime_type=mime_type,
        )
        self._session.add(attachment)
        await self._session.flush()
        return attachment

    async def list_attachments(self, post_id: uuid.UUID) -> list[ForumPostAttachmentModel]:
        """
        List attachments for a post.

        Args:
            post_id: Post UUID.

        Returns:
            list[ForumPostAttachmentModel]: Attachments.
        """
        res = await self._session.execute(
            select(ForumPostAttachmentModel)
            .where(ForumPostAttachmentModel.post_id == post_id)
            .order_by(ForumPostAttachmentModel.uploaded_at.asc())
        )
        return list(res.scalars().all())

    # ------------------------------------------------------------------
    # Comments
    # ------------------------------------------------------------------

    async def create_comment(
        self,
        post_id: uuid.UUID,
        author_id: uuid.UUID,
        content: str,
        parent_comment_id: uuid.UUID | None = None,
    ) -> ForumPostCommentModel:
        """
        Create a comment on a forum post.

        Args:
            post_id: Post UUID.
            author_id: Author user UUID.
            content: Comment text.

        Returns:
            ForumPostCommentModel: Created comment.
        """
        now = datetime.utcnow()
        comment = ForumPostCommentModel(
            post_id=post_id,
            parent_comment_id=parent_comment_id,
            author_id=author_id,
            content=content,
            content_encrypted=(
                self._encryption.encrypt_field(content, context="forum_comment:content", user_id=str(author_id))
                if self._encryption is not None
                else None
            ),
            is_encrypted=self._encryption is not None,
            created_at=now,
            updated_at=now,
        )
        self._session.add(comment)
        await self._session.flush()
        return comment

    async def get_comment_by_id(
        self,
        comment_id: uuid.UUID,
        *,
        load_author: bool = False,
        load_attachments: bool = False,
    ) -> ForumPostCommentModel | None:
        """
        Fetch a forum comment by id.

        Args:
            comment_id: Comment UUID.
            load_author: Whether to eager load author relation.
            load_attachments: Whether to eager load attachments relation.

        Returns:
            ForumPostCommentModel | None: Comment if found.
        """
        stmt = select(ForumPostCommentModel).where(ForumPostCommentModel.id == comment_id)
        if load_author:
            stmt = stmt.options(selectinload(ForumPostCommentModel.author))
        if load_attachments:
            stmt = stmt.options(selectinload(ForumPostCommentModel.attachments))
        res = await self._session.execute(stmt)
        return res.scalar_one_or_none()

    async def delete_comment(self, comment: ForumPostCommentModel) -> None:
        """
        Delete a forum comment.

        Args:
            comment: Forum comment model.
        """
        await self._session.delete(comment)
        await self._session.flush()

    async def list_comments(
        self,
        post_id: uuid.UUID,
        *,
        limit: int = 50,
        offset: int = 0,
    ) -> tuple[list[ForumPostCommentModel], int]:
        """
        List comments for a post with pagination.

        Args:
            post_id: Post UUID.
            limit: Max results.
            offset: Offset.

        Returns:
            tuple: (list of comments, total count).
        """
        count_stmt = (
            select(func.count())
            .select_from(ForumPostCommentModel)
            .where(ForumPostCommentModel.post_id == post_id)
        )
        total = (await self._session.execute(count_stmt)).scalar_one()

        stmt = (
            select(ForumPostCommentModel)
            .options(
                selectinload(ForumPostCommentModel.author),
                selectinload(ForumPostCommentModel.attachments),
            )
            .where(ForumPostCommentModel.post_id == post_id)
            .order_by(ForumPostCommentModel.created_at.asc())
            .limit(limit)
            .offset(offset)
        )
        res = await self._session.execute(stmt)
        return list(res.scalars().unique().all()), total

    async def get_user_comment_vote(self, comment_id: uuid.UUID, user_id: uuid.UUID) -> int:
        """
        Get the current user vote on a comment (1, -1, or 0 if none).

        Args:
            comment_id: Comment UUID.
            user_id: User UUID.

        Returns:
            int: 1, -1, or 0.
        """
        stmt = select(ForumPostCommentVoteModel).where(
            ForumPostCommentVoteModel.comment_id == comment_id,
            ForumPostCommentVoteModel.user_id == user_id,
        )
        res = await self._session.execute(stmt)
        row = res.scalar_one_or_none()
        return row.value if row else 0

    async def set_comment_vote(
        self,
        comment_id: uuid.UUID,
        user_id: uuid.UUID,
        value: int,
    ) -> None:
        """
        Set or remove vote on a comment. Value 0 removes the vote.

        Args:
            comment_id: Comment UUID.
            user_id: User UUID.
            value: 1, -1, or 0 (remove).
        """
        stmt = select(ForumPostCommentVoteModel).where(
            ForumPostCommentVoteModel.comment_id == comment_id,
            ForumPostCommentVoteModel.user_id == user_id,
        )
        res = await self._session.execute(stmt)
        existing = res.scalar_one_or_none()
        if value == 0:
            if existing:
                await self._session.delete(existing)
                await self._session.flush()
            return
        if value not in (1, -1):
            return
        if existing:
            existing.value = value
            await self._session.flush()
        else:
            vote = ForumPostCommentVoteModel(comment_id=comment_id, user_id=user_id, value=value)
            self._session.add(vote)
            await self._session.flush()

    async def add_comment_attachment(
        self,
        comment_id: uuid.UUID,
        file_name: str,
        file_path: str,
        file_size: int,
        mime_type: str,
    ) -> ForumPostCommentAttachmentModel:
        """
        Add an attachment to a forum comment.

        Args:
            comment_id: Comment UUID.
            file_name: Original file name.
            file_path: Storage path.
            file_size: Size in bytes.
            mime_type: MIME type.

        Returns:
            ForumPostCommentAttachmentModel: Created attachment record.
        """
        attachment = ForumPostCommentAttachmentModel(
            comment_id=comment_id,
            file_name=file_name,
            file_path=file_path,
            file_size=file_size,
            mime_type=mime_type,
        )
        self._session.add(attachment)
        await self._session.flush()
        return attachment

    async def list_comment_attachments(
        self,
        comment_id: uuid.UUID,
    ) -> list[ForumPostCommentAttachmentModel]:
        """
        List attachments for a comment.

        Args:
            comment_id: Comment UUID.

        Returns:
            list[ForumPostCommentAttachmentModel]: Attachments.
        """
        res = await self._session.execute(
            select(ForumPostCommentAttachmentModel)
            .where(ForumPostCommentAttachmentModel.comment_id == comment_id)
            .order_by(ForumPostCommentAttachmentModel.uploaded_at.asc())
        )
        return list(res.scalars().all())
