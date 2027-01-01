import { NextResponse } from "next/server";

import { withApplicationWrite } from "@/lib/apply/write";
import { writeApplication } from "@/lib/db/queries/application";
import { getPhaseState } from "@/lib/phase";
import { ownsResumeKey } from "@/lib/storage/resume-key";
import { HackerApplicationDraftSchema } from "@/lib/validations/application";

export const POST = withApplicationWrite("edit", async (currentUser, req) => {
  if (
    currentUser.role !== "unassigned" ||
    currentUser.status !== "not_applied"
  ) {
    return NextResponse.json({
      success: false,
      message:
        "You must not have submitted or been accepted to save an application",
    });
  }

  const { features } = await getPhaseState();
  if (!features.applicationSaving) {
    return NextResponse.json({
      success: false,
      message: "Application saving is not available at this time",
    });
  }

  const validationResult = HackerApplicationDraftSchema.safeParse(
    await req.json().catch(() => null),
  );
  if (!validationResult.success) {
    const errorMessages = Object.values(
      validationResult.error.flatten().fieldErrors,
    )
      .flat()
      .join(", ");
    return NextResponse.json(
      {
        success: false,
        message: "Invalid application data",
        error: errorMessages,
      },
      { status: 400 },
    );
  }

  if (
    validationResult.data.resumeUrl &&
    !ownsResumeKey(currentUser.id, validationResult.data.resumeUrl)
  ) {
    return NextResponse.json(
      { success: false, message: "Upload your resume again before saving." },
      { status: 400 },
    );
  }

  const result = await writeApplication(
    currentUser.id,
    validationResult.data,
    "draft",
  );

  if (!result.success) {
    return NextResponse.json(result, { status: result.status });
  }

  return NextResponse.json({
    success: true,
    message: "Application saved successfully",
  });
});
