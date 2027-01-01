"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import confetti from "canvas-confetti";
import { Check, Loader2, Minus, Plus } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { toast } from "sonner";

import { messageOf, postJson } from "@/lib/beaver/api";
import { refreshPage } from "@/lib/beaver/refresh";
import type { StoreItem } from "@/lib/db/queries/shop";
import { cn } from "@/lib/utils";
import { useCart } from "@/hooks/useCart";
import { usePoll } from "@/hooks/usePoll";
import { EmptyNote } from "@/components/beaver/BeaverPage";
import { btn, card } from "@/components/beaver/styles";

import { ItemPhoto } from "./ItemPhoto";

type Order = { id: string; code: string; total: number; expiresAt: number };

// Where things land in the basket: left, top, width (percent) and tilt (degrees)
const SPOTS = [
  [33, 10, 32, 4],
  [10, 22, 30, -12],
  [56, 18, 31, 13],
  [24, 40, 29, -6],
  [48, 42, 30, 9],
  [36, 28, 28, -2],
];

function Basket({ photos }: { photos: { id: string; src: string | null }[] }) {
  return (
    <div
      className="relative mx-auto aspect-[3/2] w-full max-w-[480px]"
      aria-hidden
    >
      <Image
        src="/shop/checkout-basket.webp"
        alt=""
        fill
        sizes="480px"
        className="object-contain"
        priority
      />
      {photos.slice(0, SPOTS.length).map(({ id, src }, i) => {
        const [left, top, width, tilt] = SPOTS[i];
        return (
          <div
            key={id}
            className="absolute grid aspect-square place-items-center drop-shadow-[0_4px_6px_rgb(31_41_56/0.25)]"
            style={{
              left: `${left}%`,
              top: `${top}%`,
              width: `${width}%`,
              rotate: `${tilt}deg`,
            }}
          >
            <ItemPhoto src={src} alt="" />
          </div>
        );
      })}
    </div>
  );
}

function useSecondsLeft(until: number | undefined) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!until) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [until]);
  return until ? Math.max(0, Math.ceil((until - now) / 1000)) : 0;
}

