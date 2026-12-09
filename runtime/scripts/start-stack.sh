#!/usr/bin/env bash
# Start Next GUI bound to loopback inside the Ubuntu runtime.
set -euo pipefail

ROOT="${CURSOR_MOBILE_ROOT:-${CURSOR_PHONE_ROOT:-$(cd "$(dirname "$0")/../.." && pwd)}}"
WEB="${CURSOR_MOBILE_WEB:-${CURSOR_PHONE_WEB:-$ROOT/web}}"
STATE="${CURSOR_MOBILE_STATE:-${CURSOR_PHONE_STATE:-$HOME/.cursor-mobile}}"
HOST="${CURSOR_MOBILE_HOST:-${CURSOR_PHONE_HOST:-127.0.0.1}}"
PORT="${CURSOR_MOBILE_PORT:-${CURSOR_PHONE_PORT:-3000}}"
AGENT="${CURSOR_AGENT_BIN:-$HOME/.local/bin/agent}"

mkdir -p "$STATE"
chmod 700 "$STATE" 2>/dev/null || true

export CURSOR_MOBILE_ROOT="$ROOT"
export CURSOR_MOBILE_WEB="$WEB"
export CURSOR_MOBILE_STATE="$STATE"
export CURSOR_AGENT_BIN="$AGENT"
export PATH="$HOME/.local/bin:$PATH"

if [[ ! -d $WEB/node_modules ]]; then
  (cd "$WEB" && NPM_CONFIG_CACHE="${NPM_CONFIG_CACHE:-$HOME/.npm-cache}" npm install)
fi

if [[ ! -f $WEB/.next/BUILD_ID ]]; then
  (cd "$WEB" && NPM_CONFIG_CACHE="${NPM_CONFIG_CACHE:-$HOME/.npm-cache}" npm run build)
fi

cd "$WEB"
exec ./node_modules/.bin/next start --hostname "$HOST" --port "$PORT"
