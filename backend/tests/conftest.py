"""Shared pytest fixtures providing isolated in-memory database instances."""

from collections.abc import Generator

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session, sessionmaker

from secpromptops.config import Settings
from secpromptops.main import create_app


@pytest.fixture
def test_app() -> FastAPI:
    """Create a fresh FastAPI app backed by an isolated in-memory SQLite DB."""
    settings = Settings(
        environment="testing",
        database_url="sqlite:///:memory:",
        seed_on_startup=False,
        log_level="WARNING",
    )
    return create_app(settings)


@pytest.fixture
def client(test_app: FastAPI) -> Generator[TestClient, None, None]:
    """Yield a TestClient that triggers FastAPI lifespan startup/shutdown."""
    with TestClient(test_app) as test_client:
        yield test_client


@pytest.fixture
def db_session(client: TestClient, test_app: FastAPI) -> Generator[Session, None, None]:
    """Yield a real SQLAlchemy Session bound to the active test app DB."""
    session_factory: sessionmaker[Session] = test_app.state.session_factory
    with session_factory() as session:
        yield session
