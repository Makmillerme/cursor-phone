# Cursor CLI on phone (Termux/Ubuntu) — connect from PC

## User setup
- Smartphone: Termux + Ubuntu shell + Cursor Agent CLI installed
- Question (2026-12-07): can PC connect to that CLI instance?

## Answer summary
Yes, indirectly — Cursor CLI is not a listen-for-IDE server by default.

### Practical options
1. **SSH shell**: run `sshd` on phone (Termux or Ubuntu), SSH from PC, run `agent` in `tmux`.
2. **My Machines / worker** (best remote-control UX): on phone `agent login` then `agent worker start --name phone`; from PC use Agents UI / cursor.com/agents and pick that machine. Outbound-only; needs Cloud Agents–capable plan.
3. **Remote-SSH IDE**: Cursor desktop Remote-SSH into phone — fragile on Android/proot; prefer only if real Linux userspace + stable SSH.

### Phone caveats
- Reachability: LAN IP or Tailscale/VPN (CGNAT).
- Keep alive: tmux + battery optimization off / wake lock.
- proot Ubuntu may break some native binaries; prefer glibc aarch64 Linux env.
