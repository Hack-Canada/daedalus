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
import type { LivePass } from "../live/pass";
import { LiveSocket } from "./live";
import { Pace } from "./pace";
import { SendError, sendCommand, retryAfterMs } from "./send";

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
 * Keeps one view fresh. It refreshes when the server says something changed, on
 * focus and on reconnect. Between those it polls: often without a live
 * connection, seldom with one. It rests while hidden, and reports when its
 * answer has gone stale.
 */
export function useSnapshot<T>(url: string, initial: Initial<T>, every: number) {
  const [data, setData] = useState(initial.data);
  const [offset, setOffset] = useState(() => initial.now - Date.now());
  const [stale, setStale] = useState(false);
  const [gone, setGone] = useState<Gone | null>(null);
  const tag = useRef<string | null>(null);
  const goodAt = useRef(0);
  const latest = useRef(0);
  const pace = useRef<Pace>(undefined);
  const live = useRef<LiveSocket>(undefined);

  const refresh = useCallback(async () => {
    const turn = ++latest.current;
    const sent = Date.now();
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), 10_000);
    const beat = pace.current;
    beat?.began();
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
        beat?.succeeded();
        const received = Date.now();
        const server = Number(res.headers.get("X-Server-Now"));
        if (server) {
          const next = server + (received - sent) / 2 - received;
          // Ignore network wobble, so countdowns don't twitch.
          setOffset((o) => (Math.abs(o - next) > 400 ? next : o));
        }
        // An unchanged answer can still carry a newer tag.
        tag.current = res.headers.get("ETag");
        pace.current?.setMinimum(Number(res.headers.get("X-Judging-Poll-Min") ?? 0));
        if (body) setData(body);
        goodAt.current = received;
        setStale(false);
        setGone(null);
        const pass: LivePass | null = JSON.parse(res.headers.get("X-Judging-Live") ?? "null");
        live.current?.update(pass);
        if (pass?.nextAt) pace.current?.at(received + pass.nextAt - server);
      } else if ([401, 403, 404].includes(res.status)) {
        const { message } = await res.json().catch(() => ({ message: "" }));
        setGone({ status: res.status, message: message || "Your access ended." });
        live.current?.update(null);
      } else beat?.failed(retryAfterMs(res));
    } catch {
      if (turn === latest.current) beat?.failed();
    } finally {
      clearTimeout(timer);
      beat?.ended();
    }
  }, [url]);

  useEffect(() => {
    goodAt.current = Date.now();
    tag.current = null;
    const age = () => Date.now() - goodAt.current;
    const old = () => age() > Math.max(12_000, beat.interval * 3);
    const beat = new Pace(async () => {
      if (document.visibilityState === "visible") await refresh();
      if (old()) setStale(true);
    });
    const socket = new LiveSocket({
      changed: () => beat.changed(url),
      // Catches up on anything missed while connecting, or while cut off.
      state: (up) => {
        beat.live = up;
        beat.changed(url);
      },
    });
    pace.current = beat;
    live.current = socket;
    let hiddenAt = 0;
    const wake = () => {
      if (document.visibilityState !== "visible") {
        hiddenAt = Date.now();
        return;
      }
      // Back from a pocket: don't trust the old screen until it's checked.
      if (old()) setStale(true);
      // A sleeping phone's connection can be dead without knowing it.
      if (hiddenAt && Date.now() - hiddenAt > 15_000) socket.reopen();
      hiddenAt = 0;
      beat.wake();
    };
    const back = () => {
      socket.reopen();
      beat.changed(url);
    };
    const lost = () => {
      setStale(true);
      socket.drop();
    };
    beat.start();
    document.addEventListener("visibilitychange", wake);
    window.addEventListener("focus", wake);
    window.addEventListener("online", back);
    window.addEventListener("offline", lost);
    return () => {
      beat.stop();
      socket.close();
      document.removeEventListener("visibilitychange", wake);
      window.removeEventListener("focus", wake);
      window.removeEventListener("online", back);
      window.removeEventListener("offline", lost);
    };
  }, [refresh, url]);

  // After the effect above, which makes a new pace when the url changes.
  useEffect(() => pace.current?.setEvery(every), [every, refresh]);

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
  const pending = useRef(new Set<string>());
  const act = useCallback(
    async (
      name: CommandName,
      input: unknown,
      options: { done?: string; key?: string; quiet?: boolean } = {},
    ): Promise<{ ok: true; result: any } | { ok: false; error: SendError }> => {
      const key = options.key ?? name;
      if (pending.current.has(key))
        return { ok: false, error: new SendError("Already saving.", 409) };
      pending.current.add(key);
      setBusy(key);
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
        try {
          await refresh();
        } finally {
          pending.current.delete(key);
          setBusy(pending.current.values().next().value ?? null);
        }
      }
    },
    [refresh],
  );
  return { act, busy };
}
