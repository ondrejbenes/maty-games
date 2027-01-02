import type { ControlSide, HudState, PlayerId, Scores, Winner } from '../../engine/types';
import type { HeroRoster } from '../../engine/config';
import { getSides } from '../../engine/config';

export type Facing = 1 | -1;

// ---------------------------------------------------------------- view & pier geometry

export const VIEW_W = 1280;
export const VIEW_H = 720;

/**
 * Elevated wooden pier over the lake, camera ~45 degrees down: a trapezoid deck (narrower at the far/top
 * end) centred on the screen. x = 640 is the centre line; the deck is PIER.topHalfW wide at topY and
 * PIER.bottomHalfW wide at bottomY.
 */
export const PIER = { cx: VIEW_W / 2, topY: 150, bottomY: 690, topHalfW: 250, bottomHalfW: 350 } as const;
export const DECK_FRONT_Y = 690;

export const MAX_HP = 5;
export const PLAYER_RADIUS = 16;
export const PLAYER_SPEED = 225;
export const HERO_SPRITE_H = 90;
export const NAMEPLATE_LIFT = 12;
export const NAMEPLATE_HALF_HEIGHT = 11;
/** Lowest y touched by the top in-canvas chips (centred at y = 26, height 28, 3 px border). */
export const TOP_HUD_BAND_BOTTOM = 44;
/** Walkable feet y range on the pier (keeps nameplates clear of the top chips and heroes on the deck). */
export const PLAYER_MIN_Y = 196;
export const PLAYER_MAX_Y = 684;

export function pierHalfWidth(y: number): number {
  const t = clamp((y - PIER.topY) / (PIER.bottomY - PIER.topY), 0, 1);
  return PIER.topHalfW + (PIER.bottomHalfW - PIER.topHalfW) * t;
}

/** True when a circle of `radius` at (x, y) has its centre on the walkable deck trapezoid. */
export function onPier(x: number, y: number, radius: number = 0): boolean {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
  if (y < PLAYER_MIN_Y || y > PLAYER_MAX_Y) return false;
  return Math.abs(x - PIER.cx) <= pierHalfWidth(y) - radius;
}

/** True when (x, y) is lake water (outside the deck trapezoid by a small margin). */
export function inWater(x: number, y: number, margin: number = 10): boolean {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
  if (y < PIER.topY || y > PIER.bottomY) return y < PIER.topY;
  return Math.abs(x - PIER.cx) > pierHalfWidth(y) + margin;
}

/** Clamps any point onto the walkable pier trapezoid (x clamped to the rails at that y). */
export function clampToPier(x: number, y: number, radius: number = 0): { x: number; y: number } {
  const cy = clamp(Number.isFinite(y) ? y : 600, PLAYER_MIN_Y, PLAYER_MAX_Y);
  const half = Math.max(0, pierHalfWidth(cy) - radius);
  const cx = clamp(Number.isFinite(x) ? x : PIER.cx, PIER.cx - half, PIER.cx + half);
  return { x: cx, y: cy };
}

/**
 * Where the evil fish hurls an angler who was fishing from `fromSide`: across the deck into open water on
 * the OPPOSITE side of the pier, at roughly the same y (a bit closer to the viewer). Always inside the
 * 1280x720 frame and at least ~90 px beyond the far rail so the splash is clearly visible.
 */
export function acrossPierLanding(fromSide: RodSide, nearY: number): { x: number; y: number } {
  const y = clamp(clamp(nearY + 26, 120, 694), PLAYER_MIN_Y, PLAYER_MAX_Y);
  const half = pierHalfWidth(y);
  const dir = fromSide === 'left' ? 1 : -1;
  const x = clamp(PIER.cx + dir * (half + 92), 44, VIEW_W - 44);
  return { x, y };
}

/** Thrown-hero arc: ground track lerps from -> to while the lift peaks at THROW_ARC_HEIGHT mid-flight. */
export function throwArcPoint(
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
  k: number,
  arcHeight: number = THROW_ARC_HEIGHT,
): { x: number; y: number; lift: number } {
  const t = clamp(k, 0, 1);
  const lift = Math.sin(t * Math.PI) * Math.max(0, arcHeight);
  return { x: fromX + (toX - fromX) * t, y: fromY + (toY - fromY) * t, lift };
}

