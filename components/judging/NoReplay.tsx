"use client";

import { useEffect, useState } from "react";

const KEY = "hc-judging-reload";

/**
 * Judging pages never load session replay. Someone arriving by an in-app link
 * may still carry it from the portal, so nothing renders until a full reload
 * has dropped it.
 */
export function NoReplay({ children }: { children: React.ReactNode }) {
  const [recording] = useState(
    () => typeof window !== "undefined" && "clarity" in window,
  );
  useEffect(() => {
    if (!recording) return sessionStorage.removeItem(KEY);
    if (sessionStorage.getItem(KEY)) return;
    sessionStorage.setItem(KEY, "1");
    window.location.reload();
  }, [recording]);
  if (!recording) return children;
  return (
    <p className="p-8">
      <button type="button" className="text-primary underline" onClick={() => window.location.reload()}>
        Reload to open judging
      </button>
    </p>
  );
}
