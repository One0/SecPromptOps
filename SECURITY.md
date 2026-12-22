# Security Policy

## Scope and Trust Boundary (`v0.0.x` / planned `v0.1.0`)

SecPromptOps is designed strictly as a **single-user, local-first desktop/web tool**:

- The backend binds to `127.0.0.1` (loopback) by default. Do **not** expose it
  directly to the public internet or untrusted LANs, because `v0.1.0` intentionally
  omits multi-user authentication.
- Prompt variable contents are never logged by the backend to avoid leaking
  sensitive incident data or source code into terminal logs.
- Delimiter tags (`<untrusted_input>`) are a defense-in-depth prompt hygiene aid,
  not a complete protection against prompt injection inside external LLMs.

## Supported Versions

Only the latest commit on `main` (and future tagged releases) receives security fixes.

## Reporting a Vulnerability

Please **do not** open a public GitHub issue for security vulnerabilities.
Use GitHub's **Private Vulnerability Reporting** feature in the repository's
**Security** tab so we can triage, reproduce, and patch issues privately.

Please include:

- A short description of the issue and potential impact.
- Minimal reproduction steps or a proof of concept.
- Affected files or endpoints, if known.