export type EvilCatchStage = 'leap' | 'grab' | 'throw' | 'splash' | 'gloat';

/** Segment of the evil-fish catch animation at `elapsedMs` after the ending starts, with 0..1 progress. */
export function evilCatchStage(elapsedMs: number): { stage: EvilCatchStage; k: number } {
  const t = Number.isFinite(elapsedMs) ? Math.max(0, elapsedMs) : 0;
  if (t < EVIL_LEAP_MS) return { stage: 'leap', k: t / EVIL_LEAP_MS };
  if (t < THROW_START_MS) return { stage: 'grab', k: (t - EVIL_LEAP_MS) / EVIL_GRAB_MS };
  if (t < SPLASH_AT_MS) return { stage: 'throw', k: (t - THROW_START_MS) / THROW_ARC_MS };
  if (t < SPLASH_AT_MS + 420) return { stage: 'gloat', k: Math.min(1, (t - SPLASH_AT_MS) / 420) };
  return { stage: 'gloat', k: 1 };
}

/** Axis-separated movement on the deck trapezoid; slides along the sloped rails. */
export function moveOnPier(
  fromX: number,
  fromY: number,
  dx: number,
  dy: number,
  radius: number = PLAYER_RADIUS,
): { x: number; y: number } {
  const start = clampToPier(fromX, fromY, radius);
  const stepX = Number.isFinite(dx) ? dx : 0;
  const stepY = Number.isFinite(dy) ? dy : 0;
  let x = start.x;
  let y = start.y;

  const nx = x + stepX;
  const halfX = Math.max(0, pierHalfWidth(y) - radius);
  x = clamp(nx, PIER.cx - halfX, PIER.cx + halfX);

  const ny = clamp(y + stepY, PLAYER_MIN_Y, PLAYER_MAX_Y);
  const halfY = Math.max(0, pierHalfWidth(ny) - radius);
  if (Math.abs(x - PIER.cx) <= halfY) {
    y = ny;
  } else if (stepY !== 0) {
    // Sliding along the sloped rail: pull x inward just enough to keep moving in y.
    y = ny;
    x = clamp(x, PIER.cx - halfY, PIER.cx + halfY);
  }
  return { x, y };
}

// ---------------------------------------------------------------- rods & stands

export const ROD_COUNT = 8;
/** Hidden fish mix: 2 evil + 6 good rods (first pick is evil 25% of the time). */
export const EVIL_RODS = 2;
export const GOOD_RODS = ROD_COUNT - EVIL_RODS;
export const ROD_ROWS_Y: readonly number[] = [280, 392, 504, 616];
export const ROD_COLORS: readonly string[] = ['#ef4444', '#f97316', '#facc15', '#22c55e', '#22d3ee', '#3b82f6', '#a855f7', '#ec4899'];
export const ROD_COLOR_NAMES: readonly string[] = ['red', 'orange', 'yellow', 'green', 'aqua', 'blue', 'purple', 'pink'];
/** Inset of a stand from the pier rail at its row. */
export const STAND_RAIL_INSET = 44;
/** Offset from the stand base toward the centre of the deck where the angler stands while fishing. */
export const SPOT_OFFSET = 52;
/** How far past the stand (out over the water) the bobber floats. */
export const CAST_OUT = 86;
export const CAST_DOWN = 44;

export type RodSide = 'left' | 'right';

export interface RodDef {
  number: number;
  color: string;
  colorName: string;
  side: RodSide;
  standX: number;
  standY: number;
  spotX: number;
  spotY: number;
  bobberX: number;
  bobberY: number;
}

function makeRodDef(number: number, side: RodSide): RodDef {
  const row = ROD_ROWS_Y[(number - 1) % ROD_ROWS_Y.length]!;
  const half = pierHalfWidth(row);
  const sign = side === 'left' ? -1 : 1;
  const standX = Math.round(PIER.cx + sign * (half - STAND_RAIL_INSET));
  const standY = row;
  return {
    number,
    color: ROD_COLORS[number - 1]!,
    colorName: ROD_COLOR_NAMES[number - 1]!,
    side,
    standX,
    standY,
    spotX: standX - sign * SPOT_OFFSET,
    spotY: standY + 4,
    bobberX: standX + sign * CAST_OUT,
    bobberY: standY + CAST_DOWN,
  };
}

