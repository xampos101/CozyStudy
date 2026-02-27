"""
Forum API routes (v1): list, create, get, like, attachments, comments.
"""

from __future__ import annotations

from uuid import UUID

from fastapi import APIRouter, Depends, File, Query, UploadFile
from sqlalchemy.ext.asyncio import AsyncSession

from cozystudy.app.application.services.file_validator import MAX_FILE_SIZE_BYTES, validate_upload
from cozystudy.app.config import get_settings
from cozystudy.app.infrastructure.database.base import get_session
from cozystudy.app.infrastructure.database.repositories.forum_community_repository import ForumCommunityRepository
from cozystudy.app.infrastructure.database.repositories.forum_repository import ForumRepository
from cozystudy.app.infrastructure.database.repositories.note_repository import NoteRepository
from cozystudy.app.infrastructure.external.storage.file_storage import LocalFileStorage
from cozystudy.app.infrastructure.security.input_sanitizer import InputSanitizer
from cozystudy.app.presentation.middleware.auth_middleware import get_current_user
from cozystudy.app.presentation.schemas.forum import (
    ForumCommentsListResponse,
    ForumCommunityCreateRequest,
    ForumCommunityListResponse,
    ForumCommunityPublic,
    ForumPostAttachmentPublic,
    ForumPostCommentCreateRequest,
    ForumPostCommentAttachmentPublic,
    ForumPostCommentPublic,
    ForumPostCreateRequest,
    ForumPostListResponse,
    ForumPostPublic,
    ForumVoteRequest,
)
from cozystudy.app.shared.exceptions import ConflictError, NotFoundError, ValidationError
from cozystudy.app.shared.logging import get_logger


router = APIRouter(prefix="/forum", tags=["forum"])
_log = get_logger(component="api_forum")


# ------------------------------------------------------------------
# Helpers
# ------------------------------------------------------------------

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


def _community_to_public(community) -> ForumCommunityPublic:
    """Build ForumCommunityPublic from ORM model."""
    return ForumCommunityPublic(
        id=community.id,
        name=community.name,
        slug=community.slug,
        description=community.description,
        owner_id=community.owner_id,
        created_at=community.created_at,
        updated_at=community.updated_at,
        owner=(
            {"id": community.owner.id, "username": community.owner.username}
            if community.owner
            else None
        ),
    )


def _to_public(
    post,
    *,
    user_vote: int = 0,
    attachments: list | None = None,
    comments: list | None = None,
) -> ForumPostPublic:
    """Build ForumPostPublic from ORM model."""
    # Use note content if this is a note-based post without own content
    content = post.content
    if content is None and post.note is not None:
        content = post.note.content

    community = None
    if getattr(post, "community", None) is not None:
        community = _community_to_public(post.community)

    return ForumPostPublic(
        id=post.id,
        note_id=post.note_id,
        author_id=post.author_id,
        title=post.title,
        content=content,
        excerpt=post.excerpt,
        category=post.category,
        community_id=getattr(post, "community_id", None),
        community=community,
        view_count=post.view_count,
        score=getattr(post, "score", 0),
        user_vote=user_vote,
        comment_count=post.comment_count,
        created_at=post.created_at,
        updated_at=post.updated_at,
        author=(
            {"id": post.author.id, "username": post.author.username}
            if post.author
            else None
        ),
        attachments=[ForumPostAttachmentPublic.model_validate(a) for a in (attachments or [])],
        comments=comments or [],
    )


def _comment_to_public(comment, *, user_vote: int = 0) -> ForumPostCommentPublic:
    """Build ForumPostCommentPublic from ORM model."""
    return ForumPostCommentPublic(
        id=comment.id,
        post_id=comment.post_id,
        parent_comment_id=comment.parent_comment_id,
        author_id=comment.author_id,
        content=comment.content,
        score=getattr(comment, "score", 0),
        user_vote=user_vote,
        created_at=comment.created_at,
        updated_at=comment.updated_at,
        author=(
            {"id": comment.author.id, "username": comment.author.username}
            if comment.author
            else None
        ),
        attachments=[
            ForumPostCommentAttachmentPublic.model_validate(a)
            for a in (comment.attachments or [])
        ],
    )


