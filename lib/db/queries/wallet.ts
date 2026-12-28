import { and, eq, lt } from "drizzle-orm";

import { db } from "@/lib/db";
import { walletPasses } from "@/lib/db/schema";
import type { WalletDesign } from "@/lib/wallet/pass";

const STALE_PENDING_MS = 2 * 60 * 1000;

export async function getWalletPass(userId: string) {
  const [row] = await db
    .select()
    .from(walletPasses)
    .where(eq(walletPasses.userId, userId))
    .limit(1);
  return row ?? null;
}

export async function claimWalletPass(userId: string, design: WalletDesign) {
  const existing = await getWalletPass(userId);
  if (existing?.status === "issued" && existing.shareUrl) {
    return { row: existing, claimed: false };
  }
  if (existing?.status === "revoked") return { row: existing, claimed: false };

  if (!existing) {
    const [created] = await db
      .insert(walletPasses)
      .values({ userId, design, status: "pending" })
      .onConflictDoNothing()
      .returning();
    if (created) return { row: created, claimed: true };
    return { row: (await getWalletPass(userId))!, claimed: false };
  }

  if (existing.status === "pending") {
    // ponytail: a crashed issuer leaves pending; reclaim after 2 minutes.
    const staleBefore = new Date(Date.now() - STALE_PENDING_MS);
    const [reclaimed] = await db
      .update(walletPasses)
      .set({ design, updatedAt: new Date() })
      .where(
        and(
          eq(walletPasses.userId, userId),
          eq(walletPasses.status, "pending"),
          lt(walletPasses.updatedAt, staleBefore),
        ),
      )
      .returning();
    if (reclaimed) return { row: reclaimed, claimed: true };
    return { row: existing, claimed: false };
  }

  return { row: existing, claimed: false };
}

export async function markWalletIssued(
  userId: string,
  serialNumber: string,
  shareUrl: string,
) {
  const [row] = await db
    .update(walletPasses)
    .set({
      serialNumber,
      shareUrl,
      status: "issued",
      updatedAt: new Date(),
    })
    .where(eq(walletPasses.userId, userId))
    .returning();
  return row;
}

export async function releaseWalletClaim(userId: string) {
  await db
    .delete(walletPasses)
    .where(
      and(eq(walletPasses.userId, userId), eq(walletPasses.status, "pending")),
    );
}

export async function setWalletDesign(userId: string, design: WalletDesign) {
  await db
    .update(walletPasses)
    .set({ design, updatedAt: new Date() })
    .where(eq(walletPasses.userId, userId));
}

export async function markWalletRevoked(userId: string) {
  await db
    .update(walletPasses)
    .set({ status: "revoked", updatedAt: new Date() })
    .where(eq(walletPasses.userId, userId));
}
