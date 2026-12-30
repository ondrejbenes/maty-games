import type { ControlSide, Difficulty, HudState, PlayerId, Scores, SeasonId, SeasonSetting } from '../../engine/types';
import { PLAYER_IDS, getSides } from '../../engine/config';
import type { HeroRoster } from '../../engine/config';

export type Facing = 1 | -1;

// ---------------------------------------------------------------- view & town grid

export const VIEW_W = 1280;
export const VIEW_H = 720;

export const COLS = 5;
export const ROWS = 4;
export const CELL_W = 248;
export const CELL_H = 164;
export const GRID_ORIGIN_X = 20;
export const GRID_ORIGIN_Y = 38;
export const LOT_W = 188;
export const LOT_H = 122;

/** The plaza lot (players start here) sits in the middle column, second row. */
export const PLAZA_CELL = { col: 2, row: 1 } as const;
export const HOUSE_COUNT = COLS * ROWS - 1;

/** Axis-aligned rectangle with top-left origin, in screen px. */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function rectsOverlap(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

/** House footprint relative to its lot centre: covers roof + walls so nobody walks "through" a roof. */
export const HOUSE_BODY = { halfW: 60, top: -34, bottom: 38 } as const;
/** Door knock point relative to the lot centre (front garden, just below the front wall). */
export const DOOR = { dx: 0, dy: 46 } as const;
/** Radius around the door point in which a hero can knock. */
export const KNOCK_RADIUS = 52;

export const PLAY_BOUNDS: Rect = { x: 16, y: 16, w: VIEW_W - 32, h: VIEW_H - 32 };
export const PLAYER_RADIUS = 15;
export const PLAYER_SPEED = 220;
export const MAX_HP = 5;

export function lotCenter(col: number, row: number): { x: number; y: number } {
  return {
    x: GRID_ORIGIN_X + col * CELL_W + CELL_W / 2,
    y: GRID_ORIGIN_Y + row * CELL_H + CELL_H / 2,
  };
}

export interface LotSpec {
  col: number;
  row: number;
  x: number;
  y: number;
  kind: 'house' | 'plaza';
  /** House number 1..19, or 0 for the plaza. */
  number: number;
  /** Palette variant 0..5 (houses only). */
  variant: number;
}

export interface HouseSpec {
  number: number;
  col: number;
  row: number;
  /** Lot / house centre. */
  x: number;
  y: number;
  doorX: number;
  doorY: number;
  /** Collision rect (roof + walls). */
  body: Rect;
  /** Roof/wall colour variant 0..5. */
  variant: number;
}

/** All 20 lots in reading order; house 1..19 with the plaza lot in the middle (number 0). */
export const LOTS: readonly LotSpec[] = (() => {
  const lots: LotSpec[] = [];
  let houseNumber = 0;
  for (let row = 0; row < ROWS; row += 1) {
    for (let col = 0; col < COLS; col += 1) {
      const { x, y } = lotCenter(col, row);
      const isPlaza = col === PLAZA_CELL.col && row === PLAZA_CELL.row;
      const number = isPlaza ? 0 : (houseNumber += 1);
      lots.push({
        col,
        row,
        x,
        y,
        kind: isPlaza ? 'plaza' : 'house',
        number,
        variant: isPlaza ? 0 : (number * 5 + col * 3 + row * 7) % 6,
      });
    }
  }
  return lots;
})();

export const HOUSES: readonly HouseSpec[] = LOTS.filter((lot) => lot.kind === 'house').map((lot) => ({
  number: lot.number,
  col: lot.col,
  row: lot.row,
  x: lot.x,
  y: lot.y,
  doorX: lot.x + DOOR.dx,
  doorY: lot.y + DOOR.dy,
  body: {
    x: lot.x - HOUSE_BODY.halfW,
    y: lot.y + HOUSE_BODY.top,
    w: HOUSE_BODY.halfW * 2,
    h: HOUSE_BODY.bottom - HOUSE_BODY.top,
  },
  variant: lot.variant,
}));

export const PLAZA_LOT: LotSpec = LOTS.find((lot) => lot.kind === 'plaza')!;
export const PLAZA_CENTER = { x: PLAZA_LOT.x, y: PLAZA_LOT.y };
/** Plaza fountain collision box (north half of the plaza, clear of the player spawns). */
export const PLAZA_FOUNTAIN: Rect = { x: PLAZA_CENTER.x - 32, y: PLAZA_CENTER.y - 48, w: 64, h: 38 };

/** Everything solid on the map: 19 house footprints + the plaza fountain. */
export const OBSTACLES: readonly Rect[] = [...HOUSES.map((house) => house.body), PLAZA_FOUNTAIN];

export function getHouse(number: number): HouseSpec | undefined {
  return HOUSES.find((house) => house.number === number);
}

/** Human-readable layout problems; empty array means the fixed town grid is valid. */
export function validateTownLayout(): string[] {
  const issues: string[] = [];
  if (LOTS.length !== COLS * ROWS) issues.push(`expected ${COLS * ROWS} lots, got ${LOTS.length}`);
  if (HOUSES.length !== HOUSE_COUNT) issues.push(`expected ${HOUSE_COUNT} houses, got ${HOUSES.length}`);
  if (LOTS.filter((lot) => lot.kind === 'plaza').length !== 1) issues.push('expected exactly one plaza lot');
  const cells = new Set(LOTS.map((lot) => `${lot.col},${lot.row}`));
  if (cells.size !== LOTS.length) issues.push('duplicate grid cells');
  const numbers = new Set(HOUSES.map((house) => house.number));
  for (let n = 1; n <= HOUSE_COUNT; n += 1) if (!numbers.has(n)) issues.push(`missing house number ${n}`);
  for (const house of HOUSES) {
    if (!rectContains(PLAY_BOUNDS, house.body)) issues.push(`house ${house.number} body outside bounds`);
    if (house.doorX < PLAY_BOUNDS.x || house.doorX > PLAY_BOUNDS.x + PLAY_BOUNDS.w) issues.push(`house ${house.number} door out of bounds`);
    if (house.doorY < PLAY_BOUNDS.y || house.doorY > PLAY_BOUNDS.y + PLAY_BOUNDS.h) issues.push(`house ${house.number} door out of bounds`);
    for (const other of HOUSES) {
      if (other.number <= house.number) continue;
      if (rectsOverlap(house.body, other.body)) issues.push(`houses ${house.number} and ${other.number} overlap`);
    }
    if (rectsOverlap(house.body, PLAZA_FOUNTAIN)) issues.push(`house ${house.number} overlaps plaza fountain`);
  }
  for (const house of HOUSES) {
    if (pointInRect(house.doorX, house.doorY, house.body)) issues.push(`house ${house.number} door inside a body`);
  }
  const doors = new Set(HOUSES.map((house) => `${house.doorX},${house.doorY}`));
  if (doors.size !== HOUSES.length) issues.push('duplicate door points');
  return issues;
}

function rectContains(outer: Rect, inner: Rect): boolean {
  return inner.x >= outer.x && inner.y >= outer.y && inner.x + inner.w <= outer.x + outer.w && inner.y + inner.h <= outer.y + outer.h;
}

function pointInRect(x: number, y: number, rect: Rect): boolean {
  return x >= rect.x && x <= rect.x + rect.w && y >= rect.y && y <= rect.y + rect.h;
}

// ---------------------------------------------------------------- spawns & collision

/** Start/respawn spots in the plaza: P1 (left keys) left of centre, P2 (right keys) right of centre. */
export const SPAWNS: Record<ControlSide, { x: number; y: number }> = {
  left: { x: PLAZA_CENTER.x - 44, y: PLAZA_CENTER.y + 26 },
  right: { x: PLAZA_CENTER.x + 44, y: PLAZA_CENTER.y + 26 },
};

/** Initial facing: P1 looks right, P2 looks left (toward each other across the plaza). */
export const SPAWN_FACING: Record<ControlSide, Facing> = { left: 1, right: -1 };

export function playerSpawn(side: ControlSide): { x: number; y: number } {
  return { ...SPAWNS[side] };
}

/** True when a circle of `radius` centred on (x, y) is inside the play bounds and clear of every obstacle. */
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

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/**
 * Moves a circle from (fromX, fromY) by (dx, dy) through the town: axis-separated resolution against
 * the expanded obstacle rects (slide along walls) and clamped to the play bounds.
 */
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

/** Nearest walkable point for a circle: returns (x, y) unchanged when free, otherwise nudges it out. */
export function nudgeToWalkable(
  x: number,
  y: number,
  radius: number,
  obstacles: readonly Rect[] = OBSTACLES,
  bounds: Rect = PLAY_BOUNDS,
): { x: number; y: number } {
  const cx = clamp(Number.isFinite(x) ? x : (bounds.x + bounds.w) / 2, bounds.x + radius, bounds.x + bounds.w - radius);
  const cy = clamp(Number.isFinite(y) ? y : (bounds.y + bounds.h) / 2, bounds.y + radius, bounds.y + bounds.h - radius);
  if (positionFree(cx, cy, radius, obstacles, bounds)) return { x: cx, y: cy };
  for (let ring = 1; ring <= 24; ring += 1) {
    for (let i = 0; i < 8; i += 1) {
      const a = (i / 8) * Math.PI * 2;
      const tx = cx + Math.cos(a) * ring * 8;
      const ty = cy + Math.sin(a) * ring * 8;
      if (positionFree(tx, ty, radius, obstacles, bounds)) return { x: tx, y: ty };
    }
  }
  return { x: cx, y: cy };
}

// ---------------------------------------------------------------- seasons

export interface SeasonInfo {
  id: SeasonId;
  label: string;
  weather: string;
  /** Canvas loading background (grass/lawn tone). */
  sky: string;
}

export const SEASON_INFO: Record<SeasonId, SeasonInfo> = {
  spring: { id: 'spring', label: 'SPRING', weather: 'BLOSSOM SHOWERS', sky: '#7fd35a' },
  summer: { id: 'summer', label: 'SUMMER', weather: 'SUNNY SPARKLES', sky: '#58bf46' },
  autumn: { id: 'autumn', label: 'AUTUMN', weather: 'FALLING LEAVES', sky: '#c9953f' },
  winter: { id: 'winter', label: 'WINTER', weather: 'SNOWFALL', sky: '#e8f1f8' },
};

const SEASON_ORDER: readonly SeasonId[] = ['spring', 'summer', 'autumn', 'winter'];

/** Fixed seasons stay; `'random'` picks one of the four uniformly from `rand` (fresh every match). */
export function resolveSeason(setting: SeasonSetting, rand: () => number = Math.random): SeasonId {
  if (setting !== 'random') return setting;
  const raw = rand();
  const r = Number.isFinite(raw) ? Math.min(Math.max(raw, 0), 0.999999) : 0;
  return SEASON_ORDER[Math.min(SEASON_ORDER.length - 1, Math.floor(r * SEASON_ORDER.length))]!;
}

export function seasonTagline(season: SeasonId): string {
  const info = SEASON_INFO[season];
  return `${info.label} · ${info.weather}`;
}

// ---------------------------------------------------------------- rules & timings

export const TOTAL_ROUNDS = 10;
export const PICK_MS = 20000;
export const FIGHT_MS = 15000;
export const RED_MS = 10000;
export const INTRO_MS = 1300;
/** Doors-open beat: both players are locked while the knocked doors shake open together. */
export const DOOR_OPEN_MS = 450;
/** Little hop a hero does when their knock registers. */
export const KNOCK_HOP_MS = 300;
/** Beat shown when the pick timer expires and neither player knocked. */
export const NO_KNOCK_MS = 700;
/** Short beat after a fight ends (all dead or timed out) before the next round. */
export const FIGHT_END_MS = 450;
/** Ending beat for red bonus / red wipe / round-10 finish before results. */
export const ENDING_MS = 900;
/** How long a poofing / burrowing shiitake stays visible before it is removed. */
export const POOF_MS = 320;

export type Phase = 'intro' | 'pick' | 'knock' | 'noKnock' | 'fight' | 'fightEnd' | 'red' | 'redBonus' | 'redWipe' | 'ending';

export const PHASE_MS: Record<Phase, number> = {
  intro: INTRO_MS,
  pick: PICK_MS,
  knock: DOOR_OPEN_MS,
  noKnock: NO_KNOCK_MS,
  fight: FIGHT_MS,
  fightEnd: FIGHT_END_MS,
  red: RED_MS,
  redBonus: ENDING_MS,
  redWipe: ENDING_MS,
  ending: ENDING_MS,
};

/** HUD clock value per phase: only pick/fight/red run a visible countdown (intro shows the full pick time). */
export function hudTimeForPhase(phase: Phase, timeLeftMs: number): number {
  if (phase === 'intro') return PICK_MS;
  if (phase === 'pick') return clamp(timeLeftMs, 0, PICK_MS);
  if (phase === 'fight') return clamp(timeLeftMs, 0, FIGHT_MS);
  if (phase === 'red') return clamp(timeLeftMs, 0, RED_MS);
  return 0;
}

/** Persistent in-canvas round chip copy. */
export function phaseChipText(round: number, phase: Phase): string {
  const prefix = `ROUND ${round} / ${TOTAL_ROUNDS}`;
  switch (phase) {
    case 'intro':
      return `${prefix} · GET READY!`;
    case 'pick':
      return `${prefix} · PICK A HOUSE!`;
    case 'knock':
      return `${prefix} · DOORS OPEN!`;
    case 'noKnock':
      return `${prefix} · NO KNOCKS!`;
    case 'fight':
      return `${prefix} · FIGHT!`;
    case 'fightEnd':
      return `${prefix} · NICE SWATTING!`;
    case 'red':
      return `${prefix} · RED MUSHROOM!`;
    case 'redBonus':
      return `${prefix} · RED BONUS!`;
    case 'redWipe':
      return `${prefix} · OH NO!`;
    default:
      return `${prefix} · COMPLETE!`;
  }
}

export function pickRedHouse(rand: () => number = Math.random): number {
  const raw = rand();
  const r = Number.isFinite(raw) ? Math.min(Math.max(raw, 0), 0.999999) : 0;
  return 1 + Math.min(HOUSE_COUNT - 1, Math.floor(r * HOUSE_COUNT));
}

/** Each player's pending knock for the current pick round: a house number, or null when not knocked yet. */
export interface KnockState {
  left: number | null;
  right: number | null;
}

export function noKnocks(): KnockState {
  return { left: null, right: null };
}

/** A player may knock at most once per pick round (the lock is per player, not shared). */
export function canKnock(knocks: KnockState, side: ControlSide, phase: Phase): boolean {
  return phase === 'pick' && knocks[side] === null;
}

/** Unique houses knocked by either player, in `order` (first-knocked) then side order; same-house pairs dedupe. */
export function collectOpenedHouses(knocks: KnockState, order: readonly ControlSide[] = ['left', 'right']): number[] {
  const opened: number[] = [];
  for (const side of order) {
    const house = knocks[side];
    if (house !== null && !opened.includes(house)) opened.push(house);
  }
  for (const side of ['left', 'right'] as const) {
    const house = knocks[side];
    if (house !== null && !opened.includes(house)) opened.push(house);
  }
  return opened;
}

/** Doors open as soon as both players have knocked, or at timeout when at least one player knocked. */
export function shouldOpenDoors(knocks: KnockState, timeLeftMs: number): boolean {
  if (collectOpenedHouses(knocks).length === 0) return false;
  if (knocks.left !== null && knocks.right !== null) return true;
  return Number.isFinite(timeLeftMs) && timeLeftMs <= 0;
}

/**
 * Red-house finder: the player who knocked the red house, or — when both knocked the same red house —
 * whoever's knock registered first in `order` (scene records left before right within a frame, so a true
 * tie goes to P1/left).
 */
export function finderFor(knocks: KnockState, redHouseId: number, order: readonly ControlSide[] = ['left', 'right']): ControlSide | null {
  for (const side of order) {
    if (knocks[side] === redHouseId) return side;
  }
  for (const side of ['left', 'right'] as const) {
    if (knocks[side] === redHouseId) return side;
  }
  return null;
}

export type PickOutcome =
  | { kind: 'none' }
  | { kind: 'fight'; houses: number[] }
  | { kind: 'red'; redHouseId: number; finder: PlayerId | null; wrongHouses: number[] };

/** What the opened doors resolve to: nothing, a fight over all wrong houses, or red (+ any wrong houses). */
export function resolvePickOutcome(opened: readonly number[], redHouseId: number, finder: PlayerId | null = null): PickOutcome {
  const unique = [...new Set(opened)];
  if (unique.length === 0) return { kind: 'none' };
  if (unique.includes(redHouseId)) {
    return { kind: 'red', redHouseId, finder, wrongHouses: unique.filter((n) => n !== redHouseId) };
  }
  return { kind: 'fight', houses: unique };
}

/** Status pill copy during pick: who has knocked and who the game is waiting for. */
export function pickStatusText(knocks: KnockState): string {
  const left = knocks.left;
  const right = knocks.right;
  if (left === null && right === null) return 'P1: KNOCK A DOOR! · P2: KNOCK A DOOR!';
  if (left !== null && right === null) return `P1 KNOCKED #${left} · WAITING FOR P2!`;
  if (left === null && right !== null) return `P2 KNOCKED #${right} · WAITING FOR P1!`;
  return `P1 KNOCKED #${left} · P2 KNOCKED #${right}!`;
}

/** Per-door shiitake roll (2-4 each, independent per opened house; duplicate house ids are ignored). */
export function rollShiitakeCounts(houseIds: readonly number[], rand: () => number = Math.random): { houseId: number; count: number }[] {
  const seen = new Set<number>();
  const waves: { houseId: number; count: number }[] = [];
  for (const houseId of houseIds) {
    if (seen.has(houseId)) continue;
    seen.add(houseId);
    waves.push({ houseId, count: randomShiitakeCount(rand) });
  }
  return waves;
}

// ---------------------------------------------------------------- doors & knocking

/**
 * Nearest uncleared house whose door point is within `radius` of (x, y), by straight-line distance;
 * ties go to the lower house number. Returns null when nothing knockable is in reach.
 */
export function nearestKnockableHouse(
  x: number,
  y: number,
  cleared: ReadonlySet<number> | readonly number[],
  radius: number = KNOCK_RADIUS,
  houses: readonly HouseSpec[] = HOUSES,
): HouseSpec | null {
  const taken = cleared instanceof Set ? (cleared as ReadonlySet<number>) : new Set(cleared);
  let best: HouseSpec | null = null;
  let bestDist = Infinity;
  for (const house of houses) {
    if (taken.has(house.number)) continue;
    const dist = Math.hypot(house.doorX - x, house.doorY - y);
    if (dist > radius) continue;
    if (dist < bestDist - 1e-9 || (Math.abs(dist - bestDist) <= 1e-9 && best !== null && house.number < best.number)) {
      best = house;
      bestDist = dist;
    }
  }
  return best;
}

/** Nearest cleared house whose door is in reach (used for the harmless "already empty" puff). */
export function nearestClearedHouse(
  x: number,
  y: number,
  cleared: ReadonlySet<number> | readonly number[],
  radius: number = KNOCK_RADIUS,
): HouseSpec | null {
  const taken = cleared instanceof Set ? (cleared as ReadonlySet<number>) : new Set(cleared);
  const onlyCleared = HOUSES.filter((house) => taken.has(house.number));
  return nearestKnockableHouse(x, y, new Set<number>(), radius, onlyCleared);
}

export type ActionOutcome =
  | { kind: 'knock'; houseNumber: number }
  | { kind: 'puff'; houseNumber: number }
  | { kind: 'swat' }
  | { kind: 'none' };

/**
 * What pressing the action key does right now:
 * - pick + uncleared house in reach -> knock it; pick + only a cleared house in reach -> puff (no re-knock);
 * - pick with nothing in reach -> harmless swat; fight/red -> swat; any other phase -> nothing.
 */
export function resolveAction(
  phase: Phase,
  x: number,
  y: number,
  cleared: ReadonlySet<number> | readonly number[],
  radius: number = KNOCK_RADIUS,
): ActionOutcome {
  if (phase === 'pick') {
    const knock = nearestKnockableHouse(x, y, cleared, radius);
    if (knock) return { kind: 'knock', houseNumber: knock.number };
    const empty = nearestClearedHouse(x, y, cleared, radius);
    if (empty) return { kind: 'puff', houseNumber: empty.number };
    return { kind: 'swat' };
  }
  if (phase === 'fight' || phase === 'red') return { kind: 'swat' };
  return { kind: 'none' };
}

/** Round counter after a fight / no-knock beat: next round number, or null when round 10 just finished. */
export function nextRound(round: number): number | null {
  if (!Number.isFinite(round) || round < 1) return 1;
  return round >= TOTAL_ROUNDS ? null : Math.floor(round) + 1;
}

// ---------------------------------------------------------------- mushrooms & balance

export const SHIITAKE_MIN = 2;
export const SHIITAKE_MAX = 4;
export const SHIITAKE_POINTS = 20;
export const SHIITAKE_HP: Record<Difficulty, number> = { easy: 2, normal: 3, hard: 4 };
export const SHIITAKE_SPEED = 78;
export const SHIITAKE_RADIUS = 16;
/** Centre distance at which a shiitake can start its contact windup on a hero. */
export const SHIITAKE_CONTACT_RANGE = 38;
export const SHIITAKE_STAGGER_MS = 220;
export const SHIITAKE_KNOCKBACK_SPEED = 230;
export const RED_SPEED = 64;
export const RED_RADIUS = 20;
export const RED_KNOCKBACK_SPEED = 150;

export const CONTACT_WINDUP_MS = 650;
export const CONTACT_DAMAGE = 1;
export const PLAYER_IFRAMES_MS = 1300;
export const RESPAWN_MS = 1200;
export const SPAWN_INVULN_MS = 1500;
export const HURT_KNOCKBACK_SPEED = 340;
/** Knockback velocity decays linearly to 0 over this many ms. */
export const KNOCKBACK_DECAY_MS = 220;

export const RED_HP = 3;
export const RED_FINDER_BONUS = 300;

/** Difficulty changes shiitake HP only; the spawn count is always 2-4. */
export function shiitakeHp(difficulty: Difficulty): number {
  return SHIITAKE_HP[difficulty] ?? SHIITAKE_HP.normal;
}

/** Uniform integer in [SHIITAKE_MIN, SHIITAKE_MAX] (both endpoints reachable). */
export function randomShiitakeCount(rand: () => number = Math.random): number {
  const raw = rand();
  const r = Number.isFinite(raw) ? Math.min(Math.max(raw, 0), 0.999999) : 0;
  return SHIITAKE_MIN + Math.min(SHIITAKE_MAX - SHIITAKE_MIN, Math.floor(r * (SHIITAKE_MAX - SHIITAKE_MIN + 1)));
}

export interface SwatSpec {
  name: string;
  /** Ms between the starts of two swats (holding the action key repeats on this cooldown). */
  cooldownMs: number;
  damage: number;
  /** Radius around the hero's feet that the swat reaches (plus REACH_PAD to the target's body allowance). */
  reach: number;
  /** Swing animation length, ms. */
  swingMs: number;
  kind: 'melee' | 'pulse' | 'burst' | 'whirl';
  /** Knockback speed dealt to shiitake (px/s); omitted = SHIITAKE_KNOCKBACK_SPEED. */
  knockback?: number;
}

/** Radial swat tuning per hero (top-down distance from hero to mushroom + SWAT_REACH_PAD). */
export const SWAT: Record<PlayerId, SwatSpec> = {
  mario: { name: 'Sword', cooldownMs: 300, damage: 1, reach: 74, swingMs: 230, kind: 'melee' },
  luigi: { name: 'Power Glove', cooldownMs: 600, damage: 2, reach: 64, swingMs: 290, kind: 'melee' },
  peach: { name: 'Heart Wand', cooldownMs: 420, damage: 1, reach: 88, swingMs: 300, kind: 'pulse' },
  daisy: { name: 'Flower Hammer', cooldownMs: 650, damage: 2, reach: 80, swingMs: 340, kind: 'melee' },
  bowser: { name: 'Fire Burst', cooldownMs: 680, damage: 2, reach: 86, swingMs: 380, kind: 'burst', knockback: 380 },
  waluigi: { name: 'Racket Whirl', cooldownMs: 340, damage: 1, reach: 96, swingMs: 220, kind: 'whirl', knockback: 270 },
};

/** Body allowance added to the swat reach so hits register on a mushroom's edge, not only its exact centre. */
export const SWAT_REACH_PAD = 8;

/** Knockback speed (px/s) a hero's swat applies to shiitake; base heroes share SHIITAKE_KNOCKBACK_SPEED. */
export function swatKnockback(hero: PlayerId): number {
  const spec = SWAT[hero];
  return spec?.knockback ?? SHIITAKE_KNOCKBACK_SPEED;
}

/** Red mushroom knockback for a hero's swat: base RED_KNOCKBACK_SPEED scaled by the hero's knockback ratio. */
export function swatRedKnockback(hero: PlayerId): number {
  return Math.round((swatKnockback(hero) / SHIITAKE_KNOCKBACK_SPEED) * RED_KNOCKBACK_SPEED);
}

export function targetInSwatRange(hero: PlayerId, heroX: number, heroY: number, targetX: number, targetY: number): boolean {
  const spec = SWAT[hero];
  if (!spec) return false;
  return Math.hypot(targetX - heroX, targetY - heroY) <= spec.reach + SWAT_REACH_PAD;
}

/** All targets inside a swat's radial hit zone (independent of hero facing; no friendly fire considered here). */
export function targetsInSwatRange<T extends { id: number; x: number; y: number }>(
  hero: PlayerId,
  heroX: number,
  heroY: number,
  targets: readonly T[],
): T[] {
  return targets.filter((target) => targetInSwatRange(hero, heroX, heroY, target.x, target.y));
}

/** Kill credit: a swat final blow pays +20 to the attacker; burrow/timeout kills pay 0. */
export function shiitakeKillPoints(cause: 'swat' | 'burrow' | 'timeout'): number {
  return cause === 'swat' ? SHIITAKE_POINTS : 0;
}

export function heroMap(value = 0): Record<PlayerId, number> {
  const map = {} as Record<PlayerId, number>;
  for (const id of PLAYER_IDS) map[id] = value;
  return map;
}

export function initialScores(): Scores {
  return heroMap(0);
}

/** Pure score outcomes (return new maps; never mutate the input). */
export function applyShiitakeKill(score: Scores, killer: PlayerId, points: number = SHIITAKE_POINTS): Scores {
  const next: Scores = { ...score };
  if (PLAYER_IDS.includes(killer)) next[killer] = Math.max(0, next[killer] ?? 0) + Math.max(0, points);
  return next;
}

/** Red found and left alone until the timer runs out: only the finder gets +300. */
export function applyRedFound(score: Scores, finder: PlayerId, bonus: number = RED_FINDER_BONUS): Scores {
  const next: Scores = { ...score };
  if (PLAYER_IDS.includes(finder)) next[finder] = Math.max(0, next[finder] ?? 0) + Math.max(0, bonus);
  return next;
}

/** Red squished: the killer's whole score becomes 0, everyone else is unchanged, nobody gets a bonus. */
export function applyRedWipe(score: Scores, killer: PlayerId): Scores {
  const next: Scores = { ...score };
  if (PLAYER_IDS.includes(killer)) next[killer] = 0;
  return next;
}

export const FINISH_ROUNDS_COMPLETE = '10 rounds complete';

export function redFoundReason(name: string): string {
  return `Red mushroom found by ${name}!`;
}

export function redSquishedReason(name: string): string {
  return `Red mushroom squished by ${name}!`;
}

/**
 * Advances one shiitake/hero contact windup by `dtMs`. Out of contact (or while the hero is
 * invulnerable / the shiitake is staggered) the progress resets to 0; reaching the threshold triggers
 * once and resets for the next windup.
 */
export function advanceContactWindup(
  currentMs: number,
  inContact: boolean,
  dtMs: number,
  windupMs: number = CONTACT_WINDUP_MS,
): { windupMs: number; triggered: boolean } {
  if (!inContact) return { windupMs: 0, triggered: false };
  const step = Number.isFinite(dtMs) ? Math.max(0, dtMs) : 0;
  const next = Math.max(0, Number.isFinite(currentMs) ? currentMs : 0) + step;
  if (next >= windupMs) return { windupMs: 0, triggered: true };
  return { windupMs: next, triggered: false };
}

export function contactProgress(windupMs: number, thresholdMs: number = CONTACT_WINDUP_MS): number {
  if (!(thresholdMs > 0) || !Number.isFinite(windupMs)) return 0;
  return Math.min(1, Math.max(0, windupMs / thresholdMs));
}

/** Unit steering vector toward (tx, ty), or (0, 0) when already within `stopDist`. */
export function stepToward(
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
  stopDist = 0,
): { x: number; y: number; dist: number } {
  const dx = toX - fromX;
  const dy = toY - fromY;
  const dist = Math.hypot(dx, dy);
  if (!Number.isFinite(dist) || dist <= stopDist || dist < 1e-6) return { x: 0, y: 0, dist: Number.isFinite(dist) ? dist : 0 };
  return { x: dx / dist, y: dy / dist, dist };
}

// ---------------------------------------------------------------- shiitake spawn spots

/** Candidate shiitake spots relative to the knocked house's lot centre: front garden, side strips, lane below. */
export const SHIITAKE_SPAWN_OFFSETS: readonly { x: number; y: number }[] = [
  { x: 0, y: 62 },
  { x: -38, y: 64 },
  { x: 38, y: 64 },
  { x: -64, y: 74 },
  { x: 64, y: 74 },
  { x: 0, y: 84 },
  { x: -34, y: 92 },
  { x: 34, y: 92 },
  { x: -82, y: 72 },
  { x: 82, y: 72 },
  { x: -80, y: 20 },
  { x: 80, y: 20 },
  { x: -80, y: 46 },
  { x: 80, y: 46 },
  { x: -60, y: 94 },
  { x: 60, y: 94 },
  { x: 0, y: 98 },
];

/** Preferred clearance from heroes so mushrooms never spawn on top of a player. */
export const SPAWN_AVOID_DIST = 64;
/** Preferred spacing between spawned shiitakes. */
export const SPAWN_SPREAD_DIST = 42;

function shuffled<T>(items: readonly T[], rand: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const raw = rand();
    const r = Number.isFinite(raw) ? Math.min(Math.max(raw, 0), 0.999999) : 0;
    const j = Math.floor(r * (i + 1));
    const tmp = out[i]!;
    out[i] = out[j]!;
    out[j] = tmp;
  }
  return out;
}

