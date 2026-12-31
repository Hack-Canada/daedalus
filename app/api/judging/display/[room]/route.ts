import { db } from "@/lib/db";
import { takeSlot } from "@/lib/judging/admission";
import { missing } from "@/lib/judging/errors";
import { errorResponse } from "@/lib/judging/http";
import { serveView } from "@/lib/judging/live/serve";
import { getActiveEvent } from "@/lib/judging/principal";
import { displayRoom, displayView } from "@/lib/judging/snapshots/display";

export const dynamic = "force-dynamic";

/** Public. Everything it returns is meant for a screen in a hallway. */
export async function GET(
  req: Request,
  { params }: { params: Promise<{ room: string }> },
) {
  let release: (() => void) | undefined;
  try {
    release = takeSlot("read");
    const event = await getActiveEvent(db);
    const { room } = await params;
    const found = event && (await displayRoom(db, event.id, room));
    if (!found) throw missing("No screen for that room.");
    return await serveView(req, db, event, {
      name: "display",
      // The name is read before the versions, so it is part of the check too.
      params: `${room}|${found.name}`,
      who: null,
      topics: ["event", "display", `room:${found.id}`],
      build: (now) => displayView(db, event, found, now),
    });
  } catch (error) {
    return errorResponse(error);
  } finally {
    release?.();
  }
}
