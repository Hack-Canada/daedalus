/**
 * The scheduling kernel's view of an event. Pure data, times in epoch ms.
 * Nothing in this folder touches the database, the clock or randomness.
 */
export type KernelStatus =
  | "booked"
  | "held"
  | "live"
  | "done"
  | "no_show"
  | "cancelled";

export type KernelVisit = {
  id: string;
  projectId: string;
  stationId: string;
  kind: "general" | "sponsor";
  status: KernelStatus;
  startAt: number;
  endAt: number;
  /** The operator or the team itself said the team is here. */
  checkedIn: boolean;
};

export type KernelStation = {
  id: string;
  roomId: string;
  kind: "pair" | "sponsor";
  sponsorId: string | null;
  opensAt: number;
  closesAt: number;
  order: number;
  /** People who staff it. The same key on two stations means one person. */
  people: string[];
};

export type KernelBlock = {
  stationId: string | null;
  startAt: number;
  endAt: number;
};

export type World = {
  now: number;
  /** Least notice a team gets for a newly chosen slot. */
  leadMs: number;
  /** Visits starting this soon are not moved automatically. */
  protectMs: number;
  sameRoomMs: number;
  unknownRouteMs: number;
  /** `${fromRoom}>${toRoom}` to ms. Directional. */
  routes: Map<string, number>;
  stations: Map<string, KernelStation>;
  blocks: KernelBlock[];
  visits: Map<string, KernelVisit>;
  extraTravelMs: Map<string, number>;
  /** `${person}|${projectId}` pairs that must not meet. */
  conflicts: Set<string>;
};

export const MINUTE = 60_000;

/**
 * Under this, a slip is ordinary drift: a late tap, a short extension. The
 * plan absorbs it in place. From here up it is a real change of time.
 */
export const DRIFT_MS = 2 * MINUTE;

/** Visits that take up time. Done ones still matter for the walk after them. */
const OCCUPIES = new Set<KernelStatus>(["booked", "live", "done"]);

export function occupies(visit: KernelVisit) {
  return OCCUPIES.has(visit.status);
}

/** A live demo that has run over is still occupying the room now. */
export function busyUntil(world: World, visit: KernelVisit) {
  return visit.status === "live"
    ? Math.max(visit.endAt, world.now)
    : visit.endAt;
}

export function travelMs(
  world: World,
  fromId: string,
  toId: string,
  projectId?: string,
) {
  if (fromId === toId) return 0;
  const from = world.stations.get(fromId);
  const to = world.stations.get(toId);
  const extra = projectId ? (world.extraTravelMs.get(projectId) ?? 0) : 0;
  if (!from || !to) return world.unknownRouteMs + extra;
  const walk =
    from.roomId === to.roomId
      ? world.sameRoomMs
      : (world.routes.get(`${from.roomId}>${to.roomId}`) ??
        world.unknownRouteMs);
  return walk + extra;
}

export function byStart(a: KernelVisit, b: KernelVisit) {
  return a.startAt - b.startAt || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

export function lane(world: World, stationId: string) {
  return [...world.visits.values()]
    .filter((v) => v.stationId === stationId && occupies(v))
    .sort(byStart);
}

export function cloneWorld(world: World): World {
  return {
    ...world,
    visits: new Map([...world.visits].map(([id, v]) => [id, { ...v }])),
  };
}

export function ceilMinute(ms: number) {
  return Math.ceil(ms / MINUTE) * MINUTE;
}
