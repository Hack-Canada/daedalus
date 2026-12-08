import { Metadata } from "next";

import { requireDuringEvent } from "@/lib/phase";
import { ScheduleService } from "@/lib/services/schedule";
import PageWrapper from "@/components/PageWrapper";
import ScheduleView from "@/components/schedule/ScheduleView";

export const metadata: Metadata = {
  title: "Schedule",
  description: "Event schedule for Hack Canada",
};

export default async function SchedulePage() {
  await requireDuringEvent();
  const {
    data: scheduleData,
    source,
    error,
  } = await ScheduleService.getSchedule();

  console.info(`Schedule loaded from: ${source}`);
  if (error) {
    console.error("Schedule service error:", error);
  }

  return (
    <PageWrapper className="3xl:max-w-screen-2xl max-w-screen-2xl">
      <ScheduleView schedule={scheduleData} />
    </PageWrapper>
  );
}
