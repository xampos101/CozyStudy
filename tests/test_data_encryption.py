from __future__ import annotations

import base64

import pytest

from cozystudy.app.infrastructure.security.data_encryption import DataEncryptionService


def test_encrypt_decrypt_roundtrip() -> None:
    key = base64.b64encode(b"a" * 32).decode("ascii")
    enc = DataEncryptionService(key=base64.b64decode(key), key_version=1)
    payload = enc.encrypt_field("hello", context="note:content", user_id="u1")
    assert payload
    assert enc.decrypt_field(payload, context="note:content", user_id="u1") == "hello"


def test_decrypt_fails_with_wrong_context() -> None:
    key = base64.b64encode(b"b" * 32).decode("ascii")
    enc = DataEncryptionService(key=base64.b64decode(key), key_version=1)
    payload = enc.encrypt_field("secret", context="forum_post:content", user_id="u1")
    with pytest.raises(Exception):
        enc.decrypt_field(payload, context="forum_comment:content", user_id="u1")

