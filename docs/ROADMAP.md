# Product Roadmap

## `v0.1.0` — MVP Public Release (Current)

- Categorized Prompt Library with safe `{{variable}}` rendering and `<untrusted_input>` hygiene toggle.
- Playbook Builder & Sequential Runner with automatic `{{previous_output}}` chaining.
- SQLite-backed Run History with immutable Markdown reports.
- Starter Pack (5 prompts, 2 sequential playbooks).
- Automated CI (lint, strict types, coverage gates, runtime audit, Gitleaks).

## `v0.2.0` — Local AI & Portability (Planned)

- Optional local **Ollama** execution (`127.0.0.1:11434`) directly inside Playbook Runner steps with explicit timeouts and graceful offline fallback.
- Schema-validated YAML/JSON import & export for sharing prompt/playbook packs via Pull Requests.
- Pre-copy secret/IP detection warning banner before pasting sanitized logs into external LLMs.
- Dedicated `devDependencies` upgrade PR addressing `vitest`/`jsdom`/`eslint` major releases.
- Consolidate duplicate clipboard fallback helper (`src/domain/clipboard.ts`) and expand `PlaybookModal` function coverage.

## `v1.0.0` — Stable Release (Planned)

- Prompt revision history and side-by-side diffs.
- Typed variable inputs (`text`, multiline `code/log`, `select` enum).
- Playwright end-to-end test suite integrated into CI.
- Formal Alembic database migration setup for seamless upgrades.

## Future Exploration (Post-`v1.0.0`)

- Optional allowlisted Python script steps (manifest-driven, zero `shell=True`, strict timeout/resource caps) feeding sanitized stdout into sequential prompt steps.
- Companion CLI tool reusing the backend domain services.
