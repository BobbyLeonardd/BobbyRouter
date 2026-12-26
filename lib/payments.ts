import { getDb, nowIso, newId } from "./db";
import type { Plan } from "./billing";

/**
 * Payment adapters. Every provider returns the same shape, so the billing
 * route never branches on provider. `simulated` settles immediately.
 */

export type ChargeResult = {
  ok: boolean;
  providerRef: string;
  invoiceId: string;
  status: "paid" | "pending" | "failed";
};

export type PaymentProvider = {
  name: string;
  charge(input: {
    userId: string;
    amountCents: number;
    kind: "subscription" | "topup";
    description: string;
  }): Promise<ChargeResult>;
};

const simulated: PaymentProvider = {
  name: "simulated",
  async charge({ userId, amountCents, kind, description }) {
    const id = newId();
    getDb()
      .prepare(
        `INSERT INTO invoices (id, user_id, amount_cents, kind, status, provider, provider_ref, created_at, paid_at)
         VALUES (?,?,?,?,?,?,?,?,?)`,
      )
      .run(id, userId, amountCents, kind, "paid", "simulated", `sim_${id.slice(0, 8)}`, nowIso(), nowIso());
    return { ok: true, providerRef: `sim_${id.slice(0, 8)}`, invoiceId: id, status: "paid" };
  },
};

/**
 * Placeholder adapters. Wire these when a real gateway is chosen: create the
 * charge, return status "pending", and settle from the webhook handler.
 */
function unimplemented(name: string): PaymentProvider {
  return {
    name,
    async charge() {
      throw new Error(
        `${name} adapter is not wired yet. Set PAYMENT_PROVIDER=simulated or implement charge() in lib/payments.ts.`,
      );
    },
  };
}

export function paymentProvider(): PaymentProvider {
  switch (process.env.PAYMENT_PROVIDER ?? "simulated") {
    case "midtrans":
      return unimplemented("midtrans");
    case "xendit":
      return unimplemented("xendit");
    case "stripe":
      return unimplemented("stripe");
    default:
      return simulated;
  }
}

export function recordInvoice(input: {
  userId: string;
  amountCents: number;
  kind: string;
  status: string;
  provider: string;
  providerRef: string;
}) {
  const id = newId();
  getDb()
    .prepare(
      `INSERT INTO invoices (id, user_id, amount_cents, kind, status, provider, provider_ref, created_at, paid_at)
       VALUES (?,?,?,?,?,?,?,?,?)`,
    )
    .run(
      id,
      input.userId,
      input.amountCents,
      input.kind,
      input.status,
      input.provider,
      input.providerRef,
      nowIso(),
      input.status === "paid" ? nowIso() : null,
    );
  return id;
}

export function planForSlug(slug: string): Plan | null {
  return (getDb().prepare("SELECT * FROM plans WHERE slug = ? AND is_active = 1").get(slug) as
    | Plan
    | undefined) ?? null;
}
