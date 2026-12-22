"""Business logic and persistence operations for sequential Playbooks and Runs.

Design notes for contributors:
- ``selectinload(Playbook.steps).selectinload(PlaybookStep.prompt)`` loads
  steps and prompt metadata in small batched queries (avoiding N+1 queries
  and Cartesian row duplication).
- During ``PUT`` replacement, ``db.flush()`` runs right after
  ``playbook.steps.clear()`` so SQLite deletes old step positions before
  inserting the new ``0, 1, 2...`` positions under the UNIQUE constraint.
"""

import json
from collections.abc import Mapping
from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from secpromptops.exceptions import NotFoundError, ValidationDomainError
from secpromptops.models import (
    Playbook,
    PlaybookRun,
    PlaybookRunStatus,
    PlaybookStep,
    Prompt,
    PromptCategory,
)
from secpromptops.schemas import (
    PlaybookCreate,
    PlaybookResponse,
    PlaybookRunCreate,
    PlaybookRunResponse,
    PlaybookStepInput,
    PlaybookStepResponse,
    PlaybookUpdate,
)
from secpromptops.services.template_engine import extract_variables


def deserialize_steps_output(raw_json: str) -> dict[str, str]:
    """Parse stored step-output JSON safely, ignoring malformed entries."""
    try:
        parsed: object = json.loads(raw_json)
    except json.JSONDecodeError:
        return {}
    if not isinstance(parsed, dict):
        return {}
    return {
        key: value
        for key, value in parsed.items()
        if isinstance(key, str) and isinstance(value, str)
    }


def build_markdown_report(
    playbook: Playbook,
    steps_output: Mapping[str, str],
    generated_at: datetime,
) -> str:
    """Build a readable Markdown summary for a completed playbook run."""
    lines = [
        f"# Playbook Run Report: {playbook.title}",
        f"Generated: {generated_at.isoformat()}",
        "",
    ]
    for index, step in enumerate(playbook.steps, start=1):
        output = steps_output.get(step.id, "").strip()
        lines.append(f"## Step {index}: {step.title}")
        lines.append(output or "_No output recorded_")
        lines.append("")
    return "\n".join(lines).rstrip() + "\n"


def to_playbook_response(playbook: Playbook) -> PlaybookResponse:
    """Map an ORM ``Playbook`` (with loaded steps and prompts) to API JSON."""
    steps = [
        PlaybookStepResponse(
            id=step.id,
            prompt_id=step.prompt_id,
            position=step.position,
            title=step.title,
            goal=step.goal,
            prompt_title=step.prompt.title,
            prompt_category=PromptCategory(step.prompt.category),
            prompt_variables=extract_variables(step.prompt.template),
        )
        for step in playbook.steps
    ]
    return PlaybookResponse(
        id=playbook.id,
        title=playbook.title,
        category=PromptCategory(playbook.category),
        description=playbook.description,
        steps=steps,
        created_at=playbook.created_at,
        updated_at=playbook.updated_at,
    )


def to_playbook_run_response(run: PlaybookRun) -> PlaybookRunResponse:
    """Map an ORM ``PlaybookRun`` row to its public API contract."""
    return PlaybookRunResponse(
        id=run.id,
        playbook_id=run.playbook_id,
        status=PlaybookRunStatus(run.status),
        steps_output=deserialize_steps_output(run.steps_output_json),
        markdown_report=run.markdown_report,
        created_at=run.created_at,
        completed_at=run.completed_at,
    )


def _ensure_prompts_exist(db: Session, prompt_ids: list[str]) -> None:
    """Verify every referenced prompt ID exists using a single batched query."""
    unique_ids = list(dict.fromkeys(prompt_ids))
    found_ids = set(db.scalars(select(Prompt.id).where(Prompt.id.in_(unique_ids))).all())
    missing_ids = [prompt_id for prompt_id in unique_ids if prompt_id not in found_ids]
    if missing_ids:
        preview = ", ".join(missing_ids[:3])
        raise NotFoundError(
            code="PROMPT_NOT_FOUND",
            message=f"Referenced prompt(s) not found: {preview}.",
        )


def _build_step_models(steps_input: list[PlaybookStepInput]) -> list[PlaybookStep]:
    """Convert ordered step payloads into ORM rows with positions 0..N-1."""
    return [
        PlaybookStep(
            prompt_id=step.prompt_id,
            position=position,
            title=step.title,
            goal=step.goal,
        )
        for position, step in enumerate(steps_input)
    ]


