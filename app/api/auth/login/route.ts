import { NextRequest, NextResponse } from "next/server";
import { signIn } from "@/auth";
import { AuthError } from "next-auth";

import { ApiResponse } from "@/types/api";
import { portalBody } from "@/lib/portal-body";
import { withPortalCapacity } from "@/lib/portal-capacity";
import { LoginSchema } from "@/lib/validations/login";

async function handle(req: NextRequest): Promise<NextResponse<ApiResponse>> {
  try {
    const body = await portalBody(req);
    if (body instanceof NextResponse) return body;

    const validatedFields = LoginSchema.safeParse(body);

    if (!validatedFields.success) {
      return NextResponse.json({
        success: false,
        message: "Invalid email or password.",
      });
    }

    const { email: validatedEmail, password } = validatedFields.data;

    const email = validatedEmail.toLowerCase();

    const result = await signIn("credentials", {
      email,
      password,
      redirect: false,
    });

    if (
      !result ||
      (typeof result === "string" &&
        new URL(result, req.url).searchParams.has("error"))
    ) {
      return NextResponse.json({
        success: false,
        message: "Invalid email or password.",
      });
    }

    // Handle email verification redirect
    if (typeof result === "string" && result.includes("/email-verification")) {
      return NextResponse.json({
        success: false,
        message: "Email verification required. Please check your email.",
        data: {
          redirect: result,
        },
      });
    }

    // If everything is successful
    return NextResponse.json({
      success: true,
      message: "Welcome!",
    });
  } catch (error) {
    // Handling known errors
    if (error instanceof Error) {
      const { type } = error as AuthError;
      if (type === "CredentialsSignin") {
        return NextResponse.json({
          success: false,
          message: "Invalid email or password.",
        });
      }
    }

    // Any other unhandled errors
    return NextResponse.json({
      success: false,
      message: "Something went wrong, please try again.",
    });
  }
}

export const POST = withPortalCapacity(handle);
