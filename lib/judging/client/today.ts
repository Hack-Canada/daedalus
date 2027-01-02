import type { ProjectPatch, TodayView } from "../snapshots/team";

/** Puts a project patch onto the Today page the phone already has. */
export function patchToday(data: TodayView, patch: ProjectPatch): TodayView {
  if (!data.project) return data;
  return {
    ...data,
    project: { ...data.project, status: patch.status },
    itinerary: patch.itinerary,
    notices: patch.itinerary ? patch.notices : [],
  };
}

/** Next version is applied, an older or repeated one is ignored, a gap is fetched. */
export function todayStep(local: number | null, v: number | undefined) {
  if (local == null || v == null) return "refetch" as const;
  if (v === local + 1) return "apply" as const;
  if (v <= local) return "ignore" as const;
  return "refetch" as const;
}
