"use client";

import type { CardFields } from "@/lib/judging/client/outbox";
import type { Scorecards } from "@/lib/judging/client/use-outbox";
import { missingRows, weightedTotal } from "@/lib/judging/scoring";
import type { RubricRow } from "@/lib/judging/types";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

import { Field } from "../bits";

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
  const total = weightedTotal(rows, max, fields.scores);

  // The bar at the bottom of a phone must never cover the focused control.
  return (
    <div className="flex flex-col gap-5 max-lg:[&_input]:scroll-mb-48 max-lg:[&_textarea]:scroll-mb-48">
      {conflict ? (
        <section role="alert" className="rounded-lg bg-goldSoft p-4 text-goldInk">
          <p className="font-medium">You also scored this team on another device.</p>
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
          <Button variant="outline" className="mt-3 h-11" onClick={() => cards.discard(projectId, rubric)}>
            Discard these edits
          </Button>
        </section>
      ) : null}

      {rows.map((row) => {
        const missing = showMissing && blank.has(row.key);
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
                    className="peer absolute inset-0 cursor-pointer opacity-0"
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
      <p className="flex items-baseline justify-between border-t border-border pt-3">
        <span>Weighted total</span>
        <span className="font-display text-3xl text-textPrimary tabular-nums">{total ?? "–"}</span>
      </p>

      <fieldset disabled={disabled} className="flex flex-col gap-4 disabled:opacity-50">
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
      </fieldset>
    </div>
  );
}

/** Shown when a card is neither on this device nor with the server. */
export const NOT_SAVED =
  "This score isn't saved yet. Keep this page open, check your connection and try again.";

/** Where this card is right now, in words. */
export function SaveState({ card }: { card: ReturnType<Scorecards["read"]> }) {
  const text = {
    device: !card.stored
      ? card.signedOut
        ? "Not saved. Keep this page open and sign in again in another tab"
        : "Not saved. Keep this page open until you're back online"
      : card.signedOut
        ? "On this device. Sign in again to send it"
        : "On this device. Will send when you're back online",
    saving: "Saving",
    saved: "Draft saved",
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
    <span role="status" className={cn("text-sm font-medium", tone)}>
      {card.state ? text : ""}
    </span>
  );
}
