"""FastAPI application factory, middleware, and global error handling.

Why an app factory (``create_app``)?
Passing an explicit ``Settings`` object makes automated testing clean and
prevents tests from leaking state into one another or writing to ``./data/``.
"""

import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.middleware.base import RequestResponseEndpoint
from starlette.responses import Response

from secpromptops import models  # noqa: F401  (registers ORM tables on Base.metadata)
from secpromptops.config import Settings, configure_logging
from secpromptops.database import Base, create_engine_for_url, create_session_factory
from secpromptops.exceptions import DomainError
from secpromptops.routers.health import router as health_router
from secpromptops.routers.playbooks import router as playbooks_router
from secpromptops.routers.prompts import router as prompts_router
from secpromptops.seed import seed_starter_playbooks, seed_starter_prompts

logger = logging.getLogger(__name__)


def create_app(settings: Settings | None = None) -> FastAPI:
    """Construct and configure a FastAPI instance for SecPromptOps."""
    app_settings = settings if settings is not None else Settings()
    configure_logging(app_settings.log_level)

    engine = create_engine_for_url(app_settings.database_url)
    session_factory = create_session_factory(engine)

    @asynccontextmanager
    async def lifespan(fastapi_app: FastAPI) -> AsyncIterator[None]:
        # Create tables on startup instead of at module import time so tools
        # and tests can import this file without touching the filesystem.
        Base.metadata.create_all(bind=fastapi_app.state.engine)
        if fastapi_app.state.settings.seed_on_startup:
            with fastapi_app.state.session_factory() as seed_session:
                inserted_prompts = seed_starter_prompts(seed_session)
                inserted_playbooks = seed_starter_playbooks(seed_session)
                if inserted_prompts > 0:
                    logger.info("Seeded %d starter cybersecurity prompts.", inserted_prompts)
                if inserted_playbooks > 0:
                    logger.info("Seeded %d starter cybersecurity playbooks.", inserted_playbooks)

        if fastapi_app.state.settings.host == "0.0.0.0":  # noqa: S104
            logger.warning(
                "Server configured with host=0.0.0.0. SecPromptOps v0.x has no "
                "authentication; prefer 127.0.0.1 for local-only operation."
            )
        yield
        fastapi_app.state.engine.dispose()

    fastapi_app = FastAPI(
        title=app_settings.app_name,
        version=app_settings.app_version,
        description="Local-first cybersecurity prompt manager and sequential playbook runner.",
        lifespan=lifespan,
    )

    fastapi_app.state.settings = app_settings
    fastapi_app.state.engine = engine
    fastapi_app.state.session_factory = session_factory

    # Least-privilege CORS: allow only configured local frontend origins,
    # no wildcard origins, and no credentials needed for local v0.1.0 usage.
    fastapi_app.add_middleware(
        CORSMiddleware,
        allow_origins=app_settings.cors_origins,
        allow_credentials=False,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Content-Type"],
    )

    @fastapi_app.middleware("http")
    async def add_security_headers(
        request: Request,
        call_next: RequestResponseEndpoint,
    ) -> Response:
        """Attach baseline HTTP hardening headers to every response."""
        response = await call_next(request)
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Referrer-Policy"] = "no-referrer"
        response.headers["Cache-Control"] = "no-store"
        return response

    @fastapi_app.exception_handler(DomainError)
    async def domain_error_handler(_request: Request, exc: DomainError) -> JSONResponse:
        """Translate domain exceptions into our uniform JSON error contract."""
        return JSONResponse(
            status_code=exc.status_code,
            content={"error": {"code": exc.code, "message": exc.message}},
        )

    @fastapi_app.exception_handler(Exception)
    async def unhandled_exception_handler(request: Request, exc: Exception) -> JSONResponse:
        """Return a safe generic error payload without exposing stack traces."""
        logger.exception(
            "Unhandled error during %s %s",
            request.method,
            request.url.path,
            exc_info=exc,
        )
        return JSONResponse(
            status_code=500,
            content={
                "error": {
                    "code": "INTERNAL_ERROR",
                    "message": "An unexpected internal error occurred.",
                }
            },
        )

    fastapi_app.include_router(health_router)
    fastapi_app.include_router(prompts_router)
    fastapi_app.include_router(playbooks_router)
    return fastapi_app


# Default entrypoint for `uvicorn secpromptops.main:app`
app = create_app()
