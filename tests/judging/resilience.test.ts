import assert from "node:assert/strict";
import { test } from "node:test";
import { NextRequest, NextResponse } from "next/server";
import { eq, sql } from "drizzle-orm";

import {
  checkIns,
  deliveryJobs,
  emailVerificationTokens,
  passwordResetTokens,
  users,
} from "@/lib/db/schema";
import { readJson } from "@/lib/judging/http";

import { testDatabase } from "./harness";

const db = await testDatabase("resilience");
const { allow } = await import("@/lib/admission");
const { withReceipt } = await import("@/lib/receipt");
const { verification } =
  await import("@/lib/db/queries/email-verification-tokens");
const { POST: verify } =
  await import("@/app/api/auth/email-verification/route");
const { POST: reset } = await import("@/app/api/auth/reset-password/route");
const { deliverJob } = await import("@/lib/emails/queue");
const email = "local@example.org",
  userId = crypto.randomUUID();
await db.insert(users).values({ id: userId, email, name: "Local" });
function request(body: unknown) {
  return new NextRequest("https://example.org", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

test("the shared counter admits exactly three concurrent attempts and resets on expiry", async () => {
  const attempt = () => allow("test", email, 3, 60);
  const admitted = await Promise.all(Array.from({ length: 15 }, attempt));
  assert.equal(admitted.filter(Boolean).length, 3);
  await db.execute(
    sql`UPDATE "portalAllowance" SET "expiresAt"=now()-interval '1 second'`,
  );
  assert.equal(await attempt(), true);
});
test("a streamed body is limited in bytes, including multibyte input", async () => {
  await assert.rejects(readJson(request({ x: "🙂".repeat(20) }), 50), {
    status: 413,
  });
});
test("only dinners deduplicate while other check-ins repeat", async () => {
  for (const eventName of [
    "friday-dinner",
    "saturday-dinner",
    "challenge",
    "shop-redeem",
    "saturday-lunch",
  ]) {
    const scan = () =>
      db
        .insert(checkIns)
        .values({ userId, eventName })
        .onConflictDoNothing()
        .returning();
    assert.equal(
      (await Promise.all([scan(), scan()])).flat().length,
      eventName.endsWith("-dinner") ? 1 : 2,
    );
  }
});
test("a lost redemption response replays, a distinct purchase commits again", async () => {
  const id = crypto.randomUUID();
  let changes = 0,
    updates = 0;
  const redeem = (key: string, itemId = "shirt") =>
    withReceipt(
      "scanner",
      key,
      { itemId, userId },
      async () => {
        changes++;
        return NextResponse.json({
          success: true,
          message: "OK",
          data: changes,
        });
      },
      () => updates++,
    );
  const results = await Promise.all([redeem(id), redeem(id)]);
  assert.deepEqual(await results[0].json(), await results[1].json());
  assert.equal((await redeem(id, "hat")).status, 409);
  assert.equal(changes, 1);
  await redeem(crypto.randomUUID());
  assert.equal(changes, 2);
  assert.equal(updates, 2);
});
test("a queued challenge is claimed once, retries after failure, then consumes exactly once", async () => {
  const challenge = await db.transaction((tx) => verification(tx, email));
  assert.ok(challenge?.job);
  const id = challenge.job;
  let attempts = 0;
  const send = async () => ({ success: ++attempts === 2 });
  await Promise.all([deliverJob(send, id), deliverJob(send, id)]);
  assert.equal(attempts, 1);
  await db
    .update(deliveryJobs)
    .set({ nextAt: new Date(0) })
    .where(eq(deliveryJobs.id, id));
  assert.equal(await deliverJob(send, id), true);
  assert.equal(await deliverJob(send, id), false);
  const [row] = await db
    .select()
    .from(emailVerificationTokens)
    .where(eq(emailVerificationTokens.id, challenge.token));
  assert.match(row.code, /^\d{6}$/);
  const consume = () => verify(request({ token: row.id, code: row.code }));
  assert.deepEqual(
    (await Promise.all([consume(), consume()])).map((r) => r.status).sort(),
    [200, 400],
  );
});
test("five wrong codes exhaust a challenge even if the next code is correct", async () => {
  const token = crypto.randomUUID();
  await db.insert(emailVerificationTokens).values({
    id: token,
    email,
    code: "012345",
    expires: new Date(Date.now() + 60_000),
  });
  for (let i = 0; i < 5; i++)
    assert.equal(
      (await verify(request({ token, code: "987655" }))).status,
      400,
    );
  assert.equal((await verify(request({ token, code: "012345" }))).status, 400);
});
test("two concurrent password resets consume a token once", async () => {
  const token = crypto.randomUUID();
  await db.insert(passwordResetTokens).values({ token, userId });
  const password = "Test-local-7!";
  const use = async () =>
    (
      await reset(request({ token, password, confirmPassword: password }))
    ).json();
  assert.equal(
    (await Promise.all([use(), use()])).filter((x) => x.success).length,
    1,
  );
});

test("an ambiguous issuance keeps the claim even when the worker disappears", async () => {
  const { claimWalletPass } = await import("@/lib/db/queries/wallet");
  const attempts = await Promise.all([
    claimWalletPass(userId, "cloud"),
    claimWalletPass(userId, "cloud"),
  ]);
  assert.equal(attempts.filter((a) => a.claimed).length, 1);
  await db.execute(
    sql`UPDATE "walletPass" SET "updatedAt"=now()-interval '1 day'`,
  );
  assert.equal((await claimWalletPass(userId, "cloud")).claimed, false);
});

test("email sweeps cannot consume paused wallet jobs", async () => {
  const { enqueue } = await import("@/lib/emails/enqueue");
  const id = await enqueue(db, "wallet", userId, crypto.randomUUID());
  const send = async () => ({ success: true });
  assert.equal(await deliverJob(send, id), false);
  assert.equal(await deliverJob(send, id, true), true);
});

test("normal work cannot take a priority slot when read capacity is full", async () => {
  const { takeSlot } = await import("@/lib/judging/admission");
  const release = Array.from({ length: 4 }, () => takeSlot("read"));
  assert.throws(() => takeSlot("read"), { status: 503 });
  takeSlot("priority")();
  for (const done of release) done();
});

test("racing final writes produce a permanent receipt and one delivery job", async () => {
  const { DEFAULT_APPLY_VALUES } = await import("@/config/apply");
  const { HackerApplicationSubmissionSchema } =
    await import("@/lib/validations/application");
  const { submittedReceipt, writeApplication } =
    await import("@/lib/db/queries/application");
  const form = HackerApplicationSubmissionSchema.parse({
    ...DEFAULT_APPLY_VALUES,
    firstName: "Test",
    lastName: "Applicant",
    age: "19",
    country: "Canada",
    school: { value: "Waterloo" },
    levelOfStudy: "Undergrad",
    mlhCheckbox1: true,
    mlhCheckbox2: true,
  });
  const submit = () => writeApplication(userId, form, "submitted");
  const attempts = await Promise.all([submit(), submit(), submit()]);
  assert.equal(attempts.filter((r) => r.success).length, 1);
  const receipt = await submittedReceipt(userId);
  assert.ok(receipt.submittedAt);
  const jobs = await db
    .select()
    .from(deliveryJobs)
    .where(eq(deliveryJobs.kind, "application"));
  assert.equal(jobs.length, 1);
  assert.equal(jobs[0].reference, receipt.id);
  assert.equal((await submit()).success, false);
  assert.deepEqual(await submittedReceipt(userId), receipt);
});

test("a refused transaction rolls back the debit and releases its receipt", async () => {
  const id = crypto.randomUUID();
  const input = { userId, points: -5 };
  const response = await withReceipt("scanner", id, input, async (tx) => {
    await tx.execute(
      sql`INSERT INTO "userBalance"("userId",points) VALUES(${userId},-5)`,
    );
    return NextResponse.json(
      { success: false, message: "Declined" },
      { status: 409 },
    );
  });
  assert.equal(response.status, 409);
  assert.equal(
    (
      await db.execute(
        sql`SELECT 1 FROM "userBalance" WHERE "userId"=${userId}`,
      )
    ).rows.length,
    0,
  );
  const next = await withReceipt("scanner", id, input, async () =>
    NextResponse.json({ success: true, message: "Accepted" }),
  );
  assert.equal(next.status, 200);
});
