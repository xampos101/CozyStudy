"""
Custom exceptions for CozyStudy.

Security notes:
- Do not leak stack traces to the client.
- Map exceptions to safe, specific HTTP error responses.
"""

from __future__ import annotations


class AppError(Exception):
    """
    Base application error with a safe public message.

    Args:
        code: Stable machine-readable error code.
        message: Human-readable message safe to expose to clients.
        http_status: Suggested HTTP status code.
    """

    def __init__(self, code: str, message: str, http_status: int = 400) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
        self.http_status = http_status


class AuthError(AppError):
    """Authentication or authorization error."""


class ValidationError(AppError):
    """Input validation error."""


class NotFoundError(AppError):
    """Resource not found error."""


class ForbiddenError(AppError):
    """Forbidden (e.g., not enough permissions)."""


class ConflictError(AppError):
    """Conflict error (e.g., duplicate resource)."""


class RateLimitError(AppError):
    """Rate limit exceeded error."""

