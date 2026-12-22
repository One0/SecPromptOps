"""Integration, integrity, and seeding tests for Playbooks and Run History API."""

from typing import Any

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from secpromptops.config import Settings
from secpromptops.main import create_app
from secpromptops.seed import (
    STARTER_PLAYBOOKS,
    STARTER_PROMPTS,
    seed_starter_playbooks,
    seed_starter_prompts,
)
from secpromptops.services.playbook_service import deserialize_steps_output
from secpromptops.services.template_engine import MAX_VARIABLE_VALUE_LENGTH


def _create_prompt(
    client: TestClient,
    *,
    title: str,
    category: str = "SOC",
    template: str = "Analyze: {{raw_input}}",
) -> dict[str, Any]:
    response = client.post(
        "/api/v1/prompts",
        json={
            "title": title,
            "category": category,
            "description": f"Description for {title}.",
            "template": template,
            "tags": ["secops"],
        },
    )
    assert response.status_code == 201
    data: dict[str, Any] = response.json()
    return data


def test_playbook_crud_reorder_and_delete_preserves_prompts(client: TestClient) -> None:
    prompt_a = _create_prompt(client, title="Header Triage", template="Headers: {{raw_headers}}")
    prompt_b = _create_prompt(
        client,
        title="Executive Brief",
        template="Brief for {{audience}}:\n{{previous_output}}",
    )

    created_res = client.post(
        "/api/v1/playbooks",
        json={
            "title": "Phishing Triage",
            "category": "SOC",
            "description": "Two-step triage chain.",
            "steps": [
                {
                    "prompt_id": prompt_a["id"],
                    "title": "Step One",
                    "goal": "Inspect headers.",
                },
                {
                    "prompt_id": prompt_b["id"],
                    "title": "Step Two",
                    "goal": "Write brief.",
                },
            ],
        },
    )
    assert created_res.status_code == 201
    created = created_res.json()
    playbook_id = created["id"]

    assert [step["position"] for step in created["steps"]] == [0, 1]
    assert [step["prompt_title"] for step in created["steps"]] == [
        "Header Triage",
        "Executive Brief",
    ]
    assert created["steps"][1]["prompt_variables"] == ["audience", "previous_output"]

    # Deleting a prompt referenced by the playbook must return 409 Conflict.
    blocked_delete = client.delete(f"/api/v1/prompts/{prompt_a['id']}")
    assert blocked_delete.status_code == 409
    assert blocked_delete.json()["error"]["code"] == "PROMPT_IN_USE"

    # PUT reordering swaps step positions without hitting UNIQUE constraint conflicts.
    updated_res = client.put(
        f"/api/v1/playbooks/{playbook_id}",
        json={
            "title": "Reversed Triage",
            "category": "AppSec",
            "description": "Updated workflow order.",
            "steps": [
                {
                    "prompt_id": prompt_b["id"],
                    "title": "Summary First",
                    "goal": "Updated step 1.",
                },
                {
                    "prompt_id": prompt_a["id"],
                    "title": "Headers Second",
                    "goal": "Updated step 2.",
                },
            ],
        },
    )
    assert updated_res.status_code == 200
    updated = updated_res.json()
    assert updated["title"] == "Reversed Triage"
    assert updated["category"] == "AppSec"
    assert [step["position"] for step in updated["steps"]] == [0, 1]
    assert [step["prompt_id"] for step in updated["steps"]] == [prompt_b["id"], prompt_a["id"]]

    # Detail & category filtering
    assert client.get(f"/api/v1/playbooks/{playbook_id}").status_code == 200
    assert len(client.get("/api/v1/playbooks", params={"category": "AppSec"}).json()) == 1
    assert client.get("/api/v1/playbooks", params={"category": "DFIR"}).json() == []

    # Deleting the playbook must keep linked prompts intact and unlock deletion.
    assert client.delete(f"/api/v1/playbooks/{playbook_id}").status_code == 204
    assert client.get(f"/api/v1/playbooks/{playbook_id}").status_code == 404
    assert client.get(f"/api/v1/prompts/{prompt_a['id']}").status_code == 200
    assert client.delete(f"/api/v1/prompts/{prompt_a['id']}").status_code == 204


def test_playbook_run_history_and_markdown_report(client: TestClient) -> None:
    prompt_a = _create_prompt(client, title="Log Triage")
    prompt_b = _create_prompt(client, title="Summary")

    playbook = client.post(
        "/api/v1/playbooks",
        json={
            "title": "SSH Brute Force",
            "category": "DFIR",
            "description": "Investigate failed logins.",
            "steps": [
                {"prompt_id": prompt_a["id"], "title": "Parse Logs", "goal": "Extract IPs."},
                {"prompt_id": prompt_b["id"], "title": "Brief", "goal": "Write report."},
            ],
        },
    ).json()
    playbook_id = playbook["id"]
    step_1_id = playbook["steps"][0]["id"]

    first_run = client.post(
        f"/api/v1/playbooks/{playbook_id}/runs",
        json={"steps_output": {step_1_id: "Detected 42 failed logins from 203.0.113.10."}},
    )
    assert first_run.status_code == 201
    run_body = first_run.json()
    assert run_body["status"] == "completed"
    assert "# Playbook Run Report: SSH Brute Force" in run_body["markdown_report"]
    assert "Detected 42 failed logins from 203.0.113.10." in run_body["markdown_report"]
    assert "_No output recorded_" in run_body["markdown_report"]

    second_run = client.post(
        f"/api/v1/playbooks/{playbook_id}/runs",
        json={"steps_output": {step_1_id: "Second run findings."}},
    )
    assert second_run.status_code == 201

    history = client.get(f"/api/v1/playbooks/{playbook_id}/runs")
    assert history.status_code == 200
    runs = history.json()
    assert len(runs) == 2
    assert runs[0]["id"] == second_run.json()["id"]

    # Cascade delete removes runs along with the playbook.
    assert client.delete(f"/api/v1/playbooks/{playbook_id}").status_code == 204
    assert client.get(f"/api/v1/playbooks/{playbook_id}/runs").status_code == 404


