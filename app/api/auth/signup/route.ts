import { NextRequest } from "next/server";
import { hashPassword, createSession, setSessionCookie } from "@/lib/auth";
import { getDb, nowIso, newId } from "@/lib/db";
import { planBySlug } from "@/lib/billing-public";
import { startSubscription, addLedger } from "@/lib/billing";

export const dynamic = "force-dynamic";

type Body = { email?: string; password?: string; name?: string; plan?: string };

export async function POST(req: NextRequest) {
  let body: Body;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const email = (body.email ?? "").trim().toLowerCase();
  const password = body.password ?? "";
  const name = (body.name ?? "").trim() || null;

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return Response.json({ error: "Enter a valid email address." }, { status: 400 });
  }
  if (password.length < 8) {
    return Response.json({ error: "Password must be at least 8 characters." }, { status: 400 });
  }

  const db = getDb();
  const exists = db.prepare("SELECT id FROM users WHERE email = ?").get(email);
  if (exists) {
    return Response.json({ error: "An account with this email already exists." }, { status: 409 });
  }

  const id = newId();
  db.prepare(
    `INSERT INTO users (id, email, name, password_hash, role, created_at) VALUES (?,?,?,?,?,?)`,
  ).run(id, email, name, hashPassword(password), "user", nowIso());

  // Optional plan intent from the pricing page. Simulated payment: credit is granted
  // immediately and the subscription period starts now.
  if (body.plan) {
    const plan = planBySlug(body.plan);
    if (plan) {
      startSubscription(id, plan.id);
      addLedger(id, plan.credit_cents, "plan_credit", plan.id, `${plan.name} signup credit`);
    }
  }

  const sid = await createSession(id);
  await setSessionCookie(sid);
  return Response.json({ ok: true, redirect: "/dashboard" });
}
