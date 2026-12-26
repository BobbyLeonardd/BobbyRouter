import assert from "node:assert/strict";

const BASE = process.env.TEST_BASE ?? "http://127.0.0.1:3100";
const ADMIN_EMAIL = process.env.TEST_ADMIN_EMAIL;
const ADMIN_PASS = process.env.TEST_ADMIN_PASS ?? "testpass123";

let cookie = "";

async function call(path, init = {}) {
  const res = await fetch(BASE + path, {
    ...init,
    headers: { ...(init.headers ?? {}), ...(cookie ? { cookie } : {}) },
  });
  const setCookie = res.headers.getSetCookie?.() ?? [];
  if (setCookie.length) cookie = setCookie.map((c) => c.split(";")[0]).join("; ");
  return res;
}

const json = (body) => ({
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify(body),
});

const patch = (body) => ({
  method: "PATCH",
  headers: { "content-type": "application/json" },
  body: JSON.stringify(body),
});

const tests = [];
const test = (name, fn) => tests.push({ name, fn });

test("admin can log in", async () => {
  const res = await call("/api/auth/login", json({ email: ADMIN_EMAIL, password: ADMIN_PASS }));
  assert.equal(res.status, 200);
});

test("admin can add a model", async () => {
  const id = `custom-${Date.now()}`;
  const res = await call("/api/admin/models", json({ id, provider: "custom", display_name: "Custom Model", input_cents_per_mtok: 50, output_cents_per_mtok: 200 }));
  assert.equal(res.status, 201);

  const list = await (await call("/api/admin/models")).json();
  const found = list.models.find((m) => m.id === id);
  assert.ok(found, "new model appears in catalog");
  assert.equal(found.output_cents_per_mtok, 200);

  const del = await call(`/api/admin/models?id=${encodeURIComponent(id)}`, { method: "DELETE" });
  assert.equal(del.status, 200);
  const after = await (await call("/api/admin/models")).json();
  assert.ok(!after.models.find((m) => m.id === id), "model removed");
});

test("admin can edit a model price", async () => {
  const list = await (await call("/api/admin/models")).json();
  const target = list.models.find((m) => m.id === "mock-small");
  const res = await call("/api/admin/models", patch({ id: target.id, input_cents_per_mtok: 77, is_featured: 1 }));
  assert.equal(res.status, 200);
  const after = await (await call("/api/admin/models")).json();
  const m = after.models.find((x) => x.id === target.id);
  assert.equal(m.input_cents_per_mtok, 77);
  assert.equal(m.is_featured, 1);
});

test("admin can create a plan and see it publicly", async () => {
  const slug = `team${Date.now() % 10000}`;
  const res = await call("/api/admin/plans", json({ slug, name: "Team", price_cents: 4900, credit_cents: 6000, rate_limit_rpm: 500, max_keys: 20, features: ["Priority routing"] }));
  assert.equal(res.status, 201);

  const plans = await (await call("/api/admin/plans")).json();
  const p = plans.plans.find((x) => x.slug === slug);
  assert.ok(p, "plan exists");
  assert.equal(p.price_cents, 4900);
  assert.deepEqual(p.features, ["Priority routing"]);

  const pub = await (await call("/api/billing")).json();
  assert.ok(pub.plans.find((x) => x.slug === slug), "active plan is visible to customers");
});

test("admin can edit a plan", async () => {
  const plans = await (await call("/api/admin/plans")).json();
  const starter = plans.plans.find((p) => p.slug === "starter");
  const res = await call("/api/admin/plans", patch({ id: starter.id, price_cents: 1200, credit_cents: 1500, rate_limit_rpm: 90, max_keys: 4, features: ["Standard routing", "Community support"] }));
  assert.equal(res.status, 200);

  const after = await (await call("/api/admin/plans")).json();
  const p = after.plans.find((x) => x.slug === "starter");
  assert.equal(p.price_cents, 1200);
  assert.equal(p.max_keys, 4);
  assert.deepEqual(p.features, ["Standard routing", "Community support"]);
});

test("admin can list users with balance and plan", async () => {
  const res = await call("/api/admin/users");
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.ok(data.users.length >= 2);
  const u = data.users.find((x) => x.email === ADMIN_EMAIL);
  assert.ok(u);
  assert.equal(typeof u.balance_cents, "number");
});

test("admin can grant credit to a user", async () => {
  const data = await (await call("/api/admin/users")).json();
  const target = data.users.find((x) => x.email !== ADMIN_EMAIL);
  const res = await call("/api/admin/users", patch({ id: target.id, action: "grant_credit", amount_cents: 1000 }));
  assert.equal(res.status, 200);

  const after = await (await call("/api/admin/users")).json();
  const u = after.users.find((x) => x.id === target.id);
  assert.equal(u.balance_cents, target.balance_cents + 1000);
});

test("admin can force a plan onto a user", async () => {
  const data = await (await call("/api/admin/users")).json();
  const target = data.users.find((x) => x.email !== ADMIN_EMAIL);
  const res = await call("/api/admin/users", patch({ id: target.id, action: "set_plan", planSlug: "scale" }));
  assert.equal(res.status, 200);

  const after = await (await call("/api/admin/users")).json();
  const u = after.users.find((x) => x.id === target.id);
  assert.equal(u.plan.name, "Scale");
});

test("admin cannot demote the last admin", async () => {
  const data = await (await call("/api/admin/users")).json();
  const me = data.users.find((x) => x.email === ADMIN_EMAIL);
  const res = await call("/api/admin/users", patch({ id: me.id, action: "set_role", role: "user" }));
  assert.equal(res.status, 409);
});

test("admin can revoke a user's keys", async () => {
  const data = await (await call("/api/admin/users")).json();
  const target = data.users.find((x) => x.email !== ADMIN_EMAIL);
  const res = await call("/api/admin/users", patch({ id: target.id, action: "revoke_keys" }));
  assert.equal(res.status, 200);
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
