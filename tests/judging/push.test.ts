import assert from "node:assert/strict";
import { after, beforeEach, mock, test } from "node:test";

import { LiveSocket, type LiveNote } from "@/lib/judging/client/live";
import { Pace } from "@/lib/judging/client/pace";
import { patchToday, todayStep } from "@/lib/judging/client/today";
import { announce } from "@/lib/judging/live/announce";
import type { TodayView } from "@/lib/judging/snapshots/team";
import { channelFor, livePass, signPass, type LivePass } from "@/lib/judging/live/pass";
import { startLive } from "@/scripts/judging/live-server";

const live = await startLive("a-test-secret-of-at-least-32-letters", 0);
Object.assign(process.env, live.env);
after(() => live.close());

/** Waits for something that happens over the network. */
async function until(what: () => boolean) {
  for (let i = 0; i < 400; i++) {
    if (what()) return;
    await new Promise((r) => setTimeout(r, 10));
  }
  assert.fail(`Never happened: ${what}`);
}
function listen(pass: LivePass) {
  const heard: LiveNote[] = [];
  const states: boolean[] = [];
  const socket = new LiveSocket({ changed: (note) => heard.push(note), state: (up) => states.push(up) });
  socket.update(pass);
  return { socket, heard, states };
}

test("a screen hears its own changes, and a change for everyone once", async () => {
  const team = listen(livePass("e", ["event", "project:1"], null)!);
  const judge = listen(livePass("e", ["event", "crew"], null)!);
  await until(() => team.states[0] && judge.states[0]);
  await announce("e", ["project:1", "ops"]);
  await until(() => team.heard.length === 1);
  await announce("e", ["event", "project:1", "crew"]);
  await until(() => judge.heard.length === 1);
  assert.deepEqual(
    [team.heard.map((n) => n.spread), judge.heard.map((n) => n.spread)],
    [[0, 3000], [3000]],
  );
  [team, judge].forEach((s) => s.socket.close());
});

test("a patch arrives on its own project channel only", async () => {
  const one = listen(livePass("e", ["event", "project:1"], null)!);
  const two = listen(livePass("e", ["event", "project:2"], null)!);
  await until(() => one.states[0] && two.states[0]);
  const patch = { status: "submitted", itinerary: [], notices: [] };
  await announce("e", ["project:1", "ops"], new Map([["project:1", { v: 4, patch }]]));
  await until(() => one.heard.length === 1);
  await new Promise((r) => setTimeout(r, 50));
  assert.deepEqual(one.heard, [{ spread: 0, v: 4, patch }]);
  assert.deepEqual(two.heard, []);
  [one, two].forEach((s) => s.socket.close());
});

test("a Today patch applies, ignores a repeat, and refetches a gap", () => {
  const data = {
    times: {
      submissionOpensAt: "",
      submissionCutoffAt: "",
      schedulePublishAt: "",
      finalsStartAt: "",
      finalsRoom: "",
    },
    open: false,
    canEnter: true,
    project: { id: "p", status: "submitted", submission: null },
    itinerary: [],
    notices: [],
    finalist: false,
    place: null,
    feedback: [],
  } as TodayView;
  const patch = {
    status: "submitted" as const,
    itinerary: [
      {
        id: "v1",
        kind: "general" as const,
        title: "General judging",
        room: "MY350",
        label: "A",
        status: "booked" as const,
        startAt: "2027-01-10T15:00:00.000Z",
        endAt: "2027-01-10T15:06:00.000Z",
        teamHere: false,
        checkedIn: false,
        teamDone: false,
        timer: null,
      },
    ],
    notices: [{ id: "n1", body: "Moved", createdAt: "2027-01-10T14:00:00.000Z" }],
  };
  assert.equal(todayStep(3, 4), "apply");
  assert.equal(todayStep(4, 4), "ignore");
  assert.equal(todayStep(4, 3), "ignore");
  assert.equal(todayStep(3, 5), "refetch");
  assert.equal(todayStep(null, 1), "refetch");
  assert.equal(todayStep(3, undefined), "refetch");
  const next = patchToday(data, patch);
  assert.ok(next.project);
  assert.deepEqual(next.itinerary, patch.itinerary);
  assert.deepEqual(next.notices, patch.notices);
});

test("the authorizer refuses a forged or expired pass, and any channel that isn't on it", async () => {
  const good = livePass("e", ["event"], null)!;
  const { channels } = good;
  const bad: LivePass[] = [
    { ...good, token: signPass("some-other-secret", { channels }) },
    { ...good, token: signPass(live.env.JUDGING_LIVE_SECRET, { channels }, -1) },
    { ...good, channels: [channelFor("e", "ops")] },
    { ...good, channels: ["judging/*"] },
  ];
  const tried = bad.map(listen);
  // A refusal is reported by never coming up, so give each the time a good one takes.
  const control = listen(good);
  await until(() => control.states[0]);
  await new Promise((r) => setTimeout(r, 200));
  assert.deepEqual(tried.map((t) => t.states), [[], [], [], []]);
  const res = await fetch(live.env.JUDGING_LIVE_URL, {
    method: "POST", headers: { Authorization: good.token }, body: JSON.stringify({ channel: channels[0], events: ["{}"] }),
  });
  assert.equal(res.status, 401);
  [...tried, control].forEach((s) => s.socket.close());
});

