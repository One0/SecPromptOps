# AGENTS.md — Engineering Guidelines for SecPromptOps

Guide for contributors and AI coding assistants working inside `One0/SecPromptOps`.

## Architecture Boundaries

- **Backend (`backend/src/secpromptops/`):**
  - `routers/`: HTTP contracts and status mapping only. No direct SQL queries.
  - `services/`: business rules and pure helpers (`template_engine.py`, `prompt_service.py`, `playbook_service.py`).
  - `models.py` / `database.py`: SQLAlchemy 2.0 ORM with `PRAGMA foreign_keys=ON` enforced on every SQLite connection.
  - `schemas.py`: strict Pydantic v2 DTOs using `ConfigDict(extra="forbid")`.
- **Frontend (`frontend/src/`):**
  - `domain/`: pure, zero-side-effect helpers (`templateEngine.ts`, `playbookUtils.ts`).
  - `api/client.ts`: typed HTTP wrapper mapping structured backend error envelopes.
  - `components/`: accessible UI components using CSS custom properties from `styles/tokens.css`.

## Security Rules (Non-Negotiable)

- Bind local servers strictly to `127.0.0.1` in `v0.x` (no multi-user authentication exists yet).
- Do not replace `template_engine.py` regex substitution with Jinja2, `str.format`, or `eval`.
- Preserve `<untrusted_input>` delimiter wrapping and `</untrusted_input` breakout neutralization.
- Never log prompt bodies, variable values, or pasted incident artifacts.
- Never render user/prompt strings as raw HTML (`dangerouslySetInnerHTML` / `innerHTML`).
- Never commit secrets, `.env` files, `data/`, `*.db`, `dist/`, or `coverage/`.

## Quality Gates

- Maintain at least `80%` test coverage on both backend (`branch = true`) and frontend (statements, branches, functions, lines).
- Do not lower coverage thresholds or silence linter/type errors just to turn CI green.
- Keep code comments educational and contributor-friendly (explain *why*, not obvious *what*).

## Commands

- Backend: `cd backend && uv run ruff check . && uv run ruff format --check . && uv run mypy src tests && uv run pytest --cov=secpromptops --cov-report=term-missing`
- Frontend: `cd frontend && npm run lint && npm run typecheck && npm run test:coverage && npm run build`
- Secrets: `gitleaks detect --source . --no-git -v`
