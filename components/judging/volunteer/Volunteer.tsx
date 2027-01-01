"use client";

import { useRouter } from "next/navigation";
import { Check } from "lucide-react";

import { useAct, useNow, useSnapshot, useStale, type Initial } from "@/lib/judging/client/snapshot";
import type { Viewer } from "@/lib/judging/page";
import type { VolunteerView } from "@/lib/judging/snapshots/judge";
import type { Lane, LaneVisit } from "@/lib/judging/snapshots/shared";
import { formatCountdown } from "@/lib/judging/time";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

import { selectClass, useChimes, useClock } from "../bits";
import { ClockControls, FinishDemo, follow, StartDemo } from "../ClockControls";
import { Frame } from "../Frame";
import { Place, SoundSwitch } from "../judge/Judge";
import { Digits, PhaseDigits, OfflineNote, PhaseAfter, PhaseField, PhaseName, PhaseSteps, Time } from "../PhaseField";

type Timer = NonNullable<NonNullable<Lane["live"]>["timer"]>;

export function Volunteer({
  viewer,
  initial,
  station,
}: {
  viewer: Viewer;
  initial: Initial<VolunteerView>;
  station: string | null;
}) {
  const url = `/api/judging/view/volunteer${station ? `?station=${encodeURIComponent(station)}` : ""}`;
  const live = useSnapshot<VolunteerView>(url, initial, 2500);
  const { data } = live;
  const router = useRouter();
  return (
    <Frame
      viewer={viewer}
      live={live}
      links={
        data.stations.length
          ? [
              { href: "/judging/ops", label: "Live" },
              { href: "/judging/volunteer", label: "Run a room" },
            ]
          : []
      }
      place={data.lane ? <Place room={data.lane.room}><Progress lane={data.lane} /></Place> : null}
      // What sits above the clock: the header, and for organizers the menu and room list.
      className={cn("flex w-full flex-col", data.stations.length ? "[--above:10.5rem] md:[--above:7.25rem]" : "[--above:3.5rem]")}
    >
      {data.stations.length ? (
        <select
          aria-label="Station"
          className={cn(selectClass, "mx-4 mt-4 w-auto")}
          value={data.lane?.stationId ?? ""}
          onChange={(e) => router.push(`/judging/volunteer?station=${encodeURIComponent(e.target.value)}`)}
        >
          <option value="" disabled>
            Choose a room
          </option>
          {data.stations.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      ) : null}
      {data.lane ? (
        <Desk key={data.lane.stationId} lane={data.lane} refresh={live.refresh} tall />
      ) : (
        <div className="mx-auto w-full max-w-lg px-4 py-16">
          <h1 className="text-5xl text-textPrimary">No room yet</h1>
          <p className="mt-3 text-lg">{data.stations.length ? "Choose one above." : "An organizer will assign you one. It shows up here."}</p>
        </div>
      )}
    </Frame>
  );
}

/** Late first, since that's what a timekeeper can act on. */
function Progress({ lane }: { lane: Lane }) {
  const late = Math.round(lane.behindMs / 60_000);
  return <>{late > 0 && <><b className="text-textPrimary">{late} min late</b>, </>}{lane.label}, {lane.done} of {lane.total}<span className="max-sm:sr-only"> done</span></>;
}

/** Runs one station. `tall` gives the clock the whole screen. */
export function Desk({ lane, refresh, tall }: { lane: Lane; refresh: () => Promise<void>; tall?: boolean }) {
  const actions = useAct(refresh);
  const { act, busy } = actions;
  const live = lane.visits.find((v) => v.status === "live") ?? null;
  const booked = lane.visits.filter((v) => v.status === "booked");
  const next = booked[0] ?? null;
  const field = cn(
    "flex min-h-80 flex-col p-5 sm:p-8",
    // Leaves the next team in view under the clock on a phone.
    tall ? "h-[calc(100dvh-var(--above)-var(--notice)-6rem-6.75rem)] lg:sticky lg:top-14 lg:h-[calc(100dvh-var(--above)-var(--notice)-6rem)]" : "-mx-4 h-[28rem] sm:mx-0 sm:rounded-lg",
  );
  // Still tappable, in case the connection is back before this screen knows.
  const stale = useStale();
  const Empty = tall ? "h1" : "h2";
  return (
    <>
      {tall ? null : (
        <h1 className="mb-4 flex items-baseline justify-between gap-4 text-3xl text-textPrimary">
          {lane.room} <span className="font-sans text-base"><Progress lane={lane} /></span>
        </h1>
      )}
      <div className={cn(tall && "pb-24 lg:grid lg:grid-cols-[minmax(0,1fr)_24rem] lg:items-start")}>
        {live && lane.live?.timer ? (
          <Running visit={live} timer={lane.live.timer} className={field} />
        ) : next ? (
          <Upcoming visit={next} className={field} arriving={busy === "visit.checkIn"}
            onArrive={() => void act("visit.checkIn", { visitId: next.id }).then(() => follow("start-demo"))} />
        ) : (
          <section className={cn(field, "justify-center bg-surface", !tall && "h-auto min-h-0")}>
            <Empty className="text-4xl text-textPrimary">{lane.done ? "All demos here are done" : "Nothing booked here yet"}</Empty>
            {tall ? <p className="mt-2 text-lg">{lane.done ? "A late demo would show up here." : "Demos show up once organizers publish the schedule."}</p> : null}
          </section>
        )}
        <section className={cn(tall ? "px-5 lg:px-6" : "mt-6 pb-28")}>
          <Queue visits={lane.visits} skip={live ?? next} />
        </section>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-border bg-surface p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        {/* Under the clock on a laptop, not under the list. */}
        <div className={cn("flex h-18 gap-2", tall ? "max-lg:mx-auto max-lg:max-w-3xl lg:mr-96 lg:px-5" : "mx-auto max-w-2xl")}>
          <ClockControls {...actions} live={live} next={next} timer={lane.live?.timer} canRun className="h-full border-line px-4 text-base" />
          {live && lane.live?.timer ? (
            <FinishDemo key={live.id} {...actions} visit={live} timer={lane.live.timer}
              className={cn("h-full flex-1 border-line px-3 text-2xl font-bold", stale && "opacity-50")} />
          ) : !live && next ? (
            <StartDemo {...actions} visit={next} className={cn("h-full flex-1 px-3 text-2xl font-bold whitespace-nowrap", stale && "opacity-50")} />
          ) : null}
        </div>
      </div>
    </>
  );
}

/** The number on the team's table, then its name. */
function Team({ visit }: { visit: LaneVisit }) {
  return (
    <h1 className="flex min-w-0 gap-3 text-3xl leading-[1.1] text-balance sm:text-4xl">
      <span className="tabular-nums">{visit.number}</span>
      <span className="line-clamp-2 min-w-0 break-words">{visit.name}</span>
    </h1>
  );
}

function Running({ visit, timer, className }: {
  visit: LaneVisit;
  timer: Timer;
  className?: string;
}) {
  const running = { clock: timer, startAt: visit.startAt };
  const { current } = useClock(timer, visit.startAt);
  const sound = useChimes(current?.key ?? null);
  return (
    <PhaseField {...running} drain className={className}>
      <div className="flex items-start justify-between gap-3">
        <Team visit={visit} />
        <div className="-mt-1 -mr-2"><SoundSwitch {...sound} /></div>
      </div>
      <div className="[container-type:size] my-4 flex min-h-0 flex-1 items-center">
        <PhaseDigits {...running} fill />
      </div>
      <p className="flex flex-wrap items-baseline gap-x-3">
        <PhaseName {...running} className="text-4xl font-bold sm:text-5xl" />
        <PhaseAfter {...running} className="text-xl md:hidden" />
      </p>
      <OfflineNote className="mt-2 text-lg" />
      <PhaseSteps {...running} names className="mt-4" />
    </PhaseField>
  );
}

function Upcoming({ visit, arriving, onArrive, className }: {
  visit: LaneVisit;
  arriving: boolean;
  onArrive: () => void;
  className?: string;
}) {
  const now = useNow(500);
  const left = Date.parse(visit.startAt) - now;
  const here = visit.checkedIn || visit.teamHere;
  return (
    <section className={cn("bg-surface text-textPrimary", className)}>
      <Team visit={visit} />
      <div className="[container-type:size] my-4 flex min-h-0 flex-1 items-center">
        <Digits fill text={left > 0 ? formatCountdown(left) : `+${formatCountdown(-left)}`} className={left > 0 ? "" : "text-error"} />
      </div>
      <p className="text-4xl font-bold sm:text-5xl">{left > 0 ? <>Starts at <Time at={visit.startAt} /></> : "Should have started"}</p>
      <OfflineNote className="mt-2 text-lg" />
      <div className="mt-3 flex min-h-12 items-center justify-between gap-4 text-xl sm:justify-start">
        {here ? <p className="flex items-center gap-2"><Check aria-hidden className="size-5" strokeWidth={3} /> They&apos;re here</p> : (
          <>
            <p>Not here yet</p>
            <Button variant="outline" className="h-12 border-line px-4 text-base" loading={arriving} onClick={onArrive}>They&apos;re here</Button>
          </>
        )}
      </div>
    </section>
  );
}

/** Who's coming, in order, then who's been. The team on the clock is already up there. */
function Queue({ visits, skip }: { visits: LaneVisit[]; skip: LaneVisit | null }) {
  const over = (v: LaneVisit) => v.status === "done" || v.status === "no_show";
  const state = (v: LaneVisit) =>
    v.status === "held" ? "On hold" : v.status === "no_show" ? "Absent" : over(v) ? "" : v.checkedIn || v.teamHere ? "Here" : "";
  const groups = [
    { title: "Up next", list: visits.filter((v) => v !== skip && !over(v)) },
    { title: "Finished", list: visits.filter(over) },
  ];
  return groups.map(({ title, list }) => list.length > 0 && (
    <div key={title} className="pb-6">
      <h2 className="flex h-13 items-center text-xl text-textPrimary">{title}</h2>
      <ol className="divide-y divide-border border-y border-border">
        {list.map((v) => (
          <li key={v.id} className={cn("flex min-h-13 items-center gap-3 py-2", over(v) ? "text-textMuted" : "text-textPrimary")}>
            <Time at={v.startAt} className="w-12 shrink-0" />
            <span className="w-8 shrink-0 text-right tabular-nums">{v.number}</span>
            <span className="min-w-0 flex-1 truncate">{v.name}</span>
            <span className="shrink-0 font-bold">{state(v)}</span>
          </li>
        ))}
      </ol>
    </div>
  ));
}
