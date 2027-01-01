"use client";

import { useMemo, useRef, useState } from "react";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronsUp,
  ShoppingCart,
} from "lucide-react";
import { toast } from "sonner";

import {
  CART_MAX_LINES,
  CATEGORIES,
  LOW_STOCK,
  type Category,
} from "@/config/shop";
import type { StoreItem } from "@/lib/db/queries/shop";
import { cn } from "@/lib/utils";
import { useCart } from "@/hooks/useCart";
import { EmptyNote } from "@/components/beaver/BeaverPage";

import { ItemPhoto } from "./ItemPhoto";
import { ShelfSettings } from "./ShelfSettings";

type Sort = "stock" | "low" | "high" | "name";
const SORTS: Record<Sort, string> = {
  stock: "in stock first",
  low: "fewest points",
  high: "most points",
  name: "name",
};

const compare: Record<Sort, (a: StoreItem, b: StoreItem) => number> = {
  stock: (a, b) =>
    Number(b.stock !== 0) - Number(a.stock !== 0) || a.price - b.price,
  low: (a, b) => a.price - b.price,
  high: (a, b) => b.price - a.price,
  name: (a, b) => a.name.localeCompare(b.name),
};

const titleCase = (s: string) => s[0].toUpperCase() + s.slice(1);

function stockChip(item: StoreItem) {
  if (item.stock === 0)
    return { text: "sold out", tone: "bg-bv-out text-bv-text" };
  if (item.stock !== null && item.stock <= LOW_STOCK)
    return {
      text: `only ${item.stock} left`,
      tone: "bg-bv-warn text-bv-warn-ink",
    };
  return { text: "in stock", tone: "bg-bv-ok text-bv-ok-ink" };
}

