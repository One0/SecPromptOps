# Threat Model — SecPromptOps (`v0.1.0`)

## Scope & Trust Boundaries

1. **Local Browser (`127.0.0.1:5173`)** <-> **FastAPI Backend (`127.0.0.1:8000`)** <-> **SQLite (`backend/data/secpromptops.db`)**.
2. **Untrusted Data Input:** Users routinely paste hostile email headers, phishing bodies, raw server logs, or vulnerable code snippets into `{{variable}}` fields.
3. **External LLM Boundary:** Users manually copy rendered prompts into their chosen LLM tool. SecPromptOps `v0.1.0` makes no outbound network calls to LLM providers.

## STRIDE Analysis

| Category | Scenario / Vector | Current Mitigation in `v0.1.0` | Residual Risk / Follow-Up |
|---|---|---|---|
| **Spoofing** | Remote attacker on LAN/Wi-Fi calls API without login | Backend binds to `127.0.0.1` by default, strict CORS allowlist (no wildcard `*`, `allow_credentials=False`), warning logged if `host=0.0.0.0` | No multi-user auth; users must not expose port `8000` publicly |
| **Tampering** | Server/Client Template Injection (`{{7*7}}`, `{{obj.__class__}}`), mass assignment, or SQL wildcard abuse | Single-pass regex limited to `[a-zA-Z0-9_]{1,64}` (no Jinja2/`eval`), Pydantic `extra="forbid"`, parameterized SQLAlchemy queries + `LIKE` escaping (`%`, `_`, `\`) | Low within local scope |
| **Tampering** | Deleting a prompt breaks an active playbook | SQLite `PRAGMA foreign_keys=ON` on every connection + `ON DELETE RESTRICT` mapped to `409 PROMPT_IN_USE` | Handled cleanly |
| **Repudiation** | Historical run reports silently change after editing a playbook | `playbook_runs.markdown_report` stores an immutable snapshot at run completion | No cryptographic audit signatures (out of scope for local MVP) |
| **Information Disclosure** | Sensitive incident logs printed to terminal logs or leaked in HTTP 500 stack traces | Request bodies/variables are not logged; global exception handler returns generic `INTERNAL_ERROR` JSON; `Cache-Control: no-store` | Local SQLite file is unencrypted at rest (rely on OS disk encryption such as FileVault) |
| **Information Disclosure** | Stored/reflected XSS when viewing hostile email content | React renders all prompt/log text as plain text nodes (no `dangerouslySetInnerHTML`); baseline `X-Content-Type-Options: nosniff` and `X-Frame-Options: DENY` | Keep future Markdown rendering strictly escaped or plain text |
| **Denial of Service** | Huge pasted log exhausts memory | Pydantic & template engine enforce length caps (`20,000` chars template, `50,000` chars per variable/output, `20` steps max, `50` render vars max) | Single-user local workload |
| **Elevation / Injection** | Indirect prompt injection via pasted email/log breaking out of delimiter tags | Optional `<untrusted_input name="...">` wrapping + targeted neutralization of `</untrusted_input` | Defense-in-depth aid only; external LLMs remain susceptible to prompt injection |
| **Supply Chain** | Malicious or vulnerable npm/Python dependencies or leaked secrets | Lockfiles (`package-lock.json`, `uv.lock`), `gitleaks`, Ruff Bandit rules (`S`), Dependabot, `npm audit --omit=dev` gate in CI, `esbuild` postinstall script kept blocked | 9 `devDependencies` advisories tracked for a dedicated major-upgrade PR post-`v0.1.0`
