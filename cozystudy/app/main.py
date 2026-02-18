"""
FastAPI application entrypoint.

Run (dev):
    uvicorn cozystudy.app.main:app --reload
"""

from __future__ import annotations

from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.exceptions import RequestValidationError
from fastapi.staticfiles import StaticFiles
from starlette.middleware.httpsredirect import HTTPSRedirectMiddleware
from starlette.status import HTTP_422_UNPROCESSABLE_ENTITY

from cozystudy.app.config import get_settings
from cozystudy.app.presentation.api.v1.audio import router as audio_router
from cozystudy.app.presentation.api.v1.ai_chat import router as ai_router
from cozystudy.app.presentation.api.v1.auth import router as auth_router
from cozystudy.app.presentation.api.v1.forum import router as forum_router
from cozystudy.app.presentation.api.v1.notes import router as notes_router
from cozystudy.app.presentation.api.v1.notebooklm import router as notebooklm_router
from cozystudy.app.presentation.api.v1.conversations import router as conversations_router
from cozystudy.app.presentation.api.v1.friends import router as friends_router
from cozystudy.app.presentation.api.v1.rooms import router as rooms_router
from cozystudy.app.presentation.api.v1.todos import router as todos_router
from cozystudy.app.presentation.api.v1.spotify import router as spotify_router
from cozystudy.app.presentation.api.v1.users import router as users_router
from cozystudy.app.presentation.api.websocket.presence import router as ws_presence_router
from cozystudy.app.presentation.api.websocket.rooms import router as ws_rooms_router
from cozystudy.app.presentation.middleware.csrf_middleware import CSRFMiddleware
from cozystudy.app.presentation.middleware.rate_limit_middleware import RateLimitMiddleware
from cozystudy.app.presentation.middleware.security_headers import SecurityHeadersMiddleware
from cozystudy.app.infrastructure.security.rate_limiter import RateLimiter
from cozystudy.app.shared.exceptions import AppError
from cozystudy.app.shared.logging import configure_logging, get_logger

API_V1_PREFIX = "/api/v1"


def create_app() -> FastAPI:
    """
    Create and configure the FastAPI app.

    Returns:
        FastAPI: Application instance.
    """

    configure_logging()
    settings = get_settings()
    log = get_logger(app=settings.app_name, env=settings.app_env)

    app = FastAPI(title=settings.app_name)

    # Basic security headers
    app.add_middleware(SecurityHeadersMiddleware)
    if settings.enable_https_redirect and settings.app_env == "prod":
        app.add_middleware(HTTPSRedirectMiddleware)

    limiter = RateLimiter()
    app.state.rate_limiter = limiter
    app.add_middleware(RateLimitMiddleware, limiter=limiter)

    # CORS: configurable in all environments.
    origins = [x.strip() for x in settings.frontend_origins.split(",") if x.strip()]
    if not origins:
        origins = ["http://localhost:3000", "http://127.0.0.1:3000"]
    app.add_middleware(
        CORSMiddleware,
        allow_origins=origins,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Content-Type", "Authorization", "X-CSRF-Token"],
        max_age=3600,
    )

    # CSRF protection for cookie-authenticated state-changing requests
    app.add_middleware(
        CSRFMiddleware,
        exempt_paths={
            "/healthz",
            "/api/v1/auth/login",
            "/api/v1/auth/register",
            "/api/v1/auth/refresh",
            "/api/v1/spotify/authorize",
            "/api/v1/spotify/callback",
        },
    )

    @app.exception_handler(AppError)
    async def app_error_handler(request: Request, exc: AppError) -> JSONResponse:  # type: ignore[override]
        """
        Convert AppError to a safe JSON response.

        Args:
            request: FastAPI request.
            exc: Application error.

        Returns:
            JSONResponse: Safe error response.
        """

        log.warning("app_error", path=str(request.url.path), code=exc.code, status=exc.http_status)
        return JSONResponse(status_code=exc.http_status, content={"error": {"code": exc.code, "message": exc.message}})

    @app.exception_handler(RequestValidationError)
    async def validation_error_handler(request: Request, exc: RequestValidationError) -> JSONResponse:  # type: ignore[override]
        """
        Convert FastAPI/Pydantic validation errors to a safe JSON response.

        Args:
            request: Request.
            exc: Validation error.

        Returns:
            JSONResponse: Error response.
        """

        # Avoid leaking internals; return field-level issues.
        return JSONResponse(
            status_code=HTTP_422_UNPROCESSABLE_ENTITY,
            content={"error": {"code": "validation_failed", "message": "Request validation failed.", "details": exc.errors()}},
        )

    @app.exception_handler(Exception)
    async def unhandled_error_handler(request: Request, exc: Exception) -> JSONResponse:  # type: ignore[override]
        """
        Catch-all handler to avoid leaking stack traces.

        Args:
            request: Request.
            exc: Exception.

        Returns:
            JSONResponse: Error response.
        """

        log.exception("unhandled_error", path=str(request.url.path))
        return JSONResponse(status_code=500, content={"error": {"code": "internal_error", "message": "Unexpected server error."}})

    @app.get("/healthz")
    async def healthz() -> dict[str, str]:
        """
        Health check endpoint.

        Returns:
            dict[str, str]: Health status.
        """

        return {"status": "ok"}

    @app.on_event("startup")
    async def _startup_rate_limiter() -> None:
        await app.state.rate_limiter.initialize()

    upload_dir = Path(settings.upload_root_dir).resolve()
    upload_dir.mkdir(parents=True, exist_ok=True)
    app.mount("/uploads", StaticFiles(directory=str(upload_dir)), name="uploads")

    app.include_router(auth_router, prefix=API_V1_PREFIX)
    app.include_router(users_router, prefix=API_V1_PREFIX)
    app.include_router(friends_router, prefix=API_V1_PREFIX)
    app.include_router(conversations_router, prefix=API_V1_PREFIX)
    app.include_router(audio_router, prefix=API_V1_PREFIX)
    app.include_router(rooms_router, prefix=API_V1_PREFIX)
    app.include_router(spotify_router, prefix=API_V1_PREFIX)
    app.include_router(ai_router, prefix=API_V1_PREFIX)
    app.include_router(notebooklm_router, prefix=API_V1_PREFIX)
    app.include_router(notes_router, prefix=API_V1_PREFIX)
    app.include_router(forum_router, prefix=API_V1_PREFIX)
    app.include_router(todos_router, prefix=API_V1_PREFIX)
    app.include_router(ws_rooms_router, prefix=API_V1_PREFIX)
    app.include_router(ws_presence_router, prefix=API_V1_PREFIX)

    log.info("app_started")
    return app


app = create_app()

