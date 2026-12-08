# ACP / CLI parity gaps (audit 2026-12-08)

Baseline that EXISTS: `agent acp` host (`web/lib/acp-host.ts`), session pool (`agent-session.ts`), chat SSE (`chat-model.tsx` + `/api/chat`), modes incl. plan/ask, slash catalog+composer, file attach (not @), MCP CRUD settings (no OAuth login), plan tab = dashboard link, CLI version/email in Settings→App, auto-allow `session/request_permission` via yoloMode, tool rows without diffs, generic code editor.

MISSING (plug-in points):
1. cursor/ask_question — dispatchClient + chat-model pending UI + chat-screen Dialog
2. cursor/create_plan — dispatchClient + plan sheet UI + hostRespond
3. cursor/update_todos — handleUpdate notify → ChatEvent todos → assistant-message panel
4. cursor/task — handleUpdate notify → subagent task panel
5. cursor/generate_image — handleUpdate → image bubble in chat
6. Permissions UI — replace auto-allow in dispatchClient; settings for permissions.json; toggle yoloMode in sessionParams
7. Rules/Commands editors — Settings customize + APIs over .cursor/rules & commands (slash-catalog already reads)
8. MCP login — settings-mcp + agent mcp login / OAuth; list-tools parity
9. Usage/about — settings plan tab beyond link; agent about/status already partially in agent-cli
10. Cloud handoff & — composer send path prepend & → cursor.com/agents
11. Worktrees — sessionParams / session/new --worktree; settings
12. Sandbox — settings + agent sandbox subcommands; session meta
13. Diff review — readTool keep content diffs → ChatStep → assistant-message / editor-screen

Source of truth for CLI side: memory cursor-cli-research.