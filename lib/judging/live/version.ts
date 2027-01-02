import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";

import { isRehearsal, type JudgingEvent, type Principal, type Reader } from "../principal";
import type { Topic } from "./topics";

/**
 * The database clock and how often each topic has changed, in one query. Read
 * it before the data: a change that lands in between then shows up as new next
 * time, and is never tagged as already seen.
 */
export async function readVersions(reader: Reader, event: JudgingEvent, topics: Topic[]) {
  const result = await reader.execute(sql`
    SELECT extract(epoch FROM clock_timestamp()) * 1000 AS ms, (
      SELECT jsonb_object_agg("topic", "version") FROM "judgingVersion"
      WHERE "eventId" = ${event.id} AND "topic" IN ${topics.length ? topics : [""]}
    ) AS versions`);
  const { ms, versions } = result.rows[0] as { ms: string; versions: Record<string, number> | null };
  const now = Math.floor(Number(ms)) + (isRehearsal(event) ? event.clockOffsetMs : 0);
  return { now: new Date(now), versions: topics.map((t) => versions?.[t] ?? 0) };
}

/** Moments that change a screen with no command behind them. */
const opensAt = (event: JudgingEvent) =>
  [event.submissionOpensAt, event.submissionCutoffAt, event.schedulePublishAt].map((d) => d.getTime());

export function nextOpening(event: JudgingEvent, now: Date) {
  const next = opensAt(event).filter((at) => at > now.getTime());
  return next.length ? Math.min(...next) : null;
}

/** Queues that show how late they run, which moves with the clock. */
const TICKING = new Set(["judge", "volunteer", "sponsor", "ops", "setup", "display"]);

/**
 * Equal stamps mean the same person asked the same thing and nothing it depends
 * on has changed. The clock is part of it, so even a row edited by hand in the
 * database reaches every screen within five minutes.
 */
export function stampOf(input: {
  name: string;
  params: string;
  who: Principal | null;
  event: JudgingEvent;
  now: Date;
  topics: Topic[];
  versions: number[];
}) {
  const at = input.now.getTime();
  const facts = [
    input.name,
    input.params,
    input.who,
    input.event,
    Math.floor(at / (TICKING.has(input.name) ? 30_000 : 300_000)),
    opensAt(input.event).filter((moment) => moment <= at).length,
    input.topics,
    input.versions,
  ];
  return createHash("sha256").update(JSON.stringify(facts)).digest("base64url").slice(0, 22);
}
