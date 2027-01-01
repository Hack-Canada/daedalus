import { createHmac, timingSafeEqual } from "node:crypto";

export type OrderLine = { itemId: string; qty: number };
export type Order = {
  id: string;
  userId: string;
  /** What the hacker saw. The scan is refused if prices moved since. */
  total: number;
  expiresAt: number;
  lines: OrderLine[];
};

export const ORDER_PREFIX = "HCO1.";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// 16 raw bytes as base64url is 22 characters instead of 36, for a coarser QR code.
function pack(id: string) {
  if (!UUID.test(id)) throw new Error("Order ids must be UUIDs");
  return Buffer.from(id.replaceAll("-", ""), "hex").toString("base64url");
}

function unpack(text: string) {
  const hex = Buffer.from(text, "base64url").toString("hex");
  if (hex.length !== 32) return null;
  return hex.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5");
}

function sign(body: string) {
  const secret = process.env.AUTH_SECRET;
  if (!secret) throw new Error("AUTH_SECRET is not set");
  return createHmac("sha256", secret)
    .update(`shop-order:${body}`)
    .digest()
    .subarray(0, 16)
    .toString("base64url");
}

/** The text in a pickup QR code. Signed, so an order can't be made for someone else. */
export function encodeOrder(order: Order) {
  const body = [
    pack(order.id),
    pack(order.userId),
    order.total.toString(36),
    Math.floor(order.expiresAt / 1000).toString(36),
    order.lines.map((l) => `${pack(l.itemId)}*${l.qty}`).join("~"),
  ].join(".");
  return `${ORDER_PREFIX}${body}.${sign(body)}`;
}

/** Returns null for anything we didn't sign. The caller checks expiry. */
export function decodeOrder(code: string): Order | null {
  if (!code.startsWith(ORDER_PREFIX)) return null;
  const parts = code.slice(ORDER_PREFIX.length).split(".");
  const signature = parts.pop() ?? "";
  if (parts.length !== 5) return null;
  const expected = Buffer.from(sign(parts.join(".")));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !timingSafeEqual(expected, given))
    return null;

  const [id, userId, total, expires, items] = parts;
  const lines = items.split("~").map((line) => {
    const [itemId, qty] = line.split("*");
    return { itemId: unpack(itemId) ?? "", qty: Number(qty) };
  });
  return {
    id: unpack(id) ?? "",
    userId: unpack(userId) ?? "",
    total: parseInt(total, 36),
    expiresAt: parseInt(expires, 36) * 1000,
    lines,
  };
}
