"use client";

import { Lock } from "lucide-react";

import type { CardFields } from "@/lib/judging/client/outbox";
import { useScorecards, type Scorecards } from "@/lib/judging/client/use-outbox";
import type { Viewer } from "@/lib/judging/page";
import { missingRows, weightedTotal } from "@/lib/judging/scoring";
import type { RubricRow } from "@/lib/judging/types";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

import { Field } from "../bits";

/** Keep retrying offline saves after the judge leaves Current and Schedule. */
export function ScoreSync({ viewer }: { viewer: Viewer }) {
  const cards = useScorecards(viewer.eventId, viewer.userId!, []);
  const unsynced = cards.projectIds("general").some((id) => {
    const { state } = cards.read(id, "general");
    return state === "device" || state === "conflict" || state === "refused";
  });
  return unsynced ? (
    <p role="status" className="mb-3 text-sm">
      Some scores haven’t synced. <a className="underline underline-offset-4" href="/judging/judge">Review in Current</a>
    </p>
  ) : null;
}

/** One tap a row. Real radio buttons, so arrow keys work too. */
export function Scorecard({
  projectId,
  rubric,
  rows,
  max,
  cards,
  disabled,
  showMissing,
}: {
  projectId: string;
  rubric: string;
  rows: RubricRow[];
  max: number;
  cards: Scorecards;
  disabled?: boolean;
  showMissing?: boolean;
}) {
  const { fields, conflict, refused } = cards.read(projectId, rubric);
  const blank = new Set(missingRows(rows, fields.scores).map((r) => r.key));
  const change = (next: Partial<CardFields>) =>
    void cards.edit(projectId, rubric, { ...fields, ...next });
  const general = rubric === "general";
  const total = weightedTotal(rows, max, fields.scores);

  // The bar at the bottom of a phone must never cover the focused control.
  return (
    <div className="flex flex-col gap-4 [&_input]:scroll-mb-60 [&_textarea]:scroll-mb-60">
      {conflict ? (
        <section role="alert" className={cn("rounded-lg p-4", general ? "border-3 border-primary text-textPrimary" : "bg-goldSoft text-goldInk")}>
          <p className={general ? "text-lg font-bold" : "font-medium"}>You also scored this team on another device.</p>
          <table className="mt-3 w-full text-sm">
            <thead>
              <tr>
                <th className="text-left font-normal">Row</th>
                <th className="w-20 text-right font-normal">Here</th>
                <th className="w-20 text-right font-normal">There</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.key}>
                  <td>{row.label}</td>
                  <td className="text-right font-medium">{fields.scores[row.key] ?? "Blank"}</td>
                  <td className="text-right font-medium">{conflict.scores[row.key] ?? "Blank"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="mt-3 flex gap-2">
            <Button className="h-11 flex-1" onClick={() => cards.resolve(projectId, rubric, "mine")}>
              Keep these
            </Button>
            <Button
              variant="outline"
              className="h-11 flex-1"
              onClick={() => cards.resolve(projectId, rubric, "theirs")}
            >
              Use the other
            </Button>
          </div>
        </section>
      ) : null}
      {refused ? (
        <section role="alert" className="rounded-lg border border-error p-4">
          <p className="font-medium text-error">Not saved. {refused}</p>
          {general && !disabled && (
            <Button className="mt-3 mr-2 h-11" onClick={() => change({})}>Try again</Button>
          )}
          <Button variant="outline" className="mt-3 h-11" onClick={() => cards.discard(projectId, rubric)}>
            Discard these edits
          </Button>
        </section>
      ) : null}

      {rows.map((row) => {
        const missing = showMissing && blank.has(row.key);
        if (general)
          return (
            <Meter key={row.key} name={`${projectId}-${rubric}-${row.key}`} max={max} label={row.label} disabled={disabled}
              title={rows.length === 1 ? `Rate it out of ${max}` : row.label} missing={missing}
              value={fields.scores[row.key] ?? null}
              onChange={(n) => change({ scores: { ...fields.scores, [row.key]: n } })} />
          );
        return (
          <fieldset key={row.key} disabled={disabled} className="disabled:opacity-50">
            <legend className="flex w-full items-baseline justify-between gap-4">
              <span className="font-medium text-textPrimary">{row.label}</span>
              <span className={cn("text-sm", missing ? "font-medium text-error" : "text-textMuted")}>
                {missing ? "Choose a score" : `${row.weight}%`}
              </span>
            </legend>
            <div
              className={cn(
                "mt-2 grid grid-cols-6 gap-1 sm:max-lg:grid-cols-11 2xl:grid-cols-11",
                missing && "rounded-lg ring-2 ring-error/60",
              )}
            >
              {Array.from({ length: max + 1 }, (_, n) => (
                <label key={n} className="relative cursor-pointer">
                  <input
                    type="radio"
                    name={`${projectId}-${rubric}-${row.key}`}
                    value={n}
                    checked={fields.scores[row.key] === n}
                    onChange={() => change({ scores: { ...fields.scores, [row.key]: n } })}
                    className="peer absolute inset-0 h-full w-full cursor-pointer opacity-0"
                    aria-label={`${row.label}, ${n} out of ${max}`}
                  />
                  <span className="grid h-12 place-items-center rounded-md bg-wash text-lg text-textPrimary tabular-nums peer-checked:bg-primary peer-checked:font-medium peer-checked:text-white peer-focus-visible:ring-2 peer-focus-visible:ring-primary peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-background hover:bg-brandSoft lg:h-10">
                    {n}
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
        );
      })}
      {!(general && rows.length === 1) && <p className="flex items-baseline justify-between border-t border-border pt-3">
        <span>Weighted total</span>
        <span className="font-display text-3xl text-textPrimary tabular-nums">{total ?? "–"}</span>
      </p>}

      {general ? (
        <>
          <fieldset disabled={disabled} className="mt-2 disabled:opacity-70">
            <legend className="mb-3 text-textSecondary">Feedback the team may see</legend>
            <div className="grid gap-4">
              <Field label="What worked well?">
                {(props) => <Textarea {...props} rows={2} maxLength={1000} value={fields.strength}
                  className={noteClass} onChange={(e) => change({ strength: e.target.value })} />}
              </Field>
              <Field label="What could be better?">
                {(props) => <Textarea {...props} rows={2} maxLength={1000} value={fields.suggestion}
                  className={noteClass} onChange={(e) => change({ suggestion: e.target.value })} />}
              </Field>
            </div>
          </fieldset>
          <Field label={<span className="flex items-center gap-1.5"><Lock aria-hidden className="size-4" strokeWidth={2.5} /> Private notes</span>}>
            {(props) => <Textarea {...props} disabled={disabled} rows={2} maxLength={4000} value={fields.privateNote}
              className={cn(noteClass, "border-dashed")} placeholder="Only you see these" onChange={(e) => change({ privateNote: e.target.value })} />}
          </Field>
        </>
      ) : <fieldset disabled={disabled} className="flex flex-col gap-4 disabled:opacity-50">
        <Field label="One strength" hint="The team may read this">
          {(props) => (
            <Textarea {...props} rows={2} maxLength={1000} value={fields.strength} onChange={(e) => change({ strength: e.target.value })} />
          )}
        </Field>
        <Field label="One suggestion" hint="The team may read this">
          {(props) => (
            <Textarea {...props} rows={2} maxLength={1000} value={fields.suggestion} onChange={(e) => change({ suggestion: e.target.value })} />
          )}
        </Field>
        <Field label="Private notes" hint="Only you" className="border-t border-border pt-4">
          {(props) => (
            <Textarea {...props} rows={3} maxLength={4000} value={fields.privateNote} onChange={(e) => change({ privateNote: e.target.value })} />
          )}
        </Field>
      </fieldset>}
    </div>
  );
}

const noteClass = "field-sizing-content max-h-48 min-h-16 supports-[field-sizing:content]:resize-none border-line bg-transparent text-base shadow-none focus-visible:border-primary focus-visible:ring-primary focus-visible:ring-offset-0";

/** The laptop's climb in small, because a phone's keys are rows. */
function Climb({ value }: { value: number | null }) {
  return (
    <span aria-hidden className="flex h-9 items-end gap-0.5 sm:hidden">
      {Array.from({ length: 11 }, (_, n) => (
        <span key={n} style={{ height: `${30 + n * 7}%` }} className={cn("w-1.5 rounded-[1px] max-[359px]:w-[3px]", value !== null && n <= value ? "bg-primary" : "bg-line/50")} />
      ))}
    </span>
  );
}

/** A score as a level. Tap a number and it fills to there. Real radio buttons. */
function Meter({ name, title, label, max, value, missing, disabled, onChange }: {
  name: string;
  title: string;
  /** Read out with each number. */
  label: string;
  max: number;
  value: number | null;
  missing?: boolean;
  disabled?: boolean;
  onChange: (value: number) => void;
}) {
  return (
    <fieldset disabled={disabled} className="disabled:opacity-60">
      <legend className="flex w-full items-end justify-between gap-4 text-textPrimary max-[359px]:gap-2">
        <span className="text-xl font-bold max-[359px]:text-lg">{title}</span>
        <span className={cn("flex h-13 items-end gap-3 max-[359px]:gap-2", missing && "font-bold text-error")}>
          {max === 10 && !missing ? <Climb value={value} /> : null}
          {value !== null ? <span aria-hidden className="clock-face text-6xl leading-none">{value}</span> : missing ? "Choose a score" : null}
        </span>
      </legend>
      {/* One climb on a wide sheet. On a phone, 1 to 5 over 6 to 10 beside a tall 0, so every number is a full thumb wide. */}
      <div className={cn("mt-2 grid gap-[3px] [--low:100%] sm:[--low:46%] sm:grid-cols-[repeat(var(--steps),minmax(0,1fr))]", max === 10 ? "grid-cols-[2.75rem_repeat(5,minmax(0,1fr))]" : "grid-cols-6")} style={{ "--steps": max + 1 } as React.CSSProperties}>
        {Array.from({ length: max + 1 }, (_, n) => {
          const filled = value !== null && n <= value;
          return (
            <label key={n} className={cn("group relative flex cursor-pointer items-end sm:h-18", n === 0 && max === 10 ? "max-sm:row-span-2" : "h-13")}>
              <input type="radio" name={name} value={n} checked={value === n} onChange={() => onChange(n)}
                className="peer absolute inset-0 h-full w-full cursor-pointer opacity-0" aria-label={`${label}, ${n} out of ${max}`} />
              <span
                style={{ height: `calc(var(--low) + (100% - var(--low)) * ${n / max})` }}
                className={cn(
                  "flex w-full items-end justify-center rounded-[3px] pb-1.5 text-base tabular-nums transition-colors duration-100 max-sm:items-center max-sm:pb-0 max-sm:text-lg peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-primary",
                  // The level is softer than the number that was chosen.
                  value === n ? "bg-primary text-lg font-bold text-onPrimary max-sm:text-2xl"
                    : "bg-brandSoft text-textPrimary ring-1 ring-line ring-inset group-hover:bg-line/50",
                  filled && value !== n && "sm:bg-textMuted sm:text-surface sm:ring-0 sm:group-hover:bg-textMuted",
                  missing && "ring-2 ring-error ring-inset",
                )}
              >
                {n}
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

/** Shown when a card is neither on this device nor with the server. */
export const NOT_SAVED =
  "This score isn't saved yet. Keep this page open, check your connection and try again.";

/** Where this card is right now, in words. */
export function SaveState({ card, className }: { card: ReturnType<Scorecards["read"]>; className?: string }) {
  const text = {
    device: !card.stored
      ? card.signedOut
        ? "Not saved. Keep this page open and sign in again in another tab"
        : "Not saved. Keep this page open until you're back online"
      : card.signedOut
        ? "On this device. Sign in again to send it"
        : "On this device. Will send when you're back online",
    saving: "Saving",
    saved: "Draft saved, not submitted",
    submitted: "Submitted",
    conflict: "Choose which scores to keep",
    refused: "Not saved",
  }[card.state ?? "saved"];
  const tone =
    card.state === "submitted"
      ? "text-success"
      : card.state === "conflict" || (card.state === "device" && card.stored)
        ? "text-goldInk"
        : card.state === "refused" || card.state === "device"
          ? "text-error"
          : "text-textMuted";
  return (
    // Typing saves drafts all the time, so those stay quiet.
    <span role="status" aria-live={card.state === "saving" || card.state === "saved" ? "off" : "polite"} className={cn("text-sm font-medium", tone, className)}>
      {card.state ? text : ""}
    </span>
  );
}
