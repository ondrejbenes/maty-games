/**
 * Tiny synthesized sound effects for Ghost Hunt. No audio files, no dependencies, no Phaser sound
 * manager. Every call is try/catch-guarded so a missing/blocked AudioContext can never break gameplay.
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
        this.master.gain.value = 0.5;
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

  /** Hunt start: bright two-note bell. */
  start(): void {
    this.tone(880, 0.16, 'triangle', 0.06);
    this.tone(1318, 0.24, 'triangle', 0.055, undefined, 0.12);
    this.tone(660, 0.1, 'square', 0.03, undefined, 0.02);
  }

  /** Ghost revealed by a flashlight: spooky rising whoosh + tiny boo blip. */
  reveal(): void {
    this.tone(392, 0.18, 'triangle', 0.05, 784);
    this.noise(0.16, 0.035, 500, 1800, 0.02);
    this.tone(600, 0.12, 'sine', 0.035, 900, 0.08);
  }

  /** Net contact starts on a ghost: soft net swoosh + rising hold tone. */
  netStart(): void {
    this.noise(0.12, 0.04, 1200, 600);
    this.tone(440, 0.1, 'triangle', 0.035, 560);
  }

  /** Ghost caught: sparkling three-note ding. */
  catch(): void {
    this.tone(784, 0.09, 'square', 0.055);
    this.tone(1047, 0.09, 'square', 0.055, undefined, 0.08);
    this.tone(1319, 0.12, 'square', 0.055, undefined, 0.16);
    this.tone(1568, 0.2, 'triangle', 0.045, undefined, 0.24);
    this.noise(0.14, 0.03, 2400, 3600, 0.02);
  }

  /** Ghost poofs away after a catch. */
  poof(): void {
    this.noise(0.2, 0.055, 900, 220);
    this.tone(300, 0.16, 'sine', 0.04, 140);
  }

  tick(high: boolean): void {
    this.tone(high ? 1080 : 800, 0.06, 'square', 0.04);
  }

  timeUp(): void {
    this.tone(660, 0.15, 'square', 0.06);
    this.tone(880, 0.15, 'square', 0.06, undefined, 0.16);
    this.tone(1100, 0.3, 'square', 0.06, undefined, 0.32);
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
