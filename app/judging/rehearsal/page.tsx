import { notFound } from "next/navigation";
import { and, eq, isNull } from "drizzle-orm";

import { db } from "@/lib/db";
import { judgingRooms, judgingSponsors, judgingStaff, judgingStations } from "@/lib/db/schema";
import { databaseNow } from "@/lib/judging/command";
import { rehearsalEnabled } from "@/lib/judging/guard";
import { getActiveEvent, isRehearsal } from "@/lib/judging/principal";
import { Rehearsal } from "@/components/judging/Rehearsal";

export const metadata = { title: "Rehearsal" };

export default async function Page() {
  if (!rehearsalEnabled()) notFound();
  const event = await getActiveEvent(db);
  if (!event || !isRehearsal(event)) notFound();
  const [{ rehearsalCode }, staff, sponsors, now] = await Promise.all([
    import("@/lib/judging/rehearsal/data"),
    db
      .select({
        id: judgingStaff.userId,
        kind: judgingStaff.kind,
        name: judgingStaff.name,
        label: judgingStations.label,
        room: judgingRooms.name,
      })
      .from(judgingStaff)
      .leftJoin(judgingStations, eq(judgingStations.id, judgingStaff.stationId))
      .leftJoin(judgingRooms, eq(judgingRooms.id, judgingStations.roomId))
      .where(and(eq(judgingStaff.eventId, event.id), isNull(judgingStaff.revokedAt)))
      .orderBy(judgingStaff.id),
    db
      .select({ id: judgingSponsors.id, name: judgingSponsors.name })
      .from(judgingSponsors)
      .where(eq(judgingSponsors.eventId, event.id))
      .orderBy(judgingSponsors.sortOrder),
    databaseNow(db, event),
  ]);
  return (
    <Rehearsal
      now={now.getTime()}
      staff={staff.map((s) => ({ ...s, place: s.room ? `${s.room}, ${s.label}` : "" }))}
      sponsors={sponsors.map((s) => ({ ...s, code: rehearsalCode(s.name) }))}
    />
  );
}
