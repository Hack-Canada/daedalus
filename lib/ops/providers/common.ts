import type { Metric, Provider } from "../model";

export type UsageLine = {
  provider: Provider;
  name: string;
  unit: string;
  value: number;
  periodStart: string;
  periodEnd: string;
};
export type Integration = {
  key: string;
  provider: Provider;
  status: "ready" | "unconfigured" | "unavailable";
  detail: string;
  checkedAt: string | null;
};
export type ProviderResult = {
  metrics: Metric[];
  usage: UsageLine[];
  integrations: Integration[];
};
export const emptyResult = (): ProviderResult => ({
  metrics: [],
  usage: [],
  integrations: [],
});
export type Env = Partial<NodeJS.ProcessEnv>;
export const finite = (v: unknown): number => {
  if (
    (typeof v !== "number" && typeof v !== "string") ||
    (typeof v === "string" && !v.trim()) ||
    !Number.isFinite(Number(v))
  )
    throw new Error("Invalid provider number");
  return Number(v);
};
export function instant(v: unknown): string {
  if (typeof v !== "string" || !Number.isFinite(Date.parse(v)))
    throw new Error("Invalid provider time");
  return new Date(v).toISOString();
}
export function monthWindow(now: Date, start?: string) {
  const end = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
  );
  const from = start
    ? new Date(`${start.slice(0, 10)}T00:00:00.000Z`)
    : new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  if (
    !Number.isFinite(from.getTime()) ||
    from > end ||
    end.getTime() - from.getTime() > 59 * 86400000
  )
    throw new Error("Invalid reporting window");
  return { start: from.toISOString(), end: end.toISOString() };
}
/** Bounded reads, no redirects, no raw provider errors or payloads in diagnostics. */
export async function readText(response: Response, max = 2_000_000) {
  if (!response.ok || !response.body)
    throw new Error("Provider request failed");
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > max) throw new Error("Provider response too large");
      chunks.push(value);
    }
  } finally {
    await reader.cancel();
  }
  return Buffer.concat(chunks).toString("utf8");
}
export async function get(
  url: string | URL,
  token: string,
  fetcher: typeof fetch = fetch,
  signal?: AbortSignal,
) {
  return readText(
    await fetcher(url, {
      method: "GET",
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
      redirect: "error",
      cache: "no-store",
      signal: signal ?? AbortSignal.timeout(8000),
    }),
  );
}
export function outcome(
  key: string,
  provider: Provider,
  status: Integration["status"],
  detail: string,
  now: Date,
): Integration {
  return {
    key,
    provider,
    status,
    detail,
    checkedAt: status === "unconfigured" ? null : now.toISOString(),
  };
}
// Provider calls have their own cadence. A dashboard refresh must not poll billing every minute.
const cache = new Map<
  string,
  { until: number; promise: Promise<ProviderResult> }
>();
export function memo(
  key: string,
  ttl: number,
  run: () => Promise<ProviderResult>,
) {
  const previous = cache.get(key);
  if (previous && previous.until > Date.now()) return previous.promise;
  const promise = run();
  cache.set(key, { until: Date.now() + ttl, promise });
  return promise;
}
