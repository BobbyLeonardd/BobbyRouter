import { getDb, nowIso, newId } from "./db";
import { suggestPrice } from "./pricing-heuristic";

export type ModelPrice = {
  id: string;
  provider: string;
  display_name: string;
  public_name: string | null;
  input_cents_per_mtok: number;
  output_cents_per_mtok: number;
  context_window: number | null;
  is_enabled: number;
  is_featured: number;
  sort: number;
};

/** Public-facing row: one per model name, duplicates across prefixes collapsed. */
export type PublicModel = {
  id: string;
  public_name: string;
  display_name: string;
  provider: string;
  input_cents_per_mtok: number;
  output_cents_per_mtok: number;
  context_window: number | null;
  is_featured: number;
  upstream_id: string;
  variants: number;
};

/**
 * Strip provider prefixes from an upstream model id.
 * `kenari/claude-sonnet-5` -> `claude-sonnet-5`
 * `bby/cx/gpt-6-sol`      -> `gpt-6-sol`
 * `netra`                 -> `netra`
 */
export function toPublicName(upstreamId: string): string {
  const parts = upstreamId.split("/").filter(Boolean);
  return parts.length ? parts[parts.length - 1] : upstreamId;
}

export function listModels(onlyEnabled = true): ModelPrice[] {
  return getDb()
    .prepare(
      `SELECT * FROM model_prices ${onlyEnabled ? "WHERE is_enabled = 1" : ""}
       ORDER BY is_featured DESC, provider ASC, display_name ASC`,
    )
    .all() as ModelPrice[];
}

export function getModel(id: string): ModelPrice | null {
  return (getDb().prepare("SELECT * FROM model_prices WHERE id = ?").get(id) as ModelPrice | undefined) ?? null;
}

/**
 * Customer-facing catalog. Rows are grouped by public name; the representative
 * is the featured/enabled row with the lowest sort, and `upstream_id` is what
 * the gateway sends to 9router.
 */
export function listPublicModels(): PublicModel[] {
  const rows = getDb()
    .prepare(
      `SELECT * FROM model_prices WHERE is_enabled = 1
       ORDER BY is_featured DESC, sort ASC, provider ASC, id ASC`,
    )
    .all() as ModelPrice[];

  const byName = new Map<string, PublicModel>();
  for (const r of rows) {
    const name = r.public_name ?? toPublicName(r.id);
    const existing = byName.get(name);
    if (existing) {
      existing.variants++;
      continue;
    }
    byName.set(name, {
      id: name,
      public_name: name,
      display_name: name,
      provider: r.provider,
      input_cents_per_mtok: r.input_cents_per_mtok,
      output_cents_per_mtok: r.output_cents_per_mtok,
      context_window: r.context_window,
      is_featured: r.is_featured,
      upstream_id: r.id,
      variants: 1,
    });
  }

  return [...byName.values()].sort((a, b) => {
    if (a.is_featured !== b.is_featured) return b.is_featured - a.is_featured;
    if (a.provider !== b.provider) return a.provider.localeCompare(b.provider);
    return a.public_name.localeCompare(b.public_name);
  });
}

/**
 * Map a customer-supplied model name to the upstream id 9router expects.
 * Accepts either the public name or an exact upstream id, so both keep working.
 */
export function resolveUpstreamId(requested: string): string | null {
  const db = getDb();
  const exact = db
    .prepare("SELECT id FROM model_prices WHERE id = ? AND is_enabled = 1")
    .get(requested) as { id: string } | undefined;
  if (exact) return exact.id;

  const byPublic = db
    .prepare(
      `SELECT id FROM model_prices
       WHERE (public_name = ? OR id LIKE ?) AND is_enabled = 1
       ORDER BY is_featured DESC, sort ASC, provider ASC, id ASC LIMIT 1`,
    )
    .get(requested, `%/${requested}`) as { id: string } | undefined;
  return byPublic?.id ?? null;
}

