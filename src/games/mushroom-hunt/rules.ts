import type { ControlSide, HudState, PlayerId, Scores, SeasonId, SeasonSetting } from '../../engine/types';
import { PLAYER_IDS, getSides } from '../../engine/config';
import type { HeroRoster } from '../../engine/config';

export type Facing = 1 | -1;

// ---------------------------------------------------------------- view & house grid

export const VIEW_W = 1280;
export const VIEW_H = 720;

export const COLS = 4;
export const ROWS = 2;
/** 8 numbered houses: row 0 = 1-4 (top), row 1 = 5-8 (bottom); both rows face south toward the plaza. */
export const HOUSE_COUNT = COLS * ROWS;

/** Screen-x of each house column (lots are 300 px apart starting at x = 40). */
export const COL_X: readonly number[] = Array.from({ length: COLS }, (_, col) => 40 + col * 300 + 150);
/** Screen-y of the top / bottom house rows. */
export const ROW_Y: readonly number[] = [136, 556];
export const CELL_W = 300;
export const CELL_H = 420;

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

/** House footprint relative to its centre: roof + front wall (so nobody walks through a house). */
export const HOUSE_BODY = { halfW: 62, top: -78, bottom: 40 } as const;
/** Door knock point relative to the house centre: just in front of the front wall. */
export const DOOR = { dx: 0, dy: 52 } as const;
/** Radius around a closed house's door point in which the action key is a safe knock. */
export const KNOCK_RADIUS = 52;

export const PLAY_BOUNDS: Rect = { x: 10, y: 10, w: VIEW_W - 20, h: VIEW_H - 20 };
export const PLAYER_RADIUS = 15;
export const PLAYER_SPEED = 230;
export const MAX_HP = 5;

/** Central plaza where both heroes start every round; the boulevard runs east-west behind it. */
export const PLAZA_CENTER = { x: 640, y: 362 } as const;
export const PLAZA_RECT: Rect = { x: 448, y: 286, w: 384, h: 152 };
/** Decorative flower planters in the plaza's top corners (purely cosmetic — heroes walk over them, never stuck). */
export const PLANTERS: readonly Rect[] = [
  { x: 458, y: 296, w: 28, h: 40 },
  { x: 794, y: 296, w: 28, h: 40 },
];
export const BOULEVARD: Rect = { x: 0, y: 300, w: VIEW_W, h: 124 };

export function houseCenter(col: number, row: number): { x: number; y: number } {
  return { x: COL_X[col] ?? 0, y: ROW_Y[row] ?? 0 };
}

export interface HouseSpec {
  number: number;
  col: number;
  row: number;
  /** House centre. */
  x: number;
  y: number;
  doorX: number;
  doorY: number;
  /** Collision rect (roof + walls). */
  body: Rect;
  /** Palette variant 0..7 (one distinct look per house). */
  variant: number;
}

/** All 8 houses in reading order: numbers 1..4 on the top row, 5..8 on the bottom row. */
export const HOUSES: readonly HouseSpec[] = (() => {
  const houses: HouseSpec[] = [];
  let number = 0;
  for (let row = 0; row < ROWS; row += 1) {
    for (let col = 0; col < COLS; col += 1) {
      number += 1;
      const { x, y } = houseCenter(col, row);
      houses.push({
        number,
        col,
        row,
        x,
        y,
        doorX: x + DOOR.dx,
        doorY: y + DOOR.dy,
        body: {
          x: x - HOUSE_BODY.halfW,
          y: y + HOUSE_BODY.top,
          w: HOUSE_BODY.halfW * 2,
          h: HOUSE_BODY.bottom - HOUSE_BODY.top,
        },
        variant: number - 1,
      });
    }
  }
  return houses;
})();

/** Everything solid on the map: the 8 house footprints (roof + walls). Planters are decoration only. */
export const OBSTACLES: readonly Rect[] = HOUSES.map((house) => house.body);

export function getHouse(number: number): HouseSpec | undefined {
  return HOUSES.find((house) => house.number === number);
}

function rectContains(outer: Rect, inner: Rect): boolean {
  return inner.x >= outer.x && inner.y >= outer.y && inner.x + inner.w <= outer.x + outer.w && inner.y + inner.h <= outer.y + outer.h;
}

function pointInRect(x: number, y: number, rect: Rect): boolean {
  return x >= rect.x && x <= rect.x + rect.w && y >= rect.y && y <= rect.y + rect.h;
}

/** Start spots on the central plaza: P1 (left keys) left of centre, P2 (right keys) right of centre. */
export const SPAWNS: Record<ControlSide, { x: number; y: number }> = {
  left: { x: PLAZA_CENTER.x - 36, y: PLAZA_CENTER.y + 6 },
  right: { x: PLAZA_CENTER.x + 36, y: PLAZA_CENTER.y + 6 },
};

