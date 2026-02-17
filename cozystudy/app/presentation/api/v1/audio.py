"""
Audio API routes (v1).
"""

from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, Response

from cozystudy.app.application.services.podcast_tts_service import generate_podcast_mp3
from cozystudy.app.infrastructure.database.models.user import UserModel
from cozystudy.app.presentation.middleware.auth_middleware import get_current_user
from cozystudy.app.presentation.schemas.audio import PodcastRequest

router = APIRouter(prefix="/audio", tags=["audio"])


@router.post("/podcast")
async def generate_podcast_audio(
    req: PodcastRequest,
    current_user: UserModel = Depends(get_current_user),
) -> Response:
    """
    Generate a podcast MP3 from script text using alternating multilingual voices.

    Args:
        req: Podcast request payload.
        current_user: Authenticated user.

    Returns:
        Response: MP3 audio file bytes.
    """
    _ = current_user
    audio_bytes = await generate_podcast_mp3(req.script, max_segments=req.max_segments)
    filename = f"podcast_{uuid.uuid4().hex}.mp3"
    return Response(
        content=audio_bytes,
        media_type="audio/mpeg",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )

