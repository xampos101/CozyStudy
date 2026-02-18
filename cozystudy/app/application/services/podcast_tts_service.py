"""
Podcast/audio text-to-speech generation using edge-tts multilingual voices.
"""

from __future__ import annotations

import asyncio
import io
import logging
import os
import re
import subprocess
import tempfile
from dataclasses import dataclass
from pathlib import Path

from cozystudy.app.config import get_settings
from cozystudy.app.shared.exceptions import AppError, ValidationError

_log = logging.getLogger(__name__)

SINGLE_VOICE = "en-US-AndrewMultilingualNeural"
HOST_A_VOICE = "en-US-AndrewMultilingualNeural"
HOST_B_VOICE = "en-US-AvaMultilingualNeural"
DEFAULT_MAX_SEGMENTS = 80
MAX_SCRIPT_LENGTH = 12000
SYNTHESIS_CONCURRENCY = 4
SYNTHESIS_TIMEOUT_SECONDS = 35
_SENTENCE_SPLIT_RE = re.compile(r"(?<=[\.\!\?;·])\s+")

# Speaker labels to strip so TTS does not say "Speaker 1" literally (English and Greek).
_SPEAKER_LABEL_RE = re.compile(
    r"^\s*(?:"
    r"Speaker\s*\d+\s*:|"
    r"Εκφωνητής\s*\d+\s*:|"
    r"Host\s*[AB]\s*:|"
    r"Παρουσιαστής\s*\d+\s*:"
    r")\s*",
    re.IGNORECASE,
)


@dataclass(frozen=True, slots=True)
class PodcastSegment:
    """
    A single podcast segment with assigned speaker voice.
    """

    index: int
    text: str
    voice: str


def _get_edge_tts_module():
    """
    Import edge_tts lazily to keep module import resilient.
    """
    try:
        import edge_tts  # type: ignore
    except ModuleNotFoundError as exc:
        raise AppError(
            code="podcast_dependency_missing",
            message=(
                "Podcast requires edge-tts and pydub. Install with: pip install edge-tts pydub. "
                "You also need ffmpeg on PATH."
            ),
            http_status=500,
        ) from exc
    return edge_tts


def _resolve_ffmpeg_executable() -> str:
    """
    Resolve ffmpeg executable path from settings/env.
    """
    settings = get_settings()
    ffmpeg_path = getattr(settings, "ffmpeg_path", None) or os.environ.get("FFMPEG_PATH")
    if ffmpeg_path:
        ff = Path(ffmpeg_path).resolve()
        if ff.is_dir():
            bin_dir = str(ff)
            path_env = os.environ.get("PATH", "")
            if bin_dir not in path_env.split(os.pathsep):
                os.environ["PATH"] = bin_dir + os.pathsep + path_env
            ffmpeg_exe = ff / "ffmpeg.exe"
            if not ffmpeg_exe.exists():
                ffmpeg_exe = ff / "ffmpeg"
            return str(ffmpeg_exe)
        if ff.exists():
            parent = ff.parent
            if str(parent) not in os.environ.get("PATH", "").split(os.pathsep):
                os.environ["PATH"] = str(parent) + os.pathsep + os.environ.get("PATH", "")
            return str(ff)
    return "ffmpeg"


def strip_speaker_labels(text: str) -> str:
    """
    Remove leading speaker labels from each line so TTS does not say them literally.
    Handles Speaker 1:, Εκφωνητής 1:, Host A:, etc. (English and Greek).
    """
    lines = text.split("\n")
    cleaned = [_SPEAKER_LABEL_RE.sub("", line).strip() for line in lines]
    return "\n".join(cleaned)


def split_podcast_script(script: str) -> list[str]:
    """
    Split podcast script into sentence-like segments.

    Args:
        script: Raw podcast script.

    Returns:
        list[str]: Normalized non-empty segments.
    """
    normalized = strip_speaker_labels(script)
    normalized = re.sub(r"\s+", " ", normalized).strip()
    if not normalized:
        return []
    return [segment.strip() for segment in _SENTENCE_SPLIT_RE.split(normalized) if segment.strip()]


