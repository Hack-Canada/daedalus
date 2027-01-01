import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";

import { db } from "@/lib/db";
import { JudgingError, missing } from "@/lib/judging/errors";
import { errorResponse, readJson, requireSameOrigin } from "@/lib/judging/http";
import { getActiveEvent } from "@/lib/judging/principal";
import { SPONSOR_COOKIE } from "@/lib/judging/session";
import {
  closeSponsorSession,
  openSponsorSession,
} from "@/lib/judging/sponsor-session";

const Body = z.object({
  sponsorId: z.string().min(1).max(64),
  code: z.string().min(1).max(40),
});

export async function POST(req: Request) {
  try {
    requireSameOrigin(req);
    const event = await getActiveEvent(db);
    if (!event) throw missing("Judging isn't set up yet.");
    const body = Body.safeParse(await readJson(req, 1000));
    if (!body.success)
      throw new JudgingError("Choose your company and enter the code.");
    const address =
      req.headers.get("x-real-ip") ??
      req.headers.get("x-forwarded-for")?.split(",")[0].trim() ??
      "unknown";
    const { token, expiresAt } = await openSponsorSession(
      db,
      event.id,
      address,
      body.data,
    );
    (await cookies()).set(SPONSOR_COOKIE, token, {
      httpOnly: true,
      sameSite: "strict",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      expires: expiresAt,
    });
    return NextResponse.json({});
  } catch (error) {
    return errorResponse(error);
  }
}

export async function DELETE(req: Request) {
  try {
    requireSameOrigin(req);
    const jar = await cookies();
    const token = jar.get(SPONSOR_COOKIE)?.value;
    if (token) await closeSponsorSession(db, token);
    jar.delete(SPONSOR_COOKIE);
    return NextResponse.json({});
  } catch (error) {
    return errorResponse(error);
  }
}
