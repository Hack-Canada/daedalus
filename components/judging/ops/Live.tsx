"use client";

import { useMemo, useState } from "react";
import { toast } from "sonner";

import { useAct, useSnapshot, type Initial } from "@/lib/judging/client/snapshot";
import type { Viewer } from "@/lib/judging/page";
import type { OpsLane, OpsView } from "@/lib/judging/snapshots/ops";
import type { LaneVisit } from "@/lib/judging/snapshots/shared";
import { formatTime } from "@/lib/judging/time";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";

import { Field, PhaseClock, Strip } from "../bits";
import { Frame, type NavLink } from "../Frame";
import { Attention } from "./Attention";
import { MoveDialog, type MoveTarget } from "./MoveDialog";
import { TeamDialog } from "./TeamDialog";

export const OPS_LINKS: NavLink[] = [
  { href: "/judging/ops", label: "Live" },
  { href: "/judging/ops/setup", label: "Setup" },
  { href: "/judging/ops/results", label: "Results" },
];

export function Live({ viewer, initial }: { viewer: Viewer; initial: Initial<OpsView> }) {
  const live = useSnapshot<OpsView>("/api/judging/view/ops", initial, 4000);
  const { data } = live;
  const actions = useAct(live.refresh);
  const [target, setTarget] = useState<MoveTarget | null>(null);
  const [team, setTeam] = useState<string | null>(null);
  const [managing, setManaging] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [table, setTable] = useState(false);

  const rooms = useMemo(() => {
    const byRoom = new Map<string, OpsLane[]>();
    for (const lane of data.lanes) byRoom.set(lane.room, [...(byRoom.get(lane.room) ?? []), lane]);
    return [...byRoom];
  }, [data.lanes]);
  const open = (visit: LaneVisit, from: OpsLane) => setTarget({ visit, from });

  return (
    <Frame viewer={viewer} live={live} links={OPS_LINKS} className="px-4 pt-5 pb-16 sm:px-6">
      {data.published ? null : (
        <section className="mb-6 rounded-2xl border border-border bg-surface p-5">
          <h1 className="text-3xl text-textPrimary">No schedule yet</h1>
          <Button asChild className="mt-4 h-12 text-base">
            <a href="/judging/ops/setup">Build the schedule</a>
          </Button>
        </section>
      )}

      <Attention data={data} actions={actions} onMove={open} />

      <div className="mt-6 mb-3 flex flex-wrap items-center gap-2">
        <Input
          type="search"
          aria-label="Find a team, judge or sponsor"
          placeholder="Find a team, judge or sponsor"
          className="h-11 min-w-60 flex-1 sm:max-w-sm"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <Button variant="outline" className="h-11" aria-pressed={table} onClick={() => setTable(!table)}>
          {table ? "Show rooms" : "Show table"}
        </Button>
      </div>

      {table || search.trim() ? (
        <Table data={data} search={search} onOpen={open} onTeam={setTeam} />
      ) : (
        rooms.map(([room, lanes]) => (
          <section key={room} className="mt-6">
            <h2 className="font-display text-4xl leading-none text-textPrimary">{room}</h2>
            <ul className="mt-2 divide-y divide-border border-y border-border">
              {lanes.map((lane) => (
                <LaneRow key={lane.stationId} lane={lane} onOpen={open} onDrop={setTarget} lanes={data.lanes} onManage={() => setManaging(lane.stationId)} />
              ))}
            </ul>
          </section>
        ))
      )}

      <MoveDialog
        target={target}
        data={data}
        actions={actions}
        onTeam={(projectId) => {
          setTarget(null);
          setTeam(projectId);
        }}
        onClose={() => setTarget(null)}
      />
      <TeamDialog team={data.teams.find((t) => t.projectId === team) ?? null} actions={actions} onClose={() => setTeam(null)} />
      <LaneDialog lane={data.lanes.find((l) => l.stationId === managing) ?? null} actions={actions} onClose={() => setManaging(null)} />
    </Frame>
  );
}

