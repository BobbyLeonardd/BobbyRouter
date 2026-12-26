"use client";

import { useEffect, useState } from "react";

type User = {
  id: string;
  email: string;
  name: string | null;
  role: string;
  created_at: string;
  balance_cents: number;
  plan: { id: string; name: string; ends_at: string } | null;
};

type Plan = { id: string; slug: string; name: string };

export default function AdminUsersPage() {
  const [users, setUsers] = useState<User[]>([]);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [grant, setGrant] = useState("5");

  async function load() {
    const [uRes, pRes] = await Promise.all([fetch("/api/admin/users"), fetch("/api/billing")]);
    const u = await uRes.json();
    const p = await pRes.json();
    setUsers(u.users ?? []);
    setPlans(p.plans ?? []);
  }

  useEffect(() => {
    load();
  }, []);

  async function act(id: string, payload: Record<string, unknown>, label: string) {
    setBusy(id);
    setError(null);
    setMsg(null);
    try {
      const res = await fetch("/api/admin/users", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id, ...payload }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Action failed.");
        return;
      }
      setMsg(label);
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
            Admin / Users
          </p>
          <h1 className="h2">{users.length} accounts.</h1>
        </div>
        <div className="row">
          <span className="mono">Grant $</span>
          <input
            className="input"
            value={grant}
            onChange={(e) => setGrant(e.target.value)}
            inputMode="decimal"
            style={{ width: 90 }}
            aria-label="Grant amount in dollars"
          />
        </div>
      </div>

      {msg && <div className="alert alert-ok" style={{ marginBottom: "1rem" }}>{msg}</div>}
      {error && <div className="alert alert-error" style={{ marginBottom: "1rem" }}>{error}</div>}

      <div className="panel">
        <div className="table-scroll" style={{ border: 0 }}>
          <table className="table">
            <thead>
              <tr>
                <th>Email</th>
                <th>Role</th>
                <th>Plan</th>
                <th className="num">Balance</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id}>
                  <td>
                    <div className="model-id">{u.email}</div>
                    {u.name && <div className="faint" style={{ fontSize: "0.78rem" }}>{u.name}</div>}
                  </td>
                  <td>
                    <button
                      className={`badge ${u.role === "admin" ? "badge-accent" : ""}`}
                      disabled={busy === u.id}
                      onClick={() =>
                        act(u.id, { action: "set_role", role: u.role === "admin" ? "user" : "admin" }, `Role updated for ${u.email}.`)
                      }
                    >
                      {u.role}
                    </button>
                  </td>
                  <td>
                    <select
                      className="input"
                      style={{ height: 30, fontSize: "0.8rem" }}
                      value={u.plan?.id ?? ""}
                      disabled={busy === u.id}
                      onChange={(e) => {
                        const plan = plans.find((p) => p.id === e.target.value);
                        if (plan) act(u.id, { action: "set_plan", planSlug: plan.slug }, `${u.email} set to ${plan.name}.`);
                      }}
                      aria-label={`Plan for ${u.email}`}
                    >
                      <option value="">Pay as you go</option>
                      {plans.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="num">${(u.balance_cents / 100).toFixed(2)}</td>
                  <td>
                    <div className="row" style={{ gap: "0.35rem" }}>
                      <button
                        className="btn btn-sm"
                        disabled={busy === u.id}
                        onClick={() =>
                          act(
                            u.id,
                            { action: "grant_credit", amount_cents: Math.round(Number(grant) * 100) },
                            `Granted $${Number(grant).toFixed(2)} to ${u.email}.`,
                          )
                        }
                      >
                        +${Number(grant || 0).toFixed(0)}
                      </button>
                      <button
                        className="btn btn-sm btn-danger"
                        disabled={busy === u.id}
                        onClick={() => {
                          if (!confirm(`Revoke all active keys for ${u.email}?`)) return;
                          act(u.id, { action: "revoke_keys" }, `Keys revoked for ${u.email}.`);
                        }}
                      >
                        Revoke keys
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
