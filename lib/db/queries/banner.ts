import { and, eq, gt, isNull, or } from "drizzle-orm";

import {
  LOGGED_OUT_VIEWER,
  matchesAudience,
  type BannerViewer,
} from "@/lib/banner-audience";

import { db } from "..";
import { banners, hackerApplications, teamMembers, users } from "../schema";

async function loadViewer(userId: string): Promise<BannerViewer> {
  const [row] = await db
    .select({
      role: users.role,
      applicationStatus: users.applicationStatus,
      rsvpAt: users.rsvpAt,
      submissionStatus: hackerApplications.submissionStatus,
      applicationId: hackerApplications.id,
      travelDecision: hackerApplications.travelDecision,
      teamUserId: teamMembers.userId,
    })
    .from(users)
    .leftJoin(hackerApplications, eq(hackerApplications.userId, users.id))
    .leftJoin(teamMembers, eq(teamMembers.userId, users.id))
    .where(eq(users.id, userId))
    .limit(1);

  if (!row) {
    return { ...LOGGED_OUT_VIEWER, loggedIn: true };
  }

  return {
    loggedIn: true,
    role: row.role,
    applicationStatus: row.applicationStatus,
    submissionStatus: row.submissionStatus,
    hasApplication: row.applicationId != null,
    rsvpAt: row.rsvpAt,
    travelDecision: row.travelDecision,
    hasTeam: row.teamUserId != null,
  };
}

export const getActiveBanners = async (userId?: string | null) => {
  try {
    const activeBanners = await db
      .select()
      .from(banners)
      .where(
        and(
          eq(banners.isActive, true),
          or(isNull(banners.expiresAt), gt(banners.expiresAt, new Date())),
        ),
      );

    const needsViewer = activeBanners.some(
      (banner) => (banner.audience?.length ?? 0) > 0,
    );
    if (!needsViewer) return activeBanners;

    const viewer = userId ? await loadViewer(userId) : LOGGED_OUT_VIEWER;
    return activeBanners.filter((banner) =>
      matchesAudience(banner.audience, viewer),
    );
  } catch (error) {
    console.error("Error fetching active banners:", error);
    return [];
  }
};
