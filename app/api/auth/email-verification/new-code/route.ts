import { NextResponse } from "next/server";

import { busy, publicAdmission } from "@/lib/admission";
import { db } from "@/lib/db";
import { verification } from "@/lib/db/queries/email-verification-tokens";
import { wakeDelivery } from "@/lib/emails/delivery";
import { portalBody } from "@/lib/portal-body";
import { withPortalCapacity } from "@/lib/portal-capacity";
import { EmailValidationSchema } from "@/lib/validations/email-verification";

async function handle(req: Request) {
  const body = await portalBody(req);
  if (body instanceof Response) return body;
  const parsed = EmailValidationSchema.safeParse(body);
  if (!parsed.success)
    return NextResponse.json(
      { success: false, message: "Enter a valid email." },
      { status: 400 },
    );
  const email = parsed.data.email.toLowerCase();
  if (!(await publicAdmission(req, "new-code", email))) return busy(120);
  const result = await db.transaction((tx) => verification(tx, email, true));
  if (!result?.job)
    return NextResponse.json({
      success: false,
      message:
        "Check your inbox or wait two minutes before requesting a new code.",
    });
  wakeDelivery(result.job);
  return NextResponse.json({
    success: true,
    message: "Verification code queued",
    data: { tokenId: result.token },
  });
}

export const POST = withPortalCapacity(handle);
