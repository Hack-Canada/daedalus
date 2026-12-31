import { HeadBucketCommand, S3Client } from "@aws-sdk/client-s3";
import { GetSendQuotaCommand, SESClient } from "@aws-sdk/client-ses";
import { Pool } from "@neondatabase/serverless";

import { configureLocalProxy } from "@/lib/db/local-proxy";

import {
  metricDefinitions,
  providers,
  type Capability,
  type Metric,
  type MetricId,
  type Provider,
} from "./model";
import { collectProviders } from "./providers";
import type { Integration, UsageLine } from "./providers/common";
import { readTelemetry } from "./telemetry";

export type Observations = {
  metrics: Metric[];
  integrations: Integration[];
  usage: UsageLine[];
  capabilities: Capability[];
  collectedAt: string;
  telemetry: "unconfigured" | "available" | "unavailable";
};
let pool: Pool | undefined;
function metricsPool() {
  const url = process.env.OPS_METRICS_DATABASE_URL;
  if (!url) return null;
  if (!pool) {
    configureLocalProxy(url);
    pool = new Pool({
      connectionString: url,
      max: 1,
      connectionTimeoutMillis: 1500,
      idleTimeoutMillis: 10000,
      options:
        "-c default_transaction_read_only=on -c statement_timeout=2000 -c lock_timeout=500",
    });
    pool.on("error", () => {});
  }
  return pool;
}
// Fixed, aggregate-only SQL. No user content or row-level details leave Postgres.
export const aggregateQueries: Partial<Record<Provider, string>> = {
  neon: `SELECT pg_database_size(current_database())::float8 AS "neon.storage", (SELECT count(*) FROM pg_stat_activity WHERE datname = current_database())::float8 AS "neon.connections", (SELECT count(*) FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock')::float8 AS "neon.lockWaits"`,
  applications: `SELECT count(*) FILTER (WHERE "submissionStatus" = 'submitted')::float8 AS "applications.submitted", count(*) FILTER (WHERE "submissionStatus" = 'draft')::float8 AS "applications.drafts" FROM "hackerApplication"`,
  judging: `SELECT (SELECT count(*) FROM "judgingProject" WHERE "eventId" = e.id)::float8 AS "judging.projects", (SELECT count(*) FROM "judgingScorecard" WHERE "eventId" = e.id AND status = 'submitted')::float8 AS "judging.scores", (SELECT count(*) FROM "judgingIssue" WHERE "eventId" = e.id AND "resolvedAt" IS NULL)::float8 AS "judging.issues" FROM "judgingEvent" e WHERE e.active = true LIMIT 1`,
  wallet: `SELECT count(*) FILTER (WHERE status = 'issued')::float8 AS "wallet.issued", count(*) FILTER (WHERE status = 'pending')::float8 AS "wallet.pending" FROM "walletPass"`,
  queue: `SELECT count(*) FILTER (WHERE "sentAt" IS NULL AND "failedAt" IS NULL AND "cancelledAt" IS NULL)::float8 AS "queue.pending", count(*) FILTER (WHERE "failedAt" IS NOT NULL)::float8 AS "queue.failed", coalesce(max(extract(epoch from (now() - "createdAt"))) FILTER (WHERE "sentAt" IS NULL AND "failedAt" IS NULL AND "cancelledAt" IS NULL), 0)::float8 AS "queue.oldest", coalesce(sum(attempts) FILTER (WHERE "sentAt" IS NULL AND "failedAt" IS NULL AND "cancelledAt" IS NULL), 0)::float8 AS "queue.attempts" FROM "deliveryJob"`,
};
const baseDetail: Record<Provider, string> = {
  vercel:
    "Configure the Vercel billing collector for provider-reported charges and metered usage.",
  neon: "Enable OPS_METRICS_DATABASE_URL with a read-only role. Neon consumption uses the native project collector.",
  ses: "Opt in with OPS_SES_METRICS=1 and dedicated read-only AWS credentials.",
  s3: "Opt in with OPS_S3_METRICS=1 and OPS_S3_BUCKET for an access check. Storage/request metrics use CloudWatch; costs use Cost Explorer.",
  appsync:
    "Configure the CloudWatch Event API collector and Cost Explorer. A live endpoint alone is not a health check.",
  judging:
    "Connect the read-only database adapter for active event aggregates.",
  applications:
    "Connect the read-only database adapter for application aggregates.",
  wallet:
    "Connect the read-only database adapter for pass counts. Counts do not check WalletWallet availability.",
  queue:
    "Available when the parent release installs the deliveryJob table and the read-only role can select it.",
};
let cache: { until: number; value: Observations } | undefined;
let pending: Promise<Observations> | undefined;
export async function collectObservations(): Promise<Observations> {
  if (cache && cache.until > Date.now()) return cache.value;
  pending ??= collect()
    .then((value) => {
      cache = { until: Date.now() + 60000, value };
      return value;
    })
    .finally(() => {
      pending = undefined;
    });
  return pending;
}
async function collect(): Promise<Observations> {
  const now = new Date().toISOString();
  const capabilities = new Map<Provider, Capability>(
    providers.map((provider) => [
      provider,
      {
        provider,
        status: "unconfigured",
        detail: baseDetail[provider],
        checkedAt: null,
      },
    ]),
  );
  const metrics: Metric[] = [];
  function add(
    id: MetricId,
    value: number,
    source: Metric["source"],
    periodStart = now,
    limit?: number,
  ) {
    if (Number.isFinite(value) && value >= 0)
      metrics.push({
        id,
        value,
        source,
        observedAt: now,
        periodStart,
        periodEnd: now,
        ...(limit && limit > 0 ? { limit } : {}),
      });
  }
  const tasks: Promise<unknown>[] = [];
  const db = metricsPool();
  if (db)
    tasks.push(
      ...Object.entries(aggregateQueries).map(async ([name, query]) => {
        const provider = name as Provider;
        try {
          const result = await db.query(query);
          for (const [id, value] of Object.entries(result.rows[0] ?? {}))
            add(id as MetricId, Number(value), "database");
          capabilities.set(provider, {
            provider,
            status: "available",
            checkedAt: now,
            detail:
              provider === "neon"
                ? "Read-only Postgres query succeeded. Sessions are database-local, not a Neon account quota."
                : provider === "judging" && !result.rows.length
                  ? "Judging tables are reachable; there is no active event."
                  : provider === "wallet"
                    ? "Pass records are readable. External wallet availability is not checked."
                    : "Aggregate query succeeded. Counts are a current snapshot.",
          });
        } catch (error) {
          const missing =
            error &&
            typeof error === "object" &&
            "code" in error &&
            error.code === "42P01";
          capabilities.set(provider, {
            provider,
            status: missing ? "unconfigured" : "unavailable",
            checkedAt: now,
            detail: missing
              ? "Required table is not installed. Apply the owning release before enabling this capability."
              : "Read-only query failed or timed out. Check the database and read-only role grants.",
          });
        }
      }),
    );
  const aws = () => ({
    region: process.env.OPS_AWS_REGION ?? "us-east-1",
    maxAttempts: 1,
    credentials: {
      accessKeyId: process.env.OPS_AWS_ACCESS_KEY_ID!,
      secretAccessKey: process.env.OPS_AWS_SECRET_ACCESS_KEY!,
      ...(process.env.OPS_AWS_SESSION_TOKEN
        ? { sessionToken: process.env.OPS_AWS_SESSION_TOKEN }
        : {}),
    },
  });
  const credentials = !!(
    process.env.OPS_AWS_ACCESS_KEY_ID && process.env.OPS_AWS_SECRET_ACCESS_KEY
  );
  if (process.env.OPS_SES_METRICS === "1" && credentials)
    tasks.push(
      (async () => {
        const client = new SESClient(aws());
        try {
          const quota = await client.send(new GetSendQuotaCommand({}), {
            abortSignal: AbortSignal.timeout(3000),
          });
          if (quota.SentLast24Hours !== undefined)
            add(
              "ses.sent",
              quota.SentLast24Hours,
              "ses",
              new Date(Date.now() - 86400000).toISOString(),
              quota.Max24HourSend,
            );
          if (quota.MaxSendRate !== undefined)
            add("ses.rate", quota.MaxSendRate, "ses");
          capabilities.set("ses", {
            provider: "ses",
            status: "available",
            detail:
              "SES quota API succeeded. Rolling 24-hour usage; no messages are sent.",
            checkedAt: now,
          });
        } catch {
          capabilities.set("ses", {
            provider: "ses",
            status: "unavailable",
            detail:
              "SES quota check failed. Check read-only credentials, region and permissions.",
            checkedAt: now,
          });
        } finally {
          client.destroy();
        }
      })(),
    );
  if (
    process.env.OPS_S3_METRICS === "1" &&
    credentials &&
    process.env.OPS_S3_BUCKET
  )
    tasks.push(
      (async () => {
        const client = new S3Client(aws());
        try {
          await client.send(
            new HeadBucketCommand({ Bucket: process.env.OPS_S3_BUCKET }),
            { abortSignal: AbortSignal.timeout(3000) },
          );
          capabilities.set("s3", {
            provider: "s3",
            status: "available",
            detail:
              "Bucket access check succeeded. Objects are not listed or read. Storage, requests and cost need telemetry.",
            checkedAt: now,
          });
        } catch {
          capabilities.set("s3", {
            provider: "s3",
            status: "unavailable",
            detail:
              "Bucket access check failed. This can mean missing permission, a wrong region or an unavailable bucket.",
            checkedAt: now,
          });
        } finally {
          client.destroy();
        }
      })(),
    );
  const [telemetry, native] = await Promise.all([
    readTelemetry(),
    collectProviders(),
  ]);
  await Promise.allSettled(tasks);
  for (const metric of native.metrics)
    if (!metrics.some((m) => m.id === metric.id)) metrics.push(metric);
  for (const integration of native.integrations) {
    const cap = capabilities.get(integration.provider)!;
    if (cap.status === "unconfigured" && integration.status === "ready")
      capabilities.set(integration.provider, {
        provider: integration.provider,
        status: "available",
        detail:
          "Provider observation APIs are reachable. See collection scopes and billing checks below; this is not an end-to-end runtime health check.",
        checkedAt: integration.checkedAt,
        maxAgeSeconds:
          integration.key === "aws.costs"
            ? 43200
            : integration.key === "vercel.billing"
              ? 7200
              : 1800,
      });
  }
  // Native observations take precedence; telemetry fills missing metrics only.
  for (const metric of telemetry.metrics)
    if (!metrics.some((m) => m.id === metric.id)) metrics.push(metric);
  for (const metric of telemetry.metrics) {
    const provider = metricDefinitions[metric.id][0];
    const native = capabilities.get(provider)!;
    if (
      native.status === "unconfigured" &&
      !telemetry.capabilities.some((c) => c.provider === provider)
    )
      capabilities.set(provider, {
        ...native,
        detail:
          "Usage telemetry is connected. An explicit availability observation is not configured.",
      });
  }
  for (const capability of telemetry.capabilities) {
    const native = capabilities.get(capability.provider)!;
    if (native.status === "unconfigured")
      capabilities.set(capability.provider, capability);
  }
  return {
    collectedAt: now,
    metrics,
    integrations: native.integrations,
    usage: native.usage,
    capabilities: providers.map((p) => capabilities.get(p)!),
    telemetry: !telemetry.configured
      ? "unconfigured"
      : telemetry.failed
        ? "unavailable"
        : "available",
  };
}
