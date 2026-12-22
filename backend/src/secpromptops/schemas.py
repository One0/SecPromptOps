"""Pydantic v2 request and response contracts for Prompts and Playbooks.

Security notes for contributors:
- ``ConfigDict(extra="forbid")`` rejects unexpected fields in request bodies,
  preventing mass-assignment mistakes (such as clients sending ``id`` or
  ``created_at``).
- Shared helper functions keep Create and Update validation consistent (DRY).
"""

from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field, field_validator

from secpromptops.models import PlaybookRunStatus, PromptCategory
from secpromptops.services.template_engine import MAX_TEMPLATE_LENGTH, MAX_VARIABLE_VALUE_LENGTH

MAX_TITLE_LENGTH = 120
MAX_DESCRIPTION_LENGTH = 500
MAX_GOAL_LENGTH = 500
MAX_TAGS_COUNT = 20
MAX_TAG_LENGTH = 32
MAX_RENDER_VARIABLES = 50
MIN_PLAYBOOK_STEPS = 2
MAX_PLAYBOOK_STEPS = 20
MAX_ID_LENGTH = 36


def _validate_non_blank_text(value: str, field_name: str, max_length: int) -> str:
    """Strip outer whitespace and ensure the field stays within length limits."""
    cleaned = value.strip()
    if not cleaned:
        raise ValueError(f"{field_name} cannot be blank.")
    if len(cleaned) > max_length:
        raise ValueError(f"{field_name} cannot exceed {max_length} characters.")
    return cleaned


def _normalize_tags(raw_tags: list[str]) -> list[str]:
    """Normalize tags to lowercase, drop blanks, deduplicate, and enforce limits."""
    if len(raw_tags) > MAX_TAGS_COUNT:
        raise ValueError(f"A prompt can have at most {MAX_TAGS_COUNT} tags.")

    seen: dict[str, None] = {}
    for raw in raw_tags:
        tag = raw.strip().lower()
        if not tag:
            continue
        if len(tag) > MAX_TAG_LENGTH:
            raise ValueError(f"Each tag must be at most {MAX_TAG_LENGTH} characters.")
        seen[tag] = None
    return list(seen.keys())


