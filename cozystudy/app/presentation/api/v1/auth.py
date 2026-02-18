"""
Auth API routes (v1).

Security notes:
- Access + refresh tokens are set as HttpOnly cookies.
- Refresh token is opaque and stored hashed server-side (revocable/rotatable).
"""

from __future__ import annotations

import secrets
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, Request, Response
from sqlalchemy.ext.asyncio import AsyncSession

from cozystudy.app.application.use_cases.auth.login import login_user
from cozystudy.app.application.use_cases.auth.refresh_token import rotate_refresh_token
from cozystudy.app.application.use_cases.auth.register import register_user
from cozystudy.app.config import get_settings
from cozystudy.app.infrastructure.database.base import get_session
from cozystudy.app.infrastructure.database.repositories.auth_repository import AuthRepository
from cozystudy.app.infrastructure.database.repositories.user_repository import UserRepository
from cozystudy.app.infrastructure.security.jwt_handler import verify_access_token
from cozystudy.app.presentation.middleware.auth_middleware import get_current_user
from cozystudy.app.presentation.schemas.auth import AuthResponse, LoginRequest, RegisterRequest
from cozystudy.app.presentation.schemas.user import UserPublic
from cozystudy.app.shared.exceptions import AuthError


router = APIRouter(prefix="/auth", tags=["auth"])


def _cookie_kwargs(settings) -> dict:
    """Common cookie options (secure, samesite) from settings."""
    return {
        "httponly": True,
        "secure": settings.cookie_secure,
        "samesite": settings.cookie_samesite,
    }


def _set_auth_cookies(response: Response, *, access_token: str, refresh_token: str) -> None:
    """
    Set auth cookies on the response.

    In dev, also sets cookies for both Domain=localhost and Domain=127.0.0.1
    so that switching between localhost and 127.0.0.1 does not lose the session.

    Args:
        response: FastAPI response.
        access_token: JWT access token.
        refresh_token: Opaque refresh token.

    Returns:
        None
    """
    settings = get_settings()
    csrf_token = secrets.token_urlsafe(32)
    opts = _cookie_kwargs(settings)

    def set_access(domain: str | None = None) -> None:
        kw = {**opts, "path": "/", "max_age": int(settings.jwt_access_ttl_seconds)}
        if domain is not None:
            kw["domain"] = domain
        response.set_cookie(key="access_token", value=access_token, **kw)

    def set_refresh(domain: str | None = None) -> None:
        kw = {**opts, "path": "/", "max_age": int(settings.jwt_refresh_ttl_seconds)}
        if domain is not None:
            kw["domain"] = domain
        response.set_cookie(key="refresh_token", value=refresh_token, **kw)

    def set_csrf(domain: str | None = None) -> None:
        kw = {
            **{k: v for k, v in opts.items() if k != "httponly"},
            "httponly": False,
            "path": "/",
            "max_age": int(settings.jwt_refresh_ttl_seconds),
        }
        if domain is not None:
            kw["domain"] = domain
        response.set_cookie(key="csrf_token", value=csrf_token, **kw)

    # Default: no domain (cookie for request host)
    set_access()
    set_refresh()
    set_csrf()

    # Dev: set for both loopback hosts so localhost vs 127.0.0.1 both work
    if settings.app_env == "dev":
        for domain in ("localhost", "127.0.0.1"):
            set_access(domain)
            set_refresh(domain)
            set_csrf(domain)


def _clear_auth_cookies(response: Response) -> None:
    """
    Clear auth cookies (including domain-specific ones set in dev).

    Args:
        response: FastAPI response.

    Returns:
        None
    """
    settings = get_settings()
    for name in ("access_token", "refresh_token", "csrf_token"):
        response.delete_cookie(name, path="/")
        if settings.app_env == "dev":
            for domain in ("localhost", "127.0.0.1"):
                response.delete_cookie(name, path="/", domain=domain)