# ------------------------------------------------------------------
# Communities
# ------------------------------------------------------------------

@router.get("/communities", response_model=ForumCommunityListResponse)
async def list_forum_communities(
    search: str | None = Query(None, max_length=100),
    limit: int = Query(50, ge=1, le=100),
    offset: int = Query(0, ge=0),
    session: AsyncSession = Depends(get_session),
    current_user=Depends(get_current_user),
) -> ForumCommunityListResponse:
    """
    List forum communities with optional search.
    """
    repo = ForumCommunityRepository(session)
    communities = await repo.list_communities(limit=limit, offset=offset, search=search)
    return ForumCommunityListResponse(items=[_community_to_public(c) for c in communities])


@router.post("/communities", response_model=ForumCommunityPublic)
async def create_forum_community(
    req: ForumCommunityCreateRequest,
    session: AsyncSession = Depends(get_session),
    current_user=Depends(get_current_user),
) -> ForumCommunityPublic:
    """
    Create a forum community. Slug must be unique and URL-safe.
    """
    repo = ForumCommunityRepository(session)
    slug = req.slug.strip().lower()
    if not slug.replace("-", "").replace("_", "").isalnum():
        raise ValidationError(
            code="invalid_slug",
            message="Slug must be alphanumeric with hyphens or underscores only.",
            http_status=400,
        )
    if await repo.slug_exists(slug):
        raise ConflictError(
            code="slug_taken",
            message="A community with this slug already exists.",
            http_status=409,
        )
    community = await repo.create(name=req.name.strip(), slug=slug, description=(req.description or "").strip() or None, owner_id=current_user.id)
    await session.commit()
    refreshed = await repo.get_by_slug(slug)
    return _community_to_public(refreshed or community)


@router.get("/communities/{slug}", response_model=ForumCommunityPublic)
async def get_forum_community(
    slug: str,
    session: AsyncSession = Depends(get_session),
    current_user=Depends(get_current_user),
) -> ForumCommunityPublic:
    """
    Get a forum community by slug.
    """
    repo = ForumCommunityRepository(session)
    community = await repo.get_by_slug(slug)
    if community is None:
        raise NotFoundError(code="community_not_found", message="Community not found.", http_status=404)
    return _community_to_public(community)


# ------------------------------------------------------------------
# Post CRUD
# ------------------------------------------------------------------

@router.get("", response_model=ForumPostListResponse)
async def list_forum_posts(
    limit: int = Query(20, ge=1, le=100),
    offset: int = Query(0, ge=0),
    category: str | None = Query(None, max_length=50),
    community_id: UUID | None = Query(None),
    community_slug: str | None = Query(None, max_length=100),
    sort: str = Query("new", regex="^(new|top|hot)$"),
    top_time: str | None = Query(None, regex="^(day|week|month|all)$"),
    q: str | None = Query(None, max_length=200),
    session: AsyncSession = Depends(get_session),
    current_user=Depends(get_current_user),
) -> ForumPostListResponse:
    """
    List forum posts with pagination, optional filters and sort (new/top/hot).
    """
    repo = ForumRepository(session)
    search = q.strip() if (q and q.strip()) else None
    posts, total = await repo.list_posts(
        limit=limit,
        offset=offset,
        category=category,
        community_id=community_id,
        community_slug=community_slug,
        sort=sort,
        search=search,
        top_time=top_time if sort == "top" else None,
    )
    items = []
    for post in posts:
        user_vote = await repo.get_user_post_vote(post.id, current_user.id)
        items.append(_to_public(post, user_vote=user_vote))
    return ForumPostListResponse(items=items, total=total)


