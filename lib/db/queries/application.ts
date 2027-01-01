import { enqueue } from "@/lib/emails/enqueue";
import { and, eq, sql } from "drizzle-orm";

import { MIN_TEAM_APPLY } from "@/config/apply";
import { toApplicationRow } from "@/lib/apply/payload";
import { teamAnswerError, type THackerApplicationDraft } from "@/lib/validations/application";

import { passSchool } from "@/lib/wallet/artwork";
import { db } from "..";
import { hackerApplications, teamMembers, teams, users } from "../schema";

export const getHackerApplicationByUserId = async (userId: string) => {
  try {
    const [application] = await db
      .select()
      .from(hackerApplications)
      .where(eq(hackerApplications.userId, userId));
    return application;
  } catch (error) {
    console.error(
      "Error fetching application in getApplicationByID function: ",
      error,
    );
    return null;
  }
};

export const getPassSchool = async (userId: string, role: string) => {
  if (role !== "hacker") return "";
  const application = await getHackerApplicationByUserId(userId);
  return passSchool(role, application?.school);
};

const closed = {
  success: false,
  status: 409,
  message: "This application can no longer be edited.",
} as const;

// Check team eligibility before copying a pending resume, then recheck it
// under the submission transaction's locks in case membership changed.
export function checkTeamSubmission(userId: string) {
  return db.transaction(async (tx) => {
    await tx.execute(sql`SET LOCAL lock_timeout = '500ms'`);
    return applicationTeam(tx, userId, true);
  });
}

async function applicationTeam(
  tx: Pick<typeof db, "select">,
  userId: string,
  validate: boolean,
) {
  // Only load the applicant's answers and membership, never the owner's
  // whole team dashboard or its list of pending requests.
  const [membership] = await tx
    .select({
      teamId: teamMembers.teamId,
      mars: teamMembers.marsAnswer,
      essay: teams.essay,
    })
    .from(teamMembers)
    .innerJoin(teams, eq(teams.id, teamMembers.teamId))
    .where(eq(teamMembers.userId, userId))
    .for("share");

  if (validate) {
    const members = membership
      ? await tx
          .select({ id: teamMembers.userId })
          .from(teamMembers)
          .where(eq(teamMembers.teamId, membership.teamId))
          .limit(MIN_TEAM_APPLY)
          .for("share")
      : [];
    if (members.length < MIN_TEAM_APPLY) {
      return {
        success: false,
        status: 400,
        message: `A team application needs at least ${MIN_TEAM_APPLY} people, including you.`,
      } as const;
    }
    const message = teamAnswerError(
      membership.mars || "",
      membership.essay || "",
    );
    if (message) return { success: false, status: 400, message } as const;
  }

  return { success: true, isTeam: Boolean(membership) } as const;
}

export async function writeApplication(
  userId: string,
  values: THackerApplicationDraft,
  submissionStatus: "draft" | "submitted",
) {
  return db.transaction(async (tx) => {
    await tx.execute(sql`SET LOCAL lock_timeout = '500ms'`);
    await tx.execute(sql`SET LOCAL statement_timeout = '3s'`);

    // Lock even when there is no draft yet. Never replace an organizer's
    // decision based on the account status read earlier by Auth.js.
    const [account] = await tx
      .select({ email: users.email })
      .from(users)
      .where(
        and(
          eq(users.id, userId),
          eq(users.role, "unassigned"),
          eq(users.applicationStatus, "not_applied"),
        ),
      )
      .for("update");
    if (!account) return closed;

    const team = await applicationTeam(
      tx,
      userId,
      submissionStatus === "submitted" && values.applicationType === "team",
    );
    if (!team.success) return team;

    const data = {
      ...toApplicationRow(values, userId, account.email, team.isTeam),
      submittedAt: submissionStatus === "submitted" ? new Date() : null,
      submissionStatus,
    };
    const [written] = await tx
      .insert(hackerApplications)
      .values(data)
      .onConflictDoUpdate({
        target: hackerApplications.userId,
        set: { ...data, updatedAt: new Date() },
        setWhere: eq(hackerApplications.submissionStatus, "draft"),
      })
      .returning({ id: hackerApplications.id, submittedAt: hackerApplications.submittedAt });
    if (!written) return closed;

    if (submissionStatus === "submitted") {
      await tx
        .update(users)
        .set({ applicationStatus: "pending", updatedAt: new Date() })
        .where(eq(users.id, userId));
    }
    const job =
      submissionStatus === "submitted"
        ? await enqueue(tx, "application", userId, written.id)
        : undefined;
    return { success: true, job, receipt: written.id, submittedAt: written.submittedAt } as const;
  });
}

export async function submittedReceipt(userId: string) {
  const [receipt] = await db
    .select({ id: hackerApplications.id, submittedAt: hackerApplications.submittedAt })
    .from(hackerApplications)
    .where(
      and(
        eq(hackerApplications.userId, userId),
        eq(hackerApplications.submissionStatus, "submitted"),
      ),
    );
  return receipt;
}
