import { z } from "zod";

export const services = [
  "liveUpdates",
  "optionalEmail",
  "passEmail",
  "walletUpdates",
  "games",
  "betting",
  "shop",
  "profileTracking",
] as const;
export type OptionalService = (typeof services)[number];
export const modes = ["normal", "reduced", "essential"] as const;
export type Mode = (typeof modes)[number];
export const serviceLabels: Record<OptionalService, string> = {
  liveUpdates: "Judging live updates",
  optionalEmail: "Application reminders",
  passEmail: "Pass emails",
  walletUpdates: "Wallet updates",
  games: "Mini games",
  betting: "Betting",
  shop: "Shop redemptions",
  profileTracking: "Profile visit rewards",
};
export const modeDescriptions: Record<Mode, string> = {
  normal: "All optional services are available unless paused below.",
  reduced:
    "Pause reminders, pass emails, wallet updates, games, betting and profile rewards. Keep live updates and shop available.",
  essential: "Pause all optional services. Judging uses its polling fallback.",
};
export const metricDefinitions = {
  "vercel.requests": ["vercel", "Requests", "count"],
  "vercel.invocations": ["vercel", "Function invocations", "count"],
  "vercel.duration": ["vercel", "Execution duration", "seconds"],
  "vercel.errors": ["vercel", "Server error rate", "percent"],
  "vercel.latency": ["vercel", "Request p95 latency", "milliseconds"],
  "vercel.bandwidth": ["vercel", "Data transfer", "bytes"],
  "vercel.cost": ["vercel", "Reported cost", "usd"],
  "neon.cpu": ["neon", "Compute CPU utilization", "percent"],
  "neon.latency": ["neon", "Query p95 latency", "milliseconds"],
  "neon.lockWaits": ["neon", "Sessions waiting on locks", "count"],
  "neon.compute": ["neon", "Compute unit-hours", "hours"],
  "neon.storage": ["neon", "Database size", "bytes"],
  "neon.connections": ["neon", "Database sessions", "count"],
  "neon.cost": ["neon", "Reported cost", "usd"],
  "ses.sent": ["ses", "Sent in last 24 hours", "count"],
  "ses.rate": ["ses", "Maximum send rate", "perSecond"],
  "ses.bounces": ["ses", "Bounces", "count"],
  "ses.complaints": ["ses", "Complaints", "count"],
  "ses.failures": ["ses", "Failed sends", "count"],
  "ses.cost": ["ses", "Reported cost", "usd"],
  "s3.storage": ["s3", "Stored data", "bytes"],
  "s3.requests": ["s3", "Requests", "count"],
  "s3.uploads": ["s3", "Uploaded data", "bytes"],
  "s3.failures": ["s3", "Request server errors", "count"],
  "s3.cost": ["s3", "Reported cost", "usd"],
  "appsync.inbound": ["appsync", "Inbound metered messages", "count"],
  "appsync.connectRequests": ["appsync", "Connection requests", "count"],
  "appsync.messages": ["appsync", "Messages", "count"],
  "appsync.connections": ["appsync", "Connection minutes", "minutes"],
  "appsync.errors": ["appsync", "Errors", "count"],
  "appsync.reconnects": ["appsync", "Reconnects", "count"],
  "appsync.active": ["appsync", "Active connections", "count"],
  "appsync.cost": ["appsync", "Reported cost", "usd"],
  "applications.submitted": ["applications", "Submitted applications", "count"],
  "applications.suppressed": [
    "applications",
    "Duplicate submissions suppressed",
    "count",
  ],
  "applications.failures": ["applications", "Failed submissions", "count"],
  "applications.drafts": ["applications", "Draft applications", "count"],
  "judging.projects": ["judging", "Active event projects", "count"],
  "judging.scores": ["judging", "Submitted scorecards", "count"],
  "judging.saves": ["judging", "Successful score saves", "count"],
  "judging.missing": ["judging", "Missing scorecards", "count"],
  "judging.syncDelay": ["judging", "Score sync p95 delay", "seconds"],
  "judging.issues": ["judging", "Open judging issues", "count"],
  "wallet.monthly": ["wallet", "Monthly pass usage", "count"],
  "wallet.issued": ["wallet", "Issued passes", "count"],
  "wallet.pending": ["wallet", "Pending passes", "count"],
  "wallet.failures": ["wallet", "Failed issuance", "count"],
  "wallet.syncDelay": ["wallet", "Wallet sync p95 delay", "seconds"],
  "wallet.cost": ["wallet", "Reported cost", "usd"],
  "queue.pending": ["queue", "Pending deliveries", "count"],
  "queue.failed": ["queue", "Failed deliveries", "count"],
  "queue.oldest": ["queue", "Oldest pending delivery", "seconds"],
  "queue.attempts": ["queue", "Attempts on pending jobs", "count"],
} as const;
export type MetricId = keyof typeof metricDefinitions;
export const metricIds = Object.keys(metricDefinitions) as [
  MetricId,
  ...MetricId[],
];
export const providers = [
  "vercel",
  "neon",
  "ses",
  "s3",
  "appsync",
  "judging",
  "applications",
  "wallet",
  "queue",
] as const;
export type Provider = (typeof providers)[number];
export const providerLabels: Record<Provider, string> = {
  vercel: "Vercel",
  neon: "Neon / Postgres",
  ses: "Amazon SES",
  s3: "Amazon S3",
  appsync: "AppSync",
  judging: "Judging",
  applications: "Applications",
  wallet: "Wallet",
  queue: "Delivery queue",
};
export const thresholdSchema = z
  .object({
    warning: z.number().finite().nonnegative(),
    critical: z.number().finite().positive(),
  })
  .strict()
  .refine((v) => v.warning < v.critical, "Warning must be below critical");
