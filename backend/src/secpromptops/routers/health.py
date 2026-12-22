"""Health check endpoint verifying API responsiveness and SQLite reachability."""

import logging
from typing import Annotated

from fastapi import APIRouter, Depends, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from secpromptops.config import Settings
from secpromptops.database import get_db

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/v1", tags=["health"])


class HealthResponse(BaseModel):
    """Contract returned by ``GET /api/v1/health``."""

    status: str
    version: str
    database: str


@router.get(
    "/health",
    response_model=HealthResponse,
    responses={503: {"model": HealthResponse}},
)
def check_health(
    request: Request,
    db: Annotated[Session, Depends(get_db)],
) -> HealthResponse | JSONResponse:
    """Confirm the service and local SQLite database can accept queries."""
    settings: Settings = request.app.state.settings

    try:
        # Lightweight query validates the connection without touching user data.
        db.execute(text("SELECT 1"))
    except SQLAlchemyError:
        logger.exception("Database health check failed.")
        payload = HealthResponse(
            status="degraded",
            version=settings.app_version,
            database="unavailable",
        )
        return JSONResponse(status_code=503, content=payload.model_dump())

    return HealthResponse(
        status="ok",
        version=settings.app_version,
        database="connected",
    )
