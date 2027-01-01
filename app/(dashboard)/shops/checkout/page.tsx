import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/auth";
import { ChevronLeft } from "lucide-react";

import { getUserPoints } from "@/lib/db/queries/points";
import { getStore } from "@/lib/db/queries/shop";
import { requireDuringEvent } from "@/lib/phase";
import { StorePill } from "@/components/shop/CartPill";
import { Checkout } from "@/components/shop/Checkout";

export const metadata: Metadata = { title: "Checkout" };

export default async function CheckoutPage() {
  const user = await getCurrentUser();
  if (!user?.id) redirect("/sign-in");
  await requireDuringEvent();
  if (user.role === "unassigned") redirect("/shops");

  const [items, points] = await Promise.all([
    getStore(user.id),
    getUserPoints(user.id),
  ]);

  return (
    <div className="beaver bg-bv-tint min-h-dvh">
      <div className="mx-auto max-w-[1060px] px-4 pt-7 pb-16 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-6 px-1.5">
          <Link
            href="/shops"
            className="text-bv-muted hover:text-bv-text inline-flex h-11 items-center gap-2 text-lg font-medium"
          >
            <ChevronLeft className="size-5" aria-hidden />
            Back to store
          </Link>
          <StorePill userId={user.id} points={points} />
        </div>
        <Checkout items={items} points={points} userId={user.id} />
      </div>
    </div>
  );
}
