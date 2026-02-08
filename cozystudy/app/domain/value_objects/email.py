"""
Email value object.

Keeps validation logic in the domain layer (framework-agnostic).
"""

from __future__ import annotations

import re
from dataclasses import dataclass


_EMAIL_RE = re.compile(r"^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$")


@dataclass(frozen=True, slots=True)
class Email:
    """
    Validated email address.

    Args:
        value: Email string.
    """

    value: str

    def __post_init__(self) -> None:
        """
        Validate email format.

        Raises:
            ValueError: If email is invalid.
        """

        if not self.value or len(self.value) > 255 or not _EMAIL_RE.match(self.value):
            raise ValueError("Invalid email address format.")

