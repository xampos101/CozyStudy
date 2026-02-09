"""
Password hashing and verification.

Security notes:
- Never store raw passwords.
- Use bcrypt directly (avoids passlib/bcrypt 4.1+ compatibility issues).
"""

from __future__ import annotations

import bcrypt

# Bcrypt limit: 72 bytes. Truncate to avoid ValueError.
_BCRYPT_MAX_PASSWORD_BYTES = 72


def _to_bytes(password: str) -> bytes:
    """Encode password to bytes, truncating to bcrypt limit."""
    data = password.encode("utf-8")
    if len(data) > _BCRYPT_MAX_PASSWORD_BYTES:
        return data[:_BCRYPT_MAX_PASSWORD_BYTES]
    return data


def hash_password(password: str) -> str:
    """
    Hash a raw password using bcrypt.

    Args:
        password: Raw password.

    Returns:
        str: Password hash.
    """
    hashed = bcrypt.hashpw(_to_bytes(password), bcrypt.gensalt(rounds=12))
    return hashed.decode("ascii")


def verify_password(password: str, password_hash: str) -> bool:
    """
    Verify a raw password against a stored hash.

    Args:
        password: Raw password.
        password_hash: Stored hash.

    Returns:
        bool: True if match.
    """
    try:
        return bcrypt.checkpw(_to_bytes(password), password_hash.encode("ascii"))
    except (ValueError, TypeError):
        return False

