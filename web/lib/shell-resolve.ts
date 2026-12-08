import { existsSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";

export type ResolvedShell = {
  file: string;
  args: string[];
  label: string;
};

function env(name: string) {
  const value = process.env[name]?.trim();
  return value ? value : null;
}

function which(command: string) {
  const pathEnv = process.env.PATH ?? process.env.Path ?? "";
  const parts = pathEnv.split(path.delimiter).filter(Boolean);
  const exts =
    process.platform === "win32"
      ? (process.env.PATHEXT ?? ".EXE;.CMD;.BAT;.COM").split(";").filter(Boolean)
      : [""];
  for (const dir of parts) {
    for (const ext of exts) {
      const candidate = path.join(dir, ext ? `${command}${ext}` : command);
      if (existsSync(candidate)) return candidate;
    }
  }
  return null;
}

function isExecutable(file: string) {
  if (!file) return false;
  if (existsSync(file)) return true;
  if (process.platform === "win32" && !path.extname(file)) {
    return [".exe", ".cmd", ".bat"].some((ext) => existsSync(`${file}${ext}`));
  }
  return false;
}

function withExe(file: string) {
  if (process.platform === "win32" && !path.extname(file) && existsSync(`${file}.exe`)) {
    return `${file}.exe`;
  }
  return file;
}

function winCandidates(): ResolvedShell[] {
  const systemRoot = process.env.SystemRoot || "C:\\Windows";
  const programFiles = process.env.ProgramFiles || "C:\\Program Files";
  const local = process.env.LOCALAPPDATA || "";
  const pwsh =
    which("pwsh") ||
    [path.join(programFiles, "PowerShell", "7", "pwsh.exe"), path.join(local, "Microsoft", "WindowsApps", "pwsh.exe")].find(
      (file) => existsSync(file),
    ) ||
    null;
  const powershell =
    which("powershell") || path.join(systemRoot, "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
  const cmd = which("cmd") || path.join(systemRoot, "System32", "cmd.exe");
  return [
    ...(pwsh ? [{ file: pwsh, args: ["-NoLogo"], label: "pwsh" }] : []),
    { file: powershell, args: ["-NoLogo"], label: "powershell" },
    { file: cmd, args: [], label: "cmd" },
  ];
}

function unixCandidates(): ResolvedShell[] {
  const shellEnv = env("SHELL");
  const list: ResolvedShell[] = [];
  if (shellEnv) {
    list.push({ file: shellEnv, args: ["-l"], label: path.basename(shellEnv) });
  }
  for (const name of ["bash", "zsh", "fish", "sh"]) {
    const file = which(name) || [`/bin/${name}`, `/usr/bin/${name}`].find((candidate) => existsSync(candidate));
    if (!file) continue;
    list.push({
      file,
      args: name === "sh" ? [] : ["-l"],
      label: name,
    });
  }
  return list;
}

/** Resolve the interactive shell for the current OS / Cursor runtime. */
export function resolveShell(): ResolvedShell {
  const override = env("CURSOR_PHONE_SHELL");
  if (override) {
    const file = withExe(override);
    if (!isExecutable(file)) {
      throw new Error(`CURSOR_PHONE_SHELL не знайдено: ${override}`);
    }
    return {
      file,
      args: process.platform === "win32" ? [] : ["-l"],
      label: path.basename(file),
    };
  }

  const candidates = process.platform === "win32" ? winCandidates() : unixCandidates();
  for (const candidate of candidates) {
    const file = withExe(candidate.file);
    if (isExecutable(file)) return { ...candidate, file };
  }

  throw new Error(
    process.platform === "win32"
      ? "Не знайдено PowerShell або cmd. Вкажи CURSOR_PHONE_SHELL."
      : "Не знайдено bash/zsh. Вкажи CURSOR_PHONE_SHELL або SHELL.",
  );
}

/** Best-effort python for legacy pty-host.py on Unix. */
export function resolvePython(): string {
  const override = env("CURSOR_PHONE_PYTHON");
  if (override) return override;
  for (const name of ["python3", "python", "py"]) {
    const found = which(name);
    if (found) return found;
  }
  const fallback = process.platform === "win32" ? "C:\\python\\python.exe" : "/usr/bin/python3";
  if (existsSync(fallback)) return fallback;
  throw new Error("Не знайдено Python. Вкажи CURSOR_PHONE_PYTHON.");
}

export function defaultTerminalCwd() {
  return env("HOME") || homedir();
}
