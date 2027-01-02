import { and, eq, isNull, sql } from "drizzle-orm";

import {
  judgingEvents,
  judgingScheduleState,
  judgingStaff,
  users,
} from "@/lib/db/schema";

import { forbidden, JudgingError } from "./errors";
import { getActiveEvent, type Db, type Reader } from "./principal";
import { fromToronto } from "./time";

async function hasLead(reader: Reader, eventId: string) {
  const [lead] = await reader
    .select({ id: judgingStaff.id })
    .from(judgingStaff)
    .where(
      and(
        eq(judgingStaff.eventId, eventId),
        eq(judgingStaff.kind, "lead"),
        isNull(judgingStaff.revokedAt),
      ),
    )
    .limit(1);
  return !!lead;
}

/** A portal admin may set judging up while nobody leads it yet. */
export async function canBootstrap(reader: Reader, userId: string | null) {
  if (!userId) return false;
  const [user] = await reader.select().from(users).where(eq(users.id, userId));
  if (user?.role !== "admin" || !user.emailVerified) return false;
  const event = await getActiveEvent(reader);
  return !event || !(await hasLead(reader, event.id));
}

/**
 * Creates the event with proposed times, or gives a leaderless event its lead.
 * Rules start unapproved, so nothing goes out until the lead decides them.
 */
export async function bootstrapEvent(
  db: Db,
  userId: string | null,
  input: { name: string; day: string; finalsRoom: string },
) {
  return db.transaction(async (tx) => {
    await tx.execute(
      sql`SELECT pg_advisory_xact_lock(hashtext('judging-bootstrap'))`,
    );
    if (!(await canBootstrap(tx, userId)))
      throw forbidden("A portal admin sets judging up, once.");
    const [user] = await tx.select().from(users).where(eq(users.id, userId!));
    let event = await getActiveEvent(tx);
    if (!event) {
      const at = (time: string) => fromToronto(`${input.day}T${time}`);
      if (Number.isNaN(at("00:00").getTime())) throw new JudgingError("Pick a day.");
      [event] = await tx
        .insert(judgingEvents)
        .values({
          name: input.name,
          submissionOpensAt: at("00:00"),
          submissionCutoffAt: at("08:30"),
          schedulePublishAt: at("09:30"),
          judgingStartAt: at("10:00"),
          judgingEndAt: at("12:30"),
          recoveryEndAt: at("13:15"),
          finalistsDueAt: at("14:00"),
          finalsStartAt: at("14:30"),
          finalsEndAt: at("15:30"),
          finalsRoom: input.finalsRoom,
        })
        .returning();
      await tx.insert(judgingScheduleState).values({ eventId: event.id });
    }
    await tx.insert(judgingStaff).values({
      eventId: event.id,
      kind: "lead",
      name: user.name,
      email: user.email.toLowerCase(),
      userId: user.id,
      createdBy: user.name,
    });
    return { eventId: event.id };
  });
}