/**
 * Picks `count` walkable shiitake spawn points around `house` (front garden / side strips / lane below):
 * never inside a house body, the fountain or outside the play bounds; prefers spots away from `avoid`
 * (living heroes) and spread apart from each other, then relaxes those preferences if the lot is tight.
 * Always returns `count` points for a valid house (the built-in town has at least 7 valid spots per lot
 * for 2-4 shiitakes; if a caller passes a synthetic house with fewer valid spots it returns what exists).
 */
export function spawnShiitakePositions(
  house: Pick<HouseSpec, 'x' | 'y'>,
  count: number,
  rand: () => number = Math.random,
  avoid: readonly { x: number; y: number }[] = [],
  obstacles: readonly Rect[] = OBSTACLES,
): { x: number; y: number }[] {
  const want = Math.max(0, Math.min(SHIITAKE_SPAWN_OFFSETS.length, Math.floor(Number.isFinite(count) ? count : 0)));
  const valid = SHIITAKE_SPAWN_OFFSETS.map((o) => ({ x: house.x + o.x, y: house.y + o.y })).filter((p) =>
    positionFree(p.x, p.y, SHIITAKE_RADIUS, obstacles),
  );
  const order = shuffled(valid, rand);
  const chosen: { x: number; y: number }[] = [];
  const farFromHeroes = (p: { x: number; y: number }): boolean => avoid.every((a) => Math.hypot(a.x - p.x, a.y - p.y) >= SPAWN_AVOID_DIST);
  // Pass 1: away from heroes and spread out.
  for (const p of order) {
    if (chosen.length >= want) break;
    if (!farFromHeroes(p)) continue;
    if (chosen.every((c) => Math.hypot(c.x - p.x, c.y - p.y) >= SPAWN_SPREAD_DIST)) chosen.push(p);
  }
  // Pass 2: away from heroes, spacing relaxed.
  if (chosen.length < want) {
    for (const p of order) {
      if (chosen.length >= want) break;
      if (chosen.includes(p) || !farFromHeroes(p)) continue;
      chosen.push(p);
    }
  }
  // Pass 3: anything walkable.
  if (chosen.length < want) {
    for (const p of order) {
      if (chosen.length >= want) break;
      if (chosen.includes(p)) continue;
      chosen.push(p);
    }
  }
  return chosen;
}

