import { NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { syncModelsFromUpstream } from "@/lib/models";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 120;

export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin") {
    return Response.json({ error: "Forbidden" }, { status: 403 });
  }
  try {
    const result = await syncModelsFromUpstream();
    return Response.json({ ok: true, ...result });
  } catch (err) {
    return Response.json({ error: (err as Error).message }, { status: 502 });
  }
}
