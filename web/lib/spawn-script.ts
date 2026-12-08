import { spawn, type ChildProcess, type SpawnOptions } from "node:child_process";

function quoteCmd(arg: string) {
  if (!/[ \t"&<>^|()%!]/u.test(arg)) return arg;
  return `"${arg.replace(/"/g, '""')}"`;
}

/** Spawn a binary or Windows .cmd/.bat/.ps1 without `shell: true` (avoids DEP0190). */
export function spawnScript(file: string, args: string[], options: SpawnOptions = {}): ChildProcess {
  const rest = { ...options, shell: false };
  if (process.platform !== "win32" || !/\.(cmd|bat|ps1)$/i.test(file)) {
    return spawn(file, args, rest);
  }
  if (/\.ps1$/i.test(file)) {
    return spawn(
      "powershell.exe",
      ["-NoLogo", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", file, ...args],
      rest,
    );
  }
  const comspec = process.env.ComSpec || "cmd.exe";
  const line = [quoteCmd(file), ...args.map(quoteCmd)].join(" ");
  return spawn(comspec, ["/d", "/s", "/c", line], rest);
}