def build_podcast_segments(script: str, *, max_segments: int = DEFAULT_MAX_SEGMENTS) -> list[PodcastSegment]:
    """
    Build alternating host segments from a script.
    Speaker labels (e.g. Speaker 1:, Εκφωνητής 1:) are stripped so TTS does not say them.

    Args:
        script: Raw podcast script.
        max_segments: Maximum allowed segments.

    Returns:
        list[PodcastSegment]: Ordered host segments.
    """
    cleaned = strip_speaker_labels(script)
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    if not cleaned:
        raise ValidationError(code="podcast_script_empty", message="Podcast script is empty.", http_status=400)
    if len(cleaned) > MAX_SCRIPT_LENGTH:
        raise ValidationError(
            code="podcast_script_too_long",
            message=f"Podcast script exceeds maximum length of {MAX_SCRIPT_LENGTH} characters.",
            http_status=400,
        )

    parts = split_podcast_script(cleaned)
    if not parts:
        raise ValidationError(code="podcast_script_empty", message="Podcast script is empty.", http_status=400)
    if len(parts) > max_segments:
        raise ValidationError(
            code="podcast_too_many_segments",
            message=f"Podcast script produced too many segments (max {max_segments}).",
            http_status=400,
        )

    segments: list[PodcastSegment] = []
    for idx, text in enumerate(parts):
        voice = HOST_A_VOICE if idx % 2 == 0 else HOST_B_VOICE
        segments.append(PodcastSegment(index=idx, text=text, voice=voice))
    return segments


async def _synthesize_segment(*, segment: PodcastSegment, output_dir: Path, semaphore: asyncio.Semaphore) -> Path:
    """
    Synthesize one segment as MP3 and return its file path.
    """
    output_path = output_dir / f"segment_{segment.index:04d}.mp3"
    edge_tts = _get_edge_tts_module()
    communicator = edge_tts.Communicate(text=segment.text, voice=segment.voice)
    async with semaphore:
        try:
            await asyncio.wait_for(communicator.save(str(output_path)), timeout=SYNTHESIS_TIMEOUT_SECONDS)
        except TimeoutError as exc:
            raise AppError(code="podcast_tts_timeout", message="Podcast TTS timed out.", http_status=502) from exc
        except AppError:
            raise
        except Exception as exc:
            raise AppError(code="podcast_tts_failed", message="Podcast TTS generation failed.", http_status=502) from exc
    return output_path


# Pause between the two speakers for a natural conversation feel.
SILENCE_DURATION_SECONDS = 1.0


def _merge_mp3_files(segment_paths: list[Path]) -> bytes:
    """
    Merge ordered MP3 segment files into a single MP3 payload.
    Inserts a short silence (0.5s) between consecutive segments for natural pacing.
    """
    if not segment_paths:
        raise ValidationError(code="podcast_no_segments", message="No podcast segments to merge.", http_status=400)
    try:
        ffmpeg_bin = _resolve_ffmpeg_executable()
        with tempfile.TemporaryDirectory(prefix="cozystudy_ffmpeg_merge_") as tmp_dir:
            tmp = Path(tmp_dir)
            list_file = tmp / "segments.txt"
            out_file = tmp / "merged.mp3"
            # Optional: insert silence between segments (e.g. 0.5s)
            silence_file = tmp / "silence.mp3"
            subprocess.run(
                [
                    ffmpeg_bin,
                    "-y",
                    "-f", "lavfi", "-i", "anullsrc=r=24000:cl=mono",
                    "-t", str(SILENCE_DURATION_SECONDS),
                    "-acodec", "libmp3lame", "-q:a", "2",
                    str(silence_file),
                ],
                check=True,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.PIPE,
                text=True,
            )
            # Build concat list: seg0, silence, seg1, silence, ..., segN
            lines: list[str] = []
            for i, p in enumerate(segment_paths):
                lines.append(f"file '{p.resolve().as_posix()}'")
                if i < len(segment_paths) - 1:
                    lines.append(f"file '{silence_file.resolve().as_posix()}'")
            list_file.write_text("\n".join(lines), encoding="utf-8")
            subprocess.run(
                [
                    ffmpeg_bin,
                    "-y",
                    "-f",
                    "concat",
                    "-safe",
                    "0",
                    "-i",
                    str(list_file),
                    "-c:a",
                    "libmp3lame",
                    "-q:a",
                    "2",
                    str(out_file),
                ],
                check=True,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.PIPE,
                text=True,
            )
            buffer = io.BytesIO(out_file.read_bytes())
    except AppError:
        raise
    except subprocess.CalledProcessError as exc:
        _log.exception("podcast_merge_failed_ffmpeg", stderr=exc.stderr)
        raise AppError(code="podcast_merge_failed", message="Failed to merge podcast audio with ffmpeg.", http_status=500) from exc
    except Exception as exc:
        _log.exception("podcast_merge_failed")
        err_msg = str(exc).lower()
        if "ffmpeg" in err_msg or "ffprobe" in err_msg or isinstance(exc, FileNotFoundError):
            raise AppError(
                code="podcast_merge_failed",
                message=(
                    "Merge failed: ffmpeg may be missing or not on PATH. "
                    "Set FFMPEG_PATH in .env to your ffmpeg bin folder (e.g. D:\\...\\bin) and restart the server."
                ),
                http_status=500,
            ) from exc
        raise AppError(code="podcast_merge_failed", message="Failed to merge podcast audio.", http_status=500) from exc
    return buffer.getvalue()


