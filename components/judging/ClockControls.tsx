"use client";

import { useEffect, useRef, useState } from "react";

import type { useAct } from "@/lib/judging/client/snapshot";
import type { LaneVisit } from "@/lib/judging/snapshots/shared";
import { PHASE_NAMES, type Clock } from "@/lib/judging/client/timer";
import { formatCountdown } from "@/lib/judging/time";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";

import { NoteDialog, useClock } from "./bits";

type Act = ReturnType<typeof useAct>;

/**
 * Everything that isn't the main action: time, absences, help. It sits behind
 * its own button so nobody marks a no-show by reaching for Start.
 */
export function ClockControls({
  act,
  busy,
  live,
  next,
  timer,
  canRun,
  keeper,
  className,
}: Act & {
  live: LaneVisit | null;
  next: LaneVisit | null;
  timer?: Clock | null;
  /** Whether this person runs the clock at this station. */
  canRun: boolean;
  /** Who does, when it's someone else. */
  keeper?: string | null;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const target = live ?? next;
  // A note is about the team on screen when it was opened, even if the next one starts meanwhile.
  const [asking, setAsking] = useState<{ kind: "absent" | "help" | "conflict"; visit: LaneVisit | null } | null>(null);
  const ask = (kind: "absent" | "help" | "conflict") => {
    setOpen(false);
    setAsking({ kind, visit: target });
  };
  return (
    <>
      <Button id="problem" variant="outline" className={className} onClick={() => setOpen(true)}>
        Problem
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent aria-describedby={undefined} onCloseAutoFocus={() => !asking && document.getElementById("problem")?.focus()}
          className="max-sm:top-auto max-sm:bottom-4 max-sm:translate-y-0 [&_button.border]:border-line">
          <DialogTitle className="pr-8 text-xl text-textPrimary">
            {target ? `${target.number} ${target.name}` : "This station"}
          </DialogTitle>
          {live && timer ? <p className="-mt-2 text-lg tabular-nums text-textPrimary"><TimeLeft visit={live} timer={timer} /></p> : null}
          {keeper ? <p className="-mt-2 text-base">{keeper} runs the clock</p> : null}
          <div className="flex flex-col gap-2">
            {canRun && live ? (
              <div className="flex gap-2">
                {[30, 60].map((seconds) => (
                  <Button
                    key={seconds}
                    variant="outline"
                    aria-label={`Add ${seconds} seconds`}
                    className="h-14 flex-1 text-base"
                    loading={busy === `extend-${seconds}`}
                    onClick={async () => {
                      const sent = await act(
                        "visit.extend",
                        { visitId: live.id, seconds },
                        { key: `extend-${seconds}`, done: `Added ${seconds} seconds` },
                      );
                      if (sent.ok) setOpen(false);
                    }}
                  >
                    Add {seconds}s
                  </Button>
                ))}
              </div>
            ) : null}
            {canRun && !live && next ? (
              <Button variant="outline" className="h-14 text-base" onClick={() => ask("absent")}>
                Team didn&apos;t show up
              </Button>
            ) : null}
            <Button variant="outline" className="h-14 text-base" onClick={() => ask("conflict")}>
              Conflict of interest
            </Button>
            <Button variant="outline" className="h-14 text-base" onClick={() => ask("help")}>
              Ask an organizer for help
            </Button>
          </div>
        </DialogContent>
      </Dialog>
      <NoteDialog
        open={asking?.kind === "absent"}
        onClose={() => setAsking(null)}
        returnTo="problem"
        title={`Mark ${asking?.visit?.name ?? "the team"} absent`}
        description="An organizer decides whether they get another slot."
        label="What did you see?"
        action="Mark absent"
        danger
        onSubmit={async (note) =>
          (await act("visit.noShow", { visitId: asking!.visit!.id, note }, { done: "Marked absent" })).ok
        }
      />
      <NoteDialog
        open={asking?.kind === "help" || asking?.kind === "conflict"}
        onClose={() => setAsking(null)}
        returnTo="problem"
        title={asking?.kind === "conflict" ? `Report a conflict with ${asking.visit?.name ?? "a team"}` : "Ask an organizer for help"}
        label="What's happening?"
        action="Send to organizers"
        onSubmit={async (note) =>
          (
            await act(
              "issue.report",
              { visitId: asking?.visit?.id ?? null, kind: asking?.kind, note },
              { done: "Organizers have it" },
            )
          ).ok
        }
      />
    </>
  );
}

/** The clock in words, for a dialog that may cover it. */
function TimeLeft({ visit, timer }: { visit: LaneVisit; timer: Clock }) {
  const { current, leftMs, overMs } = useClock(timer, visit.startAt);
  return current ? `${formatCountdown(leftMs)} left in ${PHASE_NAMES[current.key].toLowerCase()}` : `${formatCountdown(overMs)} over time`;
}

/** Start and End take each other's place. If that dropped the focus, it goes along. */
export const follow = (id: string) => requestAnimationFrame(() => {
  if (document.activeElement === document.body) document.getElementById(id)?.focus({ preventScroll: true });
});

/**
 * Ends the demo. That can't be undone, so before the scoring phase it asks
 * first. On a phone the safe answer sits where the thumb already is. Give it
 * the visit's id as a key, so the question never carries over to the next team.
 */
export function FinishDemo({ visit, timer, label = "End demo", lead = true, act, busy, className }: Act & {
  visit: LaneVisit;
  timer: Clock;
  label?: string;
  /** False while another button on the bar matters more. */
  lead?: boolean;
  className?: string;
}) {
  const { current } = useClock(timer, visit.startAt);
  const due = !current || current.key === "scoring";
  const [asking, setAsking] = useState(false);
  const finish = () => {
    setAsking(false);
    void act("visit.finish", { visitId: visit.id }).then(() => follow("start-demo"));
  };
  return (
    <>
      <Button id="end-demo" variant={due && lead ? "default" : "outline"} className={className} loading={busy === "visit.finish"}
        onClick={() => (due ? finish() : setAsking(true))}>
        {label}
      </Button>
      <Dialog open={asking} onOpenChange={setAsking}>
        <DialogContent className="max-sm:top-auto max-sm:bottom-4 max-sm:translate-y-0"
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            document.getElementById("keep-running")?.focus();
          }}
          onCloseAutoFocus={() => document.getElementById("end-demo")?.focus()}>
          <DialogTitle className="pr-8 text-2xl break-words text-textPrimary">End {visit.name} early?</DialogTitle>
          <DialogDescription className="text-base text-textSecondary tabular-nums">
            <TimeLeft visit={visit} timer={timer} />. This can&apos;t be undone.
          </DialogDescription>
          <div className="mt-2 flex flex-col gap-2 sm:flex-row-reverse sm:*:flex-1">
            <Button variant="outline" className="h-14 border-line text-lg" onClick={finish}>End demo</Button>
            <Button id="keep-running" className="h-14 text-lg font-bold" onClick={() => setAsking(false)}>Keep running</Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** Takes End demo's place on the bar, so a second tap meant for that one doesn't start the next team. */
export function StartDemo({ visit, label = "Start demo", variant, act, busy, className }: Act & {
  visit: LaneVisit;
  label?: string;
  variant?: "default" | "outline";
  className?: string;
}) {
  const shownAt = useRef(0);
  useEffect(() => {
    shownAt.current = Date.now();
  }, []);
  return (
    <Button id="start-demo" variant={variant} className={className} loading={busy === "visit.start"}
      onClick={() => {
        if (Date.now() - shownAt.current > 1000) void act("visit.start", { visitId: visit.id }).then(() => follow("end-demo"));
      }}>
      {label}
    </Button>
  );
}