@router.post("", response_model=ForumPostPublic)
async def create_forum_post(
    req: ForumPostCreateRequest,
    session: AsyncSession = Depends(get_session),
    current_user=Depends(get_current_user),
) -> ForumPostPublic:
    """
    Create a forum post. Supports standalone (content) or note-based (note_id).

    Args:
        req: Create payload.
        session: DB session.
        current_user: Current user.

    Returns:
        ForumPostPublic: Created post.
    """
    repo = ForumRepository(session)

    if req.note_id:
        # Note-based post
        note_repo = NoteRepository(session)
        note = await note_repo.get_by_id(req.note_id)
        if note is None or note.user_id != current_user.id:
            raise NotFoundError(code="note_not_found", message="Note not found.", http_status=404)
        if note.forum_post_id is not None:
            raise ConflictError(
                code="already_shared",
                message="This note is already shared to the forum.",
                http_status=409,
            )
        post = await note_repo.share_to_forum(
            note=note,
            author_id=current_user.id,
            title=InputSanitizer.sanitize_markdown(req.title),
            excerpt=InputSanitizer.sanitize_markdown(req.excerpt) if req.excerpt else None,
            category=req.category,
            community_id=req.community_id,
        )
    else:
        # Standalone post
        post = await repo.create_post(
            author_id=current_user.id,
            title=InputSanitizer.sanitize_markdown(req.title),
            content=InputSanitizer.sanitize_markdown(req.content or "") if req.content else None,
            excerpt=InputSanitizer.sanitize_markdown(req.excerpt) if req.excerpt else None,
            category=req.category,
            community_id=req.community_id,
        )

    await session.commit()
    # Refresh to get author relationship
    refreshed = await repo.get_by_id(post.id, load_note=True)
    return _to_public(refreshed or post)


@router.get("/{post_id}", response_model=ForumPostPublic)
async def get_forum_post(
    post_id: UUID,
    session: AsyncSession = Depends(get_session),
    current_user=Depends(get_current_user),
) -> ForumPostPublic:
    """
    Get a single forum post with full content, attachments, and comments.

    Args:
        post_id: Post UUID.
        session: DB session.
        current_user: Current user.

    Returns:
        ForumPostPublic: Post with content.
    """
    repo = ForumRepository(session)
    post = await repo.get_by_id(
        post_id,
        load_note=True,
        load_attachments=True,
        load_comments=True,
        load_community=True,
    )
    if post is None:
        raise NotFoundError(code="post_not_found", message="Forum post not found.", http_status=404)
    user_vote = await repo.get_user_post_vote(post.id, current_user.id)

    # Build comment public list with vote status
    comment_items: list[ForumPostCommentPublic] = []
    for c in (post.comments or []):
        c_vote = await repo.get_user_comment_vote(c.id, current_user.id)
        comment_items.append(_comment_to_public(c, user_vote=c_vote))

    return _to_public(
        post,
        user_vote=user_vote,
        attachments=post.attachments or [],
        comments=comment_items,
    )


@router.delete("/{post_id}")
async def delete_forum_post(
    post_id: UUID,
    session: AsyncSession = Depends(get_session),
    current_user=Depends(get_current_user),
) -> dict[str, str]:
    """
    Delete a forum post owned by the current user.

    Args:
        post_id: Post UUID.
        session: DB session.
        current_user: Current user.

    Returns:
        dict[str, str]: Deletion status.
    """
    repo = ForumRepository(session)
    post = await repo.get_by_id(post_id, load_note=False)
    if post is None:
        raise NotFoundError(code="post_not_found", message="Forum post not found.", http_status=404)
    if post.author_id != current_user.id:
        raise ValidationError(code="not_author", message="Only the author can delete this post.", http_status=403)

    # Keep note/forum linkage consistent when deleting note-based posts.
    if post.note_id is not None:
        note_repo = NoteRepository(session)
        note = await note_repo.get_by_id(post.note_id)
        if note is not None and note.user_id == current_user.id:
            note.is_shared_to_forum = False
            note.forum_post_id = None

    await repo.delete_post(post)
    await session.commit()
    return {"status": "deleted"}


@router.post("/{post_id}/vote", response_model=dict)
async def set_forum_post_vote(
    post_id: UUID,
    req: ForumVoteRequest,
    session: AsyncSession = Depends(get_session),
    current_user=Depends(get_current_user),
) -> dict:
    """
    Set or remove vote on a forum post (value: 1 upvote, -1 downvote, 0 remove).
    """
    repo = ForumRepository(session)
    post = await repo.get_by_id(post_id, load_note=False)
    if post is None:
        raise NotFoundError(code="post_not_found", message="Forum post not found.", http_status=404)
    await repo.set_post_vote(post_id, current_user.id, req.value)
    await session.commit()
    return {"value": req.value}


# ------------------------------------------------------------------
# Attachments
# ------------------------------------------------------------------

