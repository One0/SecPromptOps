# SecPromptOps

**Local-first cybersecurity prompt manager and sequential playbook runner.**

Organize recurring SOC, AppSec, DFIR, DevSecOps, and Pentest prompts locally, chain
multi-step workflows into repeatable playbooks, and keep untrusted pasted data
clearly separated from instructions — with zero cloud lock-in and zero telemetry.

[![CI](https://github.com/One0/SecPromptOps/actions/workflows/ci.yml/badge.svg)](https://github.com/One0/SecPromptOps/actions/workflows/ci.yml)
[![License](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](LICENSE)

> **Version `0.1.0` (MVP):** Local-first single-user release. Bind strictly to `127.0.0.1`.
> See [SECURITY.md](SECURITY.md) before modifying network settings.

## Key Features

- **Categorized Prompt Library:** Full CRUD with domain categories (`SOC`, `AppSec`, `DFIR`, `DevSecOps`, `Pentest`), tags, favorites, wildcard-escaped search (`/` keyboard shortcut), and live variable readiness counters (`X/Y variables filled`).
- **Safe Template Engine:** Single-pass regex substitution for `{{variable_name}}` placeholders — no `eval`, no Jinja2, and no second-order placeholder expansion.
- **Prompt Injection Hygiene:** Optional `<untrusted_input>` delimiter wrapping with targeted `</untrusted_input` breakout neutralization for pasted emails, logs, and diffs.
- **Playbook Builder & Sequential Runner:** Build and reorder multi-step playbooks (`2–20` steps) where Step *N* output automatically chains into `{{previous_output}}` of Step *N+1*.
- **Persisted Run History:** Save completed runs to SQLite with immutable Markdown report snapshots ready to copy into tickets or PR reviews.
- **Cybersecurity Starter Pack:** First run on an empty database seeds 5 practical prompts and 2 sequential playbooks (*Phishing Email Triage Chain* and *Pull Request Security Review*).
- **Accessible Dark/Light UI:** Custom CSS token system, keyboard focus states, Escape modal dismissal, `prefers-reduced-motion` support, and responsive layout.

## Architecture

```mermaid
flowchart LR
  UI["React 19 + TypeScript UI\n(127.0.0.1:5173)"]
  API["FastAPI (/api/v1/*)\nPydantic v2 + Services"]
  DB[("SQLite\nsecpromptops.db\n(FK enforced)")]
  UI -- "JSON via Vite proxy" --> API
  API --> DB
```

See [Architecture Decision Records](docs/DECISIONS.md) and the [Threat Model](docs/THREAT_MODEL.md) for design and security details.

## Quick Start

### Requirements

- Python 3.12+ with [`uv`](https://docs.astral.sh/uv/)
- Node.js 22+ with `npm`

### Option A — Single command (macOS/Linux)

```bash
cd backend && uv sync && cd ../frontend && npm ci && cd ..
./scripts/dev.sh
```

### Option B — Two terminals

**Terminal 1 — Backend**

```bash
cd backend
uv sync
uv run uvicorn secpromptops.main:app --host 127.0.0.1 --port 8000 --reload
```

**Terminal 2 — Frontend**

```bash
cd frontend
npm ci
npm run dev
```

Open [http://127.0.0.1:5173](http://127.0.0.1:5173) in your browser. Interactive API documentation is available at [http://127.0.0.1:8000/docs](http://127.0.0.1:8000/docs).

## Configuration

Copy [`.env.example`](.env.example) to `backend/.env`, or export the settings directly using the `SECPROMPTOPS_` prefix. Available settings include `HOST`, `PORT`, `DATABASE_URL`, `SEED_ON_STARTUP`, and `LOG_LEVEL`.

## Running Checks

### Backend

```bash
cd backend
uv run ruff check .
uv run ruff format --check .
uv run mypy src tests
uv run pytest --cov=secpromptops --cov-report=term-missing
```

### Frontend

```bash
cd frontend
npm run lint
npm run typecheck
npm run test:coverage
npm run build
```

### Secrets

```bash
gitleaks detect --source . --no-git -v
```

## Roadmap

See [docs/ROADMAP.md](docs/ROADMAP.md) for upcoming `v0.2.0` (optional local Ollama integration and YAML/JSON import/export) and `v1.0.0` milestones.

## Contributing and Security

- Read [CONTRIBUTING.md](CONTRIBUTING.md) and [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) before submitting pull requests.
- Report security issues privately according to [SECURITY.md](SECURITY.md).

## License

Licensed under the Apache License, Version 2.0. See [NOTICE](NOTICE).
