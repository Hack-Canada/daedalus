"use client";

import { useState } from "react";

import type { useAct } from "@/lib/judging/client/snapshot";
import type { OpsView } from "@/lib/judging/snapshots/ops";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

import { Field } from "../bits";

type Missing = OpsView["missing"][number];

/** Types in one line of a judge's numbered paper sheet. */
export function PaperDialog({
  missing,
  actions,
  onClose,
}: {
  missing: Missing | null;
  actions: ReturnType<typeof useAct>;
  onClose: () => void;
}) {
  return (
    <Dialog open={!!missing} onOpenChange={(open) => !open && onClose()}>
      <DialogContent aria-describedby={undefined}>
        {missing ? <PaperForm missing={missing} actions={actions} onClose={onClose} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function PaperForm({ missing, actions: { act, busy }, onClose }: { missing: Missing; actions: ReturnType<typeof useAct>; onClose: () => void }) {
  const { rubric, max } = missing;
  const [scores, setScores] = useState<Record<string, string>>({});
  const [form, setForm] = useState({ paperSheet: "", reason: "", strength: "", suggestion: "" });
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value });
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={async (event) => {
        event.preventDefault();
        const sent = await act(
          "score.paper",
          {
            projectId: missing.projectId,
            staffId: missing.staffId,
            rubric: "general",
            scores: Object.fromEntries(rubric.map((r) => [r.key, Number(scores[r.key])])),
            privateNote: "",
            ...form,
          },
          { done: "Score entered" },
        );
        if (sent.ok) onClose();
      }}
    >
      <DialogTitle className="pr-8 text-xl text-textPrimary">
        {missing.judge}&apos;s paper score for {missing.team?.number} {missing.team?.name}
      </DialogTitle>
      <Field label="Sheet number">{(props) => <Input {...props} required className="h-11" value={form.paperSheet} onChange={set("paperSheet")} />}</Field>
      <div className="grid grid-cols-2 gap-3">
        {rubric.map((row) => (
          <Field key={row.key} label={row.label}>
            {(props) => (
              <Input
                {...props}
                required
                type="number"
                min={0}
                max={max}
                step={1}
                className="h-11"
                value={scores[row.key] ?? ""}
                onChange={(e) => setScores({ ...scores, [row.key]: e.target.value })}
              />
            )}
          </Field>
        ))}
      </div>
      <Field label="Strength">{(props) => <Textarea {...props} rows={2} className="min-h-0" value={form.strength} onChange={set("strength")} />}</Field>
      <Field label="Suggestion">{(props) => <Textarea {...props} rows={2} className="min-h-0" value={form.suggestion} onChange={set("suggestion")} />}</Field>
      <Field label="Why is this on paper?">
        {(props) => <Input {...props} required minLength={3} className="h-11" value={form.reason} onChange={set("reason")} />}
      </Field>
      <Button type="submit" className="h-12 text-base" loading={busy === "score.paper"}>
        Submit score
      </Button>
    </form>
  );
}
