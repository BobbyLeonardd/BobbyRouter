"use client";

import { useEffect, useState } from "react";

type Key = {
  id: string;
  name: string;
  prefix: string;
  active: boolean;
  createdAt: string;
  lastUsedAt: string | null;
};

export default function KeysPage() {
  const [keys, setKeys] = useState<Key[]>([]);
  const [name, setName] = useState("");
  const [fresh, setFresh] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);

  async function load() {
    const res = await fetch("/api/keys");
    const data = await res.json();
    setKeys(data.keys ?? []);
    setLoading(false);
  }

  useEffect(() => {
    load();
  }, []);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setFresh(null);
    setBusy(true);
    try {
      const res = await fetch("/api/keys", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Could not create key.");
        return;
      }
      setFresh(data.key);
      setName("");
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function revoke(id: string) {
    if (!confirm("Revoke this key? Requests using it will start failing immediately.")) return;
    await fetch(`/api/keys?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    await load();
  }

  return (
    <>
      <div className="page-head">
        <div>
          <p className="mono" style={{ marginBottom: "0.5rem" }}>
            API keys
          </p>
          <h1 className="h2">Keys</h1>
        </div>
      </div>

      <div className="stack">
        <form onSubmit={create} className="panel">
          <div className="panel-head">
            <span className="mono">Create key</span>
          </div>
          <div className="panel-body row">
            <input
              className="input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. production, laptop, ci"
              maxLength={60}
              required
              style={{ flex: "1 1 260px" }}
            />
            <button className="btn btn-primary" disabled={busy} type="submit">
              {busy ? "Creating…" : "Create"}
            </button>
          </div>
        </form>

        {error && <div className="alert alert-error">{error}</div>}

        {fresh && (
          <div className="key-reveal">
            <span className="mono" style={{ color: "var(--accent)" }}>
              Copy now — shown once
            </span>
            <code>{fresh}</code>
            <span className="faint" style={{ fontSize: "0.8rem" }}>
              Store it in your secret manager. Only a hash is kept on our side.
            </span>
          </div>
        )}

        <section className="panel">
          <div className="panel-head">
            <span className="mono">Your keys</span>
            <span className="mono">{keys.length} total</span>
          </div>
          {loading ? (
            <p className="empty">Loading…</p>
          ) : keys.length === 0 ? (
            <p className="empty">No keys yet. Create one above.</p>
          ) : (
            <div className="table-scroll" style={{ border: 0 }}>
              <table className="table">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Key</th>
                    <th>Status</th>
                    <th>Last used</th>
                    <th>Created</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {keys.map((k) => (
                    <tr key={k.id}>
                      <td>{k.name}</td>
                      <td className="model-id">{k.prefix}…</td>
                      <td>
                        <span className={`badge ${k.active ? "badge-ok" : "badge-off"}`}>
                          {k.active ? "active" : "revoked"}
                        </span>
                      </td>
                      <td className="dim">
                        {k.lastUsedAt ? new Date(k.lastUsedAt).toLocaleString("en-GB") : "never"}
                      </td>
                      <td className="dim">{new Date(k.createdAt).toLocaleDateString("en-GB")}</td>
                      <td style={{ textAlign: "right" }}>
                        {k.active && (
                          <button className="btn btn-sm btn-danger" onClick={() => revoke(k.id)}>
                            Revoke
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </>
  );
}
