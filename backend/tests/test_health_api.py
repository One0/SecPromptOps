"""Integration tests for health endpoint, security headers, and SQLite FKs."""

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from secpromptops import __version__
from secpromptops.models import Playbook, PlaybookStep, Prompt, PromptCategory


def test_health_endpoint_returns_ok_and_security_headers(client: TestClient) -> None:
    response = client.get("/api/v1/health")

    assert response.status_code == 200
    assert response.json() == {
        "status": "ok",
        "version": __version__,
        "database": "connected",
    }
    assert response.headers["x-content-type-options"] == "nosniff"
    assert response.headers["x-frame-options"] == "DENY"
    assert response.headers["referrer-policy"] == "no-referrer"
    assert response.headers["cache-control"] == "no-store"


def test_sqlite_enforces_on_delete_restrict_for_prompt_in_use(db_session: Session) -> None:
    """Confirm SQLite blocks deleting a prompt linked to an active playbook step."""
    prompt = Prompt(
        title="Header Triage",
        category=PromptCategory.SOC.value,
        description="Analyze raw email headers.",
        template="Analyze: {{raw_headers}}",
    )
    playbook = Playbook(
        title="Phishing Chain",
        category=PromptCategory.SOC.value,
        description="Sequential phishing triage.",
    )
    db_session.add_all([prompt, playbook])
    db_session.flush()

    step = PlaybookStep(
        playbook_id=playbook.id,
        prompt_id=prompt.id,
        position=0,
        title="Step 1",
        goal="Extract IOCs.",
    )
    db_session.add(step)
    db_session.commit()

    db_session.delete(prompt)
    with pytest.raises(IntegrityError):
        db_session.commit()

    # Roll back so the session returns to a clean state after the expected error.
    db_session.rollback()
