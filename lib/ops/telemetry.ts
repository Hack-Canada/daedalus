import { z } from "zod";

import { metricIds, providers, type Capability, type Metric } from "./model";

// Fixed vocabulary: an adapter cannot inject labels, links, identities or secrets.
export const telemetrySchema = z
  .object({
    version: z.literal(1),
    metrics: z
      .array(
        z
          .object({
            id: z.enum(metricIds),
            value: z.number().finite().nonnegative(),
            limit: z.number().finite().positive().optional(),
            observedAt: z.string().datetime(),
            periodStart: z.string().datetime(),
            periodEnd: z.string().datetime(),
          })
          .strict(),
      )
      .max(100),
    availability: z
      .array(
        z
          .object({
            provider: z.enum(providers),
            available: z.boolean(),
            observedAt: z.string().datetime(),
          })
          .strict(),
      )
      .max(providers.length),
  })
  .strict()
  .superRefine((data, ctx) => {
    const seen = new Set<string>();
    for (const metric of data.metrics) {
      if (
        seen.has(metric.id) ||
        Date.parse(metric.periodStart) > Date.parse(metric.periodEnd) ||
        Date.parse(metric.observedAt) > Date.now() + 60_000 ||
        Date.parse(metric.periodEnd) > Date.now() + 60_000
      )
        ctx.addIssue({
          code: "custom",
          message: "Duplicate metric or invalid observation interval",
        });
      seen.add(metric.id);
    }
    const availability = new Set<string>();
    for (const item of data.availability) {
      if (
        availability.has(item.provider) ||
        Date.parse(item.observedAt) > Date.now() + 60_000
      )
        ctx.addIssue({
          code: "custom",
          message: "Invalid availability observation",
        });
      availability.add(item.provider);
    }
  });
export async function readTelemetry(): Promise<{
  metrics: Metric[];
  capabilities: Capability[];
  configured: boolean;
  failed: boolean;
}> {
  const url = process.env.OPS_TELEMETRY_URL;
  if (!url)
    return { metrics: [], capabilities: [], configured: false, failed: false };
  try {
    const endpoint = new URL(url);
    if (
      endpoint.protocol !== "https:" ||
      endpoint.username ||
      endpoint.password ||
      !process.env.OPS_TELEMETRY_TOKEN
    )
      throw new Error("Invalid adapter configuration");
    const response = await fetch(endpoint, {
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(3500),
      headers: { Authorization: `Bearer ${process.env.OPS_TELEMETRY_TOKEN}` },
    });
    if (!response.ok || !response.body) throw new Error("Adapter unavailable");
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > 65536) throw new Error("Adapter response too large");
        chunks.push(value);
      }
    } finally {
      await reader.cancel();
    }
    const data = telemetrySchema.parse(
      JSON.parse(Buffer.concat(chunks).toString("utf8")),
    );
    return {
      configured: true,
      failed: false,
      metrics: data.metrics.map((m) => ({ ...m, source: "telemetry" })),
      capabilities: data.availability.map((a) => ({
        provider: a.provider,
        status: a.available ? "available" : "unavailable",
        detail: "Read-only telemetry adapter observation.",
        checkedAt: a.observedAt,
      })),
    };
  } catch {
    return { metrics: [], capabilities: [], configured: true, failed: true };
  }
}
