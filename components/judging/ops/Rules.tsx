"use client";

import { useState } from "react";

import type { SetupView } from "@/lib/judging/snapshots/ops";
import { formatTime, fromToronto, toTorontoInput } from "@/lib/judging/time";
import type { RubricRow } from "@/lib/judging/types";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";

import { Field } from "../bits";
import { Heading, Section, type SetupProps } from "./Setup";

type Rule = SetupView["rules"][number];
type Value = Record<string, any>;

/** What each rule says right now, in a sentence a lead can agree to. */
function describe(rule: Rule): string {
  const v = rule.value as Value;
  const min = (s: number) => (s % 60 ? `${s} s` : `${s / 60} min`);
  switch (rule.key) {
    case "timing":
      return `${min(v.setupSeconds)} setup, ${min(v.pitchSeconds)} pitch, ${min(v.questionSeconds)} questions, ${min(v.scoringSeconds)} scoring. New slots start at least ${v.leadMinutes} min away. If a demo under ${v.protectMinutes} min away, or with its team already here, would move 2 min or more, it goes on hold for you.`;
    case "walking":
      return `${min(v.sameRoomSeconds)} between two stations in one room, ${min(v.unknownRouteSeconds)} where no walking time is set.`;
    case "scoring":
      return `Each judge scores alone, 0 to ${v.max}. ${v.rubric.map((r: RubricRow) => `${r.label} ${r.weight}%`).join(", ")}.`;
    case "lateTeams":
      return v.owner ? `${v.owner} decides on no-shows.` : "Nobody is named to decide on no-shows yet.";
    case "demoFixes":
      return v.allowed ? "Teams can log small demo fixes after the cutoff." : "No fixes after the cutoff.";
    case "fifthFinalist":
      return `${v.method}.`;
    case "ballots":
      return `Every pair counts the same: ${v.points.join(", ")} points for first, second and third. Ties: ${v.ties}.`;
    case "sponsorResults":
      return v.dueAt ? `Sponsors decide by ${v.dueAt}.` : "No deadline is set yet.";
    case "feedback":
      return v.share ? "Teams get each judge's strength and suggestion once a lead releases them." : "Feedback stays with judges.";
  }
}

export function Rules({ data, act, busy }: SetupProps) {
  const [editing, setEditing] = useState<string | null>(null);
  const [times, setTimes] = useState<Record<string, string>>({});
  const [room, setRoom] = useState(data.finalsRoom);
  const rule = data.rules.find((r) => r.key === editing) ?? null;
  const shown = (key: string, at: string) => times[key] ?? toTorontoInput(at);
  const changed = Object.keys(times).length > 0 || room !== data.finalsRoom;

  return (
    <>
      <Heading>Rules and times</Heading>
      <ul className="mt-5 divide-y divide-border border-y border-border">
        {data.rules.map((r) => (
          <li key={r.key} className="flex flex-wrap items-center gap-x-6 gap-y-2 py-4">
            <div className="min-w-64 flex-1">
              <h2 className="font-medium text-textPrimary">{r.label}</h2>
              <p className="max-w-prose">{describe(r)}</p>
              {r.approved ? null : <p className="text-sm text-goldInk">{r.blocks} waits for this</p>}
            </div>
            {data.lead ? (
              <span className="flex gap-2">
                <Button variant="outline" className="h-11" onClick={() => setEditing(r.key)}>
                  Change
                </Button>
                {r.approved ? (
                  <span className="grid h-11 w-24 place-items-center font-medium text-success">Approved</span>
                ) : (
                  <Button className="h-11 w-24" loading={busy === `approve-${r.key}`} onClick={() => act("rule.approve", { key: r.key, version: r.version }, { key: `approve-${r.key}` })}>
                    Approve
                  </Button>
                )}
              </span>
            ) : (
              <span className={r.approved ? "font-medium text-success" : "font-medium text-goldInk"}>{r.approved ? "Approved" : "Needs a lead"}</span>
            )}
          </li>
        ))}
      </ul>

      <Section title="Times, all Toronto">
        <form
          className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3"
          onSubmit={async (event) => {
            event.preventDefault();
            const sent = await act(
              "event.times",
              { times: Object.fromEntries(Object.entries(times).map(([k, v]) => [k, fromToronto(v).toISOString()])), finalsRoom: room },
              { done: "Times saved. Approve demo timing again" },
            );
            if (sent.ok) setTimes({});
          }}
        >
          {data.times.map((t) => (
            <Field key={t.key} label={t.label}>
              {(props) => (
                <Input
                  {...props}
                  required
                  type="datetime-local"
                  className="h-11"
                  disabled={!data.lead}
                  value={shown(t.key, t.at)}
                  onChange={(e) => setTimes({ ...times, [t.key]: e.target.value })}
                />
              )}
            </Field>
          ))}
          <Field label="Finals room">
            {(props) => <Input {...props} required className="h-11" disabled={!data.lead} value={room} onChange={(e) => setRoom(e.target.value)} />}
          </Field>
          {data.lead ? (
            <Button type="submit" className="h-11 self-end" disabled={!changed} loading={busy === "event.times"}>
              Save times
            </Button>
          ) : null}
        </form>
        {data.published ? (
          <p className="mt-3 text-sm text-goldInk">Booked demos stay where they are. Publish again to rebuild from {formatTime(data.times.find((t) => t.key === "judgingStartAt")!.at)}.</p>
        ) : null}
      </Section>

      <Dialog open={!!rule} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent>{rule ? <RuleForm key={rule.key} rule={rule} act={act} busy={busy} onClose={() => setEditing(null)} /> : null}</DialogContent>
      </Dialog>
    </>
  );
}

