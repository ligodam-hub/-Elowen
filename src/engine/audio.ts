type SoundId =
  | "shoot"
  | "hit"
  | "pickup"
  | "heal"
  | "upgrade"
  | "hurt"
  | "dash"
  | "boss";

export class AudioManager {
  private context?: AudioContext;
  private masterVolume = 0.75;

  setMasterVolume(volume: number): void {
    this.masterVolume = Math.max(0, Math.min(1, volume));
  }

  async resume(): Promise<void> {
    this.ensureContext();
    if (this.context?.state === "suspended") {
      await this.context.resume();
    }
  }

  play(id: SoundId): void {
    const context = this.ensureContext();
    if (context.state !== "running") {
      return;
    }

    switch (id) {
      case "shoot":
        this.playOscillator({
          start: 620,
          end: 180,
          duration: 0.08,
          gain: 0.07,
          type: "square",
        });
        break;
      case "hit":
        this.playOscillator({
          start: 180,
          end: 80,
          duration: 0.07,
          gain: 0.06,
          type: "triangle",
        });
        break;
      case "pickup":
        this.playOscillator({
          start: 660,
          end: 840,
          duration: 0.12,
          gain: 0.08,
          type: "sine",
        });
        break;
      case "heal":
        this.playOscillator({
          start: 440,
          end: 720,
          duration: 0.2,
          gain: 0.07,
          type: "sine",
        });
        break;
      case "upgrade":
        this.playOscillator({
          start: 520,
          end: 980,
          duration: 0.24,
          gain: 0.09,
          type: "triangle",
        });
        this.playOscillator({
          start: 320,
          end: 620,
          duration: 0.22,
          gain: 0.05,
          type: "sine",
          startDelay: 0.04,
        });
        break;
      case "hurt":
        this.playOscillator({
          start: 210,
          end: 100,
          duration: 0.16,
          gain: 0.08,
          type: "sawtooth",
        });
        break;
      case "dash":
        this.playOscillator({
          start: 260,
          end: 560,
          duration: 0.1,
          gain: 0.06,
          type: "triangle",
        });
        break;
      case "boss":
        this.playOscillator({
          start: 140,
          end: 70,
          duration: 0.55,
          gain: 0.12,
          type: "sawtooth",
        });
        this.playOscillator({
          start: 280,
          end: 130,
          duration: 0.5,
          gain: 0.06,
          type: "square",
          startDelay: 0.06,
        });
        break;
    }
  }

  private ensureContext(): AudioContext {
    if (!this.context) {
      this.context = new AudioContext();
    }
    return this.context;
  }

  private playOscillator(options: {
    start: number;
    end: number;
    duration: number;
    gain: number;
    type: OscillatorType;
    startDelay?: number;
  }): void {
    const context = this.ensureContext();
    const now = context.currentTime + (options.startDelay ?? 0);
    const oscillator = context.createOscillator();
    const gainNode = context.createGain();

    oscillator.type = options.type;
    oscillator.frequency.setValueAtTime(options.start, now);
    oscillator.frequency.exponentialRampToValueAtTime(
      Math.max(40, options.end),
      now + options.duration,
    );

    gainNode.gain.setValueAtTime(0.0001, now);
    gainNode.gain.linearRampToValueAtTime(
      options.gain * this.masterVolume,
      now + 0.02,
    );
    gainNode.gain.exponentialRampToValueAtTime(0.0001, now + options.duration);

    oscillator.connect(gainNode);
    gainNode.connect(context.destination);
    oscillator.start(now);
    oscillator.stop(now + options.duration + 0.04);
  }
}