export interface DetourPlan {
  /** +1 right/down, -1 left/up along the detour axis. */
  dir: Facing;
  /** Axis to sidestep along: 'x' when hugging a horizontal wall (below/above a house), 'y' beside a side wall. */
  axis: 'x' | 'y';
  /** True when a blocking obstacle was actually found ahead of (x, y). */
  blocked: boolean;
}

/**
 * How a blocked ground chaser should sidestep: probe just ahead of (x, y) toward the target; if that probe
 * is inside an obstacle, slide along the nearer side of it — sideways along x when the chaser is under or
 * above the house, sideways along y when it is beside a side wall.
 */
export function detourPlan(
  x: number,
  y: number,
  targetX: number,
  targetY: number,
  obstacles: readonly Rect[] = OBSTACLES,
  radius: number = SHIITAKE_RADIUS,
): DetourPlan {
  const dx = targetX - x;
  const dy = targetY - y;
  const len = Math.hypot(dx, dy);
  if (!Number.isFinite(len) || len < 1e-6) return { dir: 1, axis: 'x', blocked: false };
  // Probe half a body radius ahead against the bodies expanded by the chaser's radius (its contact band).
  const probe = Math.max(2, radius * 0.5);
  const probeX = x + (dx / len) * probe;
  const probeY = y + (dy / len) * probe;
  let blocker: Rect | null = null;
  for (const rect of obstacles) {
    const expanded: Rect = { x: rect.x - radius, y: rect.y - radius, w: rect.w + radius * 2, h: rect.h + radius * 2 };
    if (pointInRect(probeX, probeY, expanded)) {
      blocker = expanded;
      break;
    }
  }
  if (!blocker) return { dir: 1, axis: 'x', blocked: false };
  const nearLeft = Math.abs(x - blocker.x);
  const nearRight = Math.abs(x - (blocker.x + blocker.w));
  const nearTop = Math.abs(y - blocker.y);
  const nearBottom = Math.abs(y - (blocker.y + blocker.h));
  if (Math.min(nearTop, nearBottom) <= Math.min(nearLeft, nearRight)) {
    // Under or above the house: slide sideways toward the nearer left/right edge.
    return { dir: nearLeft <= nearRight ? -1 : 1, axis: 'x', blocked: true };
  }
  // Beside a side wall: slide up/down toward the nearer top/bottom edge.
  return { dir: nearTop <= nearBottom ? -1 : 1, axis: 'y', blocked: true };
}

