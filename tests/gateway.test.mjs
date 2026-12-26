import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { join } from "node:path";
import { rmSync } from "node:fs";

const BASE = process.env.TEST_BASE ?? "http://127.0.0.1:3100";
const DB = join(process.cwd(), "data", "test-bobbyrouter.db");

let cookie = "";
let apiKey = "";

async function call(path, init = {}) {
  const res = await fetch(BASE + path, {
    ...init,
    headers: { ...(init.headers ?? {}), ...(cookie ? { cookie } : {}) },
  });
  const setCookie = res.headers.getSetCookie?.() ?? [];
  if (setCookie.length) cookie = setCookie.map((c) => c.split(";")[0]).join("; ");
  return res;
}

function db(readOnly = true) {
  return new DatabaseSync(DB, { readOnly });
}

/** Catalog rows for the mock models. Pricing: 30c in / 120c out per 1M. */
function seedMockModels() {
  const d = db(false);
  for (const id of ["mock-small", "mock-large"]) {
    d.prepare(
      `INSERT OR REPLACE INTO model_prices
         (id, provider, display_name, public_name, input_cents_per_mtok, output_cents_per_mtok, is_enabled)
       VALUES (?, 'mock', ?, ?, 30, 120, 1)`,
    ).run(id, id, id);
  }
  d.close();
}

const tests = [];
function test(name, fn) {
  tests.push({ name, fn });
}

test("signup with plan grants credit and starts subscription", async () => {
  const res = await call("/api/auth/signup", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      email: `t${Date.now()}@test.local`,
      password: "testpass123",
      name: "Tester",
      plan: "pro",
    }),
  });
  assert.equal(res.status, 200);
  const billing = await (await call("/api/billing")).json();
  assert.equal(billing.subscription.plan.slug, "pro");
  assert.equal(billing.balance, 3500, "pro credit should be 3500 cents");
});

test("creating a key returns plaintext once", async () => {
  const res = await call("/api/keys", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name: "ci" }),
  });
  assert.equal(res.status, 201);
  const data = await res.json();
  assert.match(data.key, /^br_live_/);
  apiKey = data.key;

  const list = await (await call("/api/keys")).json();
  assert.ok(!("key" in list.keys[0]), "list must never expose the plaintext key");
  assert.ok(list.keys[0].prefix.startsWith("br_live_"));
});

test("gateway rejects missing key", async () => {
  const res = await fetch(BASE + "/v1/chat/completions", { method: "POST", body: "{}" });
  assert.equal(res.status, 401);
});

test("gateway rejects invalid key", async () => {
  const res = await fetch(BASE + "/v1/models", {
    headers: { authorization: "Bearer br_live_nope" },
  });
  assert.equal(res.status, 401);
});

test("gateway forwards and meters a non-streaming request", async () => {
  seedMockModels();
  const before = (await (await call("/api/billing")).json()).balance;
  const res = await fetch(BASE + "/v1/chat/completions", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({ model: "mock-small", messages: [{ role: "user", content: "hi" }] }),
  });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.choices[0].message.content, "hello");

  const after = (await (await call("/api/billing")).json()).balance;
  // mock-small: 30c in / 120c out per 1M, markup 1.35
  // 1000 in => 30*1000/1e6*1.35 = 0.0405c ; 500 out => 120*500/1e6*1.35 = 0.081c
  const expected = 0.0405 + 0.081;
  // balanceCents rounds to two decimals; compare at that precision.
  assert.equal(Math.round((before - after) * 100) / 100, Math.round(expected * 100) / 100);
});

test("streaming request is metered from the final usage chunk", async () => {
  const before = (await (await call("/api/billing")).json()).balance;
  const res = await fetch(BASE + "/v1/chat/completions", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({ model: "mock-large", messages: [{ role: "user", content: "hi" }], stream: true }),
  });
  assert.equal(res.status, 200);
  const text = await res.text();
  assert.ok(text.includes("hel"), "stream body passes through");
  assert.ok(text.includes("[DONE]"));

  // Usage is settled when the stream closes; give the runtime a tick.
  await new Promise((r) => setTimeout(r, 250));
  const after = (await (await call("/api/billing")).json()).balance;
  const expected = 0.0405 + 0.081;
  assert.equal(Math.round((before - after) * 100) / 100, Math.round(expected * 100) / 100);
});

