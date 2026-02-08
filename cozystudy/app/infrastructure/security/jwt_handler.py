"""
JWT utilities (RS256).

Security notes:
- Use RS256 with key rotation support (via key files).
- Keep access tokens short-lived; use refresh tokens (stored hashed server-side).
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from functools import lru_cache

import jwt

from cozystudy.app.config import Settings, get_settings
from cozystudy.app.shared.exceptions import AuthError


@dataclass(frozen=True, slots=True)
class TokenClaims:
    """
    Strongly-typed token claims extracted from a verified JWT.

    Args:
        user_id: User UUID.
        exp: Expiration datetime.
        iat: Issued-at datetime.
        issuer: Issuer string.
        audience: Audience string.
    """

    user_id: uuid.UUID
    exp: datetime
    iat: datetime
    issuer: str
    audience: str


@lru_cache(maxsize=1)
def _private_key(settings: Settings) -> bytes:
    return settings.read_jwt_private_key_pem()


@lru_cache(maxsize=1)
def _public_key(settings: Settings) -> bytes:
    return settings.read_jwt_public_key_pem()


def create_access_token(user_id: uuid.UUID, *, now: datetime | None = None) -> str:
    """
    Create a short-lived JWT access token.

    Args:
        user_id: User UUID.
        now: Current time (UTC). If None, uses now().

    Returns:
        str: Encoded JWT.
    """

    settings = get_settings()
    now = now or datetime.now(timezone.utc)
    exp = now + timedelta(seconds=int(settings.jwt_access_ttl_seconds))

    payload = {
        "sub": str(user_id),
        "iss": settings.jwt_issuer,
        "aud": settings.jwt_audience,
        "iat": int(now.timestamp()),
        "exp": int(exp.timestamp()),
        "typ": "access",
    }
    return jwt.encode(payload, _private_key(settings), algorithm="RS256")


def verify_access_token(token: str) -> TokenClaims:
    """
    Verify an RS256 access token and return typed claims.

    Args:
        token: JWT string.

    Returns:
        TokenClaims: Parsed claims.

    Raises:
        AuthError: If token is invalid/expired.
    """

    settings = get_settings()
    try:
        payload = jwt.decode(
            token,
            _public_key(settings),
            algorithms=["RS256"],
            audience=settings.jwt_audience,
            issuer=settings.jwt_issuer,
            options={"require": ["exp", "iat", "sub", "iss", "aud"]},
        )
    except jwt.ExpiredSignatureError as e:
        raise AuthError(code="auth_token_expired", message="Access token expired.", http_status=401) from e
    except jwt.PyJWTError as e:
        raise AuthError(code="auth_token_invalid", message="Invalid access token.", http_status=401) from e

    if payload.get("typ") != "access":
        raise AuthError(code="auth_token_invalid", message="Invalid access token type.", http_status=401)

    try:
        user_id = uuid.UUID(str(payload["sub"]))
    except Exception as e:
        raise AuthError(code="auth_token_invalid", message="Invalid access token subject.", http_status=401) from e

    exp = datetime.fromtimestamp(int(payload["exp"]), tz=timezone.utc)
    iat = datetime.fromtimestamp(int(payload["iat"]), tz=timezone.utc)
    return TokenClaims(
        user_id=user_id,
        exp=exp,
        iat=iat,
        issuer=str(payload["iss"]),
        audience=str(payload["aud"]),
    )

