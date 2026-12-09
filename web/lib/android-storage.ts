import { existsSync, accessSync, constants } from "node:fs";
import { spawn } from "node:child_process";
import os from "node:os";
import path from "node:path";

const TERMUX_SETUP = "/data/data/com.termux/files/usr/bin/termux-setup-storage";

function readableDir(dir: string) {
  try {
    if (!existsSync(dir)) return false;
    accessSync(dir, constants.R_OK);
    return true;
  } catch {
    return false;
  }
}

export function storageStatus() {
  const home = os.homedir() || "/root";
  const sdcard = readableDir("/sdcard");
  const download = readableDir("/sdcard/Download");
  const storage = readableDir("/storage/emulated/0");
  return {
    home,
    sdcard,
    download,
    storage,
    termuxSetup: existsSync(TERMUX_SETUP),
    ready: true,
    sharedStorage: sdcard || storage,
  };
}

export function runTermuxSetupStorage() {
  return new Promise<{ ok: boolean; message: string }>((resolve) => {
    if (!existsSync(TERMUX_SETUP)) {
      resolve({
        ok: false,
        message:
          "Немає termux-setup-storage. У голому Termux виконай: termux-setup-storage, прийми дозвіл, потім знову зайди в Ubuntu (proot-distro login ubuntu).",
      });
      return;
    }
    const child = spawn(TERMUX_SETUP, [], {
      stdio: "ignore",
      detached: true,
      env: process.env,
    });
    child.on("error", (error) => {
      resolve({ ok: false, message: error.message });
    });
    child.unref();
    resolve({
      ok: true,
      message:
        "Запитано Android-доступ. Підтверди дозвіл у системному вікні Termux. Якщо /sdcard ще не видно — закрий Ubuntu і зайди знову: proot-distro login ubuntu.",
    });
  });
}

export function preferredBrowseStart() {
  const status = storageStatus();
  if (status.download) return "/sdcard/Download";
  return path.resolve("/root/Project");
}