/** Fixed rod definitions: 1-4 along the left rail (top to bottom), 5-8 along the right rail. */
export const ROD_DEFS: readonly RodDef[] = Array.from({ length: ROD_COUNT }, (_, i) =>
  makeRodDef(i + 1, i < ROD_COUNT / 2 ? 'left' : 'right'),
);

export function rodDef(number: number): RodDef | undefined {
  return ROD_DEFS[number - 1];
}

export const SPAWNS: Record<ControlSide, { x: number; y: number }> = {
  left: { x: 560, y: 600 },
  right: { x: 720, y: 600 },
};

export function playerSpawn(side: ControlSide): { x: number; y: number } {
  return { ...SPAWNS[side] };
}

// ---------------------------------------------------------------- timing & scoring constants

/** Random bite wait after claiming a rod: inclusive 900..1800 ms. */
export const BITE_MIN_MS = 900;
export const BITE_MAX_MS = 1800;
/** Idle anglers auto-claim a random remaining rod when their 15 s auto-pick countdown reaches 0. */
export const AUTO_PICK_MS = 15000;
export const GOOD_FISH_POINTS = 1;
/** An available stand can be claimed when the hero's feet are within this distance of its base. */
export const PICK_RADIUS = 56;
export const INTRO_MS = 1500;
/**
 * Ending beat (~2.2 s) with an evil fish: 0-380 ms the spiky fish leaps out of the water to the angler,
 * 380-640 ms it latches on and winds up, 640-1340 ms it hurls the angler in a long arc ACROSS the pier,
 * at 1340 ms the angler splashes into the water on the far side (banner appears), 1340-2200 ms ripples +
 * gloating fish before results. Exhaustion endings show their banner immediately for the full 2200 ms.
 */
export const EVIL_LEAP_MS = 380;
export const EVIL_GRAB_MS = 260;
export const THROW_START_MS = EVIL_LEAP_MS + EVIL_GRAB_MS;
export const THROW_ARC_MS = 700;
export const SPLASH_AT_MS = THROW_START_MS + THROW_ARC_MS;
export const ENDING_MS = 2200;
/** Peak lift (px) of the thrown angler's arc over the pier. */
export const THROW_ARC_HEIGHT = 150;

// ---------------------------------------------------------------- pure helpers

export function clamp(v: number, lo: number, hi: number): number {
  if (!Number.isFinite(v)) return lo;
  return v < lo ? lo : v > hi ? hi : v;
}

function unitRand(rand: () => number): number {
  const raw = rand();
  return Number.isFinite(raw) ? Math.min(Math.max(raw, 0), 0.999999) : 0;
}

export type RodContent = 'good' | 'evil';
export interface RodContentEntry {
  rodNumber: number;
  content: RodContent;
}

/**
 * Builds the hidden rod contents for a match: exactly EVIL_RODS (2) evil fish and GOOD_RODS (6) good
 * fish, shuffled with Fisher-Yates using the injected RNG. Result is ordered by rod number 1..8 and is
 * always a fresh array. Each rod number stays fixed to its color and stand.
 */
export function createRodSet(rand: () => number): RodContentEntry[] {
  const deck: RodContent[] = [];
  for (let i = 0; i < ROD_COUNT; i += 1) deck.push(i < EVIL_RODS ? 'evil' : 'good');
  for (let i = deck.length - 1; i > 0; i -= 1) {
    const j = Math.floor(unitRand(rand) * (i + 1));
    const tmp = deck[i]!;
    deck[i] = deck[j]!;
    deck[j] = tmp;
  }
  return deck.map((content, i) => ({ rodNumber: i + 1, content }));
}

/** Inclusive random bite wait in [BITE_MIN_MS, BITE_MAX_MS]. */
export function rollBiteMs(rand: () => number): number {
  const span = BITE_MAX_MS - BITE_MIN_MS + 1;
  return BITE_MIN_MS + Math.min(span - 1, Math.floor(unitRand(rand) * span));
}

/** Uniform random rod from the available list (null when none remain). */
export function pickAutoRod(available: readonly number[], rand: () => number): number | null {
  if (!available || available.length === 0) return null;
  const idx = Math.min(available.length - 1, Math.floor(unitRand(rand) * available.length));
  return available[idx] ?? null;
}

