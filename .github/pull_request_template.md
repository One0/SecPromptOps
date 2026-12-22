## Summary

<!-- Explain what this PR changes and why. Keep PRs focused and reviewable. -->

### What changed

-

## Security & Privacy Check

- [ ] No real secrets, tokens, `.env` files, or private incident logs are included.
- [ ] New inputs are validated and local-first boundaries (`127.0.0.1`) are preserved.
- [ ] No dynamic code execution (`eval`, `exec`, Jinja2 on untrusted templates, `shell=True`).

## Verification

- [ ] Backend: `uv run ruff check . && uv run ruff format --check . && uv run mypy src tests && uv run pytest --cov=secpromptops --cov-report=term-missing`
- [ ] Frontend: `npm run lint && npm run typecheck && npm run test:coverage && npm run build`
- [ ] Secret scan: `gitleaks detect --source . --no-git -v`
- [ ] Manual smoke check completed (if UI or API behavior changed)
