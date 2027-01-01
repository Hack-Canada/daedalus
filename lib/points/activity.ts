export type ActivityKind =
  "challenge" | "store" | "people" | "wallet" | "bet" | "points";

export type ActivityRow = {
  id: string;
  kind: ActivityKind;
  label: string;
  points: number;
  createdAt: Date;
};

type Transaction = {
  id: string;
  points: number;
  createdAt: Date;
  metadata: unknown;
};

type Metadata = {
  type?: string;
  question?: string;
  challengeName?: string;
  itemName?: string;
  visitCount?: number;
};

function describe(meta: Metadata, points: number): [ActivityKind, string] {
  const market = meta.question || "Market";
  switch (meta.type) {
    case "challenge_completion":
      return ["challenge", `Challenge: ${meta.challengeName || "Unknown"}`];
    case "shop_redemption":
      return ["store", `Store: ${meta.itemName || "Unknown item"}`];
    case "profile_visit_reward":
      return ["people", `Met a hacker (${meta.visitCount || 0} so far)`];
    case "profile_complete":
      return ["people", "Finished your profile"];
    case "wallet_install":
      return [
        "wallet",
        points > 0 ? "Added pass to Wallet" : "Wallet pass bonus removed",
      ];
    case "bet_placed":
      return ["bet", `Bet: ${market}`];
    case "bet_won":
      return ["bet", `Bet won: ${market}`];
    case "bet_refund":
      return ["bet", `Bet refunded: ${market}`];
    // The cup shuffle is gone, but balances still include its old plays
    case "minigame_won":
      return ["points", "Cup shuffle: found the ball"];
    case "minigame_lost":
      return ["points", "Cup shuffle: wrong cup"];
    default:
      return ["points", points > 0 ? "Points earned" : "Points spent"];
  }
}

const SPENDING = new Set(["shop_redemption", "bet_placed", "minigame_lost"]);

/** What the top of the Store shows: points earned, points spent and every change. */
export function summarizePoints(transactions: Transaction[]) {
  let earned = 0;
  let spent = 0;
  const rows = transactions.map((t): ActivityRow => {
    const meta = (t.metadata ?? {}) as Metadata;
    const type = meta.type ?? "";
    // A refund undoes spending, so it isn't counted as earning
    if (type === "bet_refund") spent -= t.points;
    else if (t.points > 0 || type === "wallet_install") earned += t.points;
    else if (SPENDING.has(type)) spent -= t.points;
    const [kind, label] = describe(meta, t.points);
    return { id: t.id, kind, label, points: t.points, createdAt: t.createdAt };
  });
  return { earned, spent, rows };
}
