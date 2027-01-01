import { and, count, eq, isNotNull, isNull, sql } from "drizzle-orm";
import { z } from "zod";

import {
  judgingDemoFixes,
  judgingEntries,
  judgingFinalists,
  judgingMembers,
  judgingProjects,
  judgingSponsors,
  judgingSubmissions,
  judgingTracks,
  teamMembers,
  teams,
  users,
} from "@/lib/db/schema";

import { command, databaseNow, type Ctx } from "../command";
import { forbidden, JudgingError, missing, stale } from "../errors";
import { checkRepo, type RepoCheck } from "../github";
import { requireOrganizer, requireProject, type Principal } from "../principal";
import { requireRule } from "../rules";
import { draftProblems, isSafeUrl, LIMITS } from "../submission";
import { formatTime } from "../time";
import { EMPTY_DRAFT, type DraftFields } from "../types";
import { changeVisit, loadCtxWorld, setRequest } from "../world";

const id = z.string().min(1).max(64);
const text = (max: number) => z.string().max(max * 2);
export const MAX_MEMBERS = 4;

const patch = z
  .object({
    name: text(LIMITS.name),
    summary: text(LIMITS.summary),
    writeUp: text(LIMITS.writeUp),
    demoUrl: text(LIMITS.url),
    devpostUrl: text(LIMITS.url),
    repoUrl: text(LIMITS.url),
    videoUrl: text(LIMITS.url),
    aiDisclosure: text(LIMITS.aiDisclosure),
    contact: z
      .object({ name: text(120), email: text(200), phone: text(40) })
      .partial(),
    trackIds: z.array(id).max(20),
    answers: z.record(id, z.record(z.string().max(64), text(LIMITS.answer))),
  })
  .partial()
  .strict();

const signedIn = (who: Principal) => {
  if (!who.user) throw forbidden("Sign in first.");
};
const hacker = (who: Principal) => {
  signedIn(who);
  if (who.user!.role !== "hacker")
    throw forbidden("Projects are for confirmed hackers.");
};

/** Locks the project first, then reads the clock, so a late write stays late. */
async function lockProject(ctx: Ctx, projectId: string) {
  const [project] = await ctx.tx
    .select()
    .from(judgingProjects)
    .where(
      and(
        eq(judgingProjects.id, projectId),
        eq(judgingProjects.eventId, ctx.event.id),
      ),
    )
    .for("update");
  if (!project) throw missing();
  return { project, now: await databaseNow(ctx.tx, ctx.event) };
}

function requireOpen(ctx: Ctx, now: Date) {
  if (now < ctx.event.submissionOpensAt)
    throw new JudgingError(
      `Submissions open at ${formatTime(ctx.event.submissionOpensAt)}.`,
      409,
    );
  if (now >= ctx.event.submissionCutoffAt)
    throw new JudgingError(
      `Submissions closed at ${formatTime(ctx.event.submissionCutoffAt)}.`,
      409,
      { closed: true },
    );
}

async function requireMember(ctx: Ctx, projectId: string) {
  // Re-read under the lock: a teammate may have been removed since sign-in.
  const [member] = await ctx.tx
    .select()
    .from(judgingMembers)
    .where(
      and(
        eq(judgingMembers.projectId, projectId),
        eq(judgingMembers.userId, ctx.who.user!.id),
        isNotNull(judgingMembers.joinedAt),
        isNull(judgingMembers.removedAt),
      ),
    );
  if (!member) throw forbidden("You aren't on this project.");
  return member;
}

const roster = (ctx: Ctx, projectId: string) =>
  ctx.tx
    .select()
    .from(judgingMembers)
    .where(
      and(
        eq(judgingMembers.projectId, projectId),
        isNull(judgingMembers.removedAt),
      ),
    )
    .orderBy(judgingMembers.createdAt, judgingMembers.name);

