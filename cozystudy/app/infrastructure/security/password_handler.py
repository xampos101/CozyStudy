"""
Password hashing and verification.

Security notes:
- Never store raw passwords.
- Use adaptive hashing (bcrypt).
"""

from __future__ import annotations

from passlib.context import CryptContext


_PWD_CONTEXT = CryptContext(schemes=["bcrypt"], deprecated="auto")


def hash_password(password: str) -> str:
    """
    Hash a raw password using bcrypt.

    Args:
        password: Raw password.

    Returns:
        str: Password hash.
    """

    return _PWD_CONTEXT.hash(password)


def verify_password(password: str, password_hash: str) -> bool:
    """
    Verify a raw password against a stored hash.

    Args:
        password: Raw password.
        password_hash: Stored hash.

    Returns:
        bool: True if match.
    """

    return _PWD_CONTEXT.verify(password, password_hash)

