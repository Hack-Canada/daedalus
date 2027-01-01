import { useEffect, useRef } from "react";

/** Runs `fn` every `ms` while `active`, skipping hidden tabs. */
export function usePoll(fn: () => void, ms: number, active: boolean) {
  const latest = useRef(fn);
  useEffect(() => {
    latest.current = fn;
  });
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => {
      if (!document.hidden) latest.current();
    }, ms);
    return () => clearInterval(id);
  }, [ms, active]);
}
