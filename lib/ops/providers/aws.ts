import {
  CloudWatchClient,
  GetMetricDataCommand,
  type GetMetricDataCommandInput,
  type GetMetricDataCommandOutput,
  type MetricDataQuery,
} from "@aws-sdk/client-cloudwatch";
import {
  CostExplorerClient,
  GetCostAndUsageCommand,
  type GetCostAndUsageCommandInput,
  type GetCostAndUsageCommandOutput,
} from "@aws-sdk/client-cost-explorer";
import { GetSendStatisticsCommand, SESClient } from "@aws-sdk/client-ses";

import type { Metric, MetricId, Provider } from "../model";
import {
  emptyResult,
  finite,
  instant,
  monthWindow,
  outcome,
  type Env,
  type ProviderResult,
} from "./common";

export const awsOptions = (env: Env) => ({
  region: env.OPS_AWS_REGION ?? "us-east-1",
  maxAttempts: 1,
  credentials: {
    accessKeyId: env.OPS_AWS_ACCESS_KEY_ID!,
    secretAccessKey: env.OPS_AWS_SECRET_ACCESS_KEY!,
    ...(env.OPS_AWS_SESSION_TOKEN
      ? { sessionToken: env.OPS_AWS_SESSION_TOKEN }
      : {}),
  },
});
const hasCredentials = (env: Env) =>
  !!(env.OPS_AWS_ACCESS_KEY_ID && env.OPS_AWS_SECRET_ACCESS_KEY);
