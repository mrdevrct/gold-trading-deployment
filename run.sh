#!/usr/bin/env sh
set -eu

SCRIPT_DIR="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"
cd "$SCRIPT_DIR"

if ! command -v docker >/dev/null 2>&1; then
  echo "ERROR: docker is not installed."
  exit 1
fi

if ! docker compose version >/dev/null 2>&1; then
  echo "ERROR: docker compose plugin is not available."
  exit 1
fi

if [ ! -f ".env" ]; then
  cp docker.env.example .env
  echo "INFO: .env was not found. Created from docker.env.example."
  echo "INFO: continuing with current .env values."
fi

echo "INFO: starting build and deployment..."
docker compose --env-file .env up -d --build

echo "INFO: service status"
docker compose --env-file .env ps

echo "INFO: deployment completed"
