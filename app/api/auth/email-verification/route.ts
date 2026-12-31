import { NextResponse } from "next/server";
import { and, eq, gt, isNotNull, isNull, lt, sql } from "drizzle-orm";

import { allow, busy, source } from "@/lib/admission";
import { db } from "@/lib/db";
import { emailVerificationTokens as tokens, users } from "@/lib/db/schema";
import { portalBody } from "@/lib/portal-body";
import { withPortalCapacity } from "@/lib/portal-capacity";

async function status(req: Request) {
  const token = req.headers.get("x-verification-token");
  if (!token || token.length > 100)
    return NextResponse.json({ verified: false });
  const [row] = await db
    .select({ id: tokens.id })
    .from(tokens)
    .where(
      and(
        eq(tokens.id, token),
        gt(tokens.expires, new Date()),
        isNotNull(tokens.consumedAt),
      ),
    );
  return NextResponse.json(
    { verified: !!row },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
async function handle(req: Request) {
  const body = await portalBody(req);
  if (body instanceof Response) return body;
  const { token, code } = body ?? {};
  const failure = () =>
    NextResponse.json(
      { error: "Invalid or expired verification code." },
      { status: 400 },
    );
  if (
    typeof token !== "string" ||
    typeof code !== "string" ||
    !/^\d{6}$/.test(code)
  )
    return failure();
  if (!(await allow("verify-source", source(req), 600, 60))) return busy(60);
  const success = await db.transaction(async (tx) => {
    const filter = and(
      eq(tokens.id, token),
      gt(tokens.expires, new Date()),
      isNull(tokens.consumedAt),
      lt(tokens.attempts, 5),
    );
    const [challenge] = await tx.select().from(tokens).where(filter);
    if (!challenge) return false;
    const [account] = await tx
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, challenge.email))
      .for("update");
    if (!account) return false;
    if (challenge.code !== code) {
      await tx
        .update(tokens)
        .set({ attempts: sql`${tokens.attempts}+1` })
        .where(filter);
      return false;
    }
    const [used] = await tx
      .update(tokens)
      .set({ consumedAt: new Date(), code: "" })
      .where(filter)
      .returning({ id: tokens.id });
    if (!used) return false;
    await tx
      .update(users)
      .set({ emailVerified: new Date() })
      .where(eq(users.id, account.id));
    return true;
  });
  return success
    ? NextResponse.json({
        message: "Email verified successfully. Please sign in.",
      })
    : failure();
}

export const GET = withPortalCapacity(status);

export const POST = withPortalCapacity(handle);
