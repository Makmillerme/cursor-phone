import { spawn, type ChildProcess } from "node:child_process";
import { randomUUID } from "node:crypto";

type Slot = {
  id: string;
  proc: ChildProcess;
  listeners: Set<(text: string) => void>;
  buffer: string;
};

const globalHub = globalThis as unknown as { cursorPhonePtys?: Map<string, Slot> };

function slots() {
  if (!globalHub.cursorPhonePtys) globalHub.cursorPhonePtys = new Map();
  return globalHub.cursorPhonePtys;
}

export function openPty(rows = 24, cols = 80) {
  const id = randomUUID();
  const proc = spawn("python3", ["/root/cursor-phone/web/pty-host.py"], {
    cwd: "/root",
    env: process.env,
    stdio: ["pipe", "pipe", "ignore", "pipe"],
  });

  const slot: Slot = { id, proc, listeners: new Set(), buffer: "" };
  proc.stdout?.setEncoding("utf8");
  proc.stdout?.on("data", (chunk: string) => {
    slot.buffer = (slot.buffer + chunk).slice(-120_000);
    for (const listener of slot.listeners) listener(chunk);
  });
  proc.on("exit", () => {
    const note = "\r\n[сесію термінала завершено]\r\n";
    for (const listener of slot.listeners) listener(note);
    slots().delete(id);
  });
  const control = proc.stdio[3];
  if (control && "write" in control) control.write(`${rows} ${cols}\n`);
  slots().set(id, slot);
  return id;
}

export function ptyInput(id: string, data: string) {
  const slot = slots().get(id);
  if (!slot) throw new Error("Термінал уже закритий");
  slot.proc.stdin?.write(data);
}

export function ptyResize(id: string, rows: number, cols: number) {
  const slot = slots().get(id);
  const control = slot?.proc.stdio[3];
  if (control && "write" in control) control.write(`${rows} ${cols}\n`);
}

export function ptyClose(id: string) {
  const slot = slots().get(id);
  if (!slot) return;
  slot.proc.kill();
  slots().delete(id);
}

export function subscribePty(
  id: string,
  listener: (text: string) => void,
): { replay: string; unsubscribe: () => void } | null {
  const slot = slots().get(id);
  if (!slot) return null;
  slot.listeners.add(listener);
  return {
    replay: slot.buffer,
    unsubscribe: () => slot.listeners.delete(listener),
  };
}
