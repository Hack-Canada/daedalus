import type { Metadata } from "next";
import Image from "next/image";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/auth";

import { hackathonYear } from "@/config/site";
import { beaverTablesReady } from "@/lib/beaver/ready";
import { getPointsTransactions, getUserPoints } from "@/lib/db/queries/points";
import { getStore } from "@/lib/db/queries/shop";
import { requireDuringEvent } from "@/lib/phase";
import { summarizePoints } from "@/lib/points/activity";
import { isOrganizer } from "@/lib/utils";
import { EmptyPage } from "@/components/EmptyPage";
import { StorePill } from "@/components/shop/CartPill";
import { PointsPanel } from "@/components/shop/PointsPanel";
import { Storefront } from "@/components/shop/Storefront";

export const metadata: Metadata = { title: "Store" };

export default async function ShopsPage() {
  const user = await getCurrentUser();
  if (!user?.id) redirect("/sign-in");
  await requireDuringEvent();
  if (user.role === "unassigned")
    return (
      <EmptyPage
        title="Store"
        message="Sorry, this feature is only available to participants."
      />
    );

  const [items, points, transactions, ready] = await Promise.all([
    getStore(user.id),
    getUserPoints(user.id),
    getPointsTransactions(user.id),
    beaverTablesReady(),
  ]);

  return (
    <div className="beaver bg-bv-tint min-h-dvh">
      {/* Stays in reach while you scroll the shelves */}
      <div className="pointer-events-none sticky top-20 z-20 flex h-0 justify-end px-5 lg:top-8 lg:px-12">
        <div className="pointer-events-auto h-fit">
          <StorePill userId={user.id} points={points} />
        </div>
      </div>
      <header className="overflow-hidden bg-linear-to-r from-transparent from-55% to-[#97cdff] dark:to-[#0f3a63]">
        <div className="mx-auto max-w-[1060px] px-4 pt-20 pb-10 sm:px-6 lg:pt-24">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h1 className="text-bv-blue text-[44px] leading-[1.15] font-semibold tracking-tight lg:text-[64px]">
                HC {String(hackathonYear).slice(-2)}
                <br />
                Store
              </h1>
              <p className="text-bv-muted mt-3 max-w-[34ch] text-base sm:text-lg lg:mt-5 lg:text-xl">
                Spend your points on prizes, then pick them up in person.
              </p>
            </div>
            <Image
              src="/shop/hero-basket.webp"
              alt="A beaver in sunglasses sitting in a basket full of prizes"
              width={712}
              height={693}
              priority
              className="w-[140px] shrink-0 sm:w-[220px] lg:w-[300px]"
            />
          </div>
          <div className="mt-6">
            <PointsPanel
              points={points}
              {...summarizePoints(transactions)}
              tip={
                user.role === "hacker"
                  ? "Scanning another hacker's profile gives 1 point. Adding your pass to your phone gives 5."
                  : undefined
              }
            />
          </div>
        </div>
      </header>
      <Storefront
        items={items}
        userId={user.id}
        canArrange={ready && isOrganizer(user.role)}
      />
    </div>
  );
}
