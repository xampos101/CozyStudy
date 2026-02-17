"""
HTTP middleware for per-endpoint rate limiting.
"""

from __future__ import annotations

from collections.abc import Callable

from fastapi import Request, Response
from starlette.middleware.base import BaseHTTPMiddleware

from cozystudy.app.infrastructure.security.jwt_handler import verify_access_token
from cozystudy.app.infrastructure.security.rate_limiter import RateLimiter
from cozystudy.app.shared.exceptions import RateLimitError


class RateLimitMiddleware(BaseHTTPMiddleware):
    """Apply fixed-window rate limits to selected API endpoints."""

    def __init__(self, app, limiter: RateLimiter) -> None:  # type: ignore[no-untyped-def]
        super().__init__(app)
        self._limiter = limiter

    async def dispatch(self, request: Request, call_next: Callable) -> Response:  # type: ignore[override]
        method = request.method.upper()
        route_key = f"{method}:{request.url.path}"

        # Match exact key first, then simple templated patterns.
        limit_conf = self._limiter.LIMITS.get(route_key)
        if limit_conf is None and route_key.startswith("POST:/api/v1/rooms/") and route_key.endswith("/chat"):
            limit_conf = self._limiter.LIMITS.get("POST:/api/v1/rooms/{room_id}/chat")
        if limit_conf is None and route_key.startswith("POST:/api/v1/rooms/") and route_key.endswith("/ai/chat"):
            limit_conf = self._limiter.LIMITS.get("POST:/api/v1/rooms/{room_id}/ai/chat")
        if limit_conf is None and route_key.startswith("POST:/api/v1/rooms/") and "/ai/artifacts/" in route_key:
            limit_conf = self._limiter.LIMITS.get("POST:/api/v1/rooms/{room_id}/ai/artifacts/{type}")
        if limit_conf is None and route_key.startswith("POST:/api/v1/rooms/") and route_key.endswith("/ai/audio-overview"):
            limit_conf = self._limiter.LIMITS.get("POST:/api/v1/rooms/{room_id}/ai/audio-overview")

        if limit_conf is not None:
            max_requests, window_seconds = limit_conf
            subject = self._subject_key(request)
            allowed, current = await self._limiter.check(
                key=f"{subject}:{route_key}",
                max_requests=max_requests,
                window_seconds=window_seconds,
            )
            if not allowed:
                raise RateLimitError(
                    code="rate_limited",
                    message="Too many requests. Please try again later.",
                    http_status=429,
                )

            response = await call_next(request)
            response.headers.setdefault("X-RateLimit-Limit", str(max_requests))
            response.headers.setdefault("X-RateLimit-Remaining", str(max(0, max_requests - current)))
            return response

        return await call_next(request)

    @staticmethod
    def _subject_key(request: Request) -> str:
        """
        Build a stable subject key from authenticated user or client IP.
        """
        token = request.cookies.get("access_token")
        if not token:
            auth_header = request.headers.get("authorization", "")
            if auth_header.lower().startswith("bearer "):
                token = auth_header.split(" ", 1)[1].strip()
        if token:
            try:
                claims = verify_access_token(token)
                return f"user:{claims.user_id}"
            except Exception:
                pass
        ip = request.client.host if request.client else "unknown"
        return f"ip:{ip}"

