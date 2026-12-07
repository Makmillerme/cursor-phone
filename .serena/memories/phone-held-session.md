# Held session and in-app browser (2026-12-07)

The phone autoloads the newest thread. That thread was the TUI session 671054ea, already held by grok -c pid 22613 in active_sessions.json. session/load and session/resume failed with held_by_other_process, and the phone showed Invalid request for every send in that chat, with or without a photo. A new session through the same API succeeds.

grok-session.ts now skips load when another live pid holds the id. If load or resume still returns that hold or Invalid request, it opens session/new, marks the session event forked, and the chat screen moves the draft to the new id with a toast. The TUI keeps its session. Verified: a send to 671054ea returned forked session 373c0f2f and the text pong. Page pid 31487.

Chromium cannot be embedded. The page already runs in the phone browser, and this proot has no display. The in-app browser stays a frame proxy. DuckDuckGo HTML is the search page that proxy can render. The search field and tabs stay.
