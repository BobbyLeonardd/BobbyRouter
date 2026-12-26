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
  is_active: number;
  features: string[];
};

export default function AdminPlans() {
  const [plans, setPlans] = useState<Plan[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [slug, setSlug] = useState("");
  const [name, setName] = useState("");
  const [price, setPrice] = useState("19");
  const [credit, setCredit] = useState("20");
  const [rpm, setRpm] = useState("120");
  const [keys, setKeys] = useState("5");
  const [features, setFeatures] = useState("");

  async function load() {
    const res = await fetch("/api/admin/plans");
    const data = await res.json();
    setPlans(data.plans ?? []);
  }

  useEffect(() => {
    load();
  }, []);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    setError(null);
    const res = await fetch("/api/admin/plans", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        slug,
        name,
        price_cents: Math.round(Number(price) * 100),
        credit_cents: Math.round(Number(credit) * 100),
        rate_limit_rpm: Number(rpm),
        max_keys: Number(keys),
        features: features.split(",").map((f) => f.trim()).filter(Boolean),
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error ?? "Could not create plan.");
      return;
    }
    setMsg(`Created ${slug}.`);
    setSlug("");
    setName("");
    setFeatures("");
    await load();
  }

  return (
    <>
      <div className="page-head">
        <div>
          <p className="mono" style={{ marginBottom: "0.5rem" }}>
            Admin / Plans
          </p>
          <h1 className="h2">Pricing table.</h1>
        </div>
      </div>

      {msg && <div className="alert alert-ok" style={{ marginBottom: "1rem" }}>{msg}</div>}
      {error && <div className="alert alert-error" style={{ marginBottom: "1rem" }}>{error}</div>}

      <form onSubmit={create} className="panel" style={{ marginBottom: "1.5rem" }}>
        <div className="panel-head">
          <span className="mono">New plan</span>
          <span className="mono">slug is permanent</span>
        </div>
        <div className="panel-body stack">
          <div className="row" style={{ gap: "1rem", alignItems: "flex-end" }}>
            <div className="field" style={{ flex: "1 1 140px" }}>
              <label htmlFor="p-slug">Slug</label>
              <input id="p-slug" className="input" value={slug} onChange={(e) => setSlug(e.target.value)} placeholder="team" required />
            </div>
            <div className="field" style={{ flex: "1 1 160px" }}>
              <label htmlFor="p-name">Name</label>
              <input id="p-name" className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Team" required />
            </div>
            <div className="field" style={{ flex: "0 1 100px" }}>
              <label htmlFor="p-price">Price $/mo</label>
              <input id="p-price" className="input" value={price} onChange={(e) => setPrice(e.target.value)} inputMode="decimal" />
            </div>
            <div className="field" style={{ flex: "0 1 110px" }}>
              <label htmlFor="p-credit">Credit $</label>
              <input id="p-credit" className="input" value={credit} onChange={(e) => setCredit(e.target.value)} inputMode="decimal" />
            </div>
            <div className="field" style={{ flex: "0 1 90px" }}>
              <label htmlFor="p-rpm">RPM</label>
              <input id="p-rpm" className="input" value={rpm} onChange={(e) => setRpm(e.target.value)} inputMode="numeric" />
            </div>
            <div className="field" style={{ flex: "0 1 100px" }}>
              <label htmlFor="p-keys">Max keys</label>
              <input id="p-keys" className="input" value={keys} onChange={(e) => setKeys(e.target.value)} inputMode="numeric" />
            </div>
          </div>
          <div className="row" style={{ gap: "1rem", alignItems: "flex-end" }}>
            <div className="field" style={{ flex: 1 }}>
              <label htmlFor="p-features">Features (comma separated)</label>
              <input
                id="p-features"
                className="input"
                value={features}
                onChange={(e) => setFeatures(e.target.value)}
                placeholder="Priority routing, Usage exports"
              />
            </div>
            <button className="btn btn-primary" type="submit">
              Create plan
            </button>
          </div>
        </div>
      </form>

      <div className="stack">
        {plans.map((p) => (
          <PlanEditor key={p.id} plan={p} onSaved={load} />
        ))}
      </div>
    </>
  );
}

function PlanEditor({ plan, onSaved }: { plan: Plan; onSaved: () => void }) {
  const [name, setName] = useState(plan.name);
  const [price, setPrice] = useState(String(plan.price_cents / 100));
  const [credit, setCredit] = useState(String(plan.credit_cents / 100));
  const [rpm, setRpm] = useState(String(plan.rate_limit_rpm));
  const [keys, setKeys] = useState(String(plan.max_keys));
  const [feats, setFeats] = useState(plan.features.join(", "));
  const [active, setActive] = useState(Boolean(plan.is_active));
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function save(overrides: Record<string, unknown> = {}) {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/admin/plans", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          id: plan.id,
          name,
          price_cents: Math.round(Number(price) * 100),
          credit_cents: Math.round(Number(credit) * 100),
          rate_limit_rpm: Number(rpm),
          max_keys: Number(keys),
          features: feats.split(",").map((f) => f.trim()).filter(Boolean),
          is_active: active ? 1 : 0,
          ...overrides,
        }),
      });
      const data = await res.json();
      setMsg(res.ok ? "Saved." : data.error ?? "Save failed.");
      if (res.ok) onSaved();
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel">
      <div className="panel-head">
        <span className="mono">
          {plan.slug} {msg && `· ${msg}`}
        </span>
        <div className="row">
          <button
            className={`badge ${active ? "badge-ok" : "badge-off"}`}
            onClick={() => {
              const next = !active;
              setActive(next);
              save({ is_active: next ? 1 : 0 });
            }}
          >
            {active ? "active" : "hidden"}
          </button>
          <button className="btn btn-sm" onClick={() => save()} disabled={busy}>
            {busy ? "Saving…" : "Save"}
          </button>
        </div>
      </div>
      <div className="panel-body stack">
        <div className="row" style={{ gap: "1rem", alignItems: "flex-end" }}>
          <div className="field" style={{ flex: "1 1 160px" }}>
            <label htmlFor={`name-${plan.id}`}>Name</label>
            <input id={`name-${plan.id}`} className="input" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="field" style={{ flex: "0 1 110px" }}>
            <label htmlFor={`price-${plan.id}`}>Price $/mo</label>
            <input id={`price-${plan.id}`} className="input" value={price} onChange={(e) => setPrice(e.target.value)} inputMode="decimal" />
          </div>
          <div className="field" style={{ flex: "0 1 120px" }}>
            <label htmlFor={`credit-${plan.id}`}>Credit $</label>
            <input id={`credit-${plan.id}`} className="input" value={credit} onChange={(e) => setCredit(e.target.value)} inputMode="decimal" />
          </div>
          <div className="field" style={{ flex: "0 1 100px" }}>
            <label htmlFor={`rpm-${plan.id}`}>RPM</label>
            <input id={`rpm-${plan.id}`} className="input" value={rpm} onChange={(e) => setRpm(e.target.value)} inputMode="numeric" />
          </div>
          <div className="field" style={{ flex: "0 1 100px" }}>
            <label htmlFor={`keys-${plan.id}`}>Max keys</label>
            <input id={`keys-${plan.id}`} className="input" value={keys} onChange={(e) => setKeys(e.target.value)} inputMode="numeric" />
          </div>
        </div>
        <div className="field">
          <label htmlFor={`feat-${plan.id}`}>Features (comma separated)</label>
          <input id={`feat-${plan.id}`} className="input" value={feats} onChange={(e) => setFeats(e.target.value)} />
        </div>
      </div>
    </section>
  );
}
