/**
 * Auto-advance timer (DESIGN 5.10). WCAG 2.2.2 requires the user be able to
 * pause/stop auto-updating content, so this ships pause/resume/stop and lets the
 * deck reset it on manual navigation (manual always overrides the timer).
 */
export class AutoTimer {
  private id: ReturnType<typeof setInterval> | null = null;
  private paused = false;

  constructor(
    private readonly intervalMs: number,
    private readonly onTick: () => void,
  ) {}

  start(): void {
    if (this.paused) return;
    this.clear();
    this.id = setInterval(() => this.onTick(), this.intervalMs);
  }

  /** Restart the interval from now (used so manual nav overrides the timer). */
  reset(): void {
    if (this.id !== null) this.start();
  }

  pause(): void {
    this.paused = true;
    this.clear();
  }

  resume(): void {
    this.paused = false;
    this.start();
  }

  get isPaused(): boolean {
    return this.paused;
  }

  get isRunning(): boolean {
    return this.id !== null;
  }

  stop(): void {
    this.paused = false;
    this.clear();
  }

  private clear(): void {
    if (this.id !== null) {
      clearInterval(this.id);
      this.id = null;
    }
  }
}