/** Initial facing: P1 looks right, P2 looks left (toward each other across the plaza). */
export const SPAWN_FACING: Record<ControlSide, Facing> = { left: 1, right: -1 };

export function playerSpawn(side: ControlSide): { x: number; y: number } {
  return { ...SPAWNS[side] };
}

// ---------------------------------------------------------------- collision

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
  if (!Number.isFinite(v)) return lo;
  return v < lo ? lo : v > hi ? hi : v;
}

function safeCount(v: unknown): number {
  return typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.floor(v)) : 0;
}

/**
 * Moves a circle from (fromX, fromY) by (dx, dy): axis-separated resolution against the radius-expanded
 * obstacle rects (slides along walls) and clamped to the play bounds.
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

/** Human-readable layout problems; empty array means the fixed 8-house grid is valid. */
export function validateHouseGrid(): string[] {
  const issues: string[] = [];
  if (HOUSES.length !== HOUSE_COUNT) issues.push(`expected ${HOUSE_COUNT} houses, got ${HOUSES.length}`);
  const cells = new Set(HOUSES.map((house) => `${house.col},${house.row}`));
  if (cells.size !== HOUSES.length) issues.push('duplicate grid cells');
  const numbers = new Set(HOUSES.map((house) => house.number));
  for (let n = 1; n <= HOUSE_COUNT; n += 1) if (!numbers.has(n)) issues.push(`missing house number ${n}`);
  const variants = new Set(HOUSES.map((house) => house.variant));
  if (variants.size !== HOUSES.length) issues.push('house variants are not unique');
  for (const house of HOUSES) {
    if (!rectContains(PLAY_BOUNDS, house.body)) issues.push(`house ${house.number} body outside bounds`);
    if (!pointInRect(house.doorX, house.doorY, PLAY_BOUNDS)) issues.push(`house ${house.number} door out of bounds`);
    if (house.col < 0 || house.col >= COLS || house.row < 0 || house.row >= ROWS) issues.push(`house ${house.number} cell out of range`);
    if (pointInRect(house.doorX, house.doorY, house.body)) issues.push(`house ${house.number} door inside its body`);
    // A hero can stand right in front of the door (circle clear of the wall) and still be inside KNOCK_RADIUS.
    if (!positionFree(house.doorX, house.doorY + 24, PLAYER_RADIUS)) issues.push(`house ${house.number} door unreachable`);
    for (const other of HOUSES) {
      if (other.number <= house.number) continue;
      if (rectsOverlap(house.body, other.body)) issues.push(`houses ${house.number} and ${other.number} overlap`);
    }
    for (const planter of PLANTERS) {
      if (rectsOverlap(house.body, planter)) issues.push(`house ${house.number} overlaps a planter`);
    }
  }
  for (const house of HOUSES) {
    for (const other of HOUSES) {
      if (other.number <= house.number) continue;
      if (pointInRect(house.doorX, house.doorY, other.body)) issues.push(`house ${house.number} door inside house ${other.number}`);
    }
  }
  const doors = new Set(HOUSES.map((house) => `${house.doorX},${house.doorY}`));
  if (doors.size !== HOUSES.length) issues.push('duplicate door points');
  for (const side of ['left', 'right'] as const) {
    const spawn = SPAWNS[side];
    if (!positionFree(spawn.x, spawn.y, PLAYER_RADIUS)) issues.push(`${side} spawn is blocked`);
    if (Math.hypot(spawn.x - PLAZA_CENTER.x, spawn.y - PLAZA_CENTER.y) > 60) issues.push(`${side} spawn is off the plaza`);
  }
  return issues;
}

// ---------------------------------------------------------------- seasons

export interface SeasonInfo {
  id: SeasonId;
  label: string;
  weather: string;
  /** Canvas loading background (grass tone). */
  sky: string;
}

export const SEASON_INFO: Record<SeasonId, SeasonInfo> = {
  spring: { id: 'spring', label: 'SPRING', weather: 'BLOSSOM SHOWERS', sky: '#7fd35a' },
  summer: { id: 'summer', label: 'SUMMER', weather: 'SUNNY SPARKLES', sky: '#58bf46' },
  autumn: { id: 'autumn', label: 'AUTUMN', weather: 'FALLING LEAVES', sky: '#c9953f' },
  winter: { id: 'winter', label: 'WINTER', weather: 'SNOWFALL', sky: '#e8f1f8' },
};

const SEASON_ORDER: readonly SeasonId[] = ['spring', 'summer', 'autumn', 'winter'];

