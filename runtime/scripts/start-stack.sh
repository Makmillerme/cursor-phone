#!/usr/bin/env bash
# Start Next GUI bound to loopback inside the Ubuntu runtime.
set -euo pipefail

ROOT="${CURSOR_PHONE_ROOT:-$(cd "$(dirname "$0")/../.." && pwd)}"
WEB="${CURSOR_PHONE_WEB:-$ROOT/web}"
STATE="${CURSOR_PHONE_STATE:-$HOME/.cursor-phone}"
HOST="${CURSOR_PHONE_HOST:-127.0.0.1}"
PORT="${CURSOR_PHONE_PORT:-3000}"

mkdir -p "$STATE"
chmod 700 "$STATE" 2>/dev/null || true

export CURSOR_PHONE_ROOT="$ROOT"
export CURSOR_PHONE_WEB="$WEB"
export CURSOR_PHONE_STATE="$STATE"
export CURSOR_PHONE_WORKSPACE="${CURSOR_PHONE_WORKSPACE:-$HOME}"
export PATH="$HOME/.local/bin:$PATH"

if [[ ! -d $WEB/node_modules ]]; then
  (cd "$WEB" && npm install)
fi

if [[ ! -f $WEB/.next/BUILD_ID ]]; then
  (cd "$WEB" && npm run build)
fi

cd "$WEB"
exec ./node_modules/.bin/next start --hostname "$HOST" --port "$PORT"
