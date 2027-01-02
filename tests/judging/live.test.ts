import assert from "node:assert/strict";
import { before, test } from "node:test";
import { and, eq } from "drizzle-orm";

import {
  judgingBallots,
  judgingBlocks,
  judgingIssues,
  judgingMembers,
  judgingRequests,
  judgingSponsorCodes,
  judgingVisits,
  users,
} from "@/lib/db/schema";
import { loadRules, runCommand } from "@/lib/judging/command";
import { commands, type CommandName } from "@/lib/judging/commands";
import { roomPicks } from "@/lib/judging/commands/picks";
import { finalistsOf, finalTally } from "@/lib/judging/commands/results";
import { patchToday } from "@/lib/judging/client/today";
import { serveView } from "@/lib/judging/live/serve";
import { stampOf, readVersions } from "@/lib/judging/live/version";
import { topicsFor, type Topic } from "@/lib/judging/live/topics";
import { missingScores } from "@/lib/judging/missing";
import { getActiveEvent, getScheduleState, resolvePrincipal, type SessionFacts } from "@/lib/judging/principal";
import { rehearsalCode } from "@/lib/judging/rehearsal/data";
import { act, playPicks, playUntil, setClock } from "@/lib/judging/rehearsal/drive";
import { onDay, seedRehearsal } from "@/lib/judging/rehearsal/seed";
import { findView } from "@/lib/judging/snapshots";
import { displayRoom, displayView } from "@/lib/judging/snapshots/display";
import { projectPatches, type TodayView } from "@/lib/judging/snapshots/team";
import { openSponsorSession } from "@/lib/judging/sponsor-session";

import { testDatabase } from "./harness";

const db = await testDatabase("live");
const eventNow = async () => (await getActiveEvent(db))!;
let now = onDay("07:45");
/** The last look, reused until something other than a checked command runs. */
let known: Map<string, Seen> | null = null;
const clock = async (at: Date) => {
  known = null;
  await setClock(db, (now = at));
};

type Who = Partial<SessionFacts>;
const facts = (who: Who): SessionFacts => ({ userId: null, googleSubject: null, googleEmail: null, sponsorToken: null, ...who });
const user = (userId: string): Who => ({ userId });
const screens: { label: string; name: string; who: Who; params: string }[] = [];
const watch = (label: string, who: Who, ...names: string[]) =>
  names.forEach((full) => {
    const [name, params = ""] = full.split("?");
    screens.push({ label: `${label} ${full}`, name, who, params });
  });

type Seen = { text: string; topics: Topic[] | null; stamp: string | null };

/** Every screen as its owner sees it now, with what its poll would check. */
async function look(): Promise<Map<string, Seen>> {
  const event = await eventNow();
  const read = async ({ name, who: session, params }: (typeof screens)[number]): Promise<Seen> => {
    const who = name === "display" ? null : await resolvePrincipal(db, event, facts(session));
    const search = new URLSearchParams(params);
    const room = who ? null : (await displayRoom(db, event.id, params))!;
    const topics = who ? await topicsFor(name, { reader: db, who, params: search }) : (["event", "display", `room:${room!.id}`] as Topic[]);
    const { versions } = await readVersions(db, event, topics ?? []);
    const stamp = topics && stampOf({ name, params, who, event, now, topics, versions });
    const text = await (who
      ? findView(name)!({ reader: db, event, who, now, params: search })
      : displayView(db, event, room!, now)
    ).then(JSON.stringify, (error: Error) => `refused: ${error.message}`);
    return { text, topics, stamp };
  };
  const seen = await Promise.all(screens.map(read));
  return new Map(screens.map((s, i) => [s.label, seen[i]]));
}

const ran = new Set<string>();
const missed: string[] = [];

/** Runs a command, then checks that every screen it changed was told. */
async function run(by: Who | string, name: CommandName, input: unknown): Promise<any> {
  const event = await eventNow();
  const before = known ?? (await look());
  let told = new Map<Topic, number>();
  const who = await resolvePrincipal(db, event, facts(typeof by === "string" ? user(by) : by));
  const result = await runCommand(db, event, who, name, commands[name], crypto.randomUUID(), input, (t) => (told = t));
  ran.add(name);
  known = await look();
  for (const [label, after] of known) {
    const was = before.get(label)!;
    if (!was.topics || was.text === after.text) continue;
    if (!was.topics.some((t) => told.has(t))) missed.push(`${name} changed "${label}" without telling it`);
    if (was.stamp === after.stamp) missed.push(`${name} changed "${label}" but its poll would say nothing changed`);
  }
  if (commands[name].lock === "schedule") {
    const ids = [...told.keys()].flatMap((topic) =>
      topic.startsWith("project:") ? [topic.slice("project:".length)] : [],
    );
    if (ids.length) {
      const patches = await projectPatches(db, event, ids, now);
      for (const screen of screens) {
        if (screen.name !== "today") continue;
        const was = before.get(screen.label)!;
        const after = known.get(screen.label)!;
        if (was.text.startsWith("refused") || after.text.startsWith("refused")) continue;
        const prev = JSON.parse(was.text) as TodayView;
        const id = prev.project?.id;
        if (!id || !told.has(`project:${id}`)) continue;
        const patch = patches.get(id);
        if (!patch) {
          missed.push(`${name} told "${screen.label}" without a patch`);
          continue;
        }
        if (JSON.stringify(patchToday(prev, patch)) !== after.text)
          missed.push(`${name} patch for "${screen.label}" did not match Today`);
      }
    }
  }
  return result;
}

