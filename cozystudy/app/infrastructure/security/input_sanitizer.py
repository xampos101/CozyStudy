"""
Input sanitization helpers for user-provided content.
"""

from __future__ import annotations

import re
from pathlib import Path

import bleach


class InputSanitizer:
    """Sanitize user inputs to reduce XSS and injection risks."""

    _ALLOWED_HTML_TAGS = [
        "p",
        "br",
        "strong",
        "em",
        "ul",
        "ol",
        "li",
        "code",
        "pre",
        "blockquote",
        "a",
        "h1",
        "h2",
        "h3",
        "h4",
        "h5",
        "h6",
    ]
    _ALLOWED_HTML_ATTRS = {"a": ["href", "title", "rel", "target"]}
    _ALLOWED_UPLOAD_EXTENSIONS = {
        ".jpg",
        ".jpeg",
        ".png",
        ".gif",
        ".webp",
        ".pdf",
        ".txt",
        ".md",
    }

    @classmethod
    def sanitize_plain_text(cls, content: str) -> str:
        """Strip all HTML from plain text (e.g. chat messages)."""
        return bleach.clean(content or "", tags=[], strip=True).strip()

    @classmethod
    def sanitize_html(cls, content: str) -> str:
        """Sanitize HTML by allow-listing safe tags/attributes."""
        return bleach.clean(
            content,
            tags=cls._ALLOWED_HTML_TAGS,
            attributes=cls._ALLOWED_HTML_ATTRS,
            strip=True,
        )

    @staticmethod
    def sanitize_markdown(content: str) -> str:
        """
        Remove obviously dangerous markdown constructs.

        This keeps markdown features while blocking script-like URLs.
        """

        # Strip javascript/data URLs inside markdown links and images.
        safe = re.sub(
            r"\]\(\s*(javascript:|data:)[^)]+\)",
            "](#)",
            content,
            flags=re.IGNORECASE,
        )
        # Remove inline HTML script tags.
        safe = re.sub(r"<\s*script[^>]*>.*?<\s*/\s*script\s*>", "", safe, flags=re.IGNORECASE | re.DOTALL)
        return safe

    @classmethod
    def validate_file_upload(cls, filename: str, content_type: str | None) -> bool:
        """Validate file extension + basic content type presence."""
        if not filename:
            return False
        ext = Path(filename).suffix.lower()
        if ext not in cls._ALLOWED_UPLOAD_EXTENSIONS:
            return False
        if not content_type:
            return False
        return True

