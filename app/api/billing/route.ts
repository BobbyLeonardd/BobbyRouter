import { NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { listPlans, getActiveSubscription, balanceCents, addLedger, startSubscription, cancelSubscription } from "@/lib/billing";
import { getDb, nowIso, newId } from "@/lib/db";
import { paymentProvider, planForSlug } from "@/lib/payments";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });

  const sub = getActiveSubscription(user.id);
  const invoices = getDb()
    .prepare("SELECT id, amount_cents, kind, status, provider, created_at FROM invoices WHERE user_id = ? ORDER BY created_at DESC LIMIT 20")
    .all(user.id);

  return Response.json({
    plans: listPlans().map((p) => ({ ...p, features: JSON.parse(p.features) })),
    subscription: sub
      ? {
          id: sub.id,
          plan: sub.plan,
          current_period_end: sub.current_period_end,
          cancel_at_period_end: sub.cancel_at_period_end,
        }
      : null,
    balance: balanceCents(user.id),
    invoices,
  });
}

export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });

  const body = (await req.json().catch(() => null)) as
    | { kind?: string; planSlug?: string; amount?: number }
    | null;
  if (!body?.kind) return Response.json({ error: "Missing kind." }, { status: 400 });

  const provider = paymentProvider();

  if (body.kind === "topup") {
    const amount = Math.round(Number(body.amount ?? 0) * 100);
    if (!Number.isFinite(amount) || amount < 500 || amount > 100_000) {
      return Response.json({ error: "Top-up must be between $5 and $1,000." }, { status: 400 });
    }
    const charge = await provider.charge({
      userId: user.id,
      amountCents: amount,
      kind: "topup",
      description: `Credit top-up $${(amount / 100).toFixed(2)}`,
    });
    if (!charge.ok) return Response.json({ error: "Payment failed." }, { status: 402 });
    addLedger(user.id, amount, "topup", charge.invoiceId, `Top-up $${(amount / 100).toFixed(2)}`);
    return Response.json({ ok: true, message: `Added $${(amount / 100).toFixed(2)} credit.` });
  }

  if (body.kind === "subscribe") {
    const plan = body.planSlug ? planForSlug(body.planSlug) : null;
    if (!plan) return Response.json({ error: "Unknown plan." }, { status: 404 });

    const existing = getActiveSubscription(user.id);
    if (existing?.plan.id === plan.id) {
      return Response.json({ error: "You are already on this plan." }, { status: 409 });
    }

    const charge = await provider.charge({
      userId: user.id,
      amountCents: plan.price_cents,
      kind: "subscription",
      description: `${plan.name} plan, monthly`,
    });
    if (!charge.ok) return Response.json({ error: "Payment failed." }, { status: 402 });

    // Supersede any current subscription so only one is active.
    if (existing) {
      getDb()
        .prepare("UPDATE subscriptions SET status = 'superseded' WHERE id = ?")
        .run(existing.id);
    }
    startSubscription(user.id, plan.id);
    addLedger(user.id, plan.credit_cents, "plan_credit", charge.invoiceId, `${plan.name} monthly credit`);

    return Response.json({ ok: true, message: `Subscribed to ${plan.name}. Credit added.` });
  }

  if (body.kind === "cancel") {
    const sub = getActiveSubscription(user.id);
    if (!sub) return Response.json({ error: "No active subscription." }, { status: 404 });
    cancelSubscription(user.id, sub.id);
    return Response.json({ ok: true, message: "Renewal cancelled. Access continues until period end." });
  }

  return Response.json({ error: "Unknown kind." }, { status: 400 });
}
