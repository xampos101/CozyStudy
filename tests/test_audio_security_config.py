from __future__ import annotations

from cozystudy.app.infrastructure.security.rate_limiter import RateLimiter


def test_audio_podcast_rate_limit_registered() -> None:
    limiter = RateLimiter()
    assert "POST:/api/v1/audio/podcast" in limiter.LIMITS

