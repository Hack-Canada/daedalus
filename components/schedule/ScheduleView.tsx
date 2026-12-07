"use client";

import type { Schedule } from "@/lib/db/schema";

import ScheduleGrid from "./ScheduleGrid";
import ScheduleLegend from "./ScheduleLegend";

interface ScheduleViewProps {
  schedule: Schedule[];
}

export default function ScheduleView({ schedule }: ScheduleViewProps) {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <h1 className="font-display text-3xl leading-[1.1] text-textPrimary md:text-4xl">
          Event Schedule
        </h1>
        <p className="max-w-2xl text-[15px] leading-relaxed text-textSecondary">
          All times are in Eastern Time (ET). Events and times are subject to
          change.
        </p>
      </div>
      <ScheduleLegend />
      <ScheduleGrid schedule={schedule} />
    </div>
  );
}
