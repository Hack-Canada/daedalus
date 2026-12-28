"use client";

import { useEffect, useState } from "react";

import type { useAct } from "@/lib/judging/client/snapshot";
import type { MoveView, OpsLane, OpsView } from "@/lib/judging/snapshots/ops";
import type { LaneVisit } from "@/lib/judging/snapshots/shared";
import { formatTime, fromToronto, toTorontoInput } from "@/lib/judging/time";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";

import { Field, NoteDialog, selectClass } from "../bits";

export type MoveTarget = {
  visit: LaneVisit;
  from: OpsLane;
  /** Where it was dropped, if it was dragged. */
  toLane?: string;
  toTime?: string;
  swapWith?: string;
};

/** Every move goes through here, dragged or tapped, and is checked first. */
export function MoveDialog({
  target,
  data,
  actions,
  onTeam,
  onClose,
}: {
  target: MoveTarget | null;
  data: OpsView;
  actions: ReturnType<typeof useAct>;
  onTeam: (projectId: string) => void;
  onClose: () => void;
}) {
  return (
    <Dialog open={!!target} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        {target ? (
          <MoveForm
            key={`${target.visit.id}${target.toLane}${target.swapWith}`}
            target={target}
            data={data}
            actions={actions}
            onTeam={onTeam}
            onClose={onClose}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function MoveForm({
  target,
  data,
  actions: { act, busy },
  onTeam,
  onClose,
}: {
  target: MoveTarget;
  data: OpsView;
  actions: ReturnType<typeof useAct>;
  onTeam: (projectId: string) => void;
  onClose: () => void;
}) {
  const { visit, from } = target;
  const [swap, setSwap] = useState(!!target.swapWith);
  const [stationId, setStationId] = useState(target.toLane ?? from.stationId);
  const [local, setLocal] = useState(toTorontoInput(target.toTime ?? visit.startAt));
  const [withId, setWithId] = useState(target.swapWith ?? "");
  const [preview, setPreview] = useState<{ key: string; view: MoveView | null; error: string } | null>(null);
  const [cancelling, setCancelling] = useState(false);

  // Only places this demo could happen: pairs for general, own tables otherwise.
  const lanes = data.lanes.filter((l) => l.kind === from.kind && l.active && (from.kind === "pair" || l.roomId === from.roomId));
  const others = data.lanes
    .filter((l) => l.kind === from.kind)
    .flatMap((l) => l.visits.filter((v) => v.status === "booked" && v.id !== visit.id && v.kind === visit.kind).map((v) => ({ v, l })))
    .sort((a, b) => a.v.startAt.localeCompare(b.v.startAt));

  const at = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(local) ? fromToronto(local) : null;
  const unchanged = !swap && stationId === from.stationId && local === toTorontoInput(visit.startAt) && visit.status === "booked";
  const query = swap
    ? withId && `visit=${visit.id}&with=${withId}`
    : at && !unchanged && `visit=${visit.id}&station=${stationId}&startAt=${at.toISOString()}`;
  const key = query ? `${query}&r=${data.revision}` : "";

  useEffect(() => {
    if (!key) return;
    let stopped = false;
    const id = setTimeout(async () => {
      try {
        const res = await fetch(`/api/judging/view/move?${key}`, { cache: "no-store" });
        const body = await res.json();
        if (!stopped) setPreview({ key, view: res.ok ? body : null, error: res.ok ? "" : body.message });
      } catch {
        if (!stopped) setPreview({ key, view: null, error: "No connection. Try again." });
      }
    }, 200);
    return () => {
      stopped = true;
      clearTimeout(id);
    };
  }, [key]);

  const current = preview?.key === key ? preview : null;
  const clear = !!current?.view && !current.view.problems.length;

  async function commit() {
    const revision = current!.view!.revision;
    const sent = swap
      ? await act("visit.swap", { visitId: visit.id, withId, revision }, { done: "Demos swapped" })
      : await act("visit.move", { visitId: visit.id, stationId, startAt: at!.toISOString(), revision }, { done: "Demo moved" });
    if (sent.ok) onClose();
  }

  return (
    <>
      <DialogTitle className="pr-8 text-xl text-textPrimary">
        {visit.number} {visit.name}
      </DialogTitle>
      <DialogDescription className="text-textSecondary">
        {visit.track ? `${visit.track}. ` : ""}
        {visit.status === "held" ? `On hold. ${visit.holdReason ?? ""}` : `Now ${formatTime(visit.startAt)} in ${from.room}, ${from.label}.`}
      </DialogDescription>

      <div className="grid grid-cols-2 rounded-lg border border-border p-1" role="tablist" aria-label="How to move it">
        {["Choose a slot", "Swap with a team"].map((label, i) => (
          <button
            key={label}
            type="button"
            role="tab"
            aria-selected={swap === !!i}
            disabled={!!i && visit.status !== "booked"}
            onClick={() => setSwap(!!i)}
            className={cn("h-10 rounded-md text-sm font-medium disabled:opacity-40", swap === !!i ? "bg-brandSoft text-textPrimary" : "text-textMuted")}
          >
            {label}
          </button>
        ))}
      </div>

      {swap ? (
        <Field label="Team">
          {(props) => (
            <select {...props} className={selectClass} value={withId} onChange={(e) => setWithId(e.target.value)}>
              <option value="">Choose</option>
              {others.map(({ v, l }) => (
                <option key={v.id} value={v.id}>
                  {formatTime(v.startAt)} {l.room} {l.label}: {v.number} {v.name}
                </option>
              ))}
            </select>
          )}
        </Field>
      ) : (
        <div className="grid grid-cols-[1fr_9rem] gap-3">
          <Field label="Place">
            {(props) => (
              <select {...props} className={selectClass} value={stationId} onChange={(e) => setStationId(e.target.value)}>
                {lanes.map((l) => (
                  <option key={l.stationId} value={l.stationId}>
                    {l.room}, {l.label}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field label="Start">
            {(props) => (
              <Input
                {...props}
                type="time"
                className="h-11"
                value={local.slice(11, 16)}
                onChange={(e) => setLocal(`${local.slice(0, 10)}T${e.target.value}`)}
              />
            )}
          </Field>
        </div>
      )}

      <div role="status" className="min-h-6">
        {!key ? null : !current ? (
          <p className="text-textMuted">Checking</p>
        ) : current.error ? (
          <p className="text-error">{current.error}</p>
        ) : clear ? (
          <p className="font-medium text-success">This works for everyone</p>
        ) : (
          <>
            {[...new Set(current.view!.problems.map((p) => p.text))].map((text) => (
              <p key={text} className="text-error">
                {text}
              </p>
            ))}
            {current.view!.suggestion ? (
              <button
                type="button"
                className="mt-1 min-h-11 font-medium text-primary underline underline-offset-4"
                onClick={() => setLocal(toTorontoInput(current.view!.suggestion!))}
              >
                Use {formatTime(current.view!.suggestion)} instead
              </button>
            ) : null}
          </>
        )}
      </div>

      <Button className="h-12 text-base" disabled={!clear} loading={busy === "visit.move" || busy === "visit.swap"} onClick={commit}>
        {swap ? "Swap demos" : "Move demo"}
      </Button>
      <div className="flex gap-2 border-t border-border pt-4">
        <Button
          variant="outline"
          className="h-11 flex-1"
          loading={busy === "visit.next"}
          onClick={async () => {
            const sent = await act("visit.next", { visitId: visit.id }, { done: "Moved to the next opening" });
            if (sent.ok) onClose();
          }}
        >
          Next opening
        </Button>
        <Button variant="outline" className="h-11 flex-1 text-error" onClick={() => setCancelling(true)}>
          Cancel demo
        </Button>
      </div>
      <Button variant="ghost" className="h-11" onClick={() => onTeam(visit.projectId)}>
        Team details
      </Button>
      <NoteDialog
        open={cancelling}
        onClose={() => setCancelling(false)}
        title={`Cancel this demo for ${visit.name}?`}
        action="Cancel demo"
        danger
        onSubmit={async (reason) => {
          const sent = await act("visit.cancel", { visitId: visit.id, reason }, { done: "Demo cancelled" });
          if (sent.ok) onClose();
          return sent.ok;
        }}
      />
    </>
  );
}
