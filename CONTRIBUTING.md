# Contributing to SecPromptOps

Thank you for helping improve **SecPromptOps**. Contributions from beginners,
students, and experienced engineers are welcome.

## Code of Conduct

Please read [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) before opening issues or pull requests.

## Local Development Setup

Requirements:

- Python 3.12+ and [`uv`](https://docs.astral.sh/uv/)
- Node.js 22+ and `npm`

### Backend (`127.0.0.1:8000`)

```bash
cd backend
uv sync
uv run uvicorn secpromptops.main:app --host 127.0.0.1 --port 8000 --reload
