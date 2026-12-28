"use client";

import { useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";

import { useAct, useSnapshot, type Initial } from "@/lib/judging/client/snapshot";
import type { Viewer } from "@/lib/judging/page";
import type { FinalsView } from "@/lib/judging/snapshots/judge";
import { formatTime } from "@/lib/judging/time";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

import { Frame } from "../Frame";
import { ProjectPanel } from "../ProjectPanel";
import { JUDGE_LINKS } from "./Judge";
import { Bottom } from "./Picks";

const PLACES = ["First", "Second", "Third"];

export function Finals({ viewer, initial }: { viewer: Viewer; initial: Initial<FinalsView> }) {
  const live = useSnapshot<FinalsView>("/api/judging/view/finals", initial, 4000);
  const { data } = live;
  return (
    <Frame viewer={viewer} live={live} links={JUDGE_LINKS} className="mx-auto w-full max-w-2xl px-4 pt-6 pb-32">
      <p className="font-display text-6xl leading-none text-textPrimary">{data.room}</p>
      <p className="mt-1 text-xl text-textPrimary">Finals at {formatTime(data.startsAt)}</p>
      {data.finalists === null ? (
        <p className="mt-6">Finalists haven&apos;t been announced.</p>
      ) : !data.pair ? (
        <p className="mt-6">You aren&apos;t in an active pair, so you don&apos;t have a ballot.</p>
      ) : (
        <Ballot data={{ ...data, finalists: data.finalists, pair: data.pair }} refresh={live.refresh} />
      )}
    </Frame>
  );
}

type Open = Extract<FinalsView, { ballot: unknown }> & {
  pair: NonNullable<Extract<FinalsView, { pair: unknown }>["pair"]>;
};

function Ballot({ data, refresh }: { data: Open; refresh: () => Promise<void> }) {
  const { act, busy } = useAct(refresh);
  const filed = data.ballot?.ranking ?? [];
  const [draft, setDraft] = useState<string[] | null>(null);
  const [reading, setReading] = useState<string | null>(null);
  const ranking = draft ?? filed;
  const byId = new Map(data.finalists.map((f) => [f.projectId, f]));
  const same = ranking.join() === filed.join();

  const toggle = (projectId: string) =>
    setDraft(ranking.includes(projectId) ? ranking.filter((p) => p !== projectId) : [...ranking, projectId].slice(0, 3));
  const move = (index: number, by: number) => {
    const next = [...ranking];
    [next[index], next[index + by]] = [next[index + by], next[index]];
    setDraft(next);
  };

  return (
    <>
      <section className="mt-8">
        <h1 className="font-sans text-xl font-medium text-textPrimary">
          Top three from {data.pair.judges.join(" and ")}
        </h1>
        <ol className="mt-2 divide-y divide-border border-y border-border">
          {PLACES.map((place, i) => {
            const team = byId.get(ranking[i] ?? "");
            return (
              <li key={place} className="flex min-h-16 items-center gap-3 py-2">
                <span className="w-20 shrink-0 font-display text-2xl text-textPrimary">{place}</span>
                <span className={cn("min-w-0 flex-1", team ? "text-textPrimary" : "text-textMuted")}>
                  {team ? `${team.number} ${team.name}` : "Choose below"}
                </span>
                {team && !data.closed ? (
                  <span className="flex">
                    <IconButton label={`Move ${team.name} up`} disabled={i === 0} onClick={() => move(i, -1)}>
                      <ChevronUp className="size-5" />
                    </IconButton>
                    <IconButton label={`Move ${team.name} down`} disabled={i >= ranking.length - 1} onClick={() => move(i, 1)}>
                      <ChevronDown className="size-5" />
                    </IconButton>
                  </span>
                ) : null}
              </li>
            );
          })}
        </ol>
      </section>
      <section className="mt-8">
        <h2 className="text-lg font-medium text-textPrimary">Finalists</h2>
        <ul className="mt-2 divide-y divide-border border-y border-border">
          {data.finalists.map((f) => {
            const at = ranking.indexOf(f.projectId);
            return (
              <li key={f.projectId} className="py-2">
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    aria-expanded={reading === f.projectId}
                    className="min-h-11 min-w-0 flex-1 text-left text-textPrimary hover:underline"
                    onClick={() => setReading(reading === f.projectId ? null : f.projectId)}
                  >
                    {f.number} {f.name}
                  </button>
                  {data.closed ? null : (
                    <Button
                      variant={at >= 0 ? "default" : "outline"}
                      className="h-11 w-24"
                      aria-pressed={at >= 0}
                      disabled={at < 0 && ranking.length === 3}
                      onClick={() => toggle(f.projectId)}
                    >
                      {at >= 0 ? PLACES[at] : "Add"}
                    </Button>
                  )}
                </div>
                {reading === f.projectId ? (
                  <div className="pb-4">
                    <ProjectPanel projectId={f.projectId} title={false} />
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      </section>
      <Bottom>
        {data.closed ? (
          <p className="flex h-14 items-center">Voting has closed.</p>
        ) : (
          <Button
            className="h-14 flex-1 text-lg"
            disabled={ranking.length < 3 || same}
            loading={busy === "ballot.submit"}
            onClick={async () => {
              const sent = await act(
                "ballot.submit",
                { ranking, baseRevision: data.ballot?.revision ?? 0 },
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
