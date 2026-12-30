import { loadPage } from "@/lib/judging/page";
import type { JudgeData } from "@/lib/judging/snapshots/judge";
import { Judge } from "@/components/judging/judge/Judge";

export const metadata = { title: "Current" };

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ project?: string }>;
}) {
  return (
    <Judge
      project={(await searchParams).project}
      {...await loadPage<JudgeData>("judge")}
    />
  );
}
