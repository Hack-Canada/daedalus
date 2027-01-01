import { earliestAt, inOrder, type Opening } from "./opening";
import { cloneWorld, type World } from "./world";

export type GeneralPlan = {
  placed: (Opening & { projectId: string })[];
  /** No slot under this plan. Another arrangement might still fit them. */
  unplaced: string[];
  lanes: { stationId: string; count: number; finishAt: number | null }[];
  finishAt: number | null;
};

/**
 * Gives every project one general demo. Projects with the fewest pairs open to
 * them go first, then each goes to the shortest lane that can take it, so lanes
 * end within one demo of each other unless conflicts of interest prevent it.
 */
export function planGeneral(
  source: World,
  projectIds: string[],
  startAt: number,
  durationMs: number,
): GeneralPlan {
  const world = cloneWorld(source);
  const lanes = inOrder(
    world,
    [...world.stations.values()]
      .filter((s) => s.kind === "pair" && s.people.length > 0)
      .map((s) => s.id),
  );
  const count = new Map(lanes.map((id) => [id, 0]));
  const finish = new Map<string, number>();

  const open = (projectId: string) =>
    lanes.filter((id) =>
      world.stations
        .get(id)!
        .people.every((p) => !world.conflicts.has(`${p}|${projectId}`)),
    );
  const appointments = new Map<string, number>();
  for (const visit of world.visits.values())
    appointments.set(
      visit.projectId,
      (appointments.get(visit.projectId) ?? 0) + 1,
    );

  const queue = projectIds
    .map((id, index) => ({ id, index, open: open(id) }))
    .sort(
      (a, b) =>
        a.open.length - b.open.length ||
        (appointments.get(b.id) ?? 0) - (appointments.get(a.id) ?? 0) ||
        a.index - b.index,
    );

  const placed: GeneralPlan["placed"] = [];
  const unplaced: string[] = [];
  for (const project of queue) {
    const choices = [...project.open].sort(
      (a, b) =>
        count.get(a)! - count.get(b)! || lanes.indexOf(a) - lanes.indexOf(b),
    );
    let opening: Opening | null = null;
    for (const stationId of choices) {
      opening = earliestAt(world, project.id, stationId, durationMs, startAt);
      if (opening) break;
    }
    if (!opening) {
      unplaced.push(project.id);
      continue;
    }
    placed.push({ ...opening, projectId: project.id });
    const id = `plan:${project.id}`;
    world.visits.set(id, {
      id,
      projectId: project.id,
      kind: "general",
      status: "booked",
      checkedIn: false,
      ...opening,
    });
    count.set(opening.stationId, count.get(opening.stationId)! + 1);
    finish.set(
      opening.stationId,
      Math.max(finish.get(opening.stationId) ?? 0, opening.endAt),
    );
  }

  return {
    placed,
    unplaced,
    lanes: lanes.map((stationId) => ({
      stationId,
      count: count.get(stationId)!,
      finishAt: finish.get(stationId) ?? null,
    })),
    finishAt: finish.size ? Math.max(...finish.values()) : null,
  };
}

/**
 * Splits checked-in judges into pairs across rooms, keeping people from the
 * same organization apart where it can. One left over stays unassigned.
 */
export function proposePairs(
  judges: { id: string; affiliation: string }[],
  stationIds: string[],
) {
  const pool = [...judges].sort(
    (a, b) =>
      a.affiliation.localeCompare(b.affiliation) || (a.id < b.id ? -1 : 1),
  );
  const pairs = Math.min(stationIds.length, Math.floor(pool.length / 2));
  const half = Math.floor(pool.length / 2);
  const assignments: { stationId: string; staffIds: string[] }[] = [];
  const used = new Set<string>();
  for (let i = 0; i < pairs; i++) {
    const two = [pool[i], pool[i + half]];
    two.forEach((judge) => used.add(judge.id));
    assignments.push({
      stationId: stationIds[i],
      staffIds: two.map((judge) => judge.id),
    });
  }
  return {
    assignments,
    unassigned: pool.filter((judge) => !used.has(judge.id)).map((j) => j.id),
  };
}
