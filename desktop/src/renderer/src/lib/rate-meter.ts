/** Counts events over the last two seconds, for example frames per second. */
export class RateMeter {
  #times: number[] = [];

  tick(now = performance.now()): void {
    this.#times.push(now);
  }

  perSecond(now = performance.now()): number {
    this.#times = this.#times.filter((time) => now - time < 2000);
    return this.#times.length / 2;
  }

  reset(): void {
    this.#times = [];
  }
}
