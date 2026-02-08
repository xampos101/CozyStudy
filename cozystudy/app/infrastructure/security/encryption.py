"""
Encryption helpers for protecting tokens at rest (AES-256-GCM).

Security notes:
- Requires a 32-byte key, provided via environment variable (base64).
- Never log plaintext tokens.
"""

from __future__ import annotations

import base64
import os
from dataclasses import dataclass

from cryptography.hazmat.primitives.ciphers.aead import AESGCM

from cozystudy.app.config import get_settings
from cozystudy.app.shared.exceptions import AppError


@dataclass(frozen=True, slots=True)
class EncryptionService:
    """
    AES-256-GCM encryption service.

    Args:
        key: 32-byte raw key.
    """

    key: bytes

    @staticmethod
    def from_settings() -> "EncryptionService":
        """
        Build an EncryptionService from app settings.

        Returns:
            EncryptionService: Service instance.

        Raises:
            AppError: If key is missing/invalid.
        """

        settings = get_settings()
        b64 = settings.token_encryption_key_base64
        if not b64:
            raise AppError(code="encryption_key_missing", message="Token encryption key is not configured.", http_status=500)
        try:
            key = base64.b64decode(b64)
        except Exception as e:
            raise AppError(code="encryption_key_invalid", message="Token encryption key is invalid.", http_status=500) from e
        if len(key) != 32:
            raise AppError(code="encryption_key_invalid", message="Token encryption key must be 32 bytes.", http_status=500)
        return EncryptionService(key=key)

    def encrypt_to_b64(self, plaintext: str, *, aad: bytes | None = None) -> str:
        """
        Encrypt plaintext to base64(nonce + ciphertext).

        Args:
            plaintext: Plaintext string.
            aad: Optional additional authenticated data.

        Returns:
            str: Base64 encoded payload.
        """

        nonce = os.urandom(12)
        aesgcm = AESGCM(self.key)
        ct = aesgcm.encrypt(nonce, plaintext.encode("utf-8"), aad)
        return base64.b64encode(nonce + ct).decode("ascii")

    def decrypt_from_b64(self, payload_b64: str, *, aad: bytes | None = None) -> str:
        """
        Decrypt base64(nonce + ciphertext) into plaintext.

        Args:
            payload_b64: Base64 encoded payload.
            aad: Optional additional authenticated data.

        Returns:
            str: Decrypted plaintext.

        Raises:
            AppError: If payload is invalid or authentication fails.
        """

        try:
            raw = base64.b64decode(payload_b64)
            nonce, ct = raw[:12], raw[12:]
            aesgcm = AESGCM(self.key)
            pt = aesgcm.decrypt(nonce, ct, aad)
            return pt.decode("utf-8")
        except Exception as e:
            raise AppError(code="decrypt_failed", message="Failed to decrypt token payload.", http_status=500) from e

