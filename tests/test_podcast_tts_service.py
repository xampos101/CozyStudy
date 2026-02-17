from __future__ import annotations

import asyncio
from pathlib import Path

import pytest

from cozystudy.app.application.services import podcast_tts_service as service
from cozystudy.app.shared.exceptions import AppError, ValidationError


def test_build_podcast_segments_alternates_voices() -> None:
    segments = service.build_podcast_segments("Καλημέρα. Τι κάνεις; Όλα καλά!")
    assert len(segments) == 3
    assert segments[0].voice == service.HOST_A_VOICE
    assert segments[1].voice == service.HOST_B_VOICE
    assert segments[2].voice == service.HOST_A_VOICE


def test_build_podcast_segments_rejects_empty_script() -> None:
    with pytest.raises(ValidationError) as exc:
        service.build_podcast_segments("   ")
    assert exc.value.code == "podcast_script_empty"


def test_build_podcast_segments_rejects_too_many_segments() -> None:
    script = " ".join(["A."] * 10)
    with pytest.raises(ValidationError) as exc:
        service.build_podcast_segments(script, max_segments=3)
    assert exc.value.code == "podcast_too_many_segments"


@pytest.mark.asyncio
async def test_generate_podcast_mp3_orchestration(monkeypatch) -> None:
    async def fake_synthesize(*, segment, output_dir, semaphore):  # type: ignore[no-untyped-def]
        await asyncio.sleep(0)
        return output_dir / f"{segment.index:04d}.mp3"

    def fake_merge(paths: list[Path]) -> bytes:
        assert len(paths) == 2
        assert paths[0].name == "0000.mp3"
        assert paths[1].name == "0001.mp3"
        return b"fake-mp3"

    monkeypatch.setattr(service, "_synthesize_segment", fake_synthesize)
    monkeypatch.setattr(service, "_merge_mp3_files", fake_merge)

    result = await service.generate_podcast_mp3("Γεια σου. Είμαι καλά.")
    assert result == b"fake-mp3"


def test_merge_mp3_files_handles_merge_errors(monkeypatch, tmp_path: Path) -> None:
    def fake_run(*args, **kwargs):  # type: ignore[no-untyped-def]
        raise FileNotFoundError("ffmpeg not found")

    monkeypatch.setattr(service.subprocess, "run", fake_run)

    with pytest.raises(AppError) as exc:
        service._merge_mp3_files([tmp_path / "x.mp3"])
    assert exc.value.code == "podcast_merge_failed"

