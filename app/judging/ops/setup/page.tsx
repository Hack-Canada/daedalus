import { loadPage } from "@/lib/judging/page";
import type { SetupView } from "@/lib/judging/snapshots/ops";
import { Setup } from "@/components/judging/ops/Setup";

export const metadata = { title: "Judging setup" };

export default async function Page({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { tab } = await searchParams;
  return <Setup {...await loadPage<SetupView>("setup")} tab={tab ?? "schedule"} />;
}
