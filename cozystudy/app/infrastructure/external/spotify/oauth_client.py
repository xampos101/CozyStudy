"""
Spotify OAuth2 client.

Implements Authorization Code flow.
"""

from __future__ import annotations

import base64
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from typing import Any
from urllib.parse import urlencode

import httpx

from cozystudy.app.config import get_settings
from cozystudy.app.shared.exceptions import AppError


@dataclass(frozen=True, slots=True)
class SpotifyTokenResponse:
    """
    Normalized Spotify token response.

    Args:
        access_token: Raw access token.
        refresh_token: Raw refresh token.
        expires_at: Expiration timestamp.
        scope: Scope string.
    """

    access_token: str
    refresh_token: str
    expires_at: datetime
    scope: str | None


class SpotifyOAuthClient:
    """
    Minimal Spotify OAuth client.
    """

    AUTH_BASE = "https://accounts.spotify.com/authorize"
    TOKEN_URL = "https://accounts.spotify.com/api/token"

    def __init__(self) -> None:
        self._settings = get_settings()

    def build_authorize_url(self, *, state: str, scope: str) -> str:
        """
        Build Spotify authorization URL.

        Args:
            state: CSRF state token.
            scope: Space-separated scope string.

        Returns:
            str: Full authorization URL.
        """

        if not (self._settings.spotify_client_id and self._settings.spotify_redirect_uri):
            raise AppError(code="spotify_not_configured", message="Spotify is not configured.", http_status=500)

        params = {
            "response_type": "code",
            "client_id": self._settings.spotify_client_id,
            "redirect_uri": str(self._settings.spotify_redirect_uri),
            "scope": scope,
            "state": state,
        }
        return f"{self.AUTH_BASE}?{urlencode(params)}"

    async def exchange_code(self, *, code: str) -> SpotifyTokenResponse:
        """
        Exchange authorization code for tokens.

        Args:
            code: Authorization code.

        Returns:
            SpotifyTokenResponse: Token payload.
        """

        if not (self._settings.spotify_client_id and self._settings.spotify_client_secret and self._settings.spotify_redirect_uri):
            raise AppError(code="spotify_not_configured", message="Spotify is not configured.", http_status=500)

        basic = base64.b64encode(f"{self._settings.spotify_client_id}:{self._settings.spotify_client_secret}".encode("utf-8")).decode(
            "ascii"
        )

        data = {
            "grant_type": "authorization_code",
            "code": code,
            "redirect_uri": str(self._settings.spotify_redirect_uri),
        }

        async with httpx.AsyncClient(timeout=10.0) as client:
            r = await client.post(self.TOKEN_URL, data=data, headers={"Authorization": f"Basic {basic}"})

        if r.status_code != 200:
            raise AppError(code="spotify_token_exchange_failed", message="Spotify token exchange failed.", http_status=502)

        body: dict[str, Any] = r.json()
        access_token = str(body.get("access_token", ""))
        refresh_token = str(body.get("refresh_token", ""))
        expires_in = int(body.get("expires_in", 0))
        scope = body.get("scope")

        if not access_token or not refresh_token or expires_in <= 0:
            raise AppError(code="spotify_token_exchange_failed", message="Spotify token exchange returned invalid data.", http_status=502)

        now = datetime.now(timezone.utc)
        expires_at = now + timedelta(seconds=expires_in)
        return SpotifyTokenResponse(access_token=access_token, refresh_token=refresh_token, expires_at=expires_at, scope=str(scope) if scope else None)

