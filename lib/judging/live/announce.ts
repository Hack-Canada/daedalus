import { optionalServiceEnabled } from "@/lib/ops/runtime";
import { channelFor, liveConfig, signPass } from "./pass";
import type { Topic } from "./topics";

/** Past this many channels, telling everyone once is cheaper. */
const MANY = 40;
/** A change for everyone is fetched over this long, not all at once. */
const SPREAD_MS = 3000;
const REUSE_MS = 5 * 60_000;

let consecutiveFailures = 0;
let pausedUntil = 0;
let probing = false;
let pass: { secret: string; token: string; until: number } | null = null;

/** One token for a while, so AppSync can reuse the authorizer's answer. */
function publisher(secret: string) {
  if (pass?.secret !== secret || pass.until < Date.now())
    pass = {
      secret,
      token: signPass(secret, { publish: true }),
      until: Date.now() + REUSE_MS,
    };
  return pass.token;
}

/**
 * Tells listening devices to look again. It says nothing about what changed.
 * Call it after the change is committed. It never throws: a message that is
 * lost is made up for by the devices' own checks.
 */
export async function announce(eventId: string, topics: Topic[]) {
  const live = liveConfig();
  if (!live || !topics.length || Date.now() < pausedUntil || probing) return;
  if (!(await optionalServiceEnabled("liveUpdates"))) return;
  if (pausedUntil) probing = true;
  const wide = topics.includes("event") || topics.length > MANY;
  const events = [JSON.stringify({ spread: wide ? SPREAD_MS : 0 })];
  const sent = await Promise.allSettled(
    (wide ? (["event"] as Topic[]) : topics).map(async (topic) => {
      const res = await fetch(live.url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: publisher(live.secret),
        },
        body: JSON.stringify({ channel: channelFor(eventId, topic), events }),
        signal: AbortSignal.timeout(4000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
    }),
  );
  const failed = sent.filter((s) => s.status === "rejected");
  probing = false;
  if (failed.length === sent.length) {
    if (++consecutiveFailures >= 3) pausedUntil = Date.now() + 15_000;
  } else {
    consecutiveFailures = 0;
    pausedUntil = 0;
  }
  if (failed.length)
    console.error(
      `[judging] ${failed.length} of ${sent.length} live messages failed`,
    );
}
