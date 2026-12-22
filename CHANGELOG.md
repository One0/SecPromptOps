# Changelog

All notable changes to **SecPromptOps** are documented in this file.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.1.0] - 2026-12-22

First public MVP release of SecPromptOps (local-first cybersecurity prompt manager and sequential playbook runner).

### Added

- **Backend (FastAPI + SQLAlchemy 2.0 + SQLite):**
  - Loopback-first configuration (`127.0.0.1:8000`) with strict CORS allowlist and baseline HTTP hardening headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Cache-Control`).
  - Relational schema for `prompts`, `playbooks`, `playbook_steps` (`ON DELETE RESTRICT` on `prompt_id`), and `playbook_runs` with `PRAGMA foreign_keys=ON`.
  - Safe single-pass regex template engine (`{{variable_name}}`) with length caps, `<untrusted_input>` hygiene wrapping, and `</untrusted_input` breakout neutralization.
  - Full CRUD API for `/api/v1/prompts` (including wildcard-escaped search, tag normalization, `POST /render`, and `409 PROMPT_IN_USE` protection).
  - Full CRUD API for `/api/v1/playbooks` (safe reorder flush, `GET/POST /{id}/runs`, and immutable Markdown report snapshots).
  - Idempotent Cybersecurity Starter Pack (5 prompts and 2 sequential playbooks linked via deterministic UUIDv5 IDs).
- **Frontend (React 19 + TypeScript + Vite):**
  - Responsive Dark/Light workspace built on custom CSS tokens (`DESIGN V2`), with keyboard navigation, `/` search shortcut, and `prefers-reduced-motion` support.
  - **Prompt Library** with category/favorite filters, live variable readiness (`X/Y variables filled`), hygiene wrapper toggle, safe copy actions, and create/edit/delete modal.
  - **Playbook Builder & Sequential Runner** with step reordering (`↑`/`↓`), automatic `{{previous_output}}` chaining, progress bar, Markdown report view, and persisted Run History (UTC timestamps normalized to local time).
- **Engineering, Testing & Governance:**
  - Apache License 2.0 with `NOTICE`, `SECURITY.md`, `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`, `AGENTS.md`, ADRs, roadmap, and STRIDE threat model.
  - GitHub Actions CI workflow (Ruff, mypy strict, pytest, ESLint, tsc, Vitest, Vite build, runtime `npm audit`, Gitleaks) and Dependabot configuration.
  - Helper script `scripts/dev.sh` to start backend and frontend locally together.

### Known Limitations

- Single-user, local-first scope (`v0.1.0` intentionally has no authentication; bind to `127.0.0.1` only).
- No direct LLM execution yet (planned optional local Ollama integration for `v0.2.0`).
- Nine advisories reported by full `npm audit` live in `devDependencies` only (`vitest`, `jsdom`, `@vitest/coverage-v8`, `glob`, `minimatch`, `tinypool`, `parse5`); runtime dependencies (`npm audit --omit=dev`) reported `0` vulnerabilities. Major dev-tool upgrades are planned in a dedicated post-release PR.
- `starlette.testclient` emits a non-blocking `StarletteDeprecationWarning` regarding `httpx` -> `httpx2`.