function unitRand(rand: () => number): number {
  const raw = rand();
  return Number.isFinite(raw) ? Math.min(Math.max(raw, 0), 0.999999) : 0;
}

/** Fixed seasons stay; `'random'` picks one of the four uniformly from `rand` (fresh every match). */
export function resolveSeason(setting: SeasonSetting, rand: () => number = Math.random): SeasonId {
  if (setting !== 'random') return setting;
  const r = unitRand(rand);
  return SEASON_ORDER[Math.min(SEASON_ORDER.length - 1, Math.floor(r * SEASON_ORDER.length))]!;
}

export function seasonTagline(season: SeasonId): string {
  const info = SEASON_INFO[season];
  return `${info.label} · ${info.weather}`;
}

// ---------------------------------------------------------------- phases & timings

export const TOTAL_ROUNDS = 4;
/** Round intro banner (title, season, round line, controls + rule hint). */
export const INTRO_MS = 1500;
/** Knock phase: each player may open one closed house, then mushrooms pop out. */
export const KNOCK_MS = 10000;
/** Collect phase: wait 1 s at each spawned mushroom. */
export const COLLECT_MS = 20000;
/** Beat shown when nobody knocked before the knock timer ran out. */
export const NO_KNOCK_MS = 900;
/** Round-result beat (ROUND n DONE!) before the next round or the results screen. */
export const ROUND_END_MS = 1000;
/** How long a hero must stay next to one mushroom to collect it. */
export const MUSHROOM_WAIT_MS = 1000;
/** Pop-in time for freshly spawned mushrooms (spawning -> ready). */
export const MUSHROOM_SPAWN_MS = 320;
/** How long a knocked house wobbles / a hero hops after knocking. */
export const KNOCK_HOP_MS = 260;
/** How long the attack / whiff swing animation lasts (and the red penalty flash when it hits). */
export const ATTACK_SWING_MS = 420;
/** Radius around a mushroom in which a hero can collect it. */
export const COLLECT_RADIUS = 40;
/**
 * Attack reach: an action-key swing only counts as an attack (score wipe) when at least one active
 * mushroom is within this centre-to-centre distance of the hero. Kept >= COLLECT_RADIUS so a hero who can
 * collect a mushroom can also hit it by swinging.
 */
export const ATTACK_RADIUS = 60;
export const MUSHROOM_RADIUS = 17;
export const GREEN_POINTS = 10;
export const RED_POINTS = 20;

export const FINISH_REASON = '4 rounds complete';

export type Phase = 'intro' | 'knock' | 'collect' | 'noKnock' | 'roundEnd';

export const PHASE_MS: Record<Phase, number> = {
  intro: INTRO_MS,
  knock: KNOCK_MS,
  collect: COLLECT_MS,
  noKnock: NO_KNOCK_MS,
  roundEnd: ROUND_END_MS,
};

/** HUD clock per phase: knock/collect show their countdown; intro shows the full knock time; results beats show 0. */
export function hudTimeForPhase(phase: Phase, timeLeftMs: number): number {
  if (phase === 'intro') return KNOCK_MS;
  if (phase === 'knock') return clamp(timeLeftMs, 0, KNOCK_MS);
  if (phase === 'collect') return clamp(timeLeftMs, 0, COLLECT_MS);
  return 0;
}

/** Persistent in-canvas round chip copy. */
export function phaseChipText(round: number, phase: Phase): string {
  const prefix = `ROUND ${round} / ${TOTAL_ROUNDS}`;
  switch (phase) {
    case 'intro':
      return `${prefix} · GET READY!`;
    case 'knock':
      return `${prefix} · KNOCK A DOOR!`;
    case 'collect':
      return `${prefix} · COLLECT MUSHROOMS!`;
    case 'noKnock':
      return `${prefix} · NO KNOCKS!`;
    default:
      return `${prefix} · ROUND DONE!`;
  }
}

/** Intro banner title line for round `round` (1..4). */
export function introTitle(round: number): string {
  const safe = Number.isFinite(round) ? Math.min(TOTAL_ROUNDS, Math.max(1, Math.floor(round))) : 1;
  return `ROUND ${safe} / ${TOTAL_ROUNDS} · MUSHROOM HUNT!`;
}

/** Round counter after a result beat: next round number, or null when round 4 just finished. */
export function nextRound(round: number): number | null {
  if (!Number.isFinite(round) || round < 1) return 1;
  return round >= TOTAL_ROUNDS ? null : Math.floor(round) + 1;
}

export function roundEndBannerSub(leftName: string, leftScore: number, rightName: string, rightScore: number): string {
  return `P1 ${leftName.toUpperCase()} ${Math.max(0, Math.floor(leftScore))} · P2 ${rightName.toUpperCase()} ${Math.max(0, Math.floor(rightScore))}`;
}

