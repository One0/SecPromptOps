"""HTTP endpoints for managing and safely rendering cybersecurity prompts."""

from typing import Annotated

from fastapi import APIRouter, Depends, Query, Response, status
from sqlalchemy.orm import Session

from secpromptops.database import get_db
from secpromptops.models import PromptCategory
from secpromptops.schemas import (
    PromptCreate,
    PromptRenderRequest,
    PromptRenderResponse,
    PromptResponse,
    PromptUpdate,
)
from secpromptops.services.prompt_service import (
    create_prompt,
    delete_prompt,
    get_prompt,
    list_prompts,
    render_prompt_by_id,
    to_prompt_response,
    update_prompt,
)

router = APIRouter(prefix="/api/v1/prompts", tags=["prompts"])
DbSession = Annotated[Session, Depends(get_db)]


@router.get("", response_model=list[PromptResponse])
def get_prompts(
    db: DbSession,
    q: Annotated[str | None, Query(max_length=120)] = None,
    category: PromptCategory | None = None,
    favorite: bool | None = None,
) -> list[PromptResponse]:
    """List prompts with optional text search, category, and favorite filters."""
    prompts = list_prompts(db, q=q, category=category, favorite=favorite)
    return [to_prompt_response(prompt) for prompt in prompts]


@router.post("", response_model=PromptResponse, status_code=status.HTTP_201_CREATED)
def post_prompt(payload: PromptCreate, db: DbSession) -> PromptResponse:
    """Create a new reusable prompt template."""
    prompt = create_prompt(db, payload)
    return to_prompt_response(prompt)


@router.get("/{prompt_id}", response_model=PromptResponse)
def get_prompt_detail(prompt_id: str, db: DbSession) -> PromptResponse:
    """Retrieve a single prompt along with its detected template variables."""
    prompt = get_prompt(db, prompt_id)
    return to_prompt_response(prompt)


@router.patch("/{prompt_id}", response_model=PromptResponse)
def patch_prompt(prompt_id: str, payload: PromptUpdate, db: DbSession) -> PromptResponse:
    """Partially update an existing prompt."""
    prompt = update_prompt(db, prompt_id, payload)
    return to_prompt_response(prompt)


@router.delete("/{prompt_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_prompt(prompt_id: str, db: DbSession) -> Response:
    """Delete a prompt if it is not referenced by any playbook step."""
    delete_prompt(db, prompt_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/{prompt_id}/render", response_model=PromptRenderResponse)
def render_prompt(
    prompt_id: str,
    payload: PromptRenderRequest,
    db: DbSession,
) -> PromptRenderResponse:
    """Safely substitute ``{{variable}}`` placeholders inside a stored prompt."""
    return render_prompt_by_id(db, prompt_id, payload)
