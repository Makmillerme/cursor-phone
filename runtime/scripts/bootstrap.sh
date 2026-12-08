#!/usr/bin/env bash
# Bootstrap Ubuntu 26.04 userspace for Cursor Phone (proot / WSL / APK runtime).
set -euo pipefail

export DEBIAN_FRONTEND=noninteractive

apt-get update
apt-get install -y --no-install-recommends \
  bash curl ca-certificates python3 git tmux \
  nodejs npm

if ! command -v agent >/dev/null 2>&1; then
  curl https://cursor.com/install -fsS | bash
fi

# Ensure user-local bin is on PATH for non-login shells.
PROFILE_SNIPPET='export PATH="$HOME/.local/bin:$PATH"'
if [[ -f $HOME/.bashrc ]] && ! grep -q '.local/bin' "$HOME/.bashrc"; then
  printf '\n%s\n' "$PROFILE_SNIPPET" >>"$HOME/.bashrc"
fi

echo "bootstrap ok: $(agent --version 2>/dev/null || echo 'agent missing — reopen shell / check PATH')"
