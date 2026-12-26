# BobbyRouter — agent guide

## Overview

Sell access to a 9router instance. Next.js 16 App Router, TypeScript, React 19.
SQLite through Node's built-in `node:sqlite` (Node 24+). No ORM, no native deps.
9router is the routing brain; this app owns identity, keys, quota, metering, billing.

## Commands

```bash
npm install
cp .env.example .env.local          # fill AUTH_SECRET + ROUTER_MASTER_KEY
node scripts/bootstrap.mjs --email you@example.com --sync
npm run dev                          # http://localhost:3000
npm run build
npm run typecheck
```

Tests need the mock upstream, not real providers:

```bash
node tests/mock-upstream.mjs &
DATABASE_PATH=./data/test-bobbyrouter.db ROUTER_UPSTREAM_URL=http://127.0.0.1:20999 \
  ROUTER_MASTER_KEY=mock npx next start -p 3100 &
TEST_BASE=http://127.0.0.1:3100 node tests/gateway.test.mjs
```

## Layout

| Path | Role |
|---|---|
| `app/v1/[...path]/route.ts` | Public gateway. Auth, quota, model resolution, metering. |
| `lib/gateway.ts` | `authenticate`, `quotaGate`, `forward`, `modelsResponse`. Single request path. |
| `lib/models.ts` | Catalog, public-name deduplication, `resolveUpstreamId`, pricing, usage rows. |
| `lib/billing.ts` | Plans, subscriptions, ledger balance, rate limit counters. |
| `lib/keys.ts` | API key creation and hashed lookup. |
| `lib/auth.ts` | scrypt passwords, sessions, cookie. |
| `lib/payments.ts` | Provider adapter interface; `simulated` is implemented. |
| `lib/db.ts` | Schema, additive migrations, idempotent seed. |

## Conventions

- Server components read through `lib/billing-public.ts` or `lib/session.ts`; never import write paths into a page.
- Every admin route re-checks `role === 'admin'` in the handler. Page-level `requireAdmin()` is not enough on its own.
- Money is integer cents everywhere. `credit_ledger.delta_cents` is the only source of balance.
- Model prices are cents per 1M tokens. Markup is applied at sale time in `markup()`, not stored.
- Public model names are prefix-free. `toPublicName()` is the only place that strips prefixes.
- API keys are stored as SHA-256 hashes. Plaintext is returned exactly once, from `POST /api/keys`.

Example — adding a field to the catalog:

```ts
// lib/db.ts: add to CREATE TABLE, then an idempotent ALTER in ensureColumns()
function ensureColumns(d: DatabaseSync) {
  const cols = d.prepare("PRAGMA table_info(model_prices)").all() as Array<{ name: string }>;
  if (!cols.some((c) => c.name === "public_name")) {
    d.exec("ALTER TABLE model_prices ADD COLUMN public_name TEXT");
  }
}
```

## Boundaries

**NEVER** touch or commit: `.env.local`, `.env*.local`, `data/*.db*`, `ROUTER_MASTER_KEY`, session cookies, `.tmp/`, `.playwright-mcp/`.

Do not edit the 9router installation or its SQLite file. Read it only to diagnose.

## Configuration

All through env vars, documented in `.env.example` and `README.md`. No config files.

## Error handling

- Gateway errors use the OpenAI shape: `{ error: { message, type, code } }`.
- `402 insufficient_quota` when balance ≤ 0, `429 rate_limit_error` past the plan RPM, `404 model_not_found` for unknown models, `502 upstream_error` when 9router is unreachable.
- Metering failures must never break the response. Record usage after the body is ready.

## Troubleshooting

**Every model returns `No active credentials for provider: X`** — that is 9router, not this app. Check the provider connection in the 9router dashboard. Verify with `curl` straight against `ROUTER_UPSTREAM_URL/v1/chat/completions`; if it fails there too, fix 9router first.

**Balance never decreases** — the model is missing from `model_prices`, so `priceFor` returns 0. Add it in Admin → Catalog or run a sync.

**`AUTH_SECRET is not set`** — `.env.local` is missing or still has the placeholder. Generate one with `openssl rand -hex 32`.
