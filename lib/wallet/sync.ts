import { db } from "@/lib/db";
import { getWalletPass, markWalletRevoked } from "@/lib/db/queries/wallet";
import { enqueue } from "@/lib/emails/enqueue";
import { walletClient } from "@/lib/wallet/client";

import { deliverWallet } from "./ensure-share";

export async function syncWalletCheckIn(userId: string) {
  const id = await enqueue(db, "checkIn", userId, crypto.randomUUID());
  await deliverWallet(id);
}

export async function revokeUserWalletPass(userId: string) {
  try {
    const pass = await getWalletPass(userId);
    if (!pass || pass.status === "revoked") return;
    if (pass.serialNumber) {
      await walletClient().revoke(pass.serialNumber);
    }
    await markWalletRevoked(userId);
  } catch (error) {
    console.error("Wallet revoke failed:", error);
    try {
      await markWalletRevoked(userId);
    } catch (markError) {
      console.error("Wallet revoke mark failed:", markError);
    }
  }
}
