import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { before, test } from "node:test";
import { eq, sql } from "drizzle-orm";

import {
  judgingEvents,
  judgingMembers,
  judgingProjects,
  judgingStaff,
  judgingSubmissions,
  judgingVisits,
  teams,
  users,
} from "@/lib/db/schema";
import { bootstrapEvent, canBootstrap } from "@/lib/judging/bootstrap";
import { getActiveEvent, resolvePrincipal } from "@/lib/judging/principal";
import { act, publish, setClock } from "@/lib/judging/rehearsal/drive";
import { onDay, seedRehearsal } from "@/lib/judging/rehearsal/seed";
import { teamView } from "@/lib/judging/snapshots/team";

import { refuses, testDatabase } from "./harness";

const db = await testDatabase("projects");

const full = {
  name: "Kettle Log",
  summary: "Tracks shared kitchen supplies.",
  writeUp: "What it does and how we built it.",
  demoUrl: "https://kettle.example.com",
  repoUrl: "https://github.com/hc-rehearsal/kettle-log",
  videoUrl: "",
  aiDisclosure: "None",
  contact: { name: "Jules", email: "jules@example.com", phone: "416 555 0100" },
  trackIds: ["track-photon"],
  answers: { "track-photon": { how: "For the live list." } },
};
async function team(userId: string, at: string): Promise<any> {
  const event = (await getActiveEvent(db))!;
  const who = await resolvePrincipal(db, event, { userId, googleSubject: null, googleEmail: null, sponsorToken: null });
  return teamView({ reader: db, event, who, now: onDay(at), params: new URLSearchParams() });
}
const submit = async (userId: string) =>
  act(db, userId, "project.submit", { draftRevision: (await team(userId, "08:00")).project.draftRevision, confirmed: true });

before(async () => {
  await seedRehearsal(db, { teams: 12, pairs: [2], drafts: 0 });
  await setClock(db, onDay("07:45"));
});

test("a team starts, drafts, fixes what's missing and submits", async () => {
  await act(db, "newhacker1", "project.create", { withTeam: true });
  // The portal teammate came along, and can't start a second project.
  assert.deepEqual((await team("newhacker2", "07:45")).project.members.map((m: any) => m.name), ["Jules Starter", "Ren Starter"]);
  await refuses(act(db, "newhacker2", "project.create", { withTeam: true }), /already on a project/);

  // Half-finished drafts save. Submitting names every gap beside its field.
  await act(db, "newhacker1", "project.save", { patch: { name: "Kettle Log", trackIds: ["track-photon"], demoUrl: "javascript:alert(1)" } });
  const error = await refuses(submit("newhacker1"), /need attention/);
  assert.equal(error.status, 422);
  assert.deepEqual(Object.keys(error.extra.fields).sort(), ["aiDisclosure", "answers.track-photon.how", "contact.phone", "demoUrl", "repoUrl", "summary", "writeUp"]);

  // Two people typing in different boxes both keep their words.
  await Promise.all([
    act(db, "newhacker1", "project.save", { patch: { summary: full.summary } }),
    act(db, "newhacker2", "project.save", { patch: { writeUp: full.writeUp } }),
  ]);
  const { draft } = (await team("newhacker1", "07:45")).project;
  assert.deepEqual([draft.summary, draft.writeUp], [full.summary, full.writeUp]);
  await act(db, "newhacker1", "project.save", { patch: full });
  await refuses(act(db, "newhacker1", "project.submit", { draftRevision: 1, confirmed: true }), /teammate just changed/);
  await refuses(act(db, "newhacker1", "project.submit", { draftRevision: 5, confirmed: false }), /Confirm the team/);
  const [receipt, duplicate] = await Promise.all([submit("newhacker1"), submit("newhacker2")]);
  assert.deepEqual(duplicate, receipt);
  assert.equal(receipt.revision, 1);
});

