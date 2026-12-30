"use client";

import { useState } from "react";
import { ChevronUp, X } from "lucide-react";

import { useAct, useNow, useSnapshot, type Initial } from "@/lib/judging/client/snapshot";
import type { Viewer } from "@/lib/judging/page";
import type { FinalsView } from "@/lib/judging/snapshots/judge";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

import { focusAfter } from "../bits";
import { Frame } from "../Frame";
import { Time } from "../PhaseField";
import { ProgramRow } from "./Program";
import { JUDGE_LINKS, Place } from "./Judge";
import { ScoreSync } from "./Scorecard";
import { Bottom } from "./Picks";

const PLACES = ["First", "Second", "Third"];

export function Finals({ viewer, initial }: { viewer: Viewer; initial: Initial<FinalsView> }) {
  const live = useSnapshot<FinalsView>("/api/judging/view/finals", initial, 4000);
  const { data } = live;
  return (
    <Frame viewer={viewer} live={live} links={JUDGE_LINKS} place={<Place room={data.room} pair={data.seat} />}
      className="mx-auto w-full max-w-5xl px-4 pt-6 pb-36 sm:px-8 lg:pt-8 [&_a]:scroll-mb-36 [&_button]:scroll-mb-36">
      <ScoreSync viewer={viewer} />
      {data.finalists === null ? (
        <div className="max-w-lg py-10">
          <h1 className="text-5xl text-textPrimary">Finals at <Time at={data.startsAt} /></h1>
          {data.needsPicks ? (
            <p role="status" className="mt-3 text-lg">Your room still needs to <a href="/judging/judge/picks" className="font-bold text-textPrimary underline underline-offset-4">submit its picks</a>.</p>
          ) : <p role="status" className="mt-3 text-lg">The schedule shows up here when organizers release the finalists. Stay close to Room {data.room}.</p>}
        </div>
      ) : <Ballot key={data.pair?.stationId} data={data} refresh={live.refresh} />}
    </Frame>
  );
}

type Open = Extract<FinalsView, { ballot: unknown }>;

