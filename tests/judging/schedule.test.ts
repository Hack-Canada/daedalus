import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { before, test } from "node:test";
import { and, eq } from "drizzle-orm";

import {
  judgingIssues,
  judgingNotices,
  judgingRequests,
  judgingScheduleState,
  judgingStaff,
  judgingTimers,
  judgingVisits,
} from "@/lib/db/schema";
import { runCommand } from "@/lib/judging/command";
import { commands, type CommandName } from "@/lib/judging/commands";
import { getActiveEvent, resolvePrincipal } from "@/lib/judging/principal";
import { act, publish, setClock } from "@/lib/judging/rehearsal/drive";
import { rehearsalCode } from "@/lib/judging/rehearsal/data";
import { onDay, seedRehearsal } from "@/lib/judging/rehearsal/seed";
import { openSponsorSession } from "@/lib/judging/sponsor-session";

import { refuses, testDatabase } from "./harness";

const db = await testDatabase("schedule");

async function start(teams = 60, pairs = [3, 3, 3, 3]) {
  await seedRehearsal(db, { teams, pairs, drafts: 0 });
  await setClock(db, onDay("09:40"));
  await publish(db);
}
const visit = async (projectId: string, kind: "general" | "sponsor" = "general") =>
  (
    await db
      .select()
      .from(judgingVisits)
      .where(and(eq(judgingVisits.projectId, projectId), eq(judgingVisits.kind, kind)))
  ).at(-1)!;
const revision = async () => (await db.select().from(judgingScheduleState))[0].revision;
const lane = (stationId: string) =>
  db
    .select()
    .from(judgingVisits)
    .where(eq(judgingVisits.stationId, stationId))
    .orderBy(judgingVisits.startAt);

const tokens = new Map<string, string>();
async function sponsorAct(sponsor: string, name: CommandName, input: unknown, opId = randomUUID()): Promise<any> {
  const event = (await getActiveEvent(db))!;
  const sponsorId = `sponsor-${sponsor.toLowerCase()}`;
  let token = tokens.get(sponsor);
  if (!token) {
    ({ token } = await openSponsorSession(db, event.id, sponsor, { sponsorId, code: rehearsalCode(sponsor) }));
    tokens.set(sponsor, token);
  }
  const who = await resolvePrincipal(db, event, { userId: null, googleSubject: null, googleEmail: null, sponsorToken: token });
  return runCommand(db, event, who, name, commands[name], opId, input);
}

before(() => start(300));

test("publishing books 300 teams evenly with nothing overlapping", async () => {
  const rows = await db.select().from(judgingVisits);
  assert.equal(rows.length, 300);
  const lanes = new Map<string, number>();
  for (const r of rows) lanes.set(r.stationId, (lanes.get(r.stationId) ?? 0) + 1);
  assert.deepEqual([...new Set(lanes.values())], [25]);
  const last = Math.max(...rows.map((r) => r.endAt.getTime()));
  assert.equal(last - onDay("10:00").getTime(), 150 * 60_000);
});

