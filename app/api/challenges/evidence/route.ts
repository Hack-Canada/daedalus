import { after, NextResponse, type NextRequest } from "next/server";
import { getCurrentUser } from "@/auth";
import { and, eq } from "drizzle-orm";
import { z } from "zod";

import {
  EVIDENCE_MAX_BYTES,
  EVIDENCE_MAX_FILES,
  evidenceType,
} from "@/config/evidence";
import { LedgerError } from "@/lib/betting/ledger";
import { fail, handleError } from "@/lib/betting/respond";
import {
  evidenceReady,
  requireEvidenceTurn,
  spotsTaken,
} from "@/lib/challenges/evidence";
import { db } from "@/lib/db";
import { challengeEvidence, type EvidenceFile } from "@/lib/db/schema";
import {
  deleteEvidence,
  headEvidence,
  ownsEvidenceKey,
} from "@/lib/storage/evidence";

const schema = z.object({
  challengeId: z.string().uuid(),
  files: z
    .array(
      z.object({ key: z.string().max(400), name: z.string().min(1).max(200) }),
    )
    .min(1, "Add at least one file")
    .max(EVIDENCE_MAX_FILES, `Up to ${EVIDENCE_MAX_FILES} files`),
});

/** Sends uploaded files to the volunteers' review queue. */
export async function POST(req: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user?.id) return fail("Sign in to submit", 401);
    const userId = user.id;
    if (!(await evidenceReady()))
      throw new LedgerError("Uploads aren't switched on yet", 503);

    const body = schema.parse(await req.json());
    const { challengeId } = body;
    const { challenge, current } = await requireEvidenceTurn(
      userId,
      challengeId,
    );
    if (
      challenge.maxCompletions !== null &&
      (await spotsTaken(db, challengeId)) >= challenge.maxCompletions
    )
      throw new LedgerError("All spots for this challenge are taken");

    const files = await Promise.all(
      body.files.map(async ({ key, name }): Promise<EvidenceFile> => {
        if (!ownsEvidenceKey(userId, challengeId, key))
          throw new LedgerError(
            "That file doesn't belong to this challenge",
            403,
          );
        const stored = await headEvidence(key);
        if (!stored)
          throw new LedgerError(
            `${name} didn't finish uploading. Add it again.`,
          );
        if (
          stored.size > EVIDENCE_MAX_BYTES ||
          stored.type !== evidenceType(key)
        )
          throw new LedgerError(`${name} can't be used as evidence`);
        return { key, name, ...stored };
      }),
    );

    if (current) {
      // Only a sent-back row can be replaced, even if two tabs submit at once
      const [row] = await db
        .update(challengeEvidence)
        .set({
          files,
          status: "pending",
          note: null,
          submittedAt: new Date(),
          reviewedAt: null,
          reviewedBy: null,
        })
        .where(
          and(
            eq(challengeEvidence.id, current.id),
            eq(challengeEvidence.status, "rejected"),
          ),
        )
        .returning({ id: challengeEvidence.id });
      if (!row) throw new LedgerError("Your evidence is already in review");
      const keep = new Set(files.map((f) => f.key));
      after(() =>
        deleteEvidence(
          current.files.map((f) => f.key).filter((k) => !keep.has(k)),
        ).catch((e) => console.error("Old evidence wasn't deleted:", e)),
      );
    } else {
      const added = await db
        .insert(challengeEvidence)
        .values({ userId, challengeId, files })
        .onConflictDoNothing()
        .returning({ id: challengeEvidence.id });
      if (!added.length)
        throw new LedgerError("Your evidence is already in review");
    }
    return NextResponse.json({ success: true, message: "Evidence submitted" });
  } catch (error) {
    return handleError(error, "Evidence submit error:");
  }
}
