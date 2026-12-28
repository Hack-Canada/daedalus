"use client";

import { useState } from "react";
import { Volume2, VolumeX } from "lucide-react";
import { toast } from "sonner";

import { judgeBar } from "@/lib/judging/client/judge-bar";
import { useAct, useSnapshot, type Initial } from "@/lib/judging/client/snapshot";
import { useScorecards } from "@/lib/judging/client/use-outbox";
import type { Viewer } from "@/lib/judging/page";
import { missingRows } from "@/lib/judging/scoring";
import type { JudgeView } from "@/lib/judging/snapshots/judge";
import type { LaneVisit } from "@/lib/judging/snapshots/shared";
import { formatTime } from "@/lib/judging/time";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";

import { Countdown, Field, PhaseClock, Strip, useChange, useChimes, useClock } from "../bits";
import { ClockControls } from "../ClockControls";
import { Frame, type NavLink } from "../Frame";
import { ProjectPanel } from "../ProjectPanel";
import { NOT_SAVED, SaveState, Scorecard } from "./Scorecard";

export const JUDGE_LINKS: NavLink[] = [
  { href: "/judging/judge", label: "Demos" },
  { href: "/judging/judge/picks", label: "Picks" },
  { href: "/judging/judge/finals", label: "Finals" },
];

type Data = JudgeView | { me: JudgeView["me"]; station: null };

export function Judge({ viewer, initial }: { viewer: Viewer; initial: Initial<Data> }) {
  const live = useSnapshot<Data>("/api/judging/view/judge", initial, 2500);
  const { data, refresh } = live;
  return (
    <Frame viewer={viewer} live={live} links={JUDGE_LINKS} className="flex min-h-0 flex-col">
      {!data.me.confirmed ? (
        <ConfirmName data={data} refresh={refresh} />
      ) : data.station ? (
        <Desk viewer={viewer} data={data} refresh={refresh} />
      ) : (
        <div className="mx-auto w-full max-w-lg px-4 py-12">
          <h1 className="text-4xl text-textPrimary">No room yet</h1>
          <p className="mt-2">An organizer is pairing judges. Your room will show up here.</p>
        </div>
      )}
    </Frame>
  );
}

function ConfirmName({ data, refresh }: { data: Data; refresh: () => Promise<void> }) {
  const { act, busy } = useAct(refresh);
  const [name, setName] = useState(data.me.name);
  return (
    <form
      className="mx-auto flex w-full max-w-md flex-col gap-6 px-4 py-10"
      onSubmit={(event) => {
        event.preventDefault();
        void act("judge.confirmName", { name });
      }}
    >
      {data.station ? (
        <div className="text-textPrimary">
          <h1 className="font-display text-7xl leading-none">{data.station.room}</h1>
          <p className="mt-1 font-display text-3xl">{data.station.label}</p>
          {data.partners.length ? <p className="mt-2 text-lg">With {data.partners.join(" and ")}</p> : null}
        </div>
      ) : (
        <h1 className="text-4xl text-textPrimary">Welcome</h1>
      )}
      <Field label="Your name, as teams should see it">
        {(props) => (
          <Input {...props} className="h-12 text-lg" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
        )}
      </Field>
      <Button type="submit" className="h-14 text-lg" loading={busy !== null} disabled={name.trim().length < 2}>
        Confirm name
      </Button>
    </form>
  );
}

