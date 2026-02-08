"""
User API routes (v1).
"""

from __future__ import annotations

from fastapi import APIRouter, Depends

from cozystudy.app.presentation.middleware.auth_middleware import get_current_user
from cozystudy.app.presentation.schemas.user import UserPublic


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