export function upsertModel(input: {
  id: string;
  provider: string;
  display_name?: string;
  public_name?: string;
  input_cents_per_mtok?: number;
  output_cents_per_mtok?: number;
  context_window?: number | null;
}) {
  const suggested = suggestPrice(input.id);
  const publicName = input.public_name ?? toPublicName(input.id);
  getDb()
    .prepare(
      `INSERT INTO model_prices
         (id, provider, display_name, public_name, input_cents_per_mtok, output_cents_per_mtok, context_window)
       VALUES (?,?,?,?,?,?,?)
       ON CONFLICT(id) DO UPDATE SET
         provider = excluded.provider,
         display_name = excluded.display_name,
         public_name = excluded.public_name,
         context_window = excluded.context_window`,
    )
    .run(
      input.id,
      input.provider,
      input.display_name ?? publicName,
      publicName,
      input.input_cents_per_mtok ?? suggested.input,
      input.output_cents_per_mtok ?? suggested.output,
      input.context_window ?? null,
    );
}

/** Pull the live model list from 9router. New rows get heuristic prices. */
export async function syncModelsFromUpstream(): Promise<{
  added: number;
  total: number;
  unique: number;
}> {
  const base = process.env.ROUTER_UPSTREAM_URL ?? "http://127.0.0.1:20128";
  const res = await fetch(`${base}/v1/models`, { cache: "no-store" });
  if (!res.ok) throw new Error(`Upstream /v1/models returned ${res.status}`);
  const body = (await res.json()) as {
    data: Array<{ id: string; owned_by?: string; context_length?: number }>;
  };

  let added = 0;
  for (const m of body.data) {
    if (!getModel(m.id)) added++;
    upsertModel({
      id: m.id,
      provider: m.owned_by ?? "unknown",
      context_window: m.context_length ?? null,
    });
  }
  const unique = new Set(body.data.map((m) => toPublicName(m.id))).size;
  return { added, total: body.data.length, unique };
}

/** Backfill public names for rows created before the column existed. */
export function backfillPublicNames() {
  const db = getDb();
  const rows = db
    .prepare("SELECT id FROM model_prices WHERE public_name IS NULL OR public_name = ''")
    .all() as Array<{ id: string }>;
  const update = db.prepare("UPDATE model_prices SET public_name = ?, display_name = COALESCE(NULLIF(display_name,''), ?) WHERE id = ?");
  for (const r of rows) {
    const name = toPublicName(r.id);
    update.run(name, name, r.id);
  }
  return rows.length;
}

/**
 * Customer-facing price = stored rate * markup.
 * Applied at sale time so the catalog can be re-priced without touching history.
 */
export function markup(): number {
  const raw = Number(process.env.DEFAULT_MARKUP ?? "1.35");
  return Number.isFinite(raw) && raw >= 1 ? raw : 1.35;
}

export function priceFor(
  modelId: string,
  promptTokens: number,
  completionTokens: number,
): { costCents: number; model: ModelPrice | null } {
  const model = getModel(modelId);
  if (!model) return { costCents: 0, model: null };
  const m = markup();
  const cost =
    (promptTokens / 1_000_000) * model.input_cents_per_mtok * m +
    (completionTokens / 1_000_000) * model.output_cents_per_mtok * m;
  return { costCents: Math.round(cost * 10000) / 10000, model };
}

export function recordUsage(input: {
  userId: string;
  apiKeyId: string | null;
  /** Public model name shown to the customer. */
  model: string;
  /** Upstream id used to look up the price. Defaults to `model`. */
  priceModelId?: string;
  promptTokens: number;
  completionTokens: number;
  status?: string;
  latencyMs?: number;
}) {
  const { costCents } = priceFor(input.priceModelId ?? input.model, input.promptTokens, input.completionTokens);
  const db = getDb();
  db.prepare(
    `INSERT INTO usage_events
       (id, user_id, api_key_id, model, prompt_tokens, completion_tokens, cost_cents, status, latency_ms, created_at)
     VALUES (?,?,?,?,?,?,?,?,?,?)`,
  ).run(
    newId(),
    input.userId,
    input.apiKeyId,
    input.model,    input.promptTokens,
    input.completionTokens,
    costCents,
    input.status ?? "ok",
    input.latencyMs ?? 0,
    nowIso(),
  );
  return costCents;
}