@router.post("/{post_id}/attachments", response_model=ForumPostAttachmentPublic)
async def upload_forum_attachment(
    post_id: UUID,
    file: UploadFile = File(...),
    session: AsyncSession = Depends(get_session),
    current_user=Depends(get_current_user),
) -> ForumPostAttachmentPublic:
    """
    Upload an attachment to a forum post (images/PDF).

    Args:
        post_id: Post UUID.
        file: Uploaded file.
        session: DB session.
        current_user: Current user.

    Returns:
        ForumPostAttachmentPublic: Attachment record.
    """
    repo = ForumRepository(session)
    post = await repo.get_by_id(post_id, load_note=False)
    if post is None:
        raise NotFoundError(code="post_not_found", message="Forum post not found.", http_status=404)
    if post.author_id != current_user.id:
        raise ValidationError(code="not_author", message="Only the author can upload attachments.", http_status=403)

    try:
        content = await _read_upload_limited(file, max_bytes=MAX_FILE_SIZE_BYTES)
        validated = validate_upload(content=content, declared_mime=file.content_type)

        storage = LocalFileStorage(root_dir=get_settings().upload_root_dir)
        stored = storage.save_bytes(
            content=content,
            original_filename=file.filename or "upload",
            subdir=f"forum/{post_id}",
        )

        attachment = await repo.add_attachment(
            post_id=post_id,
            file_name=file.filename or "upload",
            file_path=stored.relative_path,
            file_size=validated.size_bytes,
            mime_type=validated.mime_type,
        )
        await session.commit()
        return ForumPostAttachmentPublic.model_validate(attachment)
    except ValidationError:
        _log.warning(
            "forum_attachment_validation_failed",
            post_id=str(post_id),
            user_id=str(current_user.id),
            filename=file.filename or "upload",
            declared_mime=file.content_type or "",
        )
        raise
    except Exception:
        _log.exception(
            "forum_attachment_upload_failed",
            post_id=str(post_id),
            user_id=str(current_user.id),
            filename=file.filename or "upload",
            declared_mime=file.content_type or "",
        )
        raise


# ------------------------------------------------------------------
# Comments
# ------------------------------------------------------------------

@router.get("/{post_id}/comments", response_model=ForumCommentsListResponse)
async def list_forum_comments(
    post_id: UUID,
    limit: int = Query(50, ge=1, le=100),
    offset: int = Query(0, ge=0),
    session: AsyncSession = Depends(get_session),
    current_user=Depends(get_current_user),
) -> ForumCommentsListResponse:
    """
    List comments for a forum post.

    Args:
        post_id: Post UUID.
        limit: Max results.
        offset: Offset.
        session: DB session.
        current_user: Current user.

    Returns:
        ForumCommentsListResponse: Comments list.
    """
    repo = ForumRepository(session)
    post = await repo.get_by_id(post_id, load_note=False)
    if post is None:
        raise NotFoundError(code="post_not_found", message="Forum post not found.", http_status=404)

    comments, total = await repo.list_comments(post_id, limit=limit, offset=offset)
    items = []
    for c in comments:
        user_vote = await repo.get_user_comment_vote(c.id, current_user.id)
        items.append(_comment_to_public(c, user_vote=user_vote))
    return ForumCommentsListResponse(items=items, total=total)


@router.post("/{post_id}/comments", response_model=ForumPostCommentPublic)
async def create_forum_comment(
    post_id: UUID,
    req: ForumPostCommentCreateRequest,
    session: AsyncSession = Depends(get_session),
    current_user=Depends(get_current_user),
) -> ForumPostCommentPublic:
    """
    Create a comment on a forum post.

    Args:
        post_id: Post UUID.
        req: Comment create payload.
        session: DB session.
        current_user: Current user.

    Returns:
        ForumPostCommentPublic: Created comment.
    """
    repo = ForumRepository(session)
    post = await repo.get_by_id(post_id, load_note=False)
    if post is None:
        raise NotFoundError(code="post_not_found", message="Forum post not found.", http_status=404)

    comment = await repo.create_comment(
        post_id=post_id,
        author_id=current_user.id,
        content=InputSanitizer.sanitize_markdown(req.content),
        parent_comment_id=req.parent_comment_id,
    )
    await session.commit()
    loaded_comment = await repo.get_comment_by_id(
        comment.id,
        load_author=True,
        load_attachments=True,
    )
    if loaded_comment is None:
        raise NotFoundError(
            code="comment_not_found",
            message="Comment not found after creation.",
            http_status=404,
        )
    user_vote = await repo.get_user_comment_vote(loaded_comment.id, current_user.id)
    return _comment_to_public(loaded_comment, user_vote=user_vote)


