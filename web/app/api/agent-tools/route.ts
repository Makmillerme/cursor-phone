import { runAgent } from "@/lib/agent-cli";
import { publishBrowser } from "@/lib/browser-hub";
import { requireWorkspace } from "@/lib/runtime-config";

export async function POST(request: Request) {
  let body: { action?: unknown; name?: unknown; enabled?: unknown } = {};
  try {
    body = (await request.json()) as typeof body;
  } catch {
    body = {};
  }
  const action = typeof body.action === "string" ? body.action : "";
  try {
    if (action === "about") {
      const result = await runAgent(["about", "--format", "json"], {
        cwd: requireWorkspace(),
        timeoutMs: 30_000,
      });
      const text = (result.stdout || result.stderr).trim();
      try {
        return Response.json({ ok: true, about: JSON.parse(text) });
      } catch {
        return Response.json({ ok: true, raw: text });
      }
    }
    if (action === "usage") {
      // Prefer workspace cwd, but usage should still work without a project.
      let cwd: string;
      try {
        cwd = requireWorkspace();
      } catch {
        cwd = process.cwd();
      }
      const result = await runAgent(["usage", "--json"], {
        cwd,
        timeoutMs: 18_000,
      });
      const stdout = (result.stdout || "").trim();
      const stderr = (result.stderr || "").trim();
      const blob = stdout || stderr;
      const jsonMatch = blob.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        try {
          const usage = JSON.parse(jsonMatch[0]) as Record<string, unknown>;
          const hasPercent = typeof usage.usedPercent === "number";
          const hasPlan = typeof usage.plan === "string" && usage.plan.length > 0;
          // CLI often sets partialFailure even when monthly % loaded fine.
          if ((hasPercent || hasPlan) && usage.partialFailure === "Internal error") {
            usage.partialFailure = null;
          }
          const payg = usage.payAsYouGo;
          if (payg && typeof payg === "object" && !Array.isArray(payg)) {
            const row = payg as { mode?: unknown };
            if (row.mode === "unknown" || row.mode == null) row.mode = "disabled";
          }
          return Response.json({
            ok: true,
            usage,
            warning: stderr && !hasPercent ? stderr : undefined,
          });
        } catch {
          /* fall through */
        }
      }
      return Response.json({
        ok: result.code === 0,
        raw: blob || "agent usage returned empty output",
        error: result.code === 0 ? undefined : "agent usage failed",
      });
    }
    if (action === "sandbox") {
      const enabled = Boolean(body.enabled);
      const result = await runAgent(["sandbox", enabled ? "enable" : "disable"], {
        cwd: requireWorkspace(),
        timeoutMs: 30_000,
      });
      return Response.json({
        ok: result.code === 0,
        raw: `${result.stdout}\n${result.stderr}`.trim(),
      });
    }
    if (action === "mcp-login") {
      const name = typeof body.name === "string" ? body.name.trim() : "";
      if (!name) return Response.json({ error: "Потрібне ім'я MCP" }, { status: 400 });
      const result = await runAgent(["mcp", "login", name], {
        cwd: requireWorkspace(),
        timeoutMs: 120_000,
      });
      const raw = `${result.stdout}\n${result.stderr}`;
      const url = raw.match(/https?:\/\/\S+/)?.[0];
      if (url) publishBrowser({ url, reveal: true });
      return Response.json({ ok: result.code === 0, raw: raw.trim(), url: url ?? null });
    }
    return Response.json({ error: "Невідома дія" }, { status: 400 });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return Response.json({ error: message }, { status: 500 });
  }
}
