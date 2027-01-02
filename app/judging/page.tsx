import { redirect } from "next/navigation";
import { auth } from "@/auth";

import { db } from "@/lib/db";
import { canBootstrap } from "@/lib/judging/bootstrap";
import { getActiveEvent } from "@/lib/judging/principal";
import { getJudging } from "@/lib/judging/session";
import { CreateEvent } from "@/components/judging/CreateEvent";

/** Sends each person to their own screen, or offers a choice when they have two. */
export default async function Page() {
  const session = await auth();
  const judging = await getJudging();
  if (await canBootstrap(db, session?.user?.id ?? null))
    return <CreateEvent existing={(await getActiveEvent(db))?.name ?? null} />;
  if (!judging)
    return (
      <Notice title="Judging isn't set up yet">
        <a href="/" className="text-primary underline underline-offset-4">
          Back to the portal
        </a>
      </Notice>
    );
  const { who } = judging;
  const kinds = new Set(who.staff.map((s) => s.kind));
  const places: [string, string][] = [];
  if (kinds.has("lead") || kinds.has("organizer")) places.push(["/judging/ops", "Run judging"]);
  if (kinds.has("judge")) places.push(["/judging/judge", "Judge demos"]);
  if (kinds.has("reviewer")) places.push(["/judging/review", "Review a sponsor track"]);
  if (kinds.has("timekeeper")) places.push(["/judging/volunteer", "Run a room's clock"]);
  if (who.sponsor) places.push(["/judging/sponsor", "Sponsor entries"]);
  if (who.user && (who.user.projectId || who.user.role === "hacker")) places.push(["/judging/team", "Your project"]);

  if (places.length === 1) redirect(places[0][0]);
  if (who.needsGoogle) redirect("/judging/enter");
  if (!places.length)
    return (
      <Notice title="Nothing here for this account">
        <p>
          You&apos;re signed in as {who.user?.email}. Ask an organizer to add this address, or{" "}
          <a href="/judging/enter" className="text-primary underline underline-offset-4">
            use another account
          </a>
          .
        </p>
      </Notice>
    );
  return (
    <main className="mx-auto w-full max-w-lg px-4 py-12">
      <h1 className="text-4xl text-textPrimary">Judging</h1>
      <ul className="mt-6 divide-y divide-border border-y border-border">
        {places.map(([href, label]) => (
          <li key={href}>
            <a href={href} className="block py-4 text-xl font-medium text-textPrimary hover:text-primary">
              {label}
            </a>
          </li>
        ))}
      </ul>
    </main>
  );
}

function Notice({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <main className="mx-auto w-full max-w-lg px-4 py-16">
      <h1 className="text-4xl text-textPrimary">{title}</h1>
      <div className="mt-3">{children}</div>
    </main>
  );
}
