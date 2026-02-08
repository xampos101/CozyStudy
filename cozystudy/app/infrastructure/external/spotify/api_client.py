"""
Spotify Web API client.

Only minimal endpoints required for connecting the account are implemented.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

import httpx

from cozystudy.app.shared.exceptions import AppError


@dataclass(frozen=True, slots=True)
class SpotifyMe:
    """
    Subset of Spotify /me payload.

    Args:
        id: Spotify user id.
        display_name: Display name.
    """

    id: str
    display_name: str | None


class SpotifyApiClient:
    """
    Minimal Spotify API client.
    """

    BASE_URL = "https://api.spotify.com/v1"

    async def get_me(self, *, access_token: str) -> SpotifyMe:
        """
        Fetch current Spotify user's profile.

        Args:
            access_token: OAuth access token.

        Returns:
            SpotifyMe: Profile data.
        """

        async with httpx.AsyncClient(timeout=10.0) as client:
            r = await client.get(f"{self.BASE_URL}/me", headers={"Authorization": f"Bearer {access_token}"})

        if r.status_code != 200:
            raise AppError(code="spotify_api_failed", message="Spotify API request failed.", http_status=502)

        body: dict[str, Any] = r.json()
        sid = str(body.get("id", ""))
        if not sid:
            raise AppError(code="spotify_api_failed", message="Spotify API returned invalid data.", http_status=502)
        return SpotifyMe(id=sid, display_name=body.get("display_name"))

