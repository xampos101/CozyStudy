"""
Authentication API schemas.

Security notes:
- Password fields are write-only; never return them.
"""

from __future__ import annotations

from pydantic import BaseModel, EmailStr, Field

from cozystudy.app.presentation.schemas.user import UserPublic


class RegisterRequest(BaseModel):
    """
    Registration payload.
    """

    email: EmailStr
    username: str = Field(min_length=3, max_length=50)
    password: str = Field(min_length=12, max_length=128)
    full_name: str | None = Field(default=None, max_length=255)


class LoginRequest(BaseModel):
    """
    Login payload.
    """

    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class AuthResponse(BaseModel):
    """
    Login/register response payload.

    Access token is also set as HttpOnly cookie; returned here for non-browser clients.
    """

    access_token: str
    token_type: str = "bearer"
    user: UserPublic

