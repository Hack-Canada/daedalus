"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { toast } from "sonner";

import type { CommandName } from "../commands";
import { SendError, sendCommand } from "./send";

export type Initial<T> = { data: T; now: number };
type Gone = { status: number; message: string };

/** Server time minus this device's clock. */
const Offset = createContext(0);
/** True when the last good answer is too old to act on. */
const Stale = createContext(false);

export function LiveProvider({
  live,
  children,
}: {
  live: { offset: number; stale: boolean };
  children: React.ReactNode;
}) {
  return (
    <Offset.Provider value={live.offset}>
      <Stale.Provider value={live.stale}>{children}</Stale.Provider>
    </Offset.Provider>
  );
}

export const useStale = () => useContext(Stale);

/** Server time, ticking. The device's own clock setting never matters. */
export function useNow(every = 1000) {
  const offset = useContext(Offset);
  const [now, setNow] = useState(() => Date.now() + offset);
  useEffect(() => {
    const tick = () => setNow(Date.now() + offset);
    tick();
    const id = setInterval(tick, every);
    return () => clearInterval(id);
  }, [offset, every]);
  return now;
}

/**
 * Keeps one view fresh: polls with jitter, refreshes at once on focus and
 * reconnect, rests while hidden, and reports when its answer has gone stale.
 */
export function useSnapshot<T>(url: string, initial: Initial<T>, every: number) {
  const [data, setData] = useState(initial.data);
  const [offset, setOffset] = useState(() => initial.now - Date.now());
  const [stale, setStale] = useState(false);
  const [gone, setGone] = useState<Gone | null>(null);
  const tag = useRef<string | null>(null);
  const goodAt = useRef(0);
  const latest = useRef(0);
  const interval = useRef(every);
  useEffect(() => {
    interval.current = every;
  }, [every]);

  const refresh = useCallback(async () => {
    const turn = ++latest.current;
    const sent = Date.now();
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), 10_000);
    try {
      const res = await fetch(url, {
        cache: "no-store",
        headers: tag.current ? { "If-None-Match": tag.current } : {},
        signal: abort.signal,
      });
      const body = res.status === 200 ? await res.json() : null;
      // A slower, older answer never overwrites a newer one.
      if (turn !== latest.current) return;
      if (res.status === 200 || res.status === 304) {
        const received = Date.now();
        const server = Number(res.headers.get("X-Server-Now"));
        if (server) {
          const next = server + (received - sent) / 2 - received;
          // Ignore network wobble, so countdowns don't twitch.
          setOffset((o) => (Math.abs(o - next) > 400 ? next : o));
        }
        if (body) {
          tag.current = res.headers.get("ETag");
          setData(body);
        }
        goodAt.current = received;
        setStale(false);
        setGone(null);
      } else if ([401, 403, 404].includes(res.status)) {
        const { message } = await res.json().catch(() => ({ message: "" }));
        setGone({ status: res.status, message: message || "Your access ended." });
      }
    } catch {
      // The stale check below notices if this keeps happening.
    } finally {
      clearTimeout(timer);
    }
  }, [url]);

  useEffect(() => {
    goodAt.current = Date.now();
    tag.current = null;
    let timer: ReturnType<typeof setTimeout>;
    let stopped = false;
    const age = () => Date.now() - goodAt.current;
    const limit = () => Math.max(12_000, interval.current * 3);
    const loop = () => {
      timer = setTimeout(
        async () => {
          if (document.visibilityState === "visible") await refresh();
          if (age() > limit()) setStale(true);
          if (!stopped) loop();
        },
        interval.current * (0.85 + Math.random() * 0.3),
      );
    };
    const wake = () => {
      if (document.visibilityState !== "visible") return;
      // Back from a pocket: don't trust the old screen until it's checked.
      if (age() > limit()) setStale(true);
      void refresh();
    };
    const lost = () => setStale(true);
    loop();
    document.addEventListener("visibilitychange", wake);
    window.addEventListener("focus", wake);
    window.addEventListener("online", wake);
    window.addEventListener("offline", lost);
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", wake);
      window.removeEventListener("focus", wake);
      window.removeEventListener("online", wake);
      window.removeEventListener("offline", lost);
    };
  }, [refresh]);

  // A new url is a new question, so its first answer is fetched right away.
  const first = useRef(url);
  useEffect(() => {
    if (first.current === url) return;
    first.current = url;
    void refresh();
  }, [url, refresh]);

  return { data, offset, stale, gone, refresh, setData };
}

/** Runs commands for a page: one at a time per button, errors as a toast. */
export function useAct(refresh: () => Promise<void> | void) {
  const [busy, setBusy] = useState<string | null>(null);
  const act = useCallback(
    async (
      name: CommandName,
      input: unknown,
      options: { done?: string; key?: string; quiet?: boolean } = {},
    ): Promise<{ ok: true; result: any } | { ok: false; error: SendError }> => {
      setBusy(options.key ?? name);
      try {
        const result = await sendCommand(name, input);
        if (options.done) toast.success(options.done);
        return { ok: true, result };
      } catch (caught) {
        const error =
          caught instanceof SendError ? caught : new SendError("Something went wrong. Try again.", 500);
        if (!options.quiet) toast.error(error.message);
        return { ok: false, error };
      } finally {
        await refresh();
        setBusy(null);
      }
    },
    [refresh],
  );
  return { act, busy };
}
