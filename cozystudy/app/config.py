"""
Configuration management for CozyStudy.

Security notes:
- Secrets are read from environment variables or secret files (paths).
- Never hardcode credentials/keys.
"""

from __future__ import annotations

from pathlib import Path
from typing import Literal

from pydantic import AnyUrl, Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """
    Application settings loaded from environment variables.

    Returns:
        Settings: Parsed application settings.
    """

    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    app_env: Literal["dev", "staging", "prod"] = Field(default="dev", alias="APP_ENV")
    app_name: str = Field(default="CozyStudy", alias="APP_NAME")

    database_url: str = Field(alias="DATABASE_URL")
    redis_url: str | None = Field(default=None, alias="REDIS_URL")
    upload_root_dir: str = Field(default="./data/uploads", alias="UPLOAD_ROOT_DIR")
    vector_storage_dir: str = Field(default="./data/vector_storage", alias="VECTOR_STORAGE_DIR")

    jwt_issuer: str = Field(default="cozystudy", alias="JWT_ISSUER")
    jwt_audience: str = Field(default="cozystudy-web", alias="JWT_AUDIENCE")
    jwt_access_ttl_seconds: int = Field(default=900, alias="JWT_ACCESS_TTL_SECONDS")
    jwt_refresh_ttl_seconds: int = Field(default=604800, alias="JWT_REFRESH_TTL_SECONDS")
    jwt_private_key_pem_path: Path = Field(alias="JWT_PRIVATE_KEY_PEM_PATH")
    jwt_public_key_pem_path: Path = Field(alias="JWT_PUBLIC_KEY_PEM_PATH")

    cookie_secure: bool = Field(default=False, alias="COOKIE_SECURE")
    cookie_samesite: Literal["lax", "strict", "none"] = Field(default="lax", alias="COOKIE_SAMESITE")

    spotify_client_id: str | None = Field(default=None, alias="SPOTIFY_CLIENT_ID")
    spotify_client_secret: str | None = Field(default=None, alias="SPOTIFY_CLIENT_SECRET")
    spotify_redirect_uri: AnyUrl | None = Field(default=None, alias="SPOTIFY_REDIRECT_URI")

    token_encryption_key_base64: str | None = Field(default=None, alias="TOKEN_ENCRYPTION_KEY_BASE64")

    llm_base_url: AnyUrl | None = Field(default=None, alias="LLM_BASE_URL")
    llm_api_key: str | None = Field(default=None, alias="LLM_API_KEY")
    llm_default_model: str = Field(default="gpt-4o-mini", alias="LLM_DEFAULT_MODEL")
    groq_api_key: str | None = Field(default=None, alias="GROQ_API_KEY")
    embedding_model_name: str = Field(default="all-MiniLM-L6-v2", alias="EMBEDDING_MODEL_NAME")

    def read_jwt_private_key_pem(self) -> bytes:
        """
        Read JWT private key PEM bytes from a configured file path.

        Returns:
            bytes: PEM bytes.
        """

        return Path(self.jwt_private_key_pem_path).read_bytes()

    def read_jwt_public_key_pem(self) -> bytes:
        """
        Read JWT public key PEM bytes from a configured file path.

        Returns:
            bytes: PEM bytes.
        """

        return Path(self.jwt_public_key_pem_path).read_bytes()


_settings: Settings | None = None


def get_settings() -> Settings:
    """
    Get a cached Settings instance.

    Returns:
        Settings: Application settings.
    """

    global _settings
    if _settings is None:
        _settings = Settings()
    return _settings