function Desk({
  viewer,
  data,
  refresh,
}: {
  viewer: Viewer;
  data: JudgeView;
  refresh: () => Promise<void>;
}) {
  const actions = useAct(refresh);
  const { act, busy } = actions;
  const cards = useScorecards(viewer.eventId, viewer.userId!, data.cards);
  const [picked, setPicked] = useState<string | null>(null);
  const [queueOpen, setQueueOpen] = useState(false);
  const [showMissing, setShowMissing] = useState(false);
  const [saving, setSaving] = useState(false);

  const { lane } = data;
  const live = lane.visits.find((v) => v.status === "live") ?? null;
  const booked = lane.visits.filter((v) => v.status === "booked");
  const next = booked[0] ?? null;
  const following = live ?? next ?? lane.visits.findLast((v) => v.status === "done") ?? null;
  const projectId = picked ?? following?.projectId ?? null;
  const visit = lane.visits.findLast((v) => v.projectId === projectId) ?? null;

  // The team a judge moved on to has just started, so follow the room again.
  useChange(live?.projectId ?? null, (now) => {
    if (now && now === picked) setPicked(null);
  });

  const scorable = !!projectId && data.scorable.includes(projectId);
  const card = projectId ? cards.read(projectId, "general") : null;
  // A card counts as owed until it is submitted, even if only on this device.
  const owed = data.owed.filter((o) => !cards.read(o.projectId, "general").submitted && o.projectId !== live?.projectId);
  const canRun = !data.timekeeper;
  // Where "Save and next" goes: on through the queue, then back to what's owed.
  const at = lane.visits.findIndex((v) => v.projectId === projectId);
  const after = lane.visits.slice(at + 1).find((v) => v.status === "booked" || v.status === "live");
  const target = after?.projectId ?? owed.find((o) => o.projectId !== projectId)?.projectId ?? null;
  const filed = !!card?.submitted && card.stored;
  const bar = judgeBar({
    canRun,
    liveId: live?.projectId ?? null,
    shownId: projectId,
    scorable,
    filed,
    hasNext: !!target,
  });
  // Three buttons have to share a phone's width.
  const tight = canRun && (live || next) && bar.save && "px-2 text-base whitespace-nowrap sm:px-6 sm:text-lg";

  const choose = (id: string) => {
    setPicked(id === live?.projectId ? null : id);
    setShowMissing(false);
    setQueueOpen(false);
    window.scrollTo({ top: 0 });
  };

  async function saveAndNext() {
    if (!projectId || !card) return;
    if (!card.submitted) {
      if (missingRows(data.rubric, card.fields.scores).length) {
        setShowMissing(true);
        return;
      }
    }
    setSaving(true);
    if (!card.submitted) await cards.edit(projectId, "general", card.fields, true);
    const safe = await cards.secure(projectId, "general");
    setSaving(false);
    if (!safe) toast.error(NOT_SAVED);
    else if (target) choose(target);
  }

  const queue = (
    <Queue
      visits={lane.visits}
      selected={projectId}
      onChoose={choose}
      stateOf={(v) => {
        const c = cards.read(v.projectId, "general");
        if (v.status === "live") return ["Now", "text-primary"];
        if (v.status === "held") return ["On hold", "text-goldInk"];
        if (v.status === "no_show") return ["Absent", "text-textMuted"];
        if (v.status === "booked") return v === next ? ["Next", "text-textPrimary"] : ["", ""];
        if (c.state === "device" || c.state === "conflict") return ["Not sent", "text-goldInk"];
        return c.submitted ? ["Scored", "text-success"] : ["No score", "text-error"];
      }}
    />
  );
  const place = (
    <div className="text-textPrimary">
      <p className="font-display text-4xl leading-none lg:text-5xl">{data.station.room}</p>
      <p className="mt-0.5 font-display text-2xl">{data.station.label}</p>
      {data.partners.length ? (
        <p className="mt-1 text-sm text-textSecondary">With {data.partners.join(" and ")}</p>
      ) : null}
    </div>
  );

  return (
    <>
      <div className="flex-1 pb-44 lg:grid lg:h-[calc(100dvh-3.5rem-6.5rem)] lg:flex-none lg:grid-cols-[18rem_minmax(0,1fr)_minmax(22rem,26rem)] lg:pb-0">
        <aside className="hidden overflow-y-auto border-r border-border lg:block">
          <div className="p-5">{place}</div>
          {queue}
        </aside>

        <section className="px-4 pt-4 lg:overflow-y-auto lg:px-8 lg:pt-6">
          <div className="mb-4 flex items-start justify-between lg:hidden">
            {place}
            <Button variant="outline" className="h-11" onClick={() => setQueueOpen(true)}>
              Queue {lane.done}/{lane.total}
            </Button>
          </div>
          {owed.length ? (
            <button
              type="button"
              className="mb-4 w-full rounded-lg border border-error px-4 py-3 text-left font-medium text-error"
              onClick={() => choose(owed[0].projectId)}
            >
              {owed.length === 1 ? `Score ${owed[0].name}` : `${owed.length} teams still need your score`}
            </button>
          ) : null}
          {visit || projectId ? (
            <>
              <p className="mb-1 font-medium text-textMuted">
                {visit
                  ? `Team ${visit.number}${visit.status === "live" ? ", presenting now" : visit.status === "done" ? ", finished" : ` at ${formatTime(visit.startAt)}`}`
                  : null}
              </p>
              <ProjectPanel projectId={projectId!} />
            </>
          ) : (
            <h1 className="text-3xl text-textPrimary">No demos booked here yet</h1>
          )}
        </section>

        {projectId ? (
          <section
            aria-label="Scorecard"
            className="mt-6 border-t border-border px-4 pt-5 lg:mt-0 lg:overflow-y-auto lg:border-t-0 lg:border-l lg:px-6 lg:pb-6"
          >
            {scorable && cards.ready ? (
              <Scorecard
                key={projectId}
                projectId={projectId}
                rubric="general"
                rows={data.rubric}
                max={data.max}
                cards={cards}
                showMissing={showMissing}
              />
            ) : (
              <>
                <p className="text-textPrimary">
                  {scorable ? "Opening your scorecard" : "Scoring opens when the demo starts"}
                </p>
                <ul className="mt-3 divide-y divide-border border-y border-border">
                  {data.rubric.map((row) => (
                    <li key={row.key} className="flex justify-between py-2.5">
                      <span>{row.label}</span>
                      <span className="text-textMuted tabular-nums">{row.weight}%</span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </section>
        ) : null}
      </div>

      <footer className="fixed inset-x-0 bottom-0 z-20 border-t border-border bg-surface px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:h-26">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:gap-8">
          <div className="min-w-0 flex-1 text-textPrimary">
            {live && lane.live?.timer ? (
              <LiveClock visit={live} timer={lane.live.timer} away={live.projectId !== projectId} onReturn={() => choose(live.projectId)} />
            ) : next ? (
              <p className="flex items-baseline gap-3">
                <Countdown to={next.startAt} className="font-display text-4xl" />
                <span className="truncate">
                  until {next.number} {next.name}
                </span>
              </p>
            ) : (
              <p className="text-lg">{lane.total && lane.done === lane.total ? "All demos are done" : "Nothing scheduled"}</p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <ClockControls {...actions} live={live} next={next} canRun={canRun} className={cn("h-14", tight && "px-2 sm:px-4")} />
            {canRun && !live && next ? (
              <Button className={cn("h-14 flex-1 px-6 text-lg", tight)} loading={busy === "visit.start"} onClick={() => act("visit.start", { visitId: next.id })}>
                Start demo
              </Button>
            ) : bar.finish && live ? (
              <Button className={cn("h-14 flex-1 px-6 text-lg", tight)} variant={bar.lead === "finish" ? "default" : "outline"} loading={busy === "visit.finish"} onClick={() => act("visit.finish", { visitId: live.id })}>
                Finish demo
              </Button>
            ) : null}
            {bar.save && card ? (
              <Button
                className={cn("h-14 flex-1 px-6 text-lg lg:w-56", tight)}
                variant={bar.lead === "save" ? "default" : "outline"}
                disabled={card.state === "conflict" || !cards.ready}
                loading={saving}
                onClick={saveAndNext}
              >
                {filed ? "Next team" : "Save and next"}
              </Button>
            ) : null}
          </div>
        </div>
        {scorable && card ? (
          <p className="mt-1 min-h-5 text-right">
            <SaveState card={card} />
          </p>
        ) : null}
      </footer>

      <Dialog open={queueOpen} onOpenChange={setQueueOpen}>
        <DialogContent className="gap-2 p-0 pt-5" aria-describedby={undefined}>
          <DialogTitle className="px-5 text-xl text-textPrimary">Queue</DialogTitle>
          {queue}
        </DialogContent>
      </Dialog>
    </>
  );
}

function LiveClock({
  visit,
  timer,
  away,
  onReturn,
}: {
  visit: LaneVisit;
  timer: NonNullable<NonNullable<JudgeView["lane"]["live"]>["timer"]>;
  away: boolean;
  onReturn: () => void;
}) {
  const { current } = useClock(timer, visit.startAt);
  const sound = useChimes(current?.key ?? null);
  return (
    <div className="flex items-center gap-4">
      <div className="min-w-0 flex-1">
        <div className="mb-2 flex items-baseline justify-between gap-4">
          <PhaseClock clock={timer} startAt={visit.startAt} className="text-4xl" />
          {away ? (
            <button type="button" className="truncate text-sm font-medium text-primary underline underline-offset-4" onClick={onReturn}>
              {visit.name}
            </button>
          ) : null}
        </div>
        <Strip clock={timer} startAt={visit.startAt} />
      </div>
      <SoundSwitch {...sound} />
    </div>
  );
}

export function SoundSwitch({ on, toggle }: { on: boolean; toggle: () => void }) {
  const Icon = on ? Volume2 : VolumeX;
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label="Sound at each phase"
      onClick={toggle}
      className="grid size-11 shrink-0 place-items-center rounded-lg text-textMuted hover:bg-wash hover:text-textPrimary"
    >
      <Icon className="size-5" />
    </button>
  );
}

export function Queue({
  visits,
  selected,
  onChoose,
  stateOf,
}: {
  visits: LaneVisit[];
  selected?: string | null;
  onChoose?: (projectId: string) => void;
  stateOf: (visit: LaneVisit) => readonly string[];
}) {
  return (
    <ol className="divide-y divide-border border-t border-border">
      {visits.map((visit) => {
        const [text, tone] = stateOf(visit);
        const row = (
          <>
            <span className="w-18 shrink-0 text-sm text-textMuted tabular-nums">{formatTime(visit.startAt)}</span>
            <span className="min-w-0 flex-1 truncate text-textPrimary">
              {visit.number} {visit.name}
            </span>
            {text ? <span className={cn("shrink-0 text-sm font-medium", tone)}>{text}</span> : null}
          </>
        );
        const style = cn(
          "flex min-h-12 w-full items-center gap-2 px-5 py-2 text-left",
          selected === visit.projectId && "bg-brandSoft",
        );
        return (
          <li key={visit.id}>
            {onChoose ? (
              <button
                type="button"
                aria-current={selected === visit.projectId || undefined}
                className={cn(style, "hover:bg-wash")}
                onClick={() => onChoose(visit.projectId)}
              >
                {row}
              </button>
            ) : (
              <div className={style}>{row}</div>
            )}
          </li>
        );
      })}
    </ol>
  );
}
