"""
ElevenLabs text-to-speech client.
"""

from __future__ import annotations

import httpx

from cozystudy.app.config import get_settings
from cozystudy.app.shared.exceptions import AppError, ValidationError


class ElevenLabsTTSClient:
    """
    Minimal ElevenLabs TTS client.
    """

    def __init__(self) -> None:
        self._settings = get_settings()
        if not self._settings.elevenlabs_api_key:
            raise AppError(code="tts_not_configured", message="ElevenLabs is not configured.", http_status=500)

    async def synthesize(self, *, text: str) -> bytes:
        """
        Synthesize text into MP3 bytes.

        Args:
            text: Input text to synthesize.

        Returns:
            bytes: MP3 bytes.
        """
        cleaned = text.strip()
        if not cleaned:
            raise ValidationError(code="tts_empty_text", message="TTS input is empty.", http_status=400)
        if len(cleaned) > 5000:
            raise ValidationError(code="tts_text_too_long", message="TTS input is too long.", http_status=400)

        url = (
            f"https://api.elevenlabs.io/v1/text-to-speech/{self._settings.elevenlabs_voice_id}"
            "?output_format=mp3_44100_128"
        )
        payload = {
            "model_id": self._settings.elevenlabs_model_id,
            "text": cleaned,
        }
        headers = {
            "xi-api-key": self._settings.elevenlabs_api_key,
            "accept": "audio/mpeg",
            "content-type": "application/json",
        }
        async with httpx.AsyncClient(timeout=45.0) as client:
            response = await client.post(url, json=payload, headers=headers)

        if response.status_code != 200:
            raise AppError(code="tts_request_failed", message="TTS synthesis failed.", http_status=502)
        if not response.content:
            raise AppError(code="tts_empty_audio", message="TTS provider returned empty audio.", http_status=502)
        return response.content

