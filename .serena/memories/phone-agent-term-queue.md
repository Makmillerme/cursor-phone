# Agent terminal + stop + queue (2026-12-07)

Decision: do NOT inject agent commands into the user powershell PTY. Agent commands use ACP terminal/create and show as separate GUI tabs titled cursor. terminal/release no longer ptyClose — tabs stay so the user can see hello-world output. PhoneShell EventSource /api/pty?watch=1 switches to Terminal on a new agent PTY.

Stop: session/cancel (JSON-RPC notification), AgentSession.interrupt/finishPrompt, POST /api/chat/cancel, fetch AbortController. Composer shows Square stop while busy.

Queue: send while busy appends QueuedPrompt on the thread. Chips above composer with Зараз (interrupt current then run that item) and remove. Stop does not drain the queue. Natural completion FIFO-drains.

Session rule asks the agent to use ACP client terminals, not a hidden internal shell.