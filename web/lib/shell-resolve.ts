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

/** Force UTF-8 so ConPTY + node-pty do not mojibake prompts on uk-UA (CP1251/866). */
function winUtf8Bootstrap() {
  return [
    "[Console]::InputEncoding = [System.Text.UTF8Encoding]::new($false)",
    "[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)",
    "$OutputEncoding = [Console]::OutputEncoding",
    "try { chcp 65001 | Out-Null } catch {}",
  ].join("; ");
}

function winPsArgs() {
  return ["-NoLogo", "-NoExit", "-Command", winUtf8Bootstrap()];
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
    ...(pwsh ? [{ file: pwsh, args: winPsArgs(), label: "pwsh" }] : []),
    { file: powershell, args: winPsArgs(), label: "powershell" },
    { file: cmd, args: ["/d", "/k", "chcp 65001 >nul"], label: "cmd" },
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
  const override = env("CURSOR_MOBILE_SHELL") ?? env("CURSOR_PHONE_SHELL");
  if (override) {
    const file = withExe(override);
    if (!isExecutable(file)) {
      throw new Error(`CURSOR_MOBILE_SHELL не знайдено: ${override}`);
    }
    const isPs = /powershell|pwsh/i.test(path.basename(file));
    const isCmd = /cmd(\.exe)?$/i.test(path.basename(file));
    return {
      file,
      args:
        process.platform === "win32"
          ? isPs
            ? winPsArgs()
            : isCmd
              ? ["/d", "/k", "chcp 65001 >nul"]
              : []
          : ["-l"],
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
      ? "Не знайдено PowerShell або cmd. Вкажи CURSOR_MOBILE_SHELL."
      : "Не знайдено bash/zsh. Вкажи CURSOR_MOBILE_SHELL або SHELL.",
  );
}

/** Best-effort python for legacy pty-host.py on Unix. */
export function resolvePython(): string {
  const override = env("CURSOR_MOBILE_PYTHON") ?? env("CURSOR_PHONE_PYTHON");
  if (override) return override;
  for (const name of ["python3", "python", "py"]) {
    const found = which(name);
    if (found) return found;
  }
  const fallback = process.platform === "win32" ? "C:\\python\\python.exe" : "/usr/bin/python3";
  if (existsSync(fallback)) return fallback;
  throw new Error("Не знайдено Python. Вкажи CURSOR_MOBILE_PYTHON.");
}

export function defaultTerminalCwd() {
  return env("HOME") || homedir();
}