const DRAG = "application/x-hc-visit";

function LaneRow({
  lane,
  lanes,
  onOpen,
  onDrop,
  onManage,
}: {
  lane: OpsLane;
  lanes: OpsLane[];
  onOpen: (visit: LaneVisit, from: OpsLane) => void;
  onDrop: (target: MoveTarget) => void;
  onManage: () => void;
}) {
  const [over, setOver] = useState<string | null>(null);
  const live = lane.visits.find((v) => v.status === "live");
  const queue = lane.visits.filter((v) => v.status === "booked" || v.status === "held");
  const late = Math.round(lane.behindMs / 60_000);
  const judges = lane.people.filter((p) => p.kind === "judge").map((p) => p.name);

  /** Dropping only fills in the dialog. Nothing moves until it's confirmed. */
  const drop = (onto: LaneVisit | null) => ({
    onDragOver: (e: React.DragEvent) => {
      if (!e.dataTransfer.types.includes(DRAG)) return;
      e.preventDefault();
      e.stopPropagation();
      setOver(onto?.id ?? "end");
    },
    onDragLeave: () => setOver(null),
    onDrop: (e: React.DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
      setOver(null);
      const id = e.dataTransfer.getData(DRAG);
      const from = lanes.find((l) => l.visits.some((v) => v.id === id));
      const visit = from?.visits.find((v) => v.id === id);
      if (!from || !visit || onto?.id === id) return;
      if (onto && onto.status === "booked" && visit.status === "booked") onDrop({ visit, from, swapWith: onto.id });
      else onDrop({ visit, from, toLane: lane.stationId, toTime: queue.at(-1)?.endAt ?? visit.startAt });
    },
  });

  return (
    <li className={cn("grid grid-cols-[minmax(0,1fr)] items-center gap-x-5 gap-y-2 py-3 lg:grid-cols-[9rem_15rem_minmax(0,1fr)_auto]", !lane.active && "opacity-60")}>
      <div className="flex items-start justify-between gap-3 lg:block">
        <div className="min-w-0 flex-1">
          <p className="font-medium text-textPrimary">{lane.label}</p>
          <p className="truncate text-sm text-textMuted lg:whitespace-normal">
            {lane.active ? (lane.kind === "pair" ? judges.join(", ") || "No judges" : "") : "Closed"}
          </p>
        </div>
        <div className="shrink-0 lg:hidden">
          <Progress lane={lane} late={late} onManage={onManage} />
        </div>
      </div>

      <div className="min-w-0 text-textPrimary">
        {live && lane.live?.timer ? (
          <>
            <p className="truncate font-medium">
              {live.number} {live.name}
            </p>
            <div className="mt-1 flex items-center gap-3 text-sm text-primary">
              <PhaseClock clock={lane.live.timer} startAt={live.startAt} className="text-2xl" />
              <Strip clock={lane.live.timer} startAt={live.startAt} />
            </div>
          </>
        ) : (
          <p className="text-textMuted">{lane.done && !queue.length ? "Finished" : "Nobody presenting"}</p>
        )}
      </div>

      <ol className="flex gap-1.5 overflow-x-auto pb-1" aria-label={`Queue for ${lane.room} ${lane.label}`} {...drop(null)}>
        {queue.map((visit) => (
          <li key={visit.id} className="shrink-0" {...drop(visit)}>
            <button
              type="button"
              draggable
              onDragStart={(e) => {
                e.dataTransfer.setData(DRAG, visit.id);
                e.dataTransfer.effectAllowed = "move";
              }}
              onClick={() => onOpen(visit, lane)}
              className={cn(
                "w-34 rounded-md border border-border bg-surface px-2.5 py-1.5 text-left hover:border-primary/60",
                visit.status === "held" && "border-gold bg-goldSoft",
                over === visit.id && "border-primary ring-2 ring-primary",
              )}
            >
              <span className="block text-sm text-textMuted tabular-nums">
                {visit.status === "held" ? "On hold" : formatTime(visit.startAt)}
                {visit.teamHere || visit.checkedIn ? <span className="font-medium text-success"> Here</span> : null}
              </span>
              <span className="block truncate text-sm text-textPrimary">
                {visit.number} {visit.name}
              </span>
            </button>
          </li>
        ))}
        <li
          aria-hidden
          className={cn("min-h-13 min-w-10 flex-1 rounded-md", over === "end" && "bg-brandSoft ring-2 ring-primary ring-inset", !queue.length && "border border-dashed border-border")}
        />
      </ol>

      <div className="hidden lg:block">
        <Progress lane={lane} late={late} onManage={onManage} />
      </div>
    </li>
  );
}

