"""HTTP endpoints for sequential Playbooks and their Run History."""

from typing import Annotated

from fastapi import APIRouter, Depends, Response, status
from sqlalchemy.orm import Session

from secpromptops.database import get_db
from secpromptops.models import PromptCategory
from secpromptops.schemas import (
    PlaybookCreate,
    PlaybookResponse,
    PlaybookRunCreate,
    PlaybookRunResponse,
    PlaybookUpdate,
)
from secpromptops.services.playbook_service import (
    create_playbook,
    create_playbook_run,
    delete_playbook,
    get_playbook,
    list_playbook_runs,
    list_playbooks,
    to_playbook_response,
    to_playbook_run_response,
    update_playbook,
)

router = APIRouter(prefix="/api/v1/playbooks", tags=["playbooks"])
DbSession = Annotated[Session, Depends(get_db)]


@router.get("", response_model=list[PlaybookResponse])
def get_playbooks(
    db: DbSession,
    category: PromptCategory | None = None,
) -> list[PlaybookResponse]:
    """List sequential playbooks, optionally filtered by cybersecurity category."""
    playbooks = list_playbooks(db, category=category)
    return [to_playbook_response(playbook) for playbook in playbooks]


@router.post("", response_model=PlaybookResponse, status_code=status.HTTP_201_CREATED)
def post_playbook(payload: PlaybookCreate, db: DbSession) -> PlaybookResponse:
    """Create a new playbook with at least two ordered prompt steps."""
    playbook = create_playbook(db, payload)
    return to_playbook_response(playbook)


@router.get("/{playbook_id}", response_model=PlaybookResponse)
def get_playbook_detail(playbook_id: str, db: DbSession) -> PlaybookResponse:
    """Retrieve a single playbook along with its ordered steps and prompt metadata."""
    playbook = get_playbook(db, playbook_id)
    return to_playbook_response(playbook)


@router.put("/{playbook_id}", response_model=PlaybookResponse)
def put_playbook(
    playbook_id: str,
    payload: PlaybookUpdate,
    db: DbSession,
) -> PlaybookResponse:
    """Replace playbook metadata and ordered steps."""
    playbook = update_playbook(db, playbook_id, payload)
    return to_playbook_response(playbook)


@router.delete("/{playbook_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_playbook(playbook_id: str, db: DbSession) -> Response:
    """Delete a playbook without deleting its referenced prompts."""
    delete_playbook(db, playbook_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/{playbook_id}/runs", response_model=list[PlaybookRunResponse])
def get_runs(playbook_id: str, db: DbSession) -> list[PlaybookRunResponse]:
    """List recorded runs for a playbook, newest first."""
    runs = list_playbook_runs(db, playbook_id)
    return [to_playbook_run_response(run) for run in runs]


@router.post(
    "/{playbook_id}/runs",
    response_model=PlaybookRunResponse,
    status_code=status.HTTP_201_CREATED,
)
def post_run(
    playbook_id: str,
    payload: PlaybookRunCreate,
    db: DbSession,
) -> PlaybookRunResponse:
    """Persist a completed playbook run and generate its Markdown report."""
    run = create_playbook_run(db, playbook_id, payload)
    return to_playbook_run_response(run)
