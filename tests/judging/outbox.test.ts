import assert from "node:assert/strict";
import { test } from "node:test";

import { Outbox, type OutboxRow, type Store } from "@/lib/judging/client/outbox";
import { SendError } from "@/lib/judging/client/send";
import type { SavedCard } from "@/lib/judging/commands/scoring";

const edit = (technical: number, submit = false) => ({
  scores: { technical }, strength: "", suggestion: "", privateNote: "", submit,
});

/** The parts of the real server that matter here: receipts and revisions. */
class Server {
  card: SavedCard | null = null;
  receipts = new Map<string, SavedCard>();
  mode: "ok" | "down" | "loseReply" | "signedOut" = "ok";
  runs = 0;
  send = async (input: any, opId: string) => {
    if (this.mode === "down") throw new SendError("No connection", 0);
    if (this.mode === "signedOut") throw new SendError("Sign in again.", 401);
    let saved = this.receipts.get(opId);
    if (!saved) {
      if ((this.card?.revision ?? 0) !== input.baseRevision)
        throw new SendError("Changed on another device", 409, { current: this.card });
      this.runs++;
      const { submit, baseRevision, ...fields } = input;
      saved = { ...fields, status: submit ? "submitted" : "draft", revision: baseRevision + 1 } as SavedCard;
      this.card = saved;
      this.receipts.set(opId, saved);
    }
    if (this.mode === "loseReply") throw new SendError("No connection", 0);
    return saved;
  };
}
function disk() {
  const rows = new Map<string, OutboxRow>();
  const store: Store = {
    all: async (owner) => [...rows.values()].filter((r) => r.owner === owner),
    put: async (row) => void rows.set(row.key, structuredClone(row)),
    remove: async (key) => void rows.delete(key),
  };
  return { rows, store };
}
let ids = 0;
const open = (store: Store, server: Server, owner = "event|judge01") => {
  const saved: SavedCard[] = [];
  const box = new Outbox({ store, owner, send: server.send, onSaved: (c) => saved.push(c), newId: () => `op-${++ids}` });
  return { box, saved };
};

test("an edit is on disk before it is sent, and leaves once acknowledged", async () => {
  const { rows, store } = disk();
  const server = new Server();
  const { box, saved } = open(store, server);
  await box.edit("p1", "general", 0, edit(7));
  assert.equal([...rows.values()][0].next?.scores.technical, 7);
  await box.pump();
  assert.equal(rows.size, 0);
  assert.equal(saved[0].revision, 1);
});

test("edits made offline survive a reload and arrive once", async () => {
  const { store, rows } = disk();
  const server = new Server();
  server.mode = "down";
  let { box } = open(store, server);
  await box.edit("p1", "general", 0, edit(5));
  await box.pump();
  await box.edit("p1", "general", 0, edit(9, true));
  await box.pump();
  assert.equal(box.blocked, "offline");
  // The tab closes. A new one finds the same row.
  ({ box } = open(store, server));
  await box.load();
  server.mode = "ok";
  await box.pump();
  assert.deepEqual([server.card?.scores.technical, server.card?.status, rows.size], [9, "submitted", 0]);
});

test("a lost reply is repeated, not saved twice, even with newer edits waiting", async () => {
  const { store } = disk();
  const server = new Server();
  const { box } = open(store, server);
  server.mode = "loseReply";
  await box.edit("p1", "general", 0, edit(4));
  await box.pump();
  await box.edit("p1", "general", 0, edit(6, true));
  server.mode = "ok";
  await box.pump();
  // First save counted once, second built on it. No false conflict with itself.
  assert.deepEqual([server.runs, server.card?.revision, server.card?.scores.technical], [2, 2, 6]);
  assert.equal(box.rows.size, 0);
});

test("another device's card stops the send until the judge chooses", async () => {
  for (const keep of ["mine", "theirs"] as const) {
    const { store } = disk();
    const server = new Server();
    const { box, saved } = open(store, server);
    server.card = { projectId: "p1", rubric: "general", ...edit(2), status: "draft", revision: 3 } as SavedCard;
    await box.edit("p1", "general", 1, edit(8));
    await box.pump();
    const [row] = box.rows.values();
    assert.equal(row.conflict?.scores.technical, 2);
    await box.pump();
    assert.equal(server.runs, 0);
    await box.resolve(row.key, keep);
    await box.pump();
    assert.equal(box.rows.size, 0);
    assert.equal(server.card?.scores.technical, keep === "mine" ? 8 : 2);
    assert.equal(saved.at(-1)?.scores.technical, keep === "mine" ? 8 : 2);
  }
});

