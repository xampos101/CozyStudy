"""
Field-level encryption helpers for user data.

Security notes:
- Uses AES-256-GCM for confidentiality + integrity.
- Uses per-field AAD (`context:user_id`) to bind ciphertext to usage context.
- Key is loaded from environment (base64, 32 bytes).
"""

from __future__ import annotations

import base64
import os
from dataclasses import dataclass

from cryptography.hazmat.primitives.ciphers.aead import AESGCM

from cozystudy.app.config import get_settings
from cozystudy.app.shared.exceptions import AppError


@dataclass(frozen=True, slots=True)
class DataEncryptionService:
    """
    AES-256-GCM service for field-level data encryption.

    Payload format:
        version_byte (1) + nonce (12) + ciphertext+tag (N)
        encoded as base64 for storage.
    """

    key: bytes
    key_version: int = 1

    @staticmethod
    def from_settings() -> "DataEncryptionService":
        """
        Build service from application settings.

        Returns:
            DataEncryptionService: Encryption service instance.

        Raises:
            AppError: If encryption key is missing or invalid.
        """

        settings = get_settings()
        b64_key = settings.data_encryption_key_base64
        if not b64_key:
            raise AppError(
                code="data_encryption_key_missing",
                message="Data encryption key is not configured.",
                http_status=500,
            )
        try:
            key = base64.b64decode(b64_key)
        except Exception as exc:  # pragma: no cover - defensive
            raise AppError(
                code="data_encryption_key_invalid",
                message="Data encryption key is invalid base64.",
                http_status=500,
            ) from exc
        if len(key) != 32:
            raise AppError(
                code="data_encryption_key_invalid",
                message="Data encryption key must be 32 bytes.",
                http_status=500,
            )
        return DataEncryptionService(key=key, key_version=1)

    @staticmethod
    def _build_aad(context: str, user_id: str) -> bytes:
        """Build stable AAD bytes from context and user."""
        return f"{context}:{user_id}".encode("utf-8")

    def encrypt_field(self, plaintext: str, *, context: str, user_id: str) -> str:
        """
        Encrypt a field value.

        Args:
            plaintext: Raw plaintext.
            context: Logical field context (e.g. `note:content`).
            user_id: Owner user id.

        Returns:
            str: Base64 encoded encrypted payload.
        """

        nonce = os.urandom(12)
        aad = self._build_aad(context, user_id)
        aesgcm = AESGCM(self.key)
        ciphertext = aesgcm.encrypt(nonce, plaintext.encode("utf-8"), aad)
        version = bytes([self.key_version])
        return base64.b64encode(version + nonce + ciphertext).decode("ascii")

    def decrypt_field(self, payload_b64: str, *, context: str, user_id: str) -> str:
        """
        Decrypt an encrypted field value.

        Args:
            payload_b64: Base64 payload from storage.
            context: Logical field context used during encryption.
            user_id: Owner user id.

        Returns:
            str: Decrypted plaintext.

        Raises:
            AppError: If payload is invalid or decryption fails.
        """

        try:
            raw = base64.b64decode(payload_b64)
            if len(raw) < 14:
                raise ValueError("payload too short")
            version = int(raw[0])
            if version != self.key_version:
                raise AppError(
                    code="data_encryption_key_version_unsupported",
                    message="Unsupported encryption key version.",
                    http_status=500,
                )
            nonce = raw[1:13]
            ciphertext = raw[13:]
            aad = self._build_aad(context, user_id)
            aesgcm = AESGCM(self.key)
            plaintext = aesgcm.decrypt(nonce, ciphertext, aad)
            return plaintext.decode("utf-8")
        except AppError:
            raise
        except Exception as exc:
            raise AppError(
                code="data_decrypt_failed",
                message="Failed to decrypt protected data.",
                http_status=500,
            ) from exc

