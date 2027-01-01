import { and, eq } from "drizzle-orm";

import { judgingEntries, judgingTracks } from "@/lib/db/schema";

import { forbidden, JudgingError, missing } from "../errors";
import { isOrganizer, judgeRow } from "../principal";
import { finalsView, judgeMayOpen, judgeView, picksView, volunteerView } from "./judge";
import { moveView, opsView, planView, resultsView, setupView } from "./ops";
import { projectDetail, type View } from "./shared";
import { sponsorView } from "./sponsor";
import { teamView, todayView } from "./team";

/** One entry, trimmed to what this person's grant covers. */
async function projectView(view: View) {
  const { reader, event, who, params } = view;
  const projectId = params.get("id") ?? "";
  const entered = await reader
    .select({
      trackId: judgingEntries.trackId,
      sponsorId: judgingTracks.sponsorId,
      judgedBy: judgingTracks.judgedBy,
    })
    .from(judgingEntries)
    .innerJoin(judgingTracks, eq(judgingTracks.id, judgingEntries.trackId))
    .where(
      and(
        eq(judgingEntries.projectId, projectId),
        eq(judgingTracks.eventId, event.id),
      ),
    );
  const mine = entered
    .filter(
      (e) =>
        isOrganizer(who) ||
        (e.judgedBy === "sponsor" && e.sponsorId === who.sponsor?.sponsorId) ||
        who.staff.some((s) => s.kind === "reviewer" && s.trackId === e.trackId),
    )
    .map((e) => e.trackId);
  // General judges read their own teams, without the sponsor questions.
  const judge = judgeRow(who);
  if (
    !isOrganizer(who) &&
    !mine.length &&
    !(judge && (await judgeMayOpen(reader, event.id, judge, projectId)))
  )
    throw forbidden();
  const detail = await projectDetail(reader, event.id, projectId, mine);
  if (!detail) throw missing();
  return detail;
}

const signedIn =
  <T>(read: (view: View) => Promise<T>) =>
  (view: View) => {
    if (!view.who.user) throw new JudgingError("Sign in first.", 401);
    return read(view);
  };

const views = {
  today: signedIn(todayView),
  team: signedIn(teamView),
  judge: judgeView,
  picks: picksView,
  finals: finalsView,
  volunteer: volunteerView,
  sponsor: sponsorView,
  project: projectView,
  ops: opsView,
  setup: setupView,
  results: resultsView,
  plan: planView,
  move: moveView,
};
export type ViewName = keyof typeof views;

export function findView(name: string) {
  return Object.hasOwn(views, name) ? views[name as ViewName] : null;
}
