import { getDb, nowIso, newId } from "./db";
import type { Plan } from "./billing";
import { listPublicModels, type PublicModel } from "./models";

/**
 * Read-only helpers safe to call from server components.
 * Kept separate from lib/billing.ts so page modules never pull in write paths.
 */

export function listPlans(): Plan[] {
  return getDb()
    .prepare("SELECT * FROM plans WHERE is_active = 1 ORDER BY sort ASC, price_cents ASC")
    .all() as Plan[];
}

/** Deduplicated catalog: one row per model name, no provider prefixes. */
export function listModels(): PublicModel[] {
  return listPublicModels();
}

export function planBySlug(slug: string): Plan | null {
  return (getDb().prepare("SELECT * FROM plans WHERE slug = ? AND is_active = 1").get(slug) as
    | Plan
    | undefined) ?? null;
}

export function seedDefaults() {
  const db = getDb();
  const count = db.prepare("SELECT COUNT(*) AS n FROM plans").get() as { n: number };
  if (count.n > 0) return;

  const insert = db.prepare(
    `INSERT INTO plans (id, slug, name, price_cents, interval, credit_cents, rate_limit_rpm, max_keys, features, sort)
     VALUES (?,?,?,?,?,?,?,?,?,?)`,
  );

  insert.run(
    newId(),
    "starter",
    "Starter",
    900,
    "month",
    1000,
    60,
    3,
    JSON.stringify(["Standard routing", "Email support"]),
    1,
  );
  insert.run(
    newId(),
    "pro",
    "Pro",
    2900,
    "month",
    3500,
    300,
    10,
    JSON.stringify(["Priority routing", "Usage exports", "Email support"]),
    2,
  );
  insert.run(
    newId(),
    "scale",
    "Scale",
    9900,
    "month",
    14000,
    1000,
    50,
    JSON.stringify(["Highest rate limits", "Dedicated fallback chain", "Priority support"]),
    3,
  );

  db.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)").run("seeded_at", nowIso());
}
