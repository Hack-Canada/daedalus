import { snapshotResponse } from "../http";
import type { JudgingEvent, Principal, Reader } from "../principal";
import { livePass } from "./pass";
import type { Topic } from "./topics";
import { nextOpening, readVersions, stampOf } from "./version";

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
  const { now, versions } = await readVersions(reader, event, topics ?? []);
  const project = topics?.findIndex((topic) => topic.startsWith("project:")) ?? -1;
  return snapshotResponse(req, {
    audience: [name, params, who?.user?.id ?? "", who?.sponsor?.codeId ?? ""].join("|"),
    now,
    stamp: topics && stampOf({ name, params, who, event, now, topics, versions }),
    pass: topics && livePass(event.id, topics, nextOpening(event, now), project >= 0 ? versions[project] : null),
    build: () => view.build(now),
  });
}
