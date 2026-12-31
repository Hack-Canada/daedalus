import { and, eq, isNotNull, isNull, or } from "drizzle-orm";

import type { db as Database } from "@/lib/db";
import {
  judgingEvents,
  judgingMembers,
  judgingScheduleState,
  judgingSponsorCodes,
  judgingSponsorSessions,
  judgingStaff,
  users,
} from "@/lib/db/schema";

import { forbidden } from "./errors";
import { rehearsalEnabled } from "./guard";
import { hashSecret } from "./secrets";

export type Db = typeof Database;
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
export type Reader = Db | Tx;
export type JudgingEvent = typeof judgingEvents.$inferSelect;
export type StaffRow = typeof judgingStaff.$inferSelect;

export type Principal = {
  eventId: string;
  user: {
    id: string;
    name: string;
    email: string;
    role: string;
    projectId: string | null;
  } | null;
  /** Current grants. Judge and reviewer rows only appear on a Google session. */
  staff: StaffRow[];
  /** A judge grant exists for this account but this session cannot use it. */
  needsGoogle: boolean;
  sponsor: { codeId: string; sponsorId: string; representative: string } | null;
};

export type SessionFacts = {
  userId: string | null;
  googleSubject: string | null;
  googleEmail: string | null;
  sponsorToken: string | null;
};

export async function getActiveEvent(reader: Reader) {
  const [event] = await reader
    .select()
    .from(judgingEvents)
    .where(eq(judgingEvents.active, true))
    .limit(1);
  // Outside a local rehearsal, a rehearsal event might as well not exist.
  if (event?.isRehearsal && !rehearsalEnabled()) return null;
  return event ?? null;
}

export function isRehearsal(event: JudgingEvent) {
  return event.isRehearsal && rehearsalEnabled();
}

const GOOGLE_ONLY = new Set(["judge", "reviewer"]);

/**
 * Who this request is, from the session and current grants. Nothing the client
 * names (project, pair, track) takes part. Errors propagate, so a database
 * failure refuses instead of guessing.
 */
export async function resolvePrincipal(
  reader: Reader,
  event: JudgingEvent,
  session: SessionFacts,
): Promise<Principal> {
  const principal: Principal = {
    eventId: event.id,
    user: null,
    staff: [],
    needsGoogle: false,
    sponsor: null,
  };

  if (session.sponsorToken) {
    const [row] = await reader
      .select({
        codeId: judgingSponsorCodes.id,
        sponsorId: judgingSponsorCodes.sponsorId,
        representative: judgingSponsorCodes.representative,
        codeRevoked: judgingSponsorCodes.revokedAt,
        sessionRevoked: judgingSponsorSessions.revokedAt,
        expiresAt: judgingSponsorSessions.expiresAt,
        eventId: judgingSponsorCodes.eventId,
      })
      .from(judgingSponsorSessions)
      .innerJoin(
        judgingSponsorCodes,
        eq(judgingSponsorCodes.id, judgingSponsorSessions.codeId),
      )
      .where(
        eq(judgingSponsorSessions.tokenHash, hashSecret(session.sponsorToken)),
      );
    if (
      row &&
      row.eventId === event.id &&
      !row.codeRevoked &&
      !row.sessionRevoked &&
      row.expiresAt.getTime() > Date.now()
    )
      principal.sponsor = {
        codeId: row.codeId,
        sponsorId: row.sponsorId,
        representative: row.representative,
      };
  }

  if (!session.userId) return principal;
  const [user] = await reader
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      role: users.role,
      emailVerified: users.emailVerified,
      projectId: judgingMembers.projectId,
    })
    .from(users)
    .leftJoin(
      judgingMembers,
      and(
        eq(judgingMembers.eventId, event.id),
        eq(judgingMembers.userId, users.id),
        isNull(judgingMembers.removedAt),
        // An invite is not membership.
        isNotNull(judgingMembers.joinedAt),
      ),
    )
    .where(eq(users.id, session.userId));
  if (!user) return principal;

  principal.user = {
    id: user.id,
    name: user.name,
    email: user.email.toLowerCase(),
    role: user.role,
    projectId: user.projectId,
  };

  const grants = await reader
    .select()
    .from(judgingStaff)
    .where(
      and(
        eq(judgingStaff.eventId, event.id),
        isNull(judgingStaff.revokedAt),
        or(
          eq(judgingStaff.userId, user.id),
          and(
            isNull(judgingStaff.userId),
            eq(judgingStaff.email, principal.user.email),
          ),
        ),
      ),
    );
  if (!grants.length) return principal;

  const email = principal.user.email;
  const viaGoogle =
    !!session.googleSubject && session.googleEmail?.toLowerCase() === email;
  const bind: { id: string; subject: string | null }[] = [];
  for (const grant of grants) {
    if (grant.email !== email) continue;
    if (GOOGLE_ONLY.has(grant.kind)) {
      const seeded =
        isRehearsal(event) && !!grant.googleSubject?.startsWith("rehearsal:");
      const bound = grant.googleSubject === session.googleSubject;
      if (!seeded && !(viaGoogle && (bound || !grant.googleSubject))) {
        principal.needsGoogle = true;
        continue;
      }
      if (!grant.userId || !grant.googleSubject)
        bind.push({
          id: grant.id,
          subject: grant.googleSubject ?? session.googleSubject,
        });
    } else {
      if (!user.emailVerified) continue;
      if (!grant.userId) bind.push({ id: grant.id, subject: null });
    }
    principal.staff.push(grant);
  }
  for (const { id, subject } of bind)
    await reader
      .update(judgingStaff)
      .set({ userId: user.id, ...(subject ? { googleSubject: subject } : {}) })
      .where(
        and(
          eq(judgingStaff.id, id),
          or(isNull(judgingStaff.userId), eq(judgingStaff.userId, user.id)),
        ),
      );
  return principal;
}

export const isLead = (p: Principal) => p.staff.some((s) => s.kind === "lead");
export const isOrganizer = (p: Principal) =>
  p.staff.some((s) => s.kind === "lead" || s.kind === "organizer");
export const judgeRow = (p: Principal) =>
  p.staff.find((s) => s.kind === "judge") ?? null;
export const timekeeperRows = (p: Principal) =>
  p.staff.filter((s) => s.kind === "timekeeper");
export const reviewerRow = (p: Principal, trackId: string) =>
  p.staff.find((s) => s.kind === "reviewer" && s.trackId === trackId) ?? null;

export function requireOrganizer(p: Principal) {
  if (!isOrganizer(p)) throw forbidden("Organizers only.");
}
export function requireLead(p: Principal) {
  if (!isLead(p)) throw forbidden("This needs a judging lead.");
}
export function requireJudge(p: Principal) {
  const judge = judgeRow(p);
  if (!judge) throw forbidden("Judges only.");
  return judge;
}
export function requireProject(p: Principal) {
  if (!p.user?.projectId) throw forbidden("You aren't on a project yet.");
  return { user: p.user, projectId: p.user.projectId };
}

/** Who a command is recorded against. */
export function actorOf(p: Principal, asSponsor = false) {
  if ((asSponsor || !p.user) && p.sponsor)
    return {
      key: `sponsor:${p.sponsor.codeId}`,
      name: p.sponsor.representative,
    };
  if (p.user) return { key: `user:${p.user.id}`, name: p.user.name };
  throw forbidden("Sign in first.");
}

export async function getScheduleState(reader: Reader, eventId: string) {
  const [state] = await reader
    .select()
    .from(judgingScheduleState)
    .where(eq(judgingScheduleState.eventId, eventId));
  return state;
}
