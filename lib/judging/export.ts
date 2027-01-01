import { and, eq } from "drizzle-orm";

import {
  judgingAudit,
  judgingEntries,
  judgingScorecards,
  judgingStaff,
  judgingTracks,
} from "@/lib/db/schema";

import { loadRules } from "./command";
import { forbidden, missing } from "./errors";
import { actorOf, isLead, type Db, type JudgingEvent, type Principal } from "./principal";
import { weightedTotal } from "./scoring";
import { projectNames } from "./snapshots/shared";

/** Quotes a cell, and defuses text a spreadsheet would run as a formula. */
export function csvCell(value: string | number) {
  const text = String(value);
  const safe =
    typeof value === "string" && /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
}

/** A partner's score sheet. Leads only, and every download is logged. */
export async function exportTrack(
  db: Db,
  event: JudgingEvent,
  who: Principal,
  trackId: string,
) {
  if (!isLead(who)) throw forbidden("This needs a judging lead.");
  const [track] = await db
    .select()
    .from(judgingTracks)
    .where(and(eq(judgingTracks.id, trackId), eq(judgingTracks.eventId, event.id)));
  if (!track) throw missing();
  const rows = await db
    .select({ card: judgingScorecards, judge: judgingStaff.name })
    .from(judgingScorecards)
    .innerJoin(judgingStaff, eq(judgingStaff.id, judgingScorecards.staffId))
    .where(
      and(
        eq(judgingScorecards.rubric, track.id),
        eq(judgingScorecards.status, "submitted"),
      ),
    );
  const entries = await db
    .select()
    .from(judgingEntries)
    .where(eq(judgingEntries.trackId, track.id));
  const names = await projectNames(db, event.id);
  const { max } = (await loadRules(db, event.id)).scoring.value;

  const header = [
    "Number",
    "Project",
    "Reviewer",
    ...track.rubric.map((r) => `${r.label} (${r.weight}%)`),
    "Total out of 100",
    "Strength",
    "Suggestion",
  ];
  const lines = entries
    .map((e) => ({ id: e.projectId, ...names.get(e.projectId)! }))
    .filter((p) => p.name)
    .sort((a, b) => a.number - b.number)
    .flatMap((project) => {
      const mine = rows.filter((r) => r.card.projectId === project.id);
      // An entry nobody scored still gets a line, so gaps are visible.
      if (!mine.length)
        return [[project.number, project.name, "Not scored"]];
      return mine.map(({ card, judge }) => [
        project.number,
        project.name,
        judge,
        ...track.rubric.map((r) => card.scores[r.key] ?? ""),
        weightedTotal(track.rubric, max, card.scores) ?? "",
        card.strength,
        card.suggestion,
      ]);
    });
  const actor = actorOf(who);
  await db.insert(judgingAudit).values({
    eventId: event.id,
    actor: actor.key,
    actorName: actor.name,
    action: "track.export",
    entityId: track.id,
    detail: { rows: lines.length },
  });
  return {
    file: `${track.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-scores.csv`,
    csv: [header, ...lines]
      .map((line) => line.map(csvCell).join(","))
      .join("\r\n"),
  };
}
