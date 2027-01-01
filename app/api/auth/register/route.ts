import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";

import { ApiResponse } from "@/types/api";
import { consumeAcceptanceGrant } from "@/lib/acceptance-grant";
import { allow, busy, publicAdmission } from "@/lib/admission";
import { db } from "@/lib/db";
import { verification } from "@/lib/db/queries/email-verification-tokens";
import { getUserByEmail } from "@/lib/db/queries/user";
import { users } from "@/lib/db/schema";
import { wakeDelivery } from "@/lib/emails/delivery";
import { getPhaseState } from "@/lib/phase";
import { portalBody } from "@/lib/portal-body";
import { withPortalCapacity } from "@/lib/portal-capacity";
import { registerSchema } from "@/lib/validations/register";

async function handle(req: Request): Promise<NextResponse<ApiResponse>> {
  try {
    const body = await portalBody(req);
    if (body instanceof NextResponse) return body;

    const validation = registerSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json({
        success: false,
        message: validation.error.errors[0].message,
      });
    }

    const { email: validatedEmail, name, password } = validation.data;

    const email = validatedEmail.toLowerCase();

    if (!(await publicAdmission(req, "register", email))) return busy(120);
    const browser = req.headers.get("X-Registration-Browser");
    if (
      browser &&
      browser.length <= 64 &&
      !(await allow("register-browser", browser, 5, 600))
    )
      return busy(120);
    // Check if user registration is enabled based on current phase
    const { features } = await getPhaseState();
    if (!features.userRegistration) {
      // In production, allow only @hackcanada.org emails when registration is disabled
      if (process.env.NODE_ENV === "production") {
        if (!email.endsWith("@hackcanada.org")) {
          return NextResponse.json({
            success: false,
            message:
              "Registrations are currently disabled. Reach out to hi@hackcanada.org if you think this is an error.",
          });
        }
      } else {
        // In non-production, show friendly message
        return NextResponse.json({
          success: false,
          message: "Registrations are not open yet. Please check back later.",
        });
      }
    }

    const existingUser = await getUserByEmail(email);

    if (existingUser) {
      return NextResponse.json({
        success: false,
        message:
          "Failed to create account. Account may already exist, or the provided email is invalid.",
      });
    }

    if (
      !(await allow("registration-minute", "all", 20, 60)) ||
      !(await allow("registration-hour", "all", 300, 3600))
    )
      return busy(60);
    const hashedPassword = await bcrypt.hash(password, 10);
    const result = await db.transaction(async (tx) => {
      const [created] = await tx
        .insert(users)
        .values({
          name,
          email,
          password: hashedPassword,
        })
        .returning({ id: users.id });

      await consumeAcceptanceGrant(created.id, email, tx);

      const result = await verification(tx, email);
      if (!result?.job) throw new Error("Verification temporarily unavailable");
      return result;
    });
    wakeDelivery(result.job!);
    return NextResponse.json({
      success: true,
      message:
        "Account created successfully! Redirecting to email verification...",
      data: {
        verificationToken: result.token,
      },
    });
  } catch (error) {
    console.error(
      "Registration unavailable",
      error instanceof Error ? error.name : "unknown",
    );

    return NextResponse.json({
      success: false,
      message: "Something went wrong. Please try again later.",
    });
  }
}

export const POST = withPortalCapacity(handle);
