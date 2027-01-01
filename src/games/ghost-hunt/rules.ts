import type { ControlSide, Difficulty, HudState, PlayerId, Scores } from '../../engine/types';
import { PLAYER_IDS, getSides } from '../../engine/config';
import type { HeroRoster } from '../../engine/config';

export type Facing = 1 | -1;

// ---------------------------------------------------------------- view & arena

export const VIEW_W = 1280;
export const VIEW_H = 720;

/** Axis-aligned rectangle with top-left origin, in screen px. */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Graveyard playfield: the top strip (0..~110) is the spooky sky + haunted-house facade. */
export const SKY_H = 96;
/** Graveyard walkable region used for prop placement / validation (top edge of the stone wall). */
export const PLAY_BOUNDS: Rect = { x: 24, y: 118, w: VIEW_W - 48, h: 578 };
export const PLAYER_RADIUS = 18;
/**
 * Player feet may not go higher than this. The in-canvas top chips sit in the y <= TOP_HUD_BAND_BOTTOM
 * band; a 90 px hero (top = feet - 90), its nameplate (centre = feet - 102, top = feet - 113) and an
 * upward fish net (~139 px above the feet at full reach) need the extra headroom so they stay fully
 * readable below the chips at the top boundary.
 */
export const PLAYER_SPRITE_H = 90;
export const NAMEPLATE_LIFT = 12;
export const NAMEPLATE_HALF_HEIGHT = 11;
/** Lowest y touched by the top in-canvas chips / their borders (chips are centred at y = 26, h = 28). */
export const TOP_HUD_BAND_BOTTOM = 44;
export const PLAYER_MIN_Y = 188;
/** Player collision bounds: same x/width/bottom as PLAY_BOUNDS but a lower top edge (PLAYER_MIN_Y). */
export const PLAYER_BOUNDS: Rect = {
  x: PLAY_BOUNDS.x,
  y: PLAYER_MIN_Y - PLAYER_RADIUS,
  w: PLAY_BOUNDS.w,
  h: PLAY_BOUNDS.y + PLAY_BOUNDS.h - (PLAYER_MIN_Y - PLAYER_RADIUS),
};
/** Ghost drift area: slightly inset from the fence so ghosts never leave the lit graveyard. */
export const GHOST_BOUNDS: Rect = { x: 28, y: 122, w: VIEW_W - 56, h: 570 };

export const PLAYER_SPEED = 220;
export const GHOST_RADIUS = 16;
export const MAX_HP = 5;

/** Solid graveyard props (feet/base footprints). Ghosts are spooky and drift straight through them. */
export const OBSTACLES: readonly Rect[] = [
  // The two upper-side tombstones sit low enough that their tall sprites (104 px above the base) start
  // below PLAYER_MIN_Y, so a hero standing at the top boundary is never drawn hidden behind them.
  { x: 116, y: 262, w: 56, h: 34 }, // tombstone, upper-left
  { x: 1108, y: 262, w: 56, h: 34 }, // tombstone, upper-right
  { x: 612, y: 168, w: 56, h: 34 }, // tombstone, top-centre
  { x: 106, y: 512, w: 34, h: 34 }, // dead tree, bottom-left
  { x: 1140, y: 512, w: 34, h: 34 }, // dead tree, bottom-right
  { x: 378, y: 624, w: 56, h: 34 }, // tombstone, bottom-left
  { x: 846, y: 624, w: 56, h: 34 }, // tombstone, bottom-right
];

/** Start spots (feet) near the middle of the graveyard; the wide centre stays open for chases. */
export const SPAWNS: Record<ControlSide, { x: number; y: number }> = {
  left: { x: 430, y: 430 },
  right: { x: 850, y: 430 },
};

/** Initial flashlight aims: P1 sweeps right, P2 sweeps left. */
export const SPAWN_AIM: Record<ControlSide, AimDir> = { left: 'right', right: 'left' };

export function playerSpawn(side: ControlSide): { x: number; y: number } {
  return { ...SPAWNS[side] };
}

// ---------------------------------------------------------------- difficulty & duration

/** Round lengths Ghost Hunt accepts (1, 2 or 4 minutes); engine offers only these via `roundLengthOptions`. */
export type GhostDurationSec = 60 | 120 | 240;
export const GHOST_DURATION_OPTIONS: readonly GhostDurationSec[] = [60, 120, 240];
export const DEFAULT_GHOST_DURATION: GhostDurationSec = 120;

/** Falls back to 2 minutes when the engine hands over a duration outside Ghost Hunt's options. */
export function resolveGhostDuration(value: unknown): GhostDurationSec {
  return value === 60 || value === 120 || value === 240 ? value : DEFAULT_GHOST_DURATION;
}

/** Difficulty -> flashlight cone width (full angle, degrees). Strictly narrower as difficulty rises. */
export const BEAM_ANGLE_DEG: Record<Difficulty, number> = { easy: 90, normal: 66, hard: 44 };
/** Difficulty -> ghost top speed (px/s) while lit. Strictly faster as difficulty rises. */
export const GHOST_MAX_SPEED: Record<Difficulty, number> = { easy: 105, normal: 130, hard: 160 };
/** Unlit (hidden) ghosts drift slowly at this speed on every difficulty. */
export const GHOST_SLOW_SPEED = 40;
/** Time a ghost needs to swing from slow to hard-mode top speed (or back) at GHOST_SPEED_RATE. */
export const GHOST_ACCEL_MS = 220;
/** Linear speed change rate (px/s per second): hard max - slow covered in GHOST_ACCEL_MS. */
export const GHOST_SPEED_RATE = (GHOST_MAX_SPEED.hard - GHOST_SLOW_SPEED) / (GHOST_ACCEL_MS / 1000);

/** Flashlight reach in px (constant across difficulties). */
export const BEAM_RANGE = 360;
/** Beam origin offsets from the hero's feet so the cone leaves the chest / torch head. */
export const BEAM_ORIGIN_FORWARD = 18;
export const BEAM_ORIGIN_LIFT = 34;
/** Ghosts are aimed at their body centre, this far above their ground point. */
export const GHOST_BODY_LIFT = 22;

