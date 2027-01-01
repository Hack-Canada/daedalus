"use client";

import { Loader2 } from "lucide-react";

import { BeaverDialogContent, Dialog } from "@/components/beaver/BeaverDialog";
import { btn } from "@/components/beaver/styles";
import { UserAvatar } from "@/components/UserAvatar";
import type { OrderPreview } from "@/app/api/shop/orders/lookup/route";

/** Everything in a scanned store order, checked before it's handed over. */
export function OrderHandoverDialog({
  order,
  busy,
  onConfirm,
  onCancel,
}: {
  order: OrderPreview;
  busy: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const count = order.lines.reduce((n, l) => n + l.qty, 0);
  const left = order.balance - order.total;

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onCancel()}>
      <BeaverDialogContent
        title={`Hand over ${count} ${count === 1 ? "item" : "items"}?`}
        description="Check the person and the items, then confirm."
      >
        <div className="bg-bv-soft flex items-center gap-3 rounded-xl p-3">
          <UserAvatar
            src={order.hacker.image}
            size={48}
            className="size-12 rounded-full object-cover"
          />
          <div className="min-w-0">
            <p className="text-bv-text truncate text-lg font-semibold">
              {order.hacker.name}
            </p>
            <p className="font-data text-bv-deep text-xs">
              {order.balance} pts now
            </p>
          </div>
        </div>

        <ul className="divide-bv-line divide-y">
          {order.lines.map((line) => (
            <li key={line.itemId} className="flex items-center gap-3 py-3">
              <span className="bg-bv-solid font-data text-bv-on-solid grid h-8 min-w-8 place-items-center rounded-lg px-1.5 text-sm font-bold">
                {line.qty}
              </span>
              <span className="text-bv-text flex-1 text-lg font-medium">
                {line.name}
              </span>
              <span className="font-data text-bv-muted text-sm tabular-nums">
                {line.price * line.qty}
              </span>
            </li>
          ))}
        </ul>
        <div className="border-bv-card flex items-baseline justify-between border-t-2 pt-3">
          <span className="text-bv-muted">Total</span>
          <span className="font-data text-bv-text text-xl font-bold tabular-nums">
            {order.total} pts
          </span>
        </div>
        {left < 0 && (
          <p
            role="alert"
            className="bg-bv-bad text-bv-bad-ink rounded-xl px-4 py-3 text-sm"
          >
            They&apos;re {-left} points short now, so this order can&apos;t go
            through.
          </p>
        )}

        <div className="grid grid-cols-[1fr_2fr] gap-2.5">
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className={btn("ghost", "lg")}
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy || left < 0}
            className={btn("primary", "lg")}
          >
            {busy && <Loader2 className="size-4 animate-spin" aria-hidden />}
            Hand over
          </button>
        </div>
      </BeaverDialogContent>
    </Dialog>
  );
}
