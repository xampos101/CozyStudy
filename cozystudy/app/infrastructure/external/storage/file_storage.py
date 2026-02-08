"""
Local filesystem storage adapter.

Security notes:
- Store uploads outside any static web root.
- Sanitize filenames and prevent path traversal.
"""

from __future__ import annotations

import os
import re
import uuid
from dataclasses import dataclass
from pathlib import Path


_FILENAME_SAFE_RE = re.compile(r"[^A-Za-z0-9._-]+")


@dataclass(frozen=True, slots=True)
class StoredFile:
    """
    Metadata for a stored file.

    Args:
        relative_path: Relative path under the storage root.
        absolute_path: Absolute filesystem path.
    """

    relative_path: str
    absolute_path: str


class LocalFileStorage:
    """
    Stores uploads on local filesystem under a configured root.
    """

    def __init__(self, root_dir: str) -> None:
        self._root = Path(root_dir).resolve()
        self._root.mkdir(parents=True, exist_ok=True)

    def _sanitize_filename(self, filename: str) -> str:
        """
        Sanitize user-supplied filename.

        Args:
            filename: Original filename.

        Returns:
            str: Sanitized filename.
        """

        name = os.path.basename(filename or "upload")
        name = _FILENAME_SAFE_RE.sub("_", name).strip("._")
        return name[:120] or "upload"

    def save_bytes(self, *, content: bytes, original_filename: str, subdir: str = "") -> StoredFile:
        """
        Save raw bytes to storage.

        Args:
            content: File bytes.
            original_filename: Original filename.
            subdir: Optional subdirectory under root.

        Returns:
            StoredFile: Stored file metadata.
        """

        safe_name = self._sanitize_filename(original_filename)
        ext = Path(safe_name).suffix.lower()
        file_id = uuid.uuid4().hex
        rel_dir = Path(subdir) if subdir else Path()
        rel_path = (rel_dir / f"{file_id}{ext}").as_posix()

        abs_path = (self._root / rel_dir / f"{file_id}{ext}").resolve()
        abs_path.parent.mkdir(parents=True, exist_ok=True)

        # Prevent path traversal by ensuring final path is under root.
        if self._root not in abs_path.parents and abs_path != self._root:
            raise ValueError("Invalid storage path.")

        abs_path.write_bytes(content)
        return StoredFile(relative_path=rel_path, absolute_path=str(abs_path))

