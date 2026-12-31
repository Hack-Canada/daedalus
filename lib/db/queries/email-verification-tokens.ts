import { and, eq, gt, isNull, lt } from "drizzle-orm";

import { allow } from "@/lib/admission";
import { enqueue } from "@/lib/emails/enqueue";

import { db } from "..";
import { emailVerificationTokens as tokens, users } from "../schema";

// Reject the incomplete final range so every six-digit code is equally likely.
function verificationCode() {
  const word = new Uint32Array(1);
  do {
    crypto.getRandomValues(word);
  } while (word[0] >= 4294000000);
  return (word[0] % 1000000).toString().padStart(6, "0");
}

export async function verification(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  email: string,
  resend = false,
) {
  const [account] = await tx
    .select({ id: users.id, verified: users.emailVerified })
    .from(users)
    .where(eq(users.email, email))
    .for("update");
  if (!account || account.verified) return;
  const [current] = await tx
    .select()
    .from(tokens)
    .where(
      and(
        eq(tokens.email, email),
        gt(tokens.expires, new Date()),
        isNull(tokens.consumedAt),
        lt(tokens.attempts, 5),
      ),
    );
  if (current && !resend) return { token: current.id };
  if (
    !(await allow("verify-mail", email, 1, 120, tx)) ||
    !(await allow("verification-global", "all", 100, 60, tx))
  )
    return;
  await tx.delete(tokens).where(eq(tokens.email, email));
  const token = crypto.randomUUID();
  await tx
    .insert(tokens)
    .values({
      id: token,
      email,
      code: verificationCode(),
      expires: new Date(Date.now() + 15 * 60_000),
    });
  return { token, job: await enqueue(tx, "verify", account.id, token) };
}
