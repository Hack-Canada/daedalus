"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";

import {
  useAct,
  useNow,
  useSnapshot,
  useStale,
  type Initial,
} from "@/lib/judging/client/snapshot";
import { nextStop, reminderDue, type Stop } from "@/lib/judging/client/next-stop";
import { patchToday } from "@/lib/judging/client/today";
import type { Viewer } from "@/lib/judging/page";
import type { ItineraryItem, TodayView } from "@/lib/judging/snapshots/team";
import { formatTime } from "@/lib/judging/time";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

import { Countdown, NoteDialog, PhaseClock, selectClass, Strip } from "../bits";
import { Frame } from "../Frame";

type Project = NonNullable<TodayView["project"]>;

export function Team({ viewer, initial }: { viewer: Viewer; initial: Initial<TodayView> }) {
  // Near a demo the answer matters more, so it is checked more often.
  const [near, setNear] = useState(false);
  const live = useSnapshot<TodayView>("/api/judging/view/today", initial, near ? 4000 : 8000, patchToday);
  const { data } = live;
  return (
    <Frame
      viewer={viewer}
      live={live}
      links={[
        { href: "/judging/team", label: "Today" },
        { href: "/judging/submit", label: "Submission" },
      ]}
      className="mx-auto flex w-full max-w-2xl flex-col px-4 pb-32 sm:pt-4"
    >
      <Today data={data} refresh={live.refresh} onNear={setNear} />
    </Frame>
  );
}

