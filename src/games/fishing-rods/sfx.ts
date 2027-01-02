/**
 * Tiny synthesized sound effects for Fishing Rods. No audio files, no dependencies, no Phaser sound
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

  /** Intro jingle: bright three-note fanfare. */
  start(): void {
    this.tone(523, 0.12, 'triangle', 0.06);
    this.tone(659, 0.12, 'triangle', 0.06, undefined, 0.11);
    this.tone(784, 0.2, 'triangle', 0.06, undefined, 0.22);
    this.tone(1047, 0.18, 'square', 0.03, undefined, 0.3);
  }

  /** Rod claimed: whoosh + cast plop into the lake. */
  cast(): void {
    this.noise(0.14, 0.04, 500, 1800);
    this.tone(300, 0.1, 'sine', 0.05, 620);
    this.tone(520, 0.14, 'sine', 0.055, 180, 0.1);
    this.noise(0.1, 0.035, 900, 300, 0.12);
  }

  /** Bite incoming: quick two-tone ding. */
  bite(): void {
    this.tone(988, 0.07, 'square', 0.04);
    this.tone(1319, 0.1, 'square', 0.04, undefined, 0.07);
  }

  /** Next selection round begins: quick two-note "pick again" chime. */
  pickRound(): void {
    this.tone(660, 0.09, 'triangle', 0.05);
    this.tone(880, 0.14, 'triangle', 0.055, undefined, 0.09);
  }

  /** Both anglers hold rods and the bite timers start: bright double plop + ding. */
  fishingStart(): void {
    this.tone(440, 0.08, 'sine', 0.05, 300);
    this.tone(660, 0.08, 'sine', 0.05, 460, 0.08);
    this.tone(988, 0.12, 'square', 0.04, undefined, 0.16);
  }

  /** Evil fish leaps out of the water toward the angler: rising whoosh + splash trail. */
  leap(): void {
    this.tone(180, 0.22, 'sawtooth', 0.05, 520);
    this.noise(0.22, 0.06, 700, 2200);
    this.tone(620, 0.1, 'square', 0.035, 880, 0.16);
  }

  /** Evil fish latches onto the angler: short chomp crunch. */
  chomp(): void {
    this.noise(0.08, 0.07, 900, 220);
    this.tone(140, 0.08, 'square', 0.06, 90);
    this.tone(110, 0.1, 'sawtooth', 0.05, 70, 0.07);
  }

  /** Good fish caught: happy three-note fanfare. */
  good(): void {
    this.tone(784, 0.09, 'square', 0.055);
    this.tone(988, 0.09, 'square', 0.055, undefined, 0.08);
    this.tone(1175, 0.1, 'square', 0.055, undefined, 0.16);
    this.tone(1568, 0.22, 'triangle', 0.05, undefined, 0.24);
    this.noise(0.12, 0.03, 2400, 3600, 0.02);
  }

  /** Evil fish bursts out: low growling sting. */
  evil(): void {
    this.tone(220, 0.16, 'sawtooth', 0.06, 160);
    this.tone(180, 0.18, 'sawtooth', 0.065, 120, 0.14);
    this.tone(140, 0.26, 'square', 0.06, 70, 0.3);
    this.noise(0.24, 0.05, 280, 90, 0.02);
  }

  /** Splash: big filtered noise burst + descending plunk. */
  splash(): void {
    this.noise(0.45, 0.09, 1400, 260);
    this.noise(0.3, 0.05, 600, 180, 0.1);
    this.tone(420, 0.3, 'sine', 0.07, 90, 0.04);
    this.tone(220, 0.24, 'triangle', 0.05, 70, 0.22);
  }

  /** Auto-pick warning tick (one per second while the countdown runs low). */
  autoPick(high = false): void {
    this.tone(high ? 1040 : 760, 0.07, 'square', 0.04);
  }

  /** Ending result: bright win arpeggio or gentle draw cadence. */
  ending(win: boolean): void {
    if (win) {
      this.tone(523, 0.12, 'square', 0.055);
      this.tone(659, 0.12, 'square', 0.055, undefined, 0.12);
      this.tone(784, 0.12, 'square', 0.055, undefined, 0.24);
      this.tone(1047, 0.3, 'square', 0.06, undefined, 0.36);
      this.tone(1568, 0.22, 'triangle', 0.03, undefined, 0.48);
    } else {
      this.tone(523, 0.14, 'triangle', 0.055);
      this.tone(494, 0.14, 'triangle', 0.055, undefined, 0.14);
      this.tone(440, 0.26, 'triangle', 0.055, undefined, 0.28);
    }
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
