"""SQLAlchemy engine, SQLite hardening, and database session lifecycle.

Why a custom connect listener?
By default, SQLite parses FOREIGN KEY syntax but ignores it during writes.
Enabling ``PRAGMA foreign_keys=ON`` on every connection guarantees real
referential integrity (for example, blocking deletion of prompts still
used in a playbook).
"""

import sqlite3
from collections.abc import Generator
from pathlib import Path
from typing import Any

from fastapi import Request
from sqlalchemy import Engine, create_engine, event
from sqlalchemy.engine import make_url
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker
from sqlalchemy.pool import StaticPool


class Base(DeclarativeBase):
    """Shared declarative base class for all ORM models."""


@event.listens_for(Engine, "connect")
def _enable_sqlite_foreign_keys(dbapi_connection: Any, _connection_record: Any) -> None:
    """Turn on foreign-key checks whenever a new SQLite connection opens."""
    if isinstance(dbapi_connection, sqlite3.Connection):
        cursor = dbapi_connection.cursor()
        try:
            cursor.execute("PRAGMA foreign_keys=ON")
        finally:
            cursor.close()


def _ensure_sqlite_directory(database_url: str) -> None:
    """Create the parent folder for file-based SQLite databases if missing.

    Beginners often hit an OperationalError on first run when ``./data``
    does not exist yet. Creating it automatically improves local DX.
    """
    url = make_url(database_url)
    if (
        url.drivername.startswith("sqlite")
        and url.database
        and url.database != ":memory:"
        and not url.database.startswith("file:")
    ):
        Path(url.database).parent.mkdir(parents=True, exist_ok=True)


def create_engine_for_url(database_url: str) -> Engine:
    """Build a SQLAlchemy engine tuned for either file or in-memory SQLite."""
    _ensure_sqlite_directory(database_url)
    url = make_url(database_url)

    engine_kwargs: dict[str, Any] = {"future": True}

    if url.drivername.startswith("sqlite"):
        # FastAPI serves sync routes in worker threads, so SQLite must allow
        # the connection to be used across threads safely via session scoping.
        engine_kwargs["connect_args"] = {"check_same_thread": False}
        if url.database == ":memory:":
            # StaticPool reuses one in-memory DB connection so tables created
            # during startup remain visible to subsequent test requests.
            engine_kwargs["poolclass"] = StaticPool

    return create_engine(database_url, **engine_kwargs)


def create_session_factory(engine: Engine) -> sessionmaker[Session]:
    """Create a session factory with explicit commit control.

    ``autoflush=False`` and ``expire_on_commit=False`` keep object access
    predictable and avoid surprising lazy SQL queries after commits.
    """
    return sessionmaker(
        bind=engine,
        autoflush=False,
        expire_on_commit=False,
        class_=Session,
    )


def get_db(request: Request) -> Generator[Session, None, None]:
    """FastAPI dependency yielding one isolated database session per request.

    The session factory lives on ``app.state`` instead of a module global so
    automated tests can spin up completely isolated app instances.
    """
    session_factory: sessionmaker[Session] = request.app.state.session_factory
    with session_factory() as session:
        yield session
