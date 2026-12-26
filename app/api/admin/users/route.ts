import { NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { addLedger, balanceCents, getActiveSubscription, startSubscription } from "@/lib/billing";
import { planForSlug } from "@/lib/payments";

export const dynamic = "force-dynamic";

async function guard() {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin") return null;
  return user;
}

export async function GET() {
  if (!(await guard())) return Response.json({ error: "Forbidden" }, { status: 403 });
  const rows = getDb()
    .prepare("SELECT id, email, name, role, created_at FROM users ORDER BY created_at DESC")
    .all() as Array<{ id: string; email: string; name: string | null; role: string; created_at: string }>;

  return Response.json({
    users: rows.map((u) => {
      const sub = getActiveSubscription(u.id);
      return {
        ...u,
        balance_cents: balanceCents(u.id),
        plan: sub ? { id: sub.plan.id, name: sub.plan.name, ends_at: sub.current_period_end } : null,
      };
    }),
  });
}

/**
 * Admin actions on a single user: grant credit, force a plan, change role,
 * or revoke every key (used for abuse handling).
 */
export async function PATCH(req: NextRequest) {
  if (!(await guard())) return Response.json({ error: "Forbidden" }, { status: 403 });

  const body = (await req.json().catch(() => null)) as
    | {
        id?: string;
        action?: "grant_credit" | "set_plan" | "set_role" | "revoke_keys";
        amount_cents?: number;
        planSlug?: string;
        role?: string;
      }
    | null;
  if (!body?.id || !body.action) return Response.json({ error: "Missing id or action." }, { status: 400 });

  const db = getDb();
  const target = db.prepare("SELECT id, role FROM users WHERE id = ?").get(body.id) as
    | { id: string; role: string }
    | undefined;
  if (!target) return Response.json({ error: "User not found." }, { status: 404 });

  switch (body.action) {
    case "grant_credit": {
      const cents = Math.round(Number(body.amount_cents ?? 0));
      if (!Number.isFinite(cents) || cents === 0 || Math.abs(cents) > 1_000_000) {
        return Response.json({ error: "Amount must be a non-zero number of cents under $10,000." }, { status: 400 });
      }
      addLedger(target.id, cents, "admin_adjust", undefined, "Manual adjustment by admin");
      return Response.json({ ok: true, balance_cents: balanceCents(target.id) });
    }

    case "set_plan": {
      const plan = body.planSlug ? planForSlug(body.planSlug) : null;
      if (!plan) return Response.json({ error: "Unknown plan slug." }, { status: 404 });
      const existing = getActiveSubscription(target.id);
      if (existing) {
        db.prepare("UPDATE subscriptions SET status = 'superseded' WHERE id = ?").run(existing.id);
      }
      startSubscription(target.id, plan.id);
      addLedger(target.id, plan.credit_cents, "plan_credit", plan.id, `Admin granted ${plan.name}`);
      return Response.json({ ok: true });
    }

    case "set_role": {
      const role = body.role === "admin" ? "admin" : "user";
      // Never let the last admin demote themselves out of the panel.
      if (role === "user") {
        const admins = db.prepare("SELECT COUNT(*) AS n FROM users WHERE role = 'admin'").get() as { n: number };
        if (admins.n <= 1 && target.role === "admin") {
          return Response.json({ error: "Cannot demote the last remaining admin." }, { status: 409 });
        }
      }
      db.prepare("UPDATE users SET role = ? WHERE id = ?").run(role, target.id);
      return Response.json({ ok: true });
    }

    case "revoke_keys": {
      const res = db
        .prepare("UPDATE api_keys SET is_active = 0, revoked_at = datetime('now') WHERE user_id = ? AND is_active = 1")
        .run(target.id);
      return Response.json({ ok: true, revoked: Number(res.changes) });
    }

    default:
      return Response.json({ error: "Unknown action." }, { status: 400 });
  }
}
