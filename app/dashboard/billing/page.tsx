"use client";

import { useEffect, useState } from "react";

type Plan = {
  id: string;
  slug: string;
  name: string;
  price_cents: number;
  credit_cents: number;
  rate_limit_rpm: number;
  max_keys: number;
  features: string;
};

type Sub = { id: string; plan: Plan; current_period_end: string; cancel_at_period_end: number } | null;

export default function BillingPage() {
  const [plans, setPlans] = useState<Plan[]>([]);
  const [sub, setSub] = useState<Sub>(null);
  const [balance, setBalance] = useState(0);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [topup, setTopup] = useState("10");

  async function load() {
    const res = await fetch("/api/billing");
    const data = await res.json();
    setPlans(data.plans ?? []);
    setSub(data.subscription ?? null);
    setBalance(data.balance ?? 0);
  }

  useEffect(() => {
    load();
  }, []);

  async function act(kind: string, payload: Record<string, unknown>) {
    setBusy(kind);
    setError(null);
    setMsg(null);
    try {
      const res = await fetch("/api/billing", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ kind, ...payload }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Action failed.");
        return;
      }
      setMsg(data.message ?? "Done.");
      await load();
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      <div className="page-head">
        <div>
          <p className="mono" style={{ marginBottom: "0.5rem" }}>
            Billing
          </p>
          <h1 className="h2">Plan and credit.</h1>
        </div>
        <div className="row">
          <span className="mono">Balance</span>
          <span className="stat-value" style={{ fontSize: "1.5rem" }}>
            ${(balance / 100).toFixed(2)}
          </span>
        </div>
      </div>

      {msg && <div className="alert alert-ok" style={{ marginBottom: "1rem" }}>{msg}</div>}
      {error && <div className="alert alert-error" style={{ marginBottom: "1rem" }}>{error}</div>}

      <div className="stack">
        <section className="panel">
          <div className="panel-head">
            <span className="mono">Current subscription</span>
            <span className="mono">simulated payments</span>
          </div>
          <div className="panel-body">
            {sub ? (
              <div className="row-between">
                <div>
                  <p className="h3">{sub.plan.name}</p>
                  <p className="dim" style={{ margin: "0.35rem 0 0", fontSize: "0.9rem" }}>
                    ${(sub.plan.credit_cents / 100).toFixed(0)} credit / month ·{" "}
                    {sub.plan.rate_limit_rpm} rpm · renews{" "}
                    {new Date(sub.current_period_end).toLocaleDateString("en-GB")}
                    {sub.cancel_at_period_end ? " · cancels at period end" : ""}
                  </p>
                </div>
                {!sub.cancel_at_period_end && (
                  <button
                    className="btn btn-sm btn-danger"
                    disabled={busy !== null}
                    onClick={() => act("cancel", {})}
                  >
                    Cancel renewal
                  </button>
                )}
              </div>
            ) : (
              <p className="dim" style={{ margin: 0 }}>
                Pay as you go. Pick a plan below for included monthly credit and higher limits.
              </p>
            )}
          </div>
        </section>

        <section className="panel">
          <div className="panel-head">
            <span className="mono">Top up credit</span>
          </div>
          <div className="panel-body row">
            <input
              className="input"
              type="number"
              min="5"
              max="1000"
              step="1"
              value={topup}
              onChange={(e) => setTopup(e.target.value)}
              style={{ width: 140 }}
              aria-label="Top up amount in dollars"
            />
            <button
              className="btn btn-primary"
              disabled={busy !== null}
              onClick={() => act("topup", { amount: Number(topup) })}
            >
              {busy === "topup" ? "Processing…" : `Add $${Number(topup || 0).toFixed(0)}`}
            </button>
            <span className="faint" style={{ fontSize: "0.85rem" }}>
              Simulated: credit is granted instantly.
            </span>
          </div>
        </section>

        <section>
          <div className="plans">
            {plans.map((p) => {
              const features: string[] = JSON.parse(p.features);
              const current = sub?.plan.id === p.id;
              return (
                <div key={p.id} className={`plan${p.slug === "pro" ? " featured" : ""}`}>
                  <div className="plan-name">
                    <span>{p.name}</span>
                    {current && <span className="accent">Current</span>}
                  </div>
                  <div className="plan-price">
                    ${(p.price_cents / 100).toFixed(0)}
                    <small>/mo</small>
                  </div>
                  <ul className="plan-features">
                    <li>${(p.credit_cents / 100).toFixed(0)} monthly credit</li>
                    <li>{p.rate_limit_rpm} requests / minute</li>
                    <li>Up to {p.max_keys} API keys</li>
                    {features.map((f) => (
                      <li key={f}>{f}</li>
                    ))}
                  </ul>
                  <button
                    className={`btn${p.slug === "pro" ? " btn-primary" : ""}`}
                    disabled={busy !== null || current}
                    onClick={() => act("subscribe", { planSlug: p.slug })}
                  >
                    {current ? "Active" : busy === "subscribe" ? "Working…" : `Switch to ${p.name}`}
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </>
  );
}