function Today({
  data,
  refresh,
  onNear,
}: {
  data: TodayView;
  refresh: () => Promise<void>;
  onNear: (near: boolean) => void;
}) {
  const now = useNow();
  const { act, busy } = useAct(refresh);
  const [reporting, setReporting] = useState(false);
  const [kind, setKind] = useState<"help" | "conflict">("help");
  const items = "itinerary" in data ? data.itinerary : null;
  const project = data.project;
  const stop = items ? nextStop(items, now) : null;

  const urgent = !!stop && stop.state !== "wait";
  useEffect(() => onNear(urgent), [urgent, onNear]);
  useReminders(items, now);

  return (
    <>
      {stop ? (
        <DoorSign stop={stop} now={now} />
      ) : (
        <PlainSign data={data} project={project} finished={!!items?.length} />
      )}

      {items?.length ? (
        <section className="mt-8">
          <h2 className="text-lg font-medium text-textPrimary">Your demos</h2>
          <ol className="mt-2 divide-y divide-border border-y border-border">
            {items.map((item) => (
              <li key={item.id} className="flex items-center gap-4 py-3">
                <span className="w-20 shrink-0 font-medium text-textPrimary tabular-nums">
                  {formatTime(item.startAt)}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-textPrimary">{item.title}</span>
                  <span className="block truncate text-sm text-textMuted">
                    {item.room}, {item.label}
                  </span>
                </span>
                {(item.status === "done" || item.status === "live") && !item.teamDone ? (
                  <Button
                    variant="outline"
                    className="h-11"
                    loading={busy === item.id}
                    onClick={() => act("team.done", { visitId: item.id }, { key: item.id })}
                  >
                    Mark done
                  </Button>
                ) : (
                  <Outcome item={item} />
                )}
              </li>
            ))}
          </ol>
        </section>
      ) : null}

      {"notices" in data && data.notices.length ? (
        <section className="mt-8">
          <h2 className="text-lg font-medium text-textPrimary">Changes</h2>
          <ul className="mt-2 space-y-2 text-sm">
            {data.notices.map((n) => (
              <li key={n.id} className="flex gap-4">
                <span className="w-20 shrink-0 text-textMuted tabular-nums">{formatTime(n.createdAt)}</span>
                <span>{n.body}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {"feedback" in data && data.feedback.length ? (
        <section className="mt-8">
          <h2 className="text-lg font-medium text-textPrimary">From your judges</h2>
          <ul className="mt-2 divide-y divide-border border-y border-border">
            {data.feedback.map((f, i) => (
              <li key={i} className="space-y-1 py-3">
                {f.strength ? <p>{f.strength}</p> : null}
                {f.suggestion ? <p className="text-textMuted">Next time: {f.suggestion}</p> : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {project?.submission ? (
        <p className="mt-8 text-sm text-textMuted">
          {project.submission.name} received at {formatTime(project.submission.receivedAt)}.{" "}
          <a href="/judging/submit" className="text-primary underline underline-offset-4">
            View submission
          </a>
        </p>
      ) : null}

      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-border bg-surface p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <div className="mx-auto flex max-w-2xl gap-2">
          {stop && ["go", "late", "wait"].includes(stop.state) ? (
            <Button
              className="h-14 flex-1 text-lg"
              loading={busy === "team.here"}
              onClick={() => act("team.here", { visitId: stop.item.id })}
            >
              {"I'm here"}
            </Button>
          ) : !project ? (
            <Button asChild className="h-14 flex-1 text-lg">
              <a href="/judging/submit">Submit a project</a>
            </Button>
          ) : data.open ? (
            <Button asChild className="h-14 flex-1 text-lg">
              <a href="/judging/submit">
                {project.status === "submitted" ? "Edit submission" : "Finish submission"}
              </a>
            </Button>
          ) : null}
          {project ? (
            <Button variant="outline" className="h-14 flex-1 text-base" onClick={() => setReporting(true)}>
              Report a problem
            </Button>
          ) : null}
        </div>
      </div>

      <NoteDialog
        open={reporting}
        onClose={() => setReporting(false)}
        title="Report a problem"
        label="What's happening?"
        action="Send to organizers"
        onSubmit={async (note) => {
          const sent = await act(
            "issue.report",
            { visitId: stop?.item.id ?? null, kind, note },
            { done: "Organizers have it" },
          );
          return sent.ok;
        }}
      >
        <label className="flex flex-col gap-1.5 font-medium text-textPrimary">
          About
          <select
            className={cn(selectClass, "font-normal")}
            value={kind}
            onChange={(e) => setKind(e.target.value as "help" | "conflict")}
          >
            <option value="help">Something else</option>
            <option value="conflict">Our demo times clash, or we know a judge</option>
          </select>
        </label>
      </NoteDialog>
    </>
  );
}

const SIGN: Record<Stop["state"], { text: string; tone: string }> = {
  wait: { text: "Next demo", tone: "bg-surface text-textPrimary border border-border" },
  go: { text: "Head over now", tone: "bg-info text-white" },
  late: { text: "Wait outside, they're running late", tone: "bg-info text-white" },
  here: { text: "You're here. Wait to be called", tone: "bg-mint text-textPrimary" },
  live: { text: "You're on", tone: "bg-ink text-white" },
  leave: { text: "All done, leave the judges to score", tone: "bg-mint text-textPrimary" },
  held: { text: "On hold. Wait for a new time", tone: "bg-goldSoft text-goldInk" },
  absent: { text: "Marked absent. Find an organizer now", tone: "bg-error text-white" },
};

/**
 * The top of the phone reads like the sign on the door. Its whole colour is
 * the status, and the words always say the same thing.
 */
export function DoorSign({ stop, now }: { stop: Stop; now: number }) {
  const stale = useStale();
  const { item, state } = stop;
  const waiting = state === "wait" || state === "go" || state === "here" || state === "late";
  const left = Date.parse(item.startAt) - now;
  // An old screen keeps the place on it but stops telling anyone to go.
  const { text, tone } =
    stale && waiting ? { ...SIGN.wait, text: "Last known time. Check with a volunteer" } : SIGN[state];
  return (
    <section
      aria-live="polite"
      className={cn("-mx-4 px-5 pt-5 pb-6 sm:mx-0 sm:rounded-2xl", tone)}
    >
      <h1 className="font-sans text-xl font-medium">{text}</h1>
      <p className="mt-3 font-display text-[clamp(4.5rem,24vw,8rem)] leading-[0.85]">{item.room}</p>
      <p className="mt-2 font-display text-4xl">{item.label}</p>
      <div className="mt-5 flex items-baseline justify-between gap-4">
        {state === "live" && item.timer ? (
          <PhaseClock clock={item.timer} startAt={item.startAt} className="text-6xl" />
        ) : (
          <span className="text-2xl font-medium tabular-nums">{formatTime(item.startAt)}</span>
        )}
        {waiting && left > 0 && left < 60 * 60_000 && !stale ? (
          <Countdown to={item.startAt} className="font-display text-6xl" />
        ) : (
          <span className="text-right">{item.title}</span>
        )}
      </div>
      {state === "live" && item.timer ? (
        <div className="mt-4">
          <Strip clock={item.timer} startAt={item.startAt} names />
        </div>
      ) : null}
    </section>
  );
}

export function PlainSign({
  data,
  project,
  finished,
}: {
  data: TodayView;
  project: Project | null;
  finished: boolean;
}) {
  const { times } = data;
  const place = "place" in data ? data.place : null;
  const finalist = "finalist" in data && data.finalist;
  let title = "Submissions are closed";
  let detail: React.ReactNode = "Find an organizer if this looks wrong.";
  let big: string | null = null;
  if (place) {
    title = place === 1 ? "You won Hack Canada" : `You placed ${ordinal(place)}`;
    detail = null;
  } else if (finalist) {
    title = "You're a finalist";
    big = times.finalsRoom;
    detail = `Finals start at ${formatTime(times.finalsStartAt)}`;
  } else if (finished) {
    title = "All your demos are done";
    detail = null;
  } else if (project?.status === "withdrawn") {
    title = "This project was withdrawn";
  } else if (project?.status === "submitted") {
    title = "Project received";
    big = formatTime(times.schedulePublishAt);
    detail = "Your demo times will be here";
  } else if (data.open) {
    title = project ? "Not submitted yet" : "No project yet";
    big = formatTime(times.submissionCutoffAt);
    detail = "Submissions close";
  }
  return (
    <section
      className={cn(
        "-mx-4 px-5 pt-5 pb-6 sm:mx-0 sm:rounded-2xl",
        finalist || place ? "bg-info text-white" : "border border-border bg-surface text-textPrimary",
      )}
    >
      <h1 className={cn("font-sans font-medium", place ? "font-display text-6xl" : "text-xl")}>{title}</h1>
      {big ? (
        <p className="mt-3 font-display text-[clamp(4rem,20vw,7rem)] leading-[0.9]">{big}</p>
      ) : null}
      {detail ? <p className="mt-3 text-lg">{detail}</p> : null}
    </section>
  );
}

const ordinal = (n: number) => `${n}${["th", "st", "nd", "rd"][n] ?? "th"}`;

function Outcome({ item }: { item: ItineraryItem }) {
  const [text, tone] = (
    {
      booked: item.teamHere ? ["You're here", "text-success"] : ["", ""],
      live: ["Now", "text-primary"],
      done: ["Done", "text-success"],
      held: ["On hold", "text-goldInk"],
      no_show: ["Absent", "text-error"],
      cancelled: ["Cancelled", "text-textMuted"],
    } as const
  )[item.status];
  return text ? <span className={cn("text-sm font-medium", tone)}>{text}</span> : null;
}

/** About ten and three minutes ahead, once each, with where to go. */
export function useReminders(items: ItineraryItem[] | null, now: number) {
  useEffect(() => {
    for (const item of items ?? []) {
      const due = reminderDue(item, now);
      if (!due) {
        // Arrived, started or moved: the old reminder would only be in the way.
        toast.dismiss(`reminder-${item.id}`);
        continue;
      }
      const key = `hc-judging-reminder:${item.id}:${item.startAt}:${due}`;
      if (sessionStorage.getItem(key)) continue;
      sessionStorage.setItem(key, "1");
      const minutes = Math.max(1, Math.round((Date.parse(item.startAt) - now) / 60_000));
      toast(`${item.room}, ${item.label} at ${formatTime(item.startAt)}`, {
        id: `reminder-${item.id}`,
        description: `${item.title} starts in ${minutes} ${minutes === 1 ? "minute" : "minutes"}`,
        duration: 8_000,
      });
      // Browsers refuse to vibrate before the first tap.
      if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.([120, 80, 120]);
    }
  }, [items, now]);
}
