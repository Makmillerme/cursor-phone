import {
  connectGithub,
  disconnectGithub,
  integrationStatus,
} from "@/lib/integrations";
import { recordGuiChange } from "@/lib/phone-change-log";

export async function GET() {
  return Response.json(integrationStatus());
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as {
    action?: string;
    token?: string;
  };
  try {
    if (body.action === "github-disconnect") {
      disconnectGithub();
      recordGuiChange("github", "disconnected");
    } else if (body.action === "github-connect") {
      const token = body.token?.trim() ?? "";
      if (!token) throw new Error("Встав токен GitHub");
      await connectGithub(token);
      recordGuiChange("github", "connected");
    }
    return Response.json(integrationStatus());
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : "Помилка інтеграції" },
      { status: 400 },
    );
  }
}