export const projectCommands = {
  /** Starts a project, bringing in the application team when there is one. */
  "project.create": command({
    input: z.object({ withTeam: z.boolean() }),
    allow: hacker,
    async run(ctx, input) {
      requireOpen(ctx, ctx.now);
      const me = ctx.who.user!;
      // Serializes numbering, and stops teammates creating two projects at once.
      await ctx.tx.execute(
        sql`SELECT pg_advisory_xact_lock(hashtext(${`judging-project:${ctx.event.id}`}))`,
      );
      const taken = new Set(
        (
          await ctx.tx
            .select({ userId: judgingMembers.userId })
            .from(judgingMembers)
            .where(
              and(
                eq(judgingMembers.eventId, ctx.event.id),
                isNotNull(judgingMembers.joinedAt),
                isNull(judgingMembers.removedAt),
              ),
            )
        ).map((m) => m.userId),
      );
      if (taken.has(me.id))
        throw new JudgingError("You're already on a project.", 409);

      const [mine] = await ctx.tx
        .select({ id: teams.id, name: teams.name })
        .from(teamMembers)
        .innerJoin(teams, eq(teams.id, teamMembers.teamId))
        .where(eq(teamMembers.userId, me.id));
      const people =
        input.withTeam && mine
          ? (
              await ctx.tx
                .select({ id: users.id, name: users.name, email: users.email, role: users.role })
                .from(teamMembers)
                .innerJoin(users, eq(users.id, teamMembers.userId))
                .where(eq(teamMembers.teamId, mine.id))
            ).filter((p) => p.role === "hacker" && !taken.has(p.id))
          : [{ id: me.id, name: me.name, email: me.email }];

      const [{ next }] = await ctx.tx
        .select({ next: sql<number>`coalesce(max(${judgingProjects.number}), 0) + 1` })
        .from(judgingProjects)
        .where(eq(judgingProjects.eventId, ctx.event.id));
      const [project] = await ctx.tx
        .insert(judgingProjects)
        .values({
          eventId: ctx.event.id,
          number: Number(next),
          sourceTeamId: input.withTeam ? (mine?.id ?? null) : null,
          draft: {
            ...EMPTY_DRAFT,
            contact: { name: me.name, email: me.email, phone: "" },
          },
        })
        .returning();
      await ctx.tx.insert(judgingMembers).values(
        people.map((p) => ({
          eventId: ctx.event.id,
          projectId: project.id,
          userId: p.id,
          name: p.name,
          email: p.email.toLowerCase(),
          joinedAt: ctx.now,
        })),
      );
      ctx.touch(...people.map((p) => `person:${p.email.toLowerCase()}` as const));
      return { projectId: project.id };
    },
  }),

  /** Merges only the fields sent, so teammates can type in different boxes. */
  "project.save": command({
    input: z.object({ patch }),
    allow: requireProject,
    quiet: true,
    detail: ({ patch }) => ({ fields: Object.keys(patch) }),
    async run(ctx, input) {
      const { projectId } = requireProject(ctx.who);
      const { project, now } = await lockProject(ctx, projectId);
      await requireMember(ctx, projectId);
      requireOpen(ctx, now);
      const { patch } = input;
      const old = project.draft;
      const answers = { ...old.answers };
      for (const [trackId, given] of Object.entries(patch.answers ?? {}))
        answers[trackId] = { ...answers[trackId], ...given };
      const draft: DraftFields = {
        ...old,
        ...patch,
        contact: { ...old.contact, ...patch.contact },
        answers,
      };
      const [row] = await ctx.tx
        .update(judgingProjects)
        .set({
          draft,
          draftRevision: project.draftRevision + 1,
          updatedAt: now,
        })
        .where(eq(judgingProjects.id, projectId))
        .returning({ draftRevision: judgingProjects.draftRevision });
      ctx.touch(`project:${projectId}`);
      if (draft.name !== old.name) {
        // An invite shows the project's name.
        const invited = await ctx.tx
          .select({ email: judgingMembers.email })
          .from(judgingMembers)
          .where(
            and(
              eq(judgingMembers.projectId, projectId),
              isNull(judgingMembers.joinedAt),
              isNull(judgingMembers.removedAt),
            ),
          );
        ctx.touch(...invited.map((m) => `person:${m.email}` as const));
      }
      return row;
    },
  }),

  "project.submit": command<
    { draftRevision: number; confirmed: true },
    { url: string; check: RepoCheck }
  >({
    input: z.object({
      draftRevision: z.number().int(),
      confirmed: z.literal(true, {
        errorMap: () => ({ message: "Confirm the team and entries first." }),
      }),
    }),
    allow: requireProject,
    async prepare(_input, reader, who) {
      const [project] = await reader
        .select({ draft: judgingProjects.draft })
        .from(judgingProjects)
        .where(eq(judgingProjects.id, requireProject(who).projectId));
      const url = project?.draft.repoUrl ?? "";
      return { url, check: await checkRepo(url) };
    },
    async run(ctx, input, repo) {
      const { projectId } = requireProject(ctx.who);
      return submit(ctx, projectId, input.draftRevision, repo);
    },
  }),

  "project.invite": command({
    input: z.object({ email: z.string().trim().toLowerCase().email("Enter an email.") }),
    allow: requireProject,
    quiet: true,
    async run(ctx, input) {
      const { projectId } = requireProject(ctx.who);
      const { now } = await lockProject(ctx, projectId);
      await requireMember(ctx, projectId);
      requireOpen(ctx, now);
      const current = await roster(ctx, projectId);
      if (current.some((m) => m.email === input.email))
        throw new JudgingError("They're already on the list.", 409);
      if (current.length >= MAX_MEMBERS)
        throw new JudgingError(`Teams have at most ${MAX_MEMBERS} people.`, 409);
      // The invite reads the same whether or not the account exists.
      await ctx.tx.insert(judgingMembers).values({
        eventId: ctx.event.id,
        projectId,
        name: input.email,
        email: input.email,
      });
      ctx.touch(`project:${projectId}`, `person:${input.email}`);
    },
  }),

  "project.join": command({
    input: z.object({ memberId: id }),
    allow: hacker,
    quiet: true,
    async run(ctx, input) {
      const me = ctx.who.user!;
      const [invite] = await ctx.tx
        .select()
        .from(judgingMembers)
        .where(
          and(
            eq(judgingMembers.id, input.memberId),
            eq(judgingMembers.eventId, ctx.event.id),
            eq(judgingMembers.email, me.email),
            isNull(judgingMembers.joinedAt),
            isNull(judgingMembers.removedAt),
          ),
        );
      if (!invite) throw missing("That invite is no longer open.");
      const { now } = await lockProject(ctx, invite.projectId);
      requireOpen(ctx, now);
      if (me.projectId)
        throw new JudgingError("Leave your current project first.", 409);
      await ctx.tx
        .update(judgingMembers)
        .set({ userId: me.id, name: me.name, joinedAt: now })
        .where(eq(judgingMembers.id, invite.id));
      ctx.touch(`project:${invite.projectId}`, `person:${me.email}`);
    },
  }),

  /** Removes someone, or yourself. The official roster freezes at the cutoff. */
  "project.remove": command({
    input: z.object({ memberId: id }),
    allow: requireProject,
    quiet: true,
    async run(ctx, input) {
      const { projectId } = requireProject(ctx.who);
      const { project, now } = await lockProject(ctx, projectId);
      await requireMember(ctx, projectId);
      requireOpen(ctx, now);
      const current = await roster(ctx, projectId);
      const target = current.find((m) => m.id === input.memberId);
      if (!target) throw missing();
      const joined = current.filter((m) => m.joinedAt);
      if (target.joinedAt && joined.length === 1 && project.status === "submitted")
        throw new JudgingError(
          "You're the last person on a submitted project. Ask an organizer to withdraw it.",
          409,
        );
      await ctx.tx
        .update(judgingMembers)
        .set({ removedAt: now })
        .where(eq(judgingMembers.id, target.id));
      ctx.touch(`project:${projectId}`, `person:${target.email}`);
    },
  }),

  /** Never read by scoring, eligibility or placement code. */
  "member.promo": command({
    input: z.object({ consent: z.boolean() }),
    allow: requireProject,
    quiet: true,
    async run(ctx, input) {
      const { projectId, user } = requireProject(ctx.who);
      await ctx.tx
        .update(judgingMembers)
        .set({ promoConsent: input.consent })
        .where(
          and(
            eq(judgingMembers.projectId, projectId),
            eq(judgingMembers.userId, user.id),
            isNull(judgingMembers.removedAt),
          ),
        );
      ctx.touch(`project:${projectId}`);
    },
  }),

  /** Sits beside the frozen submission. It never edits it. */
  "project.demoFix": command({
    input: z.object({
      note: z.string().trim().min(3, "Say what you fixed.").max(500),
      url: z
        .string()
        .trim()
        .max(500)
        .refine((v) => !v || isSafeUrl(v), "Add a full link, starting with https://"),
    }),
    allow: requireProject,
    quiet: true,
    async run(ctx, input) {
      const { projectId } = requireProject(ctx.who);
      const { project, now } = await lockProject(ctx, projectId);
      await requireMember(ctx, projectId);
      if (project.status !== "submitted")
        throw new JudgingError("Only submitted projects can log a fix.", 409);
      if (now < ctx.event.submissionCutoffAt)
        throw new JudgingError("Submissions are still open. Edit and resubmit instead.", 409);
      if (!requireRule(ctx.rules, "demoFixes", ctx.rehearsal).allowed)
        throw new JudgingError("Demo fixes are closed.", 409);
      const [{ total }] = await ctx.tx
        .select({ total: count() })
        .from(judgingDemoFixes)
        .where(eq(judgingDemoFixes.projectId, projectId));
      if (total >= 5) throw new JudgingError("You've logged five fixes already.", 409);
      await ctx.tx.insert(judgingDemoFixes).values({
        eventId: ctx.event.id,
        projectId,
        note: input.note,
        url: input.url,
        createdBy: ctx.actor.name,
        createdAt: now,
      });
      ctx.touch(`project:${projectId}`);
    },
  }),

  /** Takes a team out of judging. What they submitted stays on record. */
  "project.withdraw": command({
    input: z.object({
      projectId: id,
      reason: z.string().trim().min(3, "Add a short reason.").max(300),
    }),
    allow: requireOrganizer,
    lock: "schedule",
    async run(ctx, input) {
      const loaded = await loadCtxWorld(ctx);
      const { project } = await lockProject(ctx, input.projectId);
      if (project.status === "withdrawn")
        throw new JudgingError("Already withdrawn.", 409);
      const [seat] = await ctx.tx
        .select({ seat: judgingFinalists.seat })
        .from(judgingFinalists)
        .where(eq(judgingFinalists.projectId, project.id));
      if (seat) throw new JudgingError("Reopen the finalists first.", 409);
      const mine = [...loaded.rows.values()].filter((v) => v.projectId === project.id);
      if (mine.some((v) => v.status === "live"))
        throw new JudgingError("Wait for their live demo to finish.", 409);
      for (const row of mine)
        if (row.status === "booked" || row.status === "held") {
          await changeVisit(ctx, loaded, row, { status: "cancelled" }, input.reason);
          await setRequest(ctx, row.id, "closed", input.reason);
        }
      await ctx.tx
        .update(judgingProjects)
        .set({ status: "withdrawn", updatedAt: ctx.now })
        .where(eq(judgingProjects.id, project.id));
      ctx.touch("crew", `project:${project.id}`);
    },
  }),

  "project.settings": command({
    input: z.object({
      projectId: id,
      extraTravelSeconds: z.number().int().min(0).max(1800).optional(),
      publicLabel: z.string().trim().max(80).nullable().optional(),
    }),
    allow: requireOrganizer,
    async run(ctx, { projectId, ...set }) {
      const { project } = await lockProject(ctx, projectId);
      await ctx.tx
        .update(judgingProjects)
        .set({ ...set, updatedAt: ctx.now })
        .where(eq(judgingProjects.id, projectId));
      ctx.touch("crew");
      // Room screens show the label, and shouldn't hear about anything else.
      if (set.publicLabel !== undefined && (set.publicLabel || null) !== (project.publicLabel || null))
        ctx.touch("display");
    },
  }),
};

