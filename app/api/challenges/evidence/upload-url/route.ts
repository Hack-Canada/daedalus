import { NextResponse, type NextRequest } from "next/server";
import { getCurrentUser } from "@/auth";
import { z } from "zod";

import {
  EVIDENCE_MAX_BYTES,
  EVIDENCE_MAX_MB,
  evidenceType,
} from "@/config/evidence";
import { LedgerError } from "@/lib/betting/ledger";
import { fail, handleError } from "@/lib/betting/respond";
import { evidenceReady, requireEvidenceTurn } from "@/lib/challenges/evidence";
import { newEvidenceKey, signEvidenceUpload } from "@/lib/storage/evidence";

const schema = z.object({
  challengeId: z.string().uuid(),
  name: z.string().min(1).max(200),
  size: z
    .number()
    .int()
    .min(1)
    .max(EVIDENCE_MAX_BYTES, `Files can be up to ${EVIDENCE_MAX_MB} MB`),
});

export async function POST(req: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user?.id) return fail("Sign in to upload", 401);
    if (user.role === "unassigned")
      return fail("Only event participants can take part", 403);
    if (!(await evidenceReady()))
      throw new LedgerError("Uploads aren't switched on yet", 503);

    const { challengeId, name, size } = schema.parse(await req.json());
    const type = evidenceType(name);
    if (!type) throw new LedgerError("Use a JPG, PNG, HEIC, MP4 or MOV file");
    await requireEvidenceTurn(user.id, challengeId);

    const key = newEvidenceKey(user.id, challengeId, name);
    const url = await signEvidenceUpload(key, type, size);
    return NextResponse.json({
      success: true,
      message: "Ready to upload",
      data: { key, url, type },
    });
  } catch (error) {
    return handleError(error, "Evidence upload link error:");
  }
}
