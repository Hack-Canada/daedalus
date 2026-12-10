import Link from "next/link";
import { Check } from "lucide-react";

import { MAX_TEAM_SIZE } from "@/config/apply";
import { rsvpKeepSpotSentence } from "@/lib/rsvp-window";
import { cn } from "@/lib/utils";

export type TeamSummary = { name: string; members: string[] } | null;

type Step = { title: string; text: string; done?: boolean; href?: string; cta?: string };

export function PrepChecklist({
  rsvped,
  team,
  travel,
  acceptedAt,
  className,
}: {
  rsvped: boolean;
  team: TeamSummary;
  travel: boolean;
  acceptedAt?: string | null;
  className?: string;
}) {
  const steps: Step[] = [
    rsvped
      ? { title: "RSVP", text: "Your spot is confirmed.", done: true }
      : {
          title: "RSVP",
          text: rsvpKeepSpotSentence(acceptedAt ? new Date(acceptedAt) : null),
          href: "/rsvp",
          cta: "RSVP now",
        },
    travel
      ? { title: "Book your travel", text: "Stay within your approved amount and keep every receipt.", href: "/travel", cta: "Travel page" }
      : { title: "Plan your trip", text: "Work out how you're getting to Toronto and back." },
    team
      ? { title: "Find a team", text: `You're on ${team.name}.`, done: true }
      : { title: "Find a team", text: `Up to ${MAX_TEAM_SIZE} people. Coming solo is fine too.`, href: "/apply/teams", cta: "Find a team" },
    { title: "Pack", text: "Laptop, charger, student ID and a water bottle." },
  ];

  return (
    <section className={cn("rounded-2xl border border-border bg-surface p-6 shadow-card md:p-7", className)}>
      <h2 className="font-display text-3xl leading-none text-textPrimary">Before you arrive</h2>
      <ol className="mt-6 grid gap-x-8 gap-y-5 sm:grid-cols-2">
        {steps.map((step, index) => (
          <li key={step.title} className="flex gap-3.5">
            <span
              className={cn(
                "grid size-8 shrink-0 place-items-center rounded-full text-sm font-bold",
                step.done ? "bg-mint text-success" : "border border-border bg-background text-textSecondary",
              )}
              aria-hidden
            >
              {step.done ? <Check className="size-4" strokeWidth={3} /> : index + 1}
            </span>
            <div className="min-w-0 pt-1">
              <p className={cn("font-bold", step.done ? "text-textSecondary" : "text-textPrimary")}>
                {step.title}
                {step.done && <span className="sr-only"> (done)</span>}
              </p>
              <p className="mt-0.5 text-sm leading-relaxed text-textMuted">{step.text}</p>
              {step.href && (
                <Link
                  href={step.href}
                  className="mt-1.5 inline-flex text-sm font-medium text-primary underline-offset-4 hover:underline"
                >
                  {step.cta}
                </Link>
              )}
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

export function TeamCard({ team }: { team: TeamSummary }) {
  const open = MAX_TEAM_SIZE - (team?.members.length ?? 0);

  return (
    <section className="relative flex h-full min-h-[220px] flex-col overflow-hidden rounded-2xl bg-linear-to-b from-[#2b8be6] via-[#1c74c9] to-[#155a9e] p-6 text-white shadow-card">
      <h2 className="font-display text-3xl leading-none">{team ? team.name : "Hacking solo?"}</h2>
      <p className="mt-2 text-sm leading-relaxed text-white/85">
        {team
          ? open > 0
            ? `${team.members.length} of ${MAX_TEAM_SIZE}. ${open} ${open === 1 ? "spot" : "spots"} open.`
            : `Your team is full.`
          : `Start a team or ask to join one. Teams are up to ${MAX_TEAM_SIZE} people.`}
      </p>

      <ul className="mt-5 flex -space-x-2" aria-label={team ? "Team members" : undefined}>
        {Array.from({ length: MAX_TEAM_SIZE }, (_, index) => {
          const name = team?.members[index];
          return (
            <li
              key={index}
              title={name}
              className={cn(
                "grid size-10 place-items-center rounded-full text-sm font-bold ring-2 ring-[#1c74c9]",
                name ? "bg-white text-[#155a9e]" : "border-2 border-dashed border-white/40 bg-transparent",
              )}
            >
              {name ? name.charAt(0).toUpperCase() : <span className="sr-only">Open spot</span>}
            </li>
          );
        })}
      </ul>

      <Link
        href="/apply/teams"
        className="mt-auto inline-flex w-fit rounded-full bg-white px-4 py-2 text-sm font-bold text-[#155a9e] transition-colors hover:bg-white/85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
      >
        {team ? "Open your team" : "Find a team"}
      </Link>
    </section>
  );
}

// ponytail: venue facts are hardcoded copy. Update here if the room or address changes.
const MAPS_URL = "https://www.google.com/maps/search/?api=1&query=Myhal+Centre+55+St+George+St+Toronto";

const ROUTE = [
  { stop: "Union Station", note: "Arriving by train, GO or the UP Express" },
  { stop: "Queen's Park station", note: "Line 1 north, 4 stops" },
  { stop: "Myhal Centre", note: "About 10 minutes west on foot" },
];

export function VenueCard({ className }: { className?: string }) {
  return (
    <section
      className={cn(
        "flex h-full flex-col gap-6 rounded-2xl border border-border bg-surface p-6 shadow-card md:p-7 lg:flex-row lg:items-center lg:gap-10",
        className,
      )}
    >
      <div className="lg:w-64 lg:shrink-0">
        <h2 className="font-display text-3xl leading-none text-textPrimary">Myhal Centre</h2>
        <p className="mt-2 text-sm leading-relaxed text-textSecondary">
          55 St. George Street
          <br />
          University of Toronto
        </p>
        <a
          href={MAPS_URL}
          target="_blank"
          rel="noreferrer"
          className="mt-4 inline-flex rounded-full border border-border px-4 py-2 text-sm font-bold text-textPrimary transition-colors hover:bg-backgroundMuted"
        >
          Open in Google Maps
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
      </div>

      <ol className="relative flex-1 space-y-4" aria-label="Getting here from Union Station">
        <span className="absolute top-3 bottom-3 left-[7px] w-1 rounded-full bg-[#f8c300]" aria-hidden />
        {ROUTE.map((step, index) => (
          <li key={step.stop} className="relative flex gap-4">
            <span
              className={cn(
                "mt-1 size-[18px] shrink-0 rounded-full border-[3px] border-[#f8c300] bg-surface",
                index === ROUTE.length - 1 && "border-textPrimary bg-textPrimary",
              )}
              aria-hidden
            />
            <p className="text-sm leading-snug">
              <span className="block font-bold text-textPrimary">{step.stop}</span>
              <span className="text-textMuted">{step.note}</span>
            </p>
          </li>
        ))}
      </ol>
    </section>
  );
}
