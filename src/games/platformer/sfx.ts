/**
 * Tiny synthesized sound effects. No audio files, no dependencies, no Phaser sound manager.
 * Every call is wrapped so a missing/blocked AudioContext can never break gameplay.
 */
export class Sfx {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private closed = false;

  private ensure(): AudioContext | null {
    if (this.closed) return null;
    try {
      if (!this.ctx) {
        const Ctor: typeof AudioContext | undefined =
          window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!Ctor) return null;
        this.ctx = new Ctor();
        this.master = this.ctx.createGain();
        this.master.gain.value = 0.55;
        this.master.connect(this.ctx.destination);
      }
      if (this.ctx.state === 'suspended') void this.ctx.resume().catch(() => undefined);
      return this.ctx;
    } catch {
      return null;
    }
  }

  private tone(freq: number, dur: number, type: OscillatorType, vol: number, to?: number, delay = 0): void {
    try {
      const ctx = this.ensure();
      if (!ctx || !this.master) return;
      const t0 = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(Math.max(20, freq), t0);
      if (to !== undefined) osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), t0 + dur);
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t0 + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(gain);
      gain.connect(this.master);
      osc.start(t0);
      osc.stop(t0 + dur + 0.03);
    } catch {
      /* audio is optional */
    }
  }

  private noise(dur: number, vol: number, freq: number, toFreq?: number, delay = 0): void {
    try {
      const ctx = this.ensure();
      if (!ctx || !this.master) return;
      const t0 = ctx.currentTime + delay;
      const frames = Math.max(1, Math.floor(ctx.sampleRate * dur));
      const buffer = ctx.createBuffer(1, frames, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < frames; i += 1) data[i] = Math.random() * 2 - 1;
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.Q.value = 0.8;
      filter.frequency.setValueAtTime(Math.max(40, freq), t0);
      if (toFreq !== undefined) filter.frequency.exponentialRampToValueAtTime(Math.max(40, toFreq), t0 + dur);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t0 + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.master);
      src.start(t0);
      src.stop(t0 + dur + 0.03);
    } catch {
      /* audio is optional */
    }
  }

  jump(): void {
    this.tone(320, 0.15, 'square', 0.05, 680);
  }

  slash(): void {
    this.noise(0.13, 0.075, 2800, 700);
    this.tone(900, 0.06, 'triangle', 0.035, 420);
  }

  whoosh(): void {
    this.noise(0.24, 0.1, 520, 150);
    this.tone(150, 0.18, 'sine', 0.075, 70);
  }

  /** Peach's heart wand cast: light twinkly pop. */
  wand(): void {
    this.tone(660, 0.09, 'triangle', 0.055, 1180);
    this.tone(990, 0.12, 'sine', 0.045, 1480, 0.05);
  }

  /** Daisy's flower hammer smash: heavy thud + bright ring. */
  hammer(): void {
    this.noise(0.18, 0.1, 380, 110);
    this.tone(120, 0.2, 'square', 0.07, 55);
    this.tone(520, 0.12, 'triangle', 0.04, 260, 0.04);
  }

  /** Bowser's Fire Flower: roaring flame whoosh + crackle. */
  fire(): void {
    this.noise(0.26, 0.11, 900, 240);
    this.tone(190, 0.22, 'sawtooth', 0.06, 90);
    this.tone(520, 0.12, 'triangle', 0.03, 240, 0.03);
  }

  /** Waluigi's racket swing: fast whippy swish + string pop. */
  racket(): void {
    this.noise(0.13, 0.085, 2400, 800);
    this.tone(720, 0.07, 'square', 0.045, 360);
  }

  /** Sleepy attack fizzle: tiny deflating puff. */
  fizzle(): void {
    this.noise(0.09, 0.035, 520, 240);
    this.tone(180, 0.12, 'sine', 0.04, 90);
  }

  hit(): void {
    this.tone(240, 0.09, 'square', 0.065, 110);
    this.noise(0.05, 0.05, 1900);
  }

  pop(): void {
    this.tone(520, 0.08, 'square', 0.06, 880);
    this.tone(880, 0.14, 'square', 0.05, 1320, 0.07);
    this.noise(0.12, 0.045, 1300);
  }

  hurt(): void {
    this.tone(230, 0.24, 'sawtooth', 0.07, 70);
    this.noise(0.1, 0.05, 420);
  }

  respawn(): void {
    this.tone(330, 0.09, 'square', 0.05, 440);
    this.tone(440, 0.1, 'square', 0.05, 660, 0.09);
    this.tone(660, 0.14, 'square', 0.045, 880, 0.18);
  }

  puff(): void {
    this.noise(0.1, 0.035, 900, 500);
  }

  /** Boo materialising: soft rising "ooo". */
  booAppear(): void {
    this.tone(240, 0.28, 'sine', 0.06, 460);
    this.tone(360, 0.22, 'triangle', 0.03, 620, 0.06);
  }

  /** Boo turning shy: quick descending wail as it backs off. */
  booShy(): void {
    this.tone(560, 0.24, 'sine', 0.055, 250);
    this.tone(420, 0.18, 'triangle', 0.03, 200, 0.05);
  }

  /** Boo popping: ghostly high sparkle layered over the regular pop. */
  booPop(): void {
    this.tone(880, 0.2, 'sine', 0.055, 1560);
    this.tone(1320, 0.16, 'triangle', 0.03, 1980, 0.06);
  }

  /** Fuse lighting up: short sizzling hiss. */
  ignite(): void {
    this.noise(0.16, 0.05, 2400, 900);
    this.tone(420, 0.1, 'triangle', 0.035, 760);
  }

  /** Bob-omb fuse beep; `urgency` 0..1 raises the pitch as the fuse burns down. */
  fuseBeep(urgency: number): void {
    const u = Math.min(1, Math.max(0, Number.isFinite(urgency) ? urgency : 0));
    this.tone(680 + u * 420, 0.055, 'square', 0.032);
    this.tone(1360 + u * 700, 0.04, 'triangle', 0.022, undefined, 0.01);
  }

  /** Bob-omb explosion: deep thump, roaring noise tail and a bright crack. */
  explode(): void {
    this.tone(120, 0.55, 'sawtooth', 0.11, 32);
    this.tone(170, 0.3, 'square', 0.07, 48, 0.02);
    this.tone(62, 0.7, 'sine', 0.13, 28, 0.03);
    this.noise(0.65, 0.16, 900, 60);
    this.noise(0.2, 0.1, 2800, 500);
  }

  tick(high: boolean): void {
    this.tone(high ? 1080 : 800, 0.06, 'square', 0.045);
  }

  timeUp(): void {
    this.tone(660, 0.15, 'square', 0.065);
    this.tone(880, 0.15, 'square', 0.065, undefined, 0.16);
    this.tone(1100, 0.32, 'square', 0.065, undefined, 0.32);
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    const ctx = this.ctx;
    this.ctx = null;
    this.master = null;
    try {
      if (ctx && ctx.state !== 'closed') void ctx.close().catch(() => undefined);
    } catch {
      /* ignore */
    }
  }
}
