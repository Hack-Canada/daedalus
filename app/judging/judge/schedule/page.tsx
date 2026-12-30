import { loadPage } from "@/lib/judging/page";
import type { JudgeData } from "@/lib/judging/snapshots/judge";
import { Judge } from "@/components/judging/judge/Judge";

export const metadata = { title: "Schedule" };

export default async function Page() {
  return <Judge schedule {...await loadPage<JudgeData>("judge")} />;
}
