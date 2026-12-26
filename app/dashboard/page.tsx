import Link from "next/link";
import { requireUser } from "@/lib/session";
import { getActiveSubscription, balanceCents } from "@/lib/billing";
import { listKeys } from "@/lib/keys";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function Overview() {
  const user = await requireUser();
  const sub = getActiveSubscription(user.id);
  const balance = balanceCents(user.id);
  const keys = listKeys(user.id).filter((k) => k.is_active);
  const db = getDb();

  const monthStart = new Date();
  monthStart.setUTCDate(1);
  monthStart.setUTCHours(0, 0, 0, 0);

  const month = db
    .prepare(
      `SELECT COUNT(*) AS requests, COALESCE(SUM(cost_cents),0) AS spend,
              COALESCE(SUM(prompt_tokens),0) AS pin, COALESCE(SUM(completion_tokens),0) AS pout
       FROM usage_events WHERE user_id = ? AND created_at >= ?`,
    )
    .get(user.id, monthStart.toISOString()) as {
    requests: number;
    spend: number;
    pin: number;
    pout: number;
  };

  const recent = db
    .prepare(
      `SELECT model, prompt_tokens, completion_tokens, cost_cents, status, created_at
       FROM usage_events WHERE user_id = ? ORDER BY created_at DESC LIMIT 8`,
    )
    .all(user.id) as Array<{
    model: string;
    prompt_tokens: number;
    completion_tokens: number;
    cost_cents: number;
    status: string;
    created_at: string;
  }>;

  const allowance = sub?.plan.credit_cents ?? 0;
  const usedPct = allowance > 0 ? Math.min(100, (month.spend / allowance) * 100) : 0;

  return (
    <>
      <div className="page-head">
        <div>
          <p className="mono" style={{ marginBottom: "0.5rem" }}>
            Overview
          </p>
          <h1 className="h2">{user.name ? `Hi, ${user.name}.` : "Account overview"}</h1>
        </div>
        <div className="row">
          <Link href="/dashboard/keys" className="btn btn-sm">
            New key
          </Link>
          <Link href="/dashboard/playground" className="btn btn-sm btn-primary">
            Open playground
          </Link>
        </div>
      </div>

      <div className="stats">
        <div className="stat">
          <span className="mono">Balance</span>
          <span className="stat-value">${(balance / 100).toFixed(2)}</span>
        </div>
        <div className="stat">
          <span className="mono">Plan</span>
          <span className="stat-value">{sub ? sub.plan.name : "Pay as you go"}</span>
        </div>
        <div className="stat">
          <span className="mono">Spent this month</span>
          <span className="stat-value">${(month.spend / 100).toFixed(2)}</span>
        </div>
        <div className="stat">
          <span className="mono">Requests this month</span>
          <span className="stat-value">{month.requests.toLocaleString()}</span>
        </div>
      </div>

      <div className="stack">
        {sub && (
          <section className="panel">
            <div className="panel-head">
              <span className="mono">Allowance · {sub.plan.name}</span>
              <span className="mono">
                renews {new Date(sub.current_period_end).toLocaleDateString("en-GB")}
              </span>
            </div>
            <div className="panel-body stack" style={{ gap: "0.75rem" }}>
              <div className="row-between">
                <span className="dim" style={{ fontSize: "0.9rem" }}>
                  ${(month.spend / 100).toFixed(2)} of ${(allowance / 100).toFixed(2)} used
                </span>
                <span className="mono">{usedPct.toFixed(1)}%</span>
              </div>
              <div className="bar">
                <span style={{ width: `${usedPct}%` }} />
              </div>
            </div>
          </section>
        )}

        <section className="panel">
          <div className="panel-head">
            <span className="mono">Recent requests</span>
            <Link href="/dashboard/usage" className="mono accent">
              All usage
            </Link>
          </div>
          {recent.length === 0 ? (
            <p className="empty">
              No requests yet. Create a key and call{" "}
              <span className="inline-code">/v1/chat/completions</span>.
            </p>
          ) : (
            <div className="table-scroll" style={{ border: 0 }}>
              <table className="table">
                <thead>
                  <tr>
                    <th>Model</th>
                    <th className="num">In</th>
                    <th className="num">Out</th>
                    <th className="num">Cost</th>
                    <th>Status</th>
                    <th className="num">When</th>
                  </tr>
                </thead>
                <tbody>
                  {recent.map((r, i) => (
                    <tr key={i}>
                      <td className="model-id">{r.model}</td>
                      <td className="num">{r.prompt_tokens.toLocaleString()}</td>
                      <td className="num">{r.completion_tokens.toLocaleString()}</td>
                      <td className="num">${(r.cost_cents / 100).toFixed(4)}</td>
                      <td>
                        <span className={`badge ${r.status === "ok" ? "badge-ok" : ""}`}>{r.status}</span>
                      </td>
                      <td className="num">{new Date(r.created_at).toLocaleTimeString("en-GB")}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="panel">
          <div className="panel-head">
            <span className="mono">Active keys</span>
            <Link href="/dashboard/keys" className="mono accent">
              Manage
            </Link>
          </div>
          <div className="panel-body">
            {keys.length === 0 ? (
              <p className="dim" style={{ margin: 0, fontSize: "0.9rem" }}>
                No active keys yet.
              </p>
            ) : (
              <div className="row" style={{ gap: "0.5rem" }}>
                {keys.map((k) => (
                  <span key={k.id} className="badge badge-accent">
                    {k.name} · {k.key_prefix}…
                  </span>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>
    </>
  );
}
