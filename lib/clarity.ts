type ClarityFn = ((...args: unknown[]) => void) & { q?: unknown[] };

function getClarity(): ClarityFn | null {
  if (typeof window === "undefined") return null;
  const w = window as Window & { clarity?: ClarityFn };
  if (typeof w.clarity !== "function") {
    const queued: ClarityFn = (...args) => {
      queued.q = queued.q || [];
      queued.q.push(args);
    };
    w.clarity = queued;
  }
  return w.clarity;
}

export function isPrivateOperationsPath(pathname: string) {
  return pathname === "/operations" || pathname.startsWith("/operations/");
}

export function isJudgingPath(pathname: string) {
  return pathname === "/judging" || pathname.startsWith("/judging/");
}

export function clarityIdentify(userId: string) {
  getClarity()?.("identify", userId);
}

export function claritySet(key: string, value: string) {
  getClarity()?.("set", key, value);
}

export function clarityEvent(name: string) {
  getClarity()?.("event", name);
}

export function pageEventsForPath(pathname: string): string[] {
  const events = ["page_view"];
  if (pathname === "/schedule" || pathname.startsWith("/schedule/")) {
    events.push("schedule_viewed");
  }
  if (pathname === "/qr-code" || pathname.startsWith("/qr-code/")) {
    events.push("pass_viewed");
  }
  return events;
}