test("usage rows carry the key id and model", async () => {
  const d = db();
  const rows = d.prepare("SELECT model, prompt_tokens, completion_tokens, api_key_id FROM usage_events ORDER BY created_at DESC LIMIT 2").all();
  d.close();
  assert.equal(rows.length, 2);
  for (const r of rows) {
    assert.equal(r.prompt_tokens, 1000);
    assert.equal(r.completion_tokens, 500);
    assert.ok(r.api_key_id, "usage must be attributed to a key");
  }
});

test("revoked key stops working", async () => {
  const list = await (await call("/api/keys")).json();
  const id = list.keys[0].id;
  const res = await call(`/api/keys?id=${encodeURIComponent(id)}`, { method: "DELETE" });
  assert.equal(res.status, 200);

  const call2 = await fetch(BASE + "/v1/chat/completions", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({ model: "mock-small", messages: [{ role: "user", content: "hi" }] }),
  });
  assert.equal(call2.status, 401);
});

test("zero balance blocks the gateway with 402", async () => {
  const signup = await call("/api/auth/signup", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: `z${Date.now()}@test.local`, password: "testpass123" }),
  });
  assert.equal(signup.status, 200);

  const keyRes = await call("/api/keys", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name: "broke" }),
  });
  const { key } = await keyRes.json();

  const res = await fetch(BASE + "/v1/chat/completions", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
    body: JSON.stringify({ model: "mock-small", messages: [{ role: "user", content: "hi" }] }),
  });
  assert.equal(res.status, 402);
});

test("admin endpoints reject non-admin", async () => {
  const res = await call("/api/admin/models");
  assert.equal(res.status, 403);
});

test("top-up adds credit", async () => {
  const before = (await (await call("/api/billing")).json()).balance;
  const res = await call("/api/billing", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ kind: "topup", amount: 25 }),
  });
  assert.equal(res.status, 200);
  const after = (await (await call("/api/billing")).json()).balance;
  assert.equal(after - before, 2500);
});

/** The revoke test kills the session's key, so later tests mint a fresh one. */
async function freshKey() {
  const list = await (await call("/api/keys")).json();
  // Plan caps the key count; drop everything so each test starts clean.
  for (const k of list.keys.filter((k) => k.active)) {
    await call(`/api/keys?id=${encodeURIComponent(k.id)}`, { method: "DELETE" });
  }
  const res = await call("/api/keys", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name: `fresh-${Date.now()}` }),
  });
  assert.equal(res.status, 201);
  return (await res.json()).key;
}

test("model list has no provider prefixes and no duplicates", async () => {
  seedMockModels();
  const key = await freshKey();
  // Two upstream rows for the same model behind different prefixes.
  const d = db(false);
  d.prepare(
    `INSERT OR REPLACE INTO model_prices
       (id, provider, display_name, public_name, input_cents_per_mtok, output_cents_per_mtok, is_enabled)
     VALUES ('alpha/dup-model', 'alpha', 'dup-model', 'dup-model', 10, 40, 1),
            ('beta/dup-model',  'beta',  'dup-model', 'dup-model', 10, 40, 1)`,
  ).run();
  d.close();

  const res = await fetch(BASE + "/v1/models", { headers: { authorization: `Bearer ${key}` } });
  assert.equal(res.status, 200);
  const { data } = await res.json();

  const ids = data.map((m) => m.id);
  assert.equal(new Set(ids).size, ids.length, "no duplicate ids");
  assert.ok(!ids.some((id) => id.includes("/")), "no provider prefixes leak to customers");
  assert.equal(ids.filter((id) => id === "dup-model").length, 1, "duplicate collapses to one entry");
});

test("customer can request a model by its public name", async () => {
  const key = await freshKey();
  const res = await fetch(BASE + "/v1/chat/completions", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
    body: JSON.stringify({ model: "mock-small", messages: [{ role: "user", content: "hi" }] }),
  });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.model, "mock-small", "response echoes the public name, not the upstream id");
});

test("unknown model returns 404 model_not_found", async () => {
  const key = await freshKey();
  const res = await fetch(BASE + "/v1/chat/completions", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
    body: JSON.stringify({ model: "does-not-exist", messages: [{ role: "user", content: "hi" }] }),
  });
  assert.equal(res.status, 404);
  const body = await res.json();
  assert.equal(body.error.type, "model_not_found");
});

let failed = 0;
for (const t of tests) {
  try {
    await t.fn();
    console.log(`PASS  ${t.name}`);
  } catch (err) {
    failed++;
    console.log(`FAIL  ${t.name}`);
    console.log(`      ${err.message}`);
  }
}

console.log(failed === 0 ? `\n${tests.length} passed` : `\n${failed}/${tests.length} failed`);
process.exit(failed === 0 ? 0 : 1);
