import { after } from "next/server";
import { sql } from "drizzle-orm";

import { db } from "@/lib/db";

import { deliverJob, type Job } from "./queue";
import {
  sendApplicationSubmittedEmail,
  sendResetPasswordEmail,
  sendRsvpCancelEmail,
  sendRsvpConfirmEmail,
  sendWelcomeEmail,
} from "./ses";

async function dispatch(j: Job) {
  const {
    rows: [u],
  } = await db.execute<{
    name: string;
    email: string;
    verified: boolean;
    status: string;
    attending: boolean;
  }>(sql`
 SELECT name,email,"emailVerified" IS NOT NULL AS verified,"applicationStatus" AS status,
 EXISTS(SELECT 1 FROM rsvp WHERE "userId"=${j.userId}) AS attending FROM "user" WHERE id=${j.userId}`);
  if (!u) return;
  const recipient = { name: u.name, email: u.email, userId: j.userId };
  switch (j.kind) {
    case "verify": {
      if (u.verified) return;
      const {
        rows: [t],
      } = await db.execute<{ code: string }>(
        sql`SELECT code FROM "emailVerificationToken" WHERE id=${j.reference} AND email=${u.email} AND expires>now() AND "consumedAt" IS NULL AND attempts<5`,
      );
      if (t)
        return sendWelcomeEmail({
          ...recipient,
          token: j.reference,
          verificationCode: t.code,
        });
      return;
    }
    case "reset": {
      const {
        rows: [t],
      } = await db.execute<{ token: string }>(
        sql`SELECT token FROM "passwordResetToken" WHERE id=${j.reference} AND "userId"=${j.userId} AND "createdAt">now()-interval '1 hour'`,
      );
      if (t)
        return sendResetPasswordEmail({
          ...recipient,
          token: t.token,
          subject: "Reset your Hack Canada password",
        });
      return;
    }
    case "application": {
      const {
        rows: [a],
      } = await db.execute<{ firstName: string }>(
        sql`SELECT "firstName" FROM "hackerApplication" WHERE id=${j.reference} AND "userId"=${j.userId} AND "submissionStatus"='submitted'`,
      );
      if (a)
        return sendApplicationSubmittedEmail({
          ...recipient,
          name: a.firstName || u.name,
          subject: "Thanks for applying to Hack Canada!",
        });
      return;
    }
    case "rsvp":
      if (u.attending && u.status === "accepted")
        return sendRsvpConfirmEmail(recipient);
      return;
    case "cancel":
      if (u.status === "cancelled") return sendRsvpCancelEmail(recipient);
      return;
  }
}

export const deliver = (id?: string) => deliverJob(dispatch, id);
export function wakeDelivery(id: string) {
  after(async () => {
    try {
      await deliver(id);
    } catch {
      console.error("Delivery deferred to next sweep");
    }
  });
}
