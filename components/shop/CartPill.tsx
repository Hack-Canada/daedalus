"use client";

import Link from "next/link";
import { ShoppingCart } from "lucide-react";

import { useCart } from "@/hooks/useCart";
import { btn } from "@/components/beaver/styles";

const label = (count: number) =>
  `Cart, ${count} ${count === 1 ? "item" : "items"}`;

/** The big points and cart pill on the store pages. */
export function StorePill({
  userId,
  points,
}: {
  userId: string;
  points: number;
}) {
  const { count } = useCart(userId);
  return (
    <div className="border-bv-blue bg-bv-surface font-data text-bv-text ring-bv-card/70 flex h-[50px] items-center gap-5 rounded-full border pr-3 pl-5 text-lg ring-[7px] sm:text-xl">
      <span className="tabular-nums">{points.toLocaleString("en-CA")} pts</span>
      <Link
        href="/shops/checkout"
        aria-label={label(count)}
        className="hover:bg-bv-soft focus-visible:outline-bv-link relative grid size-10 place-items-center rounded-full focus-visible:outline-2"
      >
        <ShoppingCart className="size-6" aria-hidden />
        <span
          key={count}
          className="bg-bv-card motion-safe:animate-in motion-safe:zoom-in-50 absolute -top-0.5 -right-1 grid h-5 min-w-5 place-items-center rounded-full px-1 text-xs font-bold text-[#1f2937]"
        >
          {count}
        </span>
      </Link>
    </div>
  );
}

/** The small dark cart button in the Challenges header. */
export function CartLink({ userId }: { userId: string }) {
  const { count } = useCart(userId);
  return (
    <Link
      href="/shops/checkout"
      aria-label={label(count)}
      className={btn("ink", "sm", "rounded-full text-[13px]")}
    >
      <ShoppingCart className="size-4" aria-hidden />
      Cart {count}
    </Link>
  );
}
