"""
Utilities for image-intent detection and Pollinations markdown responses.
"""

from __future__ import annotations

import json
import logging
import re
from urllib.parse import quote

from cozystudy.app.infrastructure.external.ai.openai_client import LLMMessage, OpenAICompatibleClient

_log = logging.getLogger(__name__)
_POLLINATIONS_BASE_URL = "https://image.pollinations.ai/prompt/"
_MAX_PROMPT_LENGTH = 280


def _extract_json_object(raw: str) -> dict[str, object] | None:
    """
    Extract and parse a JSON object from model output.

    Args:
        raw: Raw model response text.

    Returns:
        dict[str, object] | None: Parsed JSON object or None if parsing fails.
    """
    text = raw.strip()
    try:
        parsed = json.loads(text)
        if isinstance(parsed, dict):
            return parsed
    except Exception:
        pass

    fenced = re.search(r"```(?:json)?\s*(\{[^\}]*\})\s*```", text, flags=re.DOTALL | re.IGNORECASE)
    if fenced:
        try:
            parsed = json.loads(fenced.group(1))
            if isinstance(parsed, dict):
                return parsed
        except Exception:
            return None

    inline = re.search(r"(\{.*\})", text, flags=re.DOTALL)
    if inline:
        try:
            parsed = json.loads(inline.group(1))
            if isinstance(parsed, dict):
                return parsed
        except Exception:
            return None

    return None


def _build_pollinations_markdown(image_prompt: str) -> str:
    """
    Build a markdown image tag from an English prompt.

    Args:
        image_prompt: Descriptive prompt in English.

    Returns:
        str: Markdown image tag.
    """
    cleaned = re.sub(r"\s+", " ", image_prompt).strip()
    if len(cleaned) > _MAX_PROMPT_LENGTH:
        cleaned = cleaned[:_MAX_PROMPT_LENGTH].rstrip()
    encoded_prompt = quote(cleaned, safe="")
    image_url = f"{_POLLINATIONS_BASE_URL}{encoded_prompt}"
    return f"![{cleaned}]({image_url})"


async def maybe_handle_image_request(
    *,
    prompt: str,
    client: OpenAICompatibleClient,
    model: str,
) -> str | None:
    """
    Detect image intent and build a Pollinations markdown response.

    This performs a lightweight LLM classification pass. If the user's prompt asks
    for an image, it also returns a generated English prompt.

    Args:
        prompt: Raw user prompt.
        client: OpenAI-compatible client.
        model: LLM model name.

    Returns:
        str | None: Markdown image response or None when not an image request.
    """
    instruction = (
        "You are an intent classifier for a study assistant. "
        "Determine if the user is asking to create/show/generate an image, drawing, artwork, icon, photo, logo, "
        "illustration, or visual scene. "
        "Respond with JSON only using exactly these keys: "
        '{"is_image_request": boolean, "english_prompt": string}. '
        'If is_image_request is false, set english_prompt to "". '
        "If true, english_prompt must be a concise, descriptive English prompt suitable for image generation."
    )
    user_payload = f"USER_PROMPT:\n{prompt}"

    try:
        result = await client.chat_completion(
            model=model,
            messages=[
                LLMMessage(role="system", content=instruction),
                LLMMessage(role="user", content=user_payload),
            ],
        )
    except Exception:
        _log.exception("image_intent_classification_failed")
        return None

    payload = _extract_json_object(result.content)
    if not payload:
        return None

    is_image_request = payload.get("is_image_request") is True
    english_prompt = payload.get("english_prompt")
    if not is_image_request or not isinstance(english_prompt, str) or not english_prompt.strip():
        return None

    return _build_pollinations_markdown(english_prompt)