export const GHOST_COUNT = 5;
export const GHOST_COLORS = ['white', 'cyan', 'lilac'] as const;
export type GhostColor = (typeof GHOST_COLORS)[number];
export const GHOST_POINTS = 10;
/**
 * Fish-net catching: a hero must stay in continuous net contact (hero feet to ghost ground point, centre
 * to centre) for NET_HOLD_MS to catch. Leaving the radius resets that hero's progress to 0 (no partial
 * credit). Net contact never requires flashlight light (beam-lit, close-revealed, snared or hidden alike).
 */
export const NET_RADIUS = 46;
/** Continuous net-hold time to catch a ghost: 594 ms (66% of the original 900 ms). */
export const NET_HOLD_MS = 594;
/**
 * Close-range reveal: an unlit ghost within this centre distance of any hero is clearly visible ("close
 * revealed") so a ghost slipping just outside the flashlight beam does not vanish while being netted.
 * Purely a visibility rule — close proximity is NOT "under light": it does not speed the ghost up.
 */
export const CLOSE_REVEAL_RADIUS = 80;
/**
 * Snared damping: a ghost currently tied to a net (in contact or with net-hold progress) that is ALSO
 * beam-lit flees at ghostMaxSpeed x NETTED_SPEED_FACTOR (EASY 63, NORMAL 78, HARD 96 px/s) instead of its
 * full top speed (105/130/160), so it cannot instantly zip out of the net. Unlit ghosts stay at 40 px/s.
 */
export const NETTED_SPEED_FACTOR = 0.6;
/** Delay before a caught ghost is replaced by a fresh hidden one. */
export const RESPAWN_MS = 1400;
/** Minimum distance from both players when a ghost spawns. */
export const SPAWN_MIN_PLAYER_DIST = 180;
/** Preferred spacing between coexisting ghosts. */
export const SPAWN_MIN_GHOST_DIST = 96;
/** Ghosts steer away from walls this close to the arena edge so they rarely get cornered. */
export const FLEE_WALL_MARGIN = 78;

export const INTRO_MS = 1500;
/** Short "TIME'S UP!" beat after the hunt clock hits 0 before the results screen. */
export const TIME_UP_MS = 800;
export const FINISH_REASON = "Time's up";

/** Night darkness overlay alpha (0..1); the beams and player auras cut through it. */
export const DARK_ALPHA = 0.82;
/** Hidden (unlit) ghost body alpha — faint, with periodic eye glints so searching matters. */
export const HIDDEN_ALPHA = 0.12;

export const GHOST_LABELS: Record<Difficulty, string> = { easy: 'EASY', normal: 'NORMAL', hard: 'HARD' };
export const BEAM_LABELS: Record<Difficulty, string> = { easy: 'WIDE BEAM', normal: 'MEDIUM BEAM', hard: 'NARROW BEAM' };

// ---------------------------------------------------------------- geometry helpers

export function clamp(v: number, lo: number, hi: number): number {
  if (!Number.isFinite(v)) return lo;
  return v < lo ? lo : v > hi ? hi : v;
}

function safeCount(v: unknown): number {
  return typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.floor(v)) : 0;
}

function unitRand(rand: () => number): number {
  const raw = rand();
  return Number.isFinite(raw) ? Math.min(Math.max(raw, 0), 0.999999) : 0;
}

