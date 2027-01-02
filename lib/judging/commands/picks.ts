import { and, eq, inArray, isNull } from "drizzle-orm";
import { z } from "zod";

import {
  judgingIssues,
  judgingProjects,
  judgingRooms,
  judgingRoomSelections,
  judgingStaff,
  judgingStations,
  judgingVisits,
} from "@/lib/db/schema";

import { command, lockJudgeResults, type Ctx } from "../command";
import { forbidden, JudgingError, stale } from "../errors";
import { requireJudge, type Reader } from "../principal";
import { requireOpenScoring } from "./scoring";

/** The eligible projects and the people who must approve are both room-wide. */
export async function roomPicks(reader: Reader, eventId: string) {
  const [people, visits] = await Promise.all([
    reader
      .select({
        roomId: judgingRooms.id,
        room: judgingRooms.name,
        staffId: judgingStaff.id,
        name: judgingStaff.name,
        selection: judgingRoomSelections,
      })
      .from(judgingRooms)
      .innerJoin(judgingStations, eq(judgingStations.roomId, judgingRooms.id))
      .leftJoin(
        judgingStaff,
        and(
          eq(judgingStaff.stationId, judgingStations.id),
          eq(judgingStations.active, true),
          eq(judgingStaff.kind, "judge"),
          isNull(judgingStaff.revokedAt),
        ),
      )
      .leftJoin(
        judgingRoomSelections,
        eq(judgingRoomSelections.roomId, judgingRooms.id),
      )
      .where(
        and(
          eq(judgingRooms.eventId, eventId),
          eq(judgingStations.kind, "pair"),
        ),
      )
      .orderBy(
        judgingRooms.sortOrder,
        judgingRooms.id,
        judgingStations.sortOrder,
        judgingStaff.id,
      ),
    reader
      .select({
        roomId: judgingStations.roomId,
        projectId: judgingVisits.projectId,
        status: judgingVisits.status,
        unresolved: judgingIssues.id,
      })
      .from(judgingVisits)
      .leftJoin(
        judgingIssues,
        and(
          eq(judgingIssues.visitId, judgingVisits.id),
          eq(judgingIssues.kind, "no_show"),
          isNull(judgingIssues.resolvedAt),
        ),
      )
      .innerJoin(
        judgingStations,
        eq(judgingStations.id, judgingVisits.stationId),
      )
      .innerJoin(
        judgingProjects,
        eq(judgingProjects.id, judgingVisits.projectId),
      )
      .where(
        and(
          eq(judgingVisits.eventId, eventId),
          eq(judgingVisits.kind, "general"),
          inArray(judgingVisits.status, [
            "booked",
            "held",
            "live",
            "done",
            "no_show",
          ]),
          eq(judgingProjects.status, "submitted"),
        ),
      )
      .orderBy(
        judgingVisits.startAt,
        judgingStations.sortOrder,
        judgingProjects.number,
      ),
  ]);
  return [...Map.groupBy(people, (p) => p.roomId)]
    .map(([id, members]) => {
      const saved = members[0].selection;
      const demos = visits.filter((v) => v.roomId === id);
      const pending = demos.some((v) =>
        v.status === "no_show" ? !!v.unresolved : v.status !== "done",
      );
      const options = [
        ...new Set(
          demos
            .filter((v) => v.status === "live" || v.status === "done")
            .map((v) => v.projectId),
        ),
      ];
      const selected =
        saved?.projectIds.filter((p) => options.includes(p)) ?? [];
      // An approval belongs to a person and these exact picks, even after a move.
      const approvals =
        saved && selected.length === saved.projectIds.length
          ? saved.approvals
          : [];
      const judges = members.flatMap(({ name, staffId }) =>
        staffId && name !== null
          ? [{ name, staffId, approved: approvals.includes(staffId) }]
          : [],
      );
      return {
        id,
        name: members[0].room,
        pending,
        approvals,
        judges,
        options,
        selected,
        revision: saved?.revision ?? 0,
        submitted:
          !pending &&
          selected.length === 2 &&
          judges.length > 0 &&
          judges.every((j) => j.approved),
      };
    })
    .filter(
      (room) => room.judges.length || room.options.length || room.pending,
    );
}

const id = z.string().min(1).max(64);
const selection = z.object({
  roomId: id,
  revision: z.number().int().nonnegative(),
  projectIds: z.array(id).max(2),
});

async function update(
  ctx: Ctx,
  input: z.infer<typeof selection>,
  submit: boolean,
) {
  const judge = requireJudge(ctx.who);
  await lockJudgeResults(ctx);
  await requireOpenScoring(ctx);
  const room = (await roomPicks(ctx.tx, ctx.event.id)).find(
    (r) => r.id === input.roomId,
  );
  if (!room || !room.judges.some((j) => j.staffId === judge.id))
    throw forbidden("You aren't assigned to that room.");
  const { projectIds } = input;
  if (room.revision !== input.revision)
    throw stale("The room changed its picks. Review the new selection.");
  if (
    new Set(projectIds).size !== projectIds.length ||
    projectIds.some((p) => !room.options.includes(p))
  )
    throw forbidden("Choose different projects presented in your room.");
  const same =
    projectIds.length === room.selected.length &&
    projectIds.every((p, i) => p === room.selected[i]);
  if (submit && room.pending)
    throw new JudgingError("Finish all room demos before submitting.", 409);
  if (submit && (!same || projectIds.length !== 2))
    throw stale("Check both picks before submitting.");
  if (room.submitted) {
    if (submit) return { submitted: true };
    throw new JudgingError("Everyone already submitted these picks.", 409);
  }
  const approvals = submit ? [...new Set([...room.approvals, judge.id])] : [];
  if (!submit && same) return { submitted: false, revision: room.revision };
  // Approving leaves the revision intact so simultaneous approvals accumulate.
  const values = {
    projectIds,
    approvals,
    revision: room.revision + (submit ? 0 : 1),
  };
  await ctx.tx
    .insert(judgingRoomSelections)
    .values({ roomId: room.id, ...values })
    .onConflictDoUpdate({ target: judgingRoomSelections.roomId, set: values });
  ctx.touch(`room:${room.id}`);
  return { submitted: room.judges.every((j) => approvals.includes(j.staffId)), revision: values.revision };
}

const shared = {
  input: selection,
  allow: requireJudge,
  detail: ({ roomId, revision }: z.infer<typeof selection>) => ({
    roomId,
    revision,
  }),
};

export const pickCommands = {
  "pick.select": command({
    ...shared,
    run: (ctx, input) => update(ctx, input, false),
  }),
  "pick.submit": command({
    ...shared,
    run: (ctx, input) => update(ctx, input, true),
  }),
};
