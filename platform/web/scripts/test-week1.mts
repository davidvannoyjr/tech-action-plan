// Week 1 checks. Needs a local Postgres with the tables loaded.
// Uses a fake Follow Up Boss server. No real CRM or Stripe account is touched.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { randomBytes } from "node:crypto";
import Stripe from "stripe";

process.env.APP_ENCRYPTION_KEY ??= randomBytes(32).toString("base64");
process.env.STRIPE_SECRET_KEY ??= "sk_test_placeholder";
const WH_SECRET = "whsec_test_placeholder";

let failNext = false;
const server = createServer((req, res) => {
  const url = new URL(req.url!, "http://x");
  const auth = req.headers.authorization ?? "";
  const key = Buffer.from(auth.replace("Basic ", ""), "base64").toString().split(":")[0];
  const send = (code: number, body: unknown) => { res.writeHead(code, { "content-type": "application/json" }); res.end(JSON.stringify(body)); };
  if (key !== "good-key-123456") return send(401, { error: "bad key" });
  if (failNext) return send(500, { error: "down" });
  const base = `http://localhost:${(server.address() as { port: number }).port}/v1`;
  if (url.pathname === "/v1/identity") return send(200, { account: 1 });
  if (url.pathname === "/v1/people") {
    const offset = Number(url.searchParams.get("offset") ?? 0);
    if (offset === 0) return send(200, {
      _metadata: { nextLink: `${base}/people?limit=100&offset=100` },
      people: [
        { id: 1, name: "Sample Buyer", stage: "Active Client", source: "Zillow", lastActivity: "2026-11-20T15:00:00Z", emails: [{ value: "a@example.com" }, { value: "b@example.com", isPrimary: true }], phones: [{ value: "555-0100" }] },
        { id: 2, firstName: "Sample", lastName: "Seller", stage: "Lead", emails: [], phones: [] },
      ],
    });
    return send(200, { _metadata: { nextLink: null }, people: [{ id: 3, name: "Sample Investor", stage: "Lead" }] });
  }
  if (url.pathname === "/v1/deals") return send(200, {
    _metadata: { nextLink: null },
    deals: [{ id: 10, name: "123 Sample Ave", pipelineName: "2 Sellers", stageName: "Pending", price: 350000, projectedCloseDate: "2026-12-18", people: [{ id: 2 }] }],
  });
  send(404, {});
});
await new Promise<void>((r) => server.listen(0, r));
process.env.FUB_BASE_URL = `http://localhost:${(server.address() as { port: number }).port}/v1`;

const { auth } = await import("../src/lib/auth");
const { pool, q } = await import("../src/lib/db");
const { encryptSecret, decryptSecret } = await import("../src/lib/crypto");
const { buildConnector } = await import("../src/lib/connectors");
const { syncConnection, syncAll } = await import("../src/lib/sync");
const { applyStripeEvent } = await import("../src/lib/billing");

let passed = 0;
async function check(name: string, fn: () => Promise<void> | void) {
  await fn();
  passed++;
  console.log(`ok  ${name}`);
}

const tag = randomBytes(4).toString("hex");
async function signUp(n: string) {
  const email = `test-${tag}-${n}@example.com`;
  const res = await auth.api.signUpEmail({ body: { email, password: "long-test-password", name: `Agent ${n}` } });
  const [m] = await q<{ workspace_id: string; role: string }>("select workspace_id, role from members where auth_user_id = $1", [res.user.id]);
  return { email, userId: res.user.id, workspaceId: m?.workspace_id, role: m?.role };
}

const a = await signUp("a");
const b = await signUp("b");

await check("sign-up creates a workspace and an owner seat", () => {
  assert.ok(a.workspaceId && b.workspaceId);
  assert.equal(a.role, "owner");
  assert.notEqual(a.workspaceId, b.workspaceId);
});

await check("CRM key is encrypted at rest and decrypts back", () => {
  const blob = encryptSecret("good-key-123456");
  assert.ok(!blob.toString("utf8").includes("good-key"));
  assert.equal(decryptSecret(blob), "good-key-123456");
  blob[blob.length - 1] ^= 1;
  assert.throws(() => decryptSecret(blob));
});

await check("a bad key is rejected, a good key is accepted", async () => {
  assert.equal((await buildConnector("follow_up_boss", "wrong-key-000000").verify()).ok, false);
  assert.equal((await buildConnector("follow_up_boss", "good-key-123456").verify()).ok, true);
});

const [conn] = await q<{ id: string }>(
  "insert into crm_connections (workspace_id, provider, access_mode, credentials_encrypted) values ($1,'follow_up_boss','read_write',$2) returning id",
  [a.workspaceId, encryptSecret("good-key-123456")],
);

