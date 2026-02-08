"""
Upload validation helpers.

Security notes:
- Use allow-lists (MIME + size).
- Consider antivirus scanning in production (hook point provided).
"""

from __future__ import annotations

from dataclasses import dataclass

import filetype

from cozystudy.app.shared.exceptions import ValidationError


ALLOWED_MIME_TYPES: set[str] = {
    "image/jpeg",
    "image/png",
    "image/gif",
    "image/webp",
    "application/pdf",
    "text/plain",
    "text/markdown",
    "application/json",
}

MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024


@dataclass(frozen=True, slots=True)
class ValidatedUpload:
    """
    Result of upload validation.

    Args:
        mime_type: Validated MIME type.
        size_bytes: Size in bytes.
    """

    mime_type: str
    size_bytes: int


def validate_upload(*, content: bytes, declared_mime: str | None) -> ValidatedUpload:
    """
    Validate an uploaded file.

    Args:
        content: File bytes.
        declared_mime: MIME type from client (Content-Type).

    Returns:
        ValidatedUpload: Validated metadata.

    Raises:
        ValidationError: If upload is invalid or disallowed.
    """

    size = len(content)
    if size <= 0 or size > MAX_FILE_SIZE_BYTES:
        raise ValidationError(code="upload_size_invalid", message="File size is invalid.", http_status=400)

    mime = (declared_mime or "").split(";")[0].strip().lower()
    if mime and mime not in ALLOWED_MIME_TYPES:
        raise ValidationError(code="upload_type_not_allowed", message="File type is not allowed.", http_status=400)

    kind = filetype.guess(content)
    if kind is not None:
        detected = kind.mime.lower()
        # If we can detect the type and it's disallowed, block.
        if detected not in ALLOWED_MIME_TYPES:
            raise ValidationError(code="upload_type_not_allowed", message="File type is not allowed.", http_status=400)
        # If client declares something else, prefer detected for storage/DB.
        mime = detected

    if not mime:
        raise ValidationError(code="upload_type_unknown", message="Could not determine file type.", http_status=400)

    return ValidatedUpload(mime_type=mime, size_bytes=size)