function Progress({ lane, late, onManage }: { lane: OpsLane; late: number; onManage: () => void }) {
  return (
    <div className="flex items-center gap-4 text-sm whitespace-nowrap">
      <span className="text-right lg:w-14 text-textPrimary tabular-nums">
        {lane.done} of {lane.total}
      </span>
      <span className={cn("text-right font-medium lg:w-20", late > 0 ? "text-goldInk" : "text-success max-sm:hidden")}>
        {late > 0 ? `${late} min late` : lane.total ? "On time" : ""}
      </span>
      <span className="w-24 text-right max-sm:hidden">{lane.finishAt ? `Ends ${formatTime(lane.finishAt)}` : ""}</span>
      <Button variant="outline" className="h-11 lg:h-9" onClick={onManage} aria-label={`Manage ${lane.room} ${lane.label}`}>
        Manage
      </Button>
    </div>
  );
}

function LaneDialog({ lane, actions: { act, busy }, onClose }: { lane: OpsLane | null; actions: ReturnType<typeof useAct>; onClose: () => void }) {
  return (
    <Dialog open={!!lane} onOpenChange={(open) => !open && onClose()}>
      <DialogContent aria-describedby={undefined}>
        {lane ? <LaneForm key={lane.stationId} lane={lane} act={act} busy={busy} onClose={onClose} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function LaneForm({ lane, act, busy, onClose }: ReturnType<typeof useAct> & { lane: OpsLane; onClose: () => void }) {
  const [minutes, setMinutes] = useState("5");
  const [reason, setReason] = useState("");
  const ready = reason.trim().length >= 3;
  const people = lane.people.map((p) => p.name).join(", ");
  const finish = (ok: boolean) => ok && onClose();
  return (
    <>
      <DialogTitle className="pr-8 font-display text-3xl font-normal text-textPrimary">
        {lane.room}, {lane.label}
      </DialogTitle>
      {people ? <p>{people}</p> : null}
      {lane.finishAt ? <p className="sm:hidden">Ends {formatTime(lane.finishAt)}</p> : null}
      <Button asChild variant="outline" className="h-12">
        <a href={`/judging/volunteer?station=${encodeURIComponent(lane.stationId)}`}>Run the clock here</a>
      </Button>
      {lane.active ? (
        <>
          <Field label="Reason" className="border-t border-border pt-4">
            {(props) => <Input {...props} className="h-11" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Projector failed" />}
          </Field>
          <div className="flex items-end gap-2">
            <Field label="Minutes" className="w-24">
              {(props) => <Input {...props} type="number" min={1} max={60} className="h-12" value={minutes} onChange={(e) => setMinutes(e.target.value)} />}
            </Field>
            <Button
              className="h-12 flex-1"
              disabled={!ready || !Number(minutes)}
              loading={busy === "lane.delay"}
              onClick={async () => {
                const sent = await act("lane.delay", { stationId: lane.stationId, minutes: Number(minutes), reason }, { done: "Delay sent to everyone affected" });
                if (sent.ok && sent.result.held) toast.warning(`${sent.result.held} on hold. Pick a new time for each.`);
                finish(sent.ok);
              }}
            >
              Delay the queue
            </Button>
          </div>
          <Button
            variant="outline"
            className="h-12 text-error"
            disabled={!ready}
            loading={busy === "lane.close"}
            onClick={async () => finish((await act("lane.close", { stationId: lane.stationId, reason }, { done: "Closed. Its teams have new slots" })).ok)}
          >
            Close and move its teams
          </Button>
        </>
      ) : (
        <Button className="h-12" loading={busy === "lane.open"} onClick={async () => finish((await act("lane.open", { stationId: lane.stationId }, { done: "Open again" })).ok)}>
          Open again
        </Button>
      )}
    </>
  );
}

const STATUS: Record<LaneVisit["status"], [string, string]> = {
  booked: ["", ""],
  live: ["Now", "text-primary"],
  done: ["Done", "text-success"],
  held: ["On hold", "text-goldInk"],
  no_show: ["Absent", "text-error"],
  cancelled: ["Cancelled", ""],
};

function Table({
  data,
  search,
  onOpen,
  onTeam,
}: {
  data: OpsView;
  search: string;
  onOpen: (visit: LaneVisit, from: OpsLane) => void;
  onTeam: (projectId: string) => void;
}) {
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  // "42" should find team 42, not every 10:42 or team 142.
  const matches = (number: number, text: string) =>
    words.every((w) => (/^\d+$/.test(w) ? String(number) === w : text.toLowerCase().includes(w)));
  const rows = data.lanes
    .flatMap((lane) => lane.visits.map((visit) => ({ visit, lane })))
    .filter(({ visit, lane }) =>
      matches(visit.number, `${visit.name} ${visit.track} ${lane.room} ${lane.label} ${lane.people.map((p) => p.name).join(" ")}`),
    )
    .sort((a, b) => a.visit.startAt.localeCompare(b.visit.startAt) || a.visit.number - b.visit.number);
  const booked = new Set(data.lanes.flatMap((l) => l.visits.map((v) => v.projectId)));
  const loose = data.teams.filter((t) => !booked.has(t.projectId) && matches(t.number, t.name));
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[40rem] text-left">
        <thead className="border-b border-border text-sm text-textMuted">
          <tr>
            {["Time", "Team", "For", "Place", "Judges", ""].map((h, i) => (
              <th key={i} className="py-2 pr-4 font-normal">
                {h || <span className="sr-only">Status</span>}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {rows.map(({ visit, lane }) => {
            const [text, tone] = STATUS[visit.status];
            const movable = visit.status === "booked" || visit.status === "held";
            return (
              <tr key={visit.id}>
                <td className="py-2 pr-4 whitespace-nowrap tabular-nums">{formatTime(visit.startAt)}</td>
                <td className="max-w-72 pr-4 text-textPrimary">
                  <button
                    type="button"
                    className="min-h-11 text-left underline-offset-4 hover:underline lg:min-h-0"
                    onClick={() => (movable ? onOpen(visit, lane) : onTeam(visit.projectId))}
                  >
                    {visit.number} {visit.name}
                  </button>
                </td>
                <td className="pr-4">{visit.track || "General"}</td>
                <td className="pr-4 whitespace-nowrap">
                  {lane.room}, {lane.label}
                </td>
                <td className="pr-4 text-sm">{lane.people.filter((p) => p.kind === "judge").map((p) => p.name).join(", ")}</td>
                <td className={cn("font-medium whitespace-nowrap", tone)}>{text}</td>
              </tr>
            );
          })}
          {loose.map((t) => (
            <tr key={t.projectId}>
              <td className="py-2 pr-4 text-goldInk">No slot</td>
              <td className="pr-4 text-textPrimary">
                <button type="button" className="min-h-11 text-left underline-offset-4 hover:underline lg:min-h-0" onClick={() => onTeam(t.projectId)}>
                  {t.number} {t.name}
                </button>
              </td>
              <td colSpan={4} />
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length + loose.length ? null : <p className="py-8 text-textMuted">No match for {`"${search}"`}.</p>}
    </div>
  );
}
