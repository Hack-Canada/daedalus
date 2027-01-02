"use client";

import { useState } from "react";

import type { SetupView } from "@/lib/judging/snapshots/ops";
import { formatDay, formatTime } from "@/lib/judging/time";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

import { Field, selectClass } from "../bits";
import { RubricEditor } from "./Rules";
import { Heading, Section, type SetupProps } from "./Setup";

type Track = SetupView["tracks"][number];

export function Sponsors({ data, act, busy }: SetupProps) {
  const [name, setName] = useState("");
  const [track, setTrack] = useState<Track | null>(null);
  const [inviting, setInviting] = useState<{ id: string; name: string } | null>(null);
  const blank = (sponsorId: string): Track => ({
    id: "",
    sponsorId,
    name: "",
    prize: "",
    criteria: "",
    questions: [],
    visitSeconds: 480,
    judgedBy: "sponsor",
    rubric: [],
    confirmBy: null,
    active: true,
    sortOrder: 0,
  });
  return (
    <>
      <Heading>Sponsors</Heading>
      {data.sponsors.map((sponsor) => (
        <section key={sponsor.id} className="mt-7 border-t border-border pt-4">
          <h2 className="font-display text-3xl text-textPrimary">{sponsor.name}</h2>
          <ul className="mt-1 divide-y divide-border">
            {data.tracks
              .filter((t) => t.sponsorId === sponsor.id)
              .map((t) => (
                <li key={t.id} className="flex flex-wrap items-center justify-between gap-x-4 py-2">
                  <span className="min-w-60 flex-1">
                    <span className="text-textPrimary">{t.name}</span>
                    <span className="block text-sm">
                      {t.prize}
                      {t.active ? "" : " (closed)"}
                      {t.judgedBy === "reviewers" ? ". Scored by Hack Canada reviewers" : ""}
                      {t.confirmBy ? `. ${t.confirmBy} confirms the winner` : ""}
                    </span>
                  </span>
                  <Button variant="outline" className="h-11" onClick={() => setTrack(t)}>
                    Edit
                  </Button>
                </li>
              ))}
            {data.codes
              .filter((c) => c.sponsorId === sponsor.id)
              .map((c) => (
                <li key={c.id} className="flex flex-wrap items-center justify-between gap-x-4 py-2">
                  <span className="min-w-60 flex-1">
                    Code for {c.representative}
                    <span className="block text-sm text-textMuted">
                      Until {formatDay(c.expiresAt)}, {formatTime(c.expiresAt)}
                    </span>
                  </span>
                  <Button
                    variant="ghost"
                    className="h-11"
                    loading={busy === c.id}
                    onClick={() => {
                      if (window.confirm(`End ${c.representative}'s access?`)) void act("code.revoke", { codeId: c.id }, { key: c.id, done: "Code ended" });
                    }}
                  >
                    End access
                  </Button>
                </li>
              ))}
          </ul>
          <div className="mt-1 flex gap-1">
            <Button variant="ghost" className="h-11" onClick={() => setInviting(sponsor)}>
              New code
            </Button>
            <Button variant="ghost" className="h-11" onClick={() => setTrack(blank(sponsor.id))}>
              Add a track
            </Button>
          </div>
        </section>
      ))}
      <Section title="Add a sponsor">
        <form
          className="flex max-w-md gap-2"
          onSubmit={async (event) => {
            event.preventDefault();
            if ((await act("sponsor.add", { name }, { done: `${name} added` })).ok) setName("");
          }}
        >
          <Input required aria-label="Sponsor name" className="h-11" value={name} onChange={(e) => setName(e.target.value)} />
          <Button type="submit" className="h-11" loading={busy === "sponsor.add"}>
            Add
          </Button>
        </form>
      </Section>

      <Dialog open={!!track} onOpenChange={(open) => !open && setTrack(null)}>
        <DialogContent aria-describedby={undefined}>
          {track ? <TrackForm key={track.id} track={track} act={act} busy={busy} onClose={() => setTrack(null)} /> : null}
        </DialogContent>
      </Dialog>
      <Dialog open={!!inviting} onOpenChange={(open) => !open && setInviting(null)}>
        <DialogContent>{inviting ? <CodeForm key={inviting.id} sponsor={inviting} act={act} busy={busy} onClose={() => setInviting(null)} /> : null}</DialogContent>
      </Dialog>
    </>
  );
}

