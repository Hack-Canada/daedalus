import { loadPage } from "@/lib/judging/page";
import type { JudgeView } from "@/lib/judging/snapshots/judge";
import { Judge } from "@/components/judging/judge/Judge";

export const metadata = { title: "Judge" };

export default async function Page() {
  return <Judge {...await loadPage<JudgeView>("judge")} />;
}
