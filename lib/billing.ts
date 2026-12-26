import { getDb, nowIso, newId } from "./db";

export type Plan = {
  id: string;
  slug: string;
  name: string;
  price_cents: number;
  interval: string;
  credit_cents: number;
  rate_limit_rpm: number;
  max_keys: number;
  features: string;
  sort: number;
  is_active: number;
};

export type Subscription = {
  id: string;
  user_id: string;
  plan_id: string;
  status: string;
  current_period_start: string;
  current_period_end: string;
  cancel_at_period_end: number;
  created_at: string;
};

export function listPlans(activeOnly = true): Plan[] {
  return getDb()
    .prepare(
      `SELECT * FROM plans ${activeOnly ? "WHERE is_active = 1" : ""} ORDER BY sort ASC, price_cents ASC`,
    )
    .all() as Plan[];
}

export function getPlanBySlug(slug: string): Plan | null {
  return (getDb().prepare("SELECT * FROM plans WHERE slug = ?").get(slug) as Plan | undefined) ?? null;
}

export function getActiveSubscription(userId: string): (Subscription & { plan: Plan }) | null {
  const row = getDb()
    .prepare(
      `SELECT * FROM subscriptions
       WHERE user_id = ? AND status IN ('active','past_due') AND current_period_end > ?
       ORDER BY created_at DESC LIMIT 1`,
    )
    .get(userId, nowIso()) as Subscription | undefined;
  if (!row) return null;
  const plan = getDb().prepare("SELECT * FROM plans WHERE id = ?").get(row.plan_id) as Plan;
  return { ...row, plan };
}

export function balanceCents(userId: string): number {
  const row = getDb()
    .prepare("SELECT COALESCE(SUM(delta_cents), 0) AS total FROM credit_ledger WHERE user_id = ?")
    .get(userId) as { total: number };
  return Math.round(row.total * 100) / 100;
}

export function addLedger(
  userId: string,
  deltaCents: number,
  kind: string,
  ref?: string,
  note?: string,
) {
  getDb()
    .prepare(
      `INSERT INTO credit_ledger (id, user_id, delta_cents, kind, ref, note, created_at)
       VALUES (?,?,?,?,?,?,?)`,
    )
    .run(newId(), userId, deltaCents, kind, ref ?? null, note ?? null, nowIso());
}

export function startSubscription(userId: string, planId: string): Subscription {
  const db = getDb();
  const now = new Date();
  const end = new Date(now);
  end.setUTCMonth(end.getUTCMonth() + 1);
  const sub: Subscription = {
    id: newId(),
    user_id: userId,
    plan_id: planId,
    status: "active",
    current_period_start: now.toISOString(),
    current_period_end: end.toISOString(),
    cancel_at_period_end: 0,
    created_at: now.toISOString(),
  };
  db.prepare(
    `INSERT INTO subscriptions (id, user_id, plan_id, status, current_period_start, current_period_end, created_at)
     VALUES (?,?,?,?,?,?,?)`,
  ).run(sub.id, sub.user_id, sub.plan_id, sub.status, sub.current_period_start, sub.current_period_end, sub.created_at);
  return sub;
}

export function cancelSubscription(userId: string, subId: string): boolean {
  const res = getDb()
    .prepare("UPDATE subscriptions SET cancel_at_period_end = 1 WHERE id = ? AND user_id = ?")
    .run(subId, userId);
  return Number(res.changes) > 0;
}

export function rateLimitFor(userId: string): number {
  const sub = getActiveSubscription(userId);
  if (sub) return sub.plan.rate_limit_rpm;
  return 20;
}

/** Rolling 60-second request count for a user. */
export function requestsLastMinute(userId: string): number {
  const since = new Date(Date.now() - 60_000).toISOString();
  const row = getDb()
    .prepare("SELECT COUNT(*) AS n FROM usage_events WHERE user_id = ? AND created_at > ?")
    .get(userId, since) as { n: number };
  return row.n;
}
