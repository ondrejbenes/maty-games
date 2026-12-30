import { describe, expect, it } from 'vitest';
import { PLAYER_IDS, PLAYERS } from '../../engine/config';
import type { PlayerId } from '../../engine/types';
import {
  ATTACK_BANNER_TITLE,
  ATTACK_RADIUS,
  ATTACK_SWING_MS,
  COLLECT_MS,
  COLLECT_RADIUS,
  COL_X,
  DOOR,
  FINISH_REASON,
  GAMEPLAY_KEY_CODES,
  GREEN_POINTS,
  HOUSES,
  HOUSE_BODY,
  HOUSE_COUNT,
  INTRO_HINTS,
  INTRO_MS,
  KNOCK_MS,
  KNOCK_PROMPTS,
  KNOCK_RADIUS,
  MAX_HP,
  MUSHROOM_RADIUS,
  MUSHROOM_SPAWN_OFFSETS,
  MUSHROOM_WAIT_MS,
  NO_KNOCK_MS,
  OBSTACLES,
  PHASE_MS,
  PLAYER_SPEED,
  PLANTERS,
  PLAZA_CENTER,
  RED_POINTS,
  ROUND_END_MS,
  ROWS,
  ROW_Y,
  SIDE_KEY_CODES,
  SPAWNS,
  TOTAL_ROUNDS,
  WHIFF_FLOATER,
  applyAttackPenalty,
  applyCollect,
  attackBannerSub,
  buildHud,
  canKnockHouse,
  collectEndReason,
  collectProgress,
  collectStatusText,
  generateRoundStashes,
  getHouse,
  heroMap,
  heroTag,
  hudTimeForPhase,
  initialHud,
  initialScores,
  introTitle,
  isActiveMushroomState,
  knockEndsEarly,
  knockStatusText,
  knockTimeoutTransition,
  moveVector,
  moveWithCollision,
  mushroomsInAttackRange,
  nearestDoorHouse,
  nextFacing,
  nextRound,
  noKnocks,
  nudgeToWalkable,
  penaltyFloater,
  phaseChipText,
  playerSpawn,
  positionFree,
  promptHouse,
  randomMushroomColor,
  randomStashCount,
  remainingMushrooms,
  resolveAction,
  resolveSeason,
  roundEndBannerSub,
  seasonTagline,
  sideInput,
  spawnMushroomPositions,
  stepCollection,
  validateHouseGrid,
  waitLabel,
  winnerByPoints,
  type AttackTarget,
  type CollectMushroom,
  type CollectPlayer,
  type KnockTracker,
  type MushroomColor,
} from './rules';

function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a += 0x6d2b79f5;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const P1: CollectPlayer = { side: 'left', id: 'mario', x: 100, y: 100 };
const P2: CollectPlayer = { side: 'right', id: 'luigi', x: 130, y: 100 };

function mush(id: number, x: number, y: number, extra: Partial<CollectMushroom> = {}): CollectMushroom {
  return { id, x, y, state: 'ready', progressMs: 0, collectorId: null, ...extra };
}

// ---------------------------------------------------------------- layout

