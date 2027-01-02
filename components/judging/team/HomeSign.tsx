"use client";

import { LiveProvider, useNow, useSnapshot, type Initial } from "@/lib/judging/client/snapshot";
import { nextStop } from "@/lib/judging/client/next-stop";
import { patchToday } from "@/lib/judging/client/today";
import type { TodayView } from "@/lib/judging/snapshots/team";
import { Button } from "@/components/ui/button";

import { DoorSign, PlainSign, useReminders } from "./Team";

/** The same sign as the judging page, leading the portal home. */
export function HomeSign({ initial }: { initial: Initial<TodayView> }) {
  const live = useSnapshot<TodayView>("/api/judging/view/today", initial, 10_000, patchToday);
  if (live.gone) return null;
  return (
    <LiveProvider live={live}>
      <Sign data={live.data} />
    </LiveProvider>
  );
}

function Sign({ data }: { data: TodayView }) {
  const now = useNow();
  const items = "itinerary" in data ? data.itinerary : null;
  const stop = items ? nextStop(items, now) : null;
  useReminders(items, now);
  return (
    <section aria-label="Judging" data-clarity-mask="true" className="[&>section]:mx-0 [&>section]:rounded-2xl">
      {stop ? <DoorSign stop={stop} now={now} /> : <PlainSign data={data} project={data.project} finished={!!items?.length} />}
      <Button asChild className="mt-3 h-14 w-full text-lg sm:w-auto sm:px-10">
        {/* A full page load, so portal analytics never run on judging pages. */}
        <a href={data.project?.status === "submitted" || items ? "/judging/team" : "/judging/submit"}>
          {items?.length ? "Open your demos" : data.project ? "Open your project" : "Submit a project"}
        </a>
      </Button>
    </section>
  );
}
