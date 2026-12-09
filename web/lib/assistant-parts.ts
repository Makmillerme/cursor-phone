export type AssistantStep = {
  id: string;
  title: string;
  kind: string;
  status: string;
  paths: string[];
  urls?: string[];
  diff?: string;
};

export type AssistantPart =
  | { id: string; kind: "thought"; text: string }
  | { id: string; kind: "tools"; steps: AssistantStep[] }
  | { id: string; kind: "text"; text: string }
  | { id: string; kind: "notice"; text: string; tone?: "summary" };

function newId(prefix: string) {
  return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
}

export function partsFromLegacy(input: {
  text?: string;
  thought?: string;
  steps?: AssistantStep[];
  parts?: AssistantPart[];
}): AssistantPart[] {
  if (Array.isArray(input.parts) && input.parts.length > 0) return input.parts;
  const parts: AssistantPart[] = [];
  if (input.thought) parts.push({ id: newId("thought"), kind: "thought", text: input.thought });
  const tools = (input.steps ?? []).filter((step) => step.kind !== "image");
  if (tools.length) parts.push({ id: newId("tools"), kind: "tools", steps: tools });
  if (input.text) parts.push({ id: newId("text"), kind: "text", text: input.text });
  return parts;
}

export function legacyFromParts(parts: AssistantPart[]) {
  const thought = parts
    .filter((part): part is Extract<AssistantPart, { kind: "thought" }> => part.kind === "thought")
    .map((part) => part.text)
    .join("\n\n");
  const text = parts
    .filter((part): part is Extract<AssistantPart, { kind: "text" }> => part.kind === "text")
    .map((part) => part.text)
    .join("");
  const steps = parts
    .filter((part): part is Extract<AssistantPart, { kind: "tools" }> => part.kind === "tools")
    .flatMap((part) => part.steps);
  return { thought, text, steps };
}

export function appendThought(parts: AssistantPart[], chunk: string): AssistantPart[] {
  if (!chunk) return parts;
  const next = [...parts];
  // Keep one growing thought when only tools/notices sit after it — avoids
  // Думка / Досліджено · 1 spam between every research tool.
  for (let index = next.length - 1; index >= 0; index -= 1) {
    const part = next[index];
    if (part.kind === "thought") {
      next[index] = { ...part, text: (part.text + chunk).slice(-12000) };
      return next;
    }
    if (part.kind === "tools" || part.kind === "notice") continue;
    break;
  }
  next.push({ id: newId("thought"), kind: "thought", text: chunk.slice(-12000) });
  return next;
}

export function appendText(parts: AssistantPart[], chunk: string): AssistantPart[] {
  if (!chunk) return parts;
  const next = [...parts];
  const last = next[next.length - 1];
  if (last?.kind === "text") {
    next[next.length - 1] = { ...last, text: last.text + chunk };
    return next;
  }
  next.push({ id: newId("text"), kind: "text", text: chunk });
  return next;
}

export function appendNotice(
  parts: AssistantPart[],
  text: string,
  tone: "summary" = "summary",
): AssistantPart[] {
  if (!text) return parts;
  const next = [...parts];
  const last = next[next.length - 1];
  if (last?.kind === "notice" && last.tone === tone) {
    next[next.length - 1] = { ...last, text };
    return next;
  }
  next.push({ id: newId("notice"), kind: "notice", text, tone });
  return next;
}

export function looksLikeSummarization(text: string) {
  return /summariz|compact(ing)?\s+context|стиска(ю|є|ння)\s+контекст|сум(аризац|еризац)/i.test(text);
}

function isOpenToolStatus(status: string) {
  return status === "in_progress" || status === "pending" || status === "running";
}

export function finalizeToolParts(
  parts: AssistantPart[],
  status: "completed" | "cancelled" = "completed",
): AssistantPart[] {
  return parts.map((part) => {
    if (part.kind !== "tools") return part;
    return {
      ...part,
      steps: part.steps.map((step) =>
        isOpenToolStatus(step.status) ? { ...step, status } : step,
      ),
    };
  });
}

export function upsertTool(parts: AssistantPart[], step: AssistantStep): AssistantPart[] {
  const next = [...parts];
  for (let index = 0; index < next.length; index += 1) {
    const part = next[index];
    if (part.kind !== "tools") continue;
    if (!part.steps.some((item) => item.id === step.id)) continue;
    next[index] = {
      ...part,
      steps: part.steps.map((item) => (item.id === step.id ? step : item)),
    };
    return next;
  }
  const last = next[next.length - 1];
  if (last?.kind === "tools") {
    next[next.length - 1] = { ...last, steps: [...last.steps, step] };
    return next;
  }
  next.push({ id: newId("tools"), kind: "tools", steps: [step] });
  return next;
}

export function appendImageStep(parts: AssistantPart[], step: AssistantStep, line: string): AssistantPart[] {
  let next = line ? appendText(parts, line) : [...parts];
  // Images stay as tool-like steps attached after text for gallery rendering.
  const last = next[next.length - 1];
  if (last?.kind === "tools") {
    next[next.length - 1] = { ...last, steps: [...last.steps, step] };
    return next;
  }
  next.push({ id: newId("tools"), kind: "tools", steps: [step] });
  return next;
}
