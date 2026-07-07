export class FixedStepLoop {
  private accumulator = 0;
  private previousTime = 0;
  private frameHandle = 0;
  private running = false;

  constructor(
    private readonly stepSeconds: number,
    private readonly update: (dt: number) => void,
    private readonly render: (alpha: number) => void,
  ) {}

  start(): void {
    if (this.running) {
      return;
    }
    this.running = true;
    this.previousTime = performance.now();
    this.frameHandle = requestAnimationFrame(this.tick);
  }

  stop(): void {
    this.running = false;
    cancelAnimationFrame(this.frameHandle);
  }

  private readonly tick = (now: number): void => {
    if (!this.running) {
      return;
    }

    const deltaSeconds = Math.min(0.1, (now - this.previousTime) / 1000);
    this.previousTime = now;
    this.accumulator += deltaSeconds;

    while (this.accumulator >= this.stepSeconds) {
      this.update(this.stepSeconds);
      this.accumulator -= this.stepSeconds;
    }

    this.render(this.accumulator / this.stepSeconds);
    this.frameHandle = requestAnimationFrame(this.tick);
  };
}
