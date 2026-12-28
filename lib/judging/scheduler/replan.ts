import { problems } from "./check";
import { alternatives, earliestAcross } from "./opening";
import {
  busyUntil,
  byStart,
  cloneWorld,
  DRIFT_MS,
  type KernelVisit,
  type World,
} from "./world";

export type Change = {
  visitId: string;
  /** shift: same place, later. move: a new slot. hold: no slot, needs a person. */
  kind: "shift" | "move" | "hold";
  stationId: string;
  startAt: number;
  endAt: number;
  reason: string;
};

export type Settlement = { world: World; changes: Change[] };

/**
 * Repairs one lane after it slipped. Slack is used up first, then the lane's
 * own queue moves later. A visit elsewhere that this makes impossible gets the
 * next free slot for its team, and nobody else moves.
 *
 * A visit whose team is here, or that is about to start, only ever drifts by
 * less than DRIFT_MS. Anything more, or any other slot, needs a person, so it
 * goes on hold for an organizer. So does a visit that fits nowhere.
 */
export function settleLane(
  source: World,
  stationId: string,
  /** Earliest the next team can start. Defaults to the live demo's end. */
  freeAt?: number,
): Settlement {
  const world = cloneWorld(source);
  const changes: Change[] = [];
  // Displaced visits step out of the plan and look for a slot once the lane
  // has settled, so they never take a place the lane is about to need.
  const displaced: Displaced[] = [];
  const station = world.stations.get(stationId);
  if (!station) return { world, changes };

  const live = [...world.visits.values()].find(
    (v) => v.stationId === stationId && v.status === "live",
  );
  let cursor = Math.max(
    freeAt ?? 0,
    live ? busyUntil(world, live) : 0,
  );

  // The live demo itself may now run into its own team's next appointment.
  if (live) clearFor(world, live, displaced);

  const queue = [...world.visits.values()]
    .filter((v) => v.stationId === stationId && v.status === "booked")
    .sort(byStart);

  for (const visit of queue) {
    // clearFor may have displaced it already.
    if (visit.status !== "booked") continue;
    const duration = visit.endAt - visit.startAt;
    let startAt = Math.max(visit.startAt, cursor);
    for (const block of [...world.blocks].sort((a, b) => a.startAt - b.startAt)) {
      if (block.stationId && block.stationId !== stationId) continue;
      if (startAt < block.endAt && block.startAt < startAt + duration)
        startAt = block.endAt;
    }
    if (startAt === visit.startAt) {
      cursor = visit.endAt;
      continue;
    }

    const endAt = startAt + duration;
    if (isProtected(world, visit) && startAt - visit.startAt >= DRIFT_MS) {
      displace(visit, displaced, "Running late");
      continue;
    }
    if (endAt > station.closesAt) {
      displace(visit, displaced, "Runs past the end of the session");
      continue;
    }

    const blockers = problems(
      world,
      { projectId: visit.projectId, stationId, startAt, endAt },
      new Set([visit.id]),
    ).filter((p) => p.kind === "team" || p.kind === "walk" || p.kind === "person");
    const fixed = blockers.some((p) => {
      const other = world.visits.get(p.visitId!)!;
      return (
        p.kind === "person" ||
        other.status !== "booked" ||
        // A sponsor visit gives way to a general demo, never the reverse.
        visit.kind === "sponsor"
      );
    });
    if (fixed) {
      displace(visit, displaced, "Clashes with another demo");
      continue;
    }

    visit.startAt = startAt;
    visit.endAt = endAt;
    changes.push({
      visitId: visit.id,
      kind: "shift",
      stationId,
      startAt,
      endAt,
      reason: "Running late",
    });
    cursor = endAt;
    clearFor(world, visit, displaced);
  }

  displaced.sort(
    (a, b) =>
      Number(a.visit.kind === "sponsor") - Number(b.visit.kind === "sponsor") ||
      byStart(a.visit, b.visit),
  );
  for (const { visit, reason } of displaced)
    changes.push(relocate(world, visit, reason));
  return { world, changes };
}

type Displaced = { visit: KernelVisit; reason: string };

function displace(visit: KernelVisit, displaced: Displaced[], reason: string) {
  visit.status = "held";
  displaced.push({ visit, reason });
}

/** Too close, or too settled in, to be given another time without a person. */
const isProtected = (world: World, visit: KernelVisit) =>
  visit.checkedIn || visit.startAt - world.now <= world.protectMs;

/** Takes bookings that need this team, or these people, out of the way. */
function clearFor(world: World, visit: KernelVisit, displaced: Displaced[]) {
  const slot = { ...visit, endAt: busyUntil(world, visit) };
  for (const problem of problems(world, slot, new Set([visit.id]))) {
    const { kind } = problem;
    if (kind !== "team" && kind !== "walk" && kind !== "person") continue;
    const other = world.visits.get(problem.visitId!)!;
    if (other.status === "booked")
      displace(
        other,
        displaced,
        kind === "person"
          ? "A judge is needed at another demo"
          : "The team's other demo changed",
      );
  }
}

/** Finds a displaced visit its next slot, or leaves it on hold. */
function relocate(world: World, visit: KernelVisit, reason: string): Change {
  const opening = isProtected(world, visit)
    ? null
    : earliestAcross(
        world,
        visit.projectId,
        alternatives(world, visit.stationId),
        visit.endAt - visit.startAt,
        // Never earlier than booked, and never without notice.
        Math.max(visit.startAt, world.now + world.leadMs),
      );
  if (!opening) {
    const { id: visitId, stationId, startAt, endAt } = visit;
    return { visitId, kind: "hold", stationId, startAt, endAt, reason };
  }
  Object.assign(visit, opening, { status: "booked" });
  return { visitId: visit.id, kind: "move", reason, ...opening };
}

/** Where a lane is heading, without changing any booking. */
export function projectLane(
  world: World,
  stationId: string,
  promised: (visitId: string) => number,
) {
  const visits = [...world.visits.values()]
    .filter(
      (v) =>
        v.stationId === stationId &&
        (v.status === "booked" || v.status === "live"),
    )
    .sort(byStart);
  let cursor = world.now;
  let behindMs: number | null = null;
  let finishAt: number | null = null;
  const starts = new Map<string, number>();
  for (const visit of visits) {
    const startAt =
      visit.status === "live" ? visit.startAt : Math.max(visit.startAt, cursor);
    const endAt =
      visit.status === "live"
        ? busyUntil(world, visit)
        : startAt + (visit.endAt - visit.startAt);
    if (behindMs === null) behindMs = startAt - promised(visit.id);
    starts.set(visit.id, startAt);
    cursor = endAt;
    finishAt = endAt;
  }
  return { behindMs: behindMs ?? 0, finishAt, starts };
}
