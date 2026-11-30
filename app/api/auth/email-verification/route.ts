import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";

import { db } from "@/lib/db";
import {
  deleteVerificationTokenById,
  getVerificationTokenById,
} from "@/lib/db/queries/email-verification-tokens";
import { isUserEmailVerified } from "@/lib/db/queries/user";
import { users } from "@/lib/db/schema";

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const email = searchParams.get("email");

    if (!email) {
      return NextResponse.json(
        { error: "Email is required" },
        { status: 400 },
      );
    }

    const verified = await isUserEmailVerified(email);

    return NextResponse.json({ verified }, { status: 200 });
  } catch (error) {
    console.error("Error checking email verification status:", error);
    return NextResponse.json(
      { error: "Failed to check verification status" },
      { status: 500 },
    );
  }
}

class VerificationError extends Error {}

export async function POST(request: Request) {
  try {
    const { code, token } = await request.json();

    if (!code || !token) {
      return NextResponse.json(
        { error: "Code and token are required" },
        { status: 400 },
      );
    }

    // Use transaction for atomic operations
    await db.transaction(async (tx) => {
      // Find the email verification token
      const verificationToken = await getVerificationTokenById(token, tx);

      if (!verificationToken) {
        throw new VerificationError("Invalid or expired token");
      }

      // Verify the code
      if (verificationToken.code !== code) {
        throw new VerificationError("Invalid verification code");
      }

      // Update user's email verification status
      await tx
        .update(users)
        .set({ emailVerified: new Date() })
        .where(eq(users.email, verificationToken.email));

      // Delete the email verification token
      await deleteVerificationTokenById(token, tx);
    });

    return NextResponse.json(
      { message: "Email verified successfully. Please sign in." },
      { status: 200 },
    );
  } catch (error) {
    if (error instanceof VerificationError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    console.error("Error verifying email:", error);
    return NextResponse.json(
      { error: "Failed to verify email" },
      { status: 500 },
    );
  }
}