/**
 * Player state machine:
 * - `free`: pick phase, no rod yet; can walk and pick a rod (or be auto-picked at the 15 s timeout).
 * - `picked`: pick phase, holds a rod and waits for the other angler to pick (no bite timer yet).
 * - `fishing`: fishing phase, holds a rod and its bite countdown is running.
 * - `waiting`: fishing phase, this angler's rod already landed a good fish (+1); waits for the other bite.
 * - `thrown`: ending, an evil fish yanked this angler into the lake.
 * - `safe`: ending, stayed dry (winner, or a line that was still out when the match ended).
 */
export type PlayerState = 'free' | 'picked' | 'fishing' | 'waiting' | 'thrown' | 'safe';
/**
 * Rod lifecycle: `stand` (waiting on its stand) -> `held` (an angler picked it: waiting in the pick phase
 * or fishing in the fishing phase) -> `good` (landed a good fish) or `evil` (hooked an evil fish).
 * `caught` retires a rod whose line was still out when the other angler's evil fish ended the match (or
 * the other angler's rod retired it): it never resolved.
 */
export type RodState = 'stand' | 'held' | 'caught' | 'good' | 'evil';
export type DebugRodState = RodState;
/**
 * Match phases: `intro` (1.5 s banner) -> `pick` (shared 15 s selection window; both anglers claim a rod,
 * the first picker waits) -> `fishing` (both bite timers run) -> `pick` (next selection round, fresh 15 s)
 * or `ending` (evil splash / all rods used, ~1.9 s) -> `finished`.
 */
export type Phase = 'intro' | 'pick' | 'fishing' | 'ending' | 'finished';

export interface PickPlayer {
  state: PlayerState;
  x: number;
  y: number;
}
export interface PickRod {
  number?: number;
  state: RodState;
  standX: number;
  standY: number;
}

export function rodInPickRange(x: number, y: number, rod: { standX: number; standY: number }, radius: number = PICK_RADIUS): boolean {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
  return Math.hypot(x - rod.standX, y - rod.standY) <= radius + 1e-6;
}

/**
 * Single validation for a manual/debug rod pick: pick phase only (never during fishing/intro/ending),
 * angler still free, rod on its stand, hero within PICK_RADIUS of the stand base.
 */
export function canPickRod(
  phase: Phase,
  player: PickPlayer,
  rod: PickRod,
  radius: number = PICK_RADIUS,
): boolean {
  if (phase !== 'pick') return false;
  if (player.state !== 'free') return false;
  if (rod.state !== 'stand') return false;
  return rodInPickRange(player.x, player.y, rod, radius);
}

/** Nearest claimable rod to a free hero (ties -> lower rod number), or null. */
export function nearestAvailableRod(player: PickPlayer, rods: readonly PickRod[], radius: number = PICK_RADIUS): number | null {
  if (player.state !== 'free') return null;
  let best: number | null = null;
  let bestDist = Infinity;
  for (const rod of rods) {
    if (rod.state !== 'stand' || rod.number === undefined) continue;
    const dist = Math.hypot(player.x - rod.standX, player.y - rod.standY);
    if (dist > radius + 1e-6) continue;
    if (dist < bestDist - 1e-9 || (Math.abs(dist - bestDist) <= 1e-9 && best !== null && rod.number < best)) {
      bestDist = dist;
      best = rod.number;
    }
  }
  return best;
}

/** Remaining bite wait after `dtMs`; clamped to 0. */
export function advanceBite(biteLeftMs: number, dtMs: number): number {
  const left = Number.isFinite(biteLeftMs) ? Math.max(0, biteLeftMs) : 0;
  const dt = Number.isFinite(dtMs) ? Math.max(0, dtMs) : 0;
  return Math.max(0, left - dt);
}

/** Countdown chip copy, e.g. `PICK A ROD! 0:15`. */
export function pickTimerText(leftMs: number | null): string {
  if (leftMs === null || !Number.isFinite(leftMs)) return '';
  const secs = Math.max(0, Math.ceil(leftMs / 1000));
  const mm = Math.floor(secs / 60);
  const ss = String(secs % 60).padStart(2, '0');
  return `PICK A ROD! ${mm}:${ss}`;
}

/**
 * Ticks the single shared pick-window countdown. Both anglers share this one clock from the start of the
 * selection round (picking early never resets or pauses it); `expired` is true once it reaches 0.
 */
