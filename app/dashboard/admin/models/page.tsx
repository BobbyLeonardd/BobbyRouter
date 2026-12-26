"use client";

import { useEffect, useState } from "react";

type Model = {
  id: string;
  provider: string;
  display_name: string;
  public_name: string | null;
  input_cents_per_mtok: number;
  output_cents_per_mtok: number;
  is_enabled: number;
  is_featured: number;
};

export default function AdminModels() {
  const [models, setModels] = useState<Model[]>([]);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // New model form
  const [nid, setNid] = useState("");
  const [nprovider, setNprovider] = useState("");
  const [nname, setNname] = useState("");
  const [nin, setNin] = useState("30");
  const [nout, setNout] = useState("120");

  async function load() {
    const res = await fetch("/api/admin/models");
    const data = await res.json();
    setModels(data.models ?? []);
  }

  useEffect(() => {
    load();
  }, []);

  async function save(id: string, patch: Partial<Model>) {
    setBusy(id);
    setMsg(null);
    setError(null);
    try {
      const res = await fetch("/api/admin/models", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id, ...patch }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Update failed.");
        return;
      }
      setModels((prev) => prev.map((m) => (m.id === id ? { ...m, ...patch } : m)));
      setMsg(`Saved ${id}.`);
    } finally {
      setBusy(null);
    }
  }

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    setError(null);
    const res = await fetch("/api/admin/models", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        id: nid,
        provider: nprovider,
        display_name: nname || nid,
        input_cents_per_mtok: Number(nin),
        output_cents_per_mtok: Number(nout),
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error ?? "Could not add model.");
      return;
    }
    setMsg(`Added ${nid}.`);
    setNid("");
    setNname("");
    setNprovider("");
    await load();
  }

  async function remove(id: string) {
    if (!confirm(`Remove ${id} from the catalog? Existing usage history is kept.`)) return;
    const res = await fetch(`/api/admin/models?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      setError("Could not remove model.");
      return;
    }
    setMsg(`Removed ${id}.`);
    await load();
  }

  const filtered = q
    ? models.filter(
        (m) =>
          m.id.toLowerCase().includes(q.toLowerCase()) ||
          m.provider.toLowerCase().includes(q.toLowerCase()) ||
          (m.public_name ?? "").toLowerCase().includes(q.toLowerCase()),
      )
    : models;

  return (
    <>
      <div className="page-head">
        <div>
          <p className="mono" style={{ marginBottom: "0.5rem" }}>
            Admin / Catalog
          </p>
          <h1 className="h2">Model pricing.</h1>
        </div>
        <input
          className="input"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Filter by model or provider"
          style={{ minWidth: 260 }}
        />
      </div>

      {msg && <div className="alert alert-ok" style={{ marginBottom: "1rem" }}>{msg}</div>}
      {error && <div className="alert alert-error" style={{ marginBottom: "1rem" }}>{error}</div>}

      <form onSubmit={create} className="panel" style={{ marginBottom: "1.5rem" }}>
        <div className="panel-head">
          <span className="mono">Add model</span>
          <span className="mono">id must match 9router exactly</span>        </div>
        <div className="panel-body row" style={{ gap: "1rem", alignItems: "flex-end" }}>
          <div className="field" style={{ flex: "2 1 220px" }}>
            <label htmlFor="m-id">Model id</label>
            <input id="m-id" className="input" value={nid} onChange={(e) => setNid(e.target.value)} placeholder="netra" required />
          </div>
          <div className="field" style={{ flex: "1 1 130px" }}>
            <label htmlFor="m-provider">Provider</label>
            <input id="m-provider" className="input" value={nprovider} onChange={(e) => setNprovider(e.target.value)} placeholder="custom" />
          </div>
          <div className="field" style={{ flex: "1 1 160px" }}>
            <label htmlFor="m-name">Display name</label>
            <input id="m-name" className="input" value={nname} onChange={(e) => setNname(e.target.value)} placeholder="Same as id" />
          </div>
          <div className="field" style={{ flex: "0 1 100px" }}>
            <label htmlFor="m-in">Input ¢/1M</label>
            <input id="m-in" className="input" value={nin} onChange={(e) => setNin(e.target.value)} inputMode="decimal" />
          </div>
          <div className="field" style={{ flex: "0 1 100px" }}>
            <label htmlFor="m-out">Output ¢/1M</label>
            <input id="m-out" className="input" value={nout} onChange={(e) => setNout(e.target.value)} inputMode="decimal" />
          </div>
          <button className="btn btn-primary" type="submit">
            Add
          </button>
        </div>
      </form>

      <div className="panel">
        <div className="table-scroll" style={{ border: 0 }}>
          <table className="table">
            <thead>
              <tr>
                <th>Public name</th>
                <th>Upstream id</th>
                <th className="num">Input ¢/1M</th>
                <th className="num">Output ¢/1M</th>
                <th>State</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {filtered.slice(0, 200).map((m) => (
                <PriceRow key={m.id} model={m} busy={busy === m.id} onSave={save} onRemove={remove} />
              ))}
            </tbody>
          </table>
        </div>
        {filtered.length > 200 && (
          <p className="empty">Showing first 200 of {filtered.length}. Narrow the filter.</p>
        )}
      </div>
    </>
  );
}

function PriceRow({
  model,
  busy,
  onSave,
  onRemove,
}: {
  model: Model;
  busy: boolean;
  onSave: (id: string, patch: Partial<Model>) => void;
  onRemove: (id: string) => void;
}) {
  const [inp, setInp] = useState(String(model.input_cents_per_mtok));
  const [out, setOut] = useState(String(model.output_cents_per_mtok));

  return (
    <tr>
      <td className="model-id">{model.public_name ?? model.display_name}</td>
      <td className="faint" style={{ fontFamily: "var(--font-mono), monospace", fontSize: "0.72rem" }}>
        {model.id}
      </td>
      <td className="num">
        <input
          className="input"
          style={{ width: 88, height: 30, textAlign: "right" }}
          value={inp}
          onChange={(e) => setInp(e.target.value)}
          inputMode="decimal"
          aria-label={`Input price for ${model.display_name}`}
        />
      </td>
      <td className="num">
        <input
          className="input"
          style={{ width: 88, height: 30, textAlign: "right" }}
          value={out}
          onChange={(e) => setOut(e.target.value)}
          inputMode="decimal"
          aria-label={`Output price for ${model.display_name}`}
        />
      </td>
      <td>
        <div className="row" style={{ gap: "0.35rem" }}>
          <button
            className={`badge ${model.is_enabled ? "badge-ok" : "badge-off"}`}
            onClick={() => onSave(model.id, { is_enabled: model.is_enabled ? 0 : 1 })}
          >
            {model.is_enabled ? "on" : "off"}
          </button>
          <button
            className={`badge ${model.is_featured ? "badge-accent" : ""}`}
            onClick={() => onSave(model.id, { is_featured: model.is_featured ? 0 : 1 })}
          >
            {model.is_featured ? "featured" : "feature"}
          </button>
        </div>
      </td>
      <td style={{ textAlign: "right" }}>
        <div className="row" style={{ gap: "0.35rem", justifyContent: "flex-end" }}>
          <button
            className="btn btn-sm"
            disabled={busy}
            onClick={() =>
              onSave(model.id, {
                input_cents_per_mtok: Number(inp),
                output_cents_per_mtok: Number(out),
              })
            }
          >
            {busy ? "…" : "Save"}
          </button>
          <button className="btn btn-sm btn-danger" onClick={() => onRemove(model.id)}>
            Del
          </button>
        </div>
      </td>
    </tr>
  );
}
