import { asc, count, eq } from "drizzle-orm";

import { lookFor, type Category } from "@/config/shop";
import { beaverTablesReady } from "@/lib/beaver/ready";
import { db } from "@/lib/db";
import { shopItemMeta, shopItems, shopPurchases } from "@/lib/db/schema";

export type StoreItem = {
  id: string;
  name: string;
  detail: string | null;
  photo: string | null;
  price: number;
  stock: number | null;
  category: Category;
  featured: boolean;
  /** How many this hacker can still order, from stock and the per-hacker limit. */
  allowance: number | null;
  bought: number;
};

export async function getStore(userId: string): Promise<StoreItem[]> {
  const ready = await beaverTablesReady();
  const [items, purchases, meta] = await Promise.all([
    db
      .select()
      .from(shopItems)
      .where(eq(shopItems.enabled, true))
      .orderBy(asc(shopItems.purchasePrice)),
    db
      .select({ itemId: shopPurchases.itemId, n: count() })
      .from(shopPurchases)
      .where(eq(shopPurchases.userId, userId))
      .groupBy(shopPurchases.itemId),
    ready ? db.select().from(shopItemMeta) : [],
  ]);
  const boughtBy = new Map(purchases.map((p) => [p.itemId, p.n]));
  const metaBy = new Map(meta.map((m) => [m.itemId, m]));

  const store = items.map((item): StoreItem => {
    const look = lookFor(item.itemName);
    const bought = boughtBy.get(item.id) ?? 0;
    const limits = [
      item.stock,
      item.maxPerUser === null ? null : Math.max(item.maxPerUser - bought, 0),
    ].filter((n) => n !== null);
    return {
      id: item.id,
      name: item.itemName,
      detail: item.itemDescription,
      photo: item.image || look.photo || null,
      price: item.purchasePrice,
      stock: item.stock,
      category: (metaBy.get(item.id)?.category as Category) ?? look.category,
      featured: metaBy.get(item.id)?.featured ?? false,
      allowance: limits.length ? Math.max(Math.min(...limits), 0) : null,
      bought,
    };
  });

  // Until an organizer picks, feature the biggest prizes still on the shelf
  if (!store.some((i) => i.featured)) {
    for (const item of store.filter((i) => i.stock !== 0).slice(-5))
      item.featured = true;
  }
  return store;
}