export function tickPickTimer(leftMs: number | null, dtMs: number): { leftMs: number | null; expired: boolean } {
  if (leftMs === null || !Number.isFinite(leftMs)) return { leftMs: null, expired: false };
  const dt = Number.isFinite(dtMs) ? Math.max(0, dtMs) : 0;
  const next = Math.max(0, leftMs - dt);
  return { leftMs: next, expired: next <= 0 };
}

/** True when both anglers hold a rod and the selection round can switch to the fishing phase. */
export function bothPicked(states: Record<ControlSide, PlayerState>): boolean {
  return states.left === 'picked' && states.right === 'picked';
}

/** True when the current fishing round is fully resolved good on both sides and another pick round starts. */
export function bothWaiting(states: Record<ControlSide, PlayerState>): boolean {
  return states.left === 'waiting' && states.right === 'waiting';
}

export interface PendingBite {
  side: ControlSide;
  rodNumber: number;
  content: RodContent;
}
export interface GoodCatch {
  side: ControlSide;
  rodNumber: number;
  points: number;
}
export interface EvilCatch {
  side: ControlSide;
  rodNumber: number;
}
export interface BiteResolution {
  /** Good fish catches resolved this batch, in side/input order; each adds GOOD_FISH_POINTS. */
  good: GoodCatch[];
  /** Evil fish catches resolved this batch; each throws that side's hero into the water. */
  evil: EvilCatch[];
}

/**
 * Resolves every bite that came due in the same frame as one batch. Both are kept (so a good fish
 * alongside an evil fish still pays +1 before the match ends); duplicate sides keep only their first bite.
 */
export function resolveBites(bites: readonly PendingBite[]): BiteResolution {
  const good: GoodCatch[] = [];
  const evil: EvilCatch[] = [];
  const seen = new Set<ControlSide>();
  for (const bite of bites) {
    if (seen.has(bite.side)) continue;
    if (bite.content === 'evil') {
      seen.add(bite.side);
      evil.push({ side: bite.side, rodNumber: bite.rodNumber });
    } else if (bite.content === 'good') {
      seen.add(bite.side);
      good.push({ side: bite.side, rodNumber: bite.rodNumber, points: GOOD_FISH_POINTS });
    }
  }
  return { good, evil };
}

/** Applies a good-fish catch: +GOOD_FISH_POINTS to that hero, returning a fresh scores map. */
export function applyGoodCatch(score: Scores, hero: PlayerId, points: number = GOOD_FISH_POINTS): Scores {
  const next: Scores = { ...score };
  const add = Number.isFinite(points) ? Math.max(0, Math.floor(points)) : 0;
  next[hero] = (Number.isFinite(next[hero]) ? Math.max(0, Math.floor(next[hero] ?? 0)) : 0) + add;
  return next;
}

export type ReasonKind = 'none' | 'evil' | 'exhausted';

export interface WinnerInput {
  /** Sides whose angler hooked an evil fish in the resolving batch (0, 1 or 2). */
  evilSides: readonly ControlSide[];
  /** True when every rod has been used up with no evil fish caught. */
  exhausted: boolean;
  points: Record<ControlSide, number>;
  leftHero: PlayerId;
  rightHero: PlayerId;
}
export interface WinnerDecision {
  over: boolean;
  /** Winning hero, `'draw'`, or null while the match is still running. */
  winner: Winner | null;
  reasonKind: ReasonKind;
  /** Sides thrown into the water by evil fish (empty for exhaustion / running). */
  threwSides: ControlSide[];
}

/**
 * Match winner rules: the angler who hooks an evil fish loses and the OTHER angler wins (even with fewer
 * points); both evil in the same batch -> draw; if all rods are used with no evil fish, higher points
 * wins and equal points draw. No other way to end.
 */
