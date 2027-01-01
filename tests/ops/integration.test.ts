import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { after, before, test } from "node:test";
import { Pool } from "@neondatabase/serverless";
import { encode } from "next-auth/jwt";

import { GET, PUT } from "../../app/api/operations/route";
import { configureLocalProxy } from "../../lib/db/local-proxy";
import { aggregateQueries } from "../../lib/ops/collect";
import { defaultConfig, type Change } from "../../lib/ops/model";
import {
  controlState,
  invalidateControls,
  optionalServiceEnabled,
} from "../../lib/ops/runtime";
import {
  Conflict,
  controlPool,
  readAudit,
  readControl,
  writeControl,
} from "../../lib/ops/store";

const url = process.env.OPS_TEST_CONTROL_ADMIN_URL!;
if (
  !url ||
  new URL(url).hostname !== "127.0.0.1" ||
  !new URL(url).pathname.startsWith("/hc_judging_ops_")
)
  throw new Error(
    "Run with npm run ops:test; isolated local database required",
  );
configureLocalProxy(url);
const admin = new Pool({ connectionString: url, max: 1 });
const primary = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 1,
});
const tokens: Record<string, string> = {};
function request(
  method = "GET",
  role = "admin",
  change?: unknown,
  origin = "http://localhost:3001",
) {
  return new Request("http://localhost:3001/api/operations", {
    method,
    headers: {
      Cookie: `authjs.session-token=${tokens[role]}`,
      Origin: origin,
      "Content-Type": "application/json",
    },
    ...(method !== "GET" ? { body: JSON.stringify(change) } : {}),
  });
}
const change = (
  revision: number,
  mode: "normal" | "reduced" | "essential" = "reduced",
): Change => ({
  revision,
  config: { ...defaultConfig, mode },
  reason: "Reduce optional event workload",
});
before(async () => {
  await admin.query(
    readFileSync(
      new URL("../../scripts/ops/001-control-store.sql", import.meta.url),
      "utf8",
    ),
  );
  await admin.query(
    "DO $$ BEGIN CREATE ROLE ops_runtime LOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$",
  );
  await admin.query("GRANT SELECT, UPDATE ON ops_control TO ops_runtime");
  await admin.query("GRANT SELECT, INSERT ON ops_audit TO ops_runtime");
  for (const role of ["admin", "organizer", "hacker", "unlisted"])
    tokens[role] = await encode({
      token: {
        sub: role === "unlisted" ? "other-admin" : `${role}-1`,
        role: role === "unlisted" ? "admin" : role,
      },
      secret: process.env.AUTH_SECRET!,
      salt: "authjs.session-token",
    });
});
after(async () => {
  await controlPool()?.end();
  await admin.end();
  await primary.end();
});

