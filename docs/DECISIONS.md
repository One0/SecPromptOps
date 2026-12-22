# Architecture Decision Records (ADRs)

## ADR-001: SQLite with Enforced Foreign Keys for `v0.1.0`

- **Status:** Accepted
- **Decision:** Use local SQLite via SQLAlchemy 2.0 with `PRAGMA foreign_keys=ON` registered on every connection event.
- **Rationale:** Zero infrastructure setup lets reviewers and users launch the app in minutes without Docker or external database servers. Switching to PostgreSQL later requires only changing `DATABASE_URL` and adding migrations.

## ADR-002: Custom Single-Pass Regex Template Engine Instead of Jinja2

- **Status:** Accepted
- **Decision:** Parse and substitute `{{variable_name}}` placeholders using a single-pass regex in `template_engine.py` (and mirror it in `src/domain/templateEngine.ts`).
- **Rationale:** Removes Server-Side Template Injection (SSTI) and second-order expansion risk by design, avoids an extra runtime dependency, and gives zero-latency live previews in the browser.

## ADR-003: React + Vite SPA Instead of Next.js

- **Status:** Accepted
- **Decision:** Build the frontend as a lightweight React 19 + TypeScript SPA served by Vite.
- **Rationale:** SecPromptOps is a local operational tool with no SSR or SEO requirements. Fewer moving parts improve contributor onboarding and keep the build fast.

## ADR-004: No Authentication in `v0.1.0`, Mitigated by Loopback Binding

- **Status:** Accepted
- **Decision:** Defer user accounts/RBAC and enforce `127.0.0.1` binding plus restrictive CORS.
- **Rationale:** Follows YAGNI for a single-user local-first MVP. Clearly documented as a trust boundary in `SECURITY.md` and `docs/THREAT_MODEL.md`.

## ADR-005: Custom CSS Design Tokens Instead of Tailwind CSS

- **Status:** Accepted
- **Decision:** Port the approved DESIGN V2 token system directly into `styles/tokens.css` and `styles/app.css`.
- **Rationale:** Avoids extra build plugins and npm supply-chain surface while preserving 1:1 visual fidelity across Dark and Light modes.