@router.post("/comments/{comment_id}/vote", response_model=dict)
async def set_comment_vote(
    comment_id: UUID,
    req: ForumVoteRequest,
    session: AsyncSession = Depends(get_session),
    current_user=Depends(get_current_user),
) -> dict:
    """
    Set or remove vote on a comment (value: 1 upvote, -1 downvote, 0 remove).
    """
    repo = ForumRepository(session)
    comment = await repo.get_comment_by_id(comment_id)
    if comment is None:
        raise NotFoundError(code="comment_not_found", message="Comment not found.", http_status=404)
    await repo.set_comment_vote(comment_id, current_user.id, req.value)
    await session.commit()
    return {"value": req.value}


@router.post("/comments/{comment_id}/attachments", response_model=ForumPostCommentAttachmentPublic)
async def upload_comment_attachment(
    comment_id: UUID,
    file: UploadFile = File(...),
    session: AsyncSession = Depends(get_session),
    current_user=Depends(get_current_user),
) -> ForumPostCommentAttachmentPublic:
    """
    Upload an attachment to a forum comment.

    Args:
        comment_id: Comment UUID.
        file: Uploaded file.
        session: DB session.
        current_user: Current user.

    Returns:
        ForumPostCommentAttachmentPublic: Attachment record.
    """
    repo = ForumRepository(session)
    comment_obj = await repo.get_comment_by_id(comment_id)
    if comment_obj is None:
        raise NotFoundError(code="comment_not_found", message="Comment not found.", http_status=404)
    if comment_obj.author_id != current_user.id:
        raise ValidationError(code="not_author", message="Only the author can upload attachments.", http_status=403)

    try:
        content = await _read_upload_limited(file, max_bytes=MAX_FILE_SIZE_BYTES)
        validated = validate_upload(content=content, declared_mime=file.content_type)

        storage = LocalFileStorage(root_dir=get_settings().upload_root_dir)
        stored = storage.save_bytes(
            content=content,
            original_filename=file.filename or "upload",
            subdir=f"forum/comments/{comment_id}",
        )

        attachment = await repo.add_comment_attachment(
            comment_id=comment_id,
            file_name=file.filename or "upload",
            file_path=stored.relative_path,
            file_size=validated.size_bytes,
            mime_type=validated.mime_type,
        )
        await session.commit()
        return ForumPostCommentAttachmentPublic.model_validate(attachment)
    except ValidationError:
        _log.warning(
            "forum_comment_attachment_validation_failed",
            comment_id=str(comment_id),
            user_id=str(current_user.id),
            filename=file.filename or "upload",
            declared_mime=file.content_type or "",
        )
        raise
    except Exception:
        _log.exception(
            "forum_comment_attachment_upload_failed",
            comment_id=str(comment_id),
            user_id=str(current_user.id),
            filename=file.filename or "upload",
            declared_mime=file.content_type or "",
        )
        raise


@router.delete("/comments/{comment_id}")
async def delete_forum_comment(
    comment_id: UUID,
    session: AsyncSession = Depends(get_session),
    current_user=Depends(get_current_user),
) -> dict[str, str]:
    """
    Delete a forum comment owned by the current user.

    Args:
        comment_id: Comment UUID.
        session: DB session.
        current_user: Current user.

    Returns:
        dict[str, str]: Deletion status.
    """
    repo = ForumRepository(session)
    comment = await repo.get_comment_by_id(comment_id)
    if comment is None:
        raise NotFoundError(code="comment_not_found", message="Comment not found.", http_status=404)
    if comment.author_id != current_user.id:
        raise ValidationError(code="not_author", message="Only the author can delete this comment.", http_status=403)

    await repo.delete_comment(comment)
    await session.commit()
    return {"status": "deleted"}