/** Red mushroom spawn: in the front garden just below its door, nudged to the nearest walkable spot. */
export function redSpawnPoint(house: Pick<HouseSpec, 'doorX' | 'doorY'>): { x: number; y: number } {
  return nudgeToWalkable(house.doorX, house.doorY + 6, RED_RADIUS);
}

/** Area the red mushroom nervously hops around: its front garden and the lane below. */
export function redWanderBounds(house: Pick<HouseSpec, 'doorX' | 'doorY'>): Rect {
  const x0 = Math.max(PLAY_BOUNDS.x + RED_RADIUS, house.doorX - 86);
  const x1 = Math.min(PLAY_BOUNDS.x + PLAY_BOUNDS.w - RED_RADIUS, house.doorX + 86);
  const y0 = Math.max(PLAY_BOUNDS.y + RED_RADIUS, house.doorY - 2);
  const y1 = Math.min(PLAY_BOUNDS.y + PLAY_BOUNDS.h - RED_RADIUS, house.doorY + 54);
  return { x: x0, y: y0, w: Math.max(0, x1 - x0), h: Math.max(0, y1 - y0) };
}

// ---------------------------------------------------------------- input sides

export interface SideInput {
  up: boolean;
  down: boolean;
  left: boolean;
  right: boolean;
  action: boolean;
}

