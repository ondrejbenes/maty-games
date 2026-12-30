/**
 * Tiny synthesized sound effects for Little Houses. No audio files, no dependencies, no Phaser sound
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

  /** Shiitake popping out of a house. */
  spawn(): void {
    this.tone(280, 0.1, 'square', 0.05, 520);
    this.noise(0.08, 0.04, 900, 1500, 0.03);
  }

  slash(): void {
    this.noise(0.11, 0.07, 2600, 700);
    this.tone(880, 0.06, 'triangle', 0.03, 420);
  }

  whoosh(): void {
    this.noise(0.2, 0.09, 520, 150);
    this.tone(150, 0.16, 'sine', 0.06, 70);
  }

  /** Peach's heart wand pulse. */
  wand(): void {
    this.tone(660, 0.09, 'triangle', 0.05, 1180);
    this.tone(990, 0.12, 'sine', 0.04, 1480, 0.05);
  }

  /** Daisy's flower hammer smash. */
  hammer(): void {
    this.noise(0.16, 0.09, 380, 110);
    this.tone(120, 0.18, 'square', 0.06, 55);
    this.tone(520, 0.1, 'triangle', 0.035, 260, 0.04);
  }

  /** Bowser's fire burst: roaring low whoosh + crackling flame. */
  fireBurst(): void {
    this.noise(0.34, 0.1, 220, 950);
    this.tone(90, 0.3, 'sawtooth', 0.06, 48);
    this.noise(0.16, 0.05, 1400, 700, 0.08);
    this.tone(180, 0.14, 'square', 0.03, 90, 0.04);
  }

  /** Waluigi's racket whirl: quick swishy spin + string snap. */
  racket(): void {
    this.noise(0.14, 0.075, 900, 2600);
    this.noise(0.1, 0.045, 2400, 900, 0.07);
    this.tone(520, 0.07, 'triangle', 0.035, 820);
  }

  hit(): void {
    this.tone(240, 0.08, 'square', 0.06, 110);
    this.noise(0.05, 0.05, 1900);
  }

  /** Shiitake poof. */
  pop(): void {
    this.tone(520, 0.08, 'square', 0.055, 880);
    this.tone(880, 0.13, 'square', 0.045, 1320, 0.07);
    this.noise(0.1, 0.04, 1300);
  }

  /** Harmless puff / burrow. */
  puff(): void {
    this.noise(0.1, 0.035, 900, 500);
  }

  hurt(): void {
    this.tone(230, 0.22, 'sawtooth', 0.065, 70);
    this.noise(0.09, 0.045, 420);
  }

  ko(): void {
    this.tone(420, 0.14, 'square', 0.055, 180);
    this.tone(240, 0.2, 'square', 0.05, 90, 0.12);
  }

  respawn(): void {
    this.tone(330, 0.09, 'square', 0.045, 440);
    this.tone(440, 0.1, 'square', 0.045, 660, 0.09);
    this.tone(660, 0.13, 'square', 0.04, 880, 0.18);
  }

  /** Red mushroom revealed: bright four-note fanfare. */
  fanfare(): void {
    this.tone(523, 0.12, 'square', 0.055);
    this.tone(659, 0.12, 'square', 0.055, undefined, 0.12);
    this.tone(784, 0.12, 'square', 0.055, undefined, 0.24);
    this.tone(1047, 0.26, 'square', 0.06, undefined, 0.36);
    this.tone(1568, 0.22, 'triangle', 0.03, undefined, 0.48);
  }

  /** Red bonus jackpot: fanfare plus sparkle arpeggio. */
  bonus(): void {
    this.fanfare();
    const notes = [1319, 1568, 2093, 2637];
    notes.forEach((freq, i) => this.tone(freq, 0.12, 'triangle', 0.045, undefined, 0.62 + i * 0.07));
  }

  /** Red squished: sad descending trombone. */
  sad(): void {
    this.tone(392, 0.2, 'sawtooth', 0.06, 370);
    this.tone(370, 0.2, 'sawtooth', 0.06, 311, 0.22);
    this.tone(311, 0.24, 'sawtooth', 0.06, 233, 0.44);
    this.tone(233, 0.45, 'sawtooth', 0.065, 130, 0.68);
    this.noise(0.2, 0.04, 300, 120, 0.68);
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
