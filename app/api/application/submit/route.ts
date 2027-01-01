import { after, NextResponse } from "next/server";

import { withApplicationWrite } from "@/lib/apply/write";
import { withDatabaseSlot } from "@/lib/apply/write-limit";
import {
  checkTeamSubmission,
  submittedReceipt,
  writeApplication,
} from "@/lib/db/queries/application";
import { wakeDelivery } from "@/lib/emails/delivery";
import { getPhaseState } from "@/lib/phase";
import { deletePendingResume, finalizeResume } from "@/lib/storage/resume";
import { HackerApplicationSubmissionSchema } from "@/lib/validations/application";

export const POST = withApplicationWrite("submit", async (currentUser, req) => {
  if (currentUser.status === "pending") {
    const prior = await withDatabaseSlot(() =>
      submittedReceipt(currentUser.id),
    );
    if (prior)
      return NextResponse.json({
        success: true,
        message: "Application already submitted.",
        receipt: prior.id,
        submittedAt: prior.submittedAt,
      });
  }
  if (
    currentUser.role !== "unassigned" ||
    currentUser.status !== "not_applied"
  ) {
    return NextResponse.json({
      success: false,
      message: "You must not have received a decision to submit an application",
    });
  }

  const { features } = await withDatabaseSlot(() => getPhaseState());
  if (!features.applicationSubmission) {
    return NextResponse.json({
      success: false,
      message: "Application submissions are not available at this time",
    });
  }

  const validatedFields = HackerApplicationSubmissionSchema.safeParse(
    await req.json().catch(() => null),
  );

  if (!validatedFields.success) {
    const errorMessages = Object.values(
      validatedFields.error.flatten().fieldErrors,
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

  const { data } = validatedFields;
  if (
    data.applicationType === "team" &&
    data.resumeUrl.startsWith("pending/")
  ) {
    const team = await withDatabaseSlot(() =>
      checkTeamSubmission(currentUser.id),
    );
    if (!team.success) return NextResponse.json(team, { status: team.status });
  }
  // Each pending key maps to one deterministic destination. A concurrent
  // winner or an uncertain commit can own it, so never delete it on error.
  let resumeUrl = "";
  try {
    if (data.resumeUrl) {
      resumeUrl = await finalizeResume(currentUser.id, data.resumeUrl);
    }
  } catch (error) {
    console.error("Resume finalize error:", error);
    return NextResponse.json({
      success: false,
      message: "Upload your resume again before submitting.",
    });
  }

  const result = await withDatabaseSlot(() =>
    writeApplication(currentUser.id, { ...data, resumeUrl }, "submitted"),
  );

  if (!result.success) {
    return NextResponse.json(result, { status: result.status });
  }

  after(async () => {
    if (data.resumeUrl.startsWith("pending/")) {
      try {
        await deletePendingResume(currentUser.id, data.resumeUrl);
      } catch (error) {
        console.error("Pending resume cleanup error:", error);
      }
    }
  });
  if (result.job) wakeDelivery(result.job);
  return NextResponse.json({
    success: true,
    message: "Application submitted successfully!",
    receipt: result.receipt,
    submittedAt: result.submittedAt,
  });
});