/** Physical `KeyboardEvent.code` bindings: P1 left = WASD + F, P2 right = arrows + Numpad 0. */
export const SIDE_KEY_CODES: Record<ControlSide, { up: readonly string[]; down: readonly string[]; left: readonly string[]; right: readonly string[]; action: readonly string[] }> = {
  left: { up: ['KeyW'], down: ['KeyS'], left: ['KeyA'], right: ['KeyD'], action: ['KeyF'] },
  right: { up: ['ArrowUp'], down: ['ArrowDown'], left: ['ArrowLeft'], right: ['ArrowRight'], action: ['Numpad0'] },
};

/** Every physical key the game maps (and preventDefaults while running). P and Escape are deliberately absent. */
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

/** Lobby key hints shown in the near-door prompt (matches `sideKeys` in index.ts). */
export const SIDE_KEY_LABELS: Record<ControlSide, { move: string; attack: string }> = {
  left: { move: 'W A S D', attack: 'F' },
  right: { move: '← ↑ ↓ →', attack: 'Num 0' },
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

/** Resolves both sides' input: left keys drive `leftHero`, right keys drive `rightHero`; inactive heroes get nothing. */
export function heroInput(held: { has(code: string): boolean }, roster: HeroRoster): Record<PlayerId, SideInput> {
  const none: SideInput = { up: false, down: false, left: false, right: false, action: false };
  const sides = getSides(roster);
  const map = {} as Record<PlayerId, SideInput>;
  for (const id of PLAYER_IDS) map[id] = none;
  map[sides.left] = sideInput(held, 'left');
  map[sides.right] = sideInput(held, 'right');
  return map;
}

/** 4-direction movement with normalized diagonals: unit direction × PLAYER_SPEED, px/s. */
export function moveVector(input: Pick<SideInput, 'up' | 'down' | 'left' | 'right'>, speed: number = PLAYER_SPEED): { vx: number; vy: number } {
  const dx = (input.right ? 1 : 0) - (input.left ? 1 : 0);
  const dy = (input.down ? 1 : 0) - (input.up ? 1 : 0);
  if (dx === 0 && dy === 0) return { vx: 0, vy: 0 };
  const k = dx !== 0 && dy !== 0 ? Math.SQRT1_2 : 1;
  return { vx: dx * speed * k, vy: dy * speed * k };
}

/** Last-horizontal-direction facing: moving left/right flips facing, vertical-only movement keeps it. */
export function nextFacing(current: Facing, input: Pick<SideInput, 'left' | 'right'>): Facing {
  const dx = (input.right ? 1 : 0) - (input.left ? 1 : 0);
  if (dx > 0) return 1;
  if (dx < 0) return -1;
  return current;
}

export function heroTag(side: ControlSide): 'P1' | 'P2' {
  return side === 'left' ? 'P1' : 'P2';
}

// ---------------------------------------------------------------- HUD helpers

/** HUD snapshot with all six hero keys: active heroes carry live values, inactive heroes stay zeroed. */
export function buildHud(
  phase: Phase,
  timeLeftMs: number,
  score: Scores,
  hp: Record<PlayerId, number>,
  roster: HeroRoster,
): HudState {
  const s = heroMap(0);
  const h = heroMap(0);
  const m = heroMap(0);
  for (const id of [roster.leftHero, roster.rightHero]) {
    s[id] = Math.max(0, Math.floor(score[id] ?? 0));
    h[id] = clamp(Math.floor(hp[id] ?? 0), 0, MAX_HP);
    m[id] = MAX_HP;
  }
  return { timeLeftMs: hudTimeForPhase(phase, timeLeftMs), score: s, hp: h, maxHp: m };
}

/** Initial HUD pushed before Phaser finishes booting: intro beat, 0 points, 5 hearts for both active heroes. */
export function initialHud(roster: HeroRoster): HudState {
  return buildHud('intro', INTRO_MS, initialScores(), heroMap(MAX_HP), roster);
}
