import assert from "node:assert/strict";
import { test } from "node:test";

import { Pace } from "../../lib/judging/client/pace";
import { readBody } from "../../lib/ops/body";
import {
  accessFor,
  alertsFor,
  changeSchema,
  defaultConfig,
  effectiveServices,
  metricIds,
  services,
  type Metric,
} from "../../lib/ops/model";
import { readTelemetry, telemetrySchema } from "../../lib/ops/telemetry";

const env = { OPS_ADMIN_IDS: "admin-1", OPS_VIEWER_IDS: "organizer-1" };
test("only enrolled staff can read; only enrolled admins can write", () => {
  assert.deepEqual(accessFor(null, env), { read: false, write: false });
  for (const role of ["hacker", "judge", "volunteer", "sponsor", "unassigned"])
    assert.deepEqual(accessFor({ sub: "admin-1", role }, env), {
      read: false,
      write: false,
    });
  assert.deepEqual(accessFor({ sub: "other", role: "admin" }, env), {
    read: false,
    write: false,
  });
  assert.deepEqual(accessFor({ sub: "organizer-1", role: "organizer" }, env), {
    read: true,
    write: false,
  });
  assert.deepEqual(accessFor({ sub: "admin-1", role: "admin" }, env), {
    read: true,
    write: true,
  });
  assert.deepEqual(accessFor({ sub: "admin-1", role: "organizer" }, env), {
    read: false,
    write: false,
  });
});
test("restrictive presets and environment overrides cannot be bypassed by toggles", () => {
  assert.ok(Object.values(effectiveServices(defaultConfig, {})).every(Boolean));
  const reduced = effectiveServices({ ...defaultConfig, mode: "reduced" }, {});
  assert.deepEqual(
    services.filter((s) => reduced[s]),
    ["liveUpdates", "shop"],
  );
  assert.ok(
    Object.values(
      effectiveServices(
        { ...defaultConfig, mode: "essential" },
        { OPS_FORCE_MODE: "normal" },
      ),
    ).every((v) => !v),
  );
  assert.equal(
    effectiveServices(defaultConfig, { OPS_DISABLED_SERVICES: "shop,betting" })
      .shop,
    false,
  );
  assert.equal(
    effectiveServices(defaultConfig, { OPS_DISABLED_SERVICES: "shop,betting" })
      .games,
    true,
  );
  for (const overrides of [
    { OPS_FORCE_MODE: "typo" },
    { OPS_DISABLED_SERVICES: "typo" },
  ])
    assert.ok(
      Object.values(effectiveServices(defaultConfig, overrides)).every(
        (v) => !v,
      ),
    );
  assert.ok(
    !services.some((s) => /score|clock|auth|checkIn|submit|schedule/.test(s)),
  );
});
test("control schema rejects unsupported core switches and invalid thresholds", () => {
  const good = {
    revision: 0,
    config: defaultConfig,
    reason: "Pause optional load",
  };
  assert.equal(changeSchema.safeParse(good).success, true);
  for (const config of [
    { ...defaultConfig, disabled: ["scores"] },
    { ...defaultConfig, scores: false },
    {
      ...defaultConfig,
      thresholds: { "queue.oldest": { warning: 60, critical: 30 } },
    },
    { ...defaultConfig, thresholds: { unknown: { warning: 1, critical: 2 } } },
  ])
    assert.equal(changeSchema.safeParse({ ...good, config }).success, false);
});
const instant = new Date().toISOString();
const metric: Metric = {
  id: "ses.sent",
  value: 90,
  limit: 100,
  source: "ses",
  observedAt: instant,
  periodStart: instant,
  periodEnd: instant,
};
test("alerts honor thresholds, quota boundaries and stale observations", () => {
  assert.equal(alertsFor([{ ...metric, value: 79 }], [], {}).length, 0);
  assert.equal(alertsFor([metric], [], {})[0].severity, "warning");
  assert.equal(
    alertsFor([{ ...metric, value: 95 }], [], {})[0].severity,
    "critical",
  );
  assert.equal(
    alertsFor([metric], [], { "ses.sent": { warning: 10, critical: 85 } })[0]
      .severity,
    "critical",
  );
  const stale = alertsFor(
    [{ ...metric, observedAt: new Date(Date.now() - 400000).toISOString() }],
    [],
    {},
  );
  assert.equal(stale.length, 1);
  assert.match(stale[0].key, /stale/);
  assert.equal(
    alertsFor(
      [],
      [
        {
          provider: "neon",
          status: "unavailable",
          detail: "Timed out",
          checkedAt: instant,
        },
      ],
      {},
    )[0].severity,
    "critical",
  );
  assert.equal(
    alertsFor(
      [],
      [
        {
          provider: "neon",
          status: "unconfigured",
          detail: "No adapter",
          checkedAt: null,
        },
      ],
      {},
    ).length,
    0,
  );
});
test("telemetry accepts only aggregate numeric observations with valid intervals", () => {
  const entry = {
    id: metric.id,
    value: 2,
    observedAt: instant,
    periodStart: instant,
    periodEnd: instant,
  };
  const good = { version: 1, metrics: [entry], availability: [] };
  assert.equal(telemetrySchema.safeParse(good).success, true);
  assert.ok(metricIds.includes("judging.syncDelay"));
  for (const bad of [
    { ...good, email: "person@example.invalid" },
    { ...good, metrics: [{ ...entry, name: "secret" }] },
    { ...good, metrics: [{ ...entry, id: "arbitrary" }] },
    { ...good, metrics: [entry, entry] },
    { ...good, metrics: [{ ...entry, value: -1 }] },
    {
      ...good,
      metrics: [
        { ...entry, observedAt: new Date(Date.now() + 120000).toISOString() },
      ],
    },
    {
      ...good,
      metrics: [
        { ...entry, periodStart: new Date(Date.now() + 10000).toISOString() },
      ],
    },
  ])
    assert.equal(telemetrySchema.safeParse(bad).success, false);
});
test("an unconfigured telemetry adapter performs no request", async () => {
  delete process.env.OPS_TELEMETRY_URL;
  const result = await readTelemetry();
  assert.equal(result.configured, false);
  assert.deepEqual(result.metrics, []);
});
test("bounded body reader rejects oversized chunked JSON", async () => {
  const request = new Request("https://portal.invalid", {
    method: "PUT",
    body: "abc",
  });
  assert.equal(await readBody(request, 3), "abc");
  await assert.rejects(() =>
    readBody(
      new Request("https://portal.invalid", { method: "PUT", body: "1234" }),
      3,
    ),
  );
});
test("background polling floors slow passive checks and can return to normal", () => {
  const pace = new Pace(async () => {});
  pace.setEvery(4000);
  assert.equal(pace.interval, 4000);
  pace.setMinimum(30000);
  assert.equal(pace.interval, 30000);
  pace.live = true;
  assert.equal(pace.interval, 30000);
  pace.setMinimum(0);
  assert.equal(pace.interval, 10000);
  pace.setMinimum(Infinity);
  assert.equal(pace.interval, 10000);
  pace.stop();
});

test("stale availability cannot masquerade as a fresh health check", () => {
  const alerts = alertsFor(
    [],
    [
      {
        provider: "appsync",
        status: "available",
        detail: "Adapter",
        checkedAt: new Date(Date.now() - 400000).toISOString(),
      },
    ],
    {},
  );
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].key, "appsync:stale");
});
test("a critical quota is not downgraded by a lower absolute warning threshold", () => {
  assert.equal(
    alertsFor([{ ...metric, value: 95 }], [], {
      "ses.sent": { warning: 80, critical: 200 },
    })[0].severity,
    "critical",
  );
});
