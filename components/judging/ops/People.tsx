"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

import { Field, selectClass } from "../bits";
import { Heading, Section, type SetupProps } from "./Setup";

const KINDS = [
  ["judge", "Judges"],
  ["timekeeper", "Timekeepers"],
  ["reviewer", "Track reviewers"],
  ["organizer", "Organizers"],
  ["lead", "Judging leads"],
] as const;
type Kind = (typeof KINDS)[number][0];

export function People({ data, act, busy }: SetupProps) {
  const blank = { kind: "judge" as Kind, name: "", email: "", affiliation: "", stationId: "", trackId: "" };
  const [form, setForm] = useState(blank);
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value });
  const kinds = KINDS.filter(([kind]) => data.lead || (kind !== "lead" && kind !== "organizer"));
  const track = (id: string | null) => data.tracks.find((t) => t.id === id)?.name;

  return (
    <>
      <Heading>Access</Heading>
      <form
        className="mt-5 grid items-end gap-3 sm:grid-cols-2 xl:grid-cols-[10rem_1fr_1fr_1fr_auto]"
        onSubmit={async (event) => {
          event.preventDefault();
          const sent = await act(
            "staff.add",
            {
              ...form,
              stationId: form.kind === "timekeeper" ? form.stationId || null : null,
              trackId: form.kind === "reviewer" ? form.trackId || null : null,
            },
            { done: `${form.name} added` },
          );
          if (sent.ok) setForm({ ...blank, kind: form.kind });
        }}
      >
        <Field label="Role">
          {(props) => (
            <select {...props} className={selectClass} value={form.kind} onChange={set("kind")}>
              {kinds.map(([kind, label]) => (
                <option key={kind} value={kind}>
                  {label.replace(/s$/, "")}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label="Name">{(props) => <Input {...props} required className="h-11" value={form.name} onChange={set("name")} />}</Field>
        <Field label={form.kind === "judge" || form.kind === "reviewer" ? "Google account" : "Portal email"}>
          {(props) => <Input {...props} required type="email" className="h-11" value={form.email} onChange={set("email")} />}
        </Field>
        {form.kind === "timekeeper" ? (
          <Field label="Station">
            {(props) => (
              <select {...props} className={selectClass} value={form.stationId} onChange={set("stationId")}>
                <option value="">Later</option>
                {data.stations.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.room}, {s.label}
                  </option>
                ))}
              </select>
            )}
          </Field>
        ) : form.kind === "reviewer" ? (
          <Field label="Track">
            {(props) => (
              <select {...props} required className={selectClass} value={form.trackId} onChange={set("trackId")}>
                <option value="">Choose</option>
                {data.tracks
                  .filter((t) => t.judgedBy === "reviewers")
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
              </select>
            )}
          </Field>
        ) : (
          <Field label="From">
            {(props) => <Input {...props} className="h-11" placeholder="Company or school" value={form.affiliation} onChange={set("affiliation")} />}
          </Field>
        )}
        <Button type="submit" className="h-11" loading={busy === "staff.add"}>
          Add
        </Button>
      </form>

      {KINDS.map(([kind, label]) => {
        const people = data.staff.filter((s) => s.kind === kind);
        if (!people.length) return null;
        return (
          <Section key={kind} title={`${label} (${people.length})`}>
            <ul className="divide-y divide-border border-y border-border">
              {people.map((p) => (
                <li key={p.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2">
                  <span className="min-w-48 flex-1">
                    <span className="block text-textPrimary">{p.name}</span>
                    <span className="block text-sm text-textMuted">
                      {p.email}
                      {p.joined ? "" : " (hasn't signed in)"}
                    </span>
                  </span>
                  {kind === "timekeeper" ? (
                    <select
                      aria-label={`Station for ${p.name}`}
                      className={`${selectClass} max-w-56`}
                      value={p.stationId ?? ""}
                      disabled={busy === p.id}
                      onChange={(e) => act("staff.assign", { staffId: p.id, stationId: e.target.value || null }, { key: p.id })}
                    >
                      <option value="">No station</option>
                      {data.stations.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.room}, {s.label}
                        </option>
                      ))}
                    </select>
                  ) : kind === "reviewer" ? (
                    <span className="text-sm">{track(p.trackId)}</span>
                  ) : null}
                  {data.lead || (kind !== "lead" && kind !== "organizer") ? (
                    <Button
                      variant="ghost"
                      className="h-11"
                      loading={busy === `revoke-${p.id}`}
                      onClick={() => {
                        if (window.confirm(`Remove ${p.name}'s access? It ends right away.`))
                          void act("staff.revoke", { staffId: p.id }, { key: `revoke-${p.id}`, done: "Access removed" });
                      }}
                    >
                      Remove
                    </Button>
                  ) : null}
                </li>
              ))}
            </ul>
          </Section>
        );
      })}
    </>
  );
}
