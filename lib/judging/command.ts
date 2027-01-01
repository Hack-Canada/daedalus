import { createHash } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import type { z } from "zod";

import {
  judgingAudit,
  judgingEvents,
  judgingReceipts,
  judgingRules,
  judgingScheduleState,
  judgingVersions,
} from "@/lib/db/schema";

import { JudgingError, stale } from "./errors";
import type { Topic } from "./live/topics";
import {
  actorOf,
  isRehearsal,
  type Db,
  type JudgingEvent,
  type Principal,
  type Reader,
  type Tx,
} from "./principal";
import { buildRules, type RuleState } from "./rules";

export type Ctx = {
  tx: Tx;
  event: JudgingEvent;
  /** Database clock, read after any lock was taken. */
  now: Date;
  who: Principal;
  actor: { key: string; name: string };
  rules: RuleState;
  /** Provisional rules may run. True only in a local rehearsal. */
  rehearsal: boolean;
  /** Names what this command changed, so the right screens refresh. */
  touch: (...topics: Topic[]) => void;
};

export type Command<I = any, P = any> = {
  input: z.ZodType<I, z.ZodTypeDef, any>;
  /** Cheap refusal before anything is locked or written. */
  allow: (who: Principal, input: I) => void;
  /** Holds the event's schedule row for the whole transaction. */
  lock?: "schedule";
  /** Attribute to the sponsor session when one is present. */
  asSponsor?: boolean;
  /** Runs outside the transaction. For network calls only. */
  prepare?: (input: I, reader: Reader, who: Principal) => Promise<P>;
  /** What the audit log keeps. Return null to log only the name. */
  detail?: (input: I) => unknown;
  /** Nothing on an organizer's screen changes. */
  quiet?: boolean;
  /** The result holds a secret, so the stored receipt leaves it out. */
  secret?: boolean;
  run: (ctx: Ctx, input: I, prepared: P) => Promise<unknown>;
};

export const command = <I, P = undefined>(definition: Command<I, P>) =>
  definition as Command;

/** Serialize room picks, finalist confirmation and ballots for one event. */
export async function lockResults(ctx: Ctx) {
  await ctx.tx.execute(
    sql`SELECT pg_advisory_xact_lock(hashtext(${`judging-results:${ctx.event.id}`}))`,
  );
}

export async function lockJudgeResults(ctx: Ctx) {
  // Keep assignments and visits stable without bumping the schedule revision.
  await ctx.tx
    .select()
    .from(judgingScheduleState)
    .where(eq(judgingScheduleState.eventId, ctx.event.id))
    .for("share");
  await lockResults(ctx);
}

export async function databaseNow(reader: Reader, event: JudgingEvent) {
  const result = await reader.execute(
    sql`SELECT extract(epoch FROM clock_timestamp()) * 1000 AS ms`,
  );
  const ms = Math.floor(Number(result.rows[0].ms));
  return new Date(ms + (isRehearsal(event) ? event.clockOffsetMs : 0));
}

export async function loadRules(reader: Reader, eventId: string) {
  return buildRules(
    await reader
      .select()
      .from(judgingRules)
      .where(eq(judgingRules.eventId, eventId)),
  );
}

/** Same meaning, same hash, whatever order the keys came in. */
function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.entries(value)
        .sort(([a], [b]) => (a < b ? -1 : 1))
        .map(([k, v]) => [k, canonical(v)]),
    );
  return value;
}

/**
 * Runs one command in one transaction: receipt, lock, clock, work, audit. A
 * repeat of the same operation id returns the first result without running
 * again. Reusing an id for something else is refused.
 */