function CodeForm({ sponsor, act, busy, onClose }: Pick<SetupProps, "act" | "busy"> & { sponsor: { id: string; name: string }; onClose: () => void }) {
  const [representative, setRepresentative] = useState("");
  const [hours, setHours] = useState("36");
  const [code, setCode] = useState("");
  if (code)
    return (
      <>
        <DialogTitle className="pr-8 text-xl text-textPrimary">{representative}&apos;s code</DialogTitle>
        <DialogDescription>Copy it now. It can&apos;t be shown again.</DialogDescription>
        <p className="font-display text-4xl break-all text-textPrimary select-all">{code}</p>
        <Button className="h-12" onClick={onClose}>
          Done
        </Button>
      </>
    );
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={async (event) => {
        event.preventDefault();
        const sent = await act("code.create", { sponsorId: sponsor.id, representative, hours: Number(hours) });
        if (sent.ok) setCode(sent.result.code);
      }}
    >
      <DialogTitle className="pr-8 text-xl text-textPrimary">New code for {sponsor.name}</DialogTitle>
      <DialogDescription>One per person, so you can end one without the others.</DialogDescription>
      <Field label="Who is it for?">{(props) => <Input {...props} required className="h-11" value={representative} onChange={(e) => setRepresentative(e.target.value)} />}</Field>
      <Field label="Works for, hours">
        {(props) => <Input {...props} required type="number" min={1} max={240} className="h-11" value={hours} onChange={(e) => setHours(e.target.value)} />}
      </Field>
      <Button type="submit" className="h-12 text-base" loading={busy === "code.create"}>
        Create code
      </Button>
    </form>
  );
}

function TrackForm({ track, act, busy, onClose }: Pick<SetupProps, "act" | "busy"> & { track: Track; onClose: () => void }) {
  const [form, setForm] = useState(track);
  const set = (next: Partial<Track>) => setForm({ ...form, ...next });
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={async (event) => {
        event.preventDefault();
        const { id, sortOrder: _sort, ...values } = form;
        const sent = await act("track.save", { trackId: id || null, ...values, confirmBy: values.confirmBy?.trim() || null }, { done: "Track saved" });
        if (sent.ok) onClose();
      }}
    >
      <DialogTitle className="pr-8 text-xl text-textPrimary">{track.id ? track.name : "New track"}</DialogTitle>
      <Field label="Name">{(props) => <Input {...props} required className="h-11" value={form.name} onChange={(e) => set({ name: e.target.value })} />}</Field>
      <Field label="Prize">{(props) => <Input {...props} className="h-11" value={form.prize} onChange={(e) => set({ prize: e.target.value })} />}</Field>
      <Field label="Criteria teams see">{(props) => <Textarea {...props} rows={3} value={form.criteria} onChange={(e) => set({ criteria: e.target.value })} />}</Field>
      <Field label="Minutes a visit">
        {(props) => (
          <Input {...props} type="number" min={1} max={60} className="h-11" value={form.visitSeconds / 60} onChange={(e) => set({ visitSeconds: Math.round(Number(e.target.value) * 60) })} />
        )}
      </Field>
      <fieldset>
        <legend className="font-medium text-textPrimary">Extra questions</legend>
        {form.questions.map((q, i) => {
          const change = (next: Partial<typeof q>) => set({ questions: form.questions.map((x, j) => (j === i ? { ...x, ...next } : x)) });
          return (
            <div key={q.id} className="mt-2 flex flex-wrap items-center gap-2">
              <Input required aria-label={`Question ${i + 1}`} className="h-11 min-w-48 flex-1" value={q.label} onChange={(e) => change({ label: e.target.value })} />
              <label className="flex min-h-11 items-center gap-2">
                <input type="checkbox" className="size-5 accent-primary" checked={q.required} onChange={(e) => change({ required: e.target.checked })} />
                Required
              </label>
              <Button type="button" variant="ghost" className="h-11 px-2" onClick={() => set({ questions: form.questions.filter((_, j) => j !== i) })}>
                Remove
              </Button>
            </div>
          );
        })}
        {form.questions.length < 8 ? (
          <Button
            type="button"
            variant="ghost"
            className="mt-1 h-11"
            onClick={() =>
              set({
                questions: [
                  ...form.questions,
                  { id: `q-${Math.max(0, ...form.questions.map((q) => Number(q.id.split("-")[1]) || 0)) + 1}`, label: "", required: true },
                ],
              })
            }
          >
            Add a question
          </Button>
        ) : null}
      </fieldset>
      <Field label="Judged by">
        {(props) => (
          <select {...props} className={selectClass} value={form.judgedBy} onChange={(e) => set({ judgedBy: e.target.value as Track["judgedBy"] })}>
            <option value="sponsor">The sponsor</option>
            <option value="reviewers">Hack Canada reviewers</option>
          </select>
        )}
      </Field>
      {form.judgedBy === "reviewers" ? <RubricEditor rows={form.rubric} onChange={(rubric) => set({ rubric })} /> : null}
      <Field label="Who confirms the winner before it's announced?" hint="Leave empty if nobody outside has to">
        {(props) => <Input {...props} className="h-11" value={form.confirmBy ?? ""} onChange={(e) => set({ confirmBy: e.target.value })} />}
      </Field>
      <label className="flex min-h-11 items-center gap-3 text-textPrimary">
        <input type="checkbox" className="size-5 accent-primary" checked={form.active} onChange={(e) => set({ active: e.target.checked })} />
        Teams can enter
      </label>
      <Button type="submit" className="h-12 text-base" loading={busy === "track.save"}>
        Save track
      </Button>
    </form>
  );
}
