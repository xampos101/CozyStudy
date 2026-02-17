from __future__ import annotations

from cozystudy.app.infrastructure.security.rate_limiter import RateLimiter


def test_room_ai_rate_limits_registered() -> None:
    limiter = RateLimiter()
    assert "POST:/api/v1/rooms/{room_id}/ai/chat" in limiter.LIMITS
    assert "POST:/api/v1/rooms/{room_id}/ai/artifacts/{type}" in limiter.LIMITS
    assert "POST:/api/v1/rooms/{room_id}/ai/audio-overview" in limiter.LIMITS

