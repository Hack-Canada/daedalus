import { NextResponse } from "next/server";
import { getCurrentUser } from "@/auth";
import { eq } from "drizzle-orm";

import { fail, handleError } from "@/lib/betting/respond";
import { evidenceReady } from "@/lib/challenges/evidence";
import { db } from "@/lib/db";
import { challengeEvidence } from "@/lib/db/schema";
import { signEvidenceView } from "@/lib/storage/evidence";
import { isVolunteer } from "@/lib/utils";

type Props = { params: Promise<{ id: string; index: string }> };

/** Opens one evidence file for its owner or a volunteer, through a short-lived link. */
export async function GET(_: Request, { params }: Props) {
  try {
    const user = await getCurrentUser();
    if (!user?.id) return fail("Sign in first", 401);
    if (!(await evidenceReady())) return fail("Not found", 404);
    const { id, index } = await params;
    const [evidence] = await db
      .select()
      .from(challengeEvidence)
      .where(eq(challengeEvidence.id, id));
    const file = evidence?.files[Number(index)];
    if (!file || (evidence.userId !== user.id && !isVolunteer(user.role)))
      return fail("Not found", 404);
    return NextResponse.redirect(await signEvidenceView(file.key), {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    return handleError(error, "Evidence view error:");
  }
}
