"use client";

import { useState } from "react";

import type { useAct } from "@/lib/judging/client/snapshot";
import type { LaneVisit } from "@/lib/judging/snapshots/shared";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";

import { NoteDialog } from "./bits";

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
  canRun,
  className,
}: Act & {
  live: LaneVisit | null;
  next: LaneVisit | null;
  /** Whether this person runs the clock at this station. */
  canRun: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [asking, setAsking] = useState<"absent" | "help" | "conflict" | null>(null);
  const target = live ?? next;
  const ask = (kind: typeof asking) => {
    setOpen(false);
    setAsking(kind);
  };
  return (
    <>
      <Button variant="outline" className={className} onClick={() => setOpen(true)}>
        Problem
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent aria-describedby={undefined}>
          <DialogTitle className="pr-8 text-xl text-textPrimary">
            {target ? `${target.number} ${target.name}` : "This station"}
          </DialogTitle>
          <div className="flex flex-col gap-2">
            {canRun && live ? (
              <div className="flex gap-2">
                {[30, 60].map((seconds) => (
                  <Button
                    key={seconds}
                    variant="outline"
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
                    Add {seconds} seconds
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
        open={asking === "absent"}
        onClose={() => setAsking(null)}
        title={`Mark ${next?.name ?? "the team"} absent`}
        description="An organizer decides whether they get another slot."
        label="What did you see?"
        action="Mark absent"
        danger
        onSubmit={async (note) =>
          (await act("visit.noShow", { visitId: next!.id, note }, { done: "Marked absent" })).ok
        }
      />
      <NoteDialog
        open={asking === "help" || asking === "conflict"}
        onClose={() => setAsking(null)}
        title={asking === "conflict" ? "Report a conflict of interest" : "Ask an organizer for help"}
        label="What's happening?"
        action="Send to organizers"
        onSubmit={async (note) =>
          (
            await act(
              "issue.report",
              { visitId: target?.id ?? null, kind: asking, note },
              { done: "Organizers have it" },
            )
          ).ok
        }
      />
    </>
  );
}
