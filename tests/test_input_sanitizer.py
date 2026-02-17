from __future__ import annotations

from cozystudy.app.infrastructure.security.input_sanitizer import InputSanitizer


def test_sanitize_html_removes_script() -> None:
    raw = "<p>ok</p><script>alert(1)</script>"
    out = InputSanitizer.sanitize_html(raw)
    assert "<script>" not in out
    assert "ok" in out


def test_sanitize_markdown_blocks_javascript_links() -> None:
    raw = "[x](javascript:alert(1))"
    out = InputSanitizer.sanitize_markdown(raw)
    assert "javascript:" not in out.lower()

