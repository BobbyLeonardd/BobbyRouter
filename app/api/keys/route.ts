import { NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { createApiKey, listKeys, revokeKey } from "@/lib/keys";
import { getActiveSubscription } from "@/lib/billing";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });
  return Response.json({ keys: listKeys(user.id).map(publicKey) });
}

export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });

  const body = (await req.json().catch(() => ({}))) as { name?: string };
  const name = (body.name ?? "").trim();
  if (name.length < 1 || name.length > 60) {
    return Response.json({ error: "Key name must be 1–60 characters." }, { status: 400 });
  }

  const active = listKeys(user.id).filter((k) => k.is_active);
  const sub = getActiveSubscription(user.id);
  const max = sub ? sub.plan.max_keys : 3;
  if (active.length >= max) {
    return Response.json(
      { error: `Key limit reached (${max}). Revoke a key or upgrade your plan.` },
      { status: 403 },
    );
  }

  const { raw, row } = createApiKey(user.id, name);
  // Plaintext is returned exactly once, on creation.
  return Response.json({ key: raw, id: row.id, name: row.name, prefix: row.key_prefix }, { status: 201 });
}

export async function DELETE(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const id = new URL(req.url).searchParams.get("id");
  if (!id) return Response.json({ error: "Missing id." }, { status: 400 });
  const ok = revokeKey(user.id, id);
  return Response.json({ ok }, { status: ok ? 200 : 404 });
}

function publicKey(k: ReturnType<typeof listKeys>[number]) {
  return {
    id: k.id,
    name: k.name,
    prefix: k.key_prefix,
    active: Boolean(k.is_active),
    createdAt: k.created_at,
    lastUsedAt: k.last_used_at,
  };
}
