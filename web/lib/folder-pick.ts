import { execFile } from "node:child_process";
import { promisify } from "node:util";

import { workspaceSuggestion } from "@/lib/runtime-config";

const execFileAsync = promisify(execFile);

function escapePs(value: string) {
  return value.replaceAll("'", "''");
}

export async function pickFolderNative(start?: string) {
  const initial = (start?.trim() || workspaceSuggestion()).replaceAll("/", "\\");

  if (process.platform === "win32") {
    const script = [
      "Add-Type -AssemblyName System.Windows.Forms | Out-Null",
      "$dialog = New-Object System.Windows.Forms.FolderBrowserDialog",
      "$dialog.Description = 'Обери робочу директорію для Cursor Mobile'",
      `$dialog.SelectedPath = '${escapePs(initial)}'`,
      "$dialog.ShowNewFolderButton = $true",
      "if ($dialog.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) {",
      "  Write-Output $dialog.SelectedPath",
      "}",
    ].join("; ");
    const { stdout } = await execFileAsync(
      "powershell.exe",
      ["-NoProfile", "-STA", "-Command", script],
      { windowsHide: false, timeout: 300_000, maxBuffer: 1024 * 1024 },
    );
    const path = stdout.trim();
    return path || null;
  }

  if (process.platform === "darwin") {
    const script = `POSIX path of (choose folder with prompt "Обери робочу директорію" default location POSIX file "${escapePs(initial)}")`;
    try {
      const { stdout } = await execFileAsync("osascript", ["-e", script], {
        timeout: 300_000,
        maxBuffer: 1024 * 1024,
      });
      return stdout.trim() || null;
    } catch {
      return null;
    }
  }

  try {
    const { stdout } = await execFileAsync(
      "zenity",
      ["--file-selection", "--directory", `--filename=${initial}/`, "--title=Обери робочу директорію"],
      { timeout: 300_000, maxBuffer: 1024 * 1024 },
    );
    return stdout.trim() || null;
  } catch {
    try {
      const { stdout } = await execFileAsync(
        "kdialog",
        ["--getexistingdirectory", initial],
        { timeout: 300_000, maxBuffer: 1024 * 1024 },
      );
      return stdout.trim() || null;
    } catch {
      throw new Error("Немає системного діалогу вибору папки. Вкажи шлях вручну.");
    }
  }
}
