import assert from "node:assert/strict";
import { test } from "node:test";

import { alertsFor } from "../../lib/ops/model";
import {
  cloudWatchQueries,
  collectCloudWatch,
  collectCosts,
} from "../../lib/ops/providers/aws";
import {
  emptyResult,
  memo,
  monthWindow,
  readText,
} from "../../lib/ops/providers/common";
import { collectNeon, neonUnits } from "../../lib/ops/providers/neon";
import { collectVercel, parseVercel } from "../../lib/ops/providers/vercel";
import { collectWallet } from "../../lib/ops/providers/wallet";

const now = new Date("2026-12-30T12:00:00Z");
const from = "2026-12-29T08:00:00.000Z",
  to = "2026-12-30T08:00:00.000Z";
const env = {
  OPS_VERCEL_TOKEN: "test-only",
  OPS_VERCEL_TEAM_ID: "team_test",
  OPS_VERCEL_PROJECT_ID: "prj_test",
};
const row = {
  BilledCost: "2.5",
  BillingCurrency: "USD",
  ChargePeriodStart: from,
  ChargePeriodEnd: to,
  SubAccountId: "team_test",
  ChargeCategory: "Usage",
  ServiceName: "Edge Requests",
  ConsumedQuantity: "123",
  ConsumedUnit: "Requests",
  Tags: { ProjectId: "prj_test" },
};
const jsonFetch = (value: unknown) =>
  (async () => Response.json(value)) as typeof fetch;