async function submit(
  ctx: Ctx,
  projectId: string,
  draftRevision: number,
  repo: { url: string; check: RepoCheck },
) {
  const { project, now } = await lockProject(ctx, projectId);
  await requireMember(ctx, projectId);
  requireOpen(ctx, now);
  if (project.status === "withdrawn")
    throw new JudgingError("This project was withdrawn.", 409);
  if (project.draftRevision !== draftRevision || project.draft.repoUrl !== repo.url)
    throw stale("A teammate just changed the draft. Check it, then submit.", {
      draftRevision: project.draftRevision,
    });
  const tracks = await ctx.tx
    .select({
      id: judgingTracks.id,
      name: judgingTracks.name,
      questions: judgingTracks.questions,
      sponsor: judgingSponsors.name,
    })
    .from(judgingTracks)
    .innerJoin(judgingSponsors, eq(judgingSponsors.id, judgingTracks.sponsorId))
    .where(
      and(eq(judgingTracks.eventId, ctx.event.id), eq(judgingTracks.active, true)),
    );
  const { draft } = project;
  const bad = draftProblems(draft, tracks);
  if (Object.keys(bad).length)
    throw new JudgingError("Some fields still need attention.", 422, { fields: bad });
  const people = (await roster(ctx, projectId)).filter((m) => m.joinedAt);
  const entered = tracks
    .filter((t) => draft.trackIds.includes(t.id))
    .sort((a, b) => a.id.localeCompare(b.id));
  const payload = {
    ...draft,
    // Answers for tracks they left behind stay in the draft only.
    answers: Object.fromEntries(entered.map((t) => [t.id, draft.answers[t.id] ?? {}])),
    tracks: entered.map(({ id, name, sponsor }) => ({ id, name, sponsor })),
  };
  const members = people
    .map(({ userId, name, email }) => ({ userId, name, email }))
    .sort((a, b) => (a.userId ?? a.email).localeCompare(b.userId ?? b.email));
  // Compare the actual immutable snapshot while holding the project lock.
  if (project.submissionId && project.status === "submitted") {
    const [prior] = await ctx.tx
      .select()
      .from(judgingSubmissions)
      .where(
        and(
          eq(judgingSubmissions.id, project.submissionId),
          sql`${judgingSubmissions.payload} = ${JSON.stringify(payload)}::jsonb`,
          sql`${judgingSubmissions.roster} = ${JSON.stringify(members)}::jsonb`,
        ),
      );
    if (prior)
      return {
        receivedAt: prior.receivedAt.toISOString(),
        revision: prior.revision,
        repoCheck: prior.repoCheck,
      };
  }
  if (repo.check === "missing")
    throw new JudgingError("Some fields still need attention.", 422, {
      fields: { repoUrl: "GitHub shows no public repository with a README here." },
    });

  const [{ last }] = await ctx.tx
    .select({ last: sql<number>`coalesce(max(${judgingSubmissions.revision}), 0)` })
    .from(judgingSubmissions)
    .where(eq(judgingSubmissions.projectId, projectId));
  const [submission] = await ctx.tx
    .insert(judgingSubmissions)
    .values({
      eventId: ctx.event.id,
      projectId,
      revision: Number(last) + 1,
      payload,
      roster: members,
      repoCheck: repo.check,
      submittedBy: ctx.actor.name,
      receivedAt: now,
    })
    .returning();
  await ctx.tx.delete(judgingEntries).where(eq(judgingEntries.projectId, projectId));
  if (entered.length)
    await ctx.tx
      .insert(judgingEntries)
      .values(entered.map((t) => ({ projectId, trackId: t.id })));
  await ctx.tx
    .update(judgingProjects)
    .set({ status: "submitted", submissionId: submission.id, updatedAt: now })
    .where(eq(judgingProjects.id, projectId));
  ctx.touch("crew", `project:${projectId}`);
  // A room screen may already show the name from an earlier submission.
  if (project.submissionId) ctx.touch("display");
  return { receivedAt: now.toISOString(), revision: submission.revision, repoCheck: repo.check };
}