// ---------------------------------------------------------------- stashes & scores

export type MushroomColor = 'green' | 'red';
export const MUSHROOM_COLORS: readonly MushroomColor[] = ['green', 'red'];
export const STASH_MIN = 2;
export const STASH_MAX = 3;
/** 60 % green / 40 % red per roll; the round generator then guarantees at least one of each colour. */
export const RED_ROLL_THRESHOLD = 0.4;

export function mushroomPoints(color: MushroomColor): number {
  return color === 'red' ? RED_POINTS : GREEN_POINTS;
}

export interface StashEntry {
  color: MushroomColor;
  points: number;
}

export function randomStashCount(rand: () => number = Math.random): number {
  const r = unitRand(rand);
  return STASH_MIN + Math.min(STASH_MAX - STASH_MIN, Math.floor(r * (STASH_MAX - STASH_MIN + 1)));
}

export function randomMushroomColor(rand: () => number = Math.random): MushroomColor {
  return unitRand(rand) < RED_ROLL_THRESHOLD ? 'red' : 'green';
}

function makeEntry(color: MushroomColor): StashEntry {
  return { color, points: mushroomPoints(color) };
}

/**
 * Generates one round's hidden stashes: one stash of 2-3 mushrooms per house (in house-number order),
 * each mushroom green (10 pts, 60 %) or red (20 pts, 40 %). The round is then guaranteed to contain at
 * least one red and at least one green mushroom so colours always vary.
 */
export function generateRoundStashes(rand: () => number = Math.random, houseCount: number = HOUSE_COUNT): StashEntry[][] {
  const count = Math.max(0, Math.min(HOUSE_COUNT, Math.floor(Number.isFinite(houseCount) ? houseCount : 0)));
  const stashes: StashEntry[][] = [];
  for (let h = 0; h < count; h += 1) {
    const n = randomStashCount(rand);
    const stash: StashEntry[] = [];
    for (let i = 0; i < n; i += 1) stash.push(makeEntry(randomMushroomColor(rand)));
    stashes.push(stash);
  }
  if (stashes.length === 0) return stashes;
  let hasRed = false;
  let hasGreen = false;
  for (const stash of stashes) {
    for (const entry of stash) {
      if (entry.color === 'red') hasRed = true;
      else hasGreen = true;
    }
  }
  const lastStash = stashes[stashes.length - 1]!;
  if (!hasRed) lastStash[lastStash.length - 1] = makeEntry('red');
  if (!hasGreen) stashes[0]![0] = makeEntry('green');
  return stashes;
}

export function heroMap(value = 0): Record<PlayerId, number> {
  const map = {} as Record<PlayerId, number>;
  for (const id of PLAYER_IDS) map[id] = value;
  return map;
}

export function initialScores(): Scores {
  return heroMap(0);
}

/** Collect reward: +10 green, +20 red, cumulative across rounds. Returns a new map. */
export function applyCollect(score: Scores, collector: PlayerId, color: MushroomColor): Scores {
  const next: Scores = { ...score };
  if (PLAYER_IDS.includes(collector)) next[collector] = safeCount(next[collector]) + mushroomPoints(color);
  return next;
}

/** Attacking penalty: the attacker's whole cumulative score becomes 0; everyone else is unchanged. */
export function applyAttackPenalty(score: Scores, attacker: PlayerId): Scores {
  const next: Scores = { ...score };
  if (PLAYER_IDS.includes(attacker)) next[attacker] = 0;
  return next;
}

/** Winner by cumulative points; equal points are a draw. Inactive/unknown heroes never win. */
export function winnerByPoints(score: Scores, leftHero: PlayerId, rightHero: PlayerId): PlayerId | 'draw' {
  const left = safeCount(score[leftHero]);
  const right = safeCount(score[rightHero]);
  if (left === right) return 'draw';
  return left > right ? leftHero : rightHero;
}

// ---------------------------------------------------------------- doors, knocking, attacking

/** House numbers each side has knocked this round (null = has not knocked yet). */
export interface KnockTracker {
  left: number | null;
  right: number | null;
}

export function noKnocks(): KnockTracker {
  return { left: null, right: null };
}

export function knockedCount(knocks: KnockTracker): number {
  return (knocks.left !== null ? 1 : 0) + (knocks.right !== null ? 1 : 0);
}

/** Both players have knocked (same or different closed houses) -> the knock phase ends early into collect. */
export function knockEndsEarly(knocks: KnockTracker): boolean {
  return knocks.left !== null && knocks.right !== null;
}