const NUMBERS: Record<string, [string, string][]> = {
  timing: [
    ["setupSeconds", "Setup, seconds"],
    ["pitchSeconds", "Pitch, seconds"],
    ["questionSeconds", "Questions, seconds"],
    ["scoringSeconds", "Scoring, seconds"],
    ["leadMinutes", "Shortest notice for a new slot, minutes"],
    ["protectMinutes", "Don't move demos closer than, minutes"],
  ],
  walking: [
    ["sameRoomSeconds", "Between stations in one room, seconds"],
    ["unknownRouteSeconds", "Where no time is set, seconds"],
  ],
};

function RuleForm({ rule, act, busy, onClose }: Pick<SetupProps, "act" | "busy"> & { rule: Rule; onClose: () => void }) {
  const [value, setValue] = useState<Value>(rule.value as Value);
  const set = (next: Value) => setValue({ ...value, ...next });
  const text = (key: string, label: string, hint?: string) => (
    <Field label={label} hint={hint}>
      {(props) => <Input {...props} className="h-11" value={value[key]} onChange={(e) => set({ [key]: e.target.value })} />}
    </Field>
  );
  const toggle = (key: string, label: string) => (
    <label className="flex min-h-11 items-center gap-3 text-textPrimary">
      <input type="checkbox" className="size-5 accent-primary" checked={value[key]} onChange={(e) => set({ [key]: e.target.checked })} />
      {label}
    </label>
  );
  const rubric = (value.rubric ?? []) as RubricRow[];
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={async (event) => {
        event.preventDefault();
        const sent = await act("rule.save", { key: rule.key, value }, { done: "Saved. It needs approval again" });
        if (sent.ok) onClose();
      }}
    >
      <DialogTitle className="pr-8 text-xl text-textPrimary">{rule.label}</DialogTitle>
      <DialogDescription>A changed rule needs a lead&apos;s approval again.</DialogDescription>
      {(NUMBERS[rule.key] ?? []).map(([key, label]) => (
        <Field key={key} label={label}>
          {(props) => <Input {...props} required type="number" min={0} className="h-11" value={value[key]} onChange={(e) => set({ [key]: Number(e.target.value) })} />}
        </Field>
      ))}
      {rule.key === "scoring" ? (
        <>
          <Field label="Highest score">
            {(props) => <Input {...props} type="number" min={4} max={10} className="h-11" value={value.max} onChange={(e) => set({ max: Number(e.target.value) })} />}
          </Field>
          <RubricEditor rows={rubric} onChange={(rows) => set({ rubric: rows })} />
        </>
      ) : null}
      {rule.key === "lateTeams" ? text("owner", "Who decides on no-shows") : null}
      {rule.key === "demoFixes" ? toggle("allowed", "Teams can log small fixes after the cutoff") : null}
      {rule.key === "fifthFinalist" ? text("method", "How the fifth finalist is chosen") : null}
      {rule.key === "ballots" ? (
        <>
          <div className="grid grid-cols-3 gap-3">
            {["First", "Second", "Third"].map((label, i) => (
              <Field key={label} label={label}>
                {(props) => (
                  <Input
                    {...props}
                    type="number"
                    min={1}
                    className="h-11"
                    value={value.points[i]}
                    onChange={(e) => set({ points: value.points.map((p: number, j: number) => (j === i ? Number(e.target.value) : p)) })}
                  />
                )}
              </Field>
            ))}
          </div>
          {text("ties", "How ties are settled")}
        </>
      ) : null}
      {rule.key === "sponsorResults" ? text("dueAt", "Deadline", "For example, 2:00 PM") : null}
      {rule.key === "feedback" ? toggle("share", "Teams get each judge's strength and suggestion") : null}
      <Button type="submit" className="h-12 text-base" loading={busy === "rule.save"}>
        Save rule
      </Button>
    </form>
  );
}

export function RubricEditor({ rows, onChange }: { rows: RubricRow[]; onChange: (rows: RubricRow[]) => void }) {
  const total = rows.reduce((sum, r) => sum + r.weight, 0);
  const change = (i: number, next: Partial<RubricRow>) => onChange(rows.map((r, j) => (j === i ? { ...r, ...next } : r)));
  return (
    <fieldset>
      <legend className="font-medium text-textPrimary">Rows and weights</legend>
      {rows.map((row, i) => (
        <div key={row.key} className="mt-2 flex gap-2">
          <Input aria-label={`Row ${i + 1} name`} required className="h-11 flex-1" value={row.label} onChange={(e) => change(i, { label: e.target.value })} />
          <Input aria-label={`Row ${i + 1} weight`} required type="number" min={1} max={100} className="h-11 w-20" value={row.weight} onChange={(e) => change(i, { weight: Number(e.target.value) })} />
          <Button type="button" variant="ghost" className="h-11 px-2" aria-label={`Remove ${row.label || `row ${i + 1}`}`} onClick={() => onChange(rows.filter((_, j) => j !== i))}>
            Remove
          </Button>
        </div>
      ))}
      <div className="mt-2 flex items-center justify-between">
        <Button
          type="button"
          variant="ghost"
          className="h-11"
          onClick={() => onChange([...rows, { key: `row-${Math.max(0, ...rows.map((r) => Number(r.key.split("-")[1]) || 0)) + 1}`, label: "", weight: Math.max(1, 100 - total) }])}
        >
          Add a row
        </Button>
        <span className={total === 100 ? "text-success" : "text-error"}>{total}% of 100%</span>
      </div>
    </fieldset>
  );
}
