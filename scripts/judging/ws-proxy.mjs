// WebSocket to TCP bridge for the Neon driver. Loopback only, one fixed target.
import { createRequire } from "node:module";
import net from "node:net";

const { WebSocketServer } = createRequire(import.meta.url)(
  "next/dist/compiled/ws",
);
const [listenPort, targetPort] = process.argv.slice(2).map(Number);

const server = new WebSocketServer({
  host: "127.0.0.1",
  port: listenPort,
  // Only the server-side driver connects. Reject browser-originated requests.
  verifyClient: ({ req }) => req.headers.origin === undefined,
});
server.on("connection", (socket) => {
  const upstream = net.connect(targetPort, "127.0.0.1");
  upstream.setNoDelay(true);
  socket.on("message", (data) => upstream.write(data));
  upstream.on("data", (data) => {
    if (socket.readyState === 1) socket.send(data);
  });
  const close = () => {
    upstream.destroy();
    socket.close();
  };
  socket.on("close", close);
  socket.on("error", close);
  upstream.on("close", close);
  upstream.on("error", close);
});
server.on("listening", () => console.log(`proxy ${listenPort} -> ${targetPort}`));
