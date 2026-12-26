import { requireUser } from "@/lib/session";
import { getDb } from "@/lib/db";
import { markup } from "@/lib/models";

export const dynamic = "force-dynamic";

export default async function UsagePage() {
  const user = await requireUser();
  const db = getDb();

  const since = new Date(Date.now() - 30 * 864e5).toISOString();

  const daily = db
    .prepare(
      `SELECT substr(created_at, 1, 10) AS day,
              COUNT(*) AS requests,
              COALESCE(SUM(cost_cents),0) AS spend,
              COALESCE(SUM(prompt_tokens),0) AS pin,
              COALESCE(SUM(completion_tokens),0) AS pout
       FROM usage_events WHERE user_id = ? AND created_at >= ?
       GROUP BY day ORDER BY day DESC`,
    )
    .all(user.id, since) as Array<{
    day: string;
    requests: number;
    spend: number;
    pin: number;
    pout: number;
  }>;

  const byModel = db
    .prepare(
      `SELECT model, COUNT(*) AS requests, COALESCE(SUM(cost_cents),0) AS spend,
              COALESCE(SUM(prompt_tokens),0) AS pin, COALESCE(SUM(completion_tokens),0) AS pout
       FROM usage_events WHERE user_id = ? AND created_at >= ?
       GROUP BY model ORDER BY spend DESC LIMIT 12`,
    )
    .all(user.id, since) as Array<{
    model: string;
    requests: number;
    spend: number;
    pin: number;
    pout: number;
  }>;

  const total = daily.reduce((a, d) => a + d.spend, 0);
  const requests = daily.reduce((a, d) => a + d.requests, 0);
  const maxSpend = Math.max(1, ...daily.map((d) => d.spend));
  const m = markup();

  return (
    <>
      <div className="page-head">
        <div>
          <p className="mono" style={{ marginBottom: "0.5rem" }}>
            Usage · last 30 days
          </p>
          <h1 className="h2">What you spent.</h1>
        </div>
        <span className="mono">markup ×{m.toFixed(2)}</span>
      </div>

      <div className="stats">
        <div className="stat">
          <span className="mono">Spend</span>
          <span className="stat-value">${(total / 100).toFixed(2)}</span>
        </div>
        <div className="stat">
          <span className="mono">Requests</span>
          <span className="stat-value">{requests.toLocaleString()}</span>
        </div>
        <div className="stat">
          <span className="mono">Input tokens</span>
          <span className="stat-value">
            {(daily.reduce((a, d) => a + d.pin, 0) / 1e6).toFixed(2)}M
          </span>
        </div>
        <div className="stat">
          <span className="mono">Output tokens</span>
          <span className="stat-value">
            {(daily.reduce((a, d) => a + d.pout, 0) / 1e6).toFixed(2)}M
          </span>
        </div>
      </div>

      <div className="stack">
        <section className="panel">
          <div className="panel-head">
            <span className="mono">Daily spend</span>
            <span className="mono">{daily.length} days with traffic</span>
          </div>
          <div className="panel-body">
            {daily.length === 0 ? (
              <p className="empty">No usage in this window.</p>
            ) : (
              <div className="stack" style={{ gap: "0.55rem" }}>
                {daily.slice(0, 14).map((d) => (
                  <div key={d.day} className="row" style={{ gap: "1rem" }}>
                    <span className="mono" style={{ width: "6.5rem", flexShrink: 0 }}>
                      {d.day}
                    </span>
                    <div className="bar" style={{ flex: 1 }}>
                      <span style={{ width: `${(d.spend / maxSpend) * 100}%` }} />
                    </div>
                    <span className="mono" style={{ width: "5rem", textAlign: "right", flexShrink: 0 }}>
                      ${(d.spend / 100).toFixed(3)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        <section className="panel">
          <div className="panel-head">
            <span className="mono">By model</span>
          </div>
          {byModel.length === 0 ? (
            <p className="empty">No usage in this window.</p>
          ) : (
            <div className="table-scroll" style={{ border: 0 }}>
              <table className="table">
                <thead>
                  <tr>
                    <th>Model</th>
                    <th className="num">Requests</th>
                    <th className="num">In</th>
                    <th className="num">Out</th>
                    <th className="num">Spend</th>
                  </tr>
                </thead>
                <tbody>
                  {byModel.map((r) => (
                    <tr key={r.model}>
                      <td className="model-id">{r.model}</td>
                      <td className="num">{r.requests.toLocaleString()}</td>
                      <td className="num">{r.pin.toLocaleString()}</td>
                      <td className="num">{r.pout.toLocaleString()}</td>
                      <td className="num">${(r.spend / 100).toFixed(4)}</td>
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
