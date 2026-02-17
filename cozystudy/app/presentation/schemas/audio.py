"""
Audio API schemas.
"""

from __future__ import annotations

from pydantic import BaseModel, Field, field_validator


class PodcastRequest(BaseModel):
    """
    Request payload for generating a podcast MP3 from script text.
    """

    script: str = Field(min_length=1, max_length=12000)
    max_segments: int | None = Field(default=None, ge=1, le=200)

    @field_validator("script")
    @classmethod
    def _validate_script(cls, value: str) -> str:
        cleaned = " ".join(value.split()).strip()
        if len(cleaned) < 3:
            raise ValueError("Podcast script is too short.")
        return cleaned

