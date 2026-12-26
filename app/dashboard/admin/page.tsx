import Link from "next/link";
import { requireAdmin } from "@/lib/session";
import { getDb } from "@/lib/db";
import { balanceCents } from "@/lib/billing";
import { SyncModelsButton } from "@/components/sync-models-button";

export const dynamic = "force-dynamic";

export default async function AdminHome() {
  await requireAdmin();
  const db = getDb();

  const users = db.prepare("SELECT COUNT(*) AS n FROM users").get() as { n: number };
  const keys = db.prepare("SELECT COUNT(*) AS n FROM api_keys WHERE is_active = 1").get() as { n: number };
  const models = db.prepare("SELECT COUNT(*) AS n FROM model_prices").get() as { n: number };
  const monthStart = new Date();
  monthStart.setUTCDate(1);
  monthStart.setUTCHours(0, 0, 0, 0);

  const revenue = db
    .prepare("SELECT COALESCE(SUM(amount_cents),0) AS total FROM invoices WHERE status = 'paid' AND created_at >= ?")
    .get(monthStart.toISOString()) as { total: number };
  const spend = db
    .prepare("SELECT COALESCE(SUM(cost_cents),0) AS total FROM usage_events WHERE created_at >= ?")
    .get(monthStart.toISOString()) as { total: number };
  const reqs = db
    .prepare("SELECT COUNT(*) AS n FROM usage_events WHERE created_at >= ?")
    .get(monthStart.toISOString()) as { n: number };

  const recentUsers = db
    .prepare("SELECT id, email, name, role, created_at FROM users ORDER BY created_at DESC LIMIT 6")
    .all() as Array<{ id: string; email: string; name: string | null; role: string; created_at: string }>;

  return (
    <>
      <div className="page-head">
        <div>
          <p className="mono" style={{ marginBottom: "0.5rem" }}>
            Admin
          </p>
          <h1 className="h2">Control plane.</h1>
        </div>
        <SyncModelsButton />
      </div>

      <div className="stats">
        <div className="stat">
          <span className="mono">Revenue MTD</span>
          <span className="stat-value">${(revenue.total / 100).toFixed(2)}</span>
        </div>
        <div className="stat">
          <span className="mono">Upstream spend MTD</span>
          <span className="stat-value">${(spend.total / 100).toFixed(2)}</span>
        </div>
        <div className="stat">
          <span className="mono">Requests MTD</span>
          <span className="stat-value">{reqs.n.toLocaleString()}</span>
        </div>
        <div className="stat">
          <span className="mono">Users / keys / models</span>
          <span className="stat-value">
            {users.n} / {keys.n} / {models.n}
          </span>
        </div>
      </div>

      <div className="stack">
        <section className="panel">
          <div className="panel-head">
            <span className="mono">Gross margin MTD</span>
          </div>
          <div className="panel-body">
            <p className="h3">
              {revenue.total > 0
                ? `${(((revenue.total - spend.total) / revenue.total) * 100).toFixed(1)}% margin`
                : "No revenue yet"}
            </p>
            <p className="dim" style={{ margin: "0.4rem 0 0", fontSize: "0.9rem" }}>
              Revenue ${(revenue.total / 100).toFixed(2)} − upstream ${(spend.total / 100).toFixed(2)}.
              Upstream cost is estimated from token counts at catalog rates.
            </p>
          </div>
        </section>

        <section className="panel">
          <div className="panel-head">
            <span className="mono">Newest users</span>
            <Link href="/dashboard/admin/users" className="mono accent">
              All users
            </Link>
          </div>
          <div className="table-scroll" style={{ border: 0 }}>
            <table className="table">
              <thead>
                <tr>
                  <th>Email</th>
                  <th>Name</th>
                  <th>Role</th>
                  <th className="num">Balance</th>
                  <th className="num">Joined</th>
                </tr>
              </thead>
              <tbody>
                {recentUsers.map((u) => (
                  <tr key={u.id}>
                    <td className="model-id">{u.email}</td>
                    <td className="dim">{u.name ?? "—"}</td>
                    <td>
                      <span className={`badge ${u.role === "admin" ? "badge-accent" : ""}`}>{u.role}</span>
                    </td>
                    <td className="num">${(balanceCents(u.id) / 100).toFixed(2)}</td>
                    <td className="num">{new Date(u.created_at).toLocaleDateString("en-GB")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </>
  );
}
