"use client";

import { LiveProvider, useSnapshot, type Initial } from "@/lib/judging/client/snapshot";
import type { DisplayView } from "@/lib/judging/snapshots/display";
import { formatTime } from "@/lib/judging/time";
import { cn } from "@/lib/utils";

import { PhaseClock, Strip } from "../bits";
import { StaleBar } from "../Frame";

/** A screen in a hallway. Sized by its own width, read from across the room. */
export function Display({ slug, initial }: { slug: string; initial: Initial<DisplayView> }) {
  const live = useSnapshot<DisplayView>(`/api/judging/display/${slug}`, initial, 2500);
  const { data } = live;
  return (
    <LiveProvider live={live}>
      <main className="flex min-h-svh flex-col bg-background">
        <StaleBar />
        <h1 className="px-[2.5vw] pt-[2vh] font-display text-[clamp(3rem,8vw,9rem)] leading-none text-textPrimary">
          {data.room}
        </h1>
        <div
          className="grid flex-1 divide-border max-md:divide-y md:auto-cols-fr md:grid-flow-col md:divide-x"
        >
          {data.pairs.map((pair) => (
            <section key={pair.label} className="flex min-w-0 flex-col gap-[3vh] px-[2.5vw] py-[2.5vh]">
              <div className="flex flex-wrap items-baseline justify-between gap-x-4">
                <h2 className="font-display text-[clamp(2rem,3.5vw,4rem)] leading-none text-textPrimary">{pair.label}</h2>
                {pair.delayMs >= 60_000 ? (
                  <p className="text-[clamp(1rem,1.4vw,1.75rem)] font-medium text-goldInk">
                    {Math.round(pair.delayMs / 60_000)} min late
                  </p>
                ) : null}
              </div>

              <div className={cn("-mx-[1vw] rounded-2xl px-[1.2vw] py-[2vh]", pair.now ? "bg-ink text-white" : "border border-border")}>
                <h3 className="text-[clamp(1rem,1.3vw,1.6rem)] font-medium">Now presenting</h3>
                {pair.now ? (
                  <>
                    <Team team={pair.now} className="text-[clamp(1.5rem,2.4vw,3rem)]" />
                    <div className="mt-[1.5vh] text-[clamp(1rem,1.4vw,1.75rem)]">
                      {/* Scoring is private, so the public clock stops before it. */}
                      <PhaseClock clock={pair.now} startAt={pair.now.startAt} className="text-[clamp(2.5rem,5vw,6rem)] leading-none" after="Finishing up" />
                    </div>
                    <div className="mt-[1.2vh]">
                      <Strip clock={pair.now} startAt={pair.now.startAt} className="h-[1.2vh]" />
                    </div>
                  </>
                ) : (
                  <p className="mt-1 text-[clamp(1.25rem,2vw,2.5rem)] text-textMuted">Nobody yet</p>
                )}
              </div>

              <div>
                <h3 className="text-[clamp(1rem,1.3vw,1.6rem)] font-medium text-primary">Up next</h3>
                {pair.next ? (
                  <div className="flex items-baseline justify-between gap-4 text-textPrimary">
                    <Team team={pair.next} className="text-[clamp(1.25rem,2vw,2.5rem)]" />
                    <p className="shrink-0 font-display text-[clamp(1.75rem,2.6vw,3.25rem)] tabular-nums">
                      {formatTime(pair.next.startAt)}
                    </p>
                  </div>
                ) : (
                  <p className="text-[clamp(1.25rem,2vw,2.5rem)] text-textMuted">
                    {data.open ? "No one waiting" : "Schedule isn't out yet"}
                  </p>
                )}
              </div>

              {pair.wait.length ? (
                <div>
                  <h3 className="text-[clamp(1rem,1.3vw,1.6rem)] font-medium">Please wait</h3>
                  <ul className="divide-y divide-border text-[clamp(1rem,1.4vw,1.75rem)]">
                    {pair.wait.map((team) => (
                      <li key={team.number} className="flex justify-between gap-4 py-[0.8vh]">
                        <span className="truncate">
                          {team.number} {team.name}
                        </span>
                        <span className="shrink-0 tabular-nums">{formatTime(team.startAt)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </section>
          ))}
        </div>
      </main>
    </LiveProvider>
  );
}

function Team({ team, className }: { team: { number: number; name: string }; className?: string }) {
  return (
    <p className={cn("line-clamp-2 min-w-0 leading-tight font-medium break-words", className)}>
      {team.number} {team.name}
    </p>
  );
}
