import assert from "node:assert/strict";
import { test } from "node:test";

import { auditWorld, problems, startProblems } from "@/lib/judging/scheduler/check";
import { earliestAcross, earliestAt } from "@/lib/judging/scheduler/opening";
import { planGeneral, proposePairs } from "@/lib/judging/scheduler/plan";
import { projectLane, settleLane } from "@/lib/judging/scheduler/replan";
import {
  MINUTE,
  type KernelVisit,
  type World,
} from "@/lib/judging/scheduler/world";

const T = Date.parse("2027-01-10T15:00:00Z"); // 10:00 in Toronto
const at = (minutes: number) => T + minutes * MINUTE;
const SIX = 6 * MINUTE;

function world(options: Partial<World> & { pairs?: number } = {}): World {
  const stations: World["stations"] = new Map();
  for (let i = 0; i < (options.pairs ?? 12); i++)
    stations.set(`p${i}`, {
      id: `p${i}`,
      roomId: `room${i % 4}`,
      kind: "pair",
      sponsorId: null,
      opensAt: T,
      closesAt: at(180),
      order: i,
      people: [`j${2 * i}`, `j${2 * i + 1}`],
    });
  for (const sponsor of ["photon", "typesense"])
    stations.set(sponsor, {
      id: sponsor,
      roomId: "hall",
      kind: "sponsor",
      sponsorId: sponsor,
      opensAt: T,
      closesAt: at(180),
      order: 100,
      people: [],
    });
  return {
    now: at(-30),
    leadMs: 5 * MINUTE,
    protectMs: 5 * MINUTE,
    sameRoomMs: MINUTE,
    unknownRouteMs: 5 * MINUTE,
    routes: new Map(),
    stations,
    blocks: [],
    visits: new Map(),
    extraTravelMs: new Map(),
    conflicts: new Set(),
    ...options,
  };
}

function add(
  w: World,
  id: string,
  projectId: string,
  stationId: string,
  start: number,
  length = 6,
  more: Partial<KernelVisit> = {},
) {
  w.visits.set(id, {
    id,
    projectId,
    stationId,
    kind: stationId.startsWith("p") && stationId !== "photon" ? "general" : "sponsor",
    status: "booked",
    startAt: at(start),
    endAt: at(start + length),
    checkedIn: false,
    ...more,
  });
}

const teams = (n: number) => Array.from({ length: n }, (_, i) => `t${i}`);
const kinds = (w: World, s: Parameters<typeof problems>[1]) =>
  problems(w, s).map((p) => p.kind);

test("300 teams over 12 pairs is 25 each and exactly 150 minutes", () => {
  const plan = planGeneral(world(), teams(300), T, SIX);
  assert.equal(plan.placed.length, 300);
  assert.equal(new Set(plan.placed.map((p) => p.projectId)).size, 300);
  assert.deepEqual([...new Set(plan.lanes.map((l) => l.count))], [25]);
  assert.equal(plan.finishAt, at(150));
});

test("uneven lanes differ by at most one demo", () => {
  const plan = planGeneral(world({ pairs: 11 }), teams(300), T, SIX);
  const counts = plan.lanes.map((l) => l.count);
  assert.equal(plan.placed.length, 300);
  assert.equal(Math.max(...counts) - Math.min(...counts), 1);
});

test("teams that cannot fit are reported, not dropped", () => {
  const plan = planGeneral(world({ pairs: 8 }), teams(300), T, SIX);
  assert.equal(plan.placed.length, 240); // 180 minutes / 6 * 8
  assert.equal(plan.unplaced.length, 60);
});

test("a break is never scheduled through", () => {
  const w = world({ blocks: [{ stationId: null, startAt: at(60), endAt: at(70) }] });
  const plan = planGeneral(w, teams(300), T, SIX);
  assert.ok(plan.placed.every((p) => p.endAt <= at(60) || p.startAt >= at(70)));
  assert.equal(plan.finishAt, at(160));
});

