// Run after `next build`. Starts only our local server at the project's fixed port.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import net from "node:net";
import { encode } from "next-auth/jwt";

process.env.JUDGING_PG_PORT = process.env.JUDGING_PG_PORT ?? "54439";
process.env.JUDGING_WS_PORT = process.env.JUDGING_WS_PORT ?? "54440";
const cluster = await import("../judging/cluster");
// Refuse to share or replace an existing app server.
const port = net.createServer();
await new Promise<void>((resolve, reject) => {
  port.once("error", reject);
  port.listen(3001, "127.0.0.1", resolve);
});
await new Promise<void>((resolve) => port.close(() => resolve()));
await cluster.startCluster();
await cluster.createDatabase("hc_judging_ops_smoke");
const pool = cluster.openPool("hc_judging_ops_smoke", 1);
await pool.query(
  readFileSync(new URL("./001-control-store.sql", import.meta.url), "utf8"),
);
await pool.end();
const origin = "http://localhost:3001";
const secret = "local-smoke-secret-never-for-deployment";
const cookie = `authjs.session-token=${await encode({ token: { sub: "smoke-admin", role: "admin" }, secret, salt: "authjs.session-token" })}`;
const safe = cluster.rehearsalEnv("hc_judging_ops_smoke");
for (const key of Object.keys(process.env))
  if (key.startsWith("OPS_")) safe[key] = "";
Object.assign(safe, {
  DATABASE_URL: "postgres://hc:hc@127.0.0.1:1/primary_unavailable",
  OPS_METRICS_DATABASE_URL: "postgres://hc:hc@127.0.0.1:1/primary_unavailable",
  OPS_DATABASE_URL: cluster.databaseUrl("hc_judging_ops_smoke"),
  OPS_ADMIN_IDS: "smoke-admin",
  OPS_ORIGIN: origin,
  AUTH_SECRET: secret,
  NEXT_TELEMETRY_DISABLED: "1",
});
const child = spawn(
  process.execPath,
  ["node_modules/next/dist/bin/next", "start", "--port", "3001"],
  { stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, ...safe } },
);
// Keep logs private unless a check fails; none of the credentials are real.
let output = "";
child.stdout.on("data", (chunk) => {
  output += chunk;
});
child.stderr.on("data", (chunk) => {
  output += chunk;
});
try {
  let ready = false;
  for (let i = 0; i < 100; i++) {
    try {
      const r = await fetch(`${origin}/operations`);
      if (r.ok) {
        ready = true;
        break;
      }
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  assert.ok(ready, "Local production server did not start");
  const page = await fetch(`${origin}/operations`, {
    headers: { Cookie: cookie },
  });
  const html = await page.text();
  assert.equal(page.status, 200);
  assert.match(html, /Event operations/);
  assert.ok(!html.includes("clarity.ms"));
  assert.match(page.headers.get("cache-control")!, /no-store/);
  assert.equal((await fetch(`${origin}/api/operations`)).status, 403);
  const response = await fetch(`${origin}/api/operations`, {
    headers: { Cookie: cookie },
  });
  const snapshot = await response.json();
  assert.equal(response.status, 200);
  assert.equal(snapshot.control.store, "ready");
  assert.equal(
    snapshot.observations.capabilities.find(
      (c: { provider: string }) => c.provider === "neon",
    ).status,
    "unavailable",
  );
  const saved = await fetch(`${origin}/api/operations`, {
    method: "PUT",
    headers: {
      Cookie: cookie,
      Origin: origin,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      revision: 0,
      config: { mode: "essential", disabled: [], thresholds: {} },
      reason: "Local outage rehearsal only",
    }),
  });
  assert.equal(saved.status, 200);
  for (const path of [
    "/api/games/cups",
    "/api/bets/place",
    "/api/shop/redeem",
    "/api/profile/visit",
    "/api/qr-code/send-email",
  ]) {
    const res = await fetch(`${origin}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    });
    assert.equal(res.status, 503, `${path} must pause at the server boundary`);
    assert.equal(res.headers.get("retry-after"), "60");
  }
  // Public schedule still returns its configured fallback during the primary outage.
  const schedule = await fetch(`${origin}/schedule`);
  assert.equal(schedule.status, 200);
  assert.match(await schedule.text(), /Event Schedule/);
  const core = await fetch(`${origin}/api/check-ins`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{}",
  });
  assert.equal(
    core.status,
    401,
    "Check-in retains its ordinary auth check, not an operational pause",
  );
  console.log(
    "HTTP smoke passed: isolated ops page/API and audited change during primary outage; no replay script; all five paused APIs return 503; public schedule 200; core check-in auth 401.",
  );
} catch (error) {
  console.error(output);
  throw error;
} finally {
  child.kill("SIGTERM");
  await new Promise((resolve) => child.once("exit", resolve));
  await cluster.stopCluster();
}