export function Checkout({
  items,
  points,
  userId,
}: {
  items: StoreItem[];
  points: number;
  userId: string;
}) {
  const { cart, setQty, clear } = useCart(userId);
  const [busy, setBusy] = useState(false);
  const [order, setOrder] = useState<Order | null>(null);
  const [paid, setPaid] = useState<number | null>(null);
  const secondsLeft = useSecondsLeft(order?.expiresAt);
  const expired = order !== null && secondsLeft === 0;

  const lines = items.flatMap((item) => {
    const qty = cart[item.id] ?? 0;
    return qty ? [{ item, qty }] : [];
  });
  const count = lines.reduce((n, l) => n + l.qty, 0);
  const total = lines.reduce((n, l) => n + l.item.price * l.qty, 0);
  const short = total - points;
  const stuck = lines.find(
    (l) => l.item.allowance !== null && l.qty > l.item.allowance,
  );

  usePoll(
    async () => {
      if (!order) return;
      const res = await fetch(`/api/shop/orders/${order.id}`, {
        cache: "no-store",
      }).catch(() => null);
      const body = res?.ok ? await res.json() : null;
      if (!body?.data?.done) return;
      setPaid(body.data.spent);
      setOrder(null);
      clear();
      refreshPage();
      confetti({
        particleCount: 90,
        spread: 75,
        origin: { y: 0.6 },
        disableForReducedMotion: true,
      });
    },
    3000,
    order !== null && !expired,
  );

  async function getCode() {
    setBusy(true);
    try {
      const { data } = await postJson<Order>("/api/shop/checkout", {
        lines: lines.map((l) => ({ itemId: l.item.id, qty: l.qty })),
      });
      setOrder(data);
    } catch (error) {
      toast.error(messageOf(error));
      refreshPage();
    } finally {
      setBusy(false);
    }
  }

  if (paid !== null)
    return (
      <div
        className="mx-auto flex max-w-md flex-col items-center py-20 text-center"
        role="status"
      >
        <span className="bg-bv-ok text-bv-ok-ink grid size-[74px] place-items-center rounded-full">
          <Check className="size-9" strokeWidth={3} aria-hidden />
        </span>
        <h1 className="text-bv-text mt-6 text-3xl font-bold">
          Payment successful
        </h1>
        <p className="text-bv-muted mt-2">
          {paid} points came off your balance. Enjoy your prizes!
        </p>
        <Link href="/shops" className={btn("primary", "md", "mt-7")}>
          Back to store
        </Link>
      </div>
    );

  if (lines.length === 0)
    return (
      <div className="mx-auto max-w-xl py-16">
        <h1 className="text-bv-blue mb-8 text-center text-4xl font-bold">
          Checkout
        </h1>
        <EmptyNote
          title="Your cart is empty"
          action={
            <Link href="/shops" className={btn("primary")}>
              Browse the store
            </Link>
          }
        >
          Add something from the store and it will show up here.
        </EmptyNote>
      </div>
    );

  return (
    <>
      <div className="mt-8 text-center">
        <h1 className="text-bv-blue text-4xl font-bold sm:text-[42px]">
          Checkout
        </h1>
        <p className="text-bv-text mt-3 text-lg font-semibold sm:text-xl">
          {order
            ? "Show this code to an organizer"
            : `You have ${count} ${count === 1 ? "item" : "items"} ready to check out`}
        </p>
      </div>

      <div className="mt-8 grid items-center gap-8 lg:grid-cols-2 lg:gap-14">
        {order ? (
          <div
            className={cn(
              card,
              "mx-auto flex w-full max-w-[380px] flex-col items-center gap-4 rounded-2xl p-6",
            )}
          >
            <div
              className={cn(
                "bg-bv-soft rounded-2xl p-4 dark:bg-[#d7ecff]",
                expired && "opacity-20",
              )}
            >
              <div className="rounded-lg bg-white p-3">
                <QRCodeSVG
                  value={order.code}
                  size={264}
                  level="M"
                  className="h-auto w-full"
                />
              </div>
            </div>
            {expired ? (
              <>
                <p className="text-bv-muted text-sm">This code expired.</p>
                <button
                  type="button"
                  onClick={getCode}
                  disabled={busy}
                  className={btn("primary")}
                >
                  Make a new code
                </button>
              </>
            ) : (
              <p
                className="font-data text-bv-muted flex items-center gap-2 text-xs"
                role="status"
              >
                <Loader2 className="size-3.5 animate-spin" aria-hidden />
                Waiting for the scan. Good for{" "}
                <span className="tabular-nums">
                  {Math.floor(secondsLeft / 60)}:
                  {String(secondsLeft % 60).padStart(2, "0")}
                </span>
              </p>
            )}
          </div>
        ) : (
          <Basket
            photos={lines.flatMap((l) =>
              Array.from({ length: l.qty }, (_, i) => ({
                id: `${l.item.id}-${i}`,
                src: l.item.photo,
              })),
            )}
          />
        )}

        <div>
          <ul className="space-y-1">
            {lines.map(({ item, qty }) => (
              <li
                key={item.id}
                className="font-data text-bv-text flex min-h-12 items-center gap-3 text-sm sm:text-base"
              >
                <span className="min-w-0 truncate">
                  {item.name}
                  {order && qty > 1 && (
                    <span className="text-bv-muted"> x{qty}</span>
                  )}
                </span>
                <span
                  className="border-bv-muted/50 mt-2 flex-1 border-b-2 border-dotted"
                  aria-hidden
                />
                {!order && (
                  <span className="flex items-center gap-1">
                    <QtyButton
                      label={`One less ${item.name}`}
                      onClick={() => setQty(item.id, qty - 1)}
                    >
                      <Minus className="size-3.5" />
                    </QtyButton>
                    <span className="w-6 text-center tabular-nums">{qty}</span>
                    <QtyButton
                      label={`One more ${item.name}`}
                      disabled={
                        item.allowance !== null && qty >= item.allowance
                      }
                      onClick={() => setQty(item.id, qty + 1)}
                    >
                      <Plus className="size-3.5" />
                    </QtyButton>
                  </span>
                )}
                <span className="w-12 text-right tabular-nums">
                  {item.price * qty}
                </span>
              </li>
            ))}
          </ul>
          <div className="border-bv-card mt-3 border-t-2 pt-4 text-right">
            <p className="font-data text-bv-text text-2xl tabular-nums">
              TOTAL {total}
            </p>
            {short > 0 ? (
              <p className="text-bv-bad-ink mt-1 text-[15px]" role="alert">
                Insufficient points. You need {short} more.
              </p>
            ) : (
              <p className="text-bv-muted mt-1 text-sm">
                {points - total} points left after this order
              </p>
            )}
            {stuck && (
              <p className="text-bv-bad-ink mt-1 text-[15px]" role="alert">
                {stuck.item.stock === 0
                  ? `${stuck.item.name} just sold out. Remove it to continue.`
                  : stuck.item.allowance === 0
                    ? `You already have your ${stuck.item.name}. Remove it to continue.`
                    : `You can only order ${stuck.item.allowance} ${stuck.item.name}.`}
              </p>
            )}
          </div>
        </div>
      </div>

      <div className="mt-10 flex flex-col items-center gap-3 text-center">
        {order ? (
          <button
            type="button"
            onClick={() => setOrder(null)}
            className={btn("ghost")}
          >
            Change order
          </button>
        ) : (
          <button
            type="button"
            onClick={getCode}
            disabled={busy || short > 0 || !!stuck}
            className={btn("primary", "lg", "w-full max-w-[300px]")}
          >
            {busy && <Loader2 className="size-4 animate-spin" aria-hidden />}
            Get pickup code
          </button>
        )}
        <p className="text-bv-muted max-w-[46ch] text-sm">
          Points come off when an organizer scans the code at the prize desk.
          Items aren&apos;t held for you before that.
        </p>
      </div>
    </>
  );
}

function QtyButton({
  label,
  children,
  ...props
}: React.ComponentProps<"button"> & { label: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      className="bg-bv-soft text-bv-deep hover:bg-bv-card focus-visible:outline-bv-link grid size-9 place-items-center rounded-full hover:text-[#034785] focus-visible:outline-2 disabled:opacity-40"
      {...props}
    >
      {children}
    </button>
  );
}