async def generate_podcast_mp3(script: str, *, max_segments: int | None = None) -> bytes:
    """
    Generate a podcast MP3 by alternating Host A/Host B voices.

    Args:
        script: Podcast script text.
        max_segments: Optional max segment override.

    Returns:
        bytes: Final merged MP3 bytes.
    """
    limit = max_segments if isinstance(max_segments, int) else DEFAULT_MAX_SEGMENTS
    segments = build_podcast_segments(script, max_segments=limit)

    with tempfile.TemporaryDirectory(prefix="cozystudy_podcast_") as tmp_dir:
        workdir = Path(tmp_dir)
        semaphore = asyncio.Semaphore(SYNTHESIS_CONCURRENCY)
        tasks = [_synthesize_segment(segment=segment, output_dir=workdir, semaphore=semaphore) for segment in segments]
        segment_paths = await asyncio.gather(*tasks)
        return _merge_mp3_files(segment_paths)


async def generate_single_voice_mp3(
    script: str,
    *,
    voice: str = SINGLE_VOICE,
    max_segments: int | None = None,
) -> bytes:
    """
    Generate a single-voice MP3 from script text with edge-tts.

    Args:
        script: Script text to synthesize.
        voice: edge-tts voice id.
        max_segments: Optional max segment override.

    Returns:
        bytes: Final merged MP3 bytes.
    """
    limit = max_segments if isinstance(max_segments, int) else DEFAULT_MAX_SEGMENTS
    cleaned = re.sub(r"\s+", " ", script).strip()
    if not cleaned:
        raise ValidationError(code="tts_script_empty", message="TTS script is empty.", http_status=400)
    if len(cleaned) > MAX_SCRIPT_LENGTH:
        raise ValidationError(
            code="tts_script_too_long",
            message=f"TTS script exceeds maximum length of {MAX_SCRIPT_LENGTH} characters.",
            http_status=400,
        )

    parts = split_podcast_script(cleaned)
    if not parts:
        raise ValidationError(code="tts_script_empty", message="TTS script is empty.", http_status=400)
    if len(parts) > limit:
        raise ValidationError(
            code="tts_too_many_segments",
            message=f"TTS script produced too many segments (max {limit}).",
            http_status=400,
        )

    segments = [PodcastSegment(index=idx, text=text, voice=voice) for idx, text in enumerate(parts)]
    with tempfile.TemporaryDirectory(prefix="cozystudy_tts_") as tmp_dir:
        workdir = Path(tmp_dir)
        semaphore = asyncio.Semaphore(SYNTHESIS_CONCURRENCY)
        tasks = [_synthesize_segment(segment=segment, output_dir=workdir, semaphore=semaphore) for segment in segments]
        segment_paths = await asyncio.gather(*tasks)
        return _merge_mp3_files(segment_paths)