test("private API rejects forged cookies and non-enrolled sessions", async () => {
  for (const role of ["hacker", "unlisted", "missing"])
    assert.equal((await GET(request("GET", role))).status, 403);
  const forged = new Request("http://localhost:3001/api/operations", {
    headers: { Cookie: "authjs.session-token=admin" },
  });
  assert.equal((await GET(forged)).status, 403);
});
test("organizers can read aggregates, but cannot mutate controls", async () => {
  const result = await GET(request("GET", "organizer"));
  assert.equal(result.status, 200);
  assert.match(result.headers.get("cache-control")!, /no-store/);
  const body = await result.json();
  assert.equal(body.canWrite, false);
  assert.equal(body.control.store, "ready");
  assert.equal(
    body.observations.capabilities.find(
      (c: { provider: string }) => c.provider === "queue",
    ).status,
    "unconfigured",
  );
  assert.equal(
    body.observations.capabilities.find(
      (c: { provider: string }) => c.provider === "vercel",
    ).status,
    "unconfigured",
  );
  assert.ok(
    body.observations.metrics.some(
      (m: { id: string }) => m.id === "neon.storage",
    ),
  );
  assert.equal((await PUT(request("PUT", "organizer", change(0)))).status, 403);
});
test("admin writes require same-origin JSON and valid schema", async () => {
  assert.equal(
    (await PUT(request("PUT", "admin", change(0), "https://attacker.invalid")))
      .status,
    403,
  );
  assert.equal(
    (
      await PUT(
        request("PUT", "admin", { ...change(0), config: { scores: false } }),
      )
    ).status,
    400,
  );
  const response = await PUT(request("PUT", "admin", change(0)));
  assert.equal(response.status, 200);
  const state = await readControl();
  assert.equal(state.revision, 1);
  assert.equal(state.config.mode, "reduced");
  const audit = await readAudit();
  assert.equal(audit.length, 1);
  assert.equal(audit[0].before.mode, "normal");
  assert.equal(audit[0].after.mode, "reduced");
  assert.notEqual(audit[0].actor, "admin-1");
  assert.equal(audit[0].actor.length, 16);
  assert.equal(await optionalServiceEnabled("shop"), true);
  assert.equal(await optionalServiceEnabled("walletUpdates"), false);
});
test("concurrent edits have one winner and a matching audit revision", async () => {
  const results = await Promise.allSettled([
    writeControl(change(1, "essential"), "admin-1"),
    writeControl(change(1, "normal"), "admin-1"),
  ]);
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  assert.ok(
    results.some(
      (r) => r.status === "rejected" && r.reason instanceof Conflict,
    ),
  );
  assert.equal((await readControl()).revision, 2);
  assert.equal((await readAudit()).length, 2);
  const stale = await PUT(request("PUT", "admin", change(1)));
  assert.equal(stale.status, 409);
});
test("audit failures roll back the control change and the role cannot rewrite history", async () => {
  await assert.rejects(() =>
    controlPool()!.query("UPDATE ops_audit SET reason = 'rewrite history'"),
  );
  await assert.rejects(() => controlPool()!.query("DELETE FROM ops_audit"));
  await admin.query("REVOKE INSERT ON ops_audit FROM ops_runtime");
  await assert.rejects(() => writeControl(change(2, "normal"), "admin-1"));
  assert.equal((await readControl()).revision, 2);
  assert.equal((await readAudit()).length, 2);
  await admin.query("GRANT INSERT ON ops_audit TO ops_runtime");
});
test("primary database unavailable does not prevent an audited emergency change", async () => {
  const metricsUrl = process.env.OPS_METRICS_DATABASE_URL;
  const primaryUrl = process.env.DATABASE_URL;
  process.env.DATABASE_URL = "postgres://unused@127.0.0.1:1/unavailable";
  process.env.OPS_METRICS_DATABASE_URL = process.env.DATABASE_URL;
  const result = await PUT(request("PUT", "admin", change(2, "essential")));
  assert.equal(result.status, 200);
  assert.equal((await readControl()).config.mode, "essential");
  process.env.DATABASE_URL = primaryUrl;
  process.env.OPS_METRICS_DATABASE_URL = metricsUrl;
});
test("configured control-store outage pauses optional work instead of silently reopening it", async () => {
  await admin.query("ALTER TABLE ops_control RENAME TO ops_control_offline");
  invalidateControls();
  try {
    const state = await controlState();
    assert.equal(state.store, "unavailable");
    assert.ok(Object.values(state.effective).every((v) => !v));
    assert.equal(
      (await PUT(request("PUT", "admin", change(3, "normal")))).status,
      503,
    );
  } finally {
    await admin.query("ALTER TABLE ops_control_offline RENAME TO ops_control");
    invalidateControls();
  }
  assert.equal((await controlState()).store, "ready");
});
test("control DSN cannot point at the primary database", async () => {
  const controlUrl = process.env.OPS_DATABASE_URL;
  process.env.OPS_DATABASE_URL = process.env.DATABASE_URL;
  invalidateControls();
  assert.equal((await controlState()).store, "unavailable");
  process.env.OPS_DATABASE_URL = controlUrl;
  invalidateControls();
});
test("delivery aggregate follows the parent table contract without reading recipients or payloads", async () => {
  await primary.query(
    'CREATE TABLE "deliveryJob" ("createdAt" timestamptz NOT NULL, "sentAt" timestamptz, attempts integer NOT NULL, "failedAt" timestamptz, "cancelledAt" timestamptz, kind text NOT NULL, payload jsonb)',
  );
  await primary.query(
    `INSERT INTO "deliveryJob" VALUES (now() - interval '5 minutes', NULL, 2, NULL, NULL, 'verification', '{"email":"must-not-leave-database@example.invalid"}'), (now(), now(), 1, NULL, NULL, 'reset', '{}'), (now(), NULL, 3, now(), NULL, 'submission', '{}'), (now() - interval '1 day', NULL, 50, NULL, now(), 'verification', '{}')`,
  );
  const { rows } = await primary.query(aggregateQueries.queue!);
  assert.equal(rows[0]["queue.pending"], 1);
  assert.equal(rows[0]["queue.failed"], 1);
  assert.equal(rows[0]["queue.attempts"], 2);
  assert.ok(rows[0]["queue.oldest"] >= 299);
  assert.ok(rows[0]["queue.oldest"] < 360, "Cancelled jobs cannot determine pending age");
  assert.ok(!JSON.stringify(rows).includes("example.invalid"));
});
