import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

import { requireWorkspace } from "@/lib/runtime-config";

export type PromptFile = {
  name: string;
  mimeType: string;
  data: string;
};

export type SavedPromptFile = {
  name: string;
  mimeType: string;
  path: string;
  uri: string;
};

function safeName(name: string) {
  const base = path.basename(name.replace(/\\/g, "/")).replace(/[<>:"|?*\u0000-\u001f]/g, "_");
  const trimmed = base.trim().slice(0, 160);
  return trimmed || "file";
}

export function savePromptFiles(files: PromptFile[]): SavedPromptFile[] {
  if (files.length === 0) return [];
  const dir = path.join(requireWorkspace(), ".cursor-mobile-uploads");
  mkdirSync(dir, { recursive: true });
  const stamp = Date.now();
  return files.map((file, index) => {
    const name = safeName(file.name);
    const abs = path.join(dir, `${stamp}-${index}-${name}`);
    writeFileSync(abs, Buffer.from(file.data, "base64"));
    return {
      name,
      mimeType: file.mimeType,
      path: abs,
      uri: pathToFileURL(abs).href,
    };
  });
}
