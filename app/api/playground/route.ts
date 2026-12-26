import { NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { quotaGate, errorResponse, forward } from "@/lib/gateway";
import { listKeys } from "@/lib/keys";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 300;

/**
 * Playground. Session-authenticated, then runs through the same forward + metering
 * path as /v1 using the user's first active key. Traffic shows up in usage like any other.
 */
export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return errorResponse(401, "Sign in to use the playground.", "unauthorized");

  const gate = quotaGate(user.id);
  if (gate) return errorResponse(gate.status, gate.error, gate.type);

  const body = (await req.json().catch(() => null)) as { model?: string; messages?: unknown[] } | null;
  if (!body?.model || !Array.isArray(body.messages) || body.messages.length === 0) {
    return errorResponse(400, "model and messages are required.", "invalid_request_error");
  }

  const key = listKeys(user.id).find((k) => k.is_active);
  if (!key) return errorResponse(400, "Create an API key first, then retry.", "invalid_request_error");

  return forward({
    userId: user.id,
    keyId: key.id,
    path: "chat/completions",
    method: "POST",
    search: "",
    contentType: "application/json",
    accept: "application/json",
    payload: JSON.stringify({ ...body, stream: false }),
  });
}
