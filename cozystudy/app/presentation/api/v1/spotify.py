"""
Spotify OAuth routes (v1).
"""

from __future__ import annotations

import secrets

from fastapi import APIRouter, Depends, Query, Request
from fastapi.responses import RedirectResponse, JSONResponse
from sqlalchemy.ext.asyncio import AsyncSession

from cozystudy.app.config import get_settings
from cozystudy.app.infrastructure.database.base import get_session
from cozystudy.app.infrastructure.database.repositories.spotify_repository import SpotifyRepository
from cozystudy.app.infrastructure.external.spotify.api_client import SpotifyApiClient
from cozystudy.app.infrastructure.external.spotify.oauth_client import SpotifyOAuthClient
from cozystudy.app.infrastructure.security.encryption import EncryptionService
from cozystudy.app.presentation.middleware.auth_middleware import get_current_user
from cozystudy.app.shared.exceptions import AppError


router = APIRouter(prefix="/spotify", tags=["spotify"])


@router.get("/authorize")
async def spotify_authorize(
    request: Request,
    return_to: str | None = Query(default=None),
    current_user=Depends(get_current_user),
) -> RedirectResponse:
    """
    Start Spotify OAuth flow.

    Stores a short-lived state token in HttpOnly cookie and redirects to Spotify.
    Optional return_to URL is stored for redirect after callback.
    """
    state = secrets.token_urlsafe(32)
    scope = "user-read-playback-state user-modify-playback-state user-read-currently-playing"
    url = SpotifyOAuthClient().build_authorize_url(state=state, scope=scope)

    settings = get_settings()
    resp = RedirectResponse(url=url, status_code=302)
    resp.set_cookie(
        key="spotify_oauth_state",
        value=state,
        httponly=True,
        secure=settings.cookie_secure,
        samesite=settings.cookie_samesite,
        max_age=300,
        path="/api/v1/spotify/callback",
    )
    if return_to:
        resp.set_cookie(
            key="spotify_oauth_return_to",
            value=return_to,
            httponly=True,
            secure=settings.cookie_secure,
            samesite=settings.cookie_samesite,
            max_age=300,
            path="/api/v1/spotify/callback",
        )
    return resp


@router.get("/callback")
async def spotify_callback(
    request: Request,
    code: str | None = Query(default=None),
    state: str | None = Query(default=None),
    error: str | None = Query(default=None),
    session: AsyncSession = Depends(get_session),
    current_user=Depends(get_current_user),
) -> dict[str, str]:
    """
    Spotify OAuth callback: validate state, exchange code, store encrypted tokens.

    Args:
        request: Request.
        code: Authorization code.
        state: State parameter.
        error: Error parameter from Spotify.
        session: Database session.
        current_user: Authenticated user.

    Returns:
        dict[str, str]: Status.
    """

    if error:
        raise AppError(code="spotify_oauth_denied", message="Spotify authorization was denied.", http_status=400)

    if not code or not state:
        raise AppError(code="spotify_oauth_invalid", message="Missing Spotify OAuth parameters.", http_status=400)

    cookie_state = request.cookies.get("spotify_oauth_state")
    if not cookie_state or cookie_state != state:
        raise AppError(code="spotify_oauth_state_invalid", message="Invalid Spotify OAuth state.", http_status=400)

    token = await SpotifyOAuthClient().exchange_code(code=code)
    me = await SpotifyApiClient().get_me(access_token=token.access_token)

    enc = EncryptionService.from_settings()
    access_enc = enc.encrypt_to_b64(token.access_token, aad=b"spotify:access")
    refresh_enc = enc.encrypt_to_b64(token.refresh_token, aad=b"spotify:refresh")

    await SpotifyRepository(session).upsert_connection(
        user_id=current_user.id,
        access_token_enc=access_enc,
        refresh_token_enc=refresh_enc,
        token_expires_at=token.expires_at,
        spotify_user_id=me.id,
        spotify_username=me.display_name,
        scope=token.scope,
    )
    await session.commit()

    return_to = request.cookies.get("spotify_oauth_return_to")
    if return_to and return_to.startswith(("http://localhost", "https://", "http://127.0.0.1")):
        resp = RedirectResponse(url=return_to, status_code=302)
        resp.delete_cookie("spotify_oauth_return_to", path="/api/v1/spotify/callback")
        return resp
    return JSONResponse(content={"status": "connected"})