class PromptCreate(BaseModel):
    """Payload accepted by ``POST /api/v1/prompts``."""

    model_config = ConfigDict(extra="forbid")

    title: str
    category: PromptCategory
    description: str
    template: str = Field(min_length=1, max_length=MAX_TEMPLATE_LENGTH)
    tags: list[str] = Field(default_factory=list)
    is_favorite: bool = False

    @field_validator("title")
    @classmethod
    def validate_title(cls, value: str) -> str:
        return _validate_non_blank_text(value, "title", MAX_TITLE_LENGTH)

    @field_validator("description")
    @classmethod
    def validate_description(cls, value: str) -> str:
        return _validate_non_blank_text(value, "description", MAX_DESCRIPTION_LENGTH)

    @field_validator("template")
    @classmethod
    def validate_template(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("template cannot be blank.")
        return value

    @field_validator("tags")
    @classmethod
    def validate_tags(cls, value: list[str]) -> list[str]:
        return _normalize_tags(value)


class PromptUpdate(BaseModel):
    """Partial update payload accepted by ``PATCH /api/v1/prompts/{id}``.

    Note: Omitted fields remain unchanged. Explicitly sending ``null`` for
    non-nullable columns is rejected in ``prompt_service.update_prompt``.
    """

    model_config = ConfigDict(extra="forbid")

    title: str | None = None
    category: PromptCategory | None = None
    description: str | None = None
    template: str | None = Field(default=None, max_length=MAX_TEMPLATE_LENGTH)
    tags: list[str] | None = None
    is_favorite: bool | None = None

    @field_validator("title")
    @classmethod
    def validate_title(cls, value: str | None) -> str | None:
        if value is None:
            return None
        return _validate_non_blank_text(value, "title", MAX_TITLE_LENGTH)

    @field_validator("description")
    @classmethod
    def validate_description(cls, value: str | None) -> str | None:
        if value is None:
            return None
        return _validate_non_blank_text(value, "description", MAX_DESCRIPTION_LENGTH)

    @field_validator("template")
    @classmethod
    def validate_template(cls, value: str | None) -> str | None:
        if value is None:
            return None
        if not value.strip():
            raise ValueError("template cannot be blank.")
        return value

    @field_validator("tags")
    @classmethod
    def validate_tags(cls, value: list[str] | None) -> list[str] | None:
        if value is None:
            return None
        return _normalize_tags(value)


class PromptResponse(BaseModel):
    """Serialized prompt returned by Prompt Library endpoints."""

    id: str
    title: str
    category: PromptCategory
    description: str
    template: str
    tags: list[str]
    variables: list[str]
    is_favorite: bool
    created_at: datetime
    updated_at: datetime


class PromptRenderRequest(BaseModel):
    """Payload accepted by ``POST /api/v1/prompts/{id}/render``."""

    model_config = ConfigDict(extra="forbid")

    variables: dict[str, str] = Field(default_factory=dict)
    wrap_untrusted: bool = True

    @field_validator("variables")
    @classmethod
    def validate_variable_count(cls, value: dict[str, str]) -> dict[str, str]:
        if len(value) > MAX_RENDER_VARIABLES:
            raise ValueError(f"At most {MAX_RENDER_VARIABLES} variables may be provided.")
        return value


class PromptRenderResponse(BaseModel):
    """Safe rendered prompt output plus variable completion metadata."""

    prompt_id: str
    rendered_text: str
    variables: list[str]
    missing_variables: list[str]


class PlaybookStepInput(BaseModel):
    """Ordered step definition submitted when creating or replacing a playbook."""

    model_config = ConfigDict(extra="forbid")

    prompt_id: str
    title: str
    goal: str = ""

    @field_validator("prompt_id")
    @classmethod
    def validate_prompt_id(cls, value: str) -> str:
        return _validate_non_blank_text(value, "prompt_id", MAX_ID_LENGTH)

    @field_validator("title")
    @classmethod
    def validate_title(cls, value: str) -> str:
        return _validate_non_blank_text(value, "title", MAX_TITLE_LENGTH)

    @field_validator("goal")
    @classmethod
    def validate_goal(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) > MAX_GOAL_LENGTH:
            raise ValueError(f"goal cannot exceed {MAX_GOAL_LENGTH} characters.")
        return cleaned


class _PlaybookPayloadBase(BaseModel):
    """Shared validation rules for playbook creation and full replacement."""

    model_config = ConfigDict(extra="forbid")

    title: str
    category: PromptCategory
    description: str
    steps: list[PlaybookStepInput] = Field(
        min_length=MIN_PLAYBOOK_STEPS,
        max_length=MAX_PLAYBOOK_STEPS,
    )

    @field_validator("title")
    @classmethod
    def validate_title(cls, value: str) -> str:
        return _validate_non_blank_text(value, "title", MAX_TITLE_LENGTH)

    @field_validator("description")
    @classmethod
    def validate_description(cls, value: str) -> str:
        return _validate_non_blank_text(value, "description", MAX_DESCRIPTION_LENGTH)


class PlaybookCreate(_PlaybookPayloadBase):
    """Payload accepted by ``POST /api/v1/playbooks``."""


class PlaybookUpdate(_PlaybookPayloadBase):
    """Full replacement payload accepted by ``PUT /api/v1/playbooks/{id}``."""


class PlaybookStepResponse(BaseModel):
    """Playbook step enriched with prompt metadata to avoid N+1 UI requests."""

    id: str
    prompt_id: str
    position: int
    title: str
    goal: str
    prompt_title: str
    prompt_category: PromptCategory
    prompt_variables: list[str]


class PlaybookResponse(BaseModel):
    """Serialized sequential playbook with its ordered steps."""

    id: str
    title: str
    category: PromptCategory
    description: str
    steps: list[PlaybookStepResponse]
    created_at: datetime
    updated_at: datetime


class PlaybookRunCreate(BaseModel):
    """Payload accepted by ``POST /api/v1/playbooks/{id}/runs``."""

    model_config = ConfigDict(extra="forbid")

    steps_output: dict[str, str] = Field(default_factory=dict)

    @field_validator("steps_output")
    @classmethod
    def validate_steps_output(cls, value: dict[str, str]) -> dict[str, str]:
        if len(value) > MAX_PLAYBOOK_STEPS:
            raise ValueError(f"At most {MAX_PLAYBOOK_STEPS} step outputs may be provided.")
        for step_id, output in value.items():
            if len(output) > MAX_VARIABLE_VALUE_LENGTH:
                raise ValueError(
                    f"Output for step '{step_id}' exceeds maximum length "
                    f"of {MAX_VARIABLE_VALUE_LENGTH} characters."
                )
        return value


class PlaybookRunResponse(BaseModel):
    """Persisted snapshot of a completed sequential playbook run."""

    id: str
    playbook_id: str
    status: PlaybookRunStatus
    steps_output: dict[str, str]
    markdown_report: str
    created_at: datetime
    completed_at: datetime | None
