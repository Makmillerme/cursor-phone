import path from "node:path";

import { remoteCdCommand, runSsh, shellQuote } from "@/lib/ssh";
import type { SshTarget } from "@/lib/workspace-target";

const SKIP = new Set(["node_modules", ".next"]);

function assertInside(root: string, absolute: string) {
  const normalizedRoot = root.replace(/\/+$/, "") || "/";
  const normalized = absolute.replace(/\/+$/, "") || "/";
  if (normalized !== normalizedRoot && !normalized.startsWith(`${normalizedRoot}/`)) {
    throw new Error("Поза робочою директорією");
  }
}

export function resolveRemotePath(target: SshTarget, input: string) {
  const cleaned = input.replaceAll("\0", "").replaceAll("\\", "/").replace(/^\/+/, "");
  const absolute = cleaned ? path.posix.resolve(target.cwd, cleaned) : target.cwd;
  assertInside(target.cwd, absolute);
  const relative = absolute === target.cwd ? "" : absolute.slice(target.cwd.length).replace(/^\//, "");
  return { absolute, relative };
}

export async function listRemoteDirectory(target: SshTarget, relativePath: string) {
  const resolved = resolveRemotePath(target, relativePath);
  const script = [
    `python3 - <<'PY'`,
    `import json, os`,
    `root=${JSON.stringify(target.cwd)}`,
    `path=${JSON.stringify(resolved.absolute)}`,
    `skip={${[...SKIP].map((name) => JSON.stringify(name)).join(", ")}}`,
    `entries=[]`,
    `for name in sorted(os.listdir(path), key=lambda n: (not os.path.isdir(os.path.join(path,n)), n.lower())):`,
    `  if name in skip: continue`,
    `  full=os.path.join(path,name)`,
    `  kind='dir' if os.path.isdir(full) else 'file'`,
    `  entries.append({'name':name,'kind':kind})`,
    `rel=os.path.relpath(path, root)`,
    `if rel=='.': rel=''`,
    `parent=None if rel=='' else ('' if os.path.dirname(rel) in ('','.') else os.path.dirname(rel).replace('\\\\','/'))`,
    `name=os.path.basename(path.rstrip('/')) or path`,
    `print(json.dumps({'path':rel.replace('\\\\','/'),'parent':parent,'items':entries,'absolute':path,'name':name,'workspace':root}))`,
    `PY`,
  ].join("\n");
  const result = await runSsh(target, remoteCdCommand(target.cwd, script), { timeoutMs: 45_000 });
  if (result.code !== 0) {
    throw new Error((result.stderr || result.stdout || "Не вдалося прочитати теку").trim().slice(0, 400));
  }
  const line = result.stdout.trim().split(/\r?\n/).filter(Boolean).at(-1) || "{}";
  return JSON.parse(line) as {
    path: string;
    parent: string | null;
    items: { name: string; kind: "dir" | "file" }[];
    absolute: string;
    name: string;
    workspace: string;
  };
}

export async function readRemoteFile(
  target: SshTarget,
  relativePath: string,
  options?: { forEdit?: boolean },
) {
  const resolved = resolveRemotePath(target, relativePath);
  const maxSize = options?.forEdit ? 400_000 : 200_000;
  const textLimit = options?.forEdit ? 400_000 : 24_000;
  const tooBig = options?.forEdit ? "" : "Файл завеликий для перегляду.";
  const binaryText = options?.forEdit ? "" : "Двійковий файл.";
  const script = [
    `python3 - <<'PY'`,
    `import json, os`,
    `path=${JSON.stringify(resolved.absolute)}`,
    `root=${JSON.stringify(target.cwd)}`,
    `size=os.path.getsize(path)`,
    `rel=os.path.relpath(path, root).replace('\\\\','/')`,
    `if size>${maxSize}:`,
    `  print(json.dumps({'path':rel,'absolute':path,'text':${JSON.stringify(tooBig)},'truncated':True,'binary':False})); raise SystemExit`,
    `data=open(path,'rb').read()`,
    `if b'\\x00' in data:`,
    `  print(json.dumps({'path':rel,'absolute':path,'text':${JSON.stringify(binaryText)},'truncated':False,'binary':True})); raise SystemExit`,
    `text=data.decode('utf-8','replace')`,
    `truncated=len(text)>${textLimit}`,
    options?.forEdit ? `if truncated: text=''` : `if truncated: text=text[:${textLimit}]+'\\n…'`,
    `print(json.dumps({'path':rel,'absolute':path,'text':text,'truncated':truncated,'binary':False}))`,
    `PY`,
  ].join("\n");
  const result = await runSsh(target, remoteCdCommand(target.cwd, script), { timeoutMs: 45_000 });
  if (result.code !== 0) {
    throw new Error((result.stderr || result.stdout || "Не вдалося прочитати файл").trim().slice(0, 400));
  }
  const line = result.stdout.trim().split(/\r?\n/).filter(Boolean).at(-1) || "{}";
  return JSON.parse(line) as {
    path: string;
    absolute: string;
    text: string;
    truncated: boolean;
    binary: boolean;
  };
}

export async function readRemoteMedia(target: SshTarget, relativePath: string, maxBytes = 8_000_000) {
  const resolved = resolveRemotePath(target, relativePath);
  const script = [
    `python3 - <<'PY'`,
    `import base64, json, os`,
    `path=${JSON.stringify(resolved.absolute)}`,
    `root=${JSON.stringify(target.cwd)}`,
    `size=os.path.getsize(path)`,
    `rel=os.path.relpath(path, root).replace('\\','/')`,
    `if size>${maxBytes}:`,
    `  print(json.dumps({'error':'too-large','size':size})); raise SystemExit`,
    `data=base64.b64encode(open(path,'rb').read()).decode('ascii')`,
    `print(json.dumps({'path':rel,'absolute':path,'base64':data,'size':size}))`,
    `PY`,
  ].join("\n");
  const result = await runSsh(target, remoteCdCommand(target.cwd, script), { timeoutMs: 60_000 });
  if (result.code !== 0) {
    throw new Error((result.stderr || result.stdout || "Не вдалося прочитати медіа").trim().slice(0, 400));
  }
  const line = result.stdout.trim().split(/\r?\n/).filter(Boolean).at(-1) || "{}";
  const parsed = JSON.parse(line) as { error?: string; base64?: string; absolute?: string; path?: string };
  if (parsed.error || !parsed.base64) throw new Error("Файл завеликий або недоступний");
  return {
    path: parsed.path || resolved.relative,
    absolute: parsed.absolute || resolved.absolute,
    bytes: Buffer.from(parsed.base64, "base64"),
  };
}

export async function readRemoteTextAbsolute(target: SshTarget, absolute: string) {
  assertInside(target.cwd, absolute);
  const result = await runSsh(target, `python3 -c ${shellQuote(`print(open(${JSON.stringify(absolute)},encoding="utf-8").read())`)}`, {
    timeoutMs: 45_000,
  });
  if (result.code !== 0) throw new Error((result.stderr || "read failed").trim().slice(0, 400));
  return result.stdout;
}

export async function writeRemoteTextAbsolute(target: SshTarget, absolute: string, content: string) {
  assertInside(target.cwd, absolute);
  const b64 = Buffer.from(content, "utf8").toString("base64");
  const command = [
    `python3 - <<'PY'`,
    `import base64, os`,
    `path=${JSON.stringify(absolute)}`,
    `os.makedirs(os.path.dirname(path) or '.', exist_ok=True)`,
    `open(path,'wb').write(base64.b64decode(${JSON.stringify(b64)}))`,
    `PY`,
  ].join("\n");
  const result = await runSsh(target, command, { timeoutMs: 45_000 });
  if (result.code !== 0) throw new Error((result.stderr || "write failed").trim().slice(0, 400));
}

export async function mutateRemote(
  target: SshTarget,
  op: "create-file" | "create-dir" | "rename",
  absolute: string,
  name: string,
) {
  assertInside(target.cwd, absolute);
  if (op === "rename" && absolute === target.cwd) throw new Error("Не можна перейменувати корінь");
  const action =
    op === "rename"
      ? [`dst=os.path.join(os.path.dirname(path), ${JSON.stringify(name)})`, `if os.path.exists(dst): raise SystemExit('Вже існує')`, `os.rename(path, dst)`]
      : [
          `dst=os.path.join(path, ${JSON.stringify(name)})`,
          `if os.path.exists(dst): raise SystemExit('Вже існує')`,
          op === "create-dir" ? `os.mkdir(dst)` : `open(dst,'x').close()`,
        ];
  const script = [`python3 - <<'PY'`, `import os`, `path=${JSON.stringify(absolute)}`, ...action, `PY`].join("\n");
  const result = await runSsh(target, remoteCdCommand(target.cwd, script), { timeoutMs: 30_000 });
  if (result.code !== 0) throw new Error((result.stderr || result.stdout || "Операція не вдалась").trim().slice(0, 300));
}
