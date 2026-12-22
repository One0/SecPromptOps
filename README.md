# SecPromptOps

Local-first cybersecurity prompt manager and sequential playbook runner.

> **Project status:** `v0.0.1` (Foundation). The backend core, database schema,
> and safe template engine are implemented. Prompt Library endpoints, Playbook
> endpoints, and the React UI are planned for upcoming milestones.

## Why SecPromptOps?

Cybersecurity analysts, AppSec engineers, and learners frequently repeat multi-step
AI workflows (for example: phishing header triage -> social engineering analysis ->
incident brief). SecPromptOps keeps prompts organized locally and turns repeatable
procedures into deterministic, step-by-step playbooks.

## Security Design Goals

- **Local-first by default:** Binds to `127.0.0.1`, stores data in a local SQLite
  file, and sends zero telemetry.
- **No template code execution:** Substitutes `{{variable_name}}` placeholders
  with a strict regex parser instead of `eval` or Jinja2.
- **Prompt injection hygiene:** Optionally wraps untrusted variables (logs, emails,
  code snippets) in `<untrusted_input>` delimiter tags and neutralizes literal
  closing-tag breakouts.
- **Referential integrity:** SQLite foreign key enforcement is enabled on every
  connection so prompts referenced by playbooks cannot be silently orphaned.

## Quick Start (Backend Core)

Requirements: Python 3.12+ and [`uv`](https://docs.astral.sh/uv/).

```bash
cd backend
uv sync
uv run uvicorn secpromptops.main:app --host 127.0.0.1 --port 8000 --reload