test("resubmitting before the cutoff adds a revision and never edits the last one", async () => {
  await act(db, "newhacker2", "project.save", { patch: { name: "Kettle Log 2" } });
  assert.equal((await submit("newhacker2")).revision, 2);
  const { project } = await team("newhacker1", "08:00");
  assert.equal(project.submission.payload.name, "Kettle Log 2");
  const rows = await db.select().from(judgingSubmissions).where(eq(judgingSubmissions.projectId, project.id)).orderBy(judgingSubmissions.revision);
  assert.deepEqual(rows.map((r) => r.payload.name), ["Kettle Log", "Kettle Log 2"]);
  await assert.rejects(db.update(judgingSubmissions).set({ submittedBy: "x" }).where(eq(judgingSubmissions.id, rows[0].id)));
  await assert.rejects(db.delete(judgingSubmissions).where(eq(judgingSubmissions.id, rows[0].id)));
});

test("a team can't touch another team's project or read its draft", async () => {
  const mine = (await team("team001a", "08:00")).project;
  await refuses(act(db, "newhacker1", "project.remove", { memberId: mine.members[0].id }), /no longer exists/);
  await refuses(act(db, "newhacker1", "project.join", { memberId: mine.members[0].id }), /no longer open/);
  await refuses(act(db, "judge01", "project.create", { withTeam: false }), /confirmed hackers/);
});

