import { Check, CloudOff, Loader2, TriangleAlert, X } from "lucide-react";

import { cn } from "@/lib/utils";
import type { QueuedCheckIn } from "@/hooks/useCheckInQueue";

interface CheckInQueueProps {
  queue: QueuedCheckIn[];
  onConsent: (item: QueuedCheckIn) => void;
  onRetry: (item: QueuedCheckIn) => void;
  onDismiss: (item: QueuedCheckIn) => void;
  onUndo: (item: QueuedCheckIn) => void;
}

const STATUS = {
  saving: {
    icon: <Loader2 className="size-5 animate-spin" aria-hidden />,
    color: "text-textMuted",
  },
  done: {
    icon: <Check className="size-5" strokeWidth={3} aria-hidden />,
    color: "text-success",
  },
  held: {
    icon: <TriangleAlert className="size-5" aria-hidden />,
    color: "text-goldInk",
  },
  refused: {
    icon: <X className="size-5" strokeWidth={3} aria-hidden />,
    color: "text-error",
  },
  offline: {
    icon: <CloudOff className="size-5" aria-hidden />,
    color: "text-error",
  },
};

const needsOrganizer = ({ status }: QueuedCheckIn) =>
  status === "held" || status === "offline";

/** Everyone scanned on this phone, with anyone who needs attention on top. */
export function CheckInQueue({
  queue,
  onConsent,
  onRetry,
  onDismiss,
  onUndo,
}: CheckInQueueProps) {
  if (queue.length === 0) return null;

  const done = queue.filter((item) => item.status === "done").length;
  const rows = [
    ...queue.filter(needsOrganizer),
    ...queue.filter((item) => !needsOrganizer(item)),
  ];
  const action =
    "min-h-11 shrink-0 rounded-lg px-3 text-sm font-semibold transition-colors";

  return (
    <section aria-label="People scanned" className="mx-auto w-full max-w-96">
      <h3 className="text-textPrimary mb-2 text-base font-bold">
        {done} checked in on this phone
      </h3>
      <ul
        aria-live="polite"
        className="divide-border border-border bg-surface max-h-96 divide-y overflow-y-auto rounded-xl border"
      >
        {rows.map((item) => (
          <li
            key={item.id}
            className={cn(
              "flex min-h-14 items-center gap-3 py-1.5 pr-2 pl-4",
              item.status === "held" && "bg-goldSoft",
            )}
          >
            <span className={STATUS[item.status].color}>
              {STATUS[item.status].icon}
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-textPrimary truncate font-medium">
                {item.name ??
                  (item.status === "saving"
                    ? "Checking in…"
                    : "Not checked in")}
              </p>
              {item.message && (
                <p className="text-textSecondary text-sm">{item.message}</p>
              )}
            </div>
            {item.status === "held" && (
              <button
                onClick={() => onConsent(item)}
                className={cn(action, "bg-goldInk text-surface")}
              >
                Form seen
              </button>
            )}
            {item.status === "offline" && (
              <button
                onClick={() => onRetry(item)}
                className={cn(action, "text-primary")}
              >
                Try again
              </button>
            )}
            {item.status === "done" && (
              <button
                onClick={() => onUndo(item)}
                className={cn(action, "text-textMuted hover:text-error")}
              >
                Undo
              </button>
            )}
            {(item.status === "held" || item.status === "refused") && (
              <button
                onClick={() => onDismiss(item)}
                aria-label={`Dismiss ${item.name ?? "this scan"}`}
                className={cn(action, "text-textMuted px-2")}
              >
                <X className="size-5" aria-hidden />
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
