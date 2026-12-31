import { retryDelay } from "./pace";
import type { SavedCard } from "../commands/scoring";
import { SendError } from "./send";

export type CardFields = Pick<
  SavedCard,
  "scores" | "strength" | "suggestion" | "privateNote"
>;
type Edit = CardFields & { submit: boolean };
export type OutboxRow = {
  key: string;
  owner: string;
  projectId: string;
  rubric: string;
  /** Server revision these edits were made on top of. */
  base: number;
  /** Sent, but not yet acknowledged. Always retried exactly as it was sent. */
  sending: { opId: string; edit: Edit; base: number } | null;
  /** Newer edits, sent once the one in flight is settled. */
  next: Edit | null;
  /** The other device's card, when the two disagree. */
  conflict: SavedCard | null;
  refused: string | null;
};

export type Store = {
  all(owner: string): Promise<OutboxRow[]>;
  put(row: OutboxRow): Promise<void>;
  remove(key: string): Promise<void>;
};

export type CardState = "device" | "saving" | "saved" | "submitted" | "conflict" | "refused";

/** Each judge's edits live under their own key, so accounts never mix. */
export const rowKey = (owner: string, projectId: string, rubric: string) =>
  `${owner}|${projectId}|${rubric}`;

export const latestEdit = (row: OutboxRow) => row.next ?? row.sending?.edit ?? null;

/**
 * Holds score edits until the server has them. The rules:
 * an edit is stored on the device before anything is sent, an unanswered send
 * is repeated with the same id, and a row leaves only once it is acknowledged
 * or the judge decides. When the device can't store an edit, the row says so
 * and only the server's answer makes it safe.
 */
export class Outbox {
  rows = new Map<string, OutboxRow>();
  /** Not signed in as this judge right now, or no connection. */
  blocked: "offline" | "signedOut" | null = null;
  /** Rows whose latest edit is only in this page's memory. */
  unstored = new Set<string>();
  private failures = 0;
  private retryAt = 0;
  private draining?: Promise<void>;
  private pumping = new Map<string, Promise<void>>();
  private listeners = new Set<() => void>();
  private writes: Promise<unknown> = Promise.resolve();
  private store: Store;
  private owner: string;
  private send: (input: unknown, opId: string) => Promise<SavedCard>;
  private onSaved: (card: SavedCard) => void;
  private newId: () => string;
  version = 0;

  constructor(options: {
    store: Store;
    owner: string;
    send: (input: unknown, opId: string) => Promise<SavedCard>;
    onSaved: (card: SavedCard) => void;
    newId: () => string;
  }) {
    this.store = options.store;
    this.owner = options.owner;
    this.send = options.send;
    this.onSaved = options.onSaved;
    this.newId = options.newId;
  }

  async load() {
    for (const row of await this.store.all(this.owner))
      if (!this.rows.has(row.key)) this.rows.set(row.key, row);
    this.changed();
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };

  private changed() {
    this.version++;
    for (const listener of this.listeners) listener();
  }

  private save(row: OutboxRow) {
    this.rows.set(row.key, row);
    const copy = structuredClone(row);
    const stored = this.writes
      .then(() => this.store.put(copy))
      .then(
        () => true,
        () => false,
      )
      .then((ok) => {
        // Only the latest edit can change the card's storage status.
        if (this.rows.get(row.key) !== row) return false;
        const before = this.unstored.has(row.key);
        if (ok) this.unstored.delete(row.key);
        else this.unstored.add(row.key);
        if (before !== this.unstored.has(row.key)) this.changed();
        return ok;
      });
    this.writes = stored;
    this.changed();
    return stored;
  }

  private drop(key: string) {
    this.rows.delete(key);
    this.unstored.delete(key);
    this.writes = this.writes.then(() => this.store.remove(key)).catch(() => {});
    this.changed();
    return this.writes;
  }

  /**
   * True once a reload can't lose this card: it is on this device's disk, or
   * the server has it. Tries both before saying no.
   */
  async secure(projectId: string, rubric: string) {
    const key = rowKey(this.owner, projectId, rubric);
    let retried = false;
    let sends = 0;
    for (;;) {
      // Another edit can arrive during any disk write or network retry.
      const pending = this.writes;
      await pending;
      if (pending !== this.writes) continue;
      const row = this.rows.get(key);
      if (!row || !this.unstored.has(key)) return true;
      if (!retried) {
        retried = true;
        await this.save(row);
        continue;
      }
      // A send already under way may carry an older edit, so go twice.
      if (sends++ >= 2) return false;
      await this.pumpRow(key);
    }
  }

  /** Resolves to whether the edit is stored on this device. */
  edit(projectId: string, rubric: string, serverRevision: number, edit: Edit) {
    const key = rowKey(this.owner, projectId, rubric);
    const row = this.rows.get(key);
    // Once submitted, later edits go in as submitted too.
    const submit = edit.submit || !!(row && latestEdit(row)?.submit);
    return this.save({
      key,
      owner: this.owner,
      projectId,
      rubric,
      base: row?.base ?? serverRevision,
      // A definitive refusal can be replaced. A lost reply still needs the original id.
      sending: row?.refused ? null : (row?.sending ?? null),
      next: { ...edit, submit },
      conflict: row?.conflict ?? null,
      refused: null,
    });
  }

