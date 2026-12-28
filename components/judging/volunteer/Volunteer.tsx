"use client";

import { useRouter } from "next/navigation";

import { useAct, useNow, useSnapshot, useStale, type Initial } from "@/lib/judging/client/snapshot";
import type { Viewer } from "@/lib/judging/page";
import type { VolunteerView } from "@/lib/judging/snapshots/judge";
import type { Lane, LaneVisit } from "@/lib/judging/snapshots/shared";
import { formatTime } from "@/lib/judging/time";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

import { Countdown, PhaseClock, selectClass, Strip, useChimes, useClock } from "../bits";
import { ClockControls } from "../ClockControls";
import { Frame } from "../Frame";
import { Queue, SoundSwitch } from "../judge/Judge";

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
      className="mx-auto flex w-full max-w-2xl flex-col px-4 pt-4 pb-40"
    >
      {data.stations.length ? (
        <select
          aria-label="Station"
          className={cn(selectClass, "mb-4")}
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
        <Desk lane={data.lane} refresh={live.refresh} />
      ) : (
        <>
          <h1 className="text-4xl text-textPrimary">No room yet</h1>
          <p className="mt-2">{data.stations.length ? "Choose one above." : "An organizer will assign you one."}</p>
        </>
      )}
    </Frame>
  );
}

export function Desk({ lane, refresh }: { lane: Lane; refresh: () => Promise<void> }) {
  const actions = useAct(refresh);
  const { act, busy } = actions;
  const live = lane.visits.find((v) => v.status === "live") ?? null;
  const next = lane.visits.find((v) => v.status === "booked") ?? null;
  const late = Math.round(lane.behindMs / 60_000);
  return (
    <>
      <div className="flex items-end justify-between gap-4 text-textPrimary">
        <div>
          <h1 className="font-display text-6xl leading-none">{lane.room}</h1>
          <p className="font-display text-3xl">{lane.label}</p>
        </div>
        <p className="text-right">
          {lane.done} of {lane.total} done
          {late > 0 ? <span className="block font-medium text-goldInk">{late} min late</span> : null}
        </p>
      </div>

      {live && lane.live?.timer ? (
        <Running visit={live} timer={lane.live.timer} />
      ) : next ? (
        <Upcoming visit={next} />
      ) : (
        <section className="mt-6 rounded-2xl border border-border bg-surface p-5 text-xl text-textPrimary">
          {lane.done ? "All demos here are done" : "Nothing booked here yet"}
        </section>
      )}

      <h2 className="mt-8 mb-2 text-lg font-medium text-textPrimary">Queue</h2>
      <div className="-mx-4 sm:mx-0">
        <Queue
          visits={lane.visits}
          stateOf={(v) =>
            v.status === "live"
              ? ["Now", "text-primary"]
              : v.status === "done"
                ? ["Done", "text-success"]
                : v.status === "held"
                  ? ["On hold", "text-goldInk"]
                  : v.status === "no_show"
                    ? ["Absent", "text-error"]
                    : v.checkedIn || v.teamHere
                      ? ["Here", "text-success"]
                      : v === next
                        ? ["Next", "text-textPrimary"]
                        : []
          }
        />
      </div>

      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-border bg-surface p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <div className="mx-auto flex max-w-2xl gap-2">
          <ClockControls {...actions} live={live} next={next} canRun className="h-16 px-3 text-base" />
          {live ? (
            <Button
              className="h-16 flex-1 px-3 text-xl whitespace-nowrap"
              loading={busy === "visit.finish"}
              onClick={() => act("visit.finish", { visitId: live.id })}
            >
              Finish demo
            </Button>
          ) : next ? (
            <>
              {next.checkedIn ? null : (
                <Button
                  variant="outline"
                  className="h-16 px-3 text-base"
                  loading={busy === "visit.checkIn"}
                  onClick={() => act("visit.checkIn", { visitId: next.id })}
                >
                  They&apos;re here
                </Button>
              )}
              <Button
                className="h-16 flex-1 px-3 text-xl whitespace-nowrap"
                loading={busy === "visit.start"}
                onClick={() => act("visit.start", { visitId: next.id })}
              >
                Start demo
              </Button>
            </>
          ) : null}
        </div>
      </div>
    </>
  );
}

function Running({ visit, timer }: { visit: LaneVisit; timer: NonNullable<NonNullable<Lane["live"]>["timer"]> }) {
  const { current } = useClock(timer, visit.startAt);
  const sound = useChimes(current?.key ?? null);
  return (
    <section className="-mx-4 mt-6 bg-ink p-5 text-white sm:mx-0 sm:rounded-2xl">
      <div className="flex items-start justify-between gap-2">
        <p className="text-xl font-medium">
          {visit.number} {visit.name}
        </p>
        <div className="-mt-2 -mr-2 [&_button]:text-white/70 [&_button:hover]:text-white">
          <SoundSwitch {...sound} />
        </div>
      </div>
      <div className="mt-2 text-2xl">
        <PhaseClock clock={timer} startAt={visit.startAt} className="text-[clamp(5rem,26vw,8.5rem)] leading-none" />
      </div>
      <div className="mt-4">
        <Strip clock={timer} startAt={visit.startAt} className="h-3" names />
      </div>
    </section>
  );
}

function Upcoming({ visit }: { visit: LaneVisit }) {
  const now = useNow();
  const stale = useStale();
  const left = Date.parse(visit.startAt) - now;
  const here = visit.checkedIn || visit.teamHere;
  return (
    <section className={cn("-mx-4 mt-6 p-5 text-textPrimary sm:mx-0 sm:rounded-2xl", here ? "bg-mint" : "border-y border-border bg-surface sm:border-x")}>
      <p className="text-lg">{here ? "Next, and they're here" : "Next"}</p>
      <p className="mt-1 text-2xl font-medium">
        {visit.number} {visit.name}
      </p>
      <p className="mt-3 flex items-baseline justify-between gap-4">
        <span className="text-xl">{formatTime(visit.startAt)}</span>
        {stale ? null : left > 0 ? (
          <Countdown to={visit.startAt} className="font-display text-6xl" />
        ) : (
          <span className="text-xl font-medium text-goldInk">Should have started</span>
        )}
      </p>
    </section>
  );
}
