import { preferredBrowseStart, runTermuxSetupStorage, storageStatus } from "@/lib/android-storage";

export async function GET() {
  const status = storageStatus();
  return Response.json({
    ...status,
    suggestion: preferredBrowseStart(),
  });
}

export async function POST(request: Request) {
  let body: { action?: string } = {};
  try {
    body = (await request.json()) as { action?: string };
  } catch {
    body = {};
  }
  if (body.action === "setup") {
    const result = await runTermuxSetupStorage();
    return Response.json({ ...storageStatus(), suggestion: preferredBrowseStart(), ...result });
  }
  return Response.json({ ...storageStatus(), suggestion: preferredBrowseStart() });
}
