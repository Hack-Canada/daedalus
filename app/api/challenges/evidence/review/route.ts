import { NextResponse, type NextRequest } from "next/server";
import { getCurrentUser } from "@/auth";
import { eq } from "drizzle-orm";
import { z } from "zod";

import { requireBeaverTables } from "@/lib/beaver/ready";
import { LedgerError } from "@/lib/betting/ledger";
import { fail, handleError } from "@/lib/betting/respond";
import { spotsTaken } from "@/lib/challenges/evidence";
import { db } from "@/lib/db";
import { challengeEvidence, challenges } from "@/lib/db/schema";
import { isVolunteer } from "@/lib/utils";

const schema = z.discriminatedUnion("decision", [
  z.object({ id: z.string().uuid(), decision: z.literal("approve") }),
  z.object({
    id: z.string().uuid(),
    decision: z.literal("send_back"),
    note: z.string().trim().min(3, "Say what needs fixing").max(300),
  }),
]);

/** Approving unlocks the claim code. The points still wait for a volunteer's scan. */
export async function POST(req: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user?.id || !isVolunteer(user.role))
      return fail("Only volunteers can review evidence", 401);
    await requireBeaverTables();
    const body = schema.parse(await req.json());

    await db.transaction(async (tx) => {
      const [evidence] = await tx
        .select()
        .from(challengeEvidence)
        .where(eq(challengeEvidence.id, body.id))
        .for("update");
      if (!evidence)
        throw new LedgerError("That submission doesn't exist", 404);
      if (evidence.status !== "pending")
        throw new LedgerError("Someone already reviewed this one", 409);
      if (evidence.userId === user.id)
        throw new LedgerError(
          "Ask another volunteer to review your own evidence",
          403,
        );

      if (body.decision === "approve") {
        const [challenge] = await tx
          .select()
          .from(challenges)
          .where(eq(challenges.id, evidence.challengeId))
          .for("update");
        if (
          challenge.maxCompletions !== null &&
          (await spotsTaken(tx, challenge.id)) >= challenge.maxCompletions
        )
          throw new LedgerError("All spots for this challenge are taken");
      }
      await tx
        .update(challengeEvidence)
        .set({
          status: body.decision === "approve" ? "approved" : "rejected",
          note: body.decision === "send_back" ? body.note : null,
          reviewedAt: new Date(),
          reviewedBy: user.id,
        })
        .where(eq(challengeEvidence.id, evidence.id));
    });
    return NextResponse.json({
      success: true,
      message: body.decision === "approve" ? "Approved" : "Sent back",
    });
  } catch (error) {
    return handleError(error, "Evidence review error:");
  }
}