const visits = (projectId?: string) =>
  db.select().from(judgingVisits).where(projectId ? eq(judgingVisits.projectId, projectId) : undefined).orderBy(judgingVisits.startAt);
const booked = async (stationId: string) =>
  (await visits()).filter((v) => v.stationId === stationId && v.status === "booked");
const revision = async () => (await getScheduleState(db, "rehearsal")).revision;
const A = "pair-my350-a";
const B = "pair-my360-a";

before(async () => {
  await seedRehearsal(db, { teams: 12, pairs: [1, 1], drafts: 1 });
  await db.insert(users).values({ id: "solo", name: "Solo", email: "solo@rehearsal.test", role: "hacker", emailVerified: new Date() });
  await setClock(db, now);
  const sponsor = async (id: string, name: string) =>
    ({ sponsorToken: (await openSponsorSession(db, "rehearsal", id, { sponsorId: id, code: rehearsalCode(name) })).token });
  watch("lead", user("lead"), "ops", "setup", "results", `volunteer?station=${A}`);
  for (const id of ["judge01", "judge02", "judge03"]) watch(id, user(id), "judge", "picks", "finals");
  for (const id of ["timekeeper01", "timekeeper02"]) watch(id, user(id), "volunteer");
  watch("reviewer01", user("reviewer01"), "sponsor?as=reviewer");
  watch("photon", await sponsor("sponsor-photon", "Photon"), "sponsor");
  watch("tencent", await sponsor("sponsor-tencent", "Tencent"), "sponsor");
  for (let n = 1; n <= 9; n++) watch(`team${n}`, user(`team00${n}a`), "today", "team");
  for (const id of ["team001b", "newhacker1", "newhacker2", "solo"]) watch(id, user(id), "today", "team");
  watch("hall", {}, "display?my350", "display?my360");
});

test("an unchanged poll stops before the screen is built, and a tag is one person's", async () => {
  const event = await eventNow();
  let built = 0;
  const poll = async (userId: string, tag = "") => {
    const who = await resolvePrincipal(db, event, facts(user(userId)));
    const req = new Request("http://localhost/", { headers: tag ? { "If-None-Match": tag } : {} });
    const topics = await topicsFor("today", { reader: db, who, params: new URLSearchParams() });
    const build = async () => ({ built: ++built });
    const res = await serveView(req, db, event, { name: "today", params: "", who, topics, build });
    return { status: res.status, tag: res.headers.get("ETag")! };
  };
  const first = await poll("team001a");
  assert.deepEqual(await poll("team001a", first.tag), { status: 304, tag: first.tag });
  assert.equal(built, 1);
  assert.equal((await poll("team002a", first.tag)).status, 200);
  await act(db, "team001a", "member.promo", { consent: true });
  assert.equal((await poll("team001a", first.tag)).status, 200);
  assert.equal(built, 3);
});