def list_playbooks(
    db: Session,
    *,
    category: PromptCategory | None = None,
) -> list[Playbook]:
    """Return playbooks with eagerly loaded ordered steps and prompt metadata."""
    stmt = (
        select(Playbook)
        .options(selectinload(Playbook.steps).selectinload(PlaybookStep.prompt))
        .order_by(Playbook.updated_at.desc(), Playbook.title.asc())
    )
    if category is not None:
        stmt = stmt.where(Playbook.category == category.value)
    return list(db.scalars(stmt).all())


def get_playbook(db: Session, playbook_id: str) -> Playbook:
    """Fetch one playbook with fresh ordered steps and linked prompt metadata."""
    stmt = (
        select(Playbook)
        .where(Playbook.id == playbook_id)
        .options(selectinload(Playbook.steps).selectinload(PlaybookStep.prompt))
        # populate_existing prevents returning stale cached relationships when
        # called right after committing a PUT update with expire_on_commit=False.
        .execution_options(populate_existing=True)
    )
    playbook = db.scalar(stmt)
    if playbook is None:
        raise NotFoundError(
            code="PLAYBOOK_NOT_FOUND",
            message=f"Playbook '{playbook_id}' was not found.",
        )
    return playbook


def create_playbook(db: Session, payload: PlaybookCreate) -> Playbook:
    """Persist a new sequential playbook and return it with prompt metadata."""
    _ensure_prompts_exist(db, [step.prompt_id for step in payload.steps])

    playbook = Playbook(
        title=payload.title,
        category=payload.category.value,
        description=payload.description,
        steps=_build_step_models(payload.steps),
    )
    db.add(playbook)
    db.commit()
    return get_playbook(db, playbook.id)


def update_playbook(db: Session, playbook_id: str, payload: PlaybookUpdate) -> Playbook:
    """Replace playbook metadata and ordered steps atomically inside one transaction."""
    playbook = get_playbook(db, playbook_id)
    _ensure_prompts_exist(db, [step.prompt_id for step in payload.steps])

    playbook.title = payload.title
    playbook.category = payload.category.value
    playbook.description = payload.description

    # Flush orphan deletions before inserting new steps so SQLite's
    # UNIQUE(playbook_id, position) constraint does not collide on reorder.
    playbook.steps.clear()
    db.flush()

    for step in _build_step_models(payload.steps):
        playbook.steps.append(step)

    db.commit()
    return get_playbook(db, playbook.id)


def delete_playbook(db: Session, playbook_id: str) -> None:
    """Delete a playbook (cascades to steps/runs while keeping prompts intact)."""
    playbook = get_playbook(db, playbook_id)
    db.delete(playbook)
    db.commit()


def list_playbook_runs(db: Session, playbook_id: str) -> list[PlaybookRun]:
    """Return recorded runs for an existing playbook, newest first."""
    # Confirm the playbook exists so unknown IDs return 404 instead of [].
    get_playbook(db, playbook_id)
    stmt = (
        select(PlaybookRun)
        .where(PlaybookRun.playbook_id == playbook_id)
        .order_by(PlaybookRun.created_at.desc(), PlaybookRun.id.desc())
    )
    return list(db.scalars(stmt).all())


def create_playbook_run(
    db: Session,
    playbook_id: str,
    payload: PlaybookRunCreate,
) -> PlaybookRun:
    """Save a completed playbook execution with an immutable Markdown report."""
    playbook = get_playbook(db, playbook_id)
    valid_step_ids = {step.id for step in playbook.steps}
    unknown_ids = [step_id for step_id in payload.steps_output if step_id not in valid_step_ids]
    if unknown_ids:
        preview = ", ".join(unknown_ids[:3])
        raise ValidationDomainError(
            code="INVALID_STEP_ID",
            message=f"Unknown step ID(s) for this playbook: {preview}.",
        )

    completed_at = datetime.now(UTC)
    markdown_report = build_markdown_report(playbook, payload.steps_output, completed_at)

    run = PlaybookRun(
        playbook_id=playbook.id,
        status=PlaybookRunStatus.COMPLETED.value,
        steps_output_json=json.dumps(payload.steps_output, ensure_ascii=False),
        markdown_report=markdown_report,
        created_at=completed_at,
        completed_at=completed_at,
    )
    db.add(run)
    db.commit()
    db.refresh(run)
    return run
