"""
CSRF protection middleware (double-submit cookie).

Why needed:
- Auth uses HttpOnly cookies, which browsers attach automatically.
- For state-changing requests, enforce an additional header token.

Mechanism:
- Server sets `csrf_token` cookie (readable by JS).
- Client must send the same value in `X-CSRF-Token` header.
"""

from __future__ import annotations

from collections.abc import Callable

from fastapi import Request, Response
from starlette.middleware.base import BaseHTTPMiddleware

from cozystudy.app.shared.exceptions import AuthError


class CSRFMiddleware(BaseHTTPMiddleware):
    """
    Enforces CSRF token checks for cookie-authenticated requests.

    Notes:
    - If the request uses an Authorization header (Bearer token), CSRF is not required.
    - Exempt specific paths (auth, OAuth callbacks).
    """

    def __init__(self, app, *, exempt_paths: set[str] | None = None) -> None:  # type: ignore[no-untyped-def]
        super().__init__(app)
        self._exempt_paths = exempt_paths or set()

    async def dispatch(self, request: Request, call_next: Callable) -> Response:  # type: ignore[override]
        """
        Enforce CSRF checks for unsafe methods.

        Args:
            request: Incoming request.
            call_next: Next middleware/handler.

        Returns:
            Response: Response.
        """

        if request.url.path in self._exempt_paths:
            return await call_next(request)

        if request.method.upper() in {"POST", "PUT", "PATCH", "DELETE"}:
            auth_header = request.headers.get("authorization", "")
            if auth_header.lower().startswith("bearer "):
                return await call_next(request)

            access_cookie = request.cookies.get("access_token")
            if access_cookie:
                csrf_cookie = request.cookies.get("csrf_token", "")
                csrf_header = request.headers.get("x-csrf-token", "")
                if not csrf_cookie or not csrf_header or csrf_cookie != csrf_header:
                    raise AuthError(code="csrf_failed", message="CSRF validation failed.", http_status=403)

        return await call_next(request)