/** Knock timer hit 0: at least one knock -> collect what spawned; zero knocks -> NO KNOCKS! beat. */
export function knockTimeoutTransition(knocks: KnockTracker): 'collect' | 'noKnock' {
  return knocks.left !== null || knocks.right !== null ? 'collect' : 'noKnock';
}

/** A house can be knocked only once per round, by a player who has not knocked yet, during knock phase. */
export function canKnockHouse(
  phase: Phase,
  knocks: KnockTracker,
  side: ControlSide,
  houseNumber: number,
  opened: ReadonlySet<number> | readonly number[],
): boolean {
  if (phase !== 'knock' || knocks[side] !== null) return false;
  if (!Number.isInteger(houseNumber) || houseNumber < 1 || houseNumber > HOUSE_COUNT) return false;
  return !toSet(opened).has(houseNumber);
}

function toSet(opened: ReadonlySet<number> | readonly number[]): ReadonlySet<number> {
  return opened instanceof Set ? (opened as ReadonlySet<number>) : new Set(opened as readonly number[]);
}

/** Nearest house with the requested door state (open or closed) whose door point is within `radius`; ties -> lower number. */
export function nearestDoorHouse(
  x: number,
  y: number,
  opened: ReadonlySet<number> | readonly number[],
  wantOpen: boolean,
  radius: number = KNOCK_RADIUS,
  houses: readonly HouseSpec[] = HOUSES,
): HouseSpec | null {
  const set = toSet(opened);
  let best: HouseSpec | null = null;
  let bestDist = Infinity;
  for (const house of houses) {
    if (set.has(house.number) !== wantOpen) continue;
    const dist = Math.hypot(house.doorX - x, house.doorY - y);
    if (dist > radius) continue;
    if (dist < bestDist - 1e-9 || (Math.abs(dist - bestDist) <= 1e-9 && best !== null && house.number < best.number)) {
      best = house;
      bestDist = dist;
    }
  }
  return best;
}

/** House the hero would open right now if it pressed the action key (null when no safe knock is available). */
export function promptHouse(
  phase: Phase,
  knockedHouse: number | null,
  x: number,
  y: number,
  opened: ReadonlySet<number> | readonly number[],
  radius: number = KNOCK_RADIUS,
): HouseSpec | null {
  if (phase !== 'knock' || knockedHouse !== null) return null;
  return nearestDoorHouse(x, y, opened, false, radius);
}

/** Anything with a ground position and a mushroom state (runtime mushrooms, snapshot rows, test stubs). */
export interface AttackTarget {
  id: number;
  x: number;
  y: number;
  state: MushroomState;
  color?: MushroomColor;
}

/** Mushrooms that can still be hit by a swing: popped in, waiting, or being collected. */
export function isActiveMushroomState(state: MushroomState): boolean {
  return state === 'spawning' || state === 'ready' || state === 'collecting';
}

/**
 * Active mushrooms within `radius` (default ATTACK_RADIUS = 60 px, centre to centre) of (x, y), nearest
 * first (ties -> lower id). Collected / gone mushrooms are ignored; spawning, ready and collecting count.
 */
export function mushroomsInAttackRange<T extends AttackTarget>(
  x: number,
  y: number,
  mushrooms: readonly T[],
  radius: number = ATTACK_RADIUS,
): T[] {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return [];
  const limit = Number.isFinite(radius) ? Math.max(0, radius) : 0;
  const hits: { target: T; dist: number }[] = [];
  for (const target of mushrooms) {
    if (!isActiveMushroomState(target.state)) continue;
    if (!Number.isFinite(target.x) || !Number.isFinite(target.y)) continue;
    const dist = Math.hypot(target.x - x, target.y - y);
    if (dist <= limit + 1e-9) hits.push({ target, dist });
  }
  hits.sort((a, b) => (Math.abs(a.dist - b.dist) > 1e-9 ? a.dist - b.dist : a.target.id - b.target.id));
  return hits.map((h) => h.target);
}

export type ActionOutcome =
  | { kind: 'knock'; houseNumber: number }
  | { kind: 'attack'; hits: AttackTarget[] }
  | { kind: 'whiff' };

/**
 * What the action key does for a hero standing at (x, y):
 * - a safe KNOCK when it is knock phase, the hero has not knocked yet and a closed house's door is within
 *   `knockRadius` (knock always wins, even if a mushroom is also in reach — never a penalty);
 * - otherwise a swing: an ATTACK (penalty) only when at least one active mushroom (spawning / ready /
 *   collecting) is within `attackRadius` of the hero — `hits` lists every one in reach;
 * - otherwise a harmless WHIFF (no penalty, no score change, no mushroom touched).
 */