export async function runCommand(
  db: Db,
  event: JudgingEvent,
  who: Principal,
  name: string,
  definition: Command,
  opId: string,
  raw: unknown,
  /** Called once the change is committed. A repeated request changes nothing. */
  onChange?: (topics: Topic[]) => void,
  /** HTTP quotas run after permission checks and before external work. */
  admit?: () => Promise<void>,
) {
  const parsed = definition.input.safeParse(raw);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new JudgingError(issue?.message ?? "Check the form.", 400, {
      field: issue?.path.join("."),
    });
  }
  const input = parsed.data;
  definition.allow(who, input);
  await admit?.();
  const actor = actorOf(who, definition.asSponsor);
  const payloadHash = createHash("sha256")
    .update(JSON.stringify([name, canonical(input)]))
    .digest("hex");
  const key = and(
    eq(judgingReceipts.eventId, event.id),
    eq(judgingReceipts.actor, actor.key),
    eq(judgingReceipts.opId, opId),
  );
  if (definition.prepare) {
    const [first] = await db.select().from(judgingReceipts).where(key);
    if (first) {
      if (first.payloadHash !== payloadHash)
        throw stale("That request was already used for something else.");
      return first.result;
    }
  }
  const prepared = await definition.prepare?.(input, db, who);

  const touched = new Set<Topic>(definition.quiet ? [] : ["ops"]);
  try {
    const { result, changed } = await db.transaction(async (tx) => {
      const scheduling = definition.lock === "schedule";
      await tx.execute(
        scheduling ? sql`SET LOCAL lock_timeout = '8s'` : sql`SET LOCAL lock_timeout = '2s'`,
      );
      await tx.execute(
        scheduling
          ? sql`SET LOCAL statement_timeout = '30s'`
          : sql`SET LOCAL statement_timeout = '5s'`,
      );
      // A concurrent duplicate waits here until the first one commits.
      const claimed = await tx
        .insert(judgingReceipts)
        .values({
          eventId: event.id,
          actor: actor.key,
          opId,
          command: name,
          payloadHash,
        })
        .onConflictDoNothing()
        .returning({ opId: judgingReceipts.opId });
      if (!claimed.length) {
        const [first] = await tx.select().from(judgingReceipts).where(key);
        if (first.payloadHash !== payloadHash)
          throw stale("That request was already used for something else.");
        return { result: first.result, changed: false };
      }

      if (definition.lock === "schedule") {
        await tx
          .select()
          .from(judgingScheduleState)
          .where(eq(judgingScheduleState.eventId, event.id))
          .for("update");
        await tx.execute(sql`SET CONSTRAINTS ALL DEFERRED`);
      }
      const [fresh] = await tx.select().from(judgingEvents).where(eq(judgingEvents.id, event.id));
      const ctx: Ctx = {
        tx,
        event: fresh,
        now: await databaseNow(tx, fresh),
        who,
        actor,
        rules: await loadRules(tx, event.id),
        rehearsal: isRehearsal(fresh),
        touch: (...topics) => topics.forEach((t) => touched.add(t)),
      };
      const result = (await definition.run(ctx, input, prepared)) ?? {};
      if (definition.lock === "schedule") {
        await tx.execute(sql`SET CONSTRAINTS ALL IMMEDIATE`);
        await tx
          .update(judgingScheduleState)
          .set({ revision: sql`${judgingScheduleState.revision} + 1` })
          .where(eq(judgingScheduleState.eventId, event.id));
      }
      const detail = definition.detail ? definition.detail(input) : input;
      await tx.insert(judgingAudit).values({
        eventId: event.id,
        actor: actor.key,
        actorName: actor.name,
        action: name,
        entityId: entityOf(detail),
        detail,
        reason: typeof input?.reason === "string" ? input.reason : null,
      });
      await tx
        .update(judgingReceipts)
        .set({ result: definition.secret ? {} : result })
        .where(key);
      // Last and in one order, so these shared rows are held only briefly and
      // two commands can't wait on each other.
      if (touched.size)
        await tx
          .insert(judgingVersions)
          .values([...touched].sort().map((topic) => ({ eventId: event.id, topic })))
          .onConflictDoUpdate({
            target: [judgingVersions.eventId, judgingVersions.topic],
            set: { version: sql`${judgingVersions.version} + 1` },
          });
      return { result, changed: true };
    });
    if (changed && touched.size) onChange?.([...touched]);
    return result;
  } catch (error) {
    throw translate(error);
  }
}

function entityOf(input: any): string | null {
  for (const key of ["visitId", "projectId", "stationId", "trackId", "staffId"])
    if (typeof input?.[key] === "string") return input[key];
  return null;
}

function translate(error: unknown) {
  const dbError = error as { code?: string; cause?: { code?: string } };
  const code = dbError?.code ?? dbError?.cause?.code;
  if (code === "23P01") return stale("That time was just taken. Try another.");
  if (code === "57014" || code === "55P03" || code === "40P01")
    return new JudgingError("The schedule is busy. Try again.", 503);
  if (code === "23505") return stale("Someone else just did that.");
  return error;
}
