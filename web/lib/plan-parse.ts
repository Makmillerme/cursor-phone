/** Client-safe plan markdown helpers (no node:fs). */

export type PlanTodoInput = { id: string; content: string; status: string };

export type ParsedPlanFile = {
  name: string;
  overview: string;
  plan: string;
  todos: PlanTodoInput[];
};

export function isPlanMarkdownPath(input: string) {
  return /\.plan\.md$/i.test(input.trim());
}

export function extractPlanPathFromText(text: string): string | null {
  if (!text) return null;
  const matches = text.match(/(?:\/|\.cursor\/)[^\s\]'"`<>]+?\.plan\.md/gi);
  if (!matches?.length) return null;
  const ranked = [...matches].sort((a, b) => {
    const score = (v: string) => (/\/\.cursor\/plans\//i.test(v) || /\/plans\//i.test(v) ? 0 : 1);
    return score(a) - score(b);
  });
  return ranked[0] ?? null;
}

function unwrapYamlScalar(value: string) {
  const trimmed = value.trim();
  if (!trimmed || trimmed === "[]") return "";
  if (trimmed.startsWith('"') && trimmed.endsWith('"')) {
    try {
      return JSON.parse(trimmed) as string;
    } catch {
      return trimmed.slice(1, -1);
    }
  }
  if (trimmed.startsWith("'") && trimmed.endsWith("'")) return trimmed.slice(1, -1);
  return trimmed;
}

export function parsePlanMarkdown(raw: string): ParsedPlanFile {
  const text = raw.replace(/^\uFEFF/, "");
  const fence = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/);
  if (!fence) {
    return { name: "Plan", overview: "", plan: text.trim(), todos: [] };
  }
  const meta = fence[1] ?? "";
  const body = (fence[2] ?? "").trim();
  const nameMatch = meta.match(/^name:\s*(.*)$/m);
  const overviewMatch = meta.match(/^overview:\s*(.*)$/m);
  const name = unwrapYamlScalar(nameMatch?.[1] ?? "Plan") || "Plan";
  const overview = unwrapYamlScalar(overviewMatch?.[1] ?? "");
  const todos: PlanTodoInput[] = [];
  const todoBlock = meta.match(/^todos:\s*\n([\s\S]*?)(?=^[a-zA-Z_]+:|\Z)/m);
  if (todoBlock?.[1]) {
    const chunks = todoBlock[1].split(/^\s*-\s+/m).map((s) => s.trim()).filter(Boolean);
    for (const chunk of chunks) {
      const id = unwrapYamlScalar(chunk.match(/^id:\s*(.*)$/m)?.[1] ?? "") || crypto.randomUUID();
      const content = unwrapYamlScalar(chunk.match(/^content:\s*(.*)$/m)?.[1] ?? "");
      const status = unwrapYamlScalar(chunk.match(/^status:\s*(.*)$/m)?.[1] ?? "pending") || "pending";
      if (content) todos.push({ id, content, status });
    }
  }
  return { name, overview, plan: body, todos };
}