test("a signed-out judge keeps their edits, and the next account never sends them", async () => {
  const { store, rows } = disk();
  const server = new Server();
  server.mode = "signedOut";
  const first = open(store, server, "event|judge01");
  await first.box.edit("p1", "general", 0, edit(7));
  await first.box.pump();
  assert.equal(first.box.blocked, "signedOut");
  server.mode = "ok";
  const second = open(store, server, "event|judge02");
  await second.box.load();
  await second.box.pump();
  assert.equal(server.runs, 0);
  assert.equal(rows.size, 1);
});

test("a full disk is noticed, and the card is safe only once something has it", async () => {
  const { store, rows } = disk();
  const server = new Server();
  server.mode = "down";
  let full = true;
  const flaky = { ...store, put: async (row: OutboxRow) => (full ? Promise.reject(new Error("QuotaExceededError")) : store.put(row)) };
  const { box } = open(flaky, server);
  assert.equal(await box.edit("p1", "general", 0, edit(7, true)), false);
  assert.equal(box.unstored.size, 1);
  assert.equal(await box.secure("p1", "general"), false);
  // Nothing was thrown away: the edit is still here to send.
  assert.equal(rows.size, 0);
  assert.equal(box.rows.size, 1);
  // The disk recovers.
  full = false;
  assert.equal(await box.secure("p1", "general"), true);
  assert.equal(box.unstored.size, 0);
  assert.equal(rows.size, 1);
  // Full again, but the server answers.
  full = true;
  const other = open(flaky, new Server()).box;
  assert.equal(await other.edit("p2", "general", 0, edit(3, true)), false);
  assert.equal(await other.secure("p2", "general"), true);
  assert.equal(other.rows.size, 0);
  assert.equal(other.unstored.size, 0);
});

test("a disk retry for an old score cannot authorize leaving a newer score behind", async () => {
  const { store } = disk();
  const server = new Server();
  server.mode = "down";
  let release!: () => void;
  let entered!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  const retrying = new Promise<void>((r) => (entered = r));
  let writes = 0;
  const { box } = open({ ...store, put: async (row) => {
    if (++writes !== 2) throw new Error("Disk full");
    entered();
    await gate;
    await store.put(row);
  } }, server);
  await box.edit("p1", "general", 0, edit(4));
  const leaving = box.secure("p1", "general");
  await retrying;
  const newer = box.edit("p1", "general", 0, edit(9, true));
  release();
  await newer;
  assert.equal(await leaving, false);
  server.mode = "ok";
  await box.pump();
  assert.equal(server.card?.scores.technical, 9);
});

test("with no disk, an older save in flight doesn't vouch for a newer score", async () => {
  const server = new Server();
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  const send = server.send;
  server.send = async (input, opId) => (await gate, send(input, opId));
  const { box } = open({ all: async () => [], put: () => Promise.reject(new Error("blocked")), remove: async () => {} }, server);
  await box.edit("p1", "general", 0, edit(4));
  const pumping = box.pump();
  await box.edit("p1", "general", 0, edit(9, true));
  let safe: boolean | null = null;
  const waiting = box.secure("p1", "general").then((ok) => (safe = ok));
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(safe, null);
  release();
  await Promise.all([pumping, waiting]);
  assert.deepEqual([safe, server.card?.scores.technical, server.card?.status], [true, 9, "submitted"]);
});

test("a refusal stays visible until retry and the latest edit replaces the refused payload", async () => {
  const { store } = disk();
  const server = new Server();
  const save = server.send;
  let held = true;
  server.send = async (input, opId) => {
    if (held) throw new SendError("Demo on hold", 409);
    return save(input, opId);
  };
  const { box } = open(store, server);
  await box.edit("p1", "general", 0, edit(7));
  await box.pump();
  assert.match([...box.rows.values()][0].refused!, /on hold/);
  held = false;
  await box.edit("p1", "general", 0, edit(9));
  await box.pump();
  assert.equal(server.card?.scores.technical, 9);
  assert.equal(server.runs, 1);
  assert.equal(box.rows.size, 0);
});

test("automatic score drains respect Retry-After and send at most two cards at once", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 1_000_000 });
  const { store, rows } = disk();
  let calls = 0;
  const server = new Server();
  server.send = async () => {
    calls++;
    throw new SendError("Busy", 429, { retryAfter: 30_000 });
  };
  const { box } = open(store, server);
  for (let i = 0; i < 5; i++) await box.edit("p" + i, "general", 0, edit(7));
  await box.pump(true);
  assert.equal(calls, 2);
  assert.equal(rows.size, 5);
  t.mock.timers.tick(29_000);
  await box.pump(true);
  assert.equal(calls, 2);
  t.mock.timers.tick(1000);
  await box.pump(true);
  assert.equal(calls, 4);
});
