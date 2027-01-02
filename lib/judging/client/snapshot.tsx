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
import { SendError, sendCommand } from "./send";
import { todayStep } from "./today";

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
export function useSnapshot<T>(
  url: string,
  initial: Initial<T>,
  every: number,
  apply?: (data: T, patch: any) => T,
) {
  const [data, setData] = useState(initial.data);
  const [offset, setOffset] = useState(() => initial.now - Date.now());
  const [stale, setStale] = useState(false);
  const [gone, setGone] = useState<Gone | null>(null);
  const tag = useRef<string | null>(null);
  const goodAt = useRef(0);
  const latest = useRef(0);
  const version = useRef<{ channels: string; v: number } | null>(null);
  const pace = useRef<Pace>(undefined);
  const live = useRef<LiveSocket>(undefined);
  const applyRef = useRef(apply);
  applyRef.current = apply;

  const refresh = useCallback(
    async (retries = 0) => {
      const turn = ++latest.current;
      const owner = pace.current;
      const sent = Date.now();
      const abort = new AbortController();
      const timer = setTimeout(() => abort.abort(), 10_000);
      owner?.began();
      let again = false;
      try {
        const res = await fetch(url, {
          cache: "no-store",
          headers: tag.current ? { "If-None-Match": tag.current } : {},
          signal: abort.signal,
        });
        const body = res.status === 200 ? await res.json() : null;
        // A slower, older answer never overwrites a newer one.
        if (turn !== latest.current || owner?.stopped) return;
        if (res.status === 200 || res.status === 304) {
          const received = Date.now();
          const server = Number(res.headers.get("X-Server-Now"));
          const pass: LivePass | null = JSON.parse(res.headers.get("X-Judging-Live") ?? "null");
          const channels = pass?.channels.join() ?? "";
          // A patch may already have moved the page past this answer.
          if (
            applyRef.current &&
            typeof pass?.version === "number" &&
            version.current &&
            channels === version.current.channels &&
            pass.version < version.current.v &&
            retries < 2
          ) {
            again = true;
            return;
          }
          if (server) {
            const next = server + (received - sent) / 2 - received;
            // Ignore network wobble, so countdowns don't twitch.
            setOffset((o) => (Math.abs(o - next) > 400 ? next : o));
          }
          // An unchanged answer can still carry a newer tag.
          tag.current = res.headers.get("ETag");
          if (body) setData(body);
          version.current = typeof pass?.version === "number" ? { channels, v: pass.version } : null;
          goodAt.current = received;
          setStale(false);
          setGone(null);
          live.current?.update(pass);
          if (pass?.nextAt) pace.current?.at(received + pass.nextAt - server);
        } else if ([401, 403, 404].includes(res.status)) {
          const { message } = await res.json().catch(() => ({ message: "" }));
          setGone({ status: res.status, message: message || "Your access ended." });
          live.current?.update(null);
        }
      } catch {
        // The stale check below notices if this keeps happening.
      } finally {
        clearTimeout(timer);
        owner?.ended();
        if (again && turn === latest.current && !owner?.stopped) void refresh(retries + 1);
      }
    },
    [url],
  );

  useEffect(() => {
    goodAt.current = Date.now();
    tag.current = null;
    version.current = null;
    const age = () => Date.now() - goodAt.current;
    const old = () => age() > Math.max(12_000, beat.interval * 3);
    const beat = new Pace(async () => {
      if (document.visibilityState === "visible") await refresh();
      if (old()) setStale(true);
    });
    const socket = new LiveSocket({
      changed: (note) => {
        const apply = applyRef.current;
        if (apply && note.patch != null) {
          const step = todayStep(version.current?.v ?? null, note.v);
          if (step === "apply") {
            setData((data) => apply(data, note.patch));
            version.current = { channels: version.current!.channels, v: note.v! };
            // A later 304 must not confirm a page the phone no longer shows.
            tag.current = null;
            goodAt.current = Date.now();
            setStale(false);
            return;
          }
          if (step === "ignore") return;
        }
        beat.nudge(note.spread);
      },
      // Catches up on anything missed while connecting, or while cut off.
      state: (up) => {
        beat.live = up;
        beat.nudge(up ? 0 : 3000);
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
      beat.wake();
    };
    const lost = () => {
      setStale(true);
      socket.drop();
    };
    beat.start();
    // The first paint has no pass, so the socket would otherwise wait for the poll.
    void refresh();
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
  }, [refresh]);

  // After the effect above, which makes a new pace when the url changes.
  useEffect(() => pace.current?.setEvery(every), [every, refresh]);

  const reload = useCallback(() => refresh(), [refresh]);
  return { data, offset, stale, gone, refresh: reload, setData };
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
