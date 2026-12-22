"""ORM models representing SecPromptOps persistent entities.

Design notes for contributors:
- UUID strings are used as primary keys so exports/imports across machines
  do not collide on integer IDs (1, 2, 3...).
- Categories and run statuses use CheckConstraints in addition to Python
  StrEnums for defense-in-depth at the database layer.
- SQLite stores timezone-aware datetimes as text strings without preserving
  tzinfo on every read; we always write UTC via ``utc_now()`` to stay consistent.
"""

from datetime import UTC, datetime
from enum import StrEnum
from uuid import uuid4

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from secpromptops.database import Base


class PromptCategory(StrEnum):
    """Allowed cybersecurity domains used to organize prompts and playbooks."""

    SOC = "SOC"
    APPSEC = "AppSec"
    DFIR = "DFIR"
    DEVSECOPS = "DevSecOps"
    PENTEST = "Pentest"


class PlaybookRunStatus(StrEnum):
    """Lifecycle states of a recorded sequential playbook execution."""

    IN_PROGRESS = "in_progress"
    COMPLETED = "completed"


def _generate_id() -> str:
    """Generate a random UUIDv4 string for entity primary keys."""
    return str(uuid4())


def _utc_now() -> datetime:
    """Return the current timestamp explicitly anchored to UTC."""
    return datetime.now(UTC)


class Prompt(Base):
    """Reusable cybersecurity prompt template with optional ``{{variable}}`` slots."""

    __tablename__ = "prompts"
    __table_args__ = (
        CheckConstraint(
            "category IN ('SOC', 'AppSec', 'DFIR', 'DevSecOps', 'Pentest')",
            name="ck_prompts_category",
        ),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_generate_id)
    title: Mapped[str] = mapped_column(String(120), nullable=False)
    category: Mapped[str] = mapped_column(String(32), nullable=False, index=True)
    description: Mapped[str] = mapped_column(String(500), nullable=False)
    template: Mapped[str] = mapped_column(Text, nullable=False)
    # Stored as a JSON array string (e.g. '["phishing","headers"]') to keep the
    # v0.1.0 SQLite schema simple while staying easy to filter and export.
    tags_json: Mapped[str] = mapped_column(Text, nullable=False, default="[]")
    is_favorite: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utc_now
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utc_now, onupdate=_utc_now
    )

    # passive_deletes="all" prevents SQLAlchemy from silently setting child
    # prompt_id values to NULL, letting SQLite enforce ON DELETE RESTRICT.
    playbook_steps: Mapped[list["PlaybookStep"]] = relationship(
        back_populates="prompt",
        passive_deletes="all",
    )


class Playbook(Base):
    """Ordered sequence of prompts modeling a repeatable SecOps procedure."""

    __tablename__ = "playbooks"
    __table_args__ = (
        CheckConstraint(
            "category IN ('SOC', 'AppSec', 'DFIR', 'DevSecOps', 'Pentest')",
            name="ck_playbooks_category",
        ),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_generate_id)
    title: Mapped[str] = mapped_column(String(120), nullable=False)
    category: Mapped[str] = mapped_column(String(32), nullable=False, index=True)
    description: Mapped[str] = mapped_column(String(500), nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utc_now
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utc_now, onupdate=_utc_now
    )

    steps: Mapped[list["PlaybookStep"]] = relationship(
        back_populates="playbook",
        cascade="all, delete-orphan",
        order_by="PlaybookStep.position",
        passive_deletes=True,
    )
    runs: Mapped[list["PlaybookRun"]] = relationship(
        back_populates="playbook",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )


class PlaybookStep(Base):
    """Single step inside a playbook linking to one reusable prompt."""

    __tablename__ = "playbook_steps"
    __table_args__ = (
        UniqueConstraint("playbook_id", "position", name="uq_playbook_step_position"),
        CheckConstraint("position >= 0", name="ck_playbook_steps_position_non_negative"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_generate_id)
    playbook_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("playbooks.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    # RESTRICT mirrors our UX rule: users cannot delete a prompt that is
    # currently referenced by an active playbook step.
    prompt_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("prompts.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    position: Mapped[int] = mapped_column(Integer, nullable=False)
    title: Mapped[str] = mapped_column(String(120), nullable=False)
    goal: Mapped[str] = mapped_column(String(500), nullable=False, default="")

    playbook: Mapped[Playbook] = relationship(back_populates="steps")
    prompt: Mapped[Prompt] = relationship(back_populates="playbook_steps")


class PlaybookRun(Base):
    """Historical snapshot of a completed (or in-progress) playbook run."""

    __tablename__ = "playbook_runs"
    __table_args__ = (
        CheckConstraint(
            "status IN ('in_progress', 'completed')",
            name="ck_playbook_runs_status",
        ),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_generate_id)
    playbook_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("playbooks.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    status: Mapped[str] = mapped_column(
        String(32), nullable=False, default=PlaybookRunStatus.IN_PROGRESS.value
    )
    # Maps step_id -> recorded LLM response text as JSON.
    steps_output_json: Mapped[str] = mapped_column(Text, nullable=False, default="{}")
    markdown_report: Mapped[str] = mapped_column(Text, nullable=False, default="")
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utc_now
    )
    completed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True, default=None
    )

    playbook: Mapped[Playbook] = relationship(back_populates="runs")
