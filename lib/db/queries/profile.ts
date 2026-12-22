import { eq, sql } from "drizzle-orm";

import { db } from "@/lib/db";
import {
  hackerApplications,
  profileIntegrations,
  profiles,
  users,
} from "@/lib/db/schema";
import { Platform, ProfileFormData } from "@/lib/validations/profile";

export type ProfileWithUser = {
  id: string;
  bio: string | null;
  hobbies: string | null;
  skills: string[] | null;
  askMeAbout: string | null;
  integrations: {
    platform: Platform;
    url: string;
  }[];
  user: {
    id: string;
    name: string;
    role: string;
    image: string | null;
  };
};

export async function getProfileWithUser(
  userId: string,
): Promise<ProfileWithUser | null> {
  try {
    const profileResults = await db
      .select({
        id: profiles.id,
        bio: profiles.bio,
        hobbies: profiles.hobbies,
        skills: profiles.skills,
        askMeAbout: profiles.askMeAbout,
        user: {
          id: users.id,
          name: sql<string>`COALESCE(
            NULLIF(TRIM(CONCAT_WS(' ', ${hackerApplications.firstName}, ${hackerApplications.lastName})), ''),
            ${users.name}
          )`.as("name"),
          role: users.role,
          image: users.image,
        },
      })
      .from(profiles)
      .innerJoin(users, eq(profiles.userId, users.id))
      .leftJoin(hackerApplications, eq(users.id, hackerApplications.userId))
      .where(eq(profiles.userId, userId))
      .execute();

    if (!profileResults[0]) return null;

    const integrationResults = await db
      .select({
        platform: profileIntegrations.platform,
        url: profileIntegrations.url,
      })
      .from(profileIntegrations)
      .where(eq(profileIntegrations.profileId, profileResults[0].id))
      .execute();

    return {
      ...profileResults[0],
      integrations: integrationResults as {
        platform: Platform;
        url: string;
      }[],
    };
  } catch (error) {
    console.error("Error getting profile with user", error);
    return null;
  }
}

export async function upsertProfile(userId: string, data: ProfileFormData) {
  // Start a transaction to handle both profile and integrations
  return await db.transaction(async (tx) => {
    // Insert or update profile first
    const profileResult = await tx
      .insert(profiles)
      .values({
        userId,
        bio: data.bio,
        hobbies: data.hobbies,
        skills: data.skills,
        askMeAbout: data.askMeAbout,
      })
      .onConflictDoUpdate({
        target: profiles.userId,
        set: {
          bio: data.bio,
          hobbies: data.hobbies,
          skills: data.skills,
          askMeAbout: data.askMeAbout,
          updatedAt: new Date(),
        },
      })
      .returning();

    const profile = profileResult[0];

    // Delete existing integrations for this profile
    await tx
      .delete(profileIntegrations)
      .where(eq(profileIntegrations.profileId, profile.id));

    // Insert new integrations
    if (data.integrations.length > 0) {
      await tx.insert(profileIntegrations).values(
        data.integrations.map((integration) => ({
          profileId: profile.id,
          platform: integration.platform,
          url: integration.url,
        })),
      );
    }
  });
}
