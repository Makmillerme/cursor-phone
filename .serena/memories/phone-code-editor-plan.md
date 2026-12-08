# Code editor placement (planning 2026-12-08)

User asked where to put a convenient file editor. Official shadcn has **no** Monaco/CodeMirror — only `@shadcn/textarea`. Files API can `preview`/read, mutate create/rename, **no content save** yet.

Recommend: keep 3 tabs (Chat/Terminal/Browser). FileSheet stays explorer. Tap file → full-shell `EditorScreen` pane (hidden 4th workspace, not in tablist). Back to previous tab. Do not bury Browser (ACP `open_page`). Do not 4 text tabs (~400px). CodeMirror 6 in Button/ScrollArea chrome, not Monaco.

Await user confirm on placement + engine.
