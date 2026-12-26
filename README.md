# BobbyRouter

Sell access to a 9router instance: OpenAI-compatible gateway, monthly plans, pay-as-you-go credit, per-key metering.

Customers call one base URL. 9router stays the routing brain behind it.

```
customer  →  BobbyRouter  →  9router  →  providers
             key + quota     combos
             + metering      + fallback
```

## Stack

- Next.js 16 (App Router), React 19, TypeScript
- SQLite via Node's built-in `node:sqlite` — no native deps, no DB server
- Auth: email + password (scrypt) and Google OAuth
- Payments: adapter interface, `simulated` by default

## Setup

```bash
npm install
cp .env.example .env.local        # then fill AUTH_SECRET and ROUTER_MASTER_KEY
node scripts/bootstrap.mjs --email you@example.com --sync
npm run dev
```

`bootstrap.mjs` creates the first admin and pulls the model list from 9router. It prints the generated password once.

Generate `AUTH_SECRET` with `openssl rand -hex 32`.

## Environment

| Variable | Purpose |
|---|---|
| `NEXT_PUBLIC_APP_URL` | Public origin. Used in the landing code sample and Google redirect. |
| `ROUTER_UPSTREAM_URL` | 9router base URL, e.g. `http://127.0.0.1:20128`. |
| `ROUTER_MASTER_KEY` | A 9router API key. Server-side only, never sent to customers. |
| `AUTH_SECRET` | Session cookie signing key. |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | Optional. Google button is hidden when unset. |
| `PAYMENT_PROVIDER` | `simulated` (default), `midtrans`, `xendit`, `stripe`. |
| `DATABASE_PATH` | SQLite file. Defaults to `./data/bobbyrouter.db`. |
| `DEFAULT_MARKUP` | Multiplier on catalog rates. Default `1.35`. |

## Customer API

Base URL is your own domain:

```
https://bobbyrouter.my.id/v1
```

```python
from openai import OpenAI

client = OpenAI(
    base_url="https://bobbyrouter.my.id/v1",
    api_key="br_live_...",
)
resp = client.chat.completions.create(
    model="claude-sonnet-5",
    messages=[{"role": "user", "content": "hi"}],
)
```

Supported paths are passed through to 9router: `/chat/completions`, `/responses`, `/embeddings`, `/images/generations`, `/audio/speech`, `/audio/transcriptions`. `GET /v1/models` is served from the local catalog.

### Model names

Upstream ids carry provider prefixes (`kenari/claude-sonnet-5`, `sumo/claude-sonnet-5`). Customers never see them:

- The prefix is stripped: `kenari/claude-sonnet-5` → `claude-sonnet-5`.
- Rows that collapse to the same public name are shown once.
- Requests by public name resolve to one upstream id; an exact upstream id still works.

Override any public name by setting `public_name` on the row.

### Metering

Usage is read from the upstream `usage` object. For streaming requests the gateway sets `stream_options.include_usage` and meters when the stream closes. Cost is `tokens × catalog rate × markup`, deducted from the balance and written to `usage_events`.

## Admin

`/dashboard/admin` — only for `role = 'admin'`.

- **Catalog**: add a model by upstream id, edit input/output rates, enable/disable, feature on the landing page, delete. `Sync from 9router` pulls the current upstream list.
- **Plans**: create a plan (slug is permanent), edit price, monthly credit, RPM, max keys, features, visibility.
- **Users**: grant credit, force a plan, toggle admin, revoke all keys.

The last remaining admin cannot be demoted.

## Data model

`users`, `sessions`, `plans`, `subscriptions`, `api_keys`, `credit_ledger`, `usage_events`, `model_prices`, `invoices`, `settings`.

Balance is the sum of `credit_ledger.delta_cents`. API keys store only a SHA-256 hash; the plaintext is returned once on creation.

## Tests

```bash
npm run build
node tests/mock-upstream.mjs &                       # fake 9router on :20999

DATABASE_PATH=./data/test-bobbyrouter.db \
ROUTER_UPSTREAM_URL=http://127.0.0.1:20999 \
ROUTER_MASTER_KEY=mock npx next start -p 3100 &

TEST_BASE=http://127.0.0.1:3100 node tests/gateway.test.mjs
TEST_BASE=http://127.0.0.1:3100 TEST_ADMIN_EMAIL=<admin email> node tests/admin.test.mjs
```

`gateway.test.mjs` covers auth, metering (streaming and not), quota, revocation, deduplication. `admin.test.mjs` covers catalog/plan/user management. Both run against the mock upstream, so no provider credentials are needed.

## Not built yet

- Real payment providers. `lib/payments.ts` has the adapter shape; the three named providers throw until implemented. Wire webhooks before going live.
- Password reset.
- Email verification.
- Subscription renewal job (periods do not auto-extend).
