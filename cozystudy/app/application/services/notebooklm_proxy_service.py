"""
Proxy service for LlamaNotebookLM MCP tools.
"""

from __future__ import annotations

import logging
from collections.abc import Sequence
from typing import Any

from cozystudy.app.config import Settings, get_settings
from cozystudy.app.shared.exceptions import AppError

_log = logging.getLogger(__name__)


class NotebookLMProxyService:
    """Calls LlamaNotebookLM MCP tools through Streamable HTTP."""

    def __init__(self, settings: Settings | None = None) -> None:
        self._settings = settings or get_settings()

    async def process_file(self, file_path: str) -> dict[str, Any]:
        """
        Process and ingest a local file in NotebookLM pipeline.

        Args:
            file_path: Absolute local path to a source file.

        Returns:
            dict[str, Any]: Parsed MCP response payload.
        """
        raw_text, payload = await self._call_tool("process_file_tool", {"filename": file_path})
        return {"raw_text": raw_text, "payload": payload}

    async def query(self, question: str) -> dict[str, Any]:
        """
        Query NotebookLM index and parse answer/sources.

        Args:
            question: User question text.

        Returns:
            dict[str, Any]: Answer, citations and raw text.
        """
        raw_text, payload = await self._call_tool("query_index_tool", {"question": question})
        answer, citations = self._parse_answer_and_sources(raw_text)
        return {"answer": answer, "citations": citations, "raw_text": raw_text, "payload": payload}

    async def get_mind_map(self, summary: str, highlights: Sequence[str]) -> dict[str, Any]:
        """
        Generate a mind map from summary/highlights.

        Args:
            summary: Summary text.
            highlights: Key highlights.

        Returns:
            dict[str, Any]: Mind-map raw text and payload.
        """
        raw_text, payload = await self._call_tool(
            "get_mind_map_tool",
            {"summary": summary, "highlights": list(highlights)},
        )
        return {"mind_map": raw_text, "payload": payload}

    async def _call_tool(self, tool_name: str, arguments: dict[str, Any]) -> tuple[str, Any]:
        if not self._settings.notebooklm_enabled:
            raise AppError(
                code="notebooklm_disabled",
                message="NotebookLM proxy is disabled. Set NOTEBOOKLM_ENABLED=true.",
                http_status=503,
            )
        if not self._settings.notebooklm_mcp_url:
            raise AppError(
                code="notebooklm_missing_url",
                message="NOTEBOOKLM_MCP_URL is not configured.",
                http_status=503,
            )
        try:
            from llama_index.tools.mcp import BasicMCPClient
        except Exception as exc:  # pragma: no cover - import guard
            raise AppError(
                code="notebooklm_client_missing",
                message="NotebookLM MCP client is missing. Install llama-index-tools-mcp.",
                http_status=503,
            ) from exc

        client = BasicMCPClient(command_or_url=str(self._settings.notebooklm_mcp_url))
        try:
            result = await client.call_tool(tool_name=tool_name, arguments=arguments)
        except Exception as exc:
            _log.exception("notebooklm_tool_call_failed", extra={"tool_name": tool_name})
            raise AppError(
                code="notebooklm_unavailable",
                message=(
                    "NotebookLM engine is unavailable. Ensure the MCP server is running at NOTEBOOKLM_MCP_URL, "
                    "or set NOTEBOOKLM_ENABLED=false in .env to use Groq only."
                ),
                http_status=503,
            ) from exc
        text = self._extract_text(result)
        return text, result

    @staticmethod
    def _extract_text(result: Any) -> str:
        if isinstance(result, str):
            return result
        content = getattr(result, "content", None)
        if isinstance(content, list):
            parts: list[str] = []
            for item in content:
                text = getattr(item, "text", None)
                if isinstance(text, str) and text.strip():
                    parts.append(text.strip())
            if parts:
                return "\n\n".join(parts)
        return str(result)

    @staticmethod
    def _parse_answer_and_sources(raw: str) -> tuple[str, list[dict[str, str]]]:
        text = raw.strip()
        if not text:
            return "", []

        lower = text.lower()
        marker = "## sources"
        idx = lower.find(marker)
        if idx == -1:
            return text, []

        answer = text[:idx].strip()
        sources_block = text[idx + len(marker) :].strip()
        citations: list[dict[str, str]] = []
        for line in sources_block.splitlines():
            candidate = line.strip().lstrip("-").strip()
            if not candidate:
                continue
            citations.append({"title": "NotebookLM Source", "quote": candidate})
        return answer, citations
