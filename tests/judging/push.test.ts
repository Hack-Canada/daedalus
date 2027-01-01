import assert from "node:assert/strict";
import { after, beforeEach, mock, test } from "node:test";

import { LiveSocket } from "@/lib/judging/client/live";
import { Pace } from "@/lib/judging/client/pace";
import { announce } from "@/lib/judging/live/announce";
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
  const heard: number[] = [];
  const states: boolean[] = [];
  const socket = new LiveSocket({ changed: (spread) => heard.push(spread), state: (up) => states.push(up) });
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
  assert.deepEqual([team.heard, judge.heard], [[0, 3000], [3000]]);
  [team, judge].forEach((s) => s.socket.close());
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

test("refresh jitter follows appointment urgency, with a ten second future window", async () => {
  const { refreshSpread } = await import("@/lib/judging/client/pace");
  assert.equal(refreshSpread("/api/judging/view/today", 8000), 10_000);
  assert.equal(refreshSpread("/api/judging/view/today", 4000), 3000);
  assert.equal(refreshSpread("/api/judging/view/ops", 4000), 3000);
  assert.equal(refreshSpread("/api/judging/view/judge", 2500), 1000);
  assert.equal(refreshSpread("/api/judging/view/results", 5000), 20_000);
});
test("an overload deadline survives wakes and change notices", async () => {
  mock.timers.enable({ apis: ["Date", "setTimeout"], now: 1_000_000 });
  const beat = pace(2500, false);
  beat.failed(12_000);
  beat.wake();
  beat.nudge();
  await pass(11750);
  assert.equal(runs.length, 0);
  await pass(250);
  assert.equal(runs.length, 1);
  beat.stop();
});

test("failed live publishes pause, probe and recover", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 1_000_000 });
  t.mock.method(console, "error", () => {});
  let available = true;
  const send = t.mock.method(
    globalThis,
    "fetch",
    async () => new Response(null, { status: available ? 200 : 503 }),
  );
  await announce("e", ["event"]);
  available = false;
  for (let i = 0; i < 5; i++) await announce("e", ["event"]);
  assert.equal(send.mock.callCount(), 4);
  t.mock.timers.tick(15_000);
  available = true;
  await announce("e", ["event"]);
  await announce("e", ["event"]);
  assert.equal(send.mock.callCount(), 6);
});
