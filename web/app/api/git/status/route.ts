import { readGitStatusMap } from "@/lib/git-status";

export async function GET() {
  try {
    const result = await readGitStatusMap();
    return Response.json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : "git-status-failed";
    return Response.json({ ok: false, files: {}, error: message }, { status: 500 });
  }
}
