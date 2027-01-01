"use client";

import { useState } from "react";

import { weightedTotal } from "@/lib/judging/scoring";
import type { SponsorTrack } from "@/lib/judging/snapshots/sponsor";
import { formatTime } from "@/lib/judging/time";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

import { Field, selectClass } from "../bits";
import type { Actions, Entry } from "./Sponsor";

const PLACES = ["Winner", "Second choice", "Third choice"];

export function Decision({ track, actions: { act, busy }, max }: { track: SponsorTrack; actions: Actions; max: number }) {
  const saved = track.decision;
  const [ranking, setRanking] = useState<string[]>([0, 1, 2].map((i) => saved?.ranking[i] ?? ""));
  const [prize, setPrize] = useState(saved?.prize || track.prize);
  const [delivery, setDelivery] = useState(saved?.delivery ?? "");
  const score = (e: Entry) => (track.rubric.length ? weightedTotal(track.rubric, max, e.card?.scores ?? {}) : e.rating);
  // Whoever they liked most is at the top of the list.
  const options = [...track.entries].sort(
    (a, b) => Number(b.shortlisted) - Number(a.shortlisted) || (score(b) ?? -1) - (score(a) ?? -1) || a.number - b.number,
  );
  const name = (id: string) => {
    const e = track.entries.find((x) => x.projectId === id);
    return e ? `${e.number} ${e.name}` : "";
  };

  if (saved?.confirmedAt)
    return (
      <div className="mx-auto w-full max-w-2xl px-4 py-8">
        <h2 className="text-lg font-medium">Your winner</h2>
        <p className="mt-1 font-display text-5xl text-textPrimary">{name(saved.ranking[0])}</p>
        <p className="mt-3">
          {saved.prize}. {saved.delivery}
        </p>
        <ol className="mt-4 divide-y divide-border border-y border-border">
          {saved.ranking.slice(1).map((id, i) => (
            <li key={id} className="flex justify-between gap-4 py-3">
              <span>{PLACES[i + 1]}</span>
              <span className="text-textPrimary">{name(id)}</span>
            </li>
          ))}
        </ol>
        <p className="mt-4 text-sm text-textMuted">
          {track.released
            ? "Announced."
            : track.confirmBy && !saved.partnerConfirmed
              ? `Confirmed at ${formatTime(saved.confirmedAt)}. Waiting for ${track.confirmBy}.`
              : `Confirmed by ${saved.confirmedBy} at ${formatTime(saved.confirmedAt)}. Ask an organizer to change it.`}
        </p>
      </div>
    );

  const chosen = ranking.filter(Boolean);
  // A gap would silently promote third choice to second.
  const gap = ranking.some((id, i) => id && ranking.slice(0, i).some((before) => !before));
  const send = (confirm: boolean) =>
    act(
      "sponsor.decide",
      { trackId: track.id, ranking: chosen, prize, delivery, confirm },
      { key: confirm ? "confirm" : "draft", done: confirm ? "Winner confirmed" : "Draft saved" },
    );
  return (
    <form
      className="mx-auto flex w-full max-w-2xl flex-col gap-5 px-4 py-6"
      onSubmit={(event) => {
        event.preventDefault();
        if (window.confirm(`Confirm ${name(ranking[0])} as the winner? You can't change it yourself after this.`)) void send(true);
      }}
    >
      {track.criteria ? <p className="max-w-prose">{track.criteria}</p> : null}
      {PLACES.map((place, i) => (
        <Field key={place} label={i ? `${place} (optional)` : place}>
          {(props) => (
            <select
              {...props}
              required={!i}
              className={cn(selectClass, !i && "h-14 text-lg")}
              value={ranking[i]}
              onChange={(e) => setRanking(ranking.map((id, j) => (j === i ? e.target.value : id === e.target.value ? "" : id)))}
            >
              <option value="">Choose a team</option>
              {options.map((e) => (
                <option key={e.projectId} value={e.projectId}>
                  {e.number} {e.name}
                  {score(e) == null ? "" : `, ${score(e)}`}
                </option>
              ))}
            </select>
          )}
        </Field>
      ))}
      {gap ? <p className="text-sm text-error">Fill the choices in order.</p> : null}
      <Field label="Prize">{(props) => <Input {...props} required maxLength={200} className="h-11" value={prize} onChange={(e) => setPrize(e.target.value)} />}</Field>
      <Field label="How will they get it?">
        {(props) => <Textarea {...props} required rows={2} maxLength={500} value={delivery} onChange={(e) => setDelivery(e.target.value)} placeholder="Handed out on stage, or emailed by Friday" />}
      </Field>
      <div className="flex gap-2">
        <Button type="button" variant="outline" className="h-14 flex-1 text-base" disabled={gap} loading={busy === "draft"} onClick={() => send(false)}>
          Save draft
        </Button>
        <Button type="submit" className="h-14 flex-1 text-lg" disabled={gap || !ranking[0]} loading={busy === "confirm"}>
          Confirm winner
        </Button>
      </div>
    </form>
  );
}