  /** Settles a conflict by keeping this device's card or the other one. */
  resolve(key: string, keep: "mine" | "theirs") {
    const row = this.rows.get(key);
    if (!row?.conflict) return;
    if (keep === "theirs") {
      this.onSaved(row.conflict);
      return this.drop(key);
    }
    return this.save({
      ...row,
      base: row.conflict.revision,
      sending: null,
      next: latestEdit(row),
      conflict: null,
    });
  }

  discard(key: string) {
    return this.drop(key);
  }

  /** Sends whatever can go. Safe to call at any time, from any trigger. */
  pump(automatic = false) {
    if (this.draining) return this.draining;
    if (automatic && Date.now() < this.retryAt) return Promise.resolve();
    if (!automatic) this.retryAt = 0;
    this.draining = this.drain().finally(() => {
      this.draining = undefined;
    });
    return this.draining;
  }

  private async drain() {
    const keys = [...this.rows.keys()];
    for (let i = 0; i < keys.length; i += 2) {
      await Promise.all(keys.slice(i, i + 2).map((key) => this.pumpRow(key)));
      if (this.blocked) break;
    }
  }

  /** One sender per card. A second caller waits for the first. */
  private pumpRow(key: string) {
    const running = this.pumping.get(key);
    if (running) return running;
    const run = this.sendRow(key).finally(() => this.pumping.delete(key));
    this.pumping.set(key, run);
    return run;
  }

  private async sendRow(key: string): Promise<void> {
    for (;;) {
      let row = this.rows.get(key);
      if (!row || row.conflict || row.refused) return;
      if (!row.sending) {
        if (!row.next) return void (await this.drop(key));
        row = {
          ...row,
          sending: { opId: this.newId(), edit: row.next, base: row.base },
          next: null,
        };
        // On disk before it leaves, so a crash repeats it with the same id.
        await this.save(row);
      }
      const { opId, edit, base } = row.sending!;
      let card: SavedCard;
      try {
        card = await this.send(
          { projectId: row.projectId, rubric: row.rubric, baseRevision: base, ...edit },
          opId,
        );
      } catch (error) {
        await this.failed(key, error);
        return;
      }
      if (this.retryAt <= Date.now()) {
        this.retryAt = this.failures = 0;
        this.setBlocked(null);
      }
      this.onSaved(card);
      const latest = this.rows.get(key);
      if (!latest?.next) return void (await this.drop(key));
      await this.save({ ...latest, sending: null, base: card.revision });
    }
  }

  private async failed(key: string, error: unknown) {
    const status = error instanceof SendError ? error.status : 0;
    // Nothing is lost: the row stays and the next pump repeats it.
    if (status === 0 || status >= 500 || status === 429) {
      const delay = retryDelay(
        ++this.failures,
        error instanceof SendError ? error.body.retryAfter : 0,
      );
      this.retryAt = Math.max(this.retryAt, Date.now() + delay);
      return this.setBlocked("offline");
    }
    if (status === 401) return this.setBlocked("signedOut");
    const row = this.rows.get(key);
    if (!row) return;
    const current = (error as SendError).body.current as SavedCard | undefined;
    if (status === 409 && current) await this.save({ ...row, conflict: current });
    else await this.save({ ...row, refused: (error as SendError).message });
  }

  private setBlocked(value: Outbox["blocked"]) {
    if (this.blocked === value) return;
    this.blocked = value;
    this.changed();
  }
}

/** Where IndexedDB is blocked nothing can be stored, and every write says so. */
const noStore: Store = {
  all: async () => [],
  put: async () => {
    throw new Error("This browser blocks storage.");
  },
  remove: async () => {},
};

/** Opens this device's score storage. */
export async function openStore(): Promise<Store> {
  try {
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const open = indexedDB.open("hc-judging", 1);
      open.onupgradeneeded = () =>
        open.result.createObjectStore("scores", { keyPath: "key" });
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
      open.onblocked = () => reject(new Error("blocked"));
    });
    const run = <T>(mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest<T>) =>
      new Promise<T>((resolve, reject) => {
        const tx = database.transaction("scores", mode, { durability: "strict" });
        const request = work(tx.objectStore("scores"));
        tx.oncomplete = () => resolve(request.result);
        tx.onerror = tx.onabort = () => reject(tx.error);
      });
    return {
      all: async (owner) =>
        (await run<OutboxRow[]>("readonly", (s) => s.getAll())).filter(
          (r) => r.owner === owner,
        ),
      put: async (row) => void (await run("readwrite", (s) => s.put(row))),
      remove: async (key) => void (await run("readwrite", (s) => s.delete(key))),
    };
  } catch {
    return noStore;
  }
}
