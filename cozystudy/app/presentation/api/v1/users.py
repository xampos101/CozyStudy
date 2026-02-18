"""
User API routes (v1).
"""

from __future__ import annotations

from fastapi import APIRouter, Depends, Query, Request, File, UploadFile
from datetime import UTC, datetime
from sqlalchemy.ext.asyncio import AsyncSession

from cozystudy.app.application.use_cases.gdpr.delete_user_data import delete_user_data
from cozystudy.app.application.use_cases.gdpr.export_user_data import export_user_data
from cozystudy.app.application.services.file_validator import MAX_FILE_SIZE_BYTES, validate_upload
from cozystudy.app.config import get_settings
from cozystudy.app.infrastructure.database.base import get_session
from cozystudy.app.infrastructure.database.repositories.auth_repository import AuthRepository
from cozystudy.app.infrastructure.database.repositories.pomodoro_repository import PomodoroRepository
from cozystudy.app.infrastructure.database.repositories.user_repository import UserRepository
from cozystudy.app.infrastructure.external.storage.file_storage import LocalFileStorage
from cozystudy.app.infrastructure.security.audit_logger import AuditLogger
from cozystudy.app.infrastructure.security.input_sanitizer import InputSanitizer
from cozystudy.app.presentation.middleware.auth_middleware import get_current_user
from cozystudy.app.presentation.schemas.user import (
    UserConsentPublic,
    UserConsentsListResponse,
    UserConsentUpsertRequest,
    UserDataExportResponse,
    UserPomodoroCompleteRequest,
    UserProfileUpdateRequest,
    UserPublic,
    UserSearchResult,
    UserStatsPublic,
)
from cozystudy.app.shared.exceptions import ValidationError


router = APIRouter(prefix="/users", tags=["users"])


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


def _pet_stage_from_streak(streak: int) -> str:
    """Map streak length to a cloud pet growth stage."""
    if streak <= 0:
        return "seed"
    if streak <= 2:
        return "tiny_cloud"
    if streak <= 6:
        return "small_cloud"
    if streak <= 13:
        return "medium_cloud"
    return "big_cloud"


async def _build_user_stats(session: AsyncSession, user_id) -> UserStatsPublic:
    repo = PomodoroRepository(session)
    completion_days = await repo.get_completion_days(user_id=user_id)
    current_streak = repo.compute_current_streak(completion_days, today=datetime.now(UTC).date())
    longest_streak = repo.compute_longest_streak(completion_days)
    total_completed = await repo.count_total_completed(user_id=user_id)
    return UserStatsPublic(
        current_streak=current_streak,
        longest_streak=longest_streak,
        total_completed_pomodoros=total_completed,
        pet_stage=_pet_stage_from_streak(current_streak),
    )


@router.get("/me", response_model=UserPublic)
async def me(current_user=Depends(get_current_user)) -> UserPublic:
    """
    Return the currently authenticated user.

    Args:
        current_user: Resolved user model from auth dependency.

    Returns:
        UserPublic: Public user payload.
    """

    return UserPublic.model_validate(current_user)


@router.patch("/me", response_model=UserPublic)
async def update_me(
    req: UserProfileUpdateRequest,
    session: AsyncSession = Depends(get_session),
    current_user=Depends(get_current_user),
) -> UserPublic:
    """
    Update editable profile fields for the current user.
    """
    repo = UserRepository(session)
    updates: dict[str, str | None] = {}
    if "full_name" in req.model_fields_set:
        full_name = InputSanitizer.sanitize_plain_text(req.full_name or "")
        updates["full_name"] = full_name or None
    if "bio" in req.model_fields_set:
        bio = InputSanitizer.sanitize_plain_text(req.bio or "")
        updates["bio"] = bio or None

    if updates:
        update_kwargs: dict[str, str | None] = {}
        if "full_name" in updates:
            update_kwargs["full_name"] = updates["full_name"]
        if "bio" in updates:
            update_kwargs["bio"] = updates["bio"]
        await repo.update_profile(current_user, **update_kwargs)
        await session.commit()
        await session.refresh(current_user)
    return UserPublic.model_validate(current_user)


@router.post("/me/avatar", response_model=UserPublic)
async def upload_me_avatar(
    file: UploadFile = File(...),
    session: AsyncSession = Depends(get_session),
    current_user=Depends(get_current_user),
) -> UserPublic:
    """
    Upload and set profile avatar image for current user.
    """
    content = await _read_upload_limited(file, max_bytes=MAX_FILE_SIZE_BYTES)
    validated = validate_upload(content=content, declared_mime=file.content_type)
    if not validated.mime_type.startswith("image/"):
        raise ValidationError(
            code="avatar_type_not_allowed",
            message="Only image files are allowed for profile avatar.",
            http_status=400,
        )
    storage = LocalFileStorage(root_dir=get_settings().upload_root_dir)
    stored = storage.save_bytes(
        content=content,
        original_filename=file.filename or "avatar",
        subdir=f"users/{current_user.id}/avatar",
    )
    await UserRepository(session).update_profile(current_user, avatar_url=stored.relative_path)
    await session.commit()
    await session.refresh(current_user)
    return UserPublic.model_validate(current_user)