test("a dropped connection falls back, then comes back by itself", async () => {
  const phone = listen(livePass("e", ["event"], null)!);
  await until(() => phone.states[0]);
  live.cut();
  await until(() => phone.states.length === 3);
  assert.deepEqual(phone.states, [true, false, true]);
  await announce("e", ["event"]);
  await until(() => phone.heard.length === 1);
  phone.socket.close();
});

test("a mistyped address leaves polling alone", () => {
  process.env.JUDGING_LIVE_URL = "abc.appsync-api.example/event";
  assert.equal(livePass("e", ["event"], null), null);
  Object.assign(process.env, live.env);
});

test("a lost or refused message never fails the command that sent it", async () => {
  const quiet = mock.method(console, "error", () => {});
  process.env.JUDGING_LIVE_URL = "http://127.0.0.1:1/event";
  await announce("e", ["event"]);
  Object.assign(process.env, live.env);
  assert.equal(quiet.mock.callCount(), 1);
  quiet.mock.restore();
});

let runs: number[] = [];
/** A view whose refresh takes no time, on a clock the test moves. */
function pace(every: number, connected: boolean) {
  runs = [];
  const beat: Pace = new Pace(async () => {
    beat.began();
    runs.push(Date.now());
    beat.ended();
  });
  beat.live = connected;
  beat.setEvery(every);
  beat.start();
  return beat;
}
async function pass(ms: number) {
  for (let i = 0; i < ms; i += 250) {
    mock.timers.tick(250);
    await Promise.resolve();
    await Promise.resolve();
  }
}
beforeEach(() => mock.timers.reset());

test("a live connection polls rarely, and without one it polls as before", async () => {
  mock.timers.enable({ apis: ["setTimeout", "Date"], now: 1_000_000 });
  for (const [every, connected, least, most] of [
    [10_000, false, 50, 72], [10_000, true, 8, 12], [3000, false, 160, 240], [3000, true, 50, 72],
  ] as const) {
    const beat = pace(every, connected);
    await pass(600_000);
    beat.stop();
    assert.ok(runs.length >= least && runs.length <= most, `${every} ${connected}: ${runs.length}`);
  }
});

test("a burst of changes or browser wake events is one refresh", async () => {
  mock.timers.enable({ apis: ["setTimeout", "Date"], now: 1_000_000 });
  const judge = pace(3000, true);
  await pass(5000);
  judge.nudge();
  await pass(250);
  assert.equal(runs.length, 1);
  for (let i = 0; i < 5; i++) judge.nudge();
  await pass(3000);
  assert.equal(runs.length, 2);
  // A button's own refresh holds the timer back until it has its answer.
  judge.began();
  await pass(30_000);
  assert.equal(runs.length, 2);
  judge.ended();
  await pass(500);
  assert.equal(runs.length, 3);
  judge.stop();

  const phone = pace(10_000, true);
  await pass(15_000);
  for (let i = 0; i < 3; i++) phone.wake();
  await pass(500);
  phone.wake();
  await pass(500);
  assert.equal(runs.length, 1);
  phone.stop();
});

test("a targeted ping refetches within a second, and a wide one keeps its gap", async () => {
  mock.timers.enable({ apis: ["setTimeout", "Date"], now: 1_000_000 });
  const phone = pace(8000, true);
  phone.wake();
  await pass(250);
  const afterPoll = runs.length;
  phone.nudge();
  await pass(1000);
  assert.equal(runs.length, afterPoll + 1);
  phone.stop();

  const wide = pace(8000, true);
  wide.wake();
  await pass(250);
  const beforeWide = runs.length;
  wide.nudge(3000);
  await pass(7000);
  assert.equal(runs.length, beforeWide);
  await pass(1500);
  assert.equal(runs.length, beforeWide + 1);
  wide.stop();

  // Dropping from live after sitting idle still spreads out instead of firing at 0 ms.
  const dropped = pace(8000, true);
  await pass(40_000);
  const fixed = mock.method(Math, "random", () => 0.8);
  const beforeDrop = runs.length;
  dropped.live = false;
  dropped.nudge(3000);
  await pass(2000);
  assert.equal(runs.length, beforeDrop);
  await pass(1000);
  assert.equal(runs.length, beforeDrop + 1);
  fixed.mock.restore();
  dropped.stop();
});
