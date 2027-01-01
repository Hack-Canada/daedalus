import { notFound } from "next/navigation";

import { db } from "@/lib/db";
import { databaseNow } from "@/lib/judging/command";
import { getActiveEvent } from "@/lib/judging/principal";
import { displayRoom, displayView } from "@/lib/judging/snapshots/display";
import { Display } from "@/components/judging/display/Display";

export const metadata = { title: "Room screen" };

export default async function Page({ params }: { params: Promise<{ room: string }> }) {
  const event = await getActiveEvent(db);
  if (!event) notFound();
  const { room } = await params;
  const found = await displayRoom(db, event.id, room);
  if (!found) notFound();
  const now = await databaseNow(db, event);
  const data = await displayView(db, event, found, now);
  return <Display slug={room} initial={{ data, now: now.getTime() }} />;
}
