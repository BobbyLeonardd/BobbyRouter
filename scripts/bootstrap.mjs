#!/usr/bin/env node
/**
 * Bootstrap the first admin and optionally sync the model catalog.
 *
 *   node scripts/bootstrap.mjs --email you@example.com [--sync]
 *
 * Promotes an existing user to admin, or creates one with a generated password.
 * Prints the password once. Never run against a production DB you do not own.
 */
import { DatabaseSync } from "node:sqlite";
import { randomBytes, scryptSync } from "node:crypto";
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";

const args = process.argv.slice(2);
const arg = (name, fallback = null) => {
  const i = args.indexOf(`--${name}`);
  return i !== -1 ? args[i + 1] ?? fallback : fallback;
};

const email = arg("email");
const sync = args.includes("--sync");
const dbPath = resolve(process.env.DATABASE_PATH ?? join(process.cwd(), "data", "bobbyrouter.db"));

if (!email) {
  console.error("Usage: node scripts/bootstrap.mjs --email you@example.com [--sync]");
  process.exit(1);
}
if (!existsSync(dbPath)) {
  console.error(`No database at ${dbPath}. Start the app once so it can migrate.`);
  process.exit(1);
}

const db = new DatabaseSync(dbPath);
db.exec("PRAGMA foreign_keys = ON");

const existing = db.prepare("SELECT id, role FROM users WHERE email = ?").get(email.toLowerCase());
let password = null;

if (existing) {
  db.prepare("UPDATE users SET role = 'admin' WHERE id = ?").run(existing.id);
  console.log(`Promoted ${email} to admin (was ${existing.role}).`);
} else {
  password = randomBytes(12).toString("base64url");
  const salt = randomBytes(16).toString("hex");
  const hash = `${salt}:${scryptSync(password, salt, 64).toString("hex")}`;
  db.prepare(
    `INSERT INTO users (id, email, name, password_hash, role, created_at)
     VALUES (?,?,?,?,?,?)`,
  ).run(crypto.randomUUID(), email.toLowerCase(), "Admin", hash, "admin", new Date().toISOString());
  console.log(`Created admin ${email}.`);
  console.log(`Password: ${password}`);
  console.log("Change it after first login. This is the only time it is printed.");
}

if (sync) {
  const base = process.env.ROUTER_UPSTREAM_URL ?? "http://127.0.0.1:20128";
  try {
    const res = await fetch(`${base}/v1/models`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const body = await res.json();
    const insert = db.prepare(
      `INSERT INTO model_prices (id, provider, display_name, input_cents_per_mtok, output_cents_per_mtok, context_window)
       VALUES (?,?,?,?,?,?)
       ON CONFLICT(id) DO UPDATE SET provider = excluded.provider, context_window = excluded.context_window`,
    );
    let added = 0;
    for (const m of body.data) {
      const seen = db.prepare("SELECT id FROM model_prices WHERE id = ?").get(m.id);
      insert.run(m.id, m.owned_by ?? "unknown", m.id, 30, 120, m.context_length ?? null);
      if (!seen) added++;
    }
    console.log(`Synced ${body.data.length} models from ${base} (${added} new).`);
    console.log("Prices default to 30c in / 120c out per 1M. Edit them in Admin → Catalog.");
  } catch (err) {
    console.error(`Model sync failed: ${err.message}. Set them manually in Admin → Catalog.`);
  }
}

db.close();
