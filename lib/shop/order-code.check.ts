import assert from "node:assert/strict";

import { decodeOrder, encodeOrder, type Order } from "./order-code";

process.env.AUTH_SECRET = "check-secret";

const order: Order = {
  id: crypto.randomUUID(),
  userId: crypto.randomUUID(),
  total: 145,
  expiresAt: 1_800_000_000_000,
  lines: [
    { itemId: crypto.randomUUID(), qty: 2 },
    { itemId: crypto.randomUUID(), qty: 1 },
  ],
};
const code = encodeOrder(order);
assert.deepEqual(decodeOrder(code), order);

// Any changed character after the prefix breaks the signature
for (let i = 5; i < code.length; i++) {
  const other = code[i] === "A" ? "B" : "A";
  assert.equal(
    decodeOrder(code.slice(0, i) + other + code.slice(i + 1)),
    null,
    `position ${i}`,
  );
}
for (const junk of [
  "",
  "HCO1.",
  "HCO1.a.b.c",
  order.userId,
  JSON.stringify({ userId: order.userId }),
])
  assert.equal(decodeOrder(junk), null);

process.env.AUTH_SECRET = "someone-else";
assert.equal(decodeOrder(code), null);

console.log("order code checks passed");
