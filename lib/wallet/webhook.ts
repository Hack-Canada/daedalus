import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";

export function validWalletSignature(headers: Headers, body: Buffer, secret: string) {
  const id = headers.get("webhook-id");
  const time = headers.get("webhook-timestamp");
  if (!id || !time || !/^\d+$/.test(time) || Math.abs(Date.now() / 1000 - Number(time)) > 300) {
    return false;
  }
  const key = Buffer.from(secret.replace(/^whsec_/, ""), "base64");
  if (!key.length) return false;
  const expected = createHmac("sha256", key).update(`${id}.${time}.`).update(body).digest();
  return (headers.get("webhook-signature") ?? "").split(" ").some((entry) => {
    if (!entry.startsWith("v1,")) return false;
    const signature = Buffer.from(entry.slice(3), "base64");
    return signature.length === expected.length && timingSafeEqual(signature, expected);
  });
}

const pass = z.object({ serialNumber: z.string().min(1) });
const timestamp = z.string().datetime({ offset: true }).transform((time) => new Date(time));
const count = z.number().int().nonnegative();
export const walletEvent = z.discriminatedUnion("type", [
  z.object({
    type: z.enum(["pass.installed", "pass.removed"]),
    timestamp,
    data: pass.extend({ appleDevices: count, googleSaves: count }),
  }),
  z.object({ type: z.literal("pass.revoked"), timestamp, data: pass }),
]);

export type WalletEvent = z.infer<typeof walletEvent>;

export function walletRewardDelta(
  event: WalletEvent,
  current: { installRewarded: boolean; installEventAt: Date | null },
) {
  if (event.type !== "pass.revoked" && current.installEventAt && event.timestamp <= current.installEventAt) {
    return null;
  }
  const installed = event.type !== "pass.revoked" &&
    (event.data.appleDevices > 0 || event.data.googleSaves > 0);
  return installed === current.installRewarded ? 0 : installed ? 5 : -5;
}