export function resolveAction(
  phase: Phase,
  knockedHouse: number | null,
  x: number,
  y: number,
  opened: ReadonlySet<number> | readonly number[],
  mushrooms: readonly AttackTarget[] = [],
  attackRadius: number = ATTACK_RADIUS,
  knockRadius: number = KNOCK_RADIUS,
): ActionOutcome {
  if (phase === 'knock' && knockedHouse === null) {
    const closed = nearestDoorHouse(x, y, opened, false, knockRadius);
    if (closed) return { kind: 'knock', houseNumber: closed.number };
  }
  const hits = mushroomsInAttackRange(x, y, mushrooms, attackRadius);
  if (hits.length > 0) return { kind: 'attack', hits: hits.map((m) => ({ id: m.id, x: m.x, y: m.y, state: m.state, color: m.color })) };
  return { kind: 'whiff' };
}

export const ATTACK_BANNER_TITLE = 'NO ATTACKING!';
export const WHIFF_FLOATER = 'WHIFF!';

export function attackBannerSub(heroName: string, hitCount = 1): string {
  const n = Math.max(1, Math.floor(Number.isFinite(hitCount) ? hitCount : 1));
  return `POINTS WIPED! ${heroName.toUpperCase()} · HIT ${n === 1 ? 'A MUSHROOM' : `${n} MUSHROOMS`}!`;
}

export function penaltyFloater(lostPoints: number): string {
  return lostPoints > 0 ? `-${Math.floor(lostPoints)} PTS!` : '0 PTS!';
}

export const ATTACK_COOLDOWN_MS = 450;

/** Status pill copy during knock: who has knocked and who is still looking for a door. */
export function knockStatusText(knocks: KnockTracker): string {
  const left = knocks.left;
  const right = knocks.right;
  if (left === null && right === null) return 'P1: KNOCK A DOOR! · P2: KNOCK A DOOR!';
  if (left !== null && right === null) return `P1 KNOCKED #${left} · P2: KNOCK A DOOR!`;
  if (left === null && right !== null) return `P2 KNOCKED #${right} · P1: KNOCK A DOOR!`;
  return `P1 KNOCKED #${left} · P2 KNOCKED #${right}!`;
}

/** Status pill copy during collect. */
export function collectStatusText(remaining: number, collecting: number): string {
  const left = Math.max(0, Math.floor(remaining));
  if (collecting > 0) return `${left} LEFT · WAIT 1s AT EACH MUSHROOM!`;
  return `${left} LEFT · STAND NEXT TO A MUSHROOM!`;
}

// ---------------------------------------------------------------- mushroom spawn spots

/** Candidate mushroom spots relative to a house centre: its front garden below the door. */
export const MUSHROOM_SPAWN_OFFSETS: readonly { x: number; y: number }[] = [
  { x: 0, y: 74 },
  { x: -42, y: 74 },
  { x: 42, y: 74 },
  { x: -76, y: 84 },
  { x: 76, y: 84 },
  { x: 0, y: 96 },
  { x: -38, y: 98 },
  { x: 38, y: 98 },
  { x: -80, y: 64 },
  { x: 80, y: 64 },
  { x: -22, y: 64 },
  { x: 22, y: 64 },
];

/** Preferred clearance from heroes so mushrooms never pop up on top of a player. */
export const SPAWN_AVOID_DIST = 58;
/** Preferred spacing between spawned mushrooms. */
export const SPAWN_SPREAD_DIST = 40;

function shuffled<T>(items: readonly T[], rand: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(unitRand(rand) * (i + 1));
    const tmp = out[i]!;
    out[i] = out[j]!;
    out[j] = tmp;
  }
  return out;
}

/**
 * Picks `count` walkable mushroom spots in a house's front garden (below its door): never inside a
 * house body, planter or outside the play bounds; prefers spots away from `avoid` (heroes) and spread
 * apart from each other, relaxing those preferences if the garden is crowded.
 */