@router.post("/register", response_model=AuthResponse)
async def register(req: RegisterRequest, response: Response, session: AsyncSession = Depends(get_session)) -> AuthResponse:
    """
    Register a new user.

    Args:
        req: Register payload.
        response: Response (for setting cookies).
        session: Database session.

    Returns:
        AuthResponse: Auth payload + user.
    """

    await register_user(session, email=str(req.email), username=req.username, password=req.password, full_name=req.full_name)

    # Auto-login after registration (IP/UA not mandatory here)
    user2, access_token, refresh_token = await login_user(
        session,
        email=str(req.email),
        password=req.password,
        ip_address=None,
        user_agent=None,
    )
    _set_auth_cookies(response, access_token=access_token, refresh_token=refresh_token)
    return AuthResponse(access_token=access_token, user=UserPublic.model_validate(user2))


@router.post("/login", response_model=AuthResponse)
async def login(req: LoginRequest, request: Request, response: Response, session: AsyncSession = Depends(get_session)) -> AuthResponse:
    """
    Login and set auth cookies.

    Args:
        req: Login payload.
        request: Request (for IP/UA).
        response: Response (for setting cookies).
        session: Database session.

    Returns:
        AuthResponse: Auth payload + user.
    """

    ip = request.client.host if request.client else None
    ua = request.headers.get("user-agent")

    user, access_token, refresh_token = await login_user(
        session,
        email=str(req.email),
        password=req.password,
        ip_address=ip,
        user_agent=ua,
    )
    _set_auth_cookies(response, access_token=access_token, refresh_token=refresh_token)
    return AuthResponse(access_token=access_token, user=UserPublic.model_validate(user))


@router.post("/refresh", response_model=AuthResponse)
async def refresh(request: Request, response: Response, session: AsyncSession = Depends(get_session)) -> AuthResponse:
    """
    Rotate refresh token and issue a new access token.

    Args:
        request: Request (to read cookies + IP/UA).
        response: Response (to set cookies).
        session: Database session.

    Returns:
        AuthResponse: New auth payload.
    """

    refresh_token = request.cookies.get("refresh_token", "")
    ip = request.client.host if request.client else None
    ua = request.headers.get("user-agent")

    access_token, new_refresh_token = await rotate_refresh_token(
        session,
        refresh_token_raw=refresh_token,
        ip_address=ip,
        user_agent=ua,
    )

    _set_auth_cookies(response, access_token=access_token, refresh_token=new_refresh_token)

    claims = verify_access_token(access_token)
    user = await UserRepository(session).get_by_id(claims.user_id)
    if user is None:
        raise AuthError(code="auth_user_missing", message="User does not exist.", http_status=401)

    return AuthResponse(access_token=access_token, user=UserPublic.model_validate(user))


@router.get("/ws-token")
async def get_ws_token(request: Request, current_user=Depends(get_current_user)) -> dict[str, str]:
    """
    Return the current access token for use in WebSocket URL query (e.g. cross-origin WS where cookies are not sent).

    Requires cookie or Bearer auth. Returns the same token so the client can pass it as ?access_token=... when opening the room WebSocket.
    """
    token = request.cookies.get("access_token")
    if not token:
        auth = request.headers.get("authorization") or ""
        if auth.lower().startswith("bearer "):
            token = auth.split(" ", 1)[1].strip()
    if not token:
        raise AuthError(code="auth_required", message="Authentication required.", http_status=401)
    return {"access_token": token}


@router.post("/logout")
async def logout(request: Request, response: Response, session: AsyncSession = Depends(get_session)) -> dict[str, str]:
    """
    Logout: revoke refresh token (best-effort) and clear cookies.

    Args:
        request: Request.
        response: Response.
        session: Database session.

    Returns:
        dict[str, str]: Result.
    """

    refresh_token = request.cookies.get("refresh_token")
    if refresh_token:
        auth_repo = AuthRepository(session)
        token_hash = auth_repo.hash_token(refresh_token)
        row = await auth_repo.get_refresh_token_by_hash(token_hash)
        if row is not None and row.revoked_at is None:
            await auth_repo.revoke_refresh_token(row)
            await session.commit()

    _clear_auth_cookies(response)
    return {"status": "ok"}