test("conflicts of interest are honoured and the same input gives the same plan", () => {
  const conflicts = new Set(["j0|t5", "j3|t5", "j4|t9"]);
  const a = planGeneral(world({ conflicts }), teams(300), T, SIX);
  const b = planGeneral(world({ conflicts }), teams(300), T, SIX);
  assert.deepEqual(a, b);
  const t5 = a.placed.find((p) => p.projectId === "t5")!;
  assert.ok(!["p0", "p1"].includes(t5.stationId));
});

test("walking time is exact on both sides of a booking", () => {
  const w = world({
    routes: new Map([
      ["room0>hall", 4 * MINUTE],
      ["hall>room0", 3 * MINUTE],
    ]),
  });
  add(w, "g", "t0", "p0", 20); // 10:20 to 10:26
  const slot = (start: number) => ({
    projectId: "t0",
    stationId: "photon",
    startAt: at(start),
    endAt: at(start + 8),
  });
  assert.deepEqual(kinds(w, slot(29)), ["walk"]);
  assert.deepEqual(kinds(w, slot(30)), []); // 10:26 + 4
  assert.deepEqual(kinds(w, slot(9)), []); // 10:17 + 3 = 10:20
  assert.deepEqual(kinds(w, slot(10)), ["walk"]);
  w.extraTravelMs.set("t0", 2 * MINUTE);
  assert.deepEqual(kinds(w, slot(30)), ["walk"]);
  assert.deepEqual(kinds(w, slot(32)), []);
});

test("one person staffing two tables needs time to get between them", () => {
  const w = world();
  w.stations.get("photon")!.people = ["j0"];
  add(w, "g", "t0", "p0", 20);
  const other = { projectId: "t7", stationId: "photon", startAt: at(26), endAt: at(34) };
  assert.deepEqual(kinds(w, other), ["person"]);
  assert.equal(earliestAt(w, "t7", "photon", 8 * MINUTE, at(20))!.startAt, at(31));
});

test("the brief's 10:30 collision moves only the sponsor demo", () => {
  const w = world({ now: at(24) });
  add(w, "g", "t0", "p0", 24, 6, { status: "live" }); // slipped from 10:18, ends 10:30
  add(w, "next", "t1", "p0", 30);
  add(w, "photon0", "t0", "photon", 30, 8);
  add(w, "photon1", "t2", "photon", 38, 8);
  const before = structuredClone(w.visits.get("photon1"));
  const { changes, world: after } = settleLane(w, "p0");
  assert.deepEqual(
    changes.map((c) => [c.visitId, c.kind, c.startAt]),
    [["photon0", "move", at(46)]],
  );
  assert.deepEqual(after.visits.get("photon1"), before);
  assert.deepEqual(auditWorld(after), []);
});

test("an imminent or checked-in appointment is held, never silently moved", () => {
  const w = world({ now: at(27) });
  add(w, "g", "t0", "p0", 24, 7, { status: "live" });
  add(w, "s", "t0", "photon", 31, 8);
  assert.equal(settleLane(w, "p0").changes[0].kind, "hold");
  const w2 = world({ now: at(20) });
  add(w2, "g", "t0", "p0", 24, 12, { status: "live" });
  add(w2, "s", "t0", "photon", 33, 8, { checkedIn: true });
  assert.equal(settleLane(w2, "p0").changes[0].kind, "hold");
});

test("a delay uses slack before it moves anyone", () => {
  // Nothing is protected here, so every booking is free to move.
  const w = world({ now: at(3), protectMs: 0 });
  add(w, "a", "t0", "p0", 3, 6, { status: "live" }); // three late
  add(w, "b", "t1", "p0", 6);
  add(w, "c", "t2", "p0", 14); // two minutes of slack before this
  add(w, "d", "t3", "p0", 21);
  add(w, "x", "t4", "p1", 6);
  const { changes } = settleLane(w, "p0");
  assert.deepEqual(
    changes.map((c) => [c.visitId, c.startAt]),
    [
      ["b", at(9)],
      ["c", at(15)],
    ],
  );
});

