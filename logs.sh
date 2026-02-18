#!/usr/bin/env sh
set -eu

SCRIPT_DIR="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"
cd "$SCRIPT_DIR"

SERVICE="${1:-}"

if [ -n "${SERVICE}" ]; then
  docker compose --env-file .env logs -f "${SERVICE}"
else
  docker compose --env-file .env logs -f --tail=200
fi
