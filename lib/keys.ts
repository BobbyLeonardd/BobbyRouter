import { createHash, randomBytes } from "node:crypto";
import { getDb, nowIso, newId } from "./db";

export type ApiKeyRow = {
  id: string;
  user_id: string;
  name: string;
  key_prefix: string;
  key_hash: string;
  is_active: number;
  last_used_at: string | null;
  created_at: string;
  revoked_at: string | null;
};

const PREFIX = "br_live_";

export function hashKey(raw: string): string {
  return createHash("sha256").update(raw).digest("hex");
}

/** Returns the plaintext key exactly once. Only the hash is stored. */
export function createApiKey(userId: string, name: string): { raw: string; row: ApiKeyRow } {
  const db = getDb();
  const raw = PREFIX + randomBytes(24).toString("base64url");
  const row: ApiKeyRow = {
    id: newId(),
    user_id: userId,
    name,
    key_prefix: raw.slice(0, PREFIX.length + 6),
    key_hash: hashKey(raw),
    is_active: 1,
    last_used_at: null,
    created_at: nowIso(),
    revoked_at: null,
  };
  db.prepare(
    `INSERT INTO api_keys (id, user_id, name, key_prefix, key_hash, is_active, created_at)
     VALUES (?,?,?,?,?,?,?)`,
  ).run(row.id, row.user_id, row.name, row.key_prefix, row.key_hash, 1, row.created_at);
  return { raw, row };
}

export function findByRawKey(raw: string): ApiKeyRow | null {
  const db = getDb();
  return (
    (db
      .prepare("SELECT * FROM api_keys WHERE key_hash = ? AND is_active = 1")
      .get(hashKey(raw)) as ApiKeyRow | undefined) ?? null
  );
}

export function touchKey(id: string) {
  getDb().prepare("UPDATE api_keys SET last_used_at = ? WHERE id = ?").run(nowIso(), id);
}

export function revokeKey(userId: string, keyId: string): boolean {
  const res = getDb()
    .prepare("UPDATE api_keys SET is_active = 0, revoked_at = ? WHERE id = ? AND user_id = ?")
    .run(nowIso(), keyId, userId);
  return Number(res.changes) > 0;
}

export function listKeys(userId: string): ApiKeyRow[] {
  return getDb()
    .prepare("SELECT * FROM api_keys WHERE user_id = ? ORDER BY created_at DESC")
    .all(userId) as ApiKeyRow[];
}
