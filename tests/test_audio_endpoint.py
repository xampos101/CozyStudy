from __future__ import annotations

import asyncio

import pytest

from cozystudy.app.presentation.api.v1 import audio as audio_api
from cozystudy.app.presentation.schemas.audio import PodcastRequest


@pytest.mark.asyncio
async def test_generate_podcast_audio_returns_mp3(monkeypatch) -> None:
    async def fake_generate(script: str, *, max_segments: int | None = None) -> bytes:
        await asyncio.sleep(0)
        assert script == "Καλημέρα. Τι κάνεις;"
        assert max_segments is None
        return b"ID3-fake"

    monkeypatch.setattr(audio_api, "generate_podcast_mp3", fake_generate)
    req = PodcastRequest(script="Καλημέρα. Τι κάνεις;")

    response = await audio_api.generate_podcast_audio(req=req, current_user=object())  # type: ignore[arg-type]

    assert response.media_type == "audio/mpeg"
    assert response.body == b"ID3-fake"
    assert "attachment; filename=" in response.headers.get("content-disposition", "")
    assert response.headers.get("content-disposition", "").endswith(".mp3\"")

