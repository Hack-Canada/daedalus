import { channelFor, liveConfig, signPass } from "./pass";
import type { Topic } from "./topics";

/** Past this many channels, telling everyone once is cheaper. */
const MANY = 40;
/** A change for everyone is fetched over this long, not all at once. */
const SPREAD_MS = 3000;
const REUSE_MS = 5 * 60_000;

let pass: { secret: string; token: string; until: number } | null = null;

/** One token for a while, so AppSync can reuse the authorizer's answer. */
function publisher(secret: string) {
  if (pass?.secret !== secret || pass.until < Date.now())
    pass = { secret, token: signPass(secret, { publish: true }), until: Date.now() + REUSE_MS };
  return pass.token;
}

export type LivePatch = { v: number; patch: unknown };

/** True when one event-wide ping replaces per-topic messages (and patches). */
export const isWide = (topics: Topic[]) => topics.includes("event") || topics.length > MANY;

/**
 * Tells listening devices to look again. A patched channel also carries the
 * new values. Call it after the change is committed. It never throws: a
 * message that is lost is made up for by the devices' own checks.
 */
export async function announce(
  eventId: string,
  topics: Topic[],
  patches?: ReadonlyMap<Topic, LivePatch>,
) {
  const live = liveConfig();
  if (!live || !topics.length) return;
  const wide = isWide(topics);
  const sent = await Promise.allSettled(
    (wide ? (["event"] as Topic[]) : topics).map(async (topic) => {
      const patched = !wide ? patches?.get(topic) : undefined;
      const events = [
        JSON.stringify(
          patched
            ? { spread: 0, v: patched.v, patch: patched.patch }
            : { spread: wide ? SPREAD_MS : 0 },
        ),
      ];
      const res = await fetch(live.url, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: publisher(live.secret) },
        body: JSON.stringify({ channel: channelFor(eventId, topic), events }),
        signal: AbortSignal.timeout(4000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
    }),
  );
  const failed = sent.filter((s) => s.status === "rejected");
  if (failed.length)
    console.error(`[judging] ${failed.length} of ${sent.length} live messages failed:`, String(failed[0].reason));
}
