"""
OpenAI-compatible LLM client (chat completions).

Works with any provider exposing an OpenAI-compatible API surface.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Literal

import httpx

from cozystudy.app.config import get_settings
from cozystudy.app.shared.exceptions import AppError


@dataclass(frozen=True, slots=True)
class LLMMessage:
    """
    Represents a single chat message for LLM APIs.

    Args:
        role: Role.
        content: Message content.
    """

    role: Literal["system", "user", "assistant"]
    content: str


@dataclass(frozen=True, slots=True)
class LLMResult:
    """
    Normalized LLM response.

    Args:
        content: Assistant content.
        prompt_tokens: Prompt token count (if provided).
        completion_tokens: Completion token count (if provided).
        total_tokens: Total tokens (if provided).
    """

    content: str
    prompt_tokens: int | None
    completion_tokens: int | None
    total_tokens: int | None


class OpenAICompatibleClient:
    """
    Minimal OpenAI-compatible API client.
    """

    def __init__(self) -> None:
        self._settings = get_settings()
        if not (self._settings.llm_base_url and self._settings.llm_api_key):
            raise AppError(code="llm_not_configured", message="LLM provider is not configured.", http_status=500)

    async def chat_completion(self, *, model: str, messages: list[LLMMessage]) -> LLMResult:
        """
        Request a chat completion.

        Args:
            model: Model name.
            messages: Chat messages.

        Returns:
            LLMResult: Normalized response.
        """

        url = str(self._settings.llm_base_url).rstrip("/") + "/chat/completions"
        payload = {"model": model, "messages": [{"role": m.role, "content": m.content} for m in messages]}

        headers = {"Authorization": f"Bearer {self._settings.llm_api_key}"}
        async with httpx.AsyncClient(timeout=60.0) as client:
            r = await client.post(url, json=payload, headers=headers)

        if r.status_code != 200:
            if r.status_code == 429:
                raise AppError(
                    code="llm_rate_limited",
                    message="AI provider rate limit reached. Please try again in a minute.",
                    http_status=429,
                )
            raise AppError(code="llm_request_failed", message="LLM request failed.", http_status=502)

        body: dict[str, Any] = r.json()
        try:
            content = str(body["choices"][0]["message"]["content"])
        except Exception as e:
            raise AppError(code="llm_response_invalid", message="LLM response was invalid.", http_status=502) from e

        usage = body.get("usage") or {}
        return LLMResult(
            content=content,
            prompt_tokens=usage.get("prompt_tokens"),
            completion_tokens=usage.get("completion_tokens"),
            total_tokens=usage.get("total_tokens"),
        )