export function decideWinner(input: WinnerInput): WinnerDecision {
  const threw: ControlSide[] = [];
  for (const side of input.evilSides) {
    if ((side === 'left' || side === 'right') && !threw.includes(side)) threw.push(side);
  }
  const heroes: Record<ControlSide, PlayerId> = { left: input.leftHero, right: input.rightHero };
  if (threw.length >= 2) {
    return { over: true, winner: 'draw', reasonKind: 'evil', threwSides: threw };
  }
  if (threw.length === 1) {
    const safeSide: ControlSide = threw[0] === 'left' ? 'right' : 'left';
    return { over: true, winner: heroes[safeSide], reasonKind: 'evil', threwSides: threw };
  }
  if (input.exhausted) {
    const left = safePoints(input.points.left);
    const right = safePoints(input.points.right);
    const winner: Winner = left === right ? 'draw' : left > right ? input.leftHero : input.rightHero;
    return { over: true, winner, reasonKind: 'exhausted', threwSides: [] };
  }
  return { over: false, winner: null, reasonKind: 'none', threwSides: [] };
}

function safePoints(v: unknown): number {
  return typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.floor(v)) : 0;
}

export interface CopyInput {
  leftName: string;
  rightName: string;
  points: Record<ControlSide, number>;
  leftHero: PlayerId;
  rightHero: PlayerId;
}

/** Display name of the winning hero, or 'draw'. */
export function winnerName(winner: Winner | null, input: Pick<CopyInput, 'leftName' | 'rightName' | 'leftHero' | 'rightHero'>): string {
  if (winner === input.leftHero) return input.leftName;
  if (winner === input.rightHero) return input.rightName;
  return 'draw';
}

/** Results reason line, e.g. `Luigi hooked an evil spiky fish — Mario wins!`. */
export function finishReason(decision: WinnerDecision, input: CopyInput): string {
  const names: Record<ControlSide, string> = { left: input.leftName, right: input.rightName };
  const left = safePoints(input.points.left);
  const right = safePoints(input.points.right);
  if (decision.reasonKind === 'evil') {
    if (decision.threwSides.length >= 2) return 'Both anglers hooked evil fish — draw!';
    const catcher = decision.threwSides[0];
    if (!catcher) return 'Evil fish!';
    const winner = winnerName(decision.winner, input);
    return `${names[catcher]} hooked an evil spiky fish — ${winner} wins!`;
  }
  if (decision.reasonKind === 'exhausted') {
    if (decision.winner === 'draw' || decision.winner === null) return `All rods used — draw on points ${left}–${right}!`;
    const winner = winnerName(decision.winner, input);
    return `All rods used — ${winner} wins on points ${Math.max(left, right)}–${Math.min(left, right)}!`;
  }
  return '';
}

/** Ending banner copy (title + sub line) for the splash / all-rods-used beat. */
export function endingCopy(decision: WinnerDecision, input: CopyInput): { title: string; sub: string } {
  const names: Record<ControlSide, string> = { left: input.leftName, right: input.rightName };
  const left = safePoints(input.points.left);
  const right = safePoints(input.points.right);
  if (decision.reasonKind === 'evil') {
    if (decision.threwSides.length >= 2) return { title: 'SPLASH!', sub: 'BOTH ANGLERS ARE ALL WET — DRAW!' };
    const catcher = decision.threwSides[0];
    const catcherName = catcher ? names[catcher].toUpperCase() : 'ANGLER';
    return { title: 'SPLASH!', sub: `EVIL FISH! ${catcherName} IS ALL WET — ${winnerName(decision.winner, input).toUpperCase()} WINS!` };
  }
  if (decision.reasonKind === 'exhausted') {
    if (decision.winner === 'draw' || decision.winner === null) {
      return { title: 'ALL RODS USED!', sub: `DRAW ON POINTS ${left}–${right}!` };
    }
    return {
      title: 'ALL RODS USED!',
      sub: `${winnerName(decision.winner, input).toUpperCase()} WINS ${Math.max(left, right)}–${Math.min(left, right)}!`,
    };
  }
  return { title: '', sub: '' };
}

// ---------------------------------------------------------------- layout validation

