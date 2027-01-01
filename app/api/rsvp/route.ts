import { enqueue } from "@/lib/emails/enqueue";
import { wakeDelivery } from "@/lib/emails/delivery";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/auth";
import { and, eq } from "drizzle-orm";

import { db } from "@/lib/db";
import { getTravelSummary } from "@/lib/db/queries/travel";
import { getUserById } from "@/lib/db/queries/user";
import { rsvp, users } from "@/lib/db/schema";
import { getPhaseState } from "@/lib/phase";
import { rsvpFormSchema } from "@/lib/validations/rsvp-form";
import { rsvpDaysLeft } from "@/lib/rsvp-window";

type RsvpResponse = {
  success?: boolean;
  error?: string;
  alert?: string;
};

export async function POST(req: Request) {
  try {
    const currentUser = await getCurrentUser();

    if (!currentUser || !currentUser.id) {
      return NextResponse.json<RsvpResponse>({
        error: "You must be logged in to RSVP.",
      });
    }

    const userId = currentUser.id;

    // Check if RSVP is allowed based on current phase
    const { features } = await getPhaseState();
    if (!features.rsvpAccess) {
      return NextResponse.json<RsvpResponse>({
        error: "RSVP is not available at this time.",
      });
    }

    const travel = await getTravelSummary(userId);
    const body = await req.json();
    const coversTravel = travel?.decision === "approved";
    const validatedFields = rsvpFormSchema(coversTravel).safeParse(body);

    if (!validatedFields.success) {
      return NextResponse.json<RsvpResponse>({
        error: "Invalid fields provided.",
      });
    }

    const rsvpData = validatedFields.data;

    // Fetch the user from the database
    const existingUser = await getUserById(userId);

    if (!existingUser) {
      return NextResponse.json<RsvpResponse>({
        error: "User not found.",
      });
    }

    // Accepted people are still unassigned. Submitting this form sets role to hacker.
    // Judges, organizers and other staff keep the role they already have.
    const canRsvp =
      existingUser.applicationStatus === "accepted" && existingUser.role === "unassigned";

    if (!canRsvp) {
      return NextResponse.json<RsvpResponse>({
        error: "You do not have the required permissions to RSVP.",
      });
    }

    if (existingUser.acceptedAt && rsvpDaysLeft(existingUser.acceptedAt) < 0) {
      return NextResponse.json<RsvpResponse>({
        error: "The RSVP window has closed.",
      });
    }

    // Start a db transaction
    const job = await db.transaction(async (tx) => {
      // Update user's role to hacker
      const [changed] = await tx
        .update(users)
        .set({
          role: "hacker",
          rsvpAt: new Date(),
        })
        .where(
          and(
            eq(users.id, userId),
            eq(users.applicationStatus, "accepted"),
            eq(users.role, "unassigned"),
          ),
        )
        .returning({ id: users.id });
      if (!changed) return;

      const rsvpInsertData = {
        userId,
        emergencyContactName: rsvpData.emergencyContactName,
        relationshipToParticipant: rsvpData.relationshipToParticipant,
        emergencyContactPhoneNumber: rsvpData.emergencyContactPhoneNumber,
        alternativePhoneNumber: rsvpData.alternativePhoneNumber || null,
        dietaryRestrictions: rsvpData.dietaryRestrictions
          ? rsvpData.dietaryRestrictions.value === "Other (please specify)" ||
            rsvpData.dietaryRestrictions.value === "Allergies (please specify)"
            ? `${rsvpData.dietaryRestrictions.value.replace(" (please specify)", "")}: ${rsvpData.dietaryRestrictions.customValue}`
            : rsvpData.dietaryRestrictions.value
          : null,
        tshirtSize: rsvpData.tshirtSize,
        agreeToTerms: rsvpData.agreeToTerms,
        travelTermsAgreed: coversTravel,
        mediaConsent: rsvpData.mediaConsent,
      };

      await tx.insert(rsvp).values(rsvpInsertData);

      return enqueue(tx, "rsvp", userId, crypto.randomUUID());
    });
    if (!job)
      return NextResponse.json(
        { success: false, error: "This RSVP has already changed." },
        { status: 409 },
      );
    wakeDelivery(job);
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("ERROR FROM RSVP API - INTERNAL SERVER ERROR", error);
    return NextResponse.json<RsvpResponse>({
      error: "An unexpected error occurred. Please try again.",
    });
  }
}