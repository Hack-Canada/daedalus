import { db } from "@/lib/db";
import { getActiveEvent } from "@/lib/judging/principal";
import { displayRooms } from "@/lib/judging/snapshots/display";

export const metadata = { title: "Room screens" };

export default async function Page() {
  const event = await getActiveEvent(db);
  const rooms = event ? await displayRooms(db, event.id) : [];
  return (
    <main className="mx-auto w-full max-w-lg px-4 py-10">
      <h1 className="text-4xl text-textPrimary">Room screens</h1>
      <ul className="mt-6 divide-y divide-border border-y border-border">
        {rooms.map((room) => (
          <li key={room.slug}>
            <a href={`/judging/display/${room.slug}`} className="block py-4 font-display text-4xl text-textPrimary hover:text-primary">
              {room.name}
            </a>
          </li>
        ))}
      </ul>
      {rooms.length ? null : <p>No rooms are set up yet.</p>}
    </main>
  );
}
