/** Screens someone is acting on right now, such as a judge's or a door's. */
const ACTIVE_MS = 4000;

/**
 * Decides when a view refreshes. A change refreshes it at once. A burst of them
 * is gathered up: once a second on an active screen, and elsewhere no more
 * often than that screen would have polled.
 */
export class Pace {
  private _live = false;
  private every = 10_000;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private running = 0;
  stopped = true;
  /** When the last refresh began. */
  private last = 0;
  private from = Date.now();
  private due = Infinity;
  private jitter = 1;

  private run: () => Promise<void>;

  constructor(run: () => Promise<void>) {
    this.run = run;
  }

  /** While true, polling is only a safety net. */
  get live() {
    return this._live;
  }
  set live(up: boolean) {
    if (this._live === up) return;
    this._live = up;
    // Shrinking the interval from 60s to polling must not fire immediately on
    // every phone at once; let the caller's spread schedule the catch-up.
    if (!up) this.from = Date.now();
  }

  private get active() {
    return this.every <= ACTIVE_MS;
  }
  get interval() {
    return this.live ? (this.active ? 10_000 : 60_000) : this.every;
  }

  start() {
    this.stopped = false;
    this.arm();
  }
  stop() {
    this.stopped = true;
    clearTimeout(this.timer);
  }
  setEvery(every: number) {
    this.every = every;
    this.arm();
  }

  /** Something changed. Everyone hearing it at once spreads out over `spread`. */
  nudge(spread = 0) {
    // A targeted ping is for this screen. A wide one keeps the old gap.
    const gap = spread ? (this.active ? 1000 : this.every) : 1000;
    this.due = Math.min(this.due, Math.max(Date.now() + Math.random() * spread, this.last + gap));
    this.arm();
  }
  /** The screen will change by itself at this moment. */
  at(moment: number) {
    // Anything further off is covered by the answer to a later check.
    if (moment - Date.now() > 120_000) return;
    this.due = Math.min(this.due, moment + 250 + Math.random() * 3000);
    this.arm();
  }
  /** One unlock fires several browser events. They need one refresh. */
  wake() {
    if (Date.now() - this.last < 1000) return;
    this.due = 0;
    this.arm();
  }

  /** Every refresh reports here, including the ones a button starts. */
  began() {
    this.running++;
    clearTimeout(this.timer);
    this.last = Date.now();
    this.next();
  }
  ended() {
    this.running--;
    this.arm();
  }

  private next() {
    this.from = Date.now();
    this.due = Infinity;
    this.jitter = 0.85 + Math.random() * 0.3;
  }
  private arm() {
    clearTimeout(this.timer);
    // The next one waits for this answer, so a slow network can't stack them up.
    if (this.stopped || this.running) return;
    const at = Math.min(this.due, this.from + this.interval * this.jitter);
    this.timer = setTimeout(() => {
      this.next();
      void this.run().finally(() => this.arm());
    }, Math.max(0, at - Date.now()));
  }
}
