"""
Content sanitization helpers (XSS prevention).

Notes:
- If rendering user-generated HTML, sanitize on write or on render.
- For markdown, sanitize during rendering.
"""

from __future__ import annotations

import bleach


def sanitize_html(html: str) -> str:
    """
    Sanitize HTML using a conservative allowlist.

    Args:
        html: Raw HTML.

    Returns:
        str: Sanitized HTML.
    """

    allowed_tags = [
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
    allowed_attrs = {"a": ["href", "title", "rel", "target"]}
    return bleach.clean(html, tags=allowed_tags, attributes=allowed_attrs, strip=True)

