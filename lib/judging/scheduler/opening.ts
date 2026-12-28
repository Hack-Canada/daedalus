import { problems } from "./check";
import { ceilMinute, type World } from "./world";

export type Opening = { stationId: string; startAt: number; endAt: number };

/**
 * The earliest feasible start at one station, on a whole minute. Each problem
 * rules out every start before its clearAt, so jumping there skips nothing.
 */
export function earliestAt(
  world: World,
  projectId: string,
  stationId: string,
  durationMs: number,
  from: number,
  ignore?: ReadonlySet<string>,
): Opening | null {
  const station = world.stations.get(stationId);
  if (!station) return null;
  let startAt = ceilMinute(Math.max(from, world.now, station.opensAt));
  for (;;) {
    const endAt = startAt + durationMs;
    const found = problems(world, { projectId, stationId, startAt, endAt }, ignore);
    if (!found.length) return { stationId, startAt, endAt };
    const next = Math.max(...found.map((p) => p.clearAt));
    if (!Number.isFinite(next)) return null;
    startAt = ceilMinute(next);
  }
}

/** Earliest opening across several stations. Ties go to station order. */
export function earliestAcross(
  world: World,
  projectId: string,
  stationIds: string[],
  durationMs: number,
  from: number,
  ignore?: ReadonlySet<string>,
): Opening | null {
  let best: Opening | null = null;
  for (const id of inOrder(world, stationIds)) {
    const opening = earliestAt(world, projectId, id, durationMs, from, ignore);
    if (opening && (!best || opening.startAt < best.startAt)) best = opening;
  }
  return best;
}

export function inOrder(world: World, stationIds: string[]) {
  return [...stationIds].sort((a, b) => {
    const x = world.stations.get(a)!;
    const y = world.stations.get(b)!;
    return x.order - y.order || (a < b ? -1 : 1);
  });
}

/** Where a visit may go if it has to leave its slot. */
export function alternatives(world: World, stationId: string) {
  const station = world.stations.get(stationId);
  if (!station) return [];
  return [...world.stations.values()]
    .filter((s) =>
      station.kind === "pair"
        ? s.kind === "pair" && s.people.length > 0
        : s.kind === "sponsor" && s.sponsorId === station.sponsorId,
    )
    .map((s) => s.id);
}