export function spawnMushroomPositions(
  house: Pick<HouseSpec, 'x' | 'y'>,
  count: number,
  rand: () => number = Math.random,
  avoid: readonly { x: number; y: number }[] = [],
  obstacles: readonly Rect[] = OBSTACLES,
): { x: number; y: number }[] {
  const want = Math.max(0, Math.min(MUSHROOM_SPAWN_OFFSETS.length, Math.floor(Number.isFinite(count) ? count : 0)));
  const valid = MUSHROOM_SPAWN_OFFSETS.map((o) => ({ x: house.x + o.x, y: house.y + o.y })).filter((p) =>
    positionFree(p.x, p.y, MUSHROOM_RADIUS, obstacles),
  );
  const order = shuffled(valid, rand);
  const chosen: { x: number; y: number }[] = [];
  const farFromHeroes = (p: { x: number; y: number }): boolean => avoid.every((a) => Math.hypot(a.x - p.x, a.y - p.y) >= SPAWN_AVOID_DIST);
  for (const p of order) {
    if (chosen.length >= want) break;
    if (!farFromHeroes(p)) continue;
    if (chosen.every((c) => Math.hypot(c.x - p.x, c.y - p.y) >= SPAWN_SPREAD_DIST)) chosen.push(p);
  }
  if (chosen.length < want) {
    for (const p of order) {
      if (chosen.length >= want) break;
      if (chosen.includes(p) || !farFromHeroes(p)) continue;
      chosen.push(p);
    }
  }
  if (chosen.length < want) {
    for (const p of order) {
      if (chosen.length >= want) break;
      if (chosen.includes(p)) continue;
      chosen.push(p);
    }
  }
  return chosen;
}

// ---------------------------------------------------------------- collecting

export type MushroomState = 'spawning' | 'ready' | 'collecting' | 'collected' | 'gone';

export interface CollectPlayer {
  side: ControlSide;
  id: PlayerId;
  x: number;
  y: number;
}

export interface CollectMushroom {
  id: number;
  x: number;
  y: number;
  state: MushroomState;
  progressMs: number;
  collectorId: PlayerId | null;
}

export interface CollectedEvent {
  id: number;
  side: ControlSide;
  playerId: PlayerId;
}

export interface CollectStepResult {
  mushrooms: CollectMushroom[];
  collected: CollectedEvent[];
}

export const COLLECT_ORDER: readonly ControlSide[] = ['left', 'right'];

/**
 * Advances the 1-second wait-to-collect rule by `dtMs` and returns fresh mushroom states plus the
 * mushrooms that finished this step (never mutates its inputs):
 * - only 'ready' / 'collecting' mushrooms take part;
 * - each hero works on at most one mushroom, each mushroom has at most one collector;
 * - a hero already collecting keeps that mushroom while they stay within `radius` (sticky progress);
 *   stepping out of range resets it to ready with 0 progress so anyone in range can start over;
 * - free heroes claim in-range ready mushrooms greedily: shortest distance first, ties -> left/P1, then
 *   lower mushroom id — so a lone hero always starts on their nearest mushroom and two heroes never
 *   share one;
 * - progress reaches `waitMs` (1000 ms) -> the mushroom becomes 'collected' and is reported once.
 */
export function stepCollection(
  players: readonly CollectPlayer[],
  mushrooms: readonly CollectMushroom[],
  dtMs: number,
  opts: { radius?: number; waitMs?: number } = {},
): CollectStepResult {
  const step = Number.isFinite(dtMs) ? Math.max(0, dtMs) : 0;
  const radius = opts.radius ?? COLLECT_RADIUS;
  const waitMs = opts.waitMs ?? MUSHROOM_WAIT_MS;
  const list: CollectMushroom[] = mushrooms.map((m) => ({ ...m }));
  const playerBySide = new Map<ControlSide, CollectPlayer>();
  const playerById = new Map<PlayerId, CollectPlayer>();
  for (const p of players) {
    playerBySide.set(p.side, p);
    playerById.set(p.id, p);
  }
  const busy = new Map<ControlSide, number>();
  const claimedBy = new Map<number, ControlSide>();

  // Pass 1: keep existing collectors while they stay in range; otherwise reset to ready.
  for (const m of list) {
    if (m.state !== 'collecting') continue;
    const p = m.collectorId ? playerById.get(m.collectorId) : undefined;
    const inRange = p ? Math.hypot(p.x - m.x, p.y - m.y) <= radius + 1e-9 : false;
    if (!p || !inRange || busy.has(p.side) || claimedBy.has(m.id)) {
      m.state = 'ready';
      m.progressMs = 0;
      m.collectorId = null;
      continue;
    }
    busy.set(p.side, m.id);
    claimedBy.set(m.id, p.side);
  }

  // Pass 2: match free heroes to in-range ready mushrooms (shortest pair first; tie -> left, lower id).
  interface Candidate {
    id: number;
    side: ControlSide;
    dist: number;
  }
  const candidates: Candidate[] = [];
  for (const m of list) {
    if (m.state !== 'ready') continue;
    for (const p of players) {
      if (busy.has(p.side)) continue;
      const dist = Math.hypot(p.x - m.x, p.y - m.y);
      if (dist > radius + 1e-9) continue;
      candidates.push({ id: m.id, side: p.side, dist });
    }
  }
  candidates.sort((a, b) => {
    if (Math.abs(a.dist - b.dist) > 1e-9) return a.dist - b.dist;
    if (a.side !== b.side) return a.side === 'left' ? -1 : 1;
    return a.id - b.id;
  });
  const byId = new Map(list.map((m) => [m.id, m]));
  for (const c of candidates) {
    if (busy.has(c.side) || claimedBy.has(c.id)) continue;
    const m = byId.get(c.id)!;
    const p = playerBySide.get(c.side)!;
    m.state = 'collecting';
    m.collectorId = p.id;
    m.progressMs = 0;
    busy.set(c.side, m.id);
    claimedBy.set(m.id, c.side);
  }

  // Pass 3: fill progress and collect completed mushrooms.
  const collected: CollectedEvent[] = [];
  for (const m of list) {
    if (m.state !== 'collecting') continue;
    m.progressMs = Math.min(waitMs, Math.max(0, m.progressMs) + step);
    if (m.progressMs >= waitMs) {
      const side = claimedBy.get(m.id)!;
      m.state = 'collected';
      m.progressMs = waitMs;
      collected.push({ id: m.id, side, playerId: m.collectorId! });
    }
  }
  return { mushrooms: list, collected };
}

