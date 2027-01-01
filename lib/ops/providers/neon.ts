import { z } from "zod";

import {
  emptyResult,
  finite,
  get,
  instant,
  monthWindow,
  outcome,
  type Env,
  type ProviderResult,
} from "./common";

export const neonUnits: Record<
  string,
  { name: string; unit: string; divisor: number }
> = {
  compute_unit_seconds: { name: "Compute", unit: "CU-hours", divisor: 3600 },
  root_branch_bytes_month: {
    name: "Root branch storage",
    unit: "GB-months",
    divisor: 1e9,
  },
  child_branch_bytes_month: {
    name: "Child branch storage",
    unit: "GB-months",
    divisor: 1e9,
  },
  instant_restore_bytes_month: {
    name: "Restore history",
    unit: "GB-months",
    divisor: 1e9,
  },
  snapshot_storage_bytes_month: {
    name: "Snapshot storage",
    unit: "GB-months",
    divisor: 1e9,
  },
  public_network_transfer_bytes: {
    name: "Public transfer",
    unit: "GB",
    divisor: 1e9,
  },
  private_network_transfer_bytes: {
    name: "Private transfer",
    unit: "GB",
    divisor: 1e9,
  },
  extra_branches_month: {
    name: "Extra branches before allowance",
    unit: "branch-months",
    divisor: 744,
  },
  functions_active_capacity_microseconds: {
    name: "Functions active capacity",
    unit: "capacity-hours",
    divisor: 3.6e9,
  },
  functions_waiting_capacity_microseconds: {
    name: "Functions waiting capacity",
    unit: "capacity-hours",
    divisor: 3.6e9,
  },
  functions_invocations: {
    name: "Function invocations",
    unit: "invocations",
    divisor: 1,
  },
  functions_egress_bytes: {
    name: "Functions transfer",
    unit: "GB",
    divisor: 1e9,
  },
};
const pageSchema = z.object({
  projects: z.array(
    z.object({
      project_id: z.string(),
      periods: z.array(
        z.object({
          period_plan: z.string(),
          consumption: z.array(
            z.object({
              timeframe_start: z.string(),
              timeframe_end: z.string(),
              metrics: z.array(
                z.object({
                  metric_name: z.string(),
                  value: z.number().finite().nonnegative(),
                }),
              ),
            }),
          ),
        }),
      ),
    }),
  ),
  pagination: z.object({ cursor: z.string().optional().nullable() }).optional(),
});
const ratesSchema = z.record(
  z
    .object({
      usdPerUnit: z.number().finite().nonnegative(),
      allowance: z.number().finite().nonnegative(),
    })
    .strict(),
);
export async function collectNeon(
  env: Env = process.env,
  now = new Date(),
  fetcher: typeof fetch = fetch,
): Promise<ProviderResult> {
  const result = emptyResult();
  const deadline = AbortSignal.timeout(12000);
  if (!env.OPS_NEON_TOKEN || !env.OPS_NEON_PROJECT_ID)
    return {
      ...result,
      integrations: [
        outcome(
          "neon.usage",
          "neon",
          "unconfigured",
          "Set the Neon read token and project ID. Paid consumption also requires organization ID.",
          now,
        ),
      ],
    };
  try {
    // Snapshot works on Free too. It supplies the provider's own current billing period.
    const snapshot = JSON.parse(
      await get(
        `https://console.neon.tech/api/v2/projects/${encodeURIComponent(env.OPS_NEON_PROJECT_ID)}`,
        env.OPS_NEON_TOKEN,
        fetcher,
        deadline,
      ),
    );
    if (snapshot.project?.id !== env.OPS_NEON_PROJECT_ID)
      throw new Error("Neon project mismatch");
    if (env.OPS_NEON_MODE === "snapshot") {
      const start = instant(snapshot.project.consumption_period_start);
      if (start > now.toISOString()) throw new Error("Future Neon period");
      if (snapshot.project.compute_time_seconds !== undefined)
        result.metrics.push({
          id: "neon.compute",
          value: finite(snapshot.project.compute_time_seconds) / 3600,
          periodStart: start,
          periodEnd: now.toISOString(),
          observedAt: now.toISOString(),
          source: "neon",
          scope: "project",
          maxAgeSeconds: 1800,
        });
      result.integrations.push(
        outcome(
          "neon.usage",
          "neon",
          "ready",
          "Project snapshot usage is approximate and is not an invoice. No cost is inferred from this snapshot.",
          now,
        ),
      );
      return result;
    }
    if (!env.OPS_NEON_ORG_ID) throw new Error("Missing Neon organization");
    const window = monthWindow(
      now,
      env.OPS_BILLING_START ?? snapshot.project.consumption_period_start,
    );
    if (window.start === window.end) {
      result.integrations.push(
        outcome(
          "neon.usage",
          "neon",
          "ready",
          "No completed consumption interval yet.",
          now,
        ),
      );
      return result;
    }
    const totals = new Map<string, number>();
    let cursor: string | undefined;
    const cursors = new Set<string>();
    let observed = window.start;
    let rows = 0;
    const plans = new Set<string>();
    for (let page = 0; page < 20; page++) {
      const url = new URL(
        "https://console.neon.tech/api/v2/consumption_history/v2/projects",
      );
      url.search = new URLSearchParams({
        org_id: env.OPS_NEON_ORG_ID,
        project_ids: env.OPS_NEON_PROJECT_ID,
        from: window.start,
        to: window.end,
        granularity: "daily",
        metrics: Object.keys(neonUnits).join(","),
        limit: "100",
        ...(cursor ? { cursor } : {}),
      }).toString();
      const data = pageSchema.parse(
        JSON.parse(await get(url, env.OPS_NEON_TOKEN, fetcher, deadline)),
      );
      for (const project of data.projects) {
        if (project.project_id !== env.OPS_NEON_PROJECT_ID)
          throw new Error("Neon project scope mismatch");
        for (const period of project.periods) {
          plans.add(period.period_plan);
          for (const consumption of period.consumption) {
            const start = instant(consumption.timeframe_start),
              end = instant(consumption.timeframe_end);
            if (start < window.start || end > window.end || start >= end)
              throw new Error("Neon interval mismatch");
            rows++;
            if (end > observed) observed = end;
            for (const metric of consumption.metrics)
              if (neonUnits[metric.metric_name])
                totals.set(
                  metric.metric_name,
                  (totals.get(metric.metric_name) ?? 0) + metric.value,
                );
          }
        }
      }
      cursor = data.pagination?.cursor ?? undefined;
      if (!cursor) break;
      if (cursors.has(cursor) || page === 19)
        throw new Error("Incomplete Neon pagination");
      cursors.add(cursor);
    }
    if (rows) {
      result.usage = Object.entries(neonUnits).map(([key, unit]) => ({
        provider: "neon",
        name: unit.name,
        unit: unit.unit,
        value: (totals.get(key) ?? 0) / unit.divisor,
        periodStart: window.start,
        periodEnd: observed,
      }));
      result.metrics.push({
        id: "neon.compute",
        value: (totals.get("compute_unit_seconds") ?? 0) / 3600,
        source: "neon",
        scope: "project",
        periodStart: window.start,
        periodEnd: observed,
        observedAt: observed,
        maxAgeSeconds: 172800,
      });
      // Only explicit configured contract rates. Never call this a reported invoice cost.
      if (env.OPS_NEON_RATES_JSON) {
        try {
          const rates = ratesSchema.parse(JSON.parse(env.OPS_NEON_RATES_JSON));
          if (
            plans.size !== 1 ||
            Object.keys(neonUnits).some((key) => !rates[key])
          )
            throw new Error("Complete single-plan rates required");
          const cost = Object.entries(neonUnits).reduce(
            (sum, [key, unit]) =>
              sum +
              Math.max(
                0,
                (totals.get(key) ?? 0) / unit.divisor - rates[key].allowance,
              ) *
                rates[key].usdPerUnit,
            0,
          );
          result.metrics.push({
            id: "neon.cost",
            value: cost,
            source: "neon",
            scope: "project",
            periodStart: window.start,
            periodEnd: observed,
            observedAt: observed,
            maxAgeSeconds: 172800,
            costBasis: "configured-rates",
          });
        } catch {
          result.integrations.push(
            outcome(
              "neon.cost",
              "neon",
              "unavailable",
              "Usage is available, but contract rates are invalid, incomplete or span a plan change. No cost estimate was published.",
              now,
            ),
          );
        }
      } else
        result.integrations.push(
          outcome(
            "neon.cost",
            "neon",
            "unconfigured",
            "Neon supplies consumption units, not invoice dollars. Configure contract rates for a labeled usage estimate, or supply actual invoice data through telemetry.",
            now,
          ),
        );
    }
    result.integrations.push(
      outcome(
        "neon.usage",
        "neon",
        "ready",
        "Consumption API usage through completed daily intervals. Cost, when configured, uses explicit contract rates and allowances; taxes, credits, base subscriptions and plan changes are not inferred.",
        now,
      ),
    );
    return result;
  } catch {
    return {
      ...emptyResult(),
      integrations: [
        outcome(
          "neon.usage",
          "neon",
          "unavailable",
          "Neon usage could not be read completely. Check project/organization, plan access, reporting window and optional contract rates.",
          now,
        ),
      ],
    };
  }
}