@router.get("/me/stats", response_model=UserStatsPublic)
async def me_stats(
    session: AsyncSession = Depends(get_session),
    current_user=Depends(get_current_user),
) -> UserStatsPublic:
    """
    Return streak and cloud pet progression stats for current user.
    """
    return await _build_user_stats(session, current_user.id)


@router.post("/me/pomodoro-complete", response_model=UserStatsPublic)
async def record_me_pomodoro_complete(
    req: UserPomodoroCompleteRequest,
    session: AsyncSession = Depends(get_session),
    current_user=Depends(get_current_user),
) -> UserStatsPublic:
    """
    Record one completed pomodoro work session for the current user.
    """
    if req.session_type != "pomodoro":
        raise ValidationError(
            code="unsupported_session_type",
            message="Only pomodoro work sessions are tracked for streaks.",
            http_status=400,
        )
    await PomodoroRepository(session).record_completed_pomodoro(
        user_id=current_user.id,
        room_id=req.room_id,
        started_at=req.started_at,
        duration_minutes=req.duration_minutes,
    )
    await session.commit()
    return await _build_user_stats(session, current_user.id)


@router.get("/search", response_model=list[UserSearchResult])
async def search_users(
    q: str = Query(..., min_length=1, max_length=50),
    limit: int = Query(20, ge=1, le=50),
    session: AsyncSession = Depends(get_session),
    current_user=Depends(get_current_user),
) -> list[UserSearchResult]:
    """
    Search users by username (for friend requests). Returns id, username, avatar_url only.
    Excludes current user. Auth required.
    """
    users = await UserRepository(session).search_by_username(
        q, exclude_user_id=current_user.id, limit=limit
    )
    return [UserSearchResult.model_validate(u) for u in users]


@router.get("/me/export", response_model=UserDataExportResponse)
async def export_me_data(
    request: Request,
    session: AsyncSession = Depends(get_session),
    current_user=Depends(get_current_user),
) -> UserDataExportResponse:
    """
    Export authenticated user's data (GDPR Article 20).
    """
    payload = await export_user_data(session, user_id=current_user.id)
    await AuditLogger(session).log_data_access(
        user_id=current_user.id,
        action="gdpr_export",
        resource_type="user_data",
        resource_id=current_user.id,
        ip_address=request.client.host if request.client else None,
        user_agent=request.headers.get("user-agent"),
    )
    await session.commit()
    return UserDataExportResponse(data=payload)


@router.delete("/me")
async def delete_me_data(
    request: Request,
    hard: bool = Query(False),
    session: AsyncSession = Depends(get_session),
    current_user=Depends(get_current_user),
) -> dict[str, str]:
    """
    Delete/anonymize authenticated user's data (GDPR Article 17).
    """
    await delete_user_data(session, user_id=current_user.id, hard_delete=hard)
    await AuditLogger(session).log_data_access(
        user_id=current_user.id,
        action="gdpr_delete_hard" if hard else "gdpr_delete_soft",
        resource_type="user_data",
        resource_id=current_user.id,
        ip_address=request.client.host if request.client else None,
        user_agent=request.headers.get("user-agent"),
    )
    await session.commit()
    return {"status": "deleted" if hard else "anonymized"}


@router.get("/me/consents", response_model=UserConsentsListResponse)
async def list_me_consents(
    session: AsyncSession = Depends(get_session),
    current_user=Depends(get_current_user),
) -> UserConsentsListResponse:
    """List current user's consent history."""
    items = await AuthRepository(session).list_user_consents(current_user.id)
    return UserConsentsListResponse(items=[UserConsentPublic.model_validate(x) for x in items])


@router.post("/me/consents", response_model=UserConsentPublic)
async def upsert_me_consent(
    request: Request,
    req: UserConsentUpsertRequest,
    session: AsyncSession = Depends(get_session),
    current_user=Depends(get_current_user),
) -> UserConsentPublic:
    """Create or update a consent record for the current user."""
    row = await AuthRepository(session).upsert_user_consent(
        user_id=current_user.id,
        consent_type=req.consent_type,
        version=req.version,
        granted=req.granted,
        ip_address=request.client.host if request.client else None,
    )
    await AuditLogger(session).log_data_access(
        user_id=current_user.id,
        action="consent_updated",
        resource_type="consent",
        resource_id=row.id,
        ip_address=request.client.host if request.client else None,
        user_agent=request.headers.get("user-agent"),
        metadata={"consent_type": req.consent_type, "version": req.version, "granted": req.granted},
    )
    await session.commit()
    return UserConsentPublic.model_validate(row)

