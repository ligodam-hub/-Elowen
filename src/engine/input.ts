export class InputManager {
  private readonly keys = new Set<string>();
  private pauseRequested = false;
  private pointerInside = false;
  private canvasRect: DOMRect = new DOMRect();
  private readonly mouse = { x: 0, y: 0 };

  constructor(private readonly canvas: HTMLCanvasElement) {
    window.addEventListener("keydown", this.handleKeyDown);
    window.addEventListener("keyup", this.handleKeyUp);
    canvas.addEventListener("mousemove", this.handleMouseMove);
    canvas.addEventListener("mouseenter", this.handleMouseEnter);
    canvas.addEventListener("mouseleave", this.handleMouseLeave);
    window.addEventListener("resize", this.updateBounds);
    this.updateBounds();
  }

  dispose(): void {
    window.removeEventListener("keydown", this.handleKeyDown);
    window.removeEventListener("keyup", this.handleKeyUp);
    this.canvas.removeEventListener("mousemove", this.handleMouseMove);
    this.canvas.removeEventListener("mouseenter", this.handleMouseEnter);
    this.canvas.removeEventListener("mouseleave", this.handleMouseLeave);
    window.removeEventListener("resize", this.updateBounds);
  }

  isPointerInside(): boolean {
    return this.pointerInside;
  }

  getMousePosition(): { x: number; y: number } {
    return { ...this.mouse };
  }

  getMouseNdc(): { x: number; y: number } {
    const relativeX = (this.mouse.x - this.canvasRect.left) / this.canvasRect.width;
    const relativeY = (this.mouse.y - this.canvasRect.top) / this.canvasRect.height;
    return {
      x: Math.max(-1, Math.min(1, relativeX * 2 - 1)),
      y: Math.max(-1, Math.min(1, -(relativeY * 2 - 1))),
    };
  }

  getMovementAxes(): { x: number; y: number } {
    const horizontal =
      (this.keys.has("KeyD") ? 1 : 0) - (this.keys.has("KeyA") ? 1 : 0);
    const vertical =
      (this.keys.has("KeyW") ? 1 : 0) - (this.keys.has("KeyS") ? 1 : 0);
    const length = Math.hypot(horizontal, vertical) || 1;
    return {
      x: horizontal / length,
      y: vertical / length,
    };
  }

  isPressed(code: string): boolean {
    return this.keys.has(code);
  }

  consumePauseToggle(): boolean {
    const requested = this.pauseRequested;
    this.pauseRequested = false;
    return requested;
  }

  private readonly updateBounds = (): void => {
    this.canvasRect = this.canvas.getBoundingClientRect();
  };

  private readonly handleKeyDown = (event: KeyboardEvent): void => {
    this.keys.add(event.code);
    if (event.code === "Escape") {
      this.pauseRequested = true;
      event.preventDefault();
    }
    if (event.code === "Space") {
      event.preventDefault();
    }
  };

  private readonly handleKeyUp = (event: KeyboardEvent): void => {
    this.keys.delete(event.code);
  };

  private readonly handleMouseMove = (event: MouseEvent): void => {
    this.mouse.x = event.clientX;
    this.mouse.y = event.clientY;
  };

  private readonly handleMouseEnter = (event: MouseEvent): void => {
    this.pointerInside = true;
    this.mouse.x = event.clientX;
    this.mouse.y = event.clientY;
    this.updateBounds();
  };

  private readonly handleMouseLeave = (): void => {
    this.pointerInside = false;
  };
}
