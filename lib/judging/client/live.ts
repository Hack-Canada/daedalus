import type { LivePass } from "../live/pass";

type Message = {
  type: string;
  id?: string;
  event?: string | string[];
  connectionTimeoutMs?: number;
};

export type LiveNote = { spread: number; v?: number; patch?: unknown };

type Listener = { changed: (note: LiveNote) => void; state: (up: boolean) => void };

const encode = (value: unknown) =>
  btoa(JSON.stringify(value)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");

/**
 * Listens to AppSync Events for this screen's channels. A message may carry a
 * patch, or only say that something changed. While this is down the screen
 * polls, and each poll brings a fresh pass to retry with.
 */
export class LiveSocket {
  private pass: LivePass | null = null;
  private ws: WebSocket | null = null;
  private up = false;
  private tries = 0;
  private closed = false;
  private retry: ReturnType<typeof setTimeout> | undefined;
  private silence: ReturnType<typeof setTimeout> | undefined;

  private on: Listener;

  constructor(on: Listener) {
    this.on = on;
  }

  /** A new room or project means other channels, so the connection starts over. */
  update(pass: LivePass | null) {
    const key = (p: LivePass | null) => p && [p.socket, ...p.channels].join();
    const same = key(pass) === key(this.pass);
    this.pass = pass;
    if (!same || !(this.ws || this.retry)) this.reopen();
  }
  reopen() {
    this.tries = 0;
    this.drop();
    this.open();
  }
  /** Hangs up, without trying again until something else asks. */
  drop() {
    clearTimeout(this.retry);
    this.retry = undefined;
    clearTimeout(this.silence);
    const { ws } = this;
    this.ws = null;
    ws?.close();
    this.report(false);
  }
  close() {
    this.closed = true;
    this.drop();
  }

  private report(up: boolean) {
    if (this.up === up) return;
    this.up = up;
    if (!this.closed) this.on.state(up);
  }

  private open() {
    const { pass } = this;
    if (!pass || this.closed) return;
    const authorization = { host: pass.host, Authorization: pass.token };
    let ws: WebSocket;
    try {
      ws = new WebSocket(pass.socket, ["aws-appsync-event-ws", `header-${encode(authorization)}`]);
    } catch {
      // This browser refuses the address, so it stays on polling.
      return;
    }
    this.ws = ws;
    const waiting = new Set(pass.channels.map((_, i) => String(i)));
    let quietMs = 20_000;
    const heard = () => {
      clearTimeout(this.silence);
      this.silence = setTimeout(() => this.failed(ws), quietMs);
    };
    heard();
    ws.onopen = () => ws.send(JSON.stringify({ type: "connection_init" }));
    ws.onmessage = ({ data }) => {
      if (ws !== this.ws) return;
      const message: Message = JSON.parse(data);
      if (message.type === "connection_ack") {
        // It speaks every minute. Miss that and the line is dead.
        quietMs = Math.min(message.connectionTimeoutMs ?? 90_000, 90_000);
        pass.channels.forEach((channel, i) =>
          ws.send(JSON.stringify({ type: "subscribe", id: String(i), channel: `/${channel}`, authorization })),
        );
      } else if (message.type === "subscribe_success") {
        waiting.delete(message.id!);
        if (!waiting.size) {
          this.tries = 0;
          this.report(true);
        }
      } else if (message.type === "data") {
        this.on.changed(noteOf(message.event));
      } else if (message.type.endsWith("error")) {
        return this.failed(ws);
      }
      heard();
    };
    ws.onclose = () => this.failed(ws);
  }

  private failed(ws: WebSocket) {
    if (ws !== this.ws) return;
    this.drop();
    const wait = Math.min(60_000, 1000 * 2 ** this.tries++);
    this.retry = setTimeout(() => {
      this.retry = undefined;
      this.open();
    }, wait * (0.5 + Math.random()));
  }
}

function noteOf(event: Message["event"]): LiveNote {
  try {
    const note = JSON.parse([event].flat()[0] ?? "");
    return {
      spread: Number(note.spread) || 0,
      v: typeof note.v === "number" ? note.v : undefined,
      patch: note.patch,
    };
  } catch {
    return { spread: 0 };
  }
}
