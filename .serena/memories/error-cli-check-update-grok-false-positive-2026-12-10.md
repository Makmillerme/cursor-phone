# ERROR: check-update false positive (Grok agent vs Cursor build)

## Symptom
POST `/api/setup` `{action:"check-update"}` → `available: true` even when installed Cursor build equals published latest.

## Cause
`agentBin` → `/root/.local/bin/agent` = Grok agent-host. `agent --version` has no `YYYY.MM.DD-hash`. `parseBuild` fails → `current` stays grok string; `latest` from cursor.com/install is Cursor build → always `available`.

## Impact
Launcher «Перевірити оновлення» / «Оновити CLI» може пропонувати зайвий update; `tryAgentUpdate` крутить `agent update` на Grok channel.

## Fix ideas
1. Prefer `~/.local/share/cursor-agent/versions/*/cursor-agent --version` when PATH agent is Grok/unified.
2. Or require `parseBuild(current)` before `available`; else use `agent about --format json` / channel-aware logic.
3. Document `cursor-agent update --channel cursor` for switching back from grok.