function Ballot({ data, refresh }: { data: Open; refresh: () => Promise<void> }) {
  const { act, busy } = useAct(refresh);
  const filed = data.ballot?.ranking ?? [];
  const [draft, setDraft] = useState<{ ranking: string[]; revision: number } | null>(null);
  const now = useNow(1000);
  const [showBallot, setVoting] = useState(false);
  const voting = showBallot && !!data.pair && (!data.closed || filed.length > 0);
  const count = Math.min(3, data.finalists.length);
  // Once everyone has presented, nobody is behind anybody else.
  const done = data.finalists.every((f) => now >= Date.parse(f.endAt));
  const ranking = data.closed ? filed : draft?.ranking ?? filed;
  const revision = draft?.revision ?? data.ballot?.revision ?? 0;
  const edit = (next: string[]) => setDraft({ ranking: next, revision });
  const byId = new Map(data.finalists.map((f) => [f.projectId, f]));
  const same = ranking.length === filed.length && ranking.every((id, i) => id === filed[i]);

  const toggle = (projectId: string) =>
    edit(ranking.includes(projectId) ? ranking.filter((p) => p !== projectId) : [...ranking, projectId].slice(0, count));
  const moveUp = (index: number) => {
    const next = [...ranking];
    [next[index - 1], next[index]] = [next[index], next[index - 1]];
    focusAfter(`rank-${index - 1}`, () => edit(next));
  };
  const show = (ballot: boolean) => {
    focusAfter("finals-title", () => setVoting(ballot));
    window.scrollTo(0, 0);
  };

  return (
    <>
      <h1 id="finals-title" tabIndex={-1} className="text-4xl text-textPrimary outline-none">
        {!voting ? done ? "Finalists" : <>Finals at <Time at={data.startsAt} /></> : data.closed ? "Our submitted ballot" : count === 3 ? "Rank your top three" : "Rank the finalists"}
      </h1>
      {voting && data.pair && <p className="mt-1 text-lg">One ballot for {data.pair.judges.join(" and ")}</p>}
      <div className={cn("mt-5 gap-10", voting && !data.closed && "lg:grid lg:grid-cols-2 lg:items-start")}>
        {voting && (
          <ol className="grid gap-2 max-lg:mb-8">
            {PLACES.slice(0, count).map((place, i) => {
              const team = byId.get(ranking[i] ?? "");
              return (
                <li key={place} id={`rank-${i}`} tabIndex={-1} aria-label={team ? `${place}, ${team.name}` : place}
                  className={cn("flex min-h-20 items-center gap-4 rounded-lg px-4 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-primary", team ? "bg-primary text-onPrimary" : "border-2 border-dashed border-line text-textMuted")}>
                  <span aria-hidden className="clock-face w-8 shrink-0 text-6xl">{i + 1}</span>
                  <span className={cn("min-w-0 flex-1 text-lg leading-tight break-words", team && "text-xl font-bold")}>
                    {team ? team.name : "Choose from the list"}
                  </span>
                  {team && !data.closed ? (
                    <span className="-mr-2 flex [&_button]:text-current [&_button:hover]:bg-onPrimary/15 [&_button:hover]:text-current">
                      {i > 0 && <IconButton label={`Move ${team.name} up`} onClick={() => moveUp(i)}>
                        <ChevronUp className="size-6" />
                      </IconButton>}
                      <IconButton label={`Remove ${team.name}`} onClick={() => focusAfter(`rank-${ranking.length - 1}`, () => toggle(team.projectId))}>
                        <X className="size-6" />
                      </IconButton>
                    </span>
                  ) : null}
                </li>
              );
            })}
          </ol>
        )}
        {(!voting || !data.closed) && <ol className="divide-y divide-border border-y border-border">
          {data.finalists.map((f) => {
            const at = ranking.indexOf(f.projectId);
            const active = now >= Date.parse(f.startAt) && now < Date.parse(f.endAt);
            return voting ? (
              <li key={f.projectId} className="flex min-h-16 items-center gap-3 py-2">
                <span className={cn("min-w-0 flex-1 text-lg break-words text-textPrimary", at >= 0 && "font-bold")}>{f.name}</span>
                <Button variant={at >= 0 ? "default" : "outline"} className={cn("h-12 w-24 text-base", at < 0 && "border-line")}
                  aria-pressed={at >= 0} aria-label={at >= 0 ? `${PLACES[at]}, ${f.name}` : `Add ${f.name}`}
                  disabled={at < 0 && ranking.length === count} onClick={() => toggle(f.projectId)}>
                  {at >= 0 ? PLACES[at] : "Add"}
                </Button>
              </li>
            ) : <ProgramRow key={f.projectId} {...f} current={active} past={!done && now >= Date.parse(f.endAt)} note={active ? "Scheduled now" : undefined} />;
          })}
        </ol>}
      </div>
      <Bottom className="max-w-[60rem] flex-row items-center justify-end">
        {voting && <Button className="h-14 border-line px-3 text-base sm:px-4 sm:text-lg" variant="outline" onClick={() => show(false)}>Back to finals</Button>}
        {!data.pair ? <p>No active judging pair.</p> : data.closed && (voting || !filed.length) ? (
          <p className="flex h-14 items-center text-lg">Voting has closed.</p>
        ) : !voting ? (
          <Button className="h-14 flex-1 text-lg font-bold sm:min-w-72 sm:flex-none" onClick={() => show(true)}>
            {filed.length ? "View our ballot" : "Rank finalists"}
          </Button>
        ) : (
          <Button
            className="min-h-14 flex-1 text-lg font-bold sm:min-w-72 sm:flex-none"
            disabled={ranking.length < count || same}
            loading={busy === "ballot.submit"}
            onClick={async () => {
              if (!data.pair) return;
              const sent = await act(
                "ballot.submit",
                { stationId: data.pair.stationId, ranking, baseRevision: revision },
                { done: "Ballot submitted" },
              );
              // Either it's saved, or the partner's newer ballot is now shown.
              if (sent.ok || sent.error.status === 409) setDraft(null);
            }}
          >
            {filed.length && same ? `Submitted by ${data.ballot!.by}` : filed.length ? "Change our ballot" : "Submit our ballot"}
          </Button>
        )}
      </Bottom>
    </>
  );
}

export function IconButton({ label, children, ...props }: React.ComponentProps<"button"> & { label: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      className="grid size-11 place-items-center rounded-lg text-textSecondary hover:bg-wash hover:text-textPrimary disabled:opacity-30"
      {...props}
    >
      {children}
    </button>
  );
}
