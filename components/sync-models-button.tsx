"use client";

import { useState } from "react";

export function SyncModelsButton() {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  async function run() {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/admin/sync-models", { method: "POST" });
      const data = await res.json();
      setMsg(res.ok ? `Synced. ${data.total} models, ${data.added} new.` : data.error ?? "Sync failed.");
      if (res.ok) setTimeout(() => location.reload(), 900);
    } catch {
      setMsg("Network error.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="row">
      {msg && <span className="mono" style={{ textTransform: "none", letterSpacing: 0 }}>{msg}</span>}
      <button className="btn btn-sm" onClick={run} disabled={busy}>
        {busy ? "Syncing…" : "Sync from 9router"}
      </button>
    </div>
  );
}
