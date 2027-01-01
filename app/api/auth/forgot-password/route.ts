import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";

import { allow, publicAdmission } from "@/lib/admission";
import { db } from "@/lib/db";
import { passwordResetTokens, users } from "@/lib/db/schema";
import { wakeDelivery } from "@/lib/emails/delivery";
import { enqueue } from "@/lib/emails/enqueue";
import { portalBody } from "@/lib/portal-body";
import { withPortalCapacity } from "@/lib/portal-capacity";
import { ForgotPasswordSchema } from "@/lib/validations/forgot-password";

async function handle(req: Request) {
  const reply = () =>
    NextResponse.json({
      success: true,
      message: "If an account exists, we'll email password reset instructions.",
    });
  const body = await portalBody(req);
  if (body instanceof Response) return body;
  const parsed = ForgotPasswordSchema.safeParse(body);
  if (!parsed.success) return reply();
  const email = parsed.data.email.toLowerCase();
  if (!(await publicAdmission(req, "forgot", email))) return reply();
  const job = await db.transaction(async (tx) => {
    const [account] = await tx
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, email))
      .for("update");
    if (
      !account ||
      !(await allow("reset-mail", email, 1, 120, tx)) ||
      !(await allow("reset-global", "all", 100, 60, tx))
    )
      return;
    await tx
      .delete(passwordResetTokens)
      .where(eq(passwordResetTokens.userId, account.id));
    const id = crypto.randomUUID();
    await tx
      .insert(passwordResetTokens)
      .values({ id, token: crypto.randomUUID(), userId: account.id });
    return enqueue(tx, "reset", account.id, id);
  });
  if (job) wakeDelivery(job);
  return reply();
}

export const POST = withPortalCapacity(handle);
