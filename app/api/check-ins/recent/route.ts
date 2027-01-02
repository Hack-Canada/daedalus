import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";

import { checkInToken, type RecentCheckIn } from "@/lib/check-in-feed";
import { db } from "@/lib/db";
import { checkIns } from "@/lib/db/schema";

export const dynamic = "force-dynamic";

/**
 * Everyone scanned in the last few minutes, for phones waiting to turn green.
 *
 * Every phone asks for this same address, so Vercel's CDN answers nearly all of
 * them and this runs a few times a second however many are waiting. That only
 * works while the response is identical for everyone: no session, no cookies.
 */
export async function GET() {
  let recent: RecentCheckIn[] = [];
  try {
    const rows = await db
      .select({
        userId: checkIns.userId,
        event: checkIns.eventName,
        createdAt: checkIns.createdAt,
      })
      .from(checkIns)
      .where(
        sql`${checkIns.createdAt} > CURRENT_TIMESTAMP - interval '3 minutes'`,
      );
    recent = rows.map((row) => ({
      token: checkInToken(row.userId),
      event: row.event,
      at: row.createdAt.getTime(),
    }));
  } catch (error) {
    // Still a 200: errors are not cached, and every waiting phone would then
    // hit a database that is already struggling.
    console.error("Recent check-ins error:", error);
  }

  return NextResponse.json(recent, {
    headers: { "Cache-Control": "public, max-age=0, s-maxage=1" },
  });
}
