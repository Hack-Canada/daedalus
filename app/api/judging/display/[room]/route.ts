import { db } from "@/lib/db";
import { databaseNow } from "@/lib/judging/command";
import { missing } from "@/lib/judging/errors";
import { errorResponse, snapshotResponse } from "@/lib/judging/http";
import { getActiveEvent } from "@/lib/judging/principal";
import { displayView } from "@/lib/judging/snapshots/display";

export const dynamic = "force-dynamic";

/** Public. Everything it returns is meant for a screen in a hallway. */
export async function GET(
  req: Request,
  { params }: { params: Promise<{ room: string }> },
) {
  try {
    const event = await getActiveEvent(db);
    const { room } = await params;
    const now = event && (await databaseNow(db, event));
    const data = now && (await displayView(db, event, room, now));
    if (!data) throw missing("No screen for that room.");
    return snapshotResponse(req, `display|${room}`, now, data);
  } catch (error) {
    return errorResponse(error);
  }
}
