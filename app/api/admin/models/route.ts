import { NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { listModels } from "@/lib/models";

export const dynamic = "force-dynamic";

async function guard() {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin") return null;
  return user;
}

export async function GET() {
  if (!(await guard())) return Response.json({ error: "Forbidden" }, { status: 403 });
  return Response.json({ models: listModels(false) });
}

/** Add a model to the catalog by hand, e.g. a combo alias defined in 9router. */
export async function POST(req: NextRequest) {
  if (!(await guard())) return Response.json({ error: "Forbidden" }, { status: 403 });

  const body = (await req.json().catch(() => null)) as
    | {
        id?: string;
        provider?: string;
        display_name?: string;
        input_cents_per_mtok?: number;
        output_cents_per_mtok?: number;
        context_window?: number;
      }
    | null;

  const id = (body?.id ?? "").trim();
  if (!/^[A-Za-z0-9._:\/-]{1,120}$/.test(id)) {
    return Response.json({ error: "Model id is required and may contain letters, digits, . _ : / -" }, { status: 400 });
  }
  const provider = (body?.provider ?? "").trim() || "custom";
  const displayName = (body?.display_name ?? "").trim() || id;
  const input = Number(body?.input_cents_per_mtok ?? 30);
  const output = Number(body?.output_cents_per_mtok ?? 120);
  if (!Number.isFinite(input) || input < 0 || !Number.isFinite(output) || output < 0) {
    return Response.json({ error: "Prices must be zero or greater." }, { status: 400 });
  }

  const db = getDb();
  if (db.prepare("SELECT id FROM model_prices WHERE id = ?").get(id)) {
    return Response.json({ error: "That model id already exists." }, { status: 409 });
  }

  db.prepare(
    `INSERT INTO model_prices (id, provider, display_name, input_cents_per_mtok, output_cents_per_mtok, context_window)
     VALUES (?,?,?,?,?,?)`,
  ).run(id, provider, displayName, input, output, Number(body?.context_window) || null);

  return Response.json({ ok: true, id }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  if (!(await guard())) return Response.json({ error: "Forbidden" }, { status: 403 });

  const body = (await req.json().catch(() => null)) as
    | {
        id?: string;
        input_cents_per_mtok?: number;
        output_cents_per_mtok?: number;
        is_enabled?: number;
        is_featured?: number;
      }
    | null;
  if (!body?.id) return Response.json({ error: "Missing model id." }, { status: 400 });

  const db = getDb();
  if (!db.prepare("SELECT id FROM model_prices WHERE id = ?").get(body.id)) {
    return Response.json({ error: "Model not found." }, { status: 404 });
  }

  const fields: string[] = [];
  const values: Array<number | string> = [];
  if (typeof body.input_cents_per_mtok === "number") {
    if (body.input_cents_per_mtok < 0) return Response.json({ error: "Price must be >= 0." }, { status: 400 });
    fields.push("input_cents_per_mtok = ?");
    values.push(body.input_cents_per_mtok);
  }
  if (typeof body.output_cents_per_mtok === "number") {
    if (body.output_cents_per_mtok < 0) return Response.json({ error: "Price must be >= 0." }, { status: 400 });
    fields.push("output_cents_per_mtok = ?");
    values.push(body.output_cents_per_mtok);
  }
  if (body.is_enabled === 0 || body.is_enabled === 1) {
    fields.push("is_enabled = ?");
    values.push(body.is_enabled);
  }
  if (body.is_featured === 0 || body.is_featured === 1) {
    fields.push("is_featured = ?");
    values.push(body.is_featured);
  }
  if (fields.length === 0) return Response.json({ error: "Nothing to update." }, { status: 400 });

  db.prepare(`UPDATE model_prices SET ${fields.join(", ")} WHERE id = ?`).run(...values, body.id);
  return Response.json({ ok: true });
}

export async function DELETE(req: NextRequest) {
  if (!(await guard())) return Response.json({ error: "Forbidden" }, { status: 403 });
  const id = new URL(req.url).searchParams.get("id");
  if (!id) return Response.json({ error: "Missing id." }, { status: 400 });
  const res = getDb().prepare("DELETE FROM model_prices WHERE id = ?").run(id);
  return Response.json({ ok: Number(res.changes) > 0 });
}
