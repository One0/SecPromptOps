"""Application configuration loaded from environment variables.

Why Pydantic Settings?
Centralizing configuration catches typos and invalid values at startup
instead of failing randomly during a user request.
"""

import logging
from typing import Literal

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

from secpromptops import __version__

VALID_LOG_LEVELS = {"DEBUG", "INFO", "WARNING", "ERROR", "CRITICAL"}


class Settings(BaseSettings):
    """Runtime settings with safe local-first defaults.

    All environment variables use the ``SECPROMPTOPS_`` prefix so they
    cannot accidentally collide with unrelated system variables.
    """

    model_config = SettingsConfigDict(
        env_file=".env",
        env_prefix="SECPROMPTOPS_",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "SecPromptOps API"
    app_version: str = __version__
    environment: Literal["development", "testing", "production"] = "development"

    # Security default: bind strictly to loopback so unauthenticated local data
    # is not exposed to your Wi-Fi or corporate network.
    host: str = "127.0.0.1"
    port: int = Field(default=8000, ge=1, le=65535)

    database_url: str = "sqlite:///./data/secpromptops.db"

    # Loads the built-in Cybersecurity Starter Pack when the DB is empty.
    seed_on_startup: bool = True

    # Explicit allowlist for local Vite frontend origins (no wildcard "*").
    cors_origins: list[str] = Field(
        default_factory=lambda: [
            "http://localhost:5173",
            "http://127.0.0.1:5173",
        ]
    )

    log_level: str = "INFO"

    @field_validator("log_level")
    @classmethod
    def normalize_log_level(cls, value: str) -> str:
        """Ensure log_level maps to a real standard-library logging level."""
        normalized = value.strip().upper()
        if normalized not in VALID_LOG_LEVELS:
            allowed = ", ".join(sorted(VALID_LOG_LEVELS))
            raise ValueError(f"Invalid log_level '{value}'. Expected one of: {allowed}.")
        return normalized


def configure_logging(level_name: str) -> None:
    """Configure concise structured-friendly console logging.

    Privacy rule: application handlers must never log prompt bodies or
    variable values, since users paste incident logs and source code.
    """
    level = getattr(logging, level_name.upper(), logging.INFO)
    logging.basicConfig(
        level=level,
        format="%(asctime)s | %(levelname)s | %(name)s | %(message)s",
    )
