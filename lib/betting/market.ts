import type { Tone } from "@/components/beaver/styles";

type Pools = { yesPool: number; noPool: number };

export function isTakingBets(m: { status: string; closesAt?: Date | string | null }) {
  return m.status === "open" && (!m.closesAt || new Date(m.closesAt).getTime() > Date.now());
}

export function marketStatus(m: {
  status: string;
  outcome: string | null;
  closesAt?: Date | string | null;
}): { label: string; tone: Tone } {
  if (m.status === "resolved")
    return {
      label:
        m.outcome === "refund"
          ? "Refunded"
          : `Settled ${m.outcome?.toUpperCase()}`,
      tone: "gray",
    };
  if (!isTakingBets(m))
    return { label: "Closed", tone: "warn" };
  return { label: "Live", tone: "ok" };
}

export function yesShare(m: Pools) {
  const total = m.yesPool + m.noPool;
  return total === 0 ? 50 : Math.round((m.yesPool / total) * 100);
}