/** Human-readable layout problems; empty array means the fixed pier, stands and rods are valid. */
export function validateLayout(): string[] {
  const issues: string[] = [];
  if (ROD_DEFS.length !== ROD_COUNT) issues.push(`expected ${ROD_COUNT} rods, got ${ROD_DEFS.length}`);
  const numbers = new Set<number>();
  const colors = new Set<string>();
  for (let i = 0; i < ROD_DEFS.length; i += 1) {
    const rod = ROD_DEFS[i]!;
    if (rod.number !== i + 1) issues.push(`rod ${i} has number ${rod.number}`);
    if (numbers.has(rod.number)) issues.push(`duplicate rod number ${rod.number}`);
    numbers.add(rod.number);
    if (colors.has(rod.color)) issues.push(`duplicate rod color ${rod.color}`);
    colors.add(rod.color);
    if (rod.side !== (rod.number <= ROD_COUNT / 2 ? 'left' : 'right')) issues.push(`rod ${rod.number} on wrong rail`);
    if (Math.abs(rod.standX - PIER.cx) > pierHalfWidth(rod.standY) - 4) issues.push(`rod ${rod.number} stand is off the deck`);
    if (!onPier(rod.spotX, rod.spotY, PLAYER_RADIUS)) issues.push(`rod ${rod.number} fishing spot is not walkable`);
    if (!inWater(rod.bobberX, rod.bobberY)) issues.push(`rod ${rod.number} bobber is not over water`);
    if (rod.bobberY > VIEW_H - 8 || rod.bobberY < 60) issues.push(`rod ${rod.number} bobber is off screen`);
    for (let j = 0; j < i; j += 1) {
      const other = ROD_DEFS[j]!;
      if (Math.hypot(rod.standX - other.standX, rod.standY - other.standY) < 90) {
        issues.push(`rods ${other.number} and ${rod.number} stands are too close`);
      }
    }
  }
  if (GOOD_RODS !== 6 || EVIL_RODS !== 2) issues.push('rod mix must be 2 evil + 6 good');
  if (BITE_MIN_MS > BITE_MAX_MS) issues.push('bite window inverted');
  const nameplateTop = PLAYER_MIN_Y - HERO_SPRITE_H - NAMEPLATE_LIFT - NAMEPLATE_HALF_HEIGHT;
  if (nameplateTop <= TOP_HUD_BAND_BOTTOM + 12) issues.push('top HUD chips would cover the hero nameplate at the top boundary');
  for (const side of ['left', 'right'] as const) {
    const spawn = SPAWNS[side];
    if (!onPier(spawn.x, spawn.y, PLAYER_RADIUS)) issues.push(`${side} spawn is off the deck`);
  }
  return issues;
}

// ---------------------------------------------------------------- HUD

export function heroMap(value = 0): Record<PlayerId, number> {
  return { mario: value, luigi: value, peach: value, daisy: value, bowser: value, waluigi: value };
}

export function initialScores(): Scores {
  return heroMap(0);
}

export function hpForRoster(roster: HeroRoster): Record<PlayerId, number> {
  const hp = heroMap(0);
  hp[roster.leftHero] = MAX_HP;
  hp[roster.rightHero] = MAX_HP;
  return hp;
}

export function buildHud(score: Scores, roster: HeroRoster): HudState {
  return { timeLeftMs: 0, score: { ...score }, hp: hpForRoster(roster), maxHp: hpForRoster(roster) };
}

export function initialHud(roster: HeroRoster): HudState {
  return buildHud(initialScores(), roster);
}

// ---------------------------------------------------------------- input

export interface SideInput {
  up: boolean;
  down: boolean;
  left: boolean;
  right: boolean;
  action: boolean;
}

/** Physical `KeyboardEvent.code` bindings: P1 WASD + F, P2 arrows + Numpad 0. */
export const SIDE_KEY_CODES: Record<
  ControlSide,
  { up: readonly string[]; down: readonly string[]; left: readonly string[]; right: readonly string[]; action: readonly string[] }
> = {
  left: { up: ['KeyW'], down: ['KeyS'], left: ['KeyA'], right: ['KeyD'], action: ['KeyF'] },
  right: { up: ['ArrowUp'], down: ['ArrowDown'], left: ['ArrowLeft'], right: ['ArrowRight'], action: ['Numpad0'] },
};

/** Every physical key the game maps (and preventDefaults while active). P and Escape are engine-only. */
export const GAMEPLAY_KEY_CODES: readonly string[] = [
  ...SIDE_KEY_CODES.left.up,
  ...SIDE_KEY_CODES.left.down,
  ...SIDE_KEY_CODES.left.left,
  ...SIDE_KEY_CODES.left.right,
  ...SIDE_KEY_CODES.left.action,
  ...SIDE_KEY_CODES.right.up,
  ...SIDE_KEY_CODES.right.down,
  ...SIDE_KEY_CODES.right.left,
  ...SIDE_KEY_CODES.right.right,
  ...SIDE_KEY_CODES.right.action,
];

