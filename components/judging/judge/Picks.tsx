"use client";

import { useState } from "react";

import { useAct, useSnapshot, type Initial } from "@/lib/judging/client/snapshot";
import type { Viewer } from "@/lib/judging/page";
import type { PicksView } from "@/lib/judging/snapshots/judge";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

import { Frame } from "../Frame";
import { JUDGE_LINKS } from "./Judge";

type Data = PicksView | { station: null };
type Team = { projectId: string; number: number; name: string };

export function Picks({ viewer, initial }: { viewer: Viewer; initial: Initial<Data> }) {
  const live = useSnapshot<Data>("/api/judging/view/picks", initial, 3000);
  const { data } = live;
  return (
    <Frame viewer={viewer} live={live} links={JUDGE_LINKS} className="mx-auto w-full max-w-2xl px-4 pt-6 pb-32">
      {data.station ? (
        <Steps data={data} refresh={live.refresh} />
      ) : (
        <h1 className="text-4xl text-textPrimary">No room yet</h1>
      )}
    </Frame>
  );
}

function Steps({ data, refresh }: { data: PicksView; refresh: () => Promise<void> }) {
  const { act, busy } = useAct(refresh);
  const [choice, setChoice] = useState<string | null>(null);
  const { room } = data;
  const others = data.partners;

  if (data.closed)
    return (
      <>
        <h1 className="text-4xl text-textPrimary">Picks are closed</h1>
        <p className="mt-2 text-lg">
          {room?.agreed ? `${room.name} chose ${room.agreed.number} ${room.agreed.name}.` : "Finalists are being decided."}
        </p>
      </>
    );

  // Step 3: the room agrees on one of its pair picks.
  if (data.pairPick && room) {
    const vote = room.pairs.find((p) => p.mine)?.vote?.projectId ?? null;
    const waiting = room.pairs.filter((p) => !p.pick);
    const options = [...new Map(room.pairs.flatMap((p) => (p.pick ? [[p.pick.projectId, p.pick]] : []) as [string, Team][])).values()];
    return (
      <>
        <h1 className="text-4xl text-textPrimary">{room.agreed ? `${room.name}'s pick` : `Pick one team for ${room.name}`}</h1>
        {room.agreed ? (
          <p className="mt-2 text-xl text-textPrimary">
            {room.agreed.number} {room.agreed.name}
          </p>
        ) : waiting.length ? (
          <p className="mt-2">Waiting for {waiting.map((p) => p.label).join(" and ")} to agree on their pick.</p>
        ) : null}
        <Choices
          options={options}
          value={choice ?? vote}
          onChange={setChoice}
          note={(t) =>
            room.pairs
              .map((p) => [p.pick?.projectId === t.projectId && `${p.label}'s pick`, p.vote?.projectId === t.projectId && `${p.label} chose this`])
              .flat()
              .filter(Boolean)
              .join(", ")
          }
        />
        {room.missing.length ? (
          <section className="mt-8">
            <h2 className="text-lg font-medium text-error">Missing scores</h2>
            <ul className="mt-2 divide-y divide-border border-y border-border">
              {room.missing.map((m) => (
                <li key={`${m.judge}${m.projectId}`} className="flex justify-between gap-4 py-2">
                  <span className="truncate">
                    {m.number} {m.name}
                  </span>
                  <span className="shrink-0">{m.judge}</span>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
        <Bottom>
          <Button
            className="h-14 flex-1 text-lg"
            disabled={waiting.length > 0 || !(choice ?? vote) || (choice ?? vote) === vote}
            loading={busy === "pick.room"}
            onClick={async () => {
              const sent = await act("pick.room", { projectId: choice });
              if (sent.ok) setChoice(null);
            }}
          >
            {vote && (choice ?? vote) === vote ? "Your pair's choice is in" : "Choose for our pair"}
          </Button>
        </Bottom>
      </>
    );
  }

  // Step 2: both picks are in and they differ.
  if (data.revealed && data.mine) {
    const options = [data.mine, ...others.flatMap((o) => (o.pick ? [o.pick] : []))].filter(
      (t, i, all) => all.findIndex((x) => x.projectId === t.projectId) === i,
    );
    return (
      <>
        <h1 className="text-4xl text-textPrimary">You picked different teams</h1>
        <p className="mt-2">Talk it over, then both choose the same one. Your scores stay as they are.</p>
        <Choices
          options={options}
          value={choice ?? data.myAgreed}
          onChange={setChoice}
          note={(t) =>
            [
              t.projectId === data.mine!.projectId && "Your pick",
              ...others.map((o) => o.pick?.projectId === t.projectId && `${o.name}'s pick`),
              ...others.map((o) => o.agreed === t.projectId && `${o.name} agrees on this`),
            ]
              .filter(Boolean)
              .join(", ")
          }
        />
        <Bottom>
          <Button
            className="h-14 flex-1 text-lg"
            disabled={!(choice ?? data.myAgreed) || (choice ?? data.myAgreed) === data.myAgreed}
            loading={busy === "pick.agree"}
            onClick={() => act("pick.agree", { projectId: choice })}
          >
            {data.myAgreed && (choice ?? data.myAgreed) === data.myAgreed ? "Waiting for your partner" : "Agree on this team"}
          </Button>
        </Bottom>
      </>
    );
  }

  // Step 1: a private pick.
  const mine = data.mine?.projectId ?? null;
  const picked = choice ?? mine;
  return (
    <>
      <h1 className="text-4xl text-textPrimary">Your pick</h1>
      <p className="mt-2">
        {mine
          ? `Waiting for ${others.filter((o) => !o.chosen).map((o) => o.name).join(" and ") || "your partner"}. You can still change it.`
          : others.length
            ? `${others.map((o) => o.name).join(" and ")} can't see it until you've both chosen.`
            : null}
        {data.waiting ? ` ${data.waiting} ${data.waiting === 1 ? "demo is" : "demos are"} still to come.` : null}
      </p>
      {data.options.length ? (
        <Choices options={data.options} value={picked} onChange={setChoice} total />
      ) : (
        <p className="mt-6 text-textMuted">Teams show up here as you judge them.</p>
      )}
      <Bottom>
        <Button
          className="h-14 flex-1 text-lg"
          disabled={!picked || picked === mine}
          loading={busy === "pick.nominate"}
          onClick={async () => {
            const sent = await act("pick.nominate", { projectId: picked });
            if (sent.ok) setChoice(null);
          }}
        >
          {mine && picked === mine ? "Pick saved" : mine ? "Change pick" : "Save pick"}
        </Button>
      </Bottom>
    </>
  );
}

export function Bottom({ children }: { children: React.ReactNode }) {
  return (
    <div className="fixed inset-x-0 bottom-0 z-20 border-t border-border bg-surface p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      <div className="mx-auto flex max-w-2xl gap-2">{children}</div>
    </div>
  );
}

function Choices({
  options,
  value,
  onChange,
  note,
  total,
}: {
  options: (Team & { total?: number | null })[];
  value: string | null;
  onChange: (projectId: string) => void;
  note?: (team: Team) => string;
  total?: boolean;
}) {
  return (
    <fieldset className="mt-6 divide-y divide-border border-y border-border">
      <legend className="sr-only">Teams</legend>
      {options.map((team) => (
        <label
          key={team.projectId}
          className={cn("flex min-h-14 cursor-pointer items-center gap-3 px-3 py-2 hover:bg-wash", value === team.projectId && "bg-brandSoft")}
        >
          <input
            type="radio"
            name="pick"
            className="size-5 accent-primary"
            checked={value === team.projectId}
            onChange={() => onChange(team.projectId)}
          />
          <span className="min-w-0 flex-1">
            <span className="block text-textPrimary">
              {team.number} {team.name}
            </span>
            {note?.(team) ? <span className="block text-sm text-textMuted">{note(team)}</span> : null}
          </span>
          {total ? (
            <span className="font-display text-2xl text-textPrimary tabular-nums">{team.total ?? "No score"}</span>
          ) : null}
        </label>
      ))}
    </fieldset>
  );
}