await check("first sync pulls every page of contacts and deals", async () => {
  const r = await syncConnection(conn.id);
  assert.deepEqual({ ok: r.ok, contacts: r.contacts, deals: r.deals }, { ok: true, contacts: 3, deals: 1 });
  const rows = await q<{ full_name: string; email: string | null }>("select full_name, email from contacts where workspace_id = $1 order by external_id", [a.workspaceId]);
  assert.deepEqual(rows.map((x) => x.full_name), ["Sample Buyer", "Sample Seller", "Sample Investor"]);
  assert.equal(rows[0].email, "b@example.com");
  const [d] = await q<{ kind: string; status: string; price_cents: string; linked: string; dates: string }>(
    `select d.kind, d.status, d.price_cents, c.full_name as linked, (select count(*) from deal_dates where deal_id = d.id) as dates
       from deals d left join contacts c on c.id = d.contact_id where d.workspace_id = $1`, [a.workspaceId]);
  assert.deepEqual(d, { kind: "listing", status: "pending", price_cents: "35000000", linked: "Sample Seller", dates: "1" });
});

await check("a second sync does not create duplicates", async () => {
  await syncConnection(conn.id);
  const [c] = await q<{ contacts: string; deals: string; dates: string }>(
    `select (select count(*) from contacts where workspace_id=$1) contacts, (select count(*) from deals where workspace_id=$1) deals, (select count(*) from deal_dates where workspace_id=$1) dates`, [a.workspaceId]);
  assert.deepEqual(c, { contacts: "3", deals: "1", dates: "1" });
});

await check("one workspace cannot see another workspace's contacts", async () => {
  const [c] = await q<{ n: string }>("select count(*) n from contacts where workspace_id = $1", [b.workspaceId]);
  assert.equal(c.n, "0");
});

await check("a failed sync keeps the last good data and records the error", async () => {
  failNext = true;
  const r = await syncConnection(conn.id);
  failNext = false;
  assert.equal(r.ok, false);
  const [c] = await q<{ n: string }>("select count(*) n from contacts where workspace_id = $1", [a.workspaceId]);
  assert.equal(c.n, "3");
  const [s] = await q<{ last_sync_error: string; last_sync_at: Date }>("select last_sync_error, last_sync_at from crm_connections where id = $1", [conn.id]);
  assert.match(s.last_sync_error, /500/);
  assert.ok(s.last_sync_at);
});

await check("connector refuses a next-page link that points off the CRM", async () => {
  const crm = buildConnector("follow_up_boss", "good-key-123456");
  await assert.rejects(() => crm.listContacts({ cursor: "http://169.254.169.254/latest" }), /outside/);
});

const stripe = new Stripe("sk_test_placeholder");
async function deliver(type: string, object: Record<string, unknown>) {
  const payload = JSON.stringify({ id: `evt_${tag}`, object: "event", type, data: { object } });
  const header = await stripe.webhooks.generateTestHeaderStringAsync({ payload, secret: WH_SECRET });
  return applyStripeEvent(await stripe.webhooks.constructEventAsync(payload, header, WH_SECRET));
}
const status = async (ws: string) => (await q<{ subscription_status: string }>("select subscription_status from workspaces where id = $1", [ws]))[0].subscription_status;

await check("paid checkout activates only that workspace", async () => {
  await deliver("checkout.session.completed", { id: "cs_1", client_reference_id: a.workspaceId, customer: `cus_${tag}` });
  assert.equal(await status(a.workspaceId), "active");
  assert.equal(await status(b.workspaceId), "trialing");
});

await check("a forged billing event is rejected", async () => {
  const payload = JSON.stringify({ id: "evt_x", object: "event", type: "checkout.session.completed", data: { object: { client_reference_id: b.workspaceId, customer: "cus_x" } } });
  const header = await stripe.webhooks.generateTestHeaderStringAsync({ payload, secret: "whsec_wrong" });
  await assert.rejects(() => stripe.webhooks.constructEventAsync(payload, header, WH_SECRET));
});

await check("a canceled plan stops the scheduled sync for that workspace", async () => {
  await deliver("customer.subscription.deleted", { id: "sub_1", customer: `cus_${tag}`, status: "canceled" });
  assert.equal(await status(a.workspaceId), "canceled");
  const ran = await syncAll();
  assert.ok(!ran.some((r) => r.connectionId === conn.id));
});

// Clean up the test rows.
await q("delete from workspaces where id = any($1)", [[a.workspaceId, b.workspaceId]]);
await q('delete from "user" where id = any($1)', [[a.userId, b.userId]]);
await pool().end();
server.close();
console.log(`\n${passed} checks passed`);