test("a schedule that doesn't fit has to be accepted knowingly", async () => {
  tokens.clear();
  await seedRehearsal(db, { teams: 300, pairs: [2, 2, 2, 1], drafts: 0 });
  await setClock(db, onDay("09:40"));
  await refuses(publish(db), /teams don't fit/);
  await start(60);
});

test("two sponsors asking for the same team at once both get a real slot", async () => {
  tokens.clear();
  // Teams 1, 7, 13... entered both tracks.
  const projectIds = ["project-001", "project-007", "project-013", "project-019", "project-025"];
  const [a, b] = await Promise.all([
    sponsorAct("Photon", "sponsor.book", { trackId: "track-photon", projectIds }),
    sponsorAct("Typesense", "sponsor.book", { trackId: "track-typesense", projectIds }),
  ]);
  for (const { outcomes } of [a, b])
    assert.deepEqual(outcomes.map((o: any) => o.status), Array(5).fill("booked"));
  for (const projectId of projectIds) {
    const mine = (await db.select().from(judgingVisits).where(eq(judgingVisits.projectId, projectId)))
      .sort((x, y) => x.startAt.getTime() - y.startAt.getTime());
    assert.equal(mine.length, 3);
    for (let i = 1; i < 3; i++)
      // Pairs to hall is 3 minutes, hall to pairs is 4, same room is 1.
      assert.ok(mine[i].startAt.getTime() - mine[i - 1].endAt.getTime() >= 60_000);
  }
  const again = await sponsorAct("Photon", "sponsor.book", { trackId: "track-photon", projectIds });
  assert.ok(again.outcomes.every((o: any) => o.status === "already"));
});

test("a sponsor can't book another sponsor's track or a team that didn't enter", async () => {
  await refuses(sponsorAct("Photon", "sponsor.book", { trackId: "track-typesense", projectIds: ["project-004"] }), /isn't yours/);
  await refuses(sponsorAct("Photon", "sponsor.book", { trackId: "track-photon", projectIds: ["project-002"] }), /didn't enter/);
  await refuses(sponsorAct("Tencent", "sponsor.rate", { trackId: "track-workbuddy", projectId: "project-001", rating: 5 }), /isn't yours/);
});

test("a request that can't fit is kept for an organizer, then can be booked", async () => {
  await act(db, "lead", "station.window", { stationId: "table-3", opensAt: null, closesAt: onDay("09:41") });
  const { outcomes } = await sponsorAct("Northwind", "sponsor.book", { trackId: "track-northwind-data", projectIds: ["project-008"] }).catch(async () => {
    // The company is "Northwind Cloud", so its code differs from its id.
    const event = (await getActiveEvent(db))!;
    const { token } = await openSponsorSession(db, event.id, "nw", { sponsorId: "sponsor-northwind", code: rehearsalCode("Northwind Cloud") });
    tokens.set("Northwind", token);
    return sponsorAct("Northwind", "sponsor.book", { trackId: "track-northwind-data", projectIds: ["project-008"] });
  });
  assert.equal(outcomes[0].status, "waiting");
  const [request] = await db.select().from(judgingRequests).where(eq(judgingRequests.projectId, "project-008"));
  assert.equal(request.status, "waiting");
  await act(db, "lead", "station.window", { stationId: "table-3", opensAt: null, closesAt: null });
  const retry = await act(db, "organizer", "sponsor.book", { trackId: "track-northwind-data", projectIds: ["project-008"] });
  assert.equal(retry.outcomes[0].status, "booked");
});

test("the same command sent twice runs once, and a reused id is refused", async () => {
  await start(24);
  const opId = randomUUID();
  const input = { stationId: "pair-my350-a", minutes: 4, reason: "Projector" };
  const first = (await lane("pair-my350-a"))[0].startAt.getTime();
  const [a, b] = await Promise.all([
    act(db, "lead", "lane.delay", input, opId),
    act(db, "lead", "lane.delay", input, opId),
  ]);
  assert.deepEqual(a, b);
  assert.equal((await lane("pair-my350-a"))[0].startAt.getTime(), first + 4 * 60_000);
  await refuses(act(db, "lead", "lane.delay", { ...input, minutes: 9 }, opId), /already used/);
});

test("a move planned on an old schedule is refused", async () => {
  await start(24);
  const old = await revision();
  const row = await visit("project-001");
  await act(db, "lead", "lane.delay", { stationId: "pair-my380-a", minutes: 1, reason: "Late judge" });
  await refuses(
    act(db, "lead", "visit.move", { visitId: row.id, stationId: "pair-my360-a", startAt: onDay("11:00"), revision: old }),
    /schedule changed/,
  );
  await act(db, "lead", "visit.move", { visitId: row.id, stationId: "pair-my360-a", startAt: onDay("11:00"), revision: await revision() });
  assert.equal((await visit("project-001")).stationId, "pair-my360-a");
});

test("moving onto a taken slot says what is in the way, and a swap works", async () => {
  await start(24);
  const a = await visit("project-001");
  const b = await visit("project-002");
  const error = await refuses(
    act(db, "lead", "visit.move", { visitId: a.id, stationId: b.stationId, startAt: b.startAt, revision: await revision() }),
    /slot is taken/,
  );
  assert.equal(error.status, 409);
  await act(db, "lead", "visit.swap", { visitId: a.id, withId: b.id, revision: await revision() });
  assert.equal((await visit("project-001")).stationId, b.stationId);
  assert.equal((await visit("project-002")).stationId, a.stationId);
});

test("the database itself rejects overlapping bookings", async () => {
  const a = await visit("project-003");
  const error: any = await db
    .insert(judgingVisits)
    .values({ eventId: "rehearsal", projectId: "project-004", stationId: a.stationId, kind: "sponsor", trackId: "track-photon", startAt: a.startAt, endAt: a.endAt, promisedStartAt: a.startAt, noticedStartAt: a.startAt })
    .then(() => null, (e) => e);
  assert.equal(error?.code, "23P01");
});

test("a slightly late start and a 60 second extension push only that lane, and tell the team", async () => {
  await start(48);
  const before = await lane("pair-my360-b");
  const elsewhere = await lane("pair-my360-a");
  // The next team is in the room, so only drift may touch its time.
  const next = `team${before[1].projectId.slice(-3)}a`;
  await act(db, next, "team.here", { visitId: before[1].id });
  await setClock(db, onDay("10:01"));
  await act(db, "timekeeper05", "visit.start", { visitId: before[0].id });
  let after = await lane("pair-my360-b");
  const slip = after[1].startAt.getTime() - before[1].startAt.getTime();
  assert.ok(slip >= 60_000 && slip < 60_000 + 3000, String(slip));
  await act(db, "timekeeper05", "visit.extend", { visitId: before[0].id, seconds: 60 });
  after = await lane("pair-my360-b");
  assert.equal(after[1].startAt.getTime() - before[1].startAt.getTime(), slip + 60_000);
  assert.equal(after[0].endAt.getTime() - after[0].startAt.getTime(), 7 * 60_000);
  assert.deepEqual(await lane("pair-my360-a"), elsewhere);
  const notices = await db.select().from(judgingNotices).where(eq(judgingNotices.projectId, before[1].projectId));
  assert.match(notices.at(-1)!.body, /general demo is now 10:08 AM in MY360, Pair B/);
  assert.ok(after[1].teamHereAt);
  const [timer] = await db.select().from(judgingTimers);
  assert.deepEqual(timer.phases.map((p) => p.key), ["setup", "pitch", "questions", "scoring"]);
  // A second press never restarts the clock.
  await refuses(act(db, "timekeeper05", "visit.start", { visitId: before[0].id }), /already started/);
});

test("a real delay holds the team that is here or about to start, and moves the rest", async () => {
  await start(48);
  const before = await lane("pair-my360-b");
  const statuses = async () => (await lane("pair-my360-b")).map((v) => v.status);
  // Tapped by the team itself, well ahead of time.
  await act(db, `team${before[2].projectId.slice(-3)}a`, "team.here", { visitId: before[2].id });
  const delayed = await act(db, "lead", "lane.delay", { stationId: "pair-my360-b", minutes: 3, reason: "Projector" });
  assert.deepEqual(delayed, { shifted: 2, moved: 0, held: 1 });
  assert.deepEqual(await statuses(), ["booked", "booked", "held", "booked"]);
  const after = await lane("pair-my360-b");
  assert.equal(after[2].startAt.getTime(), before[2].startAt.getTime());
  assert.ok(after[2].teamHereAt);
  // Four minutes late with the next team due in two.
  await setClock(db, new Date(after[0].startAt.getTime() + 4 * 60_000));
  const started = await act(db, "timekeeper05", "visit.start", { visitId: after[0].id });
  assert.equal(started.held, 1);
  assert.deepEqual(await statuses(), ["live", "held", "held", "booked"]);
});

test("a demo can't start before opening, in a break, or before its team can arrive", async () => {
  await start(48);
  const [first] = await lane("pair-my360-b");
  const begin = (visitId: string) => act(db, "timekeeper05", "visit.start", { visitId });
  await setClock(db, onDay("09:54"));
  await refuses(begin(first.id), /start at 10:00 AM/);
  assert.equal((await lane("pair-my360-b"))[0].status, "booked");
  await act(db, "lead", "break.add", { stationId: null, label: "Fire drill", startAt: onDay("09:58"), endAt: onDay("10:03") });
  await setClock(db, onDay("10:01"));
  await refuses(begin(first.id), /break. Start after 10:03 AM/);

  // Project 1 meets Photon first, then has a three or four minute walk.
  await start(48);
  const general = await visit("project-001");
  await act(db, "lead", "visit.move", { visitId: general.id, stationId: general.stationId, startAt: onDay("10:40"), revision: await revision() });
  await act(db, "lead", "sponsor.book", { trackId: "track-photon", projectIds: ["project-001"] });
  const meeting = await visit("project-001", "sponsor");
  await setClock(db, meeting.startAt);
  await act(db, "lead", "visit.start", { visitId: meeting.id });
  await refuses(act(db, "lead", "visit.start", { visitId: general.id }), /still in another demo/);
  const at = meeting.startAt.getTime() + 60_000;
  await setClock(db, new Date(at));
  await act(db, "lead", "visit.finish", { visitId: meeting.id });
  await refuses(act(db, "lead", "visit.start", { visitId: general.id }), /still walking over/);
  await setClock(db, new Date(at + 4 * 60_000 + 5000));
  await act(db, "lead", "visit.start", { visitId: general.id });
});

test("a reviewer shared by two tables is never at both, and later bookings give way", async () => {
  await start(48);
  const { stationId } = await act(db, "lead", "station.add", { roomId: "room-sponsors", kind: "sponsor", sponsorId: "sponsor-tencent" });
  // Every fifth team entered WorkBuddy. Both reviewers cover both tables.
  await act(db, "lead", "sponsor.book", { trackId: "track-workbuddy", projectIds: ["project-016", "project-021", "project-026"] });
  const one = await visit("project-016", "sponsor");
  const two = await visit("project-021", "sponsor");
  const place = async (row: typeof one, station: string, clock: string) =>
    act(db, "lead", "visit.move", { visitId: row.id, stationId: station, startAt: onDay(clock), revision: await revision() });
  await place(one, "table-4", "11:30");
  await place(two, stationId, "11:07");
  const three = await visit("project-026", "sponsor");
  await place(three, stationId, "11:50");
  // Started half an hour early, it runs to 11:09 and into the other meeting.
  await setClock(db, onDay("11:01"));
  await act(db, "reviewer01", "visit.start", { visitId: one.id });
  const moved = await visit("project-021", "sponsor");
  const live = await visit("project-016", "sponsor");
  assert.equal(moved.status, "booked");
  // It joined the reviewers at the first table, right after the live one.
  assert.equal(moved.stationId, "table-4");
  assert.ok(moved.startAt >= live.endAt);
  await refuses(act(db, "reviewer01", "visit.start", { visitId: three.id }), /needed at another demo/);
});

test("publishing a delayed start keeps open stations from starting early", async () => {
  await seedRehearsal(db, { teams: 24, pairs: [3, 3, 3, 3], drafts: 0 });
  await setClock(db, onDay("09:30"));
  await publish(db, onDay("10:30"));
  const [first, second] = await lane("pair-my350-a");
  const visitId = first.id;
  await setClock(db, onDay("10:00"));
  await refuses(act(db, "lead", "visit.move", {
    visitId, stationId: first.stationId, startAt: onDay("10:15"), revision: await revision(),
  }), /closed/);
  await act(db, "lead", "visit.cancel", { visitId: second.id, reason: "Rebook" });
  await act(db, "lead", "schedule.fill", {});
  const replacement = (await db.select().from(judgingVisits)
    .where(and(eq(judgingVisits.projectId, second.projectId), eq(judgingVisits.status, "booked"))))[0];
  assert.ok(replacement.startAt >= onDay("10:30"));
  // Editing the draft event default does not republish an existing schedule.
  await act(db, "lead", "event.times", { times: { judgingStartAt: onDay("11:00") } });
  await refuses(act(db, "lead", "visit.start", { visitId }), /start at 10:30/);
  await setClock(db, onDay("10:30"));
  await act(db, "lead", "visit.start", { visitId });
});

test("starting the day early leaves a pair's own later opening alone", async () => {
  await seedRehearsal(db, { teams: 24, pairs: [3, 3, 3, 3], drafts: 0 });
  await setClock(db, onDay("09:30"));
  await act(db, "lead", "station.window", { stationId: "pair-my350-a", opensAt: onDay("10:30"), closesAt: null });
  await publish(db, onDay("10:45"));
  await publish(db, onDay("09:45"));
  const starts = async (id: string) => (await lane(id)).find((v) => v.status === "booked")!.startAt.getTime();
  assert.equal(await starts("pair-my350-a"), onDay("10:30").getTime());
  assert.equal(await starts("pair-my350-b"), onDay("09:45").getTime());
});

test("an overrun into a sponsor booking moves that booking, and an imminent one is held", async () => {
  await start(48);
  const general = await visit("project-001"); // 10:00 to 10:06
  await act(db, "lead", "sponsor.book", { trackId: "track-photon", projectIds: ["project-001"] });
  const booked = await visit("project-001", "sponsor");
  await act(db, "lead", "visit.move", { visitId: booked.id, stationId: "table-1", startAt: onDay("10:09"), revision: await revision() });
  await setClock(db, onDay("10:02"));
  await act(db, "lead", "visit.start", { visitId: general.id });
  const moved = await visit("project-001", "sponsor");
  assert.equal(moved.status, "booked");
  assert.ok(moved.startAt >= onDay("10:11"));

  await setClock(db, new Date(moved.startAt.getTime() - 3.5 * 60_000));
  // Even a small walk deficit invalidates this imminent booking.
  await act(db, "lead", "visit.extend", { visitId: general.id, seconds: 60 });
  const held = await visit("project-001", "sponsor");
  assert.equal(held.status, "held");
  await refuses(act(db, "lead", "visit.start", { visitId: held.id }), /on hold/);
  const [request] = await db.select().from(judgingRequests).where(eq(judgingRequests.visitId, held.id));
  assert.equal(request.status, "waiting");
  await act(db, "lead", "visit.next", { visitId: held.id });
  assert.equal((await visit("project-001", "sponsor")).status, "booked");
});

test("a delay racing a sponsor booking still leaves a valid schedule", async () => {
  await start(48);
  const first = (await lane("pair-my350-a"))[0];
  await setClock(db, onDay("10:03"));
  const projectIds = ["project-013", "project-025", "project-037"];
  await Promise.all([
    // If the delay lands first, this team is due now, so it is on hold.
    act(db, "lead", "visit.start", { visitId: first.id }).catch((error) => assert.match(error.message, /on hold/)),
    act(db, "lead", "sponsor.book", { trackId: "track-photon", projectIds }),
    act(db, "lead", "lane.delay", { stationId: "pair-my350-a", minutes: 5, reason: "Race" }),
  ]);
  const { opsView } = await import("@/lib/judging/snapshots/ops");
  const event = (await getActiveEvent(db))!;
  const who = await resolvePrincipal(db, event, { userId: "lead", googleSubject: null, googleEmail: null, sponsorToken: null });
  const ops = await opsView({ reader: db, event, who, now: onDay("10:03"), params: new URLSearchParams() });
  assert.deepEqual(ops.clashes, []);
});

test("a no-show needs a recorded decision and can be rebooked", async () => {
  await start(24);
  const row = await visit("project-001");
  await refuses(act(db, "timekeeper01", "visit.noShow", { visitId: row.id, note: "Not in the room" }), /start time/);
  await setClock(db, onDay("10:03"));
  await act(db, "timekeeper01", "visit.noShow", { visitId: row.id, note: "Not in the room" });
  const [issue] = await db.select().from(judgingIssues);
  assert.equal(issue.kind, "no_show");
  await refuses(act(db, "timekeeper01", "issue.resolve", { issueId: issue.id, disposition: "absent", note: "Gone home" }), /Organizers only/);
  await act(db, "organizer", "issue.resolve", { issueId: issue.id, disposition: "rebooked", note: "Stuck in the elevator" });
  const rows = await db.select().from(judgingVisits).where(eq(judgingVisits.projectId, "project-001"));
  assert.deepEqual(rows.map((r) => r.status).sort(), ["booked", "no_show"]);
});

test("closing a pair moves its teams to other pairs", async () => {
  await start(48);
  const result = await act(db, "lead", "lane.close", { stationId: "pair-my370-c", reason: "Judge left" });
  assert.deepEqual(result, { shifted: 0, moved: 4, held: 0 });
  assert.equal((await lane("pair-my370-c")).length, 0);
});

test("only the assigned timekeeper runs a clock, and revoking is immediate", async () => {
  await start(24);
  const row = (await lane("pair-my350-a"))[0];
  await setClock(db, onDay("10:00"));
  await refuses(act(db, "timekeeper02", "visit.start", { visitId: row.id }), /aren't assigned/);
  await refuses(act(db, "judge01", "visit.start", { visitId: row.id }), /timekeeper runs/);
  await refuses(act(db, "team001a", "visit.start", { visitId: row.id }), /aren't assigned/);
  const event = (await getActiveEvent(db))!;
  const queued = await resolvePrincipal(db, event, {
    userId: "timekeeper01", googleSubject: null, googleEmail: null, sponsorToken: null,
  });
  await act(db, "lead", "staff.assign", { staffId: "timekeeper:timekeeper01", stationId: "pair-my350-b" });
  await refuses(runCommand(db, event, queued, "visit.start", commands["visit.start"], randomUUID(), { visitId: row.id }), /aren't assigned/);
  await act(db, "lead", "staff.revoke", { staffId: "timekeeper:timekeeper01" });
  await refuses(act(db, "timekeeper01", "visit.start", { visitId: row.id }), /aren't assigned/);
  // With no timekeeper left, the judges can run it themselves.
  await act(db, "judge01", "visit.start", { visitId: row.id });
  await db.update(judgingStaff).set({ revokedAt: null });
});