test("drift nudges a protected visit in place, and a real delay holds it", () => {
  const late = (seconds: number, more: Partial<KernelVisit> = {}, start = 6) => {
    const w = world({ now: at(0) + seconds * 1000 });
    add(w, "a", "t0", "p0", 0, 6, { status: "live", startAt: w.now, endAt: w.now + SIX });
    add(w, "b", "t1", "p0", start, 6, more);
    add(w, "c", "t2", "p0", start + 6);
    return settleLane(w, "p0").changes.map((c) => [c.visitId, c.kind]);
  };
  // Six minutes away and nobody here yet: it may move.
  assert.deepEqual(late(119, { checkedIn: true }), [["b", "shift"], ["c", "shift"]]);
  // Here already: held, and the lane catches up in the gap it leaves.
  assert.deepEqual(late(120, { checkedIn: true }), [["b", "hold"]]);
  // About to start, with nobody checked in.
  assert.deepEqual(late(240), [["b", "hold"]]);
  // Far enough off to just move later.
  assert.deepEqual(late(30), [["b", "shift"], ["c", "shift"]]);
});

test("a protected demo that would cross a break or closing time goes on hold", () => {
  for (const limit of ["break", "close"]) {
    const w = world({ now: at(0) + 20_000 });
    if (limit === "break") w.blocks = [{ stationId: null, startAt: at(12), endAt: at(30) }];
    else w.stations.get("p0")!.closesAt = at(12);
    add(w, "a", "t0", "p0", 0, 6, { status: "live", startAt: w.now, endAt: w.now + SIX });
    add(w, "b", "t1", "p0", 6, 6, { checkedIn: true });
    const { changes, world: after } = settleLane(w, "p0");
    assert.deepEqual(changes.map((c) => [c.kind, c.startAt]), [["hold", at(6)]]);
    assert.deepEqual(auditWorld(after), []);
  }
});

test("a demo starts only once the place, the team and its judges are free", () => {
  const kindsAt = (minutes: number, set: (w: World) => void = () => {}) => {
    const w = world({ now: at(minutes) });
    add(w, "v", "t0", "p0", 20);
    set(w);
    return startProblems(w, w.visits.get("v")!, w.now + SIX).map((p) => p.kind);
  };
  assert.deepEqual(kindsAt(20), []);
  assert.deepEqual(kindsAt(8), []); // Early is fine when everyone is free.
  assert.deepEqual(kindsAt(-6), ["closed"]);
  assert.deepEqual(kindsAt(176), ["closed"]);
  assert.deepEqual(kindsAt(175), ["closed"]); // One minute past closing.
  const pause = (w: World) => (w.blocks = [{ stationId: null, startAt: at(26), endAt: at(36) }]);
  assert.deepEqual(kindsAt(21, pause), ["break"]); // Ends a minute into the break.
  assert.deepEqual(kindsAt(22, pause), ["break"]);
  assert.deepEqual(kindsAt(30, pause), ["break"]);
  const done = (w: World) => add(w, "s", "t0", "photon", 8, 8, { status: "done" });
  assert.deepEqual(kindsAt(20, done), ["walk"]); // Five minutes from the hall.
  assert.deepEqual(kindsAt(21, done), []);
  const shared = (status: KernelVisit["status"]) => (w: World) => {
    w.stations.get("photon")!.people = ["j0"];
    add(w, "s", "t9", "photon", 18, 8, { status });
  };
  assert.deepEqual(kindsAt(20, shared("live")), ["person"]);
  assert.deepEqual(kindsAt(26, (w) => {
    shared("live")(w);
    w.stations.get("photon")!.roomId = w.stations.get("p0")!.roomId;
    w.sameRoomMs = 0;
  }), ["person"]);
  assert.deepEqual(kindsAt(20, shared("booked")), []); // That one gives way.
});

