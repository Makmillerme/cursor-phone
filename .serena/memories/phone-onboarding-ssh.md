# Onboarding, launcher, SSH (2026-12-07)

## Boot flow
1. `/api/setup` — CLI installed + `setup.json` container ack + `agent status` login → ready
2. SetupWizard UI if not ready
3. ProjectLauncher: Open / Clone / SSH
4. PhoneShell workspace phase with ChatProvider

## Workspace target
`active-workspace.json`: `{kind:local,path}` or `{kind:ssh,user,host,port,identity,cwd}`
- Local: previous agent/pty/files behavior
- SSH: `agent acp` over `ssh -T`, remote fs via python over SSH, user/agent PTYs via ssh

## Key files
- `web/lib/workspace-target.ts`, `agent-cli.ts`, `setup-state.ts`, `ssh.ts`, `remote-fs.ts`
- `web/components/setup-wizard.tsx`, `project-launcher.tsx`, `settings-sheet.tsx`
- Thread sheet footer white Settings button
- Terminal `+` uses pendingIds so SSE cannot drop new tabs

## Note
Linux container install deferred to Android; wizard only acknowledges the step.