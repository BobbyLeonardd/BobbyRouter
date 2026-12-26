import { NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getDb, newId } from "@/lib/db";

export const dynamic = "force-dynamic";

async function guard() {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin") return null;
  return user;
}

export async function GET() {
  if (!(await guard())) return Response.json({ error: "Forbidden" }, { status: 403 });
  const rows = getDb().prepare("SELECT * FROM plans ORDER BY sort ASC, price_cents ASC").all() as Array<
    Record<string, unknown> & { features: string }
  >;
  return Response.json({ plans: rows.map((p) => ({ ...p, features: JSON.parse(p.features) })) });
}

/** Create a plan. Slug is immutable once set, since pages link to it. */
export async function POST(req: NextRequest) {
  if (!(await guard())) return Response.json({ error: "Forbidden" }, { status: 403 });

  const body = (await req.json().catch(() => null)) as
    | {
        slug?: string;
        name?: string;
        price_cents?: number;
        credit_cents?: number;
        rate_limit_rpm?: number;
        max_keys?: number;
        features?: string[];
        sort?: number;
      }
    | null;

  const slug = (body?.slug ?? "").trim().toLowerCase();
  const name = (body?.name ?? "").trim();
  if (!/^[a-z0-9-]{2,32}$/.test(slug)) {
    return Response.json({ error: "Slug must be 2–32 lowercase letters, digits or dashes." }, { status: 400 });
  }
  if (!name) return Response.json({ error: "Name is required." }, { status: 400 });

  const db = getDb();
  if (db.prepare("SELECT id FROM plans WHERE slug = ?").get(slug)) {
    return Response.json({ error: "A plan with that slug already exists." }, { status: 409 });
  }

  const features = Array.isArray(body?.features)
    ? body.features.filter((f) => typeof f === "string" && f.trim()).map((f) => f.trim()).slice(0, 12)
    : [];

  db.prepare(
    `INSERT INTO plans (id, slug, name, price_cents, interval, credit_cents, rate_limit_rpm, max_keys, features, sort)
     VALUES (?,?,?,?,?,?,?,?,?,?)`,
  ).run(
    newId(),
    slug,
    name,
    Math.max(0, Math.round(Number(body?.price_cents ?? 0))),
    "month",
    Math.max(0, Math.round(Number(body?.credit_cents ?? 0))),
    Math.max(1, Math.round(Number(body?.rate_limit_rpm ?? 60))),
    Math.max(1, Math.round(Number(body?.max_keys ?? 3))),
    JSON.stringify(features),
    Math.round(Number(body?.sort ?? 99)),
  );

  return Response.json({ ok: true, slug }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  if (!(await guard())) return Response.json({ error: "Forbidden" }, { status: 403 });

  const body = (await req.json().catch(() => null)) as
    | {
        id?: string;
        name?: string;
        price_cents?: number;
        credit_cents?: number;
        rate_limit_rpm?: number;
        max_keys?: number;
        features?: string[];
        sort?: number;
        is_active?: number;
      }
    | null;
  if (!body?.id) return Response.json({ error: "Missing plan id." }, { status: 400 });

  const db = getDb();
  if (!db.prepare("SELECT id FROM plans WHERE id = ?").get(body.id)) {
    return Response.json({ error: "Plan not found." }, { status: 404 });
  }

  const fields: string[] = [];
  const values: Array<number | string> = [];
  const num = (key: "price_cents" | "credit_cents" | "rate_limit_rpm" | "max_keys" | "sort", col: string) => {
    const v = body[key];
    if (typeof v === "number" && Number.isFinite(v) && v >= 0) {
      fields.push(`${col} = ?`);
      values.push(Math.round(v));
    }
  };
  num("price_cents", "price_cents");
  num("credit_cents", "credit_cents");
  num("rate_limit_rpm", "rate_limit_rpm");
  num("max_keys", "max_keys");
  num("sort", "sort");
  if (typeof body.name === "string" && body.name.trim()) {
    fields.push("name = ?");
    values.push(body.name.trim());
  }
  if (Array.isArray(body.features)) {
    const clean = body.features.filter((f) => typeof f === "string" && f.trim()).map((f) => f.trim()).slice(0, 12);
    fields.push("features = ?");
    values.push(JSON.stringify(clean));
  }
  if (body.is_active === 0 || body.is_active === 1) {
    fields.push("is_active = ?");
    values.push(body.is_active);
  }
  if (fields.length === 0) return Response.json({ error: "Nothing to update." }, { status: 400 });

  db.prepare(`UPDATE plans SET ${fields.join(", ")} WHERE id = ?`).run(...values, body.id);
  return Response.json({ ok: true });
}