test("starting early moves later bookings that need the same person", () => {
  const w = world({ now: at(20) });
  for (const id of ["photon", "typesense"]) w.stations.get(id)!.people = ["j0"];
  add(w, "a", "t0", "photon", 20, 8, { status: "live" });
  add(w, "far", "t1", "typesense", 26, 8);
  const moved = settleLane(w, "photon");
  assert.deepEqual(moved.changes.map((c) => [c.visitId, c.kind, c.startAt]), [["far", "move", at(29)]]);
  assert.deepEqual(auditWorld(moved.world), []);
  w.visits.get("far")!.startAt = at(24);
  assert.deepEqual(settleLane(w, "photon").changes.map((c) => c.kind), ["hold"]);
});

test("a full sponsor day puts the visit on hold for an organizer", () => {
  const w = world({ now: at(10) });
  w.stations.get("photon")!.closesAt = at(40);
  add(w, "g", "t0", "p0", 14, 6, { status: "live" });
  add(w, "s", "t0", "photon", 24, 8); // One minute short of the walk.
  add(w, "s1", "t1", "photon", 32, 8);
  const { changes } = settleLane(w, "p0");
  assert.deepEqual(changes.map((c) => c.kind), ["hold"]);
});

test("a held visit frees its slot and does not count as booked", () => {
  const w = world();
  add(w, "s", "t0", "photon", 30, 8, { status: "held" });
  assert.equal(earliestAcross(w, "t1", ["photon"], 8 * MINUTE, at(30))!.startAt, at(30));
});

test("random delays always leave a schedule with no clashes", () => {
  let seed = 7;
  const rnd = (n: number) => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed % n;
  };
  for (let round = 0; round < 12; round++) {
    let w = world({
      now: at(-10),
      routes: new Map([["room0>hall", 4 * MINUTE], ["hall>room1", 6 * MINUTE]]),
    });
    for (const p of planGeneral(w, teams(120), T, SIX).placed)
      w.visits.set(`g:${p.projectId}`, {
        id: `g:${p.projectId}`, kind: "general", status: "booked", checkedIn: false, ...p,
      });
    for (let i = 0; i < 25; i++) {
      const team = `t${rnd(120)}`;
      const table = i % 2 ? "photon" : "typesense";
      if (w.visits.has(`${table}:${team}`)) continue;
      const o = earliestAcross(w, team, [table], 7 * MINUTE, at(0));
      if (o)
        w.visits.set(`${table}:${team}`, {
          id: `${table}:${team}`, projectId: team, kind: "sponsor", status: "booked", checkedIn: false, ...o,
        });
    }
    assert.deepEqual(auditWorld(w), []);
    for (let step = 0; step < 12; step++) {
      const station = step % 4 === 3 ? "photon" : `p${rnd(12)}`;
      const others = new Map([...w.visits].map(([id, v]) => [id, `${v.stationId}@${v.startAt}`]));
      const { world: after, changes } = settleLane(w, station, at(rnd(60)) + rnd(5) * 30_000);
      assert.deepEqual(auditWorld(after), [], `round ${round} step ${step}`);
      const touched = new Set(changes.map((c) => c.visitId));
      for (const [id, v] of after.visits)
        if (!touched.has(id)) assert.equal(`${v.stationId}@${v.startAt}`, others.get(id));
      w = after;
    }
  }
});

test("a lane that has not started on time reports how far behind it is", () => {
  const w = world({ now: at(4) });
  add(w, "a", "t0", "p0", 0);
  add(w, "b", "t1", "p0", 6);
  const lane = projectLane(w, "p0", (id) => (id === "a" ? at(0) : at(6)));
  assert.equal(lane.behindMs, 4 * MINUTE);
  assert.equal(lane.finishAt, at(16));
});

test("pairs come from checked-in judges, with the odd one left visible", () => {
  const judges = Array.from({ length: 25 }, (_, i) => ({
    id: `j${String(i).padStart(2, "0")}`,
    affiliation: i < 8 ? "Shopify" : `Org ${i}`,
  }));
  const { assignments, unassigned } = proposePairs(judges, teams(12));
  assert.equal(assignments.length, 12);
  assert.equal(unassigned.length, 1);
  const org = new Map(judges.map((j) => [j.id, j.affiliation]));
  assert.ok(assignments.every((a) => org.get(a.staffIds[0]) !== org.get(a.staffIds[1])));
});
