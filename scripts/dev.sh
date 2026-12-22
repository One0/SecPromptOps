#!/usr/bin/env bash
# Convenience script to start the local FastAPI backend and Vite frontend together.
# Usage (from repository root): ./scripts/dev.sh

set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

if ! command -v uv >/dev/null 2>&1; then
  echo "Error: 'uv' is required. Install it from https://docs.astral.sh/uv/" >&2
  exit 1
fi

if ! command -v npm >/dev/null 2>&1; then
  echo "Error: 'npm' (Node.js 22+) is required." >&2
  exit 1
fi

# Clean up both background processes cleanly on Ctrl+C or exit.
BACKEND_PID=""
cleanup() {
  if [[ -n "${BACKEND_PID}" ]] && kill -0 "${BACKEND_PID}" 2>/dev/null; then
    kill "${BACKEND_PID}" 2>/dev/null || true
    wait "${BACKEND_PID}" 2>/dev/null || true
  fi
}
trap cleanup EXIT INT TERM

echo "Starting SecPromptOps backend on http://127.0.0.1:8000 ..."
(
  cd "${ROOT_DIR}/backend"
  exec uv run uvicorn secpromptops.main:app --host 127.0.0.1 --port 8000 --reload
) &
BACKEND_PID=$!

echo "Starting SecPromptOps frontend on http://127.0.0.1:5173 ..."
cd "${ROOT_DIR}/frontend"
exec npm run dev