export function Storefront({
  items,
  userId,
  canArrange,
}: {
  items: StoreItem[];
  userId: string;
  canArrange: boolean;
}) {
  const { cart, full, setQty } = useCart(userId);
  const [shelf, setShelf] = useState<Category | "all">("all");
  const [sort, setSort] = useState<Sort>("stock");
  const tray = useRef<HTMLUListElement>(null);

  const featured = items.filter((i) => i.featured);
  const shelves = CATEGORIES.filter((c) => items.some((i) => i.category === c));
  const shown = useMemo(
    () =>
      items
        .filter((i) => shelf === "all" || i.category === shelf)
        .sort(compare[sort]),
    [items, shelf, sort],
  );

  const blocked = (item: StoreItem) => {
    const inCart = cart[item.id] ?? 0;
    if (item.stock === 0) return "Sold out";
    if (item.allowance !== null && inCart >= item.allowance)
      return item.stock !== null && inCart >= item.stock
        ? `That's all the ${item.name} left`
        : item.bought > 0 && inCart === 0
          ? "You already have yours"
          : `Limit is ${inCart} per hacker`;
    if (!inCart && full)
      return `A cart holds ${CART_MAX_LINES} different items`;
    return null;
  };

  const add = (item: StoreItem) => {
    const why = blocked(item);
    if (why) return toast.error(why);
    setQty(item.id, (cart[item.id] ?? 0) + 1);
    toast.success(`${item.name} added to your cart`);
  };

  const slide = (direction: 1 | -1) =>
    tray.current?.scrollBy({ left: direction * 280, behavior: "smooth" });

  return (
    <>
      {featured.length > 0 && (
        <section
          aria-labelledby="featured"
          className="bg-bv-blue px-4 py-10 sm:px-6 lg:py-14"
        >
          <div className="mx-auto max-w-[1060px]">
            <div className="flex items-center justify-center gap-6 text-white">
              <span className="h-1 w-24 rounded-full bg-white/50 max-sm:hidden" />
              <h2 id="featured" className="text-3xl font-bold sm:text-[44px]">
                Featured Items
              </h2>
              <span className="h-1 w-24 rounded-full bg-white/50 max-sm:hidden" />
            </div>
            <div className="mt-8 flex items-center gap-5">
              <SlideButton label="Earlier items" onClick={() => slide(-1)}>
                <ChevronLeft className="size-5" />
              </SlideButton>
              <ul
                ref={tray}
                className="flex min-w-0 flex-1 snap-x snap-mandatory gap-6 overflow-x-auto rounded-[32px] bg-[#045aa0]/20 p-5 shadow-[inset_0_4px_10px_rgb(4_71_130/0.35)] [scrollbar-width:none] sm:gap-10 sm:rounded-[50px] sm:p-9 [&::-webkit-scrollbar]:hidden"
              >
                {featured.map((item) => (
                  <li
                    key={item.id}
                    className="w-[217px] shrink-0 snap-center first:ml-auto last:mr-auto"
                  >
                    <div className="bg-bv-card relative grid h-[260px] place-items-center rounded-[48px] p-5">
                      <span className="font-data absolute top-5 left-5 z-10 rounded-full bg-white/75 px-3.5 py-1.5 text-[13px] text-[#1f2937]">
                        {item.price} pts
                      </span>
                      <ItemPhoto
                        src={item.photo}
                        alt=""
                        className="mt-6 max-h-[180px]"
                      />
                    </div>
                    <div className="mt-3 flex items-center justify-between gap-2 px-1 text-white">
                      <div className="min-w-0">
                        <p className="truncate text-[15px] font-medium">
                          {item.name}
                        </p>
                        <p className="truncate text-[13px] text-white/90">
                          {item.detail}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => add(item)}
                        aria-disabled={blocked(item) !== null}
                        aria-label={`Add ${item.name} to cart`}
                        className="hover:bg-bv-card shrink-0 rounded-full bg-white px-3 py-1.5 text-sm font-medium text-[#0077d4] transition-colors hover:text-[#034785] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white aria-disabled:opacity-60"
                      >
                        {item.stock === 0
                          ? "sold out"
                          : cart[item.id]
                            ? `${cart[item.id]} in cart`
                            : "add to cart"}
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
              <SlideButton label="More items" onClick={() => slide(1)}>
                <ChevronRight className="size-5" />
              </SlideButton>
            </div>
          </div>
        </section>
      )}

      <section
        aria-labelledby="general"
        className="mx-auto max-w-[1060px] px-4 py-12 sm:px-6 lg:py-16"
      >
        <h2
          id="general"
          className="text-bv-text text-center text-3xl font-bold sm:text-[44px]"
        >
          General Store
        </h2>
        {items.length === 0 ? (
          <div className="mt-8">
            <EmptyNote title="The shelf is empty for now">
              New prizes show up during the event. Finish a few challenges in
              the meantime so you have points ready.
            </EmptyNote>
          </div>
        ) : (
          <>
            <div className="mt-5 flex flex-wrap items-center justify-between gap-4">
              <div
                role="group"
                aria-label="Shelves"
                className="-mx-2 flex min-w-0 overflow-x-auto [scrollbar-width:none] sm:gap-3"
              >
                {(["all", ...shelves] as const).map((c) => (
                  <button
                    key={c}
                    type="button"
                    aria-pressed={shelf === c}
                    onClick={() => setShelf(c)}
                    className={cn(
                      "focus-visible:outline-bv-link h-11 rounded-full px-4 text-lg font-medium whitespace-nowrap transition-colors focus-visible:outline-2",
                      shelf === c
                        ? "bg-bv-soft text-bv-deep"
                        : "text-bv-muted hover:text-bv-text",
                    )}
                  >
                    {titleCase(c)}
                  </button>
                ))}
              </div>
              <label className="relative inline-flex items-center">
                <span className="sr-only">Sort items</span>
                <select
                  value={sort}
                  onChange={(e) => setSort(e.target.value as Sort)}
                  className="bg-bv-gray font-data text-bv-text focus-visible:outline-bv-link h-10 appearance-none rounded-full pr-9 pl-4 text-xs focus-visible:outline-2"
                >
                  {Object.entries(SORTS).map(([value, text]) => (
                    <option key={value} value={value}>
                      {text}
                    </option>
                  ))}
                </select>
                <ChevronDown
                  className="pointer-events-none absolute right-3 size-4"
                  aria-hidden
                />
              </label>
            </div>

            <ul className="mt-8 grid grid-cols-2 gap-x-4 gap-y-10 sm:gap-x-8 lg:grid-cols-3 lg:gap-x-12 lg:gap-y-14">
              {shown.map((item) => {
                const stock = stockChip(item);
                const inCart = cart[item.id] ?? 0;
                return (
                  <li key={item.id} className="group">
                    <div className="bg-bv-tile relative grid aspect-[303/326] place-items-center overflow-hidden rounded-xl p-5 sm:p-8">
                      <span
                        className={cn(
                          "font-data absolute top-3 right-3 z-10 rounded-full px-2.5 py-1 text-[11px] sm:text-[13px]",
                          stock.tone,
                        )}
                      >
                        {stock.text}
                      </span>
                      <ItemPhoto
                        src={item.photo}
                        alt=""
                        className={cn(
                          "transition-transform duration-300 motion-safe:group-hover:scale-[1.04]",
                          item.stock === 0 && "opacity-50 grayscale",
                        )}
                      />
                      {canArrange && <ShelfSettings item={item} />}
                    </div>
                    <div className="mt-3 flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-data text-bv-muted text-sm font-bold tabular-nums">
                          {item.price} pts
                        </p>
                        <h3 className="text-bv-text text-[15px] font-semibold sm:text-base">
                          {item.name}
                        </h3>
                        <p className="text-bv-muted text-sm">{item.detail}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => add(item)}
                        aria-disabled={blocked(item) !== null}
                        aria-label={`Add ${item.name} to cart${inCart ? `, ${inCart} in cart` : ""}`}
                        className="bg-bv-soft text-bv-deep hover:bg-bv-blue focus-visible:outline-bv-link relative grid size-11 shrink-0 place-items-center rounded-full transition-colors hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 aria-disabled:opacity-50"
                      >
                        <ShoppingCart className="size-5" aria-hidden />
                        {inCart > 0 && (
                          <span className="bg-bv-blue font-data ring-bv-tint absolute -top-1 -right-1 grid size-5 place-items-center rounded-full text-[11px] font-bold text-white ring-2">
                            {inCart}
                          </span>
                        )}
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </section>

      <footer className="bg-linear-to-b from-transparent to-[#97cdff] px-4 pt-6 pb-14 text-center dark:to-[#0f3a63]">
        <button
          type="button"
          onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
          className="text-bv-text focus-visible:outline-bv-link mx-auto flex flex-col items-center gap-2 rounded-xl px-6 py-3 font-medium focus-visible:outline-2"
        >
          <ChevronsUp
            className="text-bv-blue size-20"
            strokeWidth={2.5}
            aria-hidden
          />
          That&apos;s all for now! Back to the top
        </button>
      </footer>
    </>
  );
}

function SlideButton({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className="grid size-10 shrink-0 place-items-center rounded-full bg-white/85 text-[#0459a1] transition-colors hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white max-md:hidden"
    >
      {children}
    </button>
  );
}
