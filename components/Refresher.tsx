"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";

import { REFRESH } from "@/lib/beaver/refresh";

/**
 * Runs refreshPage(). With this Next version, new data from router.refresh() sometimes
 * arrives but isn't drawn until some state on the page changes, so change some while one is
 * pending. Lives in the layout so it outlasts the dialog or button that asked.
 */
export function Refresher() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [, nudge] = useState(0);

  useEffect(() => {
    const run = () => startTransition(() => router.refresh());
    window.addEventListener(REFRESH, run);
    return () => window.removeEventListener(REFRESH, run);
  }, [router]);

  useEffect(() => {
    if (!pending) return;
    const id = setInterval(() => nudge((n) => n + 1), 250);
    return () => clearInterval(id);
  }, [pending]);

  return null;
}
