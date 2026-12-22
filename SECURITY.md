# Security Policy

## Scope and Trust Boundary (`v0.1.0`)

SecPromptOps is built strictly as a **single-user, local-first tool**:

- The FastAPI backend defaults to `127.0.0.1:8000` and the Vite dev server binds to
  `127.0.0.1:5173`. Do **not** expose either port directly to the public internet or
  untrusted networks, because `v0.1.0` intentionally omits multi-user authentication.
- Prompt variable contents are never logged by the backend to reduce accidental leakage
  of sensitive incident artifacts or proprietary source code.
- Delimiter tags (`<untrusted_input>`) and closing-tag neutralization are defense-in-depth
  prompt hygiene measures, **not** a complete guarantee against prompt injection in external LLMs.
- See [docs/THREAT_MODEL.md](docs/THREAT_MODEL.md) for the component-level STRIDE review.

## Supported Versions

| Version | Supported |
|---|---|
| `0.1.x` | Yes |
| `< 0.1.0` | No |

## Reporting a Vulnerability

Please **do not** open a public GitHub issue for security vulnerabilities.
Use GitHub's **Private Vulnerability Reporting** feature in the repository's
**Security** tab so we can triage, reproduce, and patch issues privately.

Please include:

- A brief description of the vulnerability and potential impact.
- Minimal reproduction steps or a sanitized proof of concept.
- Affected files, endpoints, or configuration options, if known.
