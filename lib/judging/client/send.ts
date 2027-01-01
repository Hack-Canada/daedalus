import type { CommandName } from "../commands";

/** A refusal from the server, or status 0 when it never answered. */
export class SendError extends Error {
  status: number;
  body: Record<string, any>;
  constructor(message: string, status: number, body: Record<string, any> = {}) {
    super(message);
    this.status = status;
    this.body = body;
  }
}

/** randomUUID is missing on phones that reach the rehearsal over plain HTTP. */
export function newOpId() {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const hex = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function retryAfterMs(res: Response) {
  const value = res.headers.get("retry-after");
  if (!value) return 0;
  const ms = /^\d+$/.test(value)
    ? Number(value) * 1000
    : Date.parse(value) - Date.now();
  return Number.isFinite(ms) ? Math.max(0, ms) : 0;
}

export async function post(
  url: string,
  body: unknown,
  method = "POST",
): Promise<any> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), 12_000);
  let res: Response;
  try {
    res = await fetch(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: abort.signal,
    });
    const data = await res.json().catch(() => null);
    if (!res.ok)
      throw new SendError(
        data?.message ?? "Something went wrong. Try again.",
        res.status,
        { ...data, retryAfter: retryAfterMs(res) },
      );
    if (data === null)
      throw new SendError("The reply was interrupted. Please retry.", 0);
    return data;
  } catch (error) {
    if (error instanceof SendError) throw error;
    throw new SendError("No connection. Check the network and try again.", 0);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Sends one command. A lost reply is retried with the same id, which the server
 * answers from its receipt, so nothing ever runs twice.
 */
export async function sendCommand(
  name: CommandName,
  input: unknown,
  {
    opId = newOpId(),
    as,
    tries = 3,
  }: { opId?: string; as?: string; tries?: number } = {},
): Promise<any> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await post(`/api/judging/command/${name}`, { opId, input, as });
    } catch (error) {
      const again =
        error instanceof SendError &&
        (error.status === 429 || error.status === 0 || error.status >= 500);
      if (!again || attempt >= tries) throw error;
      await new Promise((r) =>
        setTimeout(
          r,
          Math.max(error.body.retryAfter || 0, 400 * 2 ** attempt) +
            Math.random() * 500,
        ),
      );
    }
  }
}
