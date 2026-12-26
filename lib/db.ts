import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

const DB_PATH = process.env.DATABASE_PATH
  ? resolve(process.env.DATABASE_PATH)
  : join(process.cwd(), "data", "bobbyrouter.db");

let db: DatabaseSync | null = null;

export function getDb(): DatabaseSync {
  if (db) return db;
  mkdirSync(dirname(DB_PATH), { recursive: true });
  db = new DatabaseSync(DB_PATH);
  db.exec("PRAGMA journal_mode = WAL");
  db.exec("PRAGMA foreign_keys = ON");
  migrate(db);
  ensureColumns(db);
  seed(db);
  return db;
}

/** Additive migrations for databases created before a column existed. */
function ensureColumns(d: DatabaseSync) {
  const cols = d.prepare("PRAGMA table_info(model_prices)").all() as Array<{ name: string }>;
  if (!cols.some((c) => c.name === "public_name")) {
    d.exec("ALTER TABLE model_prices ADD COLUMN public_name TEXT");
  }
}

/** Idempotent seed. Prices are editable from the admin panel. */
function seed(d: DatabaseSync) {
  const row = d.prepare("SELECT COUNT(*) AS n FROM plans").get() as { n: number };
  if (row.n > 0) return;
  const insert = d.prepare(
    `INSERT INTO plans (id, slug, name, price_cents, interval, credit_cents, rate_limit_rpm, max_keys, features, sort)
     VALUES (?,?,?,?,?,?,?,?,?,?)`,
  );
  const t = new Date().toISOString();
  insert.run(crypto.randomUUID(), "starter", "Starter", 900, "month", 1000, 60, 3,
    JSON.stringify(["Standard routing", "Email support"]), 1);
  insert.run(crypto.randomUUID(), "pro", "Pro", 2900, "month", 3500, 300, 10,
    JSON.stringify(["Priority routing", "Usage exports", "Email support"]), 2);
  insert.run(crypto.randomUUID(), "scale", "Scale", 9900, "month", 14000, 1000, 50,
    JSON.stringify(["Highest rate limits", "Dedicated fallback chain", "Priority support"]), 3);
  d.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)").run("seeded_at", t);
}

function migrate(d: DatabaseSync) {
  d.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      name TEXT,
      avatar_url TEXT,
      password_hash TEXT,
      google_sub TEXT UNIQUE,
      role TEXT NOT NULL DEFAULT 'user',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS plans (
      id TEXT PRIMARY KEY,
      slug TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      price_cents INTEGER NOT NULL,
      interval TEXT NOT NULL DEFAULT 'month',
      credit_cents INTEGER NOT NULL,
      rate_limit_rpm INTEGER NOT NULL DEFAULT 60,
      max_keys INTEGER NOT NULL DEFAULT 3,
      features TEXT NOT NULL DEFAULT '[]',
      sort INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS subscriptions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      plan_id TEXT NOT NULL REFERENCES plans(id),
      status TEXT NOT NULL,
      current_period_start TEXT NOT NULL,
      current_period_end TEXT NOT NULL,
      cancel_at_period_end INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS api_keys (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      key_prefix TEXT NOT NULL,
      key_hash TEXT UNIQUE NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      last_used_at TEXT,
      created_at TEXT NOT NULL,
      revoked_at TEXT
    );

    CREATE TABLE IF NOT EXISTS credit_ledger (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      delta_cents REAL NOT NULL,
      kind TEXT NOT NULL,
      ref TEXT,
      note TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS usage_events (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      api_key_id TEXT,
      model TEXT NOT NULL,
      upstream_model TEXT,
      prompt_tokens INTEGER NOT NULL DEFAULT 0,
      completion_tokens INTEGER NOT NULL DEFAULT 0,
      cost_cents REAL NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'ok',
      latency_ms INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS model_prices (
      id TEXT PRIMARY KEY,
      provider TEXT NOT NULL,
      display_name TEXT NOT NULL,
      public_name TEXT,
      input_cents_per_mtok REAL NOT NULL,
      output_cents_per_mtok REAL NOT NULL,
      context_window INTEGER,
      is_enabled INTEGER NOT NULL DEFAULT 1,
      is_featured INTEGER NOT NULL DEFAULT 0,
      sort INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS invoices (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      amount_cents INTEGER NOT NULL,
      kind TEXT NOT NULL,
      status TEXT NOT NULL,
      provider TEXT NOT NULL,
      provider_ref TEXT,
      created_at TEXT NOT NULL,
      paid_at TEXT
    );

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_usage_user_time ON usage_events(user_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_ledger_user ON credit_ledger(user_id);
    CREATE INDEX IF NOT EXISTS idx_keys_hash ON api_keys(key_hash);
    CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
  `);
}

export function nowIso() {
  return new Date().toISOString();
}

export function newId(prefix = "") {
  return prefix + crypto.randomUUID();
}
