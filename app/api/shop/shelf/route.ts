import { NextResponse, type NextRequest } from "next/server";
import { getCurrentUser } from "@/auth";
import { z } from "zod";

import { CATEGORIES } from "@/config/shop";
import { requireBeaverTables } from "@/lib/beaver/ready";
import { fail, handleError } from "@/lib/betting/respond";
import { db } from "@/lib/db";
import { shopItemMeta } from "@/lib/db/schema";
import { isOrganizer } from "@/lib/utils";

const schema = z.object({
  itemId: z.string().uuid(),
  category: z.enum(CATEGORIES),
  featured: z.boolean(),
});

/** Organizers pick an item's shelf and whether it sits in Featured Items. */
export async function POST(req: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user?.id || !isOrganizer(user.role))
      return fail("Only organizers can arrange the store", 401);
    await requireBeaverTables();
    const { itemId, ...meta } = schema.parse(await req.json());
    await db
      .insert(shopItemMeta)
      .values({ itemId, ...meta })
      .onConflictDoUpdate({ target: shopItemMeta.itemId, set: meta });
    return NextResponse.json({ success: true, message: "Shelf saved" });
  } catch (error) {
    return handleError(error, "Shop shelf error:");
  }
}
