/**
 * Tiny synthesized sound effects for Mushroom Hunt. No audio files, no dependencies, no Phaser sound
 * manager. Every call is wrapped so a missing/blocked AudioContext can never break gameplay.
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

  /** Round intro chime. */
  start(): void {
    this.tone(523, 0.1, 'square', 0.045);
    this.tone(659, 0.1, 'square', 0.045, undefined, 0.1);
    this.tone(784, 0.16, 'square', 0.05, undefined, 0.2);
  }

  /** Door knock: two quick wooden thumps. */
  knock(): void {
    this.tone(190, 0.07, 'square', 0.07, 120);
    this.noise(0.05, 0.06, 520, 300);
    this.tone(170, 0.07, 'square', 0.065, 110, 0.11);
    this.noise(0.05, 0.055, 480, 280, 0.11);
  }

  /** Door swinging open: creaky rising chirp. */
  doorOpen(): void {
    this.tone(360, 0.16, 'triangle', 0.045, 620);
    this.noise(0.12, 0.03, 1200, 1800, 0.04);
  }

  /** Mushrooms popping out of a house. */
  spawn(): void {
    this.tone(280, 0.1, 'square', 0.05, 520);
    this.noise(0.08, 0.04, 900, 1500, 0.03);
    this.tone(420, 0.09, 'square', 0.045, 660, 0.09);
  }

  /** Collect phase starts: bright rising two-note cue. */
  collectStart(): void {
    this.tone(587, 0.09, 'square', 0.05);
    this.tone(880, 0.14, 'triangle', 0.045, undefined, 0.09);
  }

  /** Green mushroom collected: bright two-note ding. */
  collectGreen(): void {
    this.tone(784, 0.09, 'square', 0.055);
    this.tone(1175, 0.16, 'square', 0.055, undefined, 0.085);
    this.tone(1568, 0.12, 'triangle', 0.035, undefined, 0.15);
  }

  /** Red mushroom collected: higher three-note jackpot ding. */
  collectRed(): void {
    this.tone(880, 0.08, 'square', 0.055);
    this.tone(1109, 0.08, 'square', 0.055, undefined, 0.075);
    this.tone(1319, 0.1, 'square', 0.055, undefined, 0.15);
    this.tone(1760, 0.2, 'triangle', 0.045, undefined, 0.23);
  }

  /** Harmless whiff: soft quick swish, no sad tone. */
  whiff(): void {
    this.noise(0.11, 0.045, 900, 2200);
    this.tone(420, 0.08, 'triangle', 0.025, 640);
  }

  /** Attack penalty (swing hit a mushroom): sad descending buzzer. */
  penalty(): void {
    this.tone(392, 0.16, 'sawtooth', 0.065, 330);
    this.tone(330, 0.18, 'sawtooth', 0.065, 262, 0.16);
    this.tone(262, 0.22, 'sawtooth', 0.065, 196, 0.34);
    this.tone(196, 0.4, 'sawtooth', 0.07, 98, 0.56);
    this.noise(0.2, 0.05, 320, 120, 0.56);
  }

  /** Round result beat: short four-note fanfare. */
  roundEnd(): void {
    this.tone(523, 0.11, 'square', 0.055);
    this.tone(659, 0.11, 'square', 0.055, undefined, 0.11);
    this.tone(784, 0.11, 'square', 0.055, undefined, 0.22);
    this.tone(1047, 0.26, 'square', 0.06, undefined, 0.33);
    this.tone(1568, 0.2, 'triangle', 0.03, undefined, 0.45);
  }

  /** No knocks: short womp. */
  noKnock(): void {
    this.tone(330, 0.16, 'triangle', 0.06, 250);
    this.tone(250, 0.24, 'triangle', 0.06, 180, 0.16);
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
