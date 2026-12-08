# Phone UX pass 1
- model-catalog: fallback to `agent --list-models` when ~/.cursor/models_cache.json missing (needs login). runAgent exported from agent-cli. Chat catalog fetch retries 3x.
- settings-sheet: fixed layout (h-[85dvh] flex-col), own /api/catalog fetch for Models tab, Integrations tab (GitHub PAT -> lib/integrations.ts, /api/integrations, env GH_TOKEN passed to local ACP spawn).
- modes: Agent/Plan/Debug/Multitask/Ask; debug/multitask are virtual (ACP agent mode + prompt prefix) in agent-session.ts VIRTUAL_HINTS.
- auto thread: PhoneShell autoNew -> ChatProvider autoNew creates thread + loadOptions on folder open from launcher.
- terminal tabs titled by pty process name (pty-hub displayTitle + 1.5s watcher).
- files: POST /api/files {op: create-file|create-dir|rename,path,name}; mutateWorkspace (local) / mutateRemote (ssh); file-sheet inline editor.
- threads: host chats filtered by active folder (meta cwd/workspacePath/workspace).
- Note: agent CLI currently logged out locally; models list not verified live.