type Query = {
  id: MetricId;
  provider: Provider;
  namespace: string;
  name: string;
  dimensions: { Name: string; Value: string }[];
  stat: "Sum" | "Average";
  daily?: boolean;
  scope: Metric["scope"];
};
export function cloudWatchQueries(env: Env): Query[] {
  const queries: Query[] = [];
  if (env.OPS_APPSYNC_API_ID && env.OPS_APPSYNC_NAMESPACE) {
    const dimensions = [
      { Name: "EventAPIId", Value: env.OPS_APPSYNC_API_ID },
      { Name: "ChannelNamespaceName", Value: env.OPS_APPSYNC_NAMESPACE },
    ];
    for (const [id, name] of [
      ["appsync.messages", "OutboundMessages"],
      ["appsync.inbound", "InboundMessages"],
      ["appsync.connectRequests", "ConnectRequests"],
      ["appsync.active", "ActiveConnections"],
      ["appsync.errors", "PublishServerError"],
    ] as const)
      queries.push({
        id,
        provider: "appsync",
        namespace: "AWS/AppSync",
        name,
        dimensions,
        stat: "Sum",
        scope: "event-api",
      });
  }
  if (env.OPS_S3_BUCKET) {
    const storageTypes = (env.OPS_S3_STORAGE_TYPES ?? "StandardStorage")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (
      storageTypes.length > 30 ||
      new Set(storageTypes).size !== storageTypes.length
    )
      throw new Error("Invalid storage type scope");
    for (const storage of storageTypes)
      queries.push({
        id: "s3.storage",
        provider: "s3",
        namespace: "AWS/S3",
        name: "BucketSizeBytes",
        dimensions: [
          { Name: "BucketName", Value: env.OPS_S3_BUCKET },
          { Name: "StorageType", Value: storage },
        ],
        stat: "Average",
        daily: true,
        scope: "bucket",
      });
    if (env.OPS_S3_REQUEST_FILTER_ID)
      for (const [id, name] of [
        ["s3.requests", "AllRequests"],
        ["s3.uploads", "BytesUploaded"],
        ["s3.failures", "5xxErrors"],
      ] as const)
        queries.push({
          id,
          provider: "s3",
          namespace: "AWS/S3",
          name,
          dimensions: [
            { Name: "BucketName", Value: env.OPS_S3_BUCKET },
            { Name: "FilterId", Value: env.OPS_S3_REQUEST_FILTER_ID },
          ],
          stat: "Sum",
          scope: "bucket",
        });
  }
  return queries;
}
export async function collectCloudWatch(
  env: Env = process.env,
  now = new Date(),
  send?: (
    input: GetMetricDataCommandInput,
  ) => Promise<GetMetricDataCommandOutput>,
): Promise<ProviderResult> {
  const result = emptyResult();
  if (env.OPS_CLOUDWATCH_METRICS !== "1" || !hasCredentials(env))
    return {
      ...result,
      integrations: [
        outcome(
          "aws.cloudwatch",
          "appsync",
          "unconfigured",
          "Enable CloudWatch reads with dedicated monitoring credentials and bucket/API dimensions.",
          now,
        ),
      ],
    };
  const client = new CloudWatchClient(awsOptions(env));
  const deadline = AbortSignal.timeout(12000);
  try {
    const specs = cloudWatchQueries(env);
    if (!specs.length) throw new Error("No CloudWatch dimensions");
    const end = new Date(Math.floor(now.getTime() / 60000) * 60000);
    const start = new Date(end.getTime() - 3 * 86400000);
    const queries: MetricDataQuery[] = specs.map((s, i) => ({
      Id: `m${i}`,
      ReturnData: true,
      MetricStat: {
        Metric: {
          Namespace: s.namespace,
          MetricName: s.name,
          Dimensions: s.dimensions,
        },
        Period: s.daily ? 86400 : 60,
        Stat: s.stat,
      },
    }));
    const all = new Map<string, { timestamps: Date[]; values: number[] }>();
    let token: string | undefined;
    const seen = new Set<string>();
    for (let page = 0; page < 20; page++) {
      const input: GetMetricDataCommandInput = {
        StartTime: start,
        EndTime: end,
        MetricDataQueries: queries,
        ScanBy: "TimestampAscending",
        ...(token ? { NextToken: token } : {}),
      };
      const response = send
        ? await send(input)
        : await client.send(new GetMetricDataCommand(input), {
            abortSignal: deadline,
          });
      if (response.Messages?.length) throw new Error("CloudWatch message");
      for (const row of response.MetricDataResults ?? []) {
        if (
          !row.Id ||
          !/^m\d+$/.test(row.Id) ||
          !specs[Number(row.Id.slice(1))] ||
          row.StatusCode !== "Complete" ||
          row.Messages?.length ||
          row.Timestamps?.length !== row.Values?.length
        )
          throw new Error("Incomplete CloudWatch result");
        const prev = all.get(row.Id) ?? { timestamps: [], values: [] };
        prev.timestamps.push(...(row.Timestamps ?? []));
        prev.values.push(...(row.Values ?? []));
        all.set(row.Id, prev);
      }
      token = response.NextToken;
      if (!token) break;
      if (seen.has(token) || page === 19)
        throw new Error("Incomplete CloudWatch pagination");
      seen.add(token);
    }
    const storage: Metric[] = [];
    specs.forEach((spec, i) => {
      const row = all.get(`m${i}`);
      if (!row?.values.length) return; // absent data is unknown, never zero
      const points = row.values
        .map((v, j) => ({ value: finite(v), at: row.timestamps[j].getTime() }))
        .filter(
          (p) =>
            Number.isFinite(p.at) &&
            p.at >= start.getTime() &&
            p.at < end.getTime(),
        )
        .sort((a, b) => a.at - b.at);
      const relevant = spec.daily
        ? points.slice(-1)
        : points.filter((p) => p.at >= end.getTime() - 3600000);
      if (!relevant.length) return;
      const latest = relevant[relevant.length - 1];
      const metric: Metric = {
        id: spec.id,
        value:
          spec.daily || spec.id === "appsync.active"
            ? latest.value
            : relevant.reduce((sum, p) => sum + p.value, 0),
        source: "cloudwatch",
        scope: spec.scope,
        periodStart: new Date(relevant[0].at).toISOString(),
        periodEnd: new Date(latest.at + (spec.daily ? 0 : 60000)).toISOString(),
        observedAt: new Date(latest.at).toISOString(),
        maxAgeSeconds: spec.daily ? 259200 : 900,
      };
      if (spec.daily) storage.push(metric);
      else result.metrics.push(metric);
    });
    // Sum only when every configured storage class has an observation for the same day.
    const expectedStorage = specs.filter((q) => q.daily).length;
    if (
      storage.length === expectedStorage &&
      storage.length &&
      new Set(storage.map((m) => m.observedAt)).size === 1
    )
      result.metrics.push({
        ...storage[0],
        value: storage.reduce((s, m) => s + m.value, 0),
      });
    for (const provider of [...new Set(specs.map((q) => q.provider))])
      result.integrations.push(
        outcome(
          `aws.cloudwatch.${provider}`,
          provider,
          "ready",
          provider === "s3"
            ? "CloudWatch reads succeeded. Storage covers configured storage classes; request data requires an existing request-metrics filter. Missing series stay unavailable."
            : "CloudWatch Event API namespace metrics. Message units are metered 5 kB chunks; active connections are the latest one-minute sum. Errors cover WebSocket server-side publish errors only.",
          now,
        ),
      );
    return result;
  } catch {
    return {
      ...emptyResult(),
      integrations: [
        outcome(
          "aws.cloudwatch",
          "appsync",
          "unavailable",
          "CloudWatch collection was incomplete or refused. Check monitoring grants, region, API namespace and bucket metric settings.",
          now,
        ),
      ],
    };
  } finally {
    client.destroy();
  }
}
const costServices: Record<string, Provider> = {
  "Amazon Simple Email Service": "ses",
  "Amazon Simple Storage Service": "s3",
  "AWS AppSync": "appsync",
};
export async function collectCosts(
  env: Env = process.env,
  now = new Date(),
  send?: (
    input: GetCostAndUsageCommandInput,
  ) => Promise<GetCostAndUsageCommandOutput>,
): Promise<ProviderResult> {
  const result = emptyResult();
  if (
    env.OPS_AWS_COSTS !== "1" ||
    !hasCredentials(env) ||
    !env.OPS_AWS_COST_ACCOUNT_ID
  )
    return {
      ...result,
      integrations: [
        outcome(
          "aws.costs",
          "s3",
          "unconfigured",
          "Cost Explorer requires explicit opt-in, billing credentials and a linked account scope. Reads can incur AWS API fees.",
          now,
        ),
      ],
    };
  const deadline = AbortSignal.timeout(12000);
  const client = new CostExplorerClient({
    ...awsOptions(env),
    region: "us-east-1",
  });
  try {
    const window = monthWindow(now, env.OPS_BILLING_START);
    if (window.start === window.end) {
      result.integrations.push(
        outcome(
          "aws.costs",
          "s3",
          "ready",
          "No completed billing day yet.",
          now,
        ),
      );
      return result;
    }
    const filters = [
      {
        Dimensions: {
          Key: "LINKED_ACCOUNT" as const,
          Values: [env.OPS_AWS_COST_ACCOUNT_ID],
        },
      },
      {
        Dimensions: {
          Key: "SERVICE" as const,
          Values: Object.keys(costServices),
        },
      },
    ];
    const tag =
      env.OPS_AWS_COST_TAG_KEY && env.OPS_AWS_COST_TAG_VALUE
        ? {
            Tags: {
              Key: env.OPS_AWS_COST_TAG_KEY,
              Values: [env.OPS_AWS_COST_TAG_VALUE],
            },
          }
        : null;
    if (!!env.OPS_AWS_COST_TAG_KEY !== !!env.OPS_AWS_COST_TAG_VALUE)
      throw new Error("Incomplete cost tag");
    const totals = new Map<Provider, number>();
    let estimated = false,
      token: string | undefined;
    const seen = new Set<string>();
    let latest = window.start;
    for (let page = 0; page < 20; page++) {
      const input: GetCostAndUsageCommandInput = {
        TimePeriod: {
          Start: window.start.slice(0, 10),
          End: window.end.slice(0, 10),
        },
        Granularity: "DAILY",
        Metrics: ["UnblendedCost"],
        GroupBy: [{ Type: "DIMENSION", Key: "SERVICE" }],
        Filter: { And: [...filters, ...(tag ? [tag] : [])] },
        ...(token ? { NextPageToken: token } : {}),
      };
      const data = send
        ? await send(input)
        : await client.send(new GetCostAndUsageCommand(input), {
            abortSignal: deadline,
          });
      for (const period of data.ResultsByTime ?? []) {
        if (!period.TimePeriod?.Start || !period.TimePeriod?.End)
          throw new Error("Missing cost interval");
        const from = instant(`${period.TimePeriod.Start}T00:00:00.000Z`),
          to = instant(`${period.TimePeriod.End}T00:00:00.000Z`);
        if (from < window.start || to > window.end || from >= to)
          throw new Error("Cost interval outside query");
        if (to > latest) latest = to;
        estimated ||= period.Estimated === true;
        for (const group of period.Groups ?? []) {
          const provider = costServices[group.Keys?.[0] ?? ""];
          const cost = group.Metrics?.UnblendedCost;
          if (!provider || cost?.Unit !== "USD" || cost.Amount === undefined)
            throw new Error("Invalid cost scope or currency");
          totals.set(
            provider,
            (totals.get(provider) ?? 0) + finite(cost.Amount),
          );
        }
      }
      token = data.NextPageToken;
      if (!token) break;
      if (seen.has(token) || page === 19)
        throw new Error("Incomplete Cost Explorer pagination");
      seen.add(token);
    }
    for (const [provider, value] of totals)
      result.metrics.push({
        id: `${provider}.cost` as MetricId,
        value,
        source: "cost-explorer",
        scope: tag ? "tagged-account" : "account",
        costBasis: estimated ? "provider-estimate" : "billed",
        periodStart: window.start,
        periodEnd: latest,
        observedAt: latest,
        maxAgeSeconds: 259200,
      });
    result.integrations.push(
      outcome(
        "aws.costs",
        "s3",
        "ready",
        tag
          ? "Cost Explorer unblended service costs for the configured linked account and allocation tag. In-progress charges may be estimated; not an invoice total."
          : "Cost Explorer unblended service costs for the entire configured linked account, not just this project. In-progress charges may be estimated.",
        now,
      ),
    );
    return result;
  } catch {
    return {
      ...emptyResult(),
      integrations: [
        outcome(
          "aws.costs",
          "s3",
          "unavailable",
          "AWS billing could not be read completely. Check Cost Explorer access, linked account, active allocation tags and date window.",
          now,
        ),
      ],
    };
  } finally {
    client.destroy();
  }
}
export async function collectSesStats(
  env: Env = process.env,
  now = new Date(),
): Promise<ProviderResult> {
  if (env.OPS_SES_METRICS !== "1" || !hasCredentials(env)) return emptyResult();
  const client = new SESClient(awsOptions(env));
  const result = emptyResult();
  try {
    const data = await client.send(new GetSendStatisticsCommand({}), {
      abortSignal: AbortSignal.timeout(8000),
    });
    const points = (data.SendDataPoints ?? []).filter(
      (p) =>
        p.Timestamp &&
        p.Timestamp.getTime() <= now.getTime() &&
        p.Timestamp.getTime() >= now.getTime() - 86400000,
    );
    if (points.length)
      for (const [id, key] of [
        ["ses.bounces", "Bounces"],
        ["ses.complaints", "Complaints"],
        ["ses.failures", "Rejects"],
      ] as const) {
        if (points.some((p) => p[key] === undefined)) continue;
        const timestamps = points.map((p) => p.Timestamp!.getTime());
        result.metrics.push({
          id,
          value: points.reduce((sum, p) => sum + finite(p[key]), 0),
          source: "ses",
          scope: "account",
          periodStart: new Date(Math.min(...timestamps)).toISOString(),
          periodEnd: now.toISOString(),
          observedAt: new Date(Math.max(...timestamps)).toISOString(),
          maxAgeSeconds: 1800,
        });
      }
    result.integrations.push(
      outcome(
        "ses.statistics",
        "ses",
        "ready",
        "Account-level SES bounces, complaints and rejected sends over available 15-minute points in the last 24 hours. Empty series stay unavailable.",
        now,
      ),
    );
    return result;
  } catch {
    return {
      ...emptyResult(),
      integrations: [
        outcome(
          "ses.statistics",
          "ses",
          "unavailable",
          "SES send statistics could not be read. Check ses:GetSendStatistics grants.",
          now,
        ),
      ],
    };
  } finally {
    client.destroy();
  }
}
