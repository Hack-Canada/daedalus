import { optionalServiceEnabled } from "@/lib/ops/runtime";

/** Shared contract with the parent wallet worker: check before claiming jobs. */
export async function walletUpdatesEnabled() {
  return optionalServiceEnabled("walletUpdates");
}
