import {
  busyUntil,
  occupies,
  travelMs,
  type KernelVisit,
  type World,
} from "./world";

export type ProblemKind =
  | "past"
  | "closed"
  | "break"
  | "station"
  | "team"
  | "walk"
  | "person"
  | "interest";

export type Problem = {
  kind: ProblemKind;
  /** The appointment in the way, when there is one. */
  visitId?: string;
  /** Earliest start this problem allows. Infinity when no start would do. */
  clearAt: number;
};

export type Slot = {
  projectId: string;
  stationId: string;
  startAt: number;
  endAt: number;
};

/**
 * Everything wrong with putting a project at a station at a time. Both
 * boundaries are exact: the previous visit's end plus the walk must reach this
 * start, and this end plus the walk must reach the next start.
 */
export function problems(
  world: World,
  slot: Slot,
  ignore: ReadonlySet<string> = new Set(),
): Problem[] {
  const station = world.stations.get(slot.stationId);
  if (!station) return [{ kind: "closed", clearAt: Infinity }];

  const found: Problem[] = [];
  if (slot.startAt < world.now) found.push({ kind: "past", clearAt: world.now });
  if (slot.startAt < station.opensAt)
    found.push({ kind: "closed", clearAt: station.opensAt });
  if (slot.endAt > station.closesAt)
    found.push({ kind: "closed", clearAt: Infinity });
  for (const person of station.people) {
    if (world.conflicts.has(`${person}|${slot.projectId}`))
      found.push({ kind: "interest", clearAt: Infinity });
  }
  for (const block of world.blocks) {
    if (block.stationId && block.stationId !== slot.stationId) continue;
    if (slot.startAt < block.endAt && block.startAt < slot.endAt)
      found.push({ kind: "break", clearAt: block.endAt });
  }

  for (const visit of world.visits.values()) {
    if (ignore.has(visit.id) || !occupies(visit)) continue;
    const until = busyUntil(world, visit);

    if (visit.stationId === slot.stationId) {
      if (slot.startAt < until && visit.startAt < slot.endAt)
        found.push({ kind: "station", visitId: visit.id, clearAt: until });
      if (visit.projectId !== slot.projectId) continue;
    }

    const sameTeam = visit.projectId === slot.projectId;
    if (!sameTeam && !sharesPerson(world, visit.stationId, station.people))
      continue;
    const mover = sameTeam ? slot.projectId : undefined;
    const arrive = until + travelMs(world, visit.stationId, slot.stationId, mover);
    const leave =
      slot.endAt + travelMs(world, slot.stationId, visit.stationId, mover);
    if (slot.startAt < arrive && visit.startAt < leave) {
      const overlap = slot.startAt < until && visit.startAt < slot.endAt;
      found.push({
        kind: sameTeam ? (overlap ? "team" : "walk") : "person",
        visitId: visit.id,
        clearAt: arrive,
      });
    }
  }
  return found;
}

/** Booked visits can move when the lane settles. Actual visits and travel cannot. */
export function startProblems(world: World, visit: KernelVisit, endAt: number): Problem[] {
  // A timer running out doesn't release a reviewer, even at adjacent tables.
  const people = world.stations.get(visit.stationId)?.people ?? [];
  for (const other of world.visits.values()) {
    if (other.status === "live" && other.stationId !== visit.stationId &&
        sharesPerson(world, other.stationId, people))
      return [{ kind: "person", visitId: other.id, clearAt: Infinity }];
  }
  const slot = { ...visit, startAt: world.now, endAt };
  return problems(world, slot, new Set([visit.id])).filter(
    (p) => !p.visitId || world.visits.get(p.visitId)!.status !== "booked",
  );
}

function sharesPerson(world: World, stationId: string, people: string[]) {
  if (!people.length) return false;
  const other = world.stations.get(stationId)?.people;
  return !!other?.some((person) => people.includes(person));
}

/** Every conflict in the current plan. Empty means the schedule holds. */
export function auditWorld(world: World) {
  const bad: { visit: KernelVisit; problems: Problem[] }[] = [];
  for (const visit of world.visits.values()) {
    if (visit.status !== "booked" && visit.status !== "live") continue;
    const found = problems(world, visit, new Set([visit.id])).filter(
      (p) =>
        p.kind !== "past" &&
        // Late starts are measured against the lane, not the clock.
        !(visit.status === "live" && (p.kind === "closed" || p.kind === "break")),
    );
    if (found.length) bad.push({ visit, problems: found });
  }
  return bad;
}
