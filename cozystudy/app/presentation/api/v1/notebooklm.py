"""
NotebookLM proxy API routes (v1).
"""

from __future__ import annotations

from fastapi import APIRouter, Depends, File, UploadFile

from cozystudy.app.application.services.file_validator import MAX_FILE_SIZE_BYTES, validate_upload
from cozystudy.app.application.services.notebooklm_proxy_service import NotebookLMProxyService
from cozystudy.app.config import get_settings
from cozystudy.app.infrastructure.external.storage.file_storage import LocalFileStorage
from cozystudy.app.presentation.middleware.auth_middleware import get_current_user
from cozystudy.app.presentation.schemas.ai import (
    NotebookLMMindMapRequest,
    NotebookLMMindMapResponse,
    NotebookLMQueryRequest,
    NotebookLMQueryResponse,
    NotebookLMCitation,
)
from cozystudy.app.shared.exceptions import ValidationError

router = APIRouter(prefix="/ai/notebooklm", tags=["ai-notebooklm"])


async def _read_upload_limited(upload: UploadFile, *, max_bytes: int) -> bytes:
    """Read an upload into memory with a strict size cap."""
    chunks: list[bytes] = []
    total = 0
    while True:
        chunk = await upload.read(1024 * 256)
        if not chunk:
            break
        total += len(chunk)
        if total > max_bytes:
            raise ValidationError(code="upload_too_large", message="File is too large.", http_status=400)
        chunks.append(chunk)
    return b"".join(chunks)


@router.post("/query", response_model=NotebookLMQueryResponse)
async def notebooklm_query(
    req: NotebookLMQueryRequest,
    _current_user=Depends(get_current_user),
) -> NotebookLMQueryResponse:
    """Proxy query request to NotebookLM MCP tool."""
    res = await NotebookLMProxyService().query(req.question)
    citations = [NotebookLMCitation(title=x.get("title", "NotebookLM Source"), quote=x.get("quote", "")) for x in res["citations"]]
    return NotebookLMQueryResponse(answer=res["answer"], raw_response=res["raw_text"], citations=citations)


@router.post("/process")
async def notebooklm_process_file(
    file: UploadFile = File(...),
    _current_user=Depends(get_current_user),
) -> dict[str, str]:
    """Upload a file and process it through NotebookLM ingest pipeline."""
    content = await _read_upload_limited(file, max_bytes=MAX_FILE_SIZE_BYTES)
    _validated = validate_upload(content=content, declared_mime=file.content_type)
    storage = LocalFileStorage(root_dir=get_settings().upload_root_dir)
    stored = storage.save_bytes(
        content=content,
        original_filename=file.filename or "notebooklm_source",
        subdir="notebooklm_proxy",
    )
    await NotebookLMProxyService().process_file(stored.absolute_path)
    return {"status": "processed", "file_path": stored.relative_path}


@router.post("/mind-map", response_model=NotebookLMMindMapResponse)
async def notebooklm_mind_map(
    req: NotebookLMMindMapRequest,
    _current_user=Depends(get_current_user),
) -> NotebookLMMindMapResponse:
    """Proxy mind-map generation request to NotebookLM MCP tool."""
    res = await NotebookLMProxyService().get_mind_map(summary=req.summary, highlights=req.highlights)
    return NotebookLMMindMapResponse(mind_map=res["mind_map"])
