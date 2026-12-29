/**
 * Tiny synthesized sound effects for Gold Mountain. No audio files, no dependencies, no Phaser sound
 * manager. Every call is guarded so a missing/blocked AudioContext can never break gameplay.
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
        this.master.gain.value = 0.45;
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

  /** Shiitake pickup: bright two-note ding. */
  pickup(): void {
    this.tone(880, 0.08, 'square', 0.05, 1320);
    this.tone(1320, 0.14, 'triangle', 0.05, 1760, 0.07);
  }

  /** Intro rev: engine starting up. */
  engineStart(): void {
    this.tone(90, 0.22, 'sawtooth', 0.055, 190);
    this.noise(0.18, 0.035, 320, 700, 0.04);
    this.tone(140, 0.2, 'square', 0.035, 260, 0.2);
  }

  /** Hop / rev blip. */
  hop(): void {
    this.tone(240, 0.11, 'square', 0.045, 470);
    this.noise(0.06, 0.025, 900, 1400);
  }

  /** Short turning / reversing blip. */
  turn(): void {
    this.tone(300, 0.05, 'square', 0.028, 360);
  }

  /** Contact windup starts. */
  alarm(): void {
    this.tone(620, 0.07, 'square', 0.045);
    this.tone(620, 0.07, 'square', 0.04, undefined, 0.11);
  }

  /** Heart lost: thud + crunch. */
  thud(): void {
    this.tone(180, 0.2, 'sawtooth', 0.075, 60);
    this.noise(0.14, 0.07, 520, 160);
    this.tone(320, 0.08, 'square', 0.04, 120, 0.02);
  }

  /** Turtle dizzy wait expired: little descending wobble. */
  waitOver(): void {
    this.tone(420, 0.14, 'triangle', 0.035, 260);
  }

  /** Warp pipe escape: rising arpeggio + whoosh. */
  warp(): void {
    this.tone(392, 0.1, 'square', 0.055);
    this.tone(523, 0.1, 'square', 0.055, undefined, 0.09);
    this.tone(659, 0.1, 'square', 0.055, undefined, 0.18);
    this.tone(784, 0.1, 'square', 0.055, undefined, 0.27);
    this.tone(1047, 0.28, 'square', 0.06, 1568, 0.36);
    this.noise(0.3, 0.045, 600, 2600, 0.1);
  }

  /** Round win stinger. */
  roundWin(): void {
    this.tone(523, 0.12, 'square', 0.05);
    this.tone(659, 0.12, 'square', 0.05, undefined, 0.12);
    this.tone(784, 0.2, 'square', 0.055, undefined, 0.24);
  }

  /** Player out of the race: sad descending womp. */
  out(): void {
    this.tone(392, 0.18, 'sawtooth', 0.06, 330);
    this.tone(330, 0.18, 'sawtooth', 0.06, 247, 0.18);
    this.tone(247, 0.3, 'sawtooth', 0.065, 110, 0.36);
    this.noise(0.2, 0.04, 300, 100, 0.36);
  }

  /** Round draw / no winner blip. */
  neutral(): void {
    this.tone(440, 0.14, 'triangle', 0.05);
    this.tone(440, 0.2, 'triangle', 0.045, undefined, 0.16);
  }

  /** Match victory fanfare. */
  matchWin(): void {
    this.tone(523, 0.12, 'square', 0.055);
    this.tone(659, 0.12, 'square', 0.055, undefined, 0.12);
    this.tone(784, 0.12, 'square', 0.055, undefined, 0.24);
    this.tone(1047, 0.3, 'square', 0.06, undefined, 0.36);
    this.tone(1319, 0.3, 'triangle', 0.04, undefined, 0.5);
  }

  /** Final countdown tick. */
  tick(high: boolean): void {
    this.tone(high ? 1080 : 820, 0.06, 'square', 0.038);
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