export function rectsOverlap(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

/** True when a circle of `radius` centred on (x, y) is inside the bounds and clear of every obstacle. */
export function positionFree(
  x: number,
  y: number,
  radius: number,
  obstacles: readonly Rect[] = OBSTACLES,
  bounds: Rect = PLAY_BOUNDS,
): boolean {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
  if (x - radius < bounds.x || x + radius > bounds.x + bounds.w) return false;
  if (y - radius < bounds.y || y + radius > bounds.y + bounds.h) return false;
  for (const rect of obstacles) {
    if (x + radius > rect.x && x - radius < rect.x + rect.w && y + radius > rect.y && y - radius < rect.y + rect.h) return false;
  }
  return true;
}

/** Moves a circle by (dx, dy): axis-separated sliding against obstacle rects, clamped to bounds. */
export function moveWithCollision(
  fromX: number,
  fromY: number,
  dx: number,
  dy: number,
  radius: number,
  obstacles: readonly Rect[] = OBSTACLES,
  bounds: Rect = PLAY_BOUNDS,
): { x: number; y: number } {
  const minX = bounds.x + radius;
  const maxX = bounds.x + bounds.w - radius;
  const minY = bounds.y + radius;
  const maxY = bounds.y + bounds.h - radius;
  let x = clamp(Number.isFinite(fromX) ? fromX : minX, minX, maxX);
  const startY = clamp(Number.isFinite(fromY) ? fromY : minY, minY, maxY);
  const stepX = Number.isFinite(dx) ? dx : 0;
  const stepY = Number.isFinite(dy) ? dy : 0;

  let nx = clamp(x + stepX, minX, maxX);
  for (const rect of obstacles) {
    const left = rect.x - radius;
    const right = rect.x + rect.w + radius;
    const top = rect.y - radius;
    const bottom = rect.y + rect.h + radius;
    if (nx > left && nx < right && startY > top && startY < bottom) {
      nx = stepX > 0 ? left : stepX < 0 ? right : x <= (left + right) / 2 ? left : right;
      nx = clamp(nx, minX, maxX);
    }
  }
  x = nx;

  let ny = clamp(startY + stepY, minY, maxY);
  for (const rect of obstacles) {
    const left = rect.x - radius;
    const right = rect.x + rect.w + radius;
    const top = rect.y - radius;
    const bottom = rect.y + rect.h + radius;
    if (x > left && x < right && ny > top && ny < bottom) {
      ny = stepY > 0 ? top : stepY < 0 ? bottom : startY <= (top + bottom) / 2 ? top : bottom;
      ny = clamp(ny, minY, maxY);
    }
  }
  return { x, y: ny };
}

/** Nearest walkable point for a circle: (x, y) unchanged when free, otherwise nudged out in rings. */
export function nudgeToWalkable(
  x: number,
  y: number,
  radius: number,
  obstacles: readonly Rect[] = OBSTACLES,
  bounds: Rect = PLAY_BOUNDS,
): { x: number; y: number } {
  const minX = bounds.x + radius;
  const maxX = bounds.x + bounds.w - radius;
  const minY = bounds.y + radius;
  const maxY = bounds.y + bounds.h - radius;
  const cx = clamp(Number.isFinite(x) ? x : (bounds.x + bounds.w) / 2, minX, maxX);
  const cy = clamp(Number.isFinite(y) ? y : (bounds.y + bounds.h) / 2, minY, maxY);
  if (positionFree(cx, cy, radius, obstacles, bounds)) return { x: cx, y: cy };
  for (let ring = 1; ring <= 28; ring += 1) {
    for (let i = 0; i < 12; i += 1) {
      const a = (i / 12) * Math.PI * 2;
      const tx = cx + Math.cos(a) * ring * 8;
      const ty = cy + Math.sin(a) * ring * 8;
      if (positionFree(tx, ty, radius, obstacles, bounds)) return { x: tx, y: ty };
    }
  }
  return { x: cx, y: cy };
}

/** Human-readable arena problems; empty array means the fixed graveyard layout is valid. */
export function validateArena(): string[] {
  const issues: string[] = [];
  for (let i = 0; i < OBSTACLES.length; i += 1) {
    const a = OBSTACLES[i]!;
    if (a.x < PLAY_BOUNDS.x || a.y < PLAY_BOUNDS.y || a.x + a.w > PLAY_BOUNDS.x + PLAY_BOUNDS.w || a.y + a.h > PLAY_BOUNDS.y + PLAY_BOUNDS.h) {
      issues.push(`obstacle ${i} outside play bounds`);
    }
    for (let j = i + 1; j < OBSTACLES.length; j += 1) {
      if (rectsOverlap(a, OBSTACLES[j]!)) issues.push(`obstacles ${i} and ${j} overlap`);
    }
  }
  if (PLAYER_BOUNDS.x !== PLAY_BOUNDS.x || PLAYER_BOUNDS.w !== PLAY_BOUNDS.w || PLAYER_BOUNDS.y + PLAYER_BOUNDS.h !== PLAY_BOUNDS.y + PLAY_BOUNDS.h) {
    issues.push('player bounds do not share the arena sides/bottom');
  }
  if (PLAYER_BOUNDS.y !== PLAYER_MIN_Y - PLAYER_RADIUS) issues.push('player bounds top does not match PLAYER_MIN_Y');
  const nameplateTop = PLAYER_MIN_Y - PLAYER_SPRITE_H - NAMEPLATE_LIFT - NAMEPLATE_HALF_HEIGHT;
  if (nameplateTop <= TOP_HUD_BAND_BOTTOM) issues.push('top HUD chips would cover the hero nameplate at the top boundary');
  for (const side of ['left', 'right'] as const) {
    const spawn = SPAWNS[side];
    if (!positionFree(spawn.x, spawn.y, PLAYER_RADIUS)) issues.push(`${side} spawn is blocked`);
    if (spawn.y - PLAYER_RADIUS < PLAYER_BOUNDS.y) issues.push(`${side} spawn is above the player top boundary`);
    if (!positionFree(spawn.x, spawn.y, NET_RADIUS + 12)) issues.push(`${side} spawn is cramped`);
    for (const rect of OBSTACLES) {
      const nx = clamp(spawn.x, rect.x, rect.x + rect.w);
      const ny = clamp(spawn.y, rect.y, rect.y + rect.h);
      if (Math.hypot(spawn.x - nx, spawn.y - ny) < PLAYER_RADIUS + 36) issues.push(`${side} spawn too close to an obstacle`);
    }
  }
  // The middle of the courtyard must stay open for chases.
  for (const p of [
    { x: 640, y: 360 },
    { x: 640, y: 430 },
    { x: 520, y: 300 },
    { x: 760, y: 300 },
  ]) {
    if (!positionFree(p.x, p.y, PLAYER_RADIUS + 20)) issues.push(`centre point (${p.x},${p.y}) is blocked`);
  }
  // Enough ghost spawn candidates (>=180 px from both spawns) must exist.
  let candidates = 0;
  for (let y = GHOST_BOUNDS.y + 24; y <= GHOST_BOUNDS.y + GHOST_BOUNDS.h - 24; y += 40) {
    for (let x = GHOST_BOUNDS.x + 24; x <= GHOST_BOUNDS.x + GHOST_BOUNDS.w - 24; x += 40) {
      if (SPAWNS.left && SPAWNS.right && Math.hypot(x - SPAWNS.left.x, y - SPAWNS.left.y) >= SPAWN_MIN_PLAYER_DIST && Math.hypot(x - SPAWNS.right.x, y - SPAWNS.right.y) >= SPAWN_MIN_PLAYER_DIST) {
        candidates += 1;
      }
    }
  }
  if (candidates < 40) issues.push(`only ${candidates} ghost spawn candidates`);
  return issues;
}

// ---------------------------------------------------------------- aim & movement

export type AimDir = 'up' | 'up-right' | 'right' | 'down-right' | 'down' | 'down-left' | 'left' | 'up-left';
export const AIM_DIRS: readonly AimDir[] = ['up', 'up-right', 'right', 'down-right', 'down', 'down-left', 'left', 'up-left'];

const DIAG = Math.SQRT1_2;
/** Unit aim vector per direction (screen coordinates: x right, y down). */
export const AIM_VECTORS: Record<AimDir, { x: number; y: number }> = {
  up: { x: 0, y: -1 },
  'up-right': { x: DIAG, y: -DIAG },
  right: { x: 1, y: 0 },
  'down-right': { x: DIAG, y: DIAG },
  down: { x: 0, y: 1 },
  'down-left': { x: -DIAG, y: DIAG },
  left: { x: -1, y: 0 },
  'up-left': { x: -DIAG, y: -DIAG },
};

export function isAimDir(value: unknown): value is AimDir {
  return typeof value === 'string' && (AIM_DIRS as readonly string[]).includes(value);
}

export function aimVector(dir: AimDir): { x: number; y: number } {
  const v = AIM_VECTORS[dir] ?? AIM_VECTORS.right;
  return { x: v.x, y: v.y };
}

/** Aim angle in radians (0 = right, PI/2 = down, -PI/2 = up) for a direction or vector. */
export function aimAngleRad(dir: AimDir): number {
  const v = AIM_VECTORS[dir] ?? AIM_VECTORS.right;
  return Math.atan2(v.y, v.x);
}

export function degToRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function radToDeg(rad: number): number {
  return (rad * 180) / Math.PI;
}

/** Raw held direction (-1..1) from the 4 movement keys. */
export function inputDirection(input: Pick<SideInput, 'up' | 'down' | 'left' | 'right'>): { x: number; y: number } {
  return {
    x: (input.right ? 1 : 0) - (input.left ? 1 : 0),
    y: (input.down ? 1 : 0) - (input.up ? 1 : 0),
  };
}

/** 8-direction aim from the held movement keys, or null when no direction key is held (keep last aim). */
export function aimFromInput(input: Pick<SideInput, 'up' | 'down' | 'left' | 'right'>): AimDir | null {
  const { x, y } = inputDirection(input);
  if (x === 0 && y === 0) return null;
  const h = x > 0 ? 'right' : x < 0 ? 'left' : '';
  const v = y > 0 ? 'down' : y < 0 ? 'up' : '';
  if (h && v) return `${v}-${h}` as AimDir;
  return (h || v) as AimDir;
}

/** 4-dir movement with normalized diagonals: unit direction × speed (px/s). */
export function moveVector(input: Pick<SideInput, 'up' | 'down' | 'left' | 'right'>, speed: number = PLAYER_SPEED): { vx: number; vy: number } {
  const { x, y } = inputDirection(input);
  if (x === 0 && y === 0) return { vx: 0, vy: 0 };
  const k = x !== 0 && y !== 0 ? DIAG : 1;
  return { vx: x * speed * k, vy: y * speed * k };
}

/** Body sprite facing: horizontal aims flip left/right, vertical aims keep the last horizontal facing. */
export function facingForAim(current: Facing, dir: AimDir): Facing {
  const v = AIM_VECTORS[dir] ?? AIM_VECTORS.right;
  if (v.x > 0) return 1;
  if (v.x < 0) return -1;
  return current;
}

// ---------------------------------------------------------------- flashlight beam

const EPS_DIST = 1e-6;
const EPS_ANGLE = 1e-6;

/** Wraps an angle in radians into (-PI, PI]. */
export function normalizeAngle(rad: number): number {
  if (!Number.isFinite(rad)) return 0;
  let a = rad % (2 * Math.PI);
  if (a > Math.PI) a -= 2 * Math.PI;
  if (a <= -Math.PI) a += 2 * Math.PI;
  return a;
}

/** Smallest absolute difference between two angles, 0..PI. */
export function angleDiff(a: number, b: number): number {
  return Math.abs(normalizeAngle(a - b));
}

/** Where the flashlight cone leaves the hero: forward of the feet and lifted to chest height. */
export function beamOrigin(x: number, y: number, dir: AimDir): { x: number; y: number } {
  const v = AIM_VECTORS[dir] ?? AIM_VECTORS.right;
  return { x: x + v.x * BEAM_ORIGIN_FORWARD, y: y - BEAM_ORIGIN_LIFT + v.y * BEAM_ORIGIN_FORWARD };
}

/** Point on a ghost tested against beams: its body centre above the ground point. */
export function ghostAimPoint(x: number, y: number): { x: number; y: number } {
  return { x, y: y - GHOST_BODY_LIFT };
}

/**
 * Point-in-cone test for a flashlight: within `range` (inclusive) of (ox, oy) and within ±angle/2 of
 * `aimAngleRad` (inclusive; exact angular boundary counts as inside). The point at the origin is inside.
 */
export function isPointInBeam(
  px: number,
  py: number,
  ox: number,
  oy: number,
  aimAngle: number,
  beamAngleDeg: number,
  range: number = BEAM_RANGE,
): boolean {
  if (![px, py, ox, oy, aimAngle, beamAngleDeg, range].every(Number.isFinite)) return false;
  if (beamAngleDeg <= 0 || range < 0) return false;
  const dx = px - ox;
  const dy = py - oy;
  const dist = Math.hypot(dx, dy);
  if (dist > range + EPS_DIST) return false;
  if (dist <= EPS_DIST) return true;
  const diff = angleDiff(Math.atan2(dy, dx), aimAngle);
  return diff <= degToRad(beamAngleDeg) / 2 + EPS_ANGLE;
}

/** True when a ghost at ground point (gx, gy) is inside a player's flashlight cone. */
export function isGhostInBeam(
  gx: number,
  gy: number,
  player: { x: number; y: number; aimDir: AimDir },
  beamAngleDeg: number,
  range: number = BEAM_RANGE,
): boolean {
  const origin = beamOrigin(player.x, player.y, player.aimDir);
  const target = ghostAimPoint(gx, gy);
  return isPointInBeam(target.x, target.y, origin.x, origin.y, aimAngleRad(player.aimDir), beamAngleDeg, range);
}

// ---------------------------------------------------------------- close-range reveal, netting & visibility

export interface Point {
  x: number;
  y: number;
}

/** True when any player is within `radius` (inclusive, default CLOSE_REVEAL_RADIUS = 80 px) of (gx, gy). */
export function isGhostCloseRevealed(gx: number, gy: number, players: readonly Point[], radius: number = CLOSE_REVEAL_RADIUS): boolean {
  if (!Number.isFinite(gx) || !Number.isFinite(gy)) return false;
  const limit = Number.isFinite(radius) ? Math.max(0, radius) : 0;
  for (const p of players) {
    if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
    if (Math.hypot(p.x - gx, p.y - gy) <= limit + EPS_DIST) return true;
  }
  return false;
}

/** A ghost is tied to a net while any side is in contact or any side's hold timer is still above 0. */
export function isGhostNetted(netContact: readonly ControlSide[] | undefined, netProgress: Partial<NetProgress> | undefined): boolean {
  if (Array.isArray(netContact) && netContact.length > 0) return true;
  const left = Number.isFinite(netProgress?.left) ? Number(netProgress?.left) : 0;
  const right = Number.isFinite(netProgress?.right) ? Number(netProgress?.right) : 0;
  return left > 0 || right > 0;
}

/** Visual/debug reveal state: `lit` = beam-lit, `close` = revealed without a beam (close or netted), `hidden`. */
export type GhostState = 'hidden' | 'close' | 'lit';

export interface GhostVisibility {
  beamLit: boolean;
  closeRevealed: boolean;
  netted: boolean;
  visible: boolean;
  state: GhostState;
}

/**
 * Reveal rules for a living ghost:
 * - beam-lit by any hero -> `lit` (visible, scared + fleeing);
 * - otherwise close-revealed (within CLOSE_REVEAL_RADIUS of any hero) or netted (tied to a net) ->
 *   `close` (clearly visible, full alpha, spotted glow; slow wander unless beam-lit);
 * - otherwise -> `hidden` (faint alpha 0.12 + periodic glints, slow wander).
 * Netting/catching never requires beam light: visibility is purely for feedback.
 */
export function ghostVisibility(
  gx: number,
  gy: number,
  players: readonly Point[],
  beamLit: boolean,
  netted = false,
  radius: number = CLOSE_REVEAL_RADIUS,
): GhostVisibility {
  const lit = Boolean(beamLit);
  const snared = Boolean(netted);
  const close = isGhostCloseRevealed(gx, gy, players, radius);
  const visible = lit || close || snared;
  return { beamLit: lit, closeRevealed: close, netted: snared, visible, state: lit ? 'lit' : visible ? 'close' : 'hidden' };
}

/** Beam-lit + snared top speed per difficulty: GHOST_MAX_SPEED x NETTED_SPEED_FACTOR (63 / 78 / 96). */
export const GHOST_NETTED_SPEED: Record<Difficulty, number> = {
  easy: GHOST_MAX_SPEED.easy * NETTED_SPEED_FACTOR,
  normal: GHOST_MAX_SPEED.normal * NETTED_SPEED_FACTOR,
  hard: GHOST_MAX_SPEED.hard * NETTED_SPEED_FACTOR,
};

export interface GhostSpeedOpts {
  /** Covered by at least one hero's flashlight cone this frame. */
  beamLit: boolean;
  /** Tied to a net (contact or hold progress active) this frame. */
  netted?: boolean;
}

/**
 * Ghost target speed:
 * - not beam-lit (hidden, close-revealed, or netted in the dark): GHOST_SLOW_SPEED (40 px/s);
 * - beam-lit and not netted: difficulty top speed (105 / 130 / 160);
 * - beam-lit and netted: top speed x NETTED_SPEED_FACTOR (63 / 78 / 96).
 * Close proximity never counts as light; only a flashlight beam triggers fleeing.
 */
export function ghostSpeedTarget(difficulty: Difficulty, opts: GhostSpeedOpts): number {
  if (!opts?.beamLit) return GHOST_SLOW_SPEED;
  const top = GHOST_MAX_SPEED[difficulty] ?? GHOST_MAX_SPEED.normal;
  return opts.netted ? top * NETTED_SPEED_FACTOR : top;
}

/** Legacy helper: target speed for a lit/unlit un-netted ghost (slow while unlit, max while lit). */
export function ghostTargetSpeed(difficulty: Difficulty, lit: boolean): number {
  return ghostSpeedTarget(difficulty, { beamLit: lit, netted: false });
}

/** Moves the ghost's scalar speed toward `target` at GHOST_SPEED_RATE (clamped, never overshoots). */
export function approachSpeed(current: number, target: number, dtMs: number): number {
  const cur = Number.isFinite(current) ? Math.max(0, current) : 0;
  const goal = Number.isFinite(target) ? Math.max(0, target) : 0;
  const dt = Number.isFinite(dtMs) ? Math.max(0, dtMs) : 0;
  const maxDelta = GHOST_SPEED_RATE * (dt / 1000);
  const diff = goal - cur;
  if (Math.abs(diff) <= maxDelta) return goal;
  return cur + Math.sign(diff) * maxDelta;
}

/**
 * Flee heading for a lit ghost: directly away from the nearest lit-by player (with a small push from any
 * other chaser). Near an arena edge, any outward component is removed so the ghost slides along the fence
 * instead of hugging the wall; if that leaves no sideways push, it picks a deterministic side. Always a
 * unit vector, so a cornered ghost keeps moving and stays catchable but never buries itself in a corner.
 */
export function fleeDirection(
  gx: number,
  gy: number,
  chasers: readonly Point[],
  bounds: Rect = GHOST_BOUNDS,
  margin: number = FLEE_WALL_MARGIN,
): { x: number; y: number } {
  let ax = 0;
  let ay = 0;
  let nearest: Point | null = null;
  let nearestDist = Infinity;
  for (const c of chasers) {
    if (!Number.isFinite(c.x) || !Number.isFinite(c.y)) continue;
    const d = Math.hypot(gx - c.x, gy - c.y);
    if (d < nearestDist) {
      nearestDist = d;
      nearest = c;
    }
  }
  if (nearest) {
    const dx = gx - nearest.x;
    const dy = gy - nearest.y;
    if (nearestDist > 1e-6) {
      ax += dx / nearestDist;
      ay += dy / nearestDist;
    }
    for (const c of chasers) {
      if (c === nearest) continue;
      const ex = gx - c.x;
      const ey = gy - c.y;
      const d = Math.hypot(ex, ey);
      if (d > 1e-6) {
        const w = 0.35 * (nearestDist + 1) / (d + 1);
        ax += (ex / d) * w;
        ay += (ey / d) * w;
      }
    }
  }
  // Deterministic escape heading when the ghost sits exactly on its chaser (or has none).
  if (Math.hypot(ax, ay) < 1e-6) {
    const side = Math.sin(gx * 0.031 + gy * 0.017) >= 0 ? 1 : -1;
    ax = side * DIAG;
    ay = -DIAG;
  }
  const baseLen = Math.hypot(ax, ay) || 1;
  let dx = ax / baseLen;
  let dy = ay / baseLen;
  const gxAbs = Number.isFinite(gx) ? gx : (bounds.x + bounds.x + bounds.w) / 2;
  const gyAbs = Number.isFinite(gy) ? gy : (bounds.y + bounds.y + bounds.h) / 2;
  if (margin > 0) {
    const side = Math.sin(gxAbs * 0.031 + gyAbs * 0.017) >= 0 ? 1 : -1;
    const nearLeft = gxAbs < bounds.x + margin;
    const nearRight = gxAbs > bounds.x + bounds.w - margin;
    const nearTop = gyAbs < bounds.y + margin;
    const nearBottom = gyAbs > bounds.y + bounds.h - margin;
    if ((nearLeft && dx < 0) || (nearRight && dx > 0)) {
      dx = 0;
      if (Math.abs(dy) < 0.25) dy = side;
    }
    if ((nearTop && dy < 0) || (nearBottom && dy > 0)) {
      dy = 0;
      if (Math.abs(dx) < 0.25) dx = side;
    }
  }
  let len = Math.hypot(dx, dy);
  if (len < 1e-6) {
    // Degenerate: steer toward the arena centre.
    dx = bounds.x + bounds.w / 2 - gxAbs;
    dy = bounds.y + bounds.h / 2 - gyAbs;
    len = Math.hypot(dx, dy);
    if (len < 1e-6) return { x: 1, y: 0 };
  }
  return { x: dx / len, y: dy / len };
}

/** Drift heading for an unlit ghost from its current wander angle (radians). */
export function wanderDirection(angle: number): { x: number; y: number } {
  const a = Number.isFinite(angle) ? angle : 0;
  return { x: Math.cos(a), y: Math.sin(a) };
}

/** Integrates a ghost by its velocity inside `bounds`, reflecting off the fences (stays inside). */
export function stepGhostPosition(
  x: number,
  y: number,
  vx: number,
  vy: number,
  dtMs: number,
  radius: number = GHOST_RADIUS,
  bounds: Rect = GHOST_BOUNDS,
): { x: number; y: number; vx: number; vy: number } {
  const dt = Number.isFinite(dtMs) ? Math.max(0, dtMs) / 1000 : 0;
  const minX = bounds.x + radius;
  const maxX = bounds.x + bounds.w - radius;
  const minY = bounds.y + radius;
  const maxY = bounds.y + bounds.h - radius;
  let nx = (Number.isFinite(x) ? x : (minX + maxX) / 2) + (Number.isFinite(vx) ? vx : 0) * dt;
  let ny = (Number.isFinite(y) ? y : (minY + maxY) / 2) + (Number.isFinite(vy) ? vy : 0) * dt;
  let nvx = Number.isFinite(vx) ? vx : 0;
  let nvy = Number.isFinite(vy) ? vy : 0;
  if (nx < minX) {
    nx = minX + (minX - nx);
    nvx = Math.abs(nvx);
  } else if (nx > maxX) {
    nx = maxX - (nx - maxX);
    nvx = -Math.abs(nvx);
  }
  if (ny < minY) {
    ny = minY + (minY - ny);
    nvy = Math.abs(nvy);
  } else if (ny > maxY) {
    ny = maxY - (ny - maxY);
    nvy = -Math.abs(nvy);
  }
  return { x: clamp(nx, minX, maxX), y: clamp(ny, minY, maxY), vx: nvx, vy: nvy };
}

// ---------------------------------------------------------------- net contact, catching, scoring, respawn

export type NetProgress = { left: number; right: number };

export function noNetProgress(): NetProgress {
  return { left: 0, right: 0 };
}

/** Active sides whose hero is inside net contact range of a ghost at (gx, gy), in left, right order. */
export function netContactSides(
  gx: number,
  gy: number,
  players: readonly { side: ControlSide; x: number; y: number }[],
  radius: number = NET_RADIUS,
): ControlSide[] {
  if (!Number.isFinite(gx) || !Number.isFinite(gy)) return [];
  const limit = Number.isFinite(radius) ? Math.max(0, radius) : 0;
  const sides: ControlSide[] = [];
  for (const side of ['left', 'right'] as const) {
    const p = players.find((pl) => pl.side === side);
    if (!p) continue;
    if (Math.hypot(p.x - gx, p.y - gy) <= limit + EPS_DIST) sides.push(side);
  }
  return sides;
}

/** One hero's net-hold timer: builds while in contact (dt-based, clamped to holdMs), resets to 0 when contact breaks. */
export function advanceNetHold(progressMs: number, inContact: boolean, dtMs: number, holdMs: number = NET_HOLD_MS): number {
  if (!inContact) return 0;
  const cur = Number.isFinite(progressMs) ? clamp(progressMs, 0, holdMs) : 0;
  const dt = Number.isFinite(dtMs) ? Math.max(0, dtMs) : 0;
  const hold = Number.isFinite(holdMs) ? Math.max(0, holdMs) : 0;
  return Math.min(hold, cur + dt);
}

/** 0..1 fraction of the net-hold timer completed (for the progress ring / bar). */
export function netHoldFraction(progressMs: number, holdMs: number = NET_HOLD_MS): number {
  const hold = Number.isFinite(holdMs) ? Math.max(0, holdMs) : 0;
  if (hold <= 0) return 1;
  const cur = Number.isFinite(progressMs) ? Math.max(0, progressMs) : 0;
  return clamp(cur / hold, 0, 1);
}

/** Side currently making the most net progress on a ghost (ties -> left/P1), or null when nobody is netting. */
export function nettingSide(progress: NetProgress): ControlSide | null {
  if (progress.left <= 0 && progress.right <= 0) return null;
  return progress.right > progress.left ? 'right' : 'left';
}

/** Closest player within `radius` of a ghost (ties -> left/P1); used for catch tie-breaks and debug helpers. */
export function closestPlayerInRange<T extends { side: ControlSide; x: number; y: number }>(
  gx: number,
  gy: number,
  players: readonly T[],
  radius: number = NET_RADIUS,
): T | null {
  if (!Number.isFinite(gx) || !Number.isFinite(gy)) return null;
  let best: T | null = null;
  let bestDist = Infinity;
  for (const p of players) {
    const d = Math.hypot(p.x - gx, p.y - gy);
    if (d > radius + EPS_DIST) continue;
    if (d < bestDist - EPS_DIST) {
      best = p;
      bestDist = d;
    } else if (Math.abs(d - bestDist) <= EPS_DIST && best && p.side === 'left' && best.side !== 'left') {
      best = p;
      bestDist = d;
    }
  }
  return best;
}

export interface NetStepPlayer {
  side: ControlSide;
  x: number;
  y: number;
}

export interface NetStepResult {
  /** Fresh per-side hold timers after this step (sides out of contact are 0). */
  progress: NetProgress;
  /** Sides that are in net contact right now (left, right order). */
  contact: ControlSide[];
  /** Side that completed the hold this step, or null. */
  caughtBy: ControlSide | null;
  /** Sides that reached the full hold this step (both when they tie). */
  completing: ControlSide[];
  /** Hold timer of `caughtBy` is kept at holdMs; the other side's is cleared after a catch. */
  holdMs: number;
}

/**
 * Advances the fish-net hold on one ghost by `dtMs`:
 * - each side in contact builds its own timer by dt (clamped to holdMs), a side out of contact resets to 0;
 * - the first side to reach holdMs catches the ghost; if both reach it in the same step the closer hero
 *   wins (equal distance -> left/P1);
 * - after a catch the other side's progress is cleared so nothing carries over to the respawned ghost.
 */
export function stepNetHold(
  progress: NetProgress,
  gx: number,
  gy: number,
  players: readonly NetStepPlayer[],
  dtMs: number,
  opts: { radius?: number; holdMs?: number } = {},
): NetStepResult {
  const radius = opts.radius ?? NET_RADIUS;
  const holdMs = Number.isFinite(opts.holdMs) ? Math.max(0, opts.holdMs ?? NET_HOLD_MS) : NET_HOLD_MS;
  const contact = netContactSides(gx, gy, players, radius);
  const next: NetProgress = {
    left: advanceNetHold(progress?.left ?? 0, contact.includes('left'), dtMs, holdMs),
    right: advanceNetHold(progress?.right ?? 0, contact.includes('right'), dtMs, holdMs),
  };
  const completing: ControlSide[] = [];
  if (contact.includes('left') && next.left >= holdMs) completing.push('left');
  if (contact.includes('right') && next.right >= holdMs) completing.push('right');
  let caughtBy: ControlSide | null = null;
  if (completing.length === 1) caughtBy = completing[0]!;
  else if (completing.length > 1) {
    const left = players.find((p) => p.side === 'left');
    const right = players.find((p) => p.side === 'right');
    if (left && right) {
      const dl = Math.hypot(left.x - gx, left.y - gy);
      const dr = Math.hypot(right.x - gx, right.y - gy);
      caughtBy = dr < dl - EPS_DIST ? 'right' : 'left';
    } else caughtBy = completing.includes('left') ? 'left' : 'right';
  }
  if (caughtBy) {
    next.left = caughtBy === 'left' ? holdMs : 0;
    next.right = caughtBy === 'right' ? holdMs : 0;
  }
  return { progress: next, contact, caughtBy, completing, holdMs };
}

export function heroMap(value = 0): Record<PlayerId, number> {
  const map = {} as Record<PlayerId, number>;
  for (const id of PLAYER_IDS) map[id] = value;
  return map;
}

export function initialScores(): Scores {
  return heroMap(0);
}

/** Catch reward: +10 for the catcher. Returns a new score map; unknown heroes are ignored. */
export function applyCatch(score: Scores, catcher: PlayerId, points: number = GHOST_POINTS): Scores {
  const next: Scores = { ...score };
  if (PLAYER_IDS.includes(catcher)) next[catcher] = safeCount(next[catcher]) + safeCount(points);
  return next;
}

/** Winner by catches/points; equal points are a draw. Inactive/unknown heroes never win. */
export function winnerByPoints(score: Scores, leftHero: PlayerId, rightHero: PlayerId): PlayerId | 'draw' {
  const left = safeCount(score[leftHero]);
  const right = safeCount(score[rightHero]);
  if (left === right) return 'draw';
  return left > right ? leftHero : rightHero;
}

/** Advances a respawn countdown; `ready` is true once it reaches 0. */
export function tickRespawn(respawnMs: number, dtMs: number): { respawnMs: number; ready: boolean } {
  const cur = Number.isFinite(respawnMs) ? Math.max(0, respawnMs) : 0;
  const dt = Number.isFinite(dtMs) ? Math.max(0, dtMs) : 0;
  const next = Math.max(0, cur - dt);
  return { respawnMs: next, ready: next <= 0 };
}

export interface SpawnSpot {
  x: number;
  y: number;
}

/**
 * Picks a hidden-ghost spawn point inside the ghost bounds, at least `minPlayerDist` (180 px) from every
 * player and preferably `minGhostDist` from living ghosts. Samples 80 candidates; if none satisfies every
 * spacing rule it returns the roomiest candidate seen (still inside bounds).
 */
export function spawnGhostSpot(
  players: readonly Point[],
  ghosts: readonly Point[] = [],
  rand: () => number = Math.random,
  opts: { radius?: number; bounds?: Rect; minPlayerDist?: number; minGhostDist?: number } = {},
): SpawnSpot {
  const radius = opts.radius ?? GHOST_RADIUS;
  const bounds = opts.bounds ?? GHOST_BOUNDS;
  const minPlayerDist = opts.minPlayerDist ?? SPAWN_MIN_PLAYER_DIST;
  const minGhostDist = opts.minGhostDist ?? SPAWN_MIN_GHOST_DIST;
  const pad = radius + 4;
  const minX = bounds.x + pad;
  const maxX = bounds.x + bounds.w - pad;
  const minY = bounds.y + pad;
  const maxY = bounds.y + bounds.h - pad;
  let fallback: SpawnSpot = { x: (minX + maxX) / 2, y: (minY + maxY) / 2 };
  let fallbackScore = -Infinity;
  for (let i = 0; i < 80; i += 1) {
    const x = minX + unitRand(rand) * (maxX - minX);
    const y = minY + unitRand(rand) * (maxY - minY);
    let playerDist = Infinity;
    for (const p of players) playerDist = Math.min(playerDist, Math.hypot(p.x - x, p.y - y));
    let ghostDist = Infinity;
    for (const g of ghosts) ghostDist = Math.min(ghostDist, Math.hypot(g.x - x, g.y - y));
    if (playerDist >= minPlayerDist && ghostDist >= minGhostDist) return { x, y };
    const score = Math.min(playerDist, minPlayerDist) + 0.25 * Math.min(ghostDist, minGhostDist);
    if (score > fallbackScore) {
      fallbackScore = score;
      fallback = { x, y };
    }
  }
  return fallback;
}

// ---------------------------------------------------------------- phases, timers, HUD

export type Phase = 'intro' | 'hunt' | 'timeUp';

export function huntDurationMs(durationSec: GhostDurationSec): number {
  return resolveGhostDuration(durationSec) * 1000;
}

export function phaseLengthMs(phase: Phase, durationSec: GhostDurationSec): number {
  if (phase === 'intro') return INTRO_MS;
  if (phase === 'hunt') return huntDurationMs(durationSec);
  return TIME_UP_MS;
}

/** What happens when the current phase clock reaches 0. */
export function timeoutTransition(phase: Phase): 'hunt' | 'timeUp' | 'finish' {
  if (phase === 'intro') return 'hunt';
  if (phase === 'hunt') return 'timeUp';
  return 'finish';
}

/** HUD clock per phase: intro shows the full hunt time (01:00 / 02:00 / 04:00), hunt counts down, timeUp 00:00. */
export function hudTimeForPhase(phase: Phase, timeLeftMs: number, durationSec: GhostDurationSec): number {
  const total = huntDurationMs(durationSec);
  if (phase === 'intro') return total;
  if (phase === 'hunt') return clamp(timeLeftMs, 0, total);
  return 0;
}

/** HUD snapshot: all six keys, active heroes carry points and full 5/5 hearts, inactive heroes are zero. */
export function buildHud(phase: Phase, timeLeftMs: number, durationSec: GhostDurationSec, score: Scores, roster: HeroRoster): HudState {
  const s = heroMap(0);
  const h = heroMap(0);
  const m = heroMap(0);
  for (const id of [roster.leftHero, roster.rightHero]) {
    s[id] = safeCount(score[id]);
    h[id] = MAX_HP;
    m[id] = MAX_HP;
  }
  return { timeLeftMs: hudTimeForPhase(phase, timeLeftMs, durationSec), score: s, hp: h, maxHp: m };
}

/** HUD pushed before Phaser finishes booting: intro beat, full round clock, 0 points, 5/5 hearts. */
export function initialHud(roster: HeroRoster, durationSec: GhostDurationSec): HudState {
  return buildHud('intro', INTRO_MS, resolveGhostDuration(durationSec), initialScores(), roster);
}

// ---------------------------------------------------------------- input sides

export interface SideInput {
  up: boolean;
  down: boolean;
  left: boolean;
  right: boolean;
}

/** Physical `KeyboardEvent.code` bindings: P1 left = WASD, P2 right = arrow keys (no action keys at all). */
export const SIDE_KEY_CODES: Record<ControlSide, { up: readonly string[]; down: readonly string[]; left: readonly string[]; right: readonly string[] }> = {
  left: { up: ['KeyW'], down: ['KeyS'], left: ['KeyA'], right: ['KeyD'] },
  right: { up: ['ArrowUp'], down: ['ArrowDown'], left: ['ArrowLeft'], right: ['ArrowRight'] },
};

/** Every physical key the game maps (and preventDefaults while running). P, Escape, F and Numpad0 are absent. */
export const GAMEPLAY_KEY_CODES: readonly string[] = [
  ...SIDE_KEY_CODES.left.up,
  ...SIDE_KEY_CODES.left.down,
  ...SIDE_KEY_CODES.left.left,
  ...SIDE_KEY_CODES.left.right,
  ...SIDE_KEY_CODES.right.up,
  ...SIDE_KEY_CODES.right.down,
  ...SIDE_KEY_CODES.right.left,
  ...SIDE_KEY_CODES.right.right,
];

export function sideInput(held: { has(code: string): boolean }, side: ControlSide): SideInput {
  const keys = SIDE_KEY_CODES[side];
  return {
    up: keys.up.some((code) => held.has(code)),
    down: keys.down.some((code) => held.has(code)),
    left: keys.left.some((code) => held.has(code)),
    right: keys.right.some((code) => held.has(code)),
  };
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

// ---------------------------------------------------------------- intro / banner copy

export const INTRO_BANNER = {
  title: 'GHOST HUNT!',
  howTo: 'SHINE YOUR LIGHT — GHOSTS ZOOM AWAY — NET THEM!',
  rule1: 'HOLD GHOSTS IN YOUR NET!',
  rule2: 'KEEP THEM IN YOUR NET FOR A MOMENT TO CATCH!',
  rule3: 'GHOST OUTSIDE THE LIGHT? GET CLOSE AND NET IT ANYWAY!',
  p1: 'P1 W A S D HUNT!',
  p2: 'P2 ARROW KEYS HUNT!',
} as const;

export const TIME_UP_BANNER = {
  title: "TIME'S UP!",
  sub: 'GHOSTS CAUGHT',
} as const;

export const NETTING_LABEL = 'NETTING…';

/** 'TIME'S UP!' banner sub line with both final scores. */
export function timeUpBannerSub(leftName: string, leftScore: number, rightName: string, rightScore: number): string {
  return `P1 ${leftName.toUpperCase()} ${safeCount(leftScore)} · P2 ${rightName.toUpperCase()} ${safeCount(rightScore)}`;
}

/** Progress cue text: "NETTING…" until nearly done, then tenths left, e.g. "0.4s". */
export function netCueText(progressMs: number, holdMs: number = NET_HOLD_MS): string {
  const hold = Number.isFinite(holdMs) ? Math.max(0, holdMs) : 0;
  const p = Number.isFinite(progressMs) ? clamp(progressMs, 0, hold) : 0;
  const left = hold - p;
  if (p < hold * 0.45) return NETTING_LABEL;
  return `${(Math.ceil(left / 100) / 10).toFixed(1)}s`;
}

/** Top-left difficulty chip copy, e.g. `EASY · WIDE BEAM`. */
export function difficultyChipText(difficulty: Difficulty): string {
  return `${GHOST_LABELS[difficulty] ?? 'NORMAL'} · ${BEAM_LABELS[difficulty] ?? 'MEDIUM BEAM'}`;
}

export const HUNT_CHIP_TEXT = `${GHOST_COUNT} GHOSTS · +${GHOST_POINTS} EACH`;

/** Catch floater copy, e.g. `+10`. */
export function catchFloater(points: number = GHOST_POINTS): string {
  const n = safeCount(points);
  return `+${n}`;
}

/** Banner shown briefly when a ghost is lit? (kept for copy tests / floater). */
export const REVEAL_FLOATER = '!';
