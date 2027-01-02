"use client";

import { useEffect, useState } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";

import { formatEventName } from "@/config/qr-code";
import type { RecentCheckIn } from "@/lib/check-in-feed";

const POLL_MS = 2000;
// A pass left open on a desk should not keep asking all weekend.
const STOP_AFTER_MS = 30 * 60 * 1000;
const SEEN_KEY = "check-in-seen-at";

/** Turns the whole screen green when an organizer scans this person's pass. */
export function CheckInConfirmation({
  token,
  name,
}: {
  token: string;
  name: string;
}) {
  const [checkIn, setCheckIn] = useState<RecentCheckIn | null>(null);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let running = false;
    let stopped = false;
    let stopAt = 0;

    const poll = async () => {
      if (stopped || document.hidden || Date.now() > stopAt) {
        running = false;
        return;
      }
      try {
        // No `cache` option: "no-store" could make the CDN skip its copy.
        const response = await fetch("/api/check-ins/recent", {
          signal: AbortSignal.timeout(5000),
        });
        const recent: RecentCheckIn[] = response.ok
          ? await response.json()
          : [];
        const seenAt = Number(localStorage.getItem(SEEN_KEY));
        const newest = recent
          .filter((item) => item.token === token && item.at > seenAt)
          .sort((a, b) => b.at - a.at)[0];
        if (newest && !stopped) {
          setCheckIn((shown) => (shown?.at === newest.at ? shown : newest));
        }
      } catch {
        // Venue Wi-Fi drops. The next request picks up anything missed.
      }
      timer = setTimeout(poll, POLL_MS);
    };

    const wake = () => {
      stopAt = Date.now() + STOP_AFTER_MS;
      if (running || document.hidden) return;
      running = true;
      void poll();
    };

    wake();
    document.addEventListener("visibilitychange", wake);
    document.addEventListener("pointerdown", wake);
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", wake);
      document.removeEventListener("pointerdown", wake);
    };
  }, [token]);

  if (!checkIn) return null;

  const close = () => {
    localStorage.setItem(SEEN_KEY, String(checkIn.at));
    setCheckIn(null);
  };

  return (
    <DialogPrimitive.Root open onOpenChange={(open) => !open && close()}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Content
          // A stray tap while handing the phone over must not close it.
          onInteractOutside={(event) => event.preventDefault()}
          // Focus the screen itself, so the X does not open with a focus ring.
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            (event.currentTarget as HTMLElement).focus();
          }}
          className="animate-check-in-open fixed inset-0 z-[100] flex flex-col items-center overflow-y-auto overscroll-contain bg-[#12844a] px-6 pt-[max(2rem,env(safe-area-inset-top))] pb-[max(2.5rem,env(safe-area-inset-bottom))] text-center text-white outline-hidden motion-reduce:animate-none"
        >
          <div className="my-auto flex flex-col items-center py-6">
            <svg
              viewBox="0 0 100 100"
              fill="none"
              stroke="currentColor"
              strokeWidth="11"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden
              className="w-[min(62vw,38vh)]"
            >
              <path
                pathLength={1}
                d="M14 54 L40 79 L87 24"
                className="animate-check-in-draw motion-reduce:animate-none"
              />
            </svg>
            <DialogPrimitive.Title className="font-display mt-8 text-5xl leading-none">
              You&apos;re checked in
            </DialogPrimitive.Title>
            <DialogPrimitive.Description className="mt-5 text-xl leading-snug">
              <span className="block font-bold">{name}</span>
              {checkIn.event !== "hackathon-check-in" &&
                `${formatEventName(checkIn.event)}, `}
              {new Date(checkIn.at).toLocaleTimeString("en-CA", {
                hour: "numeric",
                minute: "2-digit",
              })}
            </DialogPrimitive.Description>
          </div>
          <DialogPrimitive.Close
            aria-label="Close"
            className="flex size-18 shrink-0 items-center justify-center rounded-full bg-white text-[#12844a] transition-transform focus-visible:ring-4 focus-visible:ring-white/60 focus-visible:ring-offset-4 focus-visible:ring-offset-[#12844a] focus-visible:outline-hidden active:scale-95"
          >
            <X className="size-9" strokeWidth={2.75} aria-hidden />
          </DialogPrimitive.Close>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