describe('house grid (8 numbered houses)', () => {
  it('has exactly 8 houses in a 4x2 grid, numbered 1..8 in reading order with unique cells', () => {
    expect(HOUSES).toHaveLength(HOUSE_COUNT);
    expect(HOUSE_COUNT).toBe(8);
    expect(HOUSES.map((h) => h.number)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(HOUSES.slice(0, 4).map((h) => h.row)).toEqual([0, 0, 0, 0]);
    expect(HOUSES.slice(4).map((h) => h.row)).toEqual([1, 1, 1, 1]);
    expect(HOUSES.slice(0, 4).map((h) => h.col)).toEqual([0, 1, 2, 3]);
    expect(HOUSES.slice(4).map((h) => h.col)).toEqual([0, 1, 2, 3]);
    expect(new Set(HOUSES.map((h) => `${h.col},${h.row}`)).size).toBe(8);
    expect(new Set(HOUSES.map((h) => h.variant)).size).toBe(8);
    for (const house of HOUSES) {
      expect(house.x).toBe(COL_X[house.col]);
      expect(house.y).toBe(ROW_Y[house.row]);
      expect(ROWS).toBe(2);
    }
  });

  it('passes layout validation: bounds, overlaps, doors, planters, spawns', () => {
    expect(validateHouseGrid()).toEqual([]);
  });

  it('places every door just in front of its house wall, distinct, outside all bodies and reachable', () => {
    expect(DOOR).toEqual({ dx: 0, dy: 52 });
    const doors = new Set<string>();
    for (const house of HOUSES) {
      expect(house.doorX).toBe(house.x);
      expect(house.doorY).toBe(house.y + 52);
      expect(house.doorY).toBeGreaterThan(house.body.y + house.body.h);
      expect(house.body.h).toBe(HOUSE_BODY.bottom - HOUSE_BODY.top);
      expect(house.body.w).toBe(HOUSE_BODY.halfW * 2);
      expect(positionFree(house.doorX, house.doorY, 1)).toBe(true);
      // A 15 px hero can stand in front of the wall right below the door, inside knock reach.
      expect(positionFree(house.doorX, house.doorY + 24, 15)).toBe(true);
      expect(Math.hypot(0, 24)).toBeLessThan(KNOCK_RADIUS);
      for (const other of HOUSES) expect(positionFree(house.doorX, house.doorY, 1, [other.body])).toBe(true);
      doors.add(`${house.doorX},${house.doorY}`);
    }
    expect(doors.size).toBe(8);
    expect(getHouse(3)?.col).toBe(2);
    expect(getHouse(8)?.row).toBe(1);
    expect(getHouse(9)).toBeUndefined();
    expect(getHouse(0)).toBeUndefined();
  });

  it('lists exactly the 8 house bodies as obstacles; plaza planters are decorative and never block heroes', () => {
    expect(OBSTACLES).toHaveLength(8);
    expect(OBSTACLES).toEqual(HOUSES.map((h) => h.body));
    expect(PLANTERS).toHaveLength(2);
    for (const rect of OBSTACLES) {
      expect(positionFree(PLAZA_CENTER.x, PLAZA_CENTER.y, 1)).toBe(true);
      expect(rect.x).toBeGreaterThan(0);
      expect(rect.y).toBeGreaterThan(0);
    }
    // decorative planters do not block movement
    for (const planter of PLANTERS) expect(positionFree(planter.x + planter.w / 2, planter.y + planter.h / 2, 5)).toBe(true);
    // the straight lanes from the spawn plaza up to houses 2 and 3 are clear of obstacles
    for (const x of [490, 790]) {
      for (let y = 200; y <= 368; y += 12) expect(positionFree(x, y, 15)).toBe(true);
    }
    expect(positionFree(0, 0, 10)).toBe(false);
    expect(positionFree(1280, 360, 10)).toBe(false);
    expect(positionFree(Number.NaN, 360, 10)).toBe(false);
  });

  it('spawns both heroes on the central plaza, P1 left of P2, facing each other', () => {
    expect(SPAWNS.left.x).toBeLessThan(SPAWNS.right.x);
    for (const side of ['left', 'right'] as const) {
      const spawn = playerSpawn(side);
      expect(spawn).toEqual(SPAWNS[side]);
      expect(spawn).not.toBe(SPAWNS[side]);
      expect(positionFree(spawn.x, spawn.y, 15)).toBe(true);
      expect(Math.hypot(spawn.x - PLAZA_CENTER.x, spawn.y - PLAZA_CENTER.y)).toBeLessThanOrEqual(60);
    }
  });
});

// ---------------------------------------------------------------- collision

describe('collision & movement', () => {
  it('blocks walking into a house from the side and from the front, and clamps to bounds', () => {
    const house = getHouse(1)!;
    const fromLeft = moveWithCollision(house.body.x - 20, house.y, 60, 0, 15);
    expect(fromLeft.x).toBeCloseTo(house.body.x - 15, 5);
    const fromFront = moveWithCollision(house.x, house.body.y + house.body.h + 20, 0, -80, 15);
    expect(fromFront.y).toBeCloseTo(house.body.y + house.body.h + 15, 5);
    const clamped = moveWithCollision(20, 20, -500, -500, 15);
    expect(clamped.x).toBeGreaterThanOrEqual(25);
    expect(clamped.y).toBeGreaterThanOrEqual(25);
    const clampedMax = moveWithCollision(1260, 700, 500, 500, 15);
    expect(clampedMax.x).toBeLessThanOrEqual(1255);
    expect(clampedMax.y).toBeLessThanOrEqual(705);
  });

  it('slides along a wall when moving diagonally into a house', () => {
    const house = getHouse(1)!;
    const start = { x: house.body.x - 20, y: house.body.y + 10 };
    const moved = moveWithCollision(start.x, start.y, 40, 30, 15);
    expect(moved.x).toBeCloseTo(house.body.x - 15, 5);
    expect(moved.y).toBeCloseTo(start.y + 30, 5);
  });

  it('nudges a point inside a house to the nearest walkable spot', () => {
    const house = getHouse(5)!;
    const pos = nudgeToWalkable(house.x, house.y, 15);
    expect(positionFree(pos.x, pos.y, 15)).toBe(true);
    expect(Math.hypot(pos.x - house.x, pos.y - house.y)).toBeGreaterThan(0);
    const free = nudgeToWalkable(640, 362, 15);
    expect(free).toEqual({ x: 640, y: 362 });
  });

  it('moves at PLAYER_SPEED on cardinals and normalizes diagonals', () => {
    expect(PLAYER_SPEED).toBe(230);
    expect(moveVector({ up: false, down: false, left: false, right: true })).toEqual({ vx: 230, vy: 0 });
    expect(moveVector({ up: true, down: false, left: false, right: false })).toEqual({ vx: 0, vy: -230 });
    const diag = moveVector({ up: true, down: false, left: false, right: true });
    expect(diag.vx).toBeCloseTo(230 * Math.SQRT1_2, 5);
    expect(diag.vy).toBeCloseTo(-230 * Math.SQRT1_2, 5);
    expect(Math.hypot(diag.vx, diag.vy)).toBeCloseTo(230, 5);
    expect(moveVector({ up: true, down: true, left: true, right: true })).toEqual({ vx: 0, vy: 0 });
  });

  it('facing follows the last horizontal direction only', () => {
    expect(nextFacing(1, { left: true, right: false })).toBe(-1);
    expect(nextFacing(-1, { left: false, right: true })).toBe(1);
    expect(nextFacing(1, { left: false, right: false })).toBe(1);
    expect(nextFacing(-1, { left: true, right: true })).toBe(-1);
  });
});

// ---------------------------------------------------------------- seasons

describe('seasons', () => {
  it('keeps fixed seasons and resolves random evenly across all four', () => {
    for (const fixed of ['spring', 'summer', 'autumn', 'winter'] as const) expect(resolveSeason(fixed, () => 0.99)).toBe(fixed);
    expect(resolveSeason('random', () => 0)).toBe('spring');
    expect(resolveSeason('random', () => 0.25)).toBe('summer');
    expect(resolveSeason('random', () => 0.5)).toBe('autumn');
    expect(resolveSeason('random', () => 0.75)).toBe('winter');
    expect(resolveSeason('random', () => 0.999999)).toBe('winter');
    expect(resolveSeason('random', () => Number.NaN)).toBe('spring');
    expect(resolveSeason('random', () => -5)).toBe('spring');
    expect(resolveSeason('random', () => 5)).toBe('winter');
    const seen = new Set<string>();
    const rnd = seeded(1234);
    for (let i = 0; i < 200; i += 1) seen.add(resolveSeason('random', rnd));
    expect([...seen].sort()).toEqual(['autumn', 'spring', 'summer', 'winter']);
  });

  it('gives each season a distinct label + weather tagline', () => {
    expect(seasonTagline('spring')).toBe('SPRING · BLOSSOM SHOWERS');
    expect(seasonTagline('summer')).toBe('SUMMER · SUNNY SPARKLES');
    expect(seasonTagline('autumn')).toBe('AUTUMN · FALLING LEAVES');
    expect(seasonTagline('winter')).toBe('WINTER · SNOWFALL');
  });
});

// ---------------------------------------------------------------- stashes & scoring

describe('stash generation & points', () => {
  it('rolls stash counts 2-3 and colors 60/40 with clamped rand', () => {
    expect(randomStashCount(() => 0)).toBe(2);
    expect(randomStashCount(() => 0.4999)).toBe(2);
    expect(randomStashCount(() => 0.5)).toBe(3);
    expect(randomStashCount(() => 0.9999)).toBe(3);
    expect(randomStashCount(() => Number.NaN)).toBe(2);
    expect(randomMushroomColor(() => 0)).toBe('red');
    expect(randomMushroomColor(() => 0.3999)).toBe('red');
    expect(randomMushroomColor(() => 0.4)).toBe('green');
    expect(randomMushroomColor(() => 0.99)).toBe('green');
    expect(randomMushroomColor(() => Number.NaN)).toBe('red');
  });

  it('pays 10 points for green and 20 for red', () => {
    expect(GREEN_POINTS).toBe(10);
    expect(RED_POINTS).toBe(20);
    expect(RED_POINTS).toBeGreaterThan(GREEN_POINTS);
  });

  it('generates one 2-3 mushroom stash per house with matching points and variety', () => {
    const rnd = seeded(42);
    const stashes = generateRoundStashes(rnd);
    expect(stashes).toHaveLength(8);
    let total = 0;
    const colors = new Set<MushroomColor>();
    for (const stash of stashes) {
      expect(stash.length).toBeGreaterThanOrEqual(2);
      expect(stash.length).toBeLessThanOrEqual(3);
      total += stash.length;
      for (const entry of stash) {
        colors.add(entry.color);
        expect(entry.points).toBe(entry.color === 'red' ? 20 : 10);
      }
    }
    expect(total).toBeGreaterThanOrEqual(16);
    expect(total).toBeLessThanOrEqual(24);
    expect(colors.has('red')).toBe(true);
    expect(colors.has('green')).toBe(true);
  });

  it('is deterministic for a fixed RNG and produces both counts and colors across seeds', () => {
    expect(generateRoundStashes(seeded(7))).toEqual(generateRoundStashes(seeded(7)));
    expect(generateRoundStashes(seeded(7))).not.toEqual(generateRoundStashes(seeded(8)));
    const counts = new Set<number>();
    const colors = new Set<MushroomColor>();
    for (let seed = 1; seed <= 20; seed += 1) {
      for (const stash of generateRoundStashes(seeded(seed))) {
        counts.add(stash.length);
        for (const entry of stash) colors.add(entry.color);
      }
    }
    expect([...counts].sort()).toEqual([2, 3]);
    expect([...colors].sort()).toEqual(['green', 'red']);
  });

  it('forces a red into an all-green round and a green into an all-red round', () => {
    const allGreen = generateRoundStashes(() => 0.99);
    const allGreenColors = allGreen.flat().map((e) => e.color);
    expect(allGreenColors.filter((c) => c === 'red')).toHaveLength(1);
    expect(allGreenColors.filter((c) => c === 'green').length).toBeGreaterThan(10);
    const forcedRed = allGreen[allGreen.length - 1]![allGreen[allGreen.length - 1]!.length - 1]!;
    expect(forcedRed).toEqual({ color: 'red', points: 20 });

    const allRed = generateRoundStashes(() => 0);
    const allRedColors = allRed.flat().map((e) => e.color);
    expect(allRedColors.filter((c) => c === 'green')).toHaveLength(1);
    expect(allRedColors.filter((c) => c === 'red').length).toBeGreaterThan(10);
    expect(allRed[0]![0]).toEqual({ color: 'green', points: 10 });
    expect(allRed[0]).toHaveLength(2);
  });

  it('supports reduced house counts and empty input', () => {
    expect(generateRoundStashes(() => 0.7, 0)).toEqual([]);
    const one = generateRoundStashes(() => 0, 1);
    expect(one).toHaveLength(1);
    expect(one[0]!.map((e) => e.color)).toEqual(['green', 'red']);
    expect(generateRoundStashes(seeded(3), 3)).toHaveLength(3);
  });
});

describe('scores & attack penalty', () => {
  it('adds +10 green and +20 red cumulatively without mutating the input', () => {
    const start = initialScores();
    expect(Object.keys(start).sort()).toEqual([...PLAYER_IDS].sort());
    expect(Object.values(start).every((v) => v === 0)).toBe(true);
    let score = applyCollect(start, 'mario', 'green');
    expect(start.mario).toBe(0);
    score = applyCollect(score, 'mario', 'green');
    expect(score.mario).toBe(20);
    score = applyCollect(score, 'mario', 'red');
    expect(score.mario).toBe(40);
    expect(score.luigi).toBe(0);
    const other = applyCollect(score, 'luigi', 'red');
    expect(other.luigi).toBe(20);
    expect(other.mario).toBe(40);
    expect(other).not.toBe(score);
  });

  it('wipes the attacker\'s whole cumulative score to 0 and leaves the other player untouched', () => {
    const score = { ...heroMap(0), mario: 70, luigi: 50, peach: 999 };
    const wiped = applyAttackPenalty(score, 'mario');
    expect(wiped.mario).toBe(0);
    expect(wiped.luigi).toBe(50);
    expect(wiped.peach).toBe(999);
    expect(score.mario).toBe(70);
    expect(wiped).not.toBe(score);
    const again = applyAttackPenalty(wiped, 'mario');
    expect(again.mario).toBe(0);
    expect(again.luigi).toBe(50);
    const luigiWiped = applyAttackPenalty(wiped, 'luigi');
    expect(luigiWiped.luigi).toBe(0);
    expect(luigiWiped.mario).toBe(0);
  });

  it('treats malformed scores safely in collect / HUD helpers', () => {
    const weird = { ...heroMap(0), mario: -15, luigi: Number.NaN };
    expect(applyCollect(weird, 'mario', 'green').mario).toBe(10);
    expect(applyCollect(weird, 'luigi', 'red').luigi).toBe(20);
  });

  it('decides the winner by cumulative points with draws on equal scores', () => {
    const base = heroMap(0);
    expect(winnerByPoints({ ...base, mario: 30, luigi: 20 }, 'mario', 'luigi')).toBe('mario');
    expect(winnerByPoints({ ...base, mario: 20, luigi: 30 }, 'mario', 'luigi')).toBe('luigi');
    expect(winnerByPoints({ ...base, mario: 30, luigi: 30 }, 'mario', 'luigi')).toBe('draw');
    expect(winnerByPoints(base, 'mario', 'luigi')).toBe('draw');
    // inactive heroes' points never matter.
    expect(winnerByPoints({ ...base, peach: 500, bowser: 400, mario: 10, luigi: 20 }, 'mario', 'luigi')).toBe('luigi');
    expect(winnerByPoints({ ...base, waluigi: 100, luigi: 20 }, 'daisy', 'luigi')).toBe('luigi');
    expect(winnerByPoints({ ...base, mario: 5, luigi: -5 }, 'mario', 'luigi')).toBe('mario');
    expect(winnerByPoints({ ...base, mario: 0, luigi: -5 }, 'mario', 'luigi')).toBe('draw');
  });
});

// ---------------------------------------------------------------- knocking / action resolution

describe('knocking rules', () => {
  it('canKnockHouse: knock phase only, closed house 1..8, player not yet knocked', () => {
    const none = noKnocks();
    const one: KnockTracker = { left: 2, right: null };
    expect(canKnockHouse('knock', none, 'left', 1, [])).toBe(true);
    expect(canKnockHouse('knock', none, 'right', 8, new Set())).toBe(true);
    expect(canKnockHouse('knock', one, 'left', 3, [])).toBe(false);
    expect(canKnockHouse('knock', one, 'right', 3, [])).toBe(true);
    expect(canKnockHouse('knock', one, 'right', 2, [2])).toBe(false);
    expect(canKnockHouse('knock', none, 'left', 2, [2])).toBe(false);
    expect(canKnockHouse('knock', none, 'left', 0, [])).toBe(false);
    expect(canKnockHouse('knock', none, 'left', 9, [])).toBe(false);
    expect(canKnockHouse('knock', none, 'left', 2.5, [])).toBe(false);
    expect(canKnockHouse('knock', none, 'left', Number.NaN, [])).toBe(false);
    for (const phase of ['intro', 'collect', 'noKnock', 'roundEnd'] as const) {
      expect(canKnockHouse(phase, none, 'left', 1, [])).toBe(false);
    }
  });

  it('ends the knock phase early only when both players knocked, timeout needs at least one knock', () => {
    expect(knockEndsEarly({ left: 1, right: null })).toBe(false);
    expect(knockEndsEarly({ left: null, right: 4 })).toBe(false);
    expect(knockEndsEarly({ left: 1, right: 4 })).toBe(true);
    expect(knockEndsEarly({ left: 1, right: 1 })).toBe(true);
    expect(knockTimeoutTransition({ left: null, right: null })).toBe('noKnock');
    expect(knockTimeoutTransition({ left: 2, right: null })).toBe('collect');
    expect(knockTimeoutTransition({ left: null, right: 7 })).toBe('collect');
    expect(knockTimeoutTransition({ left: 3, right: 6 })).toBe('collect');
  });

  it('finds the nearest closed or open door within the knock radius (tie -> lower number)', () => {
    const house = getHouse(3)!;
    expect(nearestDoorHouse(house.doorX, house.doorY, [], false)?.number).toBe(3);
    expect(nearestDoorHouse(house.doorX + KNOCK_RADIUS, house.doorY, [], false)?.number).toBe(3);
    expect(nearestDoorHouse(house.doorX + KNOCK_RADIUS + 0.01, house.doorY, [], false)).toBeNull();
    expect(nearestDoorHouse(house.doorX, house.doorY, [3], false)).toBeNull();
    expect(nearestDoorHouse(house.doorX, house.doorY, [3], true)?.number).toBe(3);
    expect(nearestDoorHouse(house.doorX, house.doorY, new Set([1, 2]), true)).toBeNull();
    expect(nearestDoorHouse(640, 362, [], false)).toBeNull();
    // Midpoint between doors 1 (190,188) and 2 (490,188) with a generous radius is equidistant -> house 1.
    expect(nearestDoorHouse(340, 188, [], false, 200)?.number).toBe(1);
    // Midpoint between doors 6 (490,608) and 7 (790,608) -> house 6.
    expect(nearestDoorHouse(640, 608, [], false, 200)?.number).toBe(6);
  });

  it('promptHouse only shows for an unknocked player at a closed door during knock phase', () => {
    const h1 = getHouse(1)!;
    const h2 = getHouse(2)!;
    expect(promptHouse('knock', null, h1.doorX, h1.doorY, [])?.number).toBe(1);
    expect(promptHouse('knock', 3, h2.doorX, h2.doorY, [3])).toBeNull();
    expect(promptHouse('intro', null, h1.doorX, h1.doorY, [])).toBeNull();
    expect(promptHouse('collect', null, h1.doorX, h1.doorY, [])).toBeNull();
    expect(promptHouse('knock', null, h1.doorX, h1.doorY, [1])).toBeNull();
    expect(promptHouse('knock', null, 640, 362, [])).toBeNull();
    // Near an open house with no knock yet -> no safe-knock prompt.
    expect(promptHouse('knock', null, getHouse(5)!.doorX, getHouse(5)!.doorY, [5, 6])).toBeNull();
  });

  it('resolveAction gives a safe knock at every closed door during knock phase', () => {
    for (const house of HOUSES) {
      expect(resolveAction('knock', null, house.doorX, house.doorY, [])).toEqual({ kind: 'knock', houseNumber: house.number });
      expect(resolveAction('knock', null, house.doorX + 10, house.doorY - 8, [])).toEqual({ kind: 'knock', houseNumber: house.number });
    }
    // An opened house is no longer a door: no mushroom in reach -> harmless whiff.
    expect(resolveAction('knock', null, getHouse(1)!.doorX, getHouse(1)!.doorY, [1])).toEqual({ kind: 'whiff' });
  });

  it('knocking takes precedence over any nearby mushroom (safe knock, never a penalty)', () => {
    for (const house of HOUSES) {
      const near: AttackTarget[] = [
        { id: 1, x: house.doorX + 4, y: house.doorY + 6, state: 'ready', color: 'green' },
        { id: 2, x: house.doorX - 8, y: house.doorY + 10, state: 'spawning', color: 'red' },
      ];
      expect(resolveAction('knock', null, house.doorX, house.doorY, [], near)).toEqual({ kind: 'knock', houseNumber: house.number });
      // Still inside knock radius with a mushroom in reach -> knock wins.
      expect(resolveAction('knock', null, house.doorX + KNOCK_RADIUS - 1, house.doorY, [], near).kind).toBe('knock');
    }
    // Just outside knock radius with a mushroom in attack reach: the swing hits it (attack, not knock).
    const h2 = getHouse(2)!;
    const x = h2.doorX + KNOCK_RADIUS + 2;
    const m: AttackTarget = { id: 7, x: x + 10, y: h2.doorY, state: 'ready' };
    const out = resolveAction('knock', null, x, h2.doorY, [], [m]);
    expect(out.kind).toBe('attack');
    if (out.kind === 'attack') expect(out.hits.map((h) => h.id)).toEqual([7]);
  });

  it('swings harmlessly (whiff) when no active mushroom is in reach, in every non-knock situation', () => {
    const h1 = getHouse(1)!;
    const h3 = getHouse(3)!;
    // knock phase: away from any door, at an opened house, outside the radius, or after already knocking
    expect(resolveAction('knock', null, 640, 362, [], [])).toEqual({ kind: 'whiff' });
    expect(resolveAction('knock', null, h1.doorX + KNOCK_RADIUS + 1, h1.doorY, [], [])).toEqual({ kind: 'whiff' });
    expect(resolveAction('knock', null, h1.doorX, h1.doorY, [1], [])).toEqual({ kind: 'whiff' });
    expect(resolveAction('knock', 1, h3.doorX, h3.doorY, [1], [])).toEqual({ kind: 'whiff' });
    expect(resolveAction('knock', 1, 640, 362, [], [])).toEqual({ kind: 'whiff' });
    // non-knock phases, even standing right at a closed door, with no mushroom nearby
    for (const phase of ['intro', 'collect', 'noKnock', 'roundEnd'] as const) {
      expect(resolveAction(phase, null, h1.doorX, h1.doorY, [], [])).toEqual({ kind: 'whiff' });
      expect(resolveAction(phase, null, 640, 362, [], [])).toEqual({ kind: 'whiff' });
    }
    // empty-air swing while a far-away mushroom exists elsewhere (outside ATTACK_RADIUS)
    const far: AttackTarget[] = [{ id: 1, x: 640 + ATTACK_RADIUS + 1, y: 362, state: 'ready' }];
    expect(resolveAction('collect', null, 640, 362, [], far)).toEqual({ kind: 'whiff' });
  });

  it('ATTACK_RADIUS >= COLLECT_RADIUS; mushroomsInAttackRange counts only active mushrooms inside the exact radius', () => {
    expect(ATTACK_RADIUS).toBe(60);
    expect(ATTACK_RADIUS).toBeGreaterThanOrEqual(COLLECT_RADIUS);
    expect(ATTACK_SWING_MS).toBe(420);
    const at = (id: number, dx: number, dy: number, state: AttackTarget['state'] = 'ready'): AttackTarget => ({ id, x: 200 + dx, y: 200 + dy, state });
    // exact boundary is inclusive; just outside is excluded
    expect(mushroomsInAttackRange(200, 200, [at(1, ATTACK_RADIUS, 0)]).map((m) => m.id)).toEqual([1]);
    expect(mushroomsInAttackRange(200, 200, [at(1, ATTACK_RADIUS + 0.01, 0)])).toEqual([]);
    expect(mushroomsInAttackRange(200, 200, [at(1, -ATTACK_RADIUS, 0)]).map((m) => m.id)).toEqual([1]);
    // 3-4-5 diagonal at exactly 60 px (36, 48) counts; 0.05 px further does not
    expect(mushroomsInAttackRange(200, 200, [at(1, 36, 48)]).map((m) => m.id)).toEqual([1]);
    expect(mushroomsInAttackRange(200, 200, [at(1, 36.03, 48.04)])).toEqual([]);
    // active states count, collected/gone are ignored
    const states: AttackTarget['state'][] = ['spawning', 'ready', 'collecting', 'collected', 'gone'];
    const all = states.map((state, i) => at(i + 1, 10, i * 2, state));
    expect(mushroomsInAttackRange(200, 200, all).map((m) => m.id)).toEqual([1, 2, 3]);
    expect(isActiveMushroomState('spawning')).toBe(true);
    expect(isActiveMushroomState('ready')).toBe(true);
    expect(isActiveMushroomState('collecting')).toBe(true);
    expect(isActiveMushroomState('collected')).toBe(false);
    expect(isActiveMushroomState('gone')).toBe(false);
    // stable ordering: nearest first, then lower id on ties
    const mixed = [at(5, 40, 0), at(2, 40, 0), at(3, 15, 0), at(9, 60, 0)];
    expect(mushroomsInAttackRange(200, 200, mixed).map((m) => m.id)).toEqual([3, 2, 5, 9]);
    // custom radius override, non-finite inputs, empty list
    expect(mushroomsInAttackRange(200, 200, [at(1, 25, 0)], 20)).toEqual([]);
    expect(mushroomsInAttackRange(Number.NaN, 200, [at(1, 0, 0)])).toEqual([]);
    expect(mushroomsInAttackRange(200, 200, [])).toEqual([]);
  });

  it('resolveAction attacks (with every hit mushroom) whenever an active mushroom is within ATTACK_RADIUS', () => {
    const hero = { x: 300, y: 300 };
    const ready: AttackTarget = { id: 11, x: 300, y: 300 + COLLECT_RADIUS, state: 'ready', color: 'green' };
    const spawning: AttackTarget = { id: 12, x: 300 + 30, y: 300 + 30, state: 'spawning', color: 'red' };
    const collecting: AttackTarget = { id: 13, x: 300 - 50, y: 300, state: 'collecting', color: 'green' };
    const collected: AttackTarget = { id: 14, x: 300 + 5, y: 300, state: 'collected', color: 'green' };
    const gone: AttackTarget = { id: 15, x: 300 + 6, y: 300, state: 'gone', color: 'red' };
    const far: AttackTarget = { id: 16, x: 300 + ATTACK_RADIUS + 5, y: 300, state: 'ready', color: 'red' };

    const readyOnly = resolveAction('collect', null, hero.x, hero.y, [], [ready, collected, gone, far]);
    expect(readyOnly.kind).toBe('attack');
    if (readyOnly.kind === 'attack') expect(readyOnly.hits.map((h) => h.id)).toEqual([11]);

    // spawning and collecting count too; nearest-first order among all in-range hits
    const many = resolveAction('collect', null, hero.x, hero.y, [], [collecting, ready, spawning, collected, gone, far]);
    expect(many.kind).toBe('attack');
    if (many.kind === 'attack') expect(many.hits.map((h) => h.id)).toEqual([11, 12, 13]);

    // every non-knock context hits the same way when a mushroom is in reach
    for (const phase of ['intro', 'collect', 'noKnock', 'roundEnd'] as const) {
      const out = resolveAction(phase, null, hero.x, hero.y, [], [ready]);
      expect(out.kind).toBe('attack');
      if (out.kind === 'attack') expect(out.hits.map((h) => h.id)).toEqual([11]);
    }
    // knock phase away from doors / at an opened house / second press near own spawned mushrooms
    const h1 = getHouse(1)!;
    const opened: AttackTarget = { id: 21, x: h1.doorX + 30, y: h1.doorY + 40, state: 'ready', color: 'red' };
    const atOpened = resolveAction('knock', null, h1.doorX + 20, h1.doorY + 30, [1], [opened]);
    expect(atOpened.kind).toBe('attack');
    if (atOpened.kind === 'attack') expect(atOpened.hits.map((h) => h.id)).toEqual([21]);
    const secondPress = resolveAction('knock', 1, h1.doorX + 20, h1.doorY + 30, [1], [opened]);
    expect(secondPress.kind).toBe('attack');
    if (secondPress.kind === 'attack') expect(secondPress.hits.map((h) => h.id)).toEqual([21]);
    const roadPress = resolveAction('knock', null, 640, 362, [], [{ id: 30, x: 640 + 55, y: 362, state: 'spawning', color: 'green' }]);
    expect(roadPress.kind).toBe('attack');
    if (roadPress.kind === 'attack') expect(roadPress.hits.map((h) => h.id)).toEqual([30]);
  });

  it('hits are read-only: resolveAction never collects, removes or advances mushrooms', () => {
    const mushrooms: AttackTarget[] = [
      { id: 1, x: 500, y: 500, state: 'ready', color: 'green' },
      { id: 2, x: 510, y: 500, state: 'collecting', color: 'red' },
    ];
    const snapshot = JSON.parse(JSON.stringify(mushrooms)) as AttackTarget[];
    const out = resolveAction('collect', null, 505, 500, [], mushrooms);
    expect(out.kind).toBe('attack');
    if (out.kind === 'attack') expect(out.hits.map((h) => h.id)).toEqual([1, 2]);
    expect(mushrooms).toEqual(snapshot);
    // a swing never pays points: the penalty only zeroes the attacker, it never adds any
    const score = { ...heroMap(0), mario: 30, luigi: 40 };
    const afterHit = applyAttackPenalty(score, 'mario');
    expect(afterHit.mario).toBe(0);
    expect(afterHit.luigi).toBe(40);
    expect(applyAttackPenalty({ ...heroMap(0), mario: 0, luigi: 40 }, 'mario')).toEqual({ ...heroMap(0), mario: 0, luigi: 40 });
  });

  it('keeps mushroom-hit and harmless-whiff feedback copy clear', () => {
    expect(ATTACK_BANNER_TITLE).toBe('NO ATTACKING!');
    expect(attackBannerSub('Mario')).toBe('POINTS WIPED! MARIO · HIT A MUSHROOM!');
    expect(attackBannerSub('Mario', 1)).toContain('POINTS WIPED!');
    expect(attackBannerSub('Mario', 1)).toContain('MARIO');
    expect(attackBannerSub('Bowser', 1)).toContain('HIT A MUSHROOM!');
    expect(attackBannerSub('Peach', 2)).toBe('POINTS WIPED! PEACH · HIT 2 MUSHROOMS!');
    expect(attackBannerSub('Luigi', 0)).toContain('HIT A MUSHROOM!');
    expect(WHIFF_FLOATER).toBe('WHIFF!');
    expect(penaltyFloater(50)).toBe('-50 PTS!');
    expect(penaltyFloater(0)).toBe('0 PTS!');
  });

  it('builds knock and collect status copy', () => {
    expect(knockStatusText(noKnocks())).toBe('P1: KNOCK A DOOR! · P2: KNOCK A DOOR!');
    expect(knockStatusText({ left: 3, right: null })).toBe('P1 KNOCKED #3 · P2: KNOCK A DOOR!');
    expect(knockStatusText({ left: null, right: 7 })).toBe('P2 KNOCKED #7 · P1: KNOCK A DOOR!');
    expect(knockStatusText({ left: 3, right: 7 })).toBe('P1 KNOCKED #3 · P2 KNOCKED #7!');
    expect(collectStatusText(5, 0)).toContain('5 LEFT');
    expect(collectStatusText(2, 1)).toContain('WAIT 1s');
    expect(collectStatusText(-3, 0)).toContain('0 LEFT');
  });
});

// ---------------------------------------------------------------- phases & HUD

describe('phases, timers & rounds', () => {
  it('pins the lobby/gameplay timing constants', () => {
    expect(KNOCK_MS).toBe(10000);
    expect(COLLECT_MS).toBe(20000);
    expect(MUSHROOM_WAIT_MS).toBe(1000);
    expect(TOTAL_ROUNDS).toBe(4);
    expect(INTRO_MS).toBeGreaterThanOrEqual(1200);
    expect(INTRO_MS).toBeLessThanOrEqual(1500);
    expect(ROUND_END_MS).toBe(1000);
    expect(NO_KNOCK_MS).toBeGreaterThanOrEqual(600);
    expect(MAX_HP).toBe(5);
    expect(FINISH_REASON).toBe('4 rounds complete');
    expect(PHASE_MS).toEqual({ intro: INTRO_MS, knock: KNOCK_MS, collect: COLLECT_MS, noKnock: NO_KNOCK_MS, roundEnd: ROUND_END_MS });
  });

  it('maps HUD time per phase: knock/collect count down, intro shows the full knock clock, beats show 0', () => {
    expect(hudTimeForPhase('intro', 123)).toBe(KNOCK_MS);
    expect(hudTimeForPhase('knock', 4321)).toBe(4321);
    expect(hudTimeForPhase('knock', -50)).toBe(0);
    expect(hudTimeForPhase('knock', 99999)).toBe(KNOCK_MS);
    expect(hudTimeForPhase('collect', 19999)).toBe(19999);
    expect(hudTimeForPhase('collect', 25000)).toBe(COLLECT_MS);
    expect(hudTimeForPhase('noKnock', 800)).toBe(0);
    expect(hudTimeForPhase('roundEnd', 700)).toBe(0);
    expect(hudTimeForPhase('knock', Number.NaN)).toBe(0);
  });

  it('builds round-chip and intro-banner copy', () => {
    expect(phaseChipText(1, 'intro')).toBe('ROUND 1 / 4 · GET READY!');
    expect(phaseChipText(2, 'knock')).toBe('ROUND 2 / 4 · KNOCK A DOOR!');
    expect(phaseChipText(3, 'collect')).toBe('ROUND 3 / 4 · COLLECT MUSHROOMS!');
    expect(phaseChipText(4, 'noKnock')).toBe('ROUND 4 / 4 · NO KNOCKS!');
    expect(phaseChipText(4, 'roundEnd')).toBe('ROUND 4 / 4 · ROUND DONE!');
    expect(introTitle(1)).toBe('ROUND 1 / 4 · MUSHROOM HUNT!');
    expect(introTitle(4)).toBe('ROUND 4 / 4 · MUSHROOM HUNT!');
    expect(roundEndBannerSub('Mario', 40, 'Luigi', 20)).toBe('P1 MARIO 40 · P2 LUIGI 20');
  });

  it('plays exactly 4 rounds then finishes', () => {
    let round: number | null = 1;
    const played: number[] = [];
    while (round !== null) {
      played.push(round);
      round = nextRound(round);
    }
    expect(played).toEqual([1, 2, 3, 4]);
    expect(nextRound(0)).toBe(1);
    expect(nextRound(Number.NaN)).toBe(1);
    expect(nextRound(4)).toBeNull();
    expect(nextRound(5)).toBeNull();
  });

  it('builds HUD snapshots with six hero keys: active 5/5 hearts + scores, inactive zero', () => {
    const roster = { leftHero: 'bowser' as PlayerId, rightHero: 'waluigi' as PlayerId };
    const score = { ...heroMap(0), bowser: 40, waluigi: 25, mario: 99 };
    const hud = buildHud('knock', 7500, score, roster);
    expect(Object.keys(hud.score).sort()).toEqual([...PLAYER_IDS].sort());
    expect(hud.score.bowser).toBe(40);
    expect(hud.score.waluigi).toBe(25);
    expect(hud.score.mario).toBe(0);
    expect(hud.hp.bowser).toBe(5);
    expect(hud.hp.waluigi).toBe(5);
    expect(hud.hp.mario).toBe(0);
    expect(hud.maxHp.bowser).toBe(5);
    expect(hud.maxHp.mario).toBe(0);
    expect(hud.timeLeftMs).toBe(7500);
    const initial = initialHud(roster);
    expect(initial.timeLeftMs).toBe(KNOCK_MS);
    expect(initial.hp.bowser).toBe(5);
    expect(initial.score.waluigi).toBe(0);
    expect(buildHud('roundEnd', 500, score, roster).timeLeftMs).toBe(0);
    expect(buildHud('collect', 19000, { ...heroMap(0), bowser: Number.NaN }, roster).score.bowser).toBe(0);
  });

  it('exposes roster names/colors for all six heroes', () => {
    for (const id of ['mario', 'luigi', 'peach', 'daisy', 'bowser', 'waluigi'] as const) {
      expect(PLAYER_IDS).toContain(id);
      expect(PLAYERS[id].name.length).toBeGreaterThan(0);
      expect(PLAYERS[id].color).toMatch(/^#[0-9a-f]{6}$/i);
    }
  });
});

// ---------------------------------------------------------------- collecting

describe('collection (1 s wait per mushroom)', () => {
  it('starts on the nearest in-range mushroom and fills progress over 1 s, collecting at >= 1000 ms', () => {
    const m = mush(1, 110, 100);
    let res = stepCollection([P1], [m], 400);
    expect(res.collected).toEqual([]);
    expect(res.mushrooms[0]).toMatchObject({ state: 'collecting', collectorId: 'mario', progressMs: 400 });
    res = stepCollection([P1], res.mushrooms, 400);
    expect(res.mushrooms[0].progressMs).toBe(800);
    expect(res.collected).toEqual([]);
    res = stepCollection([P1], res.mushrooms, 199);
    expect(res.mushrooms[0].progressMs).toBe(999);
    expect(res.collected).toEqual([]);
    res = stepCollection([P1], res.mushrooms, 1);
    expect(res.collected).toEqual([{ id: 1, side: 'left', playerId: 'mario' }]);
    expect(res.mushrooms[0]).toMatchObject({ state: 'collected', progressMs: 1000, collectorId: 'mario' });
  });

  it('resets progress to 0 when the hero leaves range and restarts from zero on return', () => {
    const m = mush(1, 110, 100);
    let state = stepCollection([P1], [m], 600).mushrooms;
    expect(state[0].progressMs).toBe(600);
    const far: CollectPlayer = { ...P1, x: 110 + COLLECT_RADIUS + 5, y: 100 };
    state = stepCollection([far], state, 100).mushrooms;
    expect(state[0]).toMatchObject({ state: 'ready', progressMs: 0, collectorId: null });
    let res = stepCollection([P1], state, 500);
    expect(res.mushrooms[0]).toMatchObject({ state: 'collecting', collectorId: 'mario', progressMs: 500 });
    res = stepCollection([P1], res.mushrooms, 499);
    expect(res.collected).toEqual([]);
    res = stepCollection([P1], res.mushrooms, 1);
    expect(res.collected).toHaveLength(1);
  });

  it('collects only inside COLLECT_RADIUS (edge inclusive)', () => {
    const edge = mush(1, 100 + COLLECT_RADIUS, 100);
    expect(COLLECT_RADIUS).toBe(40);
    expect(stepCollection([P1], [edge], 100).mushrooms[0].state).toBe('collecting');
    const outside = mush(2, 100 + COLLECT_RADIUS + 0.5, 100);
    expect(stepCollection([P1], [outside], 100).mushrooms[0].state).toBe('ready');
  });

  it('each hero works on at most one mushroom at a time: nearest first, then the next', () => {
    const near = mush(1, 118, 100);
    const farther = mush(2, 130, 100);
    let res = stepCollection([P1], [farther, near], 300);
    expect(res.mushrooms.find((m) => m.id === 1)).toMatchObject({ state: 'collecting', progressMs: 300 });
    expect(res.mushrooms.find((m) => m.id === 2)).toMatchObject({ state: 'ready', progressMs: 0, collectorId: null });
    res = stepCollection([P1], res.mushrooms, 700);
    expect(res.collected).toEqual([{ id: 1, side: 'left', playerId: 'mario' }]);
    expect(res.mushrooms.find((m) => m.id === 2)?.state).toBe('ready');
    res = stepCollection([P1], res.mushrooms, 1000);
    expect(res.mushrooms.find((m) => m.id === 2)).toMatchObject({ state: 'collected', collectorId: 'mario', progressMs: 1000 });
    expect(res.collected).toEqual([{ id: 2, side: 'left', playerId: 'mario' }]);
    expect(res.mushrooms.find((m) => m.id === 1)?.state).toBe('collected');
  });

  it('ties on an equidistant mushroom go to P1/left, and the closer hero wins', () => {
    const m = mush(1, 115, 100);
    const left: CollectPlayer = { side: 'left', id: 'peach', x: 100, y: 100 };
    const rightTie: CollectPlayer = { side: 'right', id: 'daisy', x: 130, y: 100 };
    const tie = stepCollection([rightTie, left], [m], 200);
    expect(tie.mushrooms[0]).toMatchObject({ state: 'collecting', collectorId: 'peach' });
    const rightCloser: CollectPlayer = { side: 'right', id: 'daisy', x: 120, y: 100 };
    const closer = stepCollection([left, rightCloser], [m], 200);
    expect(closer.mushrooms[0]).toMatchObject({ state: 'collecting', collectorId: 'daisy' });
    expect(closer.mushrooms[0].progressMs).toBe(200);
  });

  it('two heroes collect two mushrooms independently in their own colours/points', () => {
    const m1 = mush(1, 110, 100);
    const m2 = mush(2, 130, 100);
    let state = stepCollection([P1, P2], [m1, m2], 500).mushrooms;
    expect(state[0]).toMatchObject({ state: 'collecting', collectorId: 'mario', progressMs: 500 });
    expect(state[1]).toMatchObject({ state: 'collecting', collectorId: 'luigi', progressMs: 500 });
    const res = stepCollection([P1, P2], state, 500);
    expect(res.collected).toEqual([
      { id: 1, side: 'left', playerId: 'mario' },
      { id: 2, side: 'right', playerId: 'luigi' },
    ]);
    state = res.mushrooms;
    let score = initialScores();
    for (const ev of res.collected) score = applyCollect(score, ev.playerId, ev.id === 1 ? 'green' : 'red');
    expect(score.mario).toBe(10);
    expect(score.luigi).toBe(20);
  });

  it('an active collector keeps the mushroom (sticky) even if the other hero steps closer', () => {
    const m = mush(1, 115, 100);
    let state = stepCollection([P1, P2], [m], 400).mushrooms;
    expect(state[0].collectorId).toBe('mario');
    const rightVeryClose: CollectPlayer = { ...P2, x: 117, y: 100 };
    const res = stepCollection([P1, rightVeryClose], state, 400);
    expect(res.mushrooms[0]).toMatchObject({ state: 'collecting', collectorId: 'mario', progressMs: 800 });
    const done = stepCollection([P1, rightVeryClose], res.mushrooms, 200);
    expect(done.collected).toEqual([{ id: 1, side: 'left', playerId: 'mario' }]);
    expect(done.mushrooms[0].collectorId).toBe('mario');
  });

  it('if the collector leaves, the other in-range hero takes over from 0 progress', () => {
    const m = mush(1, 115, 100);
    let state = stepCollection([P1, P2], [m], 700).mushrooms;
    expect(state[0]).toMatchObject({ collectorId: 'mario', progressMs: 700 });
    const p1Far: CollectPlayer = { ...P1, x: 0, y: 0 };
    const res = stepCollection([p1Far, P2], state, 300);
    expect(res.collected).toEqual([]);
    expect(res.mushrooms[0]).toMatchObject({ state: 'collecting', collectorId: 'luigi', progressMs: 300 });
    state = stepCollection([p1Far, P2], res.mushrooms, 699).mushrooms;
    expect(state[0].progressMs).toBe(999);
    const done = stepCollection([p1Far, P2], state, 1);
    expect(done.collected).toEqual([{ id: 1, side: 'right', playerId: 'luigi' }]);
  });

  it('ignores spawning / collected / gone mushrooms and leaves them untouched', () => {
    const mushrooms: CollectMushroom[] = [
      mush(1, 105, 100, { state: 'spawning' }),
      mush(2, 108, 100, { state: 'collected', progressMs: 1000, collectorId: 'mario' }),
      mush(3, 110, 100, { state: 'gone', progressMs: 0 }),
      mush(4, 112, 100, { state: 'ready' }),
    ];
    const res = stepCollection([P1], mushrooms, 1000);
    expect(res.collected).toEqual([{ id: 4, side: 'left', playerId: 'mario' }]);
    expect(res.mushrooms[0]).toEqual(mushrooms[0]);
    expect(res.mushrooms[1]).toEqual(mushrooms[1]);
    expect(res.mushrooms[2]).toEqual(mushrooms[2]);
    expect(res.mushrooms[3]).toMatchObject({ state: 'collected', progressMs: 1000 });
  });

  it('never mutates its inputs, handles zero/negative/NaN dt and missing players', () => {
    const m = mush(1, 110, 100);
    const input = [m];
    const res = stepCollection([P1], input, 250);
    expect(input[0]).toEqual(mush(1, 110, 100));
    expect(res.mushrooms[0]).not.toBe(m);
    const zero = stepCollection([P1], [{ ...m }], 0);
    expect(zero.mushrooms[0]).toMatchObject({ state: 'collecting', collectorId: 'mario', progressMs: 0 });
    expect(stepCollection([P1], zero.mushrooms, -500).mushrooms[0].progressMs).toBe(0);
    expect(stepCollection([P1], zero.mushrooms, Number.NaN).mushrooms[0].progressMs).toBe(0);
    const nobody = stepCollection([], [m], 1000);
    expect(nobody.collected).toEqual([]);
    expect(nobody.mushrooms[0]).toMatchObject({ state: 'ready', progressMs: 0, collectorId: null });
  });

  it('supports custom radius / wait and reports collect progress + wait labels', () => {
    const m = mush(1, 100 + 20, 100);
    expect(stepCollection([P1], [m], 500, { radius: 15 }).mushrooms[0].state).toBe('ready');
    const res = stepCollection([P1], [m], 500, { radius: 25, waitMs: 500 });
    expect(res.collected).toEqual([{ id: 1, side: 'left', playerId: 'mario' }]);
    expect(collectProgress(0)).toBe(0);
    expect(collectProgress(500)).toBe(0.5);
    expect(collectProgress(1500)).toBe(1);
    expect(collectProgress(Number.NaN)).toBe(0);
    expect(waitLabel(0)).toBe('WAIT 1s!');
    expect(waitLabel(400)).toBe('0.6s');
    expect(waitLabel(1000)).toBe('0.0s');
    expect(waitLabel(999)).toBe('0.1s');
  });

  it('ends collect when all mushrooms are collected or the timer hits 0 (all-collected wins ties)', () => {
    expect(remainingMushrooms([{ state: 'spawning' }, { state: 'ready' }, { state: 'collecting' }, { state: 'collected' }, { state: 'gone' }])).toBe(3);
    const alive = remainingMushrooms([{ state: 'ready' }, { state: 'collected' }, { state: 'gone' }]);
    expect(alive).toBe(1);
    expect(collectEndReason([{ state: 'ready' }], 5000)).toBeNull();
    expect(collectEndReason([{ state: 'collecting' }], 0.01)).toBeNull();
    expect(collectEndReason([{ state: 'ready' }], 0)).toBe('timeout');
    expect(collectEndReason([{ state: 'ready' }, { state: 'collected' }], -10)).toBe('timeout');
    expect(collectEndReason([{ state: 'collected' }, { state: 'gone' }], 9000)).toBe('allCollected');
    expect(collectEndReason([{ state: 'collected' }], 0)).toBe('allCollected');
    expect(collectEndReason([], 5000)).toBe('allCollected');
  });
});

// ---------------------------------------------------------------- mushroom spawn spots

describe('mushroom spawn spots', () => {
  it('spawns 2 and 3 walkable mushrooms in each house\'s front garden, spread out', () => {
    for (const house of HOUSES) {
      for (const count of [2, 3] as const) {
        const spots = spawnMushroomPositions(house, count, seeded(house.number * 10 + count));
        expect(spots).toHaveLength(count);
        for (const spot of spots) {
          expect(positionFree(spot.x, spot.y, MUSHROOM_RADIUS)).toBe(true);
          expect(spot.y).toBeGreaterThanOrEqual(house.doorY + 10);
          expect(spot.y).toBeLessThanOrEqual(house.y + 98);
          expect(Math.abs(spot.x - house.x)).toBeLessThanOrEqual(80);
          for (const other of HOUSES) expect(positionFree(spot.x, spot.y, 1, [other.body])).toBe(true);
        }
        for (let i = 0; i < spots.length; i += 1) {
          for (let j = i + 1; j < spots.length; j += 1) {
            expect(Math.hypot(spots[i]!.x - spots[j]!.x, spots[i]!.y - spots[j]!.y)).toBeGreaterThanOrEqual(40);
          }
        }
      }
    }
  });

  it('prefers spots away from heroes and falls back gracefully in a crowded garden', () => {
    const house = getHouse(4)!;
    const nearDoor: { x: number; y: number }[] = [{ x: house.x, y: house.y + 74 }];
    const spaced = spawnMushroomPositions(house, 3, seeded(5), nearDoor);
    expect(spaced).toHaveLength(3);
    for (const spot of spaced) expect(Math.hypot(spot.x - house.x, spot.y - (house.y + 74))).toBeGreaterThanOrEqual(58);
    // Cover every candidate spot with an "avoid" hero -> spacing/avoidance relax but count is still met.
    const everywhere = MUSHROOM_SPAWN_OFFSETS.map((o) => ({ x: house.x + o.x, y: house.y + o.y }));
    const crowded = spawnMushroomPositions(house, 3, () => 0.3, everywhere);
    expect(crowded).toHaveLength(3);
    for (const spot of crowded) expect(positionFree(spot.x, spot.y, MUSHROOM_RADIUS)).toBe(true);
    expect(spawnMushroomPositions(house, 0)).toEqual([]);
  });
});

// ---------------------------------------------------------------- input

describe('input sides & hints', () => {
  it('maps P1 to WASD+F and P2 to arrows+Numpad0 with 10 unique gameplay codes', () => {
    expect(SIDE_KEY_CODES.left).toEqual({
      up: ['KeyW'],
      down: ['KeyS'],
      left: ['KeyA'],
      right: ['KeyD'],
      action: ['KeyF'],
    });
    expect(SIDE_KEY_CODES.right).toEqual({
      up: ['ArrowUp'],
      down: ['ArrowDown'],
      left: ['ArrowLeft'],
      right: ['ArrowRight'],
      action: ['Numpad0'],
    });
    expect(GAMEPLAY_KEY_CODES).toHaveLength(10);
    expect(new Set(GAMEPLAY_KEY_CODES).size).toBe(10);
    expect(GAMEPLAY_KEY_CODES).not.toContain('KeyP');
    expect(GAMEPLAY_KEY_CODES).not.toContain('Escape');
    expect(GAMEPLAY_KEY_CODES).not.toContain('NumpadEnter');
  });

  it('resolves side input from held physical codes', () => {
    const held = new Set(['KeyW', 'KeyD', 'KeyF']);
    expect(sideInput(held, 'left')).toEqual({ up: true, down: false, left: false, right: true, action: true });
    expect(sideInput(held, 'right')).toEqual({ up: false, down: false, left: false, right: false, action: false });
    const held2 = new Set(['ArrowLeft', 'Numpad0']);
    expect(sideInput(held2, 'right')).toEqual({ up: false, down: false, left: true, right: false, action: true });
    expect(heroTag('left')).toBe('P1');
    expect(heroTag('right')).toBe('P2');
  });

  it('prints arrow-key hints and prompts without thin arrow glyphs', () => {
    expect(KNOCK_PROMPTS).toEqual({ left: 'F: KNOCK!', right: 'Num 0: KNOCK!' });
    expect(INTRO_HINTS.p1).toBe('P1  W A S D + F  KNOCK!');
    expect(INTRO_HINTS.p2).toBe('P2  ARROW KEYS + NUM 0  KNOCK!');
    expect(INTRO_HINTS.rule1).toBe('F / NUM 0 AT A DOOR = KNOCK');
    expect(INTRO_HINTS.rule2).toBe('ATTACKING A MUSHROOM = YOUR SCORE 0!');
    expect(INTRO_HINTS.rule3).toBe('SWINGING AT NOTHING IS HARMLESS!');
    for (const text of [INTRO_HINTS.p1, INTRO_HINTS.p2, INTRO_HINTS.rule1, INTRO_HINTS.rule2, INTRO_HINTS.rule3, KNOCK_PROMPTS.left, KNOCK_PROMPTS.right]) {
      expect(text).not.toMatch(/[←↑↓→]/);
    }
  });
});