export function collectProgress(progressMs: number, waitMs: number = MUSHROOM_WAIT_MS): number {
  if (!(waitMs > 0) || !Number.isFinite(progressMs)) return 0;
  return Math.min(1, Math.max(0, progressMs / waitMs));
}

/** Mushrooms still on the ground / waiting to be collected (spawning, ready or collecting). */
export function remainingMushrooms(mushrooms: readonly { state: MushroomState }[]): number {
  return mushrooms.filter((m) => isActiveMushroomState(m.state)).length;
}

/** Why the collect phase should end right now, or null while it should keep running (all collected wins ties). */
export function collectEndReason(mushrooms: readonly { state: MushroomState }[], timeLeftMs: number): 'allCollected' | 'timeout' | null {
  if (remainingMushrooms(mushrooms) === 0) return 'allCollected';
  if (Number.isFinite(timeLeftMs) && timeLeftMs <= 0) return 'timeout';
  return null;
}

/** Remaining wait text shown above a mushroom being collected ("WAIT 1s!" then "0.7s", ...). */
export function waitLabel(progressMs: number, waitMs: number = MUSHROOM_WAIT_MS): string {
  const p = Number.isFinite(progressMs) ? Math.max(0, progressMs) : 0;
  if (waitMs <= 0) return '0.0s';
  const left = Math.max(0, Math.min(waitMs, waitMs - p));
  if (p <= 0) return 'WAIT 1s!';
  return `${(Math.ceil(left / 100) / 10).toFixed(1)}s`;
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

/** Lobby key hints shown in the near-door prompt and collect hint (matches `sideKeys` in index.ts). */
export const SIDE_KEY_LABELS: Record<ControlSide, { move: string; attack: string }> = {
  left: { move: 'W A S D', attack: 'F' },
  right: { move: '← ↑ ↓ →', attack: 'Num 0' },
};

/** Per-side near-door prompt copy (only shown when the action key is a valid, safe knock). */
export const KNOCK_PROMPTS: Record<ControlSide, string> = {
  left: 'F: KNOCK!',
  right: 'Num 0: KNOCK!',
};

/** Intro banner controls/rule hints (arrow keys spelled out so they stay readable in the pixel font). */
export const INTRO_HINTS = {
  p1: 'P1  W A S D + F  KNOCK!',
  p2: 'P2  ARROW KEYS + NUM 0  KNOCK!',
  rule1: 'F / NUM 0 AT A DOOR = KNOCK',
  rule2: 'ATTACKING A MUSHROOM = YOUR SCORE 0!',
  rule3: 'SWINGING AT NOTHING IS HARMLESS!',
} as const;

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

/** 4-direction movement with normalized diagonals: unit direction × speed, px/s. */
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

/** HUD snapshot with all six hero keys: active heroes carry their score and 5/5 hearts, inactive heroes are zero. */
export function buildHud(phase: Phase, timeLeftMs: number, score: Scores, roster: HeroRoster): HudState {
  const s = heroMap(0);
  const h = heroMap(0);
  const m = heroMap(0);
  for (const id of [roster.leftHero, roster.rightHero]) {
    s[id] = safeCount(score[id]);
    h[id] = MAX_HP;
    m[id] = MAX_HP;
  }
  return { timeLeftMs: hudTimeForPhase(phase, timeLeftMs), score: s, hp: h, maxHp: m };
}

/** HUD pushed before Phaser finishes booting: intro beat, 0 points, 5 hearts for both active heroes, 00:10. */
export function initialHud(roster: HeroRoster): HudState {
  return buildHud('intro', INTRO_MS, initialScores(), roster);
}