test("every command tells each screen it changes", async () => {
  // Morning: teams finish their entries.
  await run("newhacker1", "project.create", { withTeam: true });
  const draft = {
    name: "Kettle Log", summary: "Tracks supplies.", writeUp: "How we built it.", demoUrl: "https://kettle.example.com",
    repoUrl: "https://github.com/hc-rehearsal/kettle-log", videoUrl: "", aiDisclosure: "None",
    contact: { name: "Jules", email: "jules@example.com", phone: "416 555 0100" },
    trackIds: ["track-photon"], answers: { "track-photon": { how: "For the live list." } },
  };
  await run("newhacker1", "project.save", { patch: draft });
  await run("newhacker1", "project.invite", { email: "solo@rehearsal.test" });
  const [invite] = await db.select().from(judgingMembers).where(eq(judgingMembers.email, "solo@rehearsal.test"));
  await run("newhacker1", "project.save", { patch: { name: "Kettle Log 2" } });
  await run("solo", "project.join", { memberId: invite.id });
  await run("newhacker1", "project.remove", { memberId: invite.id });
  await run("newhacker1", "member.promo", { consent: true });
  await run("newhacker1", "project.submit", { draftRevision: 2, confirmed: true });

  // Organizers set up.
  await run("lead", "event.times", { times: { finalistsDueAt: onDay("14:05") }, finalsRoom: "Theatre" });
  await run("lead", "rule.save", { key: "ballots", value: { points: [3, 2, 1], ties: "Lead decides" } });
  await run("lead", "rule.approve", { key: "ballots", version: 1 });
  const { staffId } = await run("lead", "staff.add", { kind: "judge", name: "Ada", email: "ada@example.com", stationId: B });
  await run("lead", "staff.checkIn", { staffId, here: true });
  await run("lead", "staff.assign", { staffId, stationId: null });
  await run("lead", "pairs.apply", {});
  await run("lead", "staff.revoke", { staffId });
  for (const [i, stationId] of [A, A, B, B].entries())
    await run("lead", "staff.assign", { staffId: `judge:judge0${i + 1}`, stationId });
  await run("lead", "conflict.set", { staffId: "judge:judge03", projectId: "project-001", on: true, reason: "Knows them" });
  await run("lead", "room.save", { roomId: null, name: "Overflow", kind: "sponsor" });
  await run("lead", "room.save", { roomId: "room-sponsors", name: "Sponsor floor", kind: "sponsor" });
  await run("lead", "station.add", { roomId: "room-sponsors", kind: "sponsor", sponsorId: "sponsor-photon" });
  await run("lead", "station.window", { stationId: A, opensAt: onDay("10:00"), closesAt: null });
  await run("lead", "break.add", { stationId: null, label: "Lunch", startAt: onDay("12:00"), endAt: onDay("12:20") });
  const [lunch] = await db.select().from(judgingBlocks).where(eq(judgingBlocks.label, "Lunch"));
  await run("lead", "break.remove", { breakId: lunch.id });
  await run("lead", "travel.set", { fromRoomId: "room-my350", toRoomId: "room-my360", seconds: 100 });
  const { sponsorId } = await run("lead", "sponsor.add", { name: "Acme" });
  await run("lead", "track.save", {
    trackId: "track-photon", sponsorId: "sponsor-photon", name: "Photon prize", prize: "Keyboards", criteria: "Real use.",
    questions: [{ id: "how", label: "How?", required: true }], visitSeconds: 300, judgedBy: "sponsor", rubric: [], confirmBy: null, active: true,
  });
  const made = await run("lead", "code.create", { sponsorId, representative: "Jo", hours: 24 });
  const [code] = await db.select().from(judgingSponsorCodes).where(eq(judgingSponsorCodes.sponsorId, sponsorId));
  const { token } = await openSponsorSession(db, "rehearsal", "acme", { sponsorId, code: made.code });
  watch("acme", { sponsorToken: token }, "sponsor");
  known = null;
  await run("lead", "code.revoke", { codeId: code.id });
  await run("lead", "project.settings", { projectId: "project-002", publicLabel: "Team Two" });

  // The schedule goes out and gets rearranged.
  await clock(onDay("09:40"));
  await run("team001a", "project.demoFix", { note: "Restarted the server", url: "" });
  await run("lead", "schedule.publish", { startAt: onDay("10:00"), revision: await revision() });
  await run({ sponsorToken: screens.find((s) => s.label === "photon sponsor")!.who.sponsorToken }, "sponsor.rate", { trackId: "track-photon", projectId: "project-001", rating: 7, note: "Nice", shortlisted: true });
  const swap = await booked(A);
  await run("lead", "visit.swap", { visitId: swap[1].id, withId: swap[2].id, revision: await revision() });
  const last = (await booked(B)).at(-1)!;
  await run("lead", "visit.move", { visitId: last.id, stationId: B, startAt: onDay("11:30"), revision: await revision() });
  await run("lead", "visit.next", { visitId: last.id });
  await run("lead", "visit.cancel", { visitId: last.id, reason: "Try a refill" });
  await run("lead", "schedule.fill", {});
  await run("lead", "sponsor.book", { trackId: "track-photon", projectIds: ["project-001", "project-003"] });
  await run("lead", "project.settings", { projectId: (await booked(B))[0].projectId, publicLabel: "Shown in the hall" });
  await run("lead", "lane.delay", { stationId: B, minutes: 2, reason: "Projector" });
  await run("lead", "lane.close", { stationId: B, reason: "Power cut" });
  await run("lead", "lane.open", { stationId: B });
  // Closing moved every team away, so book the room again.
  await run("lead", "schedule.publish", { startAt: onDay("10:00"), revision: await revision() });
  await run("organizer", "project.withdraw", { projectId: "project-012", reason: "Went home" });

  // One demo from start to end, then one that never happens.
  const [first, second] = await booked(A);
  const team = async (projectId: string) => {
    const members = await db.select().from(judgingMembers).where(eq(judgingMembers.projectId, projectId));
    return members.find((m) => m.userId)!.userId!;
  };
  await clock(first.startAt);
  await run(await team(first.projectId), "team.here", { visitId: first.id });
  await run("timekeeper01", "visit.checkIn", { visitId: second.id });
  await run("timekeeper01", "visit.start", { visitId: first.id });
  await run("timekeeper01", "visit.extend", { visitId: first.id, seconds: 30 });
  await run("judge01", "judge.confirmName", { name: "Judge One" });
  const card = { projectId: first.projectId, rubric: "general", scores: { overall: 8 }, strength: "Good demo", suggestion: "Slow down", privateNote: "" };
  await run("judge01", "score.save", { ...card, baseRevision: 0, submit: true });
  await run(await team(first.projectId), "team.done", { visitId: first.id });
  await run("timekeeper01", "visit.finish", { visitId: first.id });
  await run("lead", "score.paper", { ...card, staffId: "judge:judge02", paperSheet: "12", reason: "Dead laptop" });
  await run(await team(second.projectId), "issue.report", { visitId: second.id, kind: "help", note: "Lost" });
  const [next] = await booked(A);
  await clock(new Date(next.startAt.getTime() + 5 * 60_000));
  await run("timekeeper01", "visit.noShow", { visitId: next.id, note: "Not here" });
  const [issue] = await db.select().from(judgingIssues).where(and(eq(judgingIssues.visitId, next.id), eq(judgingIssues.kind, "no_show")));
  await run("lead", "issue.resolve", { issueId: issue.id, disposition: "rebooked", note: "Stuck in the elevator" });
  await playUntil(db, onDay("13:15"));
  await clock(onDay("13:20"));
  await run("lead", "score.excuse", { visitId: second.id, staffId: "judge:judge02", reason: "Stepped out" });

  // Sponsors decide. Tencent's own confirmation is recorded for it.
  const photon = screens.find((s) => s.label === "photon sponsor")!.who;
  // The day is over, so this booking can only wait.
  await run("lead", "sponsor.book", { trackId: "track-photon", projectIds: ["project-005"] });
  const [waiting] = await db.select().from(judgingRequests).where(eq(judgingRequests.status, "waiting"));
  await run("lead", "request.close", { requestId: waiting.id, reason: "No time left" });
  const decision = { ranking: ["project-001"], prize: "Keyboards", delivery: "At the booth", confirm: true };
  await run(photon, "sponsor.decide", { ...decision, trackId: "track-photon" });
  await run("reviewer01", "sponsor.decide", { ...decision, trackId: "track-workbuddy" });
  await run("lead", "partner.confirm", { trackId: "track-workbuddy", reference: "Email, Jan 10" });
  await run("lead", "track.release", { trackId: "track-workbuddy" });
  await run("lead", "decision.reopen", { trackId: "track-photon", reason: "Wrong team" });

  // Each room picks two, the pairs vote, and results go out.
  const { selected: _s, ...room } = (await roomPicks(db, "rehearsal")).find((r) => r.id === "room-my350")!;
  const projectIds = room.options.slice(0, 2);
  await run("judge01", "pick.select", { roomId: room.id, projectIds, revision: room.revision });
  await run("judge01", "pick.submit", { roomId: room.id, projectIds, revision: room.revision + 1 });
  await playPicks(db);
  known = null;
  const confirm = async () => {
    const lineup = (await roomPicks(db, "rehearsal")).flatMap((r) => r.selected);
    await run("lead", "finalists.confirm", { projectIds: lineup, missingScores: (await missingScores(db, "rehearsal")).length });
  };
  await confirm();
  await run("lead", "finalists.reopen", { reason: "Recheck choices" });
  await playPicks(db);
  known = null;
  await confirm();
  await run("lead", "finalists.release", {});
  const [a, b, c] = (await finalistsOf(db, "rehearsal")).map((f) => f.projectId);
  await run("judge01", "ballot.submit", { stationId: A, ranking: [a, b, c], baseRevision: 0 });
  await run("lead", "ballot.excuse", { stationId: B, reason: "Both judges left" });
  // They came back after all, and their ballot ties the top two.
  const [excused] = await db.select().from(judgingBallots).where(eq(judgingBallots.stationId, B));
  await run("judge03", "ballot.submit", { stationId: B, ranking: [b, a, c], baseRevision: excused.revision });
  const { ties } = await finalTally(db, "rehearsal", await loadRules(db, "rehearsal"));
  for (const tie of ties) await run("lead", "tie.break", { order: tie, reason: "Panel discussion" });
  await run("lead", "placements.release", {});
  await run("lead", "feedback.release", {});

  assert.deepEqual(missed, []);
  // A new command belongs in this test.
  assert.deepEqual(Object.keys(commands).filter((name) => !ran.has(name)), []);
});
