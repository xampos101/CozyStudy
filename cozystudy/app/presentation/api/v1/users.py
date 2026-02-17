"""
User API routes (v1).
"""

from __future__ import annotations

from fastapi import APIRouter, Depends, Query, Request
from sqlalchemy.ext.asyncio import AsyncSession

from cozystudy.app.application.use_cases.gdpr.delete_user_data import delete_user_data
from cozystudy.app.application.use_cases.gdpr.export_user_data import export_user_data
from cozystudy.app.infrastructure.database.base import get_session
from cozystudy.app.infrastructure.database.repositories.auth_repository import AuthRepository
from cozystudy.app.infrastructure.security.audit_logger import AuditLogger
from cozystudy.app.presentation.middleware.auth_middleware import get_current_user
from cozystudy.app.presentation.schemas.user import (
    UserConsentPublic,
    UserConsentsListResponse,
    UserConsentUpsertRequest,
    UserDataExportResponse,
    UserPublic,
)


router = APIRouter(prefix="/users", tags=["users"])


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

