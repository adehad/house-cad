/** Seconds of frames that each reading covers. */
const SPAN = 1;

/** A box of figures about speed, for a screenshot from a phone. Add ?stats to the address to see it. */
export class Stats {
  private readonly box = document.createElement("output");
  private readonly gaps: number[] = [];
  private first: number | undefined;
  private slowest = 0;
  private since = 0;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly graphics: string,
  ) {
    this.box.id = "stats";
    this.box.ariaLive = "off";
    document.body.append(this.box);
  }

  /** Takes the time since the last frame, in milliseconds. */
  frame(now: number, elapsed: number) {
    const { width, height, dataset } = this.canvas;
    if (!dataset["ready"]) return;
    this.first ??= now;
    this.gaps.push(elapsed);
    if (this.since === 0) this.since = now;
    if (now - this.since < SPAN * 1000) return;
    const worst = Math.max(...this.gaps);
    // The first reading holds the wait for the first picture.
    if (now - this.first > 2 * SPAN * 1000) this.slowest = Math.max(this.slowest, worst);
    const average = this.gaps.reduce((a, b) => a + b) / this.gaps.length;
    this.box.textContent = [
      `${Math.round(1000 / average)} fps, longest frame ${Math.round(worst)} ms`,
      `Longest since start ${Math.round(this.slowest)} ms`,
      `First picture ${(this.first / 1000).toFixed(1)} s`,
      `${width} x ${height}, ${this.graphics}`,
      `Light ${dataset["light"]}`,
    ].join("\n");
    this.gaps.length = 0;
    this.since = now;
  }
}
