import assert from "node:assert/strict";

import { summarizePoints } from "./activity";

const tx = (points: number, type: string, more = {}) => ({
  id: `${type}${points}`,
  points,
  createdAt: new Date(0),
  metadata: { type, ...more },
});

const all = summarizePoints([
  tx(40, "challenge_completion", { challengeName: "Scrap bin" }),
  tx(5, "wallet_install"),
  tx(-5, "wallet_install"),
  tx(-20, "shop_redemption", { itemName: "Sour Patch Kids" }),
  tx(-25, "bet_placed", { question: "Wifi?" }),
  tx(25, "bet_refund", { question: "Wifi?" }),
  tx(-30, "minigame_lost"),
  tx(60, "bet_won", { question: "Food?" }),
]);
assert.equal(all.earned, 100); // the removed wallet bonus cancels out
assert.equal(all.spent, 50); // the refunded bet cancels out
assert.equal(all.rows[0].label, "Challenge: Scrap bin");
assert.equal(all.rows[3].kind, "store");

// An organizer's deduction is neither earned nor spent, and odd rows still show
const odd = summarizePoints([
  { id: "a", points: -10, createdAt: new Date(0), metadata: null },
]);
assert.deepEqual([odd.earned, odd.spent, odd.rows.length], [0, 0, 1]);

console.log("points activity checks passed");