export const SIDE_KEY_LABELS: Record<ControlSide, { move: string; attack: string }> = {
  left: { move: 'W A S D', attack: 'F' },
  right: { move: '← ↑ ↓ →', attack: 'Num 0' },
};

export const PICK_PROMPTS: Record<ControlSide, string> = {
  left: 'F: PICK ROD!',
  right: 'Num 0: PICK ROD!',
};

export function sideInput(held: { has(code: string): boolean }, side: ControlSide): SideInput {
  const keys = SIDE_KEY_CODES[side];
  return {
    up: keys.up.some((code) => held.has(code)),
    down: keys.down.some((code) => held.has(code)),
    left: keys.left.some((code) => held.has(code)),
    right: keys.right.some((code) => held.has(code)),
    action: keys.action.some((code) => held.has(code)),
  };
}

/** Normalized 4-direction movement vector (diagonals at 1/sqrt(2)). */
export function moveVector(input: Pick<SideInput, 'up' | 'down' | 'left' | 'right'>, speed: number = PLAYER_SPEED): { vx: number; vy: number } {
  let dx = (input.right ? 1 : 0) - (input.left ? 1 : 0);
  let dy = (input.down ? 1 : 0) - (input.up ? 1 : 0);
  if (dx !== 0 && dy !== 0) {
    dx *= Math.SQRT1_2;
    dy *= Math.SQRT1_2;
  }
  const s = Number.isFinite(speed) ? Math.max(0, speed) : 0;
  return { vx: dx * s, vy: dy * s };
}

export function facingForMove(current: Facing, vx: number): Facing {
  if (vx < -1e-6) return -1;
  if (vx > 1e-6) return 1;
  return current;
}

export function heroTag(side: ControlSide): 'P1' | 'P2' {
  return side === 'left' ? 'P1' : 'P2';
}

export function sideOfHero(hero: PlayerId, roster: HeroRoster): ControlSide | null {
  const sides = getSides(roster);
  if (hero === sides.left) return 'left';
  if (hero === sides.right) return 'right';
  return null;
}

// ---------------------------------------------------------------- copy

export const INTRO_BANNER = {
  title: 'FISHING RODS!',
  rule1: 'BOTH PICK A ROD: F / NUM 0 AT A STAND',
  rule2: '15 SECONDS TO CHOOSE — THEN BOTH FISH BITE!',
  rule3: 'GOOD FISH = +1 POINT',
  rule4: 'EVIL SPIKY FISH = SPLASH! GAME OVER',
  rule5: 'LAST ANGLER STANDING WINS!',
  p1: 'P1 W A S D MOVE · F PICK',
  p2: 'P2 ARROW KEYS MOVE · NUM 0 PICK',
} as const;

export const HINT_CHIP_TEXT = 'GOOD FISH +1 · EVIL FISH = SPLASH!';
export const PICK_STATUS = 'PICK A ROD!';
/**
 * Status pill for an angler who already picked and waits for the other angler in the pick phase. Keyed by
 * the WAITING side: left (P1) -> names P2, right (P2) -> names P1. Use `waitingLabel(side)`.
 */
export const WAITING_FOR: Record<ControlSide, string> = {
  left: 'WAITING FOR P2…',
  right: 'WAITING FOR P1…',
};

/** Status pill copy for the waiting angler on `side` (left = P1 waits for P2, right = P2 waits for P1). */
export function waitingLabel(side: ControlSide): string {
  return side === 'left' ? WAITING_FOR.left : WAITING_FOR.right;
}
export const FISHING_LABEL = 'FISHING';
export const WAITING_CATCH_LABEL = 'NICE CATCH! WAITING…';
export const FLOATER_GOOD = `+${GOOD_FISH_POINTS}`;
export const FLOATER_SPLASH = 'SPLASH!';
export const FLOATER_EVIL = 'EVIL FISH!';
export const FLOATER_AUTO = 'AUTO PICK!';

export function rodsLeftText(remaining: number): string {
  const n = clamp(Math.floor(Number.isFinite(remaining) ? remaining : 0), 0, ROD_COUNT);
  return `RODS LEFT: ${n}/${ROD_COUNT}`;
}
