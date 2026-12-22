"""Business logic and persistence operations for the Prompt Library.

Architectural boundary:
Routers handle HTTP details; this service enforces search safety, tag
serialization, referential integrity error mapping, and safe rendering.
"""

import json

from sqlalchemy import or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from secpromptops.exceptions import ConflictError, NotFoundError, ValidationDomainError
from secpromptops.models import Prompt, PromptCategory
from secpromptops.schemas import (
    PromptCreate,
    PromptRenderRequest,
    PromptRenderResponse,
    PromptResponse,
    PromptUpdate,
)
from secpromptops.services.template_engine import (
    TemplateValidationError,
    extract_variables,
    render_template,
)


def serialize_tags(tags: list[str]) -> str:
    """Serialize normalized tags into a compact JSON array string for SQLite."""
    return json.dumps(tags, ensure_ascii=False)


def deserialize_tags(tags_json: str) -> list[str]:
    """Parse stored tag JSON safely, ignoring malformed entries."""
    try:
        parsed: object = json.loads(tags_json)
    except json.JSONDecodeError:
        return []
    if not isinstance(parsed, list):
        return []
    return [item for item in parsed if isinstance(item, str)]


def _escape_like_pattern(query: str) -> str:
    """Escape SQL LIKE wildcards so characters like '%' and '_' match literally.

    Note: SQLAlchemy already parameterizes the query value to block SQL
    injection; escaping wildcards additionally prevents surprising broad matches.
    """
    escaped = query.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    return f"%{escaped}%"


def to_prompt_response(prompt: Prompt) -> PromptResponse:
    """Map an ORM ``Prompt`` row to its public API contract."""
    return PromptResponse(
        id=prompt.id,
        title=prompt.title,
        category=PromptCategory(prompt.category),
        description=prompt.description,
        template=prompt.template,
        tags=deserialize_tags(prompt.tags_json),
        variables=extract_variables(prompt.template),
        is_favorite=prompt.is_favorite,
        created_at=prompt.created_at,
        updated_at=prompt.updated_at,
    )


def list_prompts(
    db: Session,
    *,
    q: str | None = None,
    category: PromptCategory | None = None,
    favorite: bool | None = None,
) -> list[Prompt]:
    """Return prompts matching optional search, category, and favorite filters."""
    stmt = select(Prompt)

    if category is not None:
        stmt = stmt.where(Prompt.category == category.value)

    if favorite is not None:
        stmt = stmt.where(Prompt.is_favorite.is_(favorite))

    if q is not None and q.strip():
        pattern = _escape_like_pattern(q.strip())
        stmt = stmt.where(
            or_(
                Prompt.title.ilike(pattern, escape="\\"),
                Prompt.description.ilike(pattern, escape="\\"),
                Prompt.template.ilike(pattern, escape="\\"),
                Prompt.tags_json.ilike(pattern, escape="\\"),
            )
        )

    stmt = stmt.order_by(Prompt.is_favorite.desc(), Prompt.updated_at.desc(), Prompt.title.asc())
    return list(db.scalars(stmt).all())


def get_prompt(db: Session, prompt_id: str) -> Prompt:
    """Fetch a single prompt by ID or raise ``NotFoundError``."""
    prompt = db.get(Prompt, prompt_id)
    if prompt is None:
        raise NotFoundError(
            code="PROMPT_NOT_FOUND",
            message=f"Prompt '{prompt_id}' was not found.",
        )
    return prompt


def create_prompt(db: Session, payload: PromptCreate) -> Prompt:
    """Persist a new reusable cybersecurity prompt."""
    prompt = Prompt(
        title=payload.title,
        category=payload.category.value,
        description=payload.description,
        template=payload.template,
        tags_json=serialize_tags(payload.tags),
        is_favorite=payload.is_favorite,
    )
    db.add(prompt)
    db.commit()
    db.refresh(prompt)
    return prompt


def update_prompt(db: Session, prompt_id: str, payload: PromptUpdate) -> Prompt:
    """Apply a partial update, rejecting explicit nulls for required columns."""
    prompt = get_prompt(db, prompt_id)
    fields = payload.model_fields_set

    if "title" in fields:
        if payload.title is None:
            raise ValidationDomainError("INVALID_FIELD", "Field 'title' cannot be null.")
        prompt.title = payload.title

    if "category" in fields:
        if payload.category is None:
            raise ValidationDomainError("INVALID_FIELD", "Field 'category' cannot be null.")
        prompt.category = payload.category.value

    if "description" in fields:
        if payload.description is None:
            raise ValidationDomainError("INVALID_FIELD", "Field 'description' cannot be null.")
        prompt.description = payload.description

    if "template" in fields:
        if payload.template is None:
            raise ValidationDomainError("INVALID_FIELD", "Field 'template' cannot be null.")
        prompt.template = payload.template

    if "tags" in fields:
        if payload.tags is None:
            raise ValidationDomainError("INVALID_FIELD", "Field 'tags' cannot be null.")
        prompt.tags_json = serialize_tags(payload.tags)

    if "is_favorite" in fields:
        if payload.is_favorite is None:
            raise ValidationDomainError("INVALID_FIELD", "Field 'is_favorite' cannot be null.")
        prompt.is_favorite = payload.is_favorite

    db.commit()
    db.refresh(prompt)
    return prompt


def delete_prompt(db: Session, prompt_id: str) -> None:
    """Delete a prompt unless an active playbook step still references it."""
    prompt = get_prompt(db, prompt_id)
    db.delete(prompt)
    try:
        db.commit()
    except IntegrityError as exc:
        # Roll back immediately so the session stays usable after the expected error.
        db.rollback()
        raise ConflictError(
            code="PROMPT_IN_USE",
            message=(
                "Cannot delete this prompt because it is referenced by one or more playbook steps."
            ),
        ) from exc


def render_prompt_by_id(
    db: Session,
    prompt_id: str,
    payload: PromptRenderRequest,
) -> PromptRenderResponse:
    """Render a stored prompt safely without executing code in templates."""
    prompt = get_prompt(db, prompt_id)
    try:
        result = render_template(
            prompt.template,
            payload.variables,
            wrap_untrusted=payload.wrap_untrusted,
        )
    except TemplateValidationError as exc:
        raise ValidationDomainError(
            code="TEMPLATE_VALIDATION_ERROR",
            message=str(exc),
        ) from exc

    return PromptRenderResponse(
        prompt_id=prompt.id,
        rendered_text=result.rendered_text,
        variables=result.variables,
        missing_variables=result.missing_variables,
    )
