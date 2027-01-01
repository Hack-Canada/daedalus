import { NextRequest, NextResponse } from "next/server";

import { ApiResponse } from "@/types/api";
import { publicAdmission } from "@/lib/admission";
import { db } from "@/lib/db";
import { mailingListSubscribers } from "@/lib/db/schema";
import { portalBody } from "@/lib/portal-body";
import { withPortalCapacity } from "@/lib/portal-capacity";
import { MailingListSchema } from "@/lib/validations/mailing-list";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: corsHeaders });
}

async function handle(req: NextRequest): Promise<NextResponse<ApiResponse>> {
  try {
    const body = await portalBody(req, 2048);
    if (body instanceof NextResponse) return body;
    const validated = MailingListSchema.safeParse(body);

    if (!validated.success) {
      return NextResponse.json(
        {
          success: false,
          message: "Please enter a valid email address",
        },
        { status: 400, headers: corsHeaders },
      );
    }

    const email = validated.data.email.toLowerCase();

    if (!(await publicAdmission(req, "mailing", email)))
      return NextResponse.json(
        { success: false, message: "Please try later." },
        { status: 429, headers: { ...corsHeaders, "Retry-After": "120" } },
      );
    await db
      .insert(mailingListSubscribers)
      .values({ email })
      .onConflictDoNothing();

    return NextResponse.json(
      {
        success: true,
        message: "You're on the list! We'll be in touch.",
      },
      { headers: corsHeaders },
    );
  } catch (error) {
    console.error("Error during mailing list signup:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Something went wrong, please try again.",
      },
      { status: 500, headers: corsHeaders },
    );
  }
}

export const POST = withPortalCapacity(handle);