test("Vercel uses billed cost, includes credits, excludes unrelated projects and retains units", () => {
  const result = parseVercel(
    [
      row,
      {
        ...row,
        BilledCost: "-1",
        ConsumedQuantity: null,
        ConsumedUnit: null,
        ChargeCategory: "Credit",
      },
      { ...row, BilledCost: "999", Tags: { ProjectId: "other" } },
    ]
      .map((r) => JSON.stringify(r))
      .join("\n"),
    env,
    now,
  );
  assert.equal(result.metrics[0].value, 1.5);
  assert.equal(result.metrics[0].scope, "project");
  assert.equal(result.usage[0].value, 123);
  assert.equal(result.usage[0].unit, "Requests");
  assert.equal(result.metrics[0].observedAt, to);
});
test("Vercel refuses cross-team rows, currency changes and truncated JSONL", async () => {
  for (const text of [
    JSON.stringify({ ...row, SubAccountId: "other" }),
    JSON.stringify({ ...row, BillingCurrency: "CAD" }),
    JSON.stringify(row) + "\n{",
  ]) {
    const result = await collectVercel(
      env,
      now,
      (async () => new Response(text)) as typeof fetch,
    );
    assert.equal(result.integrations[0].status, "unavailable");
    assert.equal(result.metrics.length, 0);
  }
  assert.equal(parseVercel("", env, now).metrics.length, 0);
});
test("provider GET refuses redirects and scopes billing to configured team", async () => {
  await collectVercel(env, now, (async (url, options) => {
    assert.match(
      String(url),
      /^https:\/\/api.vercel.com\/v1\/billing\/charges\?/,
    );
    assert.equal(new URL(String(url)).searchParams.get("teamId"), "team_test");
    assert.equal(options?.method, "GET");
    assert.equal(options?.redirect, "error");
    return new Response("");
  }) as typeof fetch);
  await assert.rejects(() => readText(new Response("1234"), 3));
});
const neonEnv = {
  OPS_NEON_TOKEN: "test-only",
  OPS_NEON_PROJECT_ID: "project_test",
  OPS_NEON_ORG_ID: "org_test",
};
const snapshot = {
  project: {
    id: "project_test",
    consumption_period_start: "2026-12-01T00:00:00Z",
    compute_time_seconds: 3600,
  },
};
const neonPage = {
  projects: [
    {
      project_id: "project_test",
      periods: [
        {
          period_plan: "launch",
          consumption: [
            {
              timeframe_start: "2026-12-28T00:00:00Z",
              timeframe_end: "2026-12-29T00:00:00Z",
              metrics: [
                { metric_name: "compute_unit_seconds", value: 7200 },
                { metric_name: "root_branch_bytes_month", value: 1e9 },
              ],
            },
          ],
        },
      ],
    },
  ],
  pagination: {},
};
test("Neon converts billing units and preserves missing invoice cost", async () => {
  const result = await collectNeon(neonEnv, now, (async (url) =>
    Response.json(
      String(url).includes("consumption_history") ? neonPage : snapshot,
    )) as typeof fetch);
  assert.equal(result.metrics.find((m) => m.id === "neon.compute")?.value, 2);
  assert.equal(result.usage.find((m) => m.unit === "GB-months")?.value, 1);
  assert.equal(
    result.metrics.some((m) => m.id === "neon.cost"),
    false,
  );
  assert.equal(result.integrations.find(i => i.key === "neon.usage")?.status, "ready");
});
test("Neon optional rates produce explicitly estimated usage cost, not reported cost", async () => {
  const rates = Object.fromEntries(
    Object.keys(neonUnits).map((key) => [key, { usdPerUnit: 1, allowance: 0 }]),
  );
  const result = await collectNeon(
    { ...neonEnv, OPS_NEON_RATES_JSON: JSON.stringify(rates) },
    now,
    (async (url) =>
      Response.json(
        String(url).includes("consumption_history") ? neonPage : snapshot,
      )) as typeof fetch,
  );
  assert.equal(result.metrics.find((m) => m.id === "neon.cost")?.value, 3);
  assert.equal(
    result.metrics.find((m) => m.id === "neon.cost")?.costBasis,
    "configured-rates",
  );
});
test("Neon pagination is complete or no usage totals are published", async () => {
  let pages = 0;
  const result = await collectNeon(neonEnv, now, (async (url) => {
    if (!String(url).includes("consumption_history"))
      return Response.json(snapshot);
    pages++;
    return Response.json({ ...neonPage, pagination: { cursor: "repeat" } });
  }) as typeof fetch);
  assert.equal(pages, 2);
  assert.equal(result.metrics.length, 0);
  assert.equal(result.integrations[0].status, "unavailable");
  const wrong = await collectNeon(
    neonEnv,
    now,
    jsonFetch({ project: { id: "wrong" } }),
  );
  assert.equal(wrong.metrics.length, 0);
});
test("Neon free-plan snapshot mode uses project counters without inventing billing cost", async () => {
  const result = await collectNeon(
    { ...neonEnv, OPS_NEON_MODE: "snapshot" },
    now,
    jsonFetch(snapshot),
  );
  assert.equal(result.metrics[0].value, 1);
  assert.equal(
    result.metrics.some((m) => m.id === "neon.cost"),
    false,
  );
});
const awsEnv = {
  OPS_AWS_ACCESS_KEY_ID: "test-only",
  OPS_AWS_SECRET_ACCESS_KEY: "test-only",
  OPS_CLOUDWATCH_METRICS: "1",
  OPS_APPSYNC_API_ID: "api_test",
  OPS_APPSYNC_NAMESPACE: "judging",
  OPS_S3_BUCKET: "bucket_test",
  OPS_S3_REQUEST_FILTER_ID: "entire-bucket",
};
test("CloudWatch uses Event API dimensions and configured bucket/filter rather than GraphQL IDs", () => {
  const queries = cloudWatchQueries(awsEnv);
  const appsync = queries.find((q) => q.id === "appsync.messages")!;
  assert.deepEqual(appsync.dimensions, [
    { Name: "EventAPIId", Value: "api_test" },
    { Name: "ChannelNamespaceName", Value: "judging" },
  ]);
  assert.equal(
    queries.find((q) => q.id === "s3.requests")?.dimensions[1].Value,
    "entire-bucket",
  );
});
test("CloudWatch preserves timestamps, gauges and sums; absent series stay absent", async () => {
  const recent = new Date(now.getTime() - 120000);
  const result = await collectCloudWatch(awsEnv, now, async () => ({
    $metadata: {},
    MetricDataResults: [
      {
        Id: "m0",
        StatusCode: "Complete",
        Timestamps: [recent, new Date(recent.getTime() + 60000)],
        Values: [2, 3],
      },
      {
        Id: "m3",
        StatusCode: "Complete",
        Timestamps: [recent, new Date(recent.getTime() + 60000)],
        Values: [20, 21],
      },
    ],
  }));
  assert.equal(
    result.metrics.find((m) => m.id === "appsync.messages")?.value,
    5,
  );
  assert.equal(
    result.metrics.find((m) => m.id === "appsync.active")?.value,
    21,
  );
  assert.equal(
    result.metrics.some((m) => m.id === "s3.storage"),
    false,
  );
});
test("CloudWatch partial data and unbounded pagination cannot appear as complete totals", async () => {
  const partial = await collectCloudWatch(awsEnv, now, async () => ({
    $metadata: {},
    MetricDataResults: [
      { Id: "m0", StatusCode: "PartialData", Timestamps: [now], Values: [1] },
    ],
  }));
  assert.equal(partial.metrics.length, 0);
  assert.equal(partial.integrations[0].status, "unavailable");
  let calls = 0;
  const repeated = await collectCloudWatch(awsEnv, now, async () => {
    calls++;
    return { $metadata: {}, NextToken: "repeat" };
  });
  assert.equal(calls, 2);
  assert.equal(repeated.metrics.length, 0);
});
const costEnv = {
  ...awsEnv,
  OPS_AWS_COSTS: "1",
  OPS_AWS_COST_ACCOUNT_ID: "123456789012",
  OPS_AWS_COST_TAG_KEY: "event",
  OPS_AWS_COST_TAG_VALUE: "hc27",
};
test("Cost Explorer scopes linked account and tag, exhausts pages and preserves provider estimates", async () => {
  let calls = 0;
  const result = await collectCosts(costEnv, now, async (input) => {
    calls++;
    assert.ok(JSON.stringify(input.Filter).includes("LINKED_ACCOUNT"));
    assert.ok(JSON.stringify(input.Filter).includes('"event"'));
    assert.deepEqual(input.Metrics, ["UnblendedCost"]);
    return {
      $metadata: {},
      ...(calls === 1 ? { NextPageToken: "next" } : {}),
      ResultsByTime: [
        {
          TimePeriod: { Start: "2026-12-28", End: "2026-12-29" },
          Estimated: true,
          Groups: [
            {
              Keys: ["Amazon Simple Storage Service"],
              Metrics: {
                UnblendedCost: {
                  Amount: calls === 1 ? "2" : "-0.5",
                  Unit: "USD",
                },
              },
            },
          ],
        },
      ],
    };
  });
  assert.equal(calls, 2);
  assert.equal(result.metrics[0].value, 1.5);
  assert.equal(result.metrics[0].scope, "tagged-account");
  assert.equal(result.metrics[0].costBasis, "provider-estimate");
});
test("Cost Explorer empty, wrong currency and failures never fabricate zero", async () => {
  const empty = await collectCosts(costEnv, now, async () => ({
    $metadata: {},
    ResultsByTime: [],
  }));
  assert.equal(empty.metrics.length, 0);
  const bad = await collectCosts(costEnv, now, async () => ({
    $metadata: {},
    ResultsByTime: [
      {
        TimePeriod: { Start: "2026-12-28", End: "2026-12-29" },
        Groups: [
          {
            Keys: ["Amazon Simple Storage Service"],
            Metrics: { UnblendedCost: { Amount: "1", Unit: "CAD" } },
          },
        ],
      },
    ],
  }));
  assert.equal(bad.metrics.length, 0);
  assert.equal(bad.integrations[0].status, "unavailable");
  const disabled = await collectCosts({}, now, async () => {
    throw new Error("Must never run");
  });
  assert.equal(disabled.integrations[0].status, "unconfigured");
});
test("WalletWallet reads account monthly quota without deriving invoice prices from plan names", async () => {
  const result = await collectWallet(
    { OPS_WALLET_TOKEN: "test-only" },
    now,
    jsonFetch({
      count: 40,
      limit: 1000,
      remaining: 960,
      resetDate: "2027-01-01",
      plan: "free",
    }),
  );
  assert.equal(result.metrics[0].id, "wallet.monthly");
  assert.equal(result.metrics[0].limit, 1000);
  assert.equal(
    result.metrics.some((m) => m.id === "wallet.cost"),
    false,
  );
});
test("provider caches coalesce refreshes and billing freshness is distinct from live telemetry", async () => {
  let calls = 0;
  const run = async () => {
    calls++;
    return emptyResult();
  };
  await Promise.all([
    memo("test-coalescing", 10000, run),
    memo("test-coalescing", 10000, run),
  ]);
  assert.equal(calls, 1);
  const metric = {
    id: "vercel.cost" as const,
    value: 2,
    source: "vercel" as const,
    observedAt: to,
    periodStart: from,
    periodEnd: to,
    maxAgeSeconds: 172800,
  };
  assert.equal(alertsFor([metric], [], {}, now.getTime()).length, 0);
  assert.equal(
    alertsFor([{ ...metric, maxAgeSeconds: 300 }], [], {}, now.getTime())
      .length,
    1,
  );
  assert.equal(
    monthWindow(now, "2026-12-01T18:00:00Z").start,
    "2026-12-01T00:00:00.000Z",
  );
});

test("invalid Neon rate configuration preserves measured usage and flags only the cost estimate", async () => {
  const result = await collectNeon(
    { ...neonEnv, OPS_NEON_RATES_JSON: "{}" },
    now,
    (async (url) =>
      Response.json(
        String(url).includes("consumption_history") ? neonPage : snapshot,
      )) as typeof fetch,
  );
  assert.equal(result.metrics.find((m) => m.id === "neon.compute")?.value, 2);
  assert.equal(
    result.metrics.some((m) => m.id === "neon.cost"),
    false,
  );
  assert.equal(
    result.integrations.find((i) => i.key === "neon.cost")?.status,
    "unavailable",
  );
});
test("S3 storage is not a partial total when a configured storage class has no data", async () => {
  const result = await collectCloudWatch(
    { ...awsEnv, OPS_S3_STORAGE_TYPES: "StandardStorage,StandardIAStorage" },
    now,
    async () => ({
      $metadata: {},
      MetricDataResults: [
        {
          Id: "m5",
          StatusCode: "Complete",
          Timestamps: [new Date("2026-12-29T00:00:00Z")],
          Values: [100],
        },
      ],
    }),
  );
  assert.equal(
    result.metrics.some((m) => m.id === "s3.storage"),
    false,
  );
});
