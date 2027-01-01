import { loadPage } from "@/lib/judging/page";
import type { OpsView } from "@/lib/judging/snapshots/ops";
import { Live } from "@/components/judging/ops/Live";

export const metadata = { title: "Live judging" };

export default async function Page() {
  return <Live {...await loadPage<OpsView>("ops")} />;
}