export const configSchema = z
  .object({
    mode: z.enum(modes),
    disabled: z
      .array(z.enum(services))
      .max(services.length)
      .refine((v) => new Set(v).size === v.length),
    thresholds: z.record(z.enum(metricIds), thresholdSchema),
  })
  .strict();
export type OpsConfig = z.infer<typeof configSchema>;
export const defaultConfig: OpsConfig = {
  mode: "normal",
  disabled: [],
  thresholds: {},
};
export const changeSchema = z
  .object({
    revision: z.number().int().nonnegative(),
    config: configSchema,
    reason: z.string().trim().min(8).max(240),
  })
  .strict();
export type Change = z.infer<typeof changeSchema>;
export type ControlState = {
  config: OpsConfig;
  revision: number;
  updatedAt: string | null;
  store: "ready" | "unconfigured" | "unavailable";
  forced: boolean;
  effective: Record<OptionalService, boolean>;
};

/** Presets and environment restrictions are monotonic: toggles can only pause. */
export function effectiveServices(
  config: OpsConfig,
  env: Partial<NodeJS.ProcessEnv> = process.env,
) {
  const forced = env.OPS_FORCE_MODE;
  const invalid = !!forced && !modes.includes(forced as Mode);
  const rank = Math.max(
    modes.indexOf(config.mode),
    invalid ? 2 : forced ? modes.indexOf(forced as Mode) : 0,
  );
  const disabled = (env.OPS_DISABLED_SERVICES ?? "")
    .split(",")
    .map((v) => v.trim())
    .filter(Boolean);
  const badServices = disabled.some(
    (s) => !services.includes(s as OptionalService),
  );
  return Object.fromEntries(
    services.map((s) => [
      s,
      !badServices &&
        rank < 2 &&
        (rank === 0 || s === "liveUpdates" || s === "shop") &&
        !config.disabled.includes(s) &&
        !disabled.includes(s),
    ]),
  ) as Record<OptionalService, boolean>;
}

export function accessFor(
  token: { sub?: string; role?: unknown } | null,
  env: Partial<NodeJS.ProcessEnv> = process.env,
) {
  const list = (value?: string) =>
    (value ?? "")
      .split(",")
      .map((v) => v.trim())
      .filter(Boolean);
  const admin =
    !!token?.sub &&
    token.role === "admin" &&
    list(env.OPS_ADMIN_IDS).includes(token.sub);
  const read =
    admin ||
    (!!token?.sub &&
      (token.role === "admin" || token.role === "organizer") &&
      list(env.OPS_VIEWER_IDS).includes(token.sub));
  return { read, write: admin };
}

export type Metric = {
  id: MetricId;
  value: number;
  limit?: number;
  observedAt: string;
  periodStart: string;
  periodEnd: string;
  source:
    | "database"
    | "ses"
    | "telemetry"
    | "vercel"
    | "neon"
    | "cloudwatch"
    | "cost-explorer"
    | "wallet";
  maxAgeSeconds?: number;
  scope?:
    | "project"
    | "team"
    | "account"
    | "bucket"
    | "event-api"
    | "tagged-account";
  costBasis?: "billed" | "provider-estimate" | "configured-rates";
};
export type Capability = {
  provider: Provider;
  status: "available" | "unconfigured" | "unavailable";
  detail: string;
  checkedAt: string | null;
  maxAgeSeconds?: number;
};
export type Alert = {
  key: string;
  severity: "warning" | "critical";
  title: string;
  detail: string;
};
export function alertsFor(
  metrics: Metric[],
  capabilities: Capability[],
  thresholds: OpsConfig["thresholds"],
  now = Date.now(),
): Alert[] {
  const alerts: Alert[] = [];
  for (const cap of capabilities)
    if (cap.status === "unavailable")
      alerts.push({
        key: cap.provider,
        severity: "critical",
        title: `${providerLabels[cap.provider]} could not be checked`,
        detail: cap.detail,
      });
  for (const cap of capabilities)
    if (
      cap.status === "available" &&
      cap.checkedAt &&
      now - Date.parse(cap.checkedAt) > (cap.maxAgeSeconds ?? 300) * 1000
    )
      alerts.push({
        key: `${cap.provider}:stale`,
        severity: "warning",
        title: `${providerLabels[cap.provider]} availability is stale`,
        detail:
          "The last availability observation exceeds this source’s freshness window.",
      });
  for (const metric of metrics) {
    if (
      now - Date.parse(metric.observedAt) >
      (metric.maxAgeSeconds ?? 300) * 1000
    ) {
      alerts.push({
        key: `${metric.id}:stale`,
        severity: "warning",
        title: `${metricDefinitions[metric.id][1]} is stale`,
        detail:
          "Last observation exceeds this source’s freshness window. Threshold evaluation is paused.",
      });
      continue;
    }
    const threshold = thresholds[metric.id];
    const ratio =
      metric.limit && metric.limit > 0 ? metric.value / metric.limit : null;
    const severity =
      (threshold && metric.value >= threshold.critical) ||
      (ratio !== null && ratio >= 0.95)
        ? "critical"
        : (threshold && metric.value >= threshold.warning) ||
            (ratio !== null && ratio >= 0.8)
          ? "warning"
          : null;
    if (severity)
      alerts.push({
        key: metric.id,
        severity,
        title: `${providerLabels[metricDefinitions[metric.id][0]]}: ${metricDefinitions[metric.id][1]}`,
        detail: threshold
          ? `Observed ${metric.value}; warning ${threshold.warning}, critical ${threshold.critical}.`
          : `Using ${Math.round(ratio! * 100)}% of the reported quota.`,
      });
  }
  return alerts;
}
