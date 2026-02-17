"""
Security headers middleware.

Adds basic hardening headers for API responses.
"""

from __future__ import annotations

from collections.abc import Callable

from fastapi import Request, Response
from starlette.middleware.base import BaseHTTPMiddleware

from cozystudy.app.config import get_settings


class SecurityHeadersMiddleware(BaseHTTPMiddleware):
    """
    Adds defensive HTTP response headers.
    """

    async def dispatch(self, request: Request, call_next: Callable) -> Response:  # type: ignore[override]
        """
        Add security headers.

        Args:
            request: Request.
            call_next: Next handler.

        Returns:
            Response: Response with headers.
        """

        response = await call_next(request)
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("X-XSS-Protection", "1; mode=block")
        if request.url.path.startswith("/uploads/"):
            # Allow uploaded files (e.g. PDFs) to be rendered in iframe by the frontend app.
            response.headers.setdefault(
                "Content-Security-Policy",
                "frame-ancestors 'self' http://localhost:3000 http://127.0.0.1:3000",
            )
        else:
            response.headers.setdefault("X-Frame-Options", "DENY")
            response.headers.setdefault(
                "Content-Security-Policy",
                "default-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'self';",
            )
        response.headers.setdefault("Referrer-Policy", "no-referrer")
        response.headers.setdefault("Permissions-Policy", "geolocation=(), microphone=(), camera=()")
        settings = get_settings()
        if settings.app_env == "prod":
            response.headers.setdefault(
                "Strict-Transport-Security",
                f"max-age={int(settings.hsts_max_age)}; includeSubDomains",
            )
        return response