test("an invite joins only the invited address, and removal is immediate", async () => {
  await db.insert(users).values(["solo1", "solo2"].map((id) => ({ id, name: id, email: `${id}@rehearsal.test`, role: "hacker", emailVerified: new Date() })));
  await act(db, "newhacker1", "project.invite", { email: "SOLO1@rehearsal.test" });
  const [invite] = await db.select().from(judgingMembers).where(eq(judgingMembers.email, "solo1@rehearsal.test"));
  assert.equal((await team("solo1", "08:00")).project, null);
  await refuses(act(db, "solo2", "project.join", { memberId: invite.id }), /no longer open/);
  await act(db, "solo1", "project.join", { memberId: invite.id });
  await act(db, "newhacker1", "project.remove", { memberId: invite.id });
  await refuses(act(db, "solo1", "project.save", { patch: { name: "Mine now" } }), /aren't on a project/);
});

test("a save that waits on a lock past the cutoff is refused", async () => {
  const { project } = await team("newhacker1", "08:00");
  await setClock(db, new Date(onDay("08:30").getTime() - 1000));
  let release = () => {};
  const held = new Promise<void>((r) => (release = r));
  const blocker = db.transaction(async (tx) => {
    await tx.execute(sql`SELECT 1 FROM "judgingProject" WHERE id = ${project.id} FOR UPDATE`);
    await held;
  });
  await new Promise((r) => setTimeout(r, 100));
  const late = act(db, "newhacker1", "project.save", { patch: { name: "Too late" } }).then(() => null, (e) => e);
  setTimeout(release, 1300);
  await blocker;
  assert.match((await late)?.message ?? "saved", /closed at 8:30 AM/);
  assert.equal((await team("newhacker1", "08:31")).project.draft.name, "Kettle Log 2");
});

test("after the cutoff the entry is frozen and a demo fix sits beside it", async () => {
  await setClock(db, onDay("08:40"));
  await refuses(submit("newhacker1"), /closed at 8:30 AM/);
  await refuses(act(db, "newhacker1", "project.invite", { email: "late@example.com" }), /closed/);
  await act(db, "newhacker1", "project.demoFix", { note: "Restarted the demo server", url: "" });
  const { project } = await team("newhacker2", "08:41");
  assert.equal(project.fixes.length, 1);
  assert.equal(project.submission.payload.name, "Kettle Log 2");
});

test("deleting the portal team or an account leaves the judging record alone", async () => {
  const { project } = await team("newhacker1", "08:41");
  await db.delete(teams).where(eq(teams.id, "portal-team-new"));
  await db.delete(users).where(eq(users.id, "newhacker2"));
  const [row] = await db.select().from(judgingProjects).where(eq(judgingProjects.id, project.id));
  assert.equal(row.status, "submitted");
  const [submission] = await db.select().from(judgingSubmissions).where(eq(judgingSubmissions.id, row.submissionId!));
  assert.deepEqual(submission.roster.map((r) => r.name), ["Jules Starter", "Ren Starter"]);
});

test("withdrawing a team frees its slots and keeps its record", async () => {
  await setClock(db, onDay("09:35"));
  await publish(db);
  await refuses(act(db, "team003a", "project.withdraw", { projectId: "project-003", reason: "Leaving" }), /Organizers only/);
  await act(db, "organizer", "project.withdraw", { projectId: "project-003", reason: "Went home" });
  const visits = await db.select().from(judgingVisits).where(eq(judgingVisits.projectId, "project-003"));
  assert.deepEqual(visits.map((v) => v.status), ["cancelled"]);
  await refuses(act(db, "team003a", "project.create", { withTeam: false }), /closed/);
});

test("only a portal admin starts an event, once, and its rules begin unapproved", async () => {
  await db.insert(users).values([
    { id: "portal-admin", name: "Kit Admin", email: "kit@example.com", role: "admin", emailVerified: new Date() },
    { id: "admin2", name: "Second", email: "second@example.com", role: "admin", emailVerified: new Date() },
  ]);
  const input = { name: "Hack Canada", day: "2027-03-07", finalsRoom: "MY380" };
  // The rehearsal event has a lead.
  assert.equal(await canBootstrap(db, "portal-admin"), false);
  await refuses(bootstrapEvent(db, "portal-admin", input), /portal admin/);
  await db.update(judgingEvents).set({ active: false });
  await refuses(bootstrapEvent(db, "newhacker1", input), /portal admin/);
  const results = await Promise.allSettled([bootstrapEvent(db, "portal-admin", input), bootstrapEvent(db, "admin2", input)]);
  assert.deepEqual(results.map((r) => r.status).sort(), ["fulfilled", "rejected"]);
  const event = (await getActiveEvent(db))!;
  assert.equal(event.isRehearsal, false);
  // March 7 is a week before the clocks change, so Toronto is UTC-5.
  assert.equal(event.judgingStartAt.toISOString(), "2027-03-07T15:00:00.000Z");
  const [lead] = await db.select().from(judgingStaff).where(eq(judgingStaff.eventId, event.id));
  const who = await resolvePrincipal(db, event, { userId: lead.userId, googleSubject: null, googleEmail: null, sponsorToken: null });
  assert.equal(who.staff[0].kind, "lead");
  await refuses(act(db, lead.userId!, "schedule.publish", { startAt: null, revision: 0 }, randomUUID()), /needs a lead's approval/);
});

test("a completed operation skips external preparation and still checks permissions", async () => {
  const { runCommand } = await import("@/lib/judging/command");
  const { commands } = await import("@/lib/judging/commands");
  const event = (await getActiveEvent(db))!;
  const who = await resolvePrincipal(db, event, {
    userId: "newhacker1",
    googleSubject: null,
    googleEmail: null,
    sponsorToken: null,
  });
  const op = randomUUID();
  let checks = 0;
  let allowed = true;
  const definition = {
    ...commands["project.submit"],
    allow: () => {
      if (!allowed) throw new Error("Access revoked");
    },
    prepare: async () => {
      checks++;
    },
    run: async () => ({ receipt: "first" }),
  };
  const send = (draftRevision: number) =>
    runCommand(db, event, who, "project.submit", definition, op, {
      draftRevision,
      confirmed: true,
    });
  assert.deepEqual(await send(1), await send(1));
  await assert.rejects(send(2), /already used/);
  allowed = false;
  await assert.rejects(send(1), /revoked/);
  assert.equal(checks, 1);
});
