import { spawn } from "node:child_process";

import type { SshTarget } from "@/lib/workspace-target";

export function sshArgs(target: SshTarget, remoteCommand?: string, tty = false) {
  const args = [
    tty ? "-tt" : "-T",
    "-p",
    String(target.port),
    "-o",
    "BatchMode=yes",
    "-o",
    "StrictHostKeyChecking=accept-new",
    "-o",
    "ConnectTimeout=15",
  ];
  if (target.identity) {
    args.push("-i", target.identity);
  }
  args.push(`${target.user}@${target.host}`);
  if (remoteCommand) args.push(remoteCommand);
  return args;
}

export function shellQuote(value: string) {
  return `'${value.replaceAll("'", `'\"'\"'`)}'`;
}

export function remoteCdCommand(cwd: string, command: string) {
  return `cd ${shellQuote(cwd)} && ${command}`;
}

export function runSsh(target: SshTarget, remoteCommand: string, options?: { timeoutMs?: number }) {
  return new Promise<{ code: number; stdout: string; stderr: string }>((resolve, reject) => {
    const child = spawn("ssh", sshArgs(target, remoteCommand, false), {
      windowsHide: true,
      shell: false,
    });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error("SSH timeout"));
    }, options?.timeoutMs ?? 60_000);
    child.stdout.on("data", (chunk: Buffer) => {
      stdout += chunk.toString("utf8");
    });
    child.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString("utf8");
    });
    child.on("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ code: code ?? 1, stdout, stderr });
    });
  });
}

export async function probeSsh(target: SshTarget) {
  const result = await runSsh(target, remoteCdCommand(target.cwd, "pwd && (command -v agent || true)"), {
    timeoutMs: 30_000,
  });
  if (result.code !== 0) {
    throw new Error((result.stderr || result.stdout || "SSH не підключився").trim().slice(0, 400));
  }
  const lines = result.stdout
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const pwd = lines[0] || target.cwd;
  const agentPath = lines.find((line) => line.includes("agent") && line.startsWith("/")) || null;
  let auth: { loggedIn: boolean; email: string | null; raw: string } = {
    loggedIn: false,
    email: null,
    raw: "",
  };
  if (agentPath || /agent/.test(result.stdout)) {
    const status = await runSsh(target, remoteCdCommand(target.cwd, "agent status"), { timeoutMs: 30_000 });
    const raw = `${status.stdout}\n${status.stderr}`.trim();
    const match = raw.match(/logged in as\s+(\S+)/i);
    auth = {
      loggedIn: /logged in as/i.test(raw) && Boolean(match?.[1]),
      email: match?.[1] ?? null,
      raw,
    };
  }
  return {
    pwd,
    agentInstalled: Boolean(agentPath) || /\n\/.+\bagent\b/.test(`\n${result.stdout}`),
    auth,
    raw: result.stdout.trim(),
  };
}
