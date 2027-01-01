"use client";

import { useState } from "react";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";

import { Field, selectClass } from "../bits";
import { Heading, type SetupProps } from "./Setup";

type Judge = SetupProps["data"]["staff"][number];
const DRAG = "application/x-hc-judge";

/** Rooms hold pairs, pairs hold judges. Drag someone, or use their menu. */
export function Pairs({ data, act, busy }: SetupProps) {
  const [over, setOver] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const judges = data.staff.filter((s) => s.kind === "judge");
  const pairs = data.stations.filter((s) => s.kind === "pair" && s.active);
  const rooms = data.rooms.filter((r) => pairs.some((p) => p.roomId === r.id));
  const loose = judges.filter((j) => !pairs.some((p) => p.id === j.stationId));
  const here = judges.filter((j) => j.here).length;
  const assign = (staffId: string, stationId: string | null) => act("staff.assign", { staffId, stationId }, { key: staffId });

  const drop = (stationId: string | null) => ({
    onDragOver: (e: React.DragEvent) => {
      if (!e.dataTransfer.types.includes(DRAG)) return;
      e.preventDefault();
      setOver(stationId ?? "loose");
    },
    onDragLeave: () => setOver(null),
    onDrop: (e: React.DragEvent) => {
      e.preventDefault();
      setOver(null);
      const staffId = e.dataTransfer.getData(DRAG);
      if (judges.find((j) => j.id === staffId)?.stationId !== stationId) void assign(staffId, stationId);
    },
  });

  const row = (judge: Judge) => (
    <li
      key={judge.id}
      draggable
      onDragStart={(e) => e.dataTransfer.setData(DRAG, judge.id)}
      className={cn("flex cursor-grab items-center gap-2 py-1", busy === judge.id && "opacity-50")}
    >
      <label className="grid size-11 shrink-0 cursor-pointer place-items-center lg:size-8">
        <input
          type="checkbox"
          className="size-5 accent-primary"
          checked={judge.here}
          aria-label={`${judge.name} is checked in`}
          onChange={(e) => act("staff.checkIn", { staffId: judge.id, here: e.target.checked }, { key: judge.id })}
        />
      </label>
      <button type="button" className="min-h-11 min-w-0 flex-1 text-left lg:min-h-8" onClick={() => setEditing(judge.id)}>
        <span className={cn("block truncate hover:underline", judge.here ? "text-textPrimary" : "text-textMuted")}>{judge.name}</span>
        <span className="block truncate text-sm text-textMuted">
          {judge.affiliation}
          {judge.conflicts.length ? ` (${judge.conflicts.length} conflicts)` : ""}
        </span>
      </button>
    </li>
  );

  const chosen = judges.find((j) => j.id === editing) ?? null;
  return (
    <>
      <Heading
        action={
          <Button
            className="h-12 text-base"
            loading={busy === "pairs.apply"}
            disabled={here < 2 || data.started}
            onClick={() => {
              if (judges.some((j) => j.stationId) && !window.confirm("Replace the current pairs?")) return;
              void act("pairs.apply", {}, { done: "Judges paired" });
            }}
          >
            Pair up {here} checked-in judges
          </Button>
        }
      >
        Judges
      </Heading>
      <p className="mt-1">
        {here} of {judges.length} checked in, {pairs.filter((p) => judges.some((j) => j.stationId === p.id)).length} of {pairs.length} pairs staffed
      </p>

      <div className={cn("mt-6 rounded-lg", over === "loose" && "bg-brandSoft")} {...drop(null)}>
        {loose.length ? (
          <>
            <h2 className="font-medium text-goldInk">Not in a pair</h2>
            <ul className="grid gap-x-8 sm:grid-cols-2 xl:grid-cols-3">{loose.map(row)}</ul>
          </>
        ) : over !== null ? (
          <p className="py-4 text-center text-textMuted">Drop here to take them off their pair</p>
        ) : null}
      </div>

      {rooms.map((room) => (
        <section key={room.id} className="mt-7">
          <h2 className="font-display text-4xl leading-none text-textPrimary">{room.name}</h2>
          <div className="mt-2 grid border-t border-border sm:grid-cols-2 xl:grid-cols-3">
            {pairs
              .filter((p) => p.roomId === room.id)
              .map((pair) => {
                const seated = judges.filter((j) => j.stationId === pair.id);
                return (
                  <div
                    key={pair.id}
                    className={cn("min-h-32 border-b border-border py-3 sm:pr-6", over === pair.id && "bg-brandSoft ring-2 ring-primary ring-inset")}
                    {...drop(pair.id)}
                  >
                    <h3 className="font-medium text-textPrimary">
                      {pair.label}
                      {seated.length === 2 ? null : (
                        <span className="ml-2 text-sm text-goldInk">{seated.length ? `${seated.length} judge${seated.length > 1 ? "s" : ""}` : "Empty"}</span>
                      )}
                    </h3>
                    <ul>{seated.map(row)}</ul>
                  </div>
                );
              })}
          </div>
        </section>
      ))}
      {judges.length ? null : <p className="mt-6">No judges yet. Add them under Access.</p>}

      <Dialog open={!!chosen} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent aria-describedby={undefined}>
          {chosen ? (
            <>
              <DialogTitle className="pr-8 text-xl text-textPrimary">{chosen.name}</DialogTitle>
              <Field label="Pair">
                {(props) => (
                  <select
                    {...props}
                    className={selectClass}
                    value={chosen.stationId ?? ""}
                    disabled={busy === chosen.id}
                    onChange={(e) => assign(chosen.id, e.target.value || null)}
                  >
                    <option value="">Not in a pair</option>
                    {pairs.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.room}, {p.label}
                      </option>
                    ))}
                  </select>
                )}
              </Field>
              <Field label="Conflicts of interest" hint="They won't be scheduled together">
                {(props) => (
                  <select
                    {...props}
                    className={selectClass}
                    value=""
                    onChange={(e) =>
                      act("conflict.set", { staffId: chosen.id, projectId: e.target.value, on: true }, { key: chosen.id })
                    }
                  >
                    <option value="">Add a team</option>
                    {data.teams
                      .filter((t) => !chosen.conflicts.includes(t.projectId))
                      .map((t) => (
                        <option key={t.projectId} value={t.projectId}>
                          {t.number} {t.name}
                        </option>
                      ))}
                  </select>
                )}
              </Field>
              <ul className="divide-y divide-border">
                {chosen.conflicts.map((projectId) => {
                  const team = data.teams.find((t) => t.projectId === projectId);
                  return (
                    <li key={projectId} className="flex items-center justify-between py-1">
                      <span>
                        {team?.number} {team?.name}
                      </span>
                      <Button variant="ghost" className="h-11" onClick={() => act("conflict.set", { staffId: chosen.id, projectId, on: false }, { key: chosen.id })}>
                        Remove
                      </Button>
                    </li>
                  );
                })}
              </ul>
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}
