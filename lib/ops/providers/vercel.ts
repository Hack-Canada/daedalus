import { z } from "zod";

import type { Metric } from "../model";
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

const rowSchema = z.object({
  BilledCost: z.union([z.string(), z.number()]),
  BillingCurrency: z.literal("USD"),
  ChargePeriodStart: z.string(),
  ChargePeriodEnd: z.string(),
  SubAccountId: z.string().nullable(),
  ChargeCategory: z.string(),
  ServiceName: z.string().max(120),
  ConsumedQuantity: z.union([z.string(), z.number()]).nullable(),
  ConsumedUnit: z.string().max(50).nullable(),
  Tags: z.record(z.unknown()).nullable(),
  x_CostAttribution: z.string().nullable().optional(),
});
/** FOCUS rows are provider-reported billed charges, including credits; never sum EffectiveCost as invoice cost. */
export function parseVercel(text: string, env: Env, now: Date): ProviderResult {
  const result = emptyResult();
  const window = monthWindow(now, env.OPS_BILLING_START);
  let total = 0,
    observed = window.start,
    start = window.end,
    end = window.start,
    matched = 0,
    attributed = false;
  const usage = new Map<
    string,
    { name: string; unit: string; value: number }
  >();
  for (const line of text.split(/\r?\n/).filter((s) => s.trim())) {
    const row = rowSchema.parse(JSON.parse(line));
    if (row.SubAccountId !== env.OPS_VERCEL_TEAM_ID)
      throw new Error("Vercel team mismatch");
    // ProjectId is the documented FOCUS tag. Unallocated team charges are never attributed to a project.
    if (
      env.OPS_VERCEL_PROJECT_ID &&
      row.Tags?.ProjectId !== env.OPS_VERCEL_PROJECT_ID
    )
      continue;
    const from = instant(row.ChargePeriodStart),
      to = instant(row.ChargePeriodEnd);
    if (
      from < window.start ||
      from >= window.end ||
      to > now.toISOString() ||
      from >= to
    )
      throw new Error("Vercel period outside query");
    start = from < start ? from : start;
    end = to > end ? to : end;
    observed = to > observed ? to : observed;
    total += finite(row.BilledCost);
    matched++;
    attributed ||= !!row.x_CostAttribution;
    if (
      row.ChargeCategory === "Usage" &&
      row.ConsumedQuantity !== null &&
      row.ConsumedUnit
    ) {
      const key = `${row.ServiceName}|${row.ConsumedUnit}`;
      const item = usage.get(key) ?? {
        name: row.ServiceName,
        unit: row.ConsumedUnit,
        value: 0,
      };
      item.value += finite(row.ConsumedQuantity);
      usage.set(key, item);
    }
  }
  // No matching project rows means no observation, not proof of zero cost.
  if (matched) {
    const metric: Metric = {
      id: "vercel.cost",
      value: total,
      observedAt: observed,
      periodStart: start,
      periodEnd: end,
      source: "vercel",
      maxAgeSeconds: 172800,
      scope: env.OPS_VERCEL_PROJECT_ID ? "project" : "team",
      costBasis: attributed ? "provider-estimate" : "billed",
    };
    result.metrics.push(metric);
    result.usage = [...usage.values()].map((v) => ({
      ...v,
      provider: "vercel",
      periodStart: start,
      periodEnd: end,
    }));
  }
  result.integrations.push(
    outcome(
      "vercel.billing",
      "vercel",
      "ready",
      matched
        ? "FOCUS billed charges and metered usage through completed provider charge periods. Project scope excludes unallocated team fees; Enterprise attribution can be estimated."
        : "Billing API succeeded but returned no matching charge rows. No zero-cost assumption is made.",
      now,
    ),
  );
  return result;
}
export async function collectVercel(
  env: Env = process.env,
  now = new Date(),
  fetcher: typeof fetch = fetch,
): Promise<ProviderResult> {
  if (!env.OPS_VERCEL_TOKEN || !env.OPS_VERCEL_TEAM_ID)
    return {
      ...emptyResult(),
      integrations: [
        outcome(
          "vercel.billing",
          "vercel",
          "unconfigured",
          "Set a Vercel read token and team ID; optional project ID limits attribution.",
          now,
        ),
      ],
    };
  try {
    const w = monthWindow(now, env.OPS_BILLING_START);
    if (w.start === w.end)
      return {
        ...emptyResult(),
        integrations: [
          outcome(
            "vercel.billing",
            "vercel",
            "ready",
            "No completed reporting day in the selected window yet.",
            now,
          ),
        ],
      };
    const url = new URL("https://api.vercel.com/v1/billing/charges");
    url.search = new URLSearchParams({
      teamId: env.OPS_VERCEL_TEAM_ID,
      from: w.start,
      to: w.end,
    }).toString();
    return parseVercel(await get(url, env.OPS_VERCEL_TOKEN, fetcher), env, now);
  } catch {
    return {
      ...emptyResult(),
      integrations: [
        outcome(
          "vercel.billing",
          "vercel",
          "unavailable",
          "Vercel billing could not be read completely. Check token, team, billing access, date window and rate limits.",
          now,
        ),
      ],
    };
  }
}