def test_playbook_validation_and_error_cases(client: TestClient) -> None:
    prompt_a = _create_prompt(client, title="Prompt A")
    prompt_b = _create_prompt(client, title="Prompt B")

    # Fewer than 2 steps rejected.
    assert (
        client.post(
            "/api/v1/playbooks",
            json={
                "title": "Too Short",
                "category": "SOC",
                "description": "Only one step.",
                "steps": [{"prompt_id": prompt_a["id"], "title": "Single Step"}],
            },
        ).status_code
        == 422
    )

    # Extra unknown field blocked by extra="forbid".
    assert (
        client.post(
            "/api/v1/playbooks",
            json={
                "id": "custom-id",
                "title": "Mass Assign",
                "category": "SOC",
                "description": "Should fail.",
                "steps": [
                    {"prompt_id": prompt_a["id"], "title": "Step 1"},
                    {"prompt_id": prompt_b["id"], "title": "Step 2"},
                ],
            },
        ).status_code
        == 422
    )

    # Blank title / overlong goal rejected.
    assert (
        client.post(
            "/api/v1/playbooks",
            json={
                "title": "   ",
                "category": "SOC",
                "description": "Valid.",
                "steps": [
                    {"prompt_id": prompt_a["id"], "title": "Step 1", "goal": "g" * 501},
                    {"prompt_id": prompt_b["id"], "title": "Step 2"},
                ],
            },
        ).status_code
        == 422
    )

    # Non-existent prompt reference returns 404.
    missing_prompt = client.post(
        "/api/v1/playbooks",
        json={
            "title": "Broken Link",
            "category": "SOC",
            "description": "Points to unknown prompt.",
            "steps": [
                {"prompt_id": prompt_a["id"], "title": "Step 1"},
                {"prompt_id": "does-not-exist", "title": "Step 2"},
            ],
        },
    )
    assert missing_prompt.status_code == 404
    assert missing_prompt.json()["error"]["code"] == "PROMPT_NOT_FOUND"

    # Unknown step ID and oversized output in run payload rejected with 422.
    playbook = client.post(
        "/api/v1/playbooks",
        json={
            "title": "Valid Playbook",
            "category": "SOC",
            "description": "Two valid steps.",
            "steps": [
                {"prompt_id": prompt_a["id"], "title": "Step 1"},
                {"prompt_id": prompt_b["id"], "title": "Step 2"},
            ],
        },
    ).json()

    unknown_step = client.post(
        f"/api/v1/playbooks/{playbook['id']}/runs",
        json={"steps_output": {"foreign-step-id": "text"}},
    )
    assert unknown_step.status_code == 422
    assert unknown_step.json()["error"]["code"] == "INVALID_STEP_ID"

    oversized = client.post(
        f"/api/v1/playbooks/{playbook['id']}/runs",
        json={
            "steps_output": {
                playbook["steps"][0]["id"]: "x" * (MAX_VARIABLE_VALUE_LENGTH + 1),
            }
        },
    )
    assert oversized.status_code == 422


def test_starter_playbooks_seed_idempotently_and_handle_missing_prompts(
    db_session: Session,
) -> None:
    # No starter prompts present yet -> skip safely without raising IntegrityError.
    assert seed_starter_playbooks(db_session) == 0

    assert seed_starter_prompts(db_session) == len(STARTER_PROMPTS)
    assert seed_starter_playbooks(db_session) == len(STARTER_PLAYBOOKS)
    # Second call must be a no-op.
    assert seed_starter_playbooks(db_session) == 0


def test_startup_seeding_populates_prompts_and_playbooks() -> None:
    settings = Settings(
        environment="testing",
        database_url="sqlite:///:memory:",
        seed_on_startup=True,
        log_level="WARNING",
    )
    app = create_app(settings)
    with TestClient(app) as seeded_client:
        prompts = seeded_client.get("/api/v1/prompts").json()
        playbooks = seeded_client.get("/api/v1/playbooks").json()
        assert len(prompts) == len(STARTER_PROMPTS)
        assert len(playbooks) == len(STARTER_PLAYBOOKS)


def test_deserialize_steps_output_handles_corrupted_json() -> None:
    assert deserialize_steps_output("{broken json") == {}
    assert deserialize_steps_output('["not", "a", "dict"]') == {}
    assert deserialize_steps_output('{"ok": "text", "bad": 42}') == {"ok": "text"}
