import { controlState } from "@/lib/ops/runtime";
import { snapshotResponse } from "../http";
import type { JudgingEvent, Principal, Reader } from "../principal";
import { livePass } from "./pass";
import type { Topic } from "./topics";
import { nextOpening, readVersions, stampOf } from "./version";

// Only hallway display bodies are public. The pass, clock and headers
// are always built for this request. Version changes bypass the cache.
const displays = new Map<string, { until: number; body: Promise<unknown> }>();
function displayBody(key: string, build: () => Promise<unknown>) {
  const hit = displays.get(key);
  if (hit && hit.until > Date.now()) return hit.body;
  if (displays.size >= 64) displays.delete(displays.keys().next().value!);
  const body = build().catch((error) => {
    if (displays.get(key)?.body === body) displays.delete(key);
    throw error;
  });
  displays.set(key, { until: Date.now() + 1000, body });
  return body;
}

/**
 * Answers one poll. When nothing the screen depends on has changed it stops
 * after the version check, so the screen itself is never rebuilt. The caller
 * has already worked out who is asking, and that is part of the check.
 */
export async function serveView(
  req: Request,
  reader: Reader,
  event: JudgingEvent,
  view: {
    name: string;
    params: string;
    who: Principal | null;
    /** Null for a one-off read that nothing announces. */
    topics: Topic[] | null;
    build: (now: Date) => Promise<unknown>;
  },
) {
  const { name, params, who, topics } = view;
  const operations = await controlState();
  const liveEnabled = operations.effective.liveUpdates;
  const pollMin = !liveEnabled ? 30_000 : operations.config.mode === "normal" && !operations.forced ? 0 : 15_000;
  const { now, versions } = await readVersions(reader, event, topics ?? []);
  const stamp =
    topics && stampOf({ name, params, who, event, now, topics, versions });
  return snapshotResponse(req, {
    audience: [
      name,
      params,
      who?.user?.id ?? "",
      who?.sponsor?.codeId ?? "",
    ].join("|"),
    now,
    stamp,
    pass: topics && liveEnabled ? livePass(event.id, topics, nextOpening(event, now)) : null,
    pollMin,
    build: () =>
      name === "display" && !who && stamp
        ? displayBody(stamp, () => view.build(now))
        : view.build(now),
  });
}
