// A stand-in for AppSync Events on this machine, for the rehearsal and tests.
// It speaks the same protocol and runs the authorizer from the AWS template.
import { readFileSync } from "node:fs";
import http from "node:http";
import { createRequire } from "node:module";
import path from "node:path";
import vm from "node:vm";

const require = createRequire(import.meta.url);
const { WebSocketServer } = require("next/dist/compiled/ws");

export const LIVE_PORT = Number(process.env.JUDGING_LIVE_PORT ?? 54331);

type Operation = "EVENT_CONNECT" | "EVENT_SUBSCRIBE" | "EVENT_PUBLISH";
type Authorize = (event: unknown) => Promise<{ isAuthorized: boolean }>;

function loadAuthorizer(secret: string): Authorize {
  const template = readFileSync(path.resolve(import.meta.dirname, "../../infra/judging-live.yaml"), "utf8");
  const code = /ZipFile: \|\n((?: {10}.*\n|\n)+)/.exec(template)![1];
  const exports: { handler?: Authorize } = {};
  vm.runInNewContext(code, { require, exports, Buffer, process: { env: { SECRET: secret } } });
  return exports.handler!;
}

export async function startLive(secret: string, port = LIVE_PORT) {
  const authorizer = loadAuthorizer(secret);
  const allowed = async (authorizationToken: unknown, operation: Operation, channel: string | null) => {
    const event = { authorizationToken, requestContext: { operation, channel } };
    return (await authorizer(event).catch(() => null))?.isAuthorized === true;
  };
  /** Channel to who hears it. */
  const heard = new Map<string, Map<any, Set<string>>>();
  const published: string[] = [];

  const server = http.createServer(async (req, res) => {
    let text = "";
    for await (const part of req) text += part;
    const reply = (status: number, body: unknown) =>
      res.writeHead(status, { "Content-Type": "application/json" }).end(JSON.stringify(body));
    if (req.method !== "POST" || req.url !== "/event") return reply(404, {});
    const { channel, events } = JSON.parse(text);
    if (!(await allowed(req.headers.authorization, "EVENT_PUBLISH", `/${channel}`)))
      return reply(401, { errors: [{ errorType: "UnauthorizedException" }] });
    published.push(channel);
    for (const [ws, ids] of heard.get(channel) ?? [])
      for (const id of ids)
        for (const event of events) ws.send(JSON.stringify({ type: "data", id, event: [event] }));
    reply(200, { failed: [], successful: events.map((_: unknown, index: number) => ({ index })) });
  });

  const sockets = new WebSocketServer({
    noServer: true,
    handleProtocols: () => "aws-appsync-event-ws",
  });
  server.on("upgrade", async (req, socket, head) => {
    const header = /header-([\w-]+)/.exec(req.headers["sec-websocket-protocol"] ?? "")?.[1] ?? "";
    let token: unknown;
    try {
      token = JSON.parse(Buffer.from(header, "base64url").toString()).Authorization;
    } catch {
      // No token, so it is refused below.
    }
    if (req.url !== "/event/realtime" || !(await allowed(token, "EVENT_CONNECT", null)))
      return socket.end("HTTP/1.1 401 Unauthorized\r\n\r\n");
    sockets.handleUpgrade(req, socket, head, (ws: any) => {
      const send = (message: unknown) => ws.send(JSON.stringify(message));
      const alive = setInterval(() => send({ type: "ka" }), 60_000);
      ws.on("close", () => {
        clearInterval(alive);
        for (const listeners of heard.values()) listeners.delete(ws);
      });
      ws.on("message", async (data: Buffer) => {
        const { type, id, channel, authorization } = JSON.parse(String(data));
        if (type === "connection_init") return send({ type: "connection_ack", connectionTimeoutMs: 300_000 });
        if (type !== "subscribe") return;
        if (!(await allowed(authorization?.Authorization, "EVENT_SUBSCRIBE", channel)))
          return send({ type: "subscribe_error", id, errors: [{ errorType: "UnauthorizedException" }] });
        const name = channel.replace(/^\//, "");
        const listeners = heard.get(name) ?? new Map<any, Set<string>>();
        heard.set(name, listeners.set(ws, (listeners.get(ws) ?? new Set()).add(id)));
        send({ type: "subscribe_success", id });
      });
    });
  });
  await new Promise<void>((done, fail) => server.once("error", fail).listen(port, "127.0.0.1", done));
  const { port: bound } = server.address() as { port: number };
  return {
    env: {
      JUDGING_LIVE_URL: `http://127.0.0.1:${bound}/event`,
      JUDGING_LIVE_SOCKET: `ws://127.0.0.1:${bound}/event/realtime`,
      JUDGING_LIVE_SECRET: secret,
    },
    published,
    connections: () => sockets.clients.size as number,
    /** Cuts every connection, like a dropped network. */
    cut: () => sockets.clients.forEach((ws: any) => ws.terminate()),
    async close() {
      sockets.clients.forEach((ws: any) => ws.terminate());
      await new Promise((done) => server.close(done));
    },
  };
}
