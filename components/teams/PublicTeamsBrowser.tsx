"use client";

import { useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { Search } from "lucide-react";

import { ApplicantShare, PublicTeamCard } from "@/lib/apply/team-types";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";

import { JoinRequestButton } from "./JoinRequestButton";
import { SpotsMeter } from "./SpotsMeter";

export function PublicTeamsBrowser({
  teams,
  share,
  open,
}: {
  teams: PublicTeamCard[];
  share: ApplicantShare;
  open: boolean;
}) {
  const [query, setQuery] = useState("");
  const [openOnly, setOpenOnly] = useState(true);
  const [acceptedOnly, setAcceptedOnly] = useState(true);
  const matched = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return teams.filter((team) => {
      if (openOnly && team.spotsLeft <= 0) return false;
      if (!needle) return true;
      return `${team.name} ${team.lookingFor}`.toLowerCase().includes(needle);
    });
  }, [teams, query, openOnly]);
  const shown = useMemo(
    () =>
      acceptedOnly ? matched.filter((team) => team.mostlyAccepted) : matched,
    [matched, acceptedOnly],
  );
  const waitingOnGrades =
    acceptedOnly &&
    shown.length === 0 &&
    matched.some((team) => team.awaitingGrade);

  if (teams.length === 0) {
    return (
      <div className="flex flex-col items-center px-6 py-12 text-center">
        <Image
          src="/scenes/boat.webp"
          alt=""
          width={1000}
          height={345}
          className="motion-safe:animate-bob h-14 w-auto"
        />
        <p className="font-display text-textPrimary mt-4 text-2xl">
          No public teams yet
        </p>
        <p className="text-textMuted mt-1 max-w-sm">
          Be the first. Start a team and others will find it here.
        </p>
        <Button asChild className="mt-6 min-h-11">
          <Link href="/apply/teams/new">Start a team</Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative sm:max-w-sm sm:flex-1">
          <label htmlFor="team-search" className="sr-only">
            Search teams
          </label>
          <Search
            className="text-textMuted pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
            aria-hidden
          />
          <Input
            id="team-search"
            type="search"
            value={query}
            placeholder="Search names or skills"
            onChange={(event) => setQuery(event.target.value)}
            className="min-h-11 pl-9"
          />
        </div>
        <label
          htmlFor="open-spots"
          className="text-textPrimary flex min-h-11 items-center gap-3 text-sm"
        >
          <Switch
            id="open-spots"
            checked={openOnly}
            onCheckedChange={setOpenOnly}
          />
          Open spots only
        </label>
        <label
          htmlFor="accepted-teams"
          className="text-textPrimary flex min-h-11 items-center gap-3 text-sm"
        >
          <Switch
            id="accepted-teams"
            checked={acceptedOnly}
            onCheckedChange={setAcceptedOnly}
          />
          Accepted teams
        </label>
        <p
          className="text-textMuted text-sm sm:ml-auto"
          role="status"
          aria-live="polite"
        >
          {shown.length} {shown.length === 1 ? "team" : "teams"}
        </p>
      </div>
      {acceptedOnly && (
        <p className="text-textMuted text-sm">
          At least half the members are accepted. This list updates as
          acceptances go out.
        </p>
      )}

      {shown.length === 0 ? (
        <p className="border-border bg-surface text-textMuted rounded-2xl border border-dashed px-6 py-12 text-center">
          {waitingOnGrades
            ? "Applications are still being graded. Teams show up here once at least half their members are accepted."
            : acceptedOnly && matched.length > 0
              ? "No teams have at least half their members accepted yet. Turn off Accepted teams to see the rest."
              : `No teams match. Try another word${openOnly ? " or include full teams" : ""}${acceptedOnly ? " or turn off Accepted teams" : ""}.`}
        </p>
      ) : (
        <ul className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {shown.map((team, index) => (
            <li
              key={team.id}
              style={{ animationDelay: `${Math.min(index, 8) * 40}ms` }}
              className="animate-in fill-mode-both fade-in border-border bg-surface shadow-card hover:shadow-float flex flex-col justify-between gap-5 rounded-2xl border p-6 transition-shadow duration-300 motion-reduce:animate-none"
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-baseline gap-x-5 gap-y-1">
                  <h2 className="text-textPrimary text-xl font-bold tracking-tight break-words">
                    {team.name}
                  </h2>
                  <SpotsMeter memberCount={team.memberCount} />
                </div>
                <p
                  className={cn(
                    "mt-2 line-clamp-3 max-w-2xl",
                    team.lookingFor
                      ? "text-textSecondary"
                      : "text-textMuted italic",
                  )}
                >
                  {team.lookingFor || "No note on who they need yet."}
                </p>
                <p className="text-textMuted mt-2 truncate text-sm">
                  With {team.memberFirstNames.join(", ")}
                </p>
                <Link
                  href={`/apply/teams/browse/${team.id}`}
                  className="text-primary focus-visible:outline-primary mt-2 inline-flex min-h-11 items-center text-sm underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2"
                >
                  View members and contact links
                </Link>
              </div>
              <div className="border-border border-t pt-4">
                <JoinRequestButton
                  teamName={team.name}
                  share={share}
                  open={open}
                  teamId={team.id}
                  requestStatus={team.requestStatus}
                  requestId={team.requestId}
                  cooldownUntil={team.cooldownUntil}
                  full={team.spotsLeft <= 0}
                  mine={team.mine}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
