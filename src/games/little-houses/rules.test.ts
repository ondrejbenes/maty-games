import { describe, expect, it } from 'vitest';
import type { PlayerId, Scores } from '../../engine/types';
import {
  COLS,
  CONTACT_WINDUP_MS,
  DOOR,
  DOOR_OPEN_MS,
  FIGHT_END_MS,
  FIGHT_MS,
  HOUSE_COUNT,
  HOUSES,
  INTRO_MS,
  KNOCK_HOP_MS,
  KNOCK_RADIUS,
  LOTS,
  MAX_HP,
  NO_KNOCK_MS,
  OBSTACLES,
  PHASE_MS,
  PICK_MS,
  PLAZA_CELL,
  PLAZA_CENTER,
  PLAZA_FOUNTAIN,
  PLAYER_SPEED,
  PLAYER_RADIUS,
  RED_FINDER_BONUS,
  RED_HP,
  RED_MS,
  RESPAWN_MS,
  ROWS,
  SHIITAKE_HP,
  SHIITAKE_POINTS,
  SHIITAKE_RADIUS,
  SHIITAKE_SPAWN_OFFSETS,
  SPAWN_INVULN_MS,
  SPAWN_AVOID_DIST,
  SPAWNS,
  SPAWN_FACING,
  RED_KNOCKBACK_SPEED,
  SHIITAKE_KNOCKBACK_SPEED,
  SWAT,
  SWAT_REACH_PAD,
  TOTAL_ROUNDS,
  advanceContactWindup,
  applyRedFound,
  applyRedWipe,
  applyShiitakeKill,
  buildHud,
  canKnock,
  collectOpenedHouses,
  contactProgress,
  detourPlan,
  finderFor,
  getHouse,
  heroInput,
  heroMap,
  hudTimeForPhase,
  initialHud,
  moveVector,
  moveWithCollision,
  nearestClearedHouse,
  nearestKnockableHouse,
  nextFacing,
  nextRound,
  noKnocks,
  nudgeToWalkable,
  phaseChipText,
  pickRedHouse,
  pickStatusText,
  playerSpawn,
  positionFree,
  randomShiitakeCount,
  redFoundReason,
  redSpawnPoint,
  redSquishedReason,
  redWanderBounds,
  resolveAction,
  resolvePickOutcome,
  resolveSeason,
  rollShiitakeCounts,
  seasonTagline,
  shouldOpenDoors,
  shiitakeHp,
  shiitakeKillPoints,
  sideInput,
  spawnShiitakePositions,
  swatKnockback,
  swatRedKnockback,
  targetInSwatRange,
  targetsInSwatRange,
  validateTownLayout,
  type KnockState,
} from './rules';
import { PLAYER_IDS } from '../../engine/config';

/** Deterministic LCG so shuffled spawn picks are repeatable. */
function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

describe('town grid & houses', () => {
  it('builds 5x4 lots: 19 numbered houses plus one central plaza', () => {
    expect(COLS * ROWS).toBe(20);
    expect(LOTS).toHaveLength(20);
    expect(HOUSES).toHaveLength(HOUSE_COUNT);
    expect(HOUSE_COUNT).toBe(19);
    expect(LOTS.filter((lot) => lot.kind === 'plaza')).toHaveLength(1);
    expect(PLAZA_CELL).toEqual({ col: 2, row: 1 });
    expect(LOTS.find((lot) => lot.kind === 'plaza')?.number).toBe(0);
  });

  it('numbers houses 1..19 exactly once, each on its own cell', () => {
    expect(HOUSES.map((h) => h.number)).toEqual(Array.from({ length: 19 }, (_, i) => i + 1));
    const cells = new Set(LOTS.map((lot) => `${lot.col},${lot.row}`));
    expect(cells.size).toBe(20);
    for (const house of HOUSES) {
      expect(house.col).toBeGreaterThanOrEqual(0);
      expect(house.col).toBeLessThan(COLS);
      expect(house.row).toBeGreaterThanOrEqual(0);
      expect(house.row).toBeLessThan(ROWS);
    }
  });

  it('skips the plaza cell when numbering (row 1 reads 6, 7, [plaza], 8, 9)', () => {
    const row1 = LOTS.filter((lot) => lot.row === 1).sort((a, b) => a.col - b.col);
    expect(row1.map((lot) => lot.number)).toEqual([6, 7, 0, 8, 9]);
    expect(row1.map((lot) => lot.kind)).toEqual(['house', 'house', 'plaza', 'house', 'house']);
  });

  it('validates the fixed layout: no overlaps, doors inside bounds and outside bodies, unique doors', () => {
    expect(validateTownLayout()).toEqual([]);
    for (const house of HOUSES) {
      expect(house.doorX).toBe(house.x + DOOR.dx);
      expect(house.doorY).toBe(house.y + DOOR.dy);
      // The door point sits just in front of the wall; a hero can stand right on it.
      expect(positionFree(house.doorX, house.doorY + PLAYER_RADIUS - 8, PLAYER_RADIUS)).toBe(true);
      expect(Math.hypot(0, PLAYER_RADIUS - 8)).toBeLessThan(KNOCK_RADIUS);
      expect(positionFree(house.x, house.y, PLAYER_RADIUS)).toBe(false);
    }
  });

  it('looks houses up by number and gives each a palette variant 0..5', () => {
    expect(getHouse(1)?.number).toBe(1);
    expect(getHouse(19)?.row).toBe(3);
    expect(getHouse(19)?.col).toBe(4);
    expect(getHouse(0)).toBeUndefined();
    expect(getHouse(20)).toBeUndefined();
    for (const house of HOUSES) {
      expect(house.variant).toBeGreaterThanOrEqual(0);
      expect(house.variant).toBeLessThanOrEqual(5);
    }
  });

  it('keeps the plaza spawns walkable, apart and inside the plaza lot', () => {
    expect(SPAWNS.left.x).toBeLessThan(PLAZA_CENTER.x);
    expect(SPAWNS.right.x).toBeGreaterThan(PLAZA_CENTER.x);
    expect(SPAWNS.left.y).toBe(SPAWNS.right.y);
    expect(SPAWNS.right.x - SPAWNS.left.x).toBeGreaterThanOrEqual(PLAYER_RADIUS * 5);
    expect(positionFree(SPAWNS.left.x, SPAWNS.left.y, PLAYER_RADIUS)).toBe(true);
    expect(positionFree(SPAWNS.right.x, SPAWNS.right.y, PLAYER_RADIUS)).toBe(true);
    expect(SPAWNS.left.x).toBeGreaterThan(PLAZA_CENTER.x - 94 + PLAYER_RADIUS);
    expect(SPAWNS.right.x).toBeLessThan(PLAZA_CENTER.x + 94 - PLAYER_RADIUS);
  });

  it('places the fountain behind the spawns and lists 20 obstacles (19 houses + fountain)', () => {
    expect(PLAZA_FOUNTAIN.y + PLAZA_FOUNTAIN.h + PLAYER_RADIUS).toBeLessThanOrEqual(SPAWNS.left.y);
    expect(OBSTACLES).toHaveLength(20);
    expect(OBSTACLES).toContain(PLAZA_FOUNTAIN);
    expect(SPAWN_FACING).toEqual({ left: 1, right: -1 });
    for (const side of ['left', 'right'] as const) {
      expect(playerSpawn(side)).toEqual(SPAWNS[side]);
    }
  });
});

describe('movement & collision', () => {
  it('blocks walking through a house body and lets heroes slide along it', () => {
    const house = getHouse(1)!;
    // Start just left of the house, walk right into it: x stops at the left wall.
    const start = { x: house.body.x - 20, y: house.y };
    expect(positionFree(start.x, start.y, PLAYER_RADIUS)).toBe(true);
    const hit = moveWithCollision(start.x, start.y, 80, 0, PLAYER_RADIUS);
    expect(hit.x).toBeCloseTo(house.body.x - PLAYER_RADIUS, 5);
    expect(hit.y).toBeCloseTo(start.y, 5);
    // Diagonal into the wall still slides vertically.
    const slide = moveWithCollision(start.x, start.y, 80, 20, PLAYER_RADIUS);
    expect(slide.x).toBeCloseTo(house.body.x - PLAYER_RADIUS, 5);
    expect(slide.y).toBeCloseTo(start.y + 20, 5);
  });

  it('clamps heroes to the play bounds on every edge', () => {
    const left = moveWithCollision(40, 360, -500, 0, PLAYER_RADIUS);
    expect(left.x).toBe(16 + PLAYER_RADIUS);
    const top = moveWithCollision(640, 60, 0, -500, PLAYER_RADIUS);
    expect(top.y).toBe(16 + PLAYER_RADIUS);
    const right = moveWithCollision(1240, 360, 500, 0, PLAYER_RADIUS);
    expect(right.x).toBe(1280 - 16 - PLAYER_RADIUS);
    const bottom = moveWithCollision(640, 660, 0, 500, PLAYER_RADIUS);
    expect(bottom.y).toBe(720 - 16 - PLAYER_RADIUS);
  });

  it('keeps the plaza fountain solid and returns walkable spots from nudgeToWalkable', () => {
    const inside = moveWithCollision(PLAZA_FOUNTAIN.x - 20, PLAZA_FOUNTAIN.y + 10, 60, 0, PLAYER_RADIUS);
    expect(positionFree(inside.x, inside.y, PLAYER_RADIUS)).toBe(true);
    const nudged = nudgeToWalkable(PLAZA_CENTER.x, PLAZA_CENTER.y, PLAYER_RADIUS);
    expect(positionFree(nudged.x, nudged.y, PLAYER_RADIUS)).toBe(true);
    expect(positionFree(640, 300, PLAYER_RADIUS)).toBe(true);
  });

  it('moves 4-directionally at 220 px/s with normalized diagonals', () => {
    const still = moveVector({ up: false, down: false, left: false, right: false });
    expect(still).toEqual({ vx: 0, vy: 0 });
    const right = moveVector({ up: false, down: false, left: false, right: true });
    expect(right).toEqual({ vx: PLAYER_SPEED, vy: 0 });
    const up = moveVector({ up: true, down: false, left: false, right: false });
    expect(up).toEqual({ vx: 0, vy: -PLAYER_SPEED });
    const diag = moveVector({ up: true, down: false, left: false, right: true });
    expect(Math.hypot(diag.vx, diag.vy)).toBeCloseTo(PLAYER_SPEED, 6);
    expect(diag.vx).toBeCloseTo(PLAYER_SPEED * Math.SQRT1_2, 6);
    expect(diag.vy).toBeCloseTo(-PLAYER_SPEED * Math.SQRT1_2, 6);
    const opposite = moveVector({ up: true, down: true, left: true, right: true });
    expect(opposite).toEqual({ vx: 0, vy: 0 });
  });

  it('keeps facing on vertical movement and flips it on horizontal input', () => {
    expect(nextFacing(1, { left: false, right: true })).toBe(1);
    expect(nextFacing(1, { left: true, right: false })).toBe(-1);
    expect(nextFacing(-1, { left: false, right: true })).toBe(1);
    expect(nextFacing(-1, { left: false, right: false })).toBe(-1);
  });

  it('maps physical key codes to P1 (WASD + F) and P2 (arrows + Num 0) only', () => {
    const held = new Set(['KeyW', 'KeyD', 'KeyF', 'ArrowLeft', 'ArrowDown', 'Numpad0']);
    expect(sideInput(held, 'left')).toEqual({ up: true, down: false, left: false, right: true, action: true });
    expect(sideInput(held, 'right')).toEqual({ up: false, down: true, left: true, right: false, action: true });
    const byHero = heroInput(held, { leftHero: 'peach', rightHero: 'daisy' });
    expect(byHero.peach).toEqual(sideInput(held, 'left'));
    expect(byHero.daisy).toEqual(sideInput(held, 'right'));
    expect(byHero.mario).toEqual({ up: false, down: false, left: false, right: false, action: false });
    expect(byHero.luigi).toEqual({ up: false, down: false, left: false, right: false, action: false });
    expect(byHero.bowser).toEqual({ up: false, down: false, left: false, right: false, action: false });
    expect(byHero.waluigi).toEqual({ up: false, down: false, left: false, right: false, action: false });
    // New heroes drive the same side keys: Bowser on P1, Waluigi on P2 (and swapped).
    const bowserLeft = heroInput(held, { leftHero: 'bowser', rightHero: 'waluigi' });
    expect(bowserLeft.bowser).toEqual(sideInput(held, 'left'));
    expect(bowserLeft.waluigi).toEqual(sideInput(held, 'right'));
    const waluigiLeft = heroInput(held, { leftHero: 'waluigi', rightHero: 'bowser' });
    expect(waluigiLeft.waluigi).toEqual(sideInput(held, 'left'));
    expect(waluigiLeft.bowser).toEqual(sideInput(held, 'right'));
    // P and Escape are never gameplay keys.
    const pauseKeys = new Set(['KeyP', 'Escape', 'KeyS', 'ArrowUp']);
    expect(sideInput(pauseKeys, 'left')).toMatchObject({ up: false, down: true, action: false });
    expect(sideInput(pauseKeys, 'right')).toMatchObject({ up: true, action: false });
  });
});

describe('seasons & seasons copy', () => {
  it('resolves fixed seasons and rolls random ones across all four', () => {
    expect(resolveSeason('winter')).toBe('winter');
    expect(resolveSeason('spring')).toBe('spring');
    expect(resolveSeason('random', () => 0)).toBe('spring');
    expect(resolveSeason('random', () => 0.26)).toBe('summer');
    expect(resolveSeason('random', () => 0.51)).toBe('autumn');
    expect(resolveSeason('random', () => 0.99)).toBe('winter');
    expect(resolveSeason('random', () => 1)).toBe('winter');
    expect(resolveSeason('random', () => Number.NaN)).toBe('spring');
    expect(seasonTagline('autumn')).toBe('AUTUMN · FALLING LEAVES');
    expect(seasonTagline('spring')).toBe('SPRING · BLOSSOM SHOWERS');
  });
});

describe('red house & knocking', () => {
  it('picks a uniform red house in 1..19', () => {
    expect(pickRedHouse(() => 0)).toBe(1);
    expect(pickRedHouse(() => 0.5)).toBe(10);
    expect(pickRedHouse(() => 0.999999)).toBe(19);
    expect(pickRedHouse(() => 1)).toBe(19);
    expect(pickRedHouse(() => Number.NaN)).toBe(1);
    const seen = new Set<number>();
    const rand = seeded(7);
    for (let i = 0; i < 400; i += 1) seen.add(pickRedHouse(rand));
    expect(seen.size).toBe(19);
  });

  it('finds the nearest uncleared house within the knock radius, ignoring cleared ones', () => {
    const house = getHouse(1)!;
    const onDoor = nearestKnockableHouse(house.doorX, house.doorY, new Set());
    expect(onDoor?.number).toBe(1);
    const edge = nearestKnockableHouse(house.doorX, house.doorY + KNOCK_RADIUS - 0.01, new Set());
    expect(edge?.number).toBe(1);
    const outside = nearestKnockableHouse(house.doorX, house.doorY + KNOCK_RADIUS + 1, new Set());
    expect(outside).not.toBe(house);
    // Cleared houses can never be knocked again.
    const afterClear = nearestKnockableHouse(house.doorX, house.doorY, new Set([1]));
    expect(afterClear === null || afterClear.number !== 1).toBe(true);
    expect(nearestClearedHouse(house.doorX, house.doorY, new Set([1]))?.number).toBe(1);
    expect(nearestClearedHouse(house.doorX, house.doorY, new Set())).toBeNull();
  });

  it('prefers the closer door when two houses are both in reach', () => {
    // Standing in the lane between the two lots of column 0 sees no second door within 52 px;
    // build a synthetic pair to prove nearest-by-distance and the lower-number tie-break.
    const a = { ...getHouse(1)!, number: 1, doorX: 100, doorY: 100 };
    const b = { ...getHouse(2)!, number: 2, doorX: 140, doorY: 100 };
    expect(nearestKnockableHouse(115, 100, new Set(), 60, [a, b])?.number).toBe(1);
    expect(nearestKnockableHouse(135, 100, new Set(), 60, [a, b])?.number).toBe(2);
    expect(nearestKnockableHouse(120, 100, new Set(), 60, [a, b])?.number).toBe(1);
    expect(nearestKnockableHouse(120, 100, new Set([1]), 60, [a, b])?.number).toBe(2);
  });

  it('decides what the action key does in each phase', () => {
    const house = getHouse(5)!;
    const cleared = new Set<number>();
    expect(resolveAction('pick', house.doorX, house.doorY, cleared)).toEqual({ kind: 'knock', houseNumber: 5 });
    expect(resolveAction('pick', house.doorX, house.doorY, new Set([5]))).toEqual({ kind: 'puff', houseNumber: 5 });
    expect(resolveAction('pick', PLAZA_CENTER.x, PLAZA_CENTER.y, cleared)).toEqual({ kind: 'swat' });
    expect(resolveAction('fight', house.doorX, house.doorY, cleared)).toEqual({ kind: 'swat' });
    expect(resolveAction('red', house.doorX, house.doorY, new Set([5]))).toEqual({ kind: 'swat' });
    expect(resolveAction('intro', house.doorX, house.doorY, cleared)).toEqual({ kind: 'none' });
    expect(resolveAction('knock', house.doorX, house.doorY, cleared)).toEqual({ kind: 'none' });
    expect(resolveAction('ending', house.doorX, house.doorY, cleared)).toEqual({ kind: 'none' });
    expect(resolveAction('redBonus', house.doorX, house.doorY, cleared)).toEqual({ kind: 'none' });
  });

  it('uses a 450 ms doors-open beat and a 700 ms no-knock beat', () => {
    expect(DOOR_OPEN_MS).toBe(450);
    expect(PHASE_MS.knock).toBe(DOOR_OPEN_MS);
    expect(KNOCK_HOP_MS).toBe(300);
    expect(NO_KNOCK_MS).toBe(700);
    expect(PHASE_MS.noKnock).toBe(NO_KNOCK_MS);
  });

  it('lets each player knock at most once per pick round, independently', () => {
    const none = noKnocks();
    expect(none).toEqual({ left: null, right: null });
    expect(canKnock(none, 'left', 'pick')).toBe(true);
    expect(canKnock(none, 'right', 'pick')).toBe(true);
    // First knock locks only that player in.
    const leftKnocked: KnockState = { left: 7, right: null };
    expect(canKnock(leftKnocked, 'left', 'pick')).toBe(false);
    expect(canKnock(leftKnocked, 'right', 'pick')).toBe(true);
    expect(canKnock({ left: null, right: 12 }, 'left', 'pick')).toBe(true);
    expect(canKnock({ left: 7, right: 12 }, 'right', 'pick')).toBe(false);
    // No knocking outside pick (including the doors-open and no-knock beats).
    for (const phase of ['intro', 'knock', 'noKnock', 'fight', 'fightEnd', 'red', 'redBonus', 'redWipe', 'ending'] as const) {
      expect(canKnock(none, 'left', phase)).toBe(false);
      expect(canKnock(none, 'right', phase)).toBe(false);
    }
  });

  it('collects unique opened houses: dedupes same-house knocks and keeps first-knocked order', () => {
    expect(collectOpenedHouses({ left: null, right: null })).toEqual([]);
    expect(collectOpenedHouses({ left: 7, right: null })).toEqual([7]);
    expect(collectOpenedHouses({ left: null, right: 12 })).toEqual([12]);
    expect(collectOpenedHouses({ left: 7, right: 12 })).toEqual([7, 12]);
    expect(collectOpenedHouses({ left: 12, right: 7 }, ['right', 'left'])).toEqual([7, 12]);
    // Both knocked the same house -> one door, never two.
    expect(collectOpenedHouses({ left: 7, right: 7 })).toEqual([7]);
    expect(collectOpenedHouses({ left: 7, right: 7 }, ['right', 'left'])).toEqual([7]);
  });

  it('opens doors when both knocked or when the timer expires with at least one knock', () => {
    expect(shouldOpenDoors({ left: null, right: null }, 5000)).toBe(false);
    expect(shouldOpenDoors({ left: null, right: null }, 0)).toBe(false);
    expect(shouldOpenDoors({ left: 7, right: null }, 5000)).toBe(false);
    expect(shouldOpenDoors({ left: null, right: 12 }, 5000)).toBe(false);
    expect(shouldOpenDoors({ left: 7, right: null }, 0)).toBe(true);
    expect(shouldOpenDoors({ left: null, right: 12 }, 0)).toBe(true);
    expect(shouldOpenDoors({ left: 7, right: null }, -5)).toBe(true);
    expect(shouldOpenDoors({ left: 7, right: 12 }, 5000)).toBe(true);
    expect(shouldOpenDoors({ left: 7, right: 12 }, 0)).toBe(true);
    expect(shouldOpenDoors({ left: 7, right: 7 }, 5000)).toBe(true);
  });

  it('resolves the pick outcome for single, dual, red and mixed doors', () => {
    expect(resolvePickOutcome([], 11)).toEqual({ kind: 'none' });
    expect(resolvePickOutcome([7], 11)).toEqual({ kind: 'fight', houses: [7] });
    expect(resolvePickOutcome([7, 12], 11)).toEqual({ kind: 'fight', houses: [7, 12] });
    // Dedupes repeated ids defensively.
    expect(resolvePickOutcome([7, 7], 11)).toEqual({ kind: 'fight', houses: [7] });
    expect(resolvePickOutcome([11], 11, 'peach')).toEqual({ kind: 'red', redHouseId: 11, finder: 'peach', wrongHouses: [] });
    expect(resolvePickOutcome([11, 7], 11, 'luigi')).toEqual({ kind: 'red', redHouseId: 11, finder: 'luigi', wrongHouses: [7] });
    expect(resolvePickOutcome([12, 11], 11, 'daisy')).toEqual({ kind: 'red', redHouseId: 11, finder: 'daisy', wrongHouses: [12] });
    expect(resolvePickOutcome([7, 12], 11)).toEqual({ kind: 'fight', houses: [7, 12] });
  });

  it('finds the red-house finder by knocker, with the first knocker winning same-house ties', () => {
    // Only one player knocked the red house, even if the other knocked a wrong house.
    expect(finderFor({ left: 11, right: null }, 11)).toBe('left');
    expect(finderFor({ left: null, right: 11 }, 11)).toBe('right');
    expect(finderFor({ left: 11, right: 7 }, 11)).toBe('left');
    expect(finderFor({ left: 7, right: 11 }, 11)).toBe('right');
    // Neither knocked the red house.
    expect(finderFor({ left: 7, right: 12 }, 11)).toBeNull();
    expect(finderFor({ left: null, right: null }, 11)).toBeNull();
    expect(finderFor({ left: 7, right: 12 }, 11, ['right', 'left'])).toBeNull();
    // Both knocked the same red house: registration order decides; true tie (default order) goes to left/P1.
    expect(finderFor({ left: 11, right: 11 }, 11)).toBe('left');
    expect(finderFor({ left: 11, right: 11 }, 11, ['left', 'right'])).toBe('left');
    expect(finderFor({ left: 11, right: 11 }, 11, ['right', 'left'])).toBe('right');
  });

  it('rolls 2-4 shiitake per opened house independently and ignores duplicate house ids', () => {
    expect(rollShiitakeCounts([], () => 0)).toEqual([]);
    expect(rollShiitakeCounts([7], () => 0)).toEqual([{ houseId: 7, count: 2 }]);
    expect(rollShiitakeCounts([7], () => 0.999999)).toEqual([{ houseId: 7, count: 4 }]);
    // Each door consumes its own roll: low roll -> 2 for door 7, high roll -> 4 for door 12.
    const rolls = [0, 0.999999];
    let i = 0;
    const perDoor = rollShiitakeCounts([7, 12], () => rolls[i++]!);
    expect(perDoor).toEqual([
      { houseId: 7, count: 2 },
      { houseId: 12, count: 4 },
    ]);
    expect(rollShiitakeCounts([7, 7, 12], () => 0.4)).toEqual([
      { houseId: 7, count: 3 },
      { houseId: 12, count: 3 },
    ]);
    const rand = seeded(17);
    for (let n = 0; n < 40; n += 1) {
      const waves = rollShiitakeCounts([3, 9], rand);
      expect(waves).toHaveLength(2);
      for (const wave of waves) {
        expect(wave.count).toBeGreaterThanOrEqual(2);
        expect(wave.count).toBeLessThanOrEqual(4);
      }
    }
  });

  it('formats the pick status pill for nobody, one or both knocked', () => {
    expect(pickStatusText({ left: null, right: null })).toBe('P1: KNOCK A DOOR! · P2: KNOCK A DOOR!');
    expect(pickStatusText({ left: 7, right: null })).toBe('P1 KNOCKED #7 · WAITING FOR P2!');
    expect(pickStatusText({ left: null, right: 12 })).toBe('P2 KNOCKED #12 · WAITING FOR P1!');
    expect(pickStatusText({ left: 7, right: 12 })).toBe('P1 KNOCKED #7 · P2 KNOCKED #12!');
  });

  it('ten zero-knock rounds consume all ten rounds, open no doors and finish with 10 rounds complete', () => {
    let round: number | null = 1;
    let played = 0;
    while (round !== null) {
      played += 1;
      const knocks = noKnocks();
      expect(shouldOpenDoors(knocks, 0)).toBe(false);
      const opened = collectOpenedHouses(knocks);
      expect(opened).toEqual([]);
      expect(resolvePickOutcome(opened, 11)).toEqual({ kind: 'none' });
      round = nextRound(round);
    }
    expect(played).toBe(TOTAL_ROUNDS);
    expect(TOTAL_ROUNDS).toBe(10);
  });
});

describe('rounds, timers & HUD clock', () => {
  it('uses the spec timings: 10 rounds, 20 s pick, 15 s fight, 10 s red, 1.3 s intro, 0.9 s ending', () => {
    expect(TOTAL_ROUNDS).toBe(10);
    expect(PICK_MS).toBe(20000);
    expect(PHASE_MS.pick).toBe(20000);
    expect(FIGHT_MS).toBe(15000);
    expect(RED_MS).toBe(10000);
    expect(INTRO_MS).toBe(1300);
    expect(FIGHT_END_MS).toBe(450);
    expect(PHASE_MS.ending).toBe(900);
    expect(PHASE_MS.redBonus).toBe(900);
    expect(PHASE_MS.redWipe).toBe(900);
    expect(PHASE_MS.knock).toBe(DOOR_OPEN_MS);
    expect(PHASE_MS.noKnock).toBe(NO_KNOCK_MS);
    expect(RESPAWN_MS).toBe(1200);
    expect(SPAWN_INVULN_MS).toBe(1500);
    expect(CONTACT_WINDUP_MS).toBe(650);
    expect(MAX_HP).toBe(5);
    expect(RED_HP).toBe(3);
  });

  it('walks rounds 1..10 and stops after round 10', () => {
    let round = 1;
    const seen: number[] = [round];
    for (;;) {
      const next = nextRound(round);
      if (next === null) break;
      round = next;
      seen.push(round);
    }
    expect(seen).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(nextRound(10)).toBeNull();
    expect(nextRound(11)).toBeNull();
  });

  it('shows phase-appropriate HUD time: full pick time in intro, only pick/fight/red count down', () => {
    expect(hudTimeForPhase('intro', 0)).toBe(20000);
    expect(hudTimeForPhase('pick', 4321)).toBe(4321);
    expect(hudTimeForPhase('pick', 25000)).toBe(20000);
    expect(hudTimeForPhase('fight', 12000)).toBe(12000);
    expect(hudTimeForPhase('red', 777)).toBe(777);
    expect(hudTimeForPhase('pick', -5)).toBe(0);
    expect(hudTimeForPhase('knock', 300)).toBe(0);
    expect(hudTimeForPhase('noKnock', 300)).toBe(0);
    expect(hudTimeForPhase('fightEnd', 300)).toBe(0);
    expect(hudTimeForPhase('redBonus', 500)).toBe(0);
    expect(hudTimeForPhase('redWipe', 500)).toBe(0);
    expect(hudTimeForPhase('ending', 500)).toBe(0);
  });

  it('labels the persistent round chip for every phase', () => {
    expect(phaseChipText(3, 'pick')).toBe('ROUND 3 / 10 · PICK A HOUSE!');
    expect(phaseChipText(1, 'fight')).toBe('ROUND 1 / 10 · FIGHT!');
    expect(phaseChipText(4, 'red')).toBe('ROUND 4 / 10 · RED MUSHROOM!');
    expect(phaseChipText(10, 'intro')).toBe('ROUND 10 / 10 · GET READY!');
    expect(phaseChipText(10, 'ending')).toBe('ROUND 10 / 10 · COMPLETE!');
    expect(phaseChipText(2, 'knock')).toBe('ROUND 2 / 10 · DOORS OPEN!');
    expect(phaseChipText(2, 'noKnock')).toBe('ROUND 2 / 10 · NO KNOCKS!');
  });

  it('advances the contact windup: resets out of contact, triggers at 650 ms', () => {
    let w = 0;
    let triggered = false;
    for (let i = 0; i < 64; i += 1) {
      const step = advanceContactWindup(w, true, 10);
      w = step.windupMs;
      triggered = triggered || step.triggered;
    }
    expect(triggered).toBe(false);
    expect(w).toBe(640);
    expect(contactProgress(w)).toBeCloseTo(640 / 650, 5);
    const final = advanceContactWindup(w, true, 10);
    expect(final.triggered).toBe(true);
    expect(final.windupMs).toBe(0);
    // Breaking contact loses progress.
    expect(advanceContactWindup(500, false, 10)).toEqual({ windupMs: 0, triggered: false });
  });

  it('builds the HUD with all six hero keys: active heroes live, inactive zeroed', () => {
    const score = heroMap(0);
    score.peach = 60;
    score.mario = 999;
    score.luigi = 777;
    score.bowser = 42;
    const hp = heroMap(0);
    hp.peach = 3;
    hp.daisy = 5;
    hp.luigi = 4;
    hp.waluigi = 2;
    const hud = buildHud('fight', 9000, score, hp, { leftHero: 'peach', rightHero: 'daisy' });
    expect(hud).toEqual({
      timeLeftMs: 9000,
      score: { mario: 0, luigi: 0, peach: 60, daisy: 0, bowser: 0, waluigi: 0 },
      hp: { mario: 0, luigi: 0, peach: 3, daisy: 5, bowser: 0, waluigi: 0 },
      maxHp: { mario: 0, luigi: 0, peach: 5, daisy: 5, bowser: 0, waluigi: 0 },
    });
    const initial = initialHud({ leftHero: 'mario', rightHero: 'luigi' });
    expect(initial).toEqual({
      timeLeftMs: 20000,
      score: { mario: 0, luigi: 0, peach: 0, daisy: 0, bowser: 0, waluigi: 0 },
      hp: { mario: 5, luigi: 5, peach: 0, daisy: 0, bowser: 0, waluigi: 0 },
      maxHp: { mario: 5, luigi: 5, peach: 0, daisy: 0, bowser: 0, waluigi: 0 },
    });
    // Bowser + Waluigi are a valid active pair: their HUD entries carry live values.
    const newPair = buildHud('fight', 5000, { ...heroMap(0), bowser: 80, waluigi: 20 }, { ...heroMap(0), bowser: 4, waluigi: 5 }, { leftHero: 'bowser', rightHero: 'waluigi' });
    expect(newPair.score.bowser).toBe(80);
    expect(newPair.score.waluigi).toBe(20);
    expect(newPair.hp).toMatchObject({ bowser: 4, waluigi: 5, mario: 0 });
    expect(newPair.maxHp).toMatchObject({ bowser: 5, waluigi: 5, peach: 0 });
  });
});

describe('shiitake spawns & difficulty', () => {
  it('rolls 2-4 shiitakes uniformly (both endpoints reachable)', () => {
    expect(randomShiitakeCount(() => 0)).toBe(2);
    expect(randomShiitakeCount(() => 0.34)).toBe(3);
    expect(randomShiitakeCount(() => 0.67)).toBe(4);
    expect(randomShiitakeCount(() => 0.999999)).toBe(4);
    expect(randomShiitakeCount(() => 1)).toBe(4);
    expect(randomShiitakeCount(() => Number.NaN)).toBe(2);
    const seen = new Set<number>();
    const rand = seeded(3);
    for (let i = 0; i < 300; i += 1) seen.add(randomShiitakeCount(rand));
    expect([...seen].sort()).toEqual([2, 3, 4]);
  });

  it('sets shiitake HP by difficulty only (2 / 3 / 4) and keeps the count rules unchanged', () => {
    expect(SHIITAKE_HP).toEqual({ easy: 2, normal: 3, hard: 4 });
    expect(shiitakeHp('easy')).toBe(2);
    expect(shiitakeHp('normal')).toBe(3);
    expect(shiitakeHp('hard')).toBe(4);
  });

  it('spawns 2-4 walkable shiitakes around the knocked house, clear of houses, bounds and heroes', () => {
    const rand = seeded(21);
    for (const number of [1, 5, 8, 12, 16, 19]) {
      const house = getHouse(number)!;
      for (let count = 2; count <= 4; count += 1) {
        const avoid = [
          { x: house.doorX - 20, y: house.doorY + 10 },
          { x: house.doorX + 20, y: house.doorY + 10 },
        ];
        const points = spawnShiitakePositions(house, count, rand, avoid);
        expect(points).toHaveLength(count);
        for (const p of points) {
          expect(positionFree(p.x, p.y, SHIITAKE_RADIUS)).toBe(true);
          for (const a of avoid) expect(Math.hypot(p.x - a.x, p.y - a.y)).toBeGreaterThanOrEqual(SPAWN_AVOID_DIST);
        }
        const unique = new Set(points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`));
        expect(unique.size).toBe(count);
        // Every spawn is close to the knocked house (front garden / side strip / lane below).
        for (const p of points) {
          expect(Math.hypot(p.x - house.x, p.y - house.y)).toBeLessThan(120);
        }
      }
    }
    expect(SHIITAKE_SPAWN_OFFSETS.length).toBeGreaterThanOrEqual(10);
  });

  it('can still place shiitakes when both heroes camp right on the door', () => {
    const house = getHouse(10)!;
    const avoid = [
      { x: house.doorX - 16, y: house.doorY + 6 },
      { x: house.doorX + 16, y: house.doorY + 6 },
    ];
    const points = spawnShiitakePositions(house, 4, seeded(5), avoid);
    expect(points).toHaveLength(4);
    for (const p of points) expect(positionFree(p.x, p.y, SHIITAKE_RADIUS)).toBe(true);
  });

  it('detours blocked chasers sideways along the wall toward the nearer side of a house', () => {
    const house = getHouse(12)!;
    const underY = house.body.y + house.body.h + SHIITAKE_RADIUS;
    const targetX = house.x - 44;
    const targetY = 310;
    // Directly below the house, slightly left of centre: slide left along x (nearer left edge).
    const left = detourPlan(house.x - 20, underY, targetX, targetY);
    expect(left).toEqual({ dir: -1, axis: 'x', blocked: true });
    // Slightly right of centre: slide right along x.
    const right = detourPlan(house.x + 30, underY, targetX, targetY);
    expect(right).toEqual({ dir: 1, axis: 'x', blocked: true });
    // At the centre either side is equally near: deterministic left.
    expect(detourPlan(house.x, underY, targetX, targetY).dir).toBe(-1);
    // Beside the left wall, high up: slide up along y (nearer the top edge).
    const beside = detourPlan(house.body.x - SHIITAKE_RADIUS, house.body.y + 12, targetX, targetY);
    expect(beside).toEqual({ dir: -1, axis: 'y', blocked: true });
    // Beside the left wall, low down: slide down along y toward the bottom edge.
    const besideLow = detourPlan(house.body.x - SHIITAKE_RADIUS, house.body.y + house.body.h - 10, targetX, targetY);
    expect(besideLow).toEqual({ dir: 1, axis: 'y', blocked: true });
    // Clear line to the target: no detour needed.
    expect(detourPlan(640, 310, 620, 300).blocked).toBe(false);
    expect(detourPlan(640, 310, 640, 310).blocked).toBe(false);
  });

  it('spawns the red mushroom in the front garden and keeps its wander box out of house bodies', () => {
    for (const number of [1, 9, 14, 19]) {
      const house = getHouse(number)!;
      const spot = redSpawnPoint(house);
      expect(positionFree(spot.x, spot.y, 20)).toBe(true);
      expect(Math.abs(spot.x - house.doorX)).toBeLessThan(40);
      const box = redWanderBounds(house);
      expect(box.w).toBeGreaterThan(100);
      // Row 3's lane is squeezed by the bottom play bound (28 px tall); every other row has the full 56 px box.
      expect(box.h).toBeGreaterThanOrEqual(house.row === 3 ? 24 : 50);
      // Centre and all four corners of the wander area are inside bounds (houses inside the box are avoided by collision).
      for (const [x, y] of [
        [box.x, box.y],
        [box.x + box.w, box.y + box.h],
      ] as const) {
        expect(x).toBeGreaterThanOrEqual(16);
        expect(x).toBeLessThanOrEqual(1264);
        expect(y).toBeGreaterThanOrEqual(16);
        expect(y).toBeLessThanOrEqual(704);
      }
    }
  });
});

describe('swat weapons & balance', () => {
  it('uses the spec swat table for all six heroes (existing four unchanged)', () => {
    expect(SWAT.mario).toEqual({ name: 'Sword', cooldownMs: 300, damage: 1, reach: 74, swingMs: 230, kind: 'melee' });
    expect(SWAT.luigi).toEqual({ name: 'Power Glove', cooldownMs: 600, damage: 2, reach: 64, swingMs: 290, kind: 'melee' });
    expect(SWAT.peach).toEqual({ name: 'Heart Wand', cooldownMs: 420, damage: 1, reach: 88, swingMs: 300, kind: 'pulse' });
    expect(SWAT.daisy).toEqual({ name: 'Flower Hammer', cooldownMs: 650, damage: 2, reach: 80, swingMs: 340, kind: 'melee' });
    expect(SWAT.bowser).toEqual({ name: 'Fire Burst', cooldownMs: 680, damage: 2, reach: 86, swingMs: 380, kind: 'burst', knockback: 380 });
    expect(SWAT.waluigi).toEqual({ name: 'Racket Whirl', cooldownMs: 340, damage: 1, reach: 96, swingMs: 220, kind: 'whirl', knockback: 270 });
    expect(Object.keys(SWAT).sort()).toEqual([...PLAYER_IDS].sort());
    expect(SWAT_REACH_PAD).toBe(8);
  });

  it('keeps every swat entry valid and both new heroes viable', () => {
    for (const id of PLAYER_IDS) {
      const spec = SWAT[id];
      expect(spec.name.length).toBeGreaterThan(0);
      expect(spec.cooldownMs).toBeGreaterThanOrEqual(250);
      expect(spec.cooldownMs).toBeLessThanOrEqual(700);
      expect(spec.damage).toBeGreaterThanOrEqual(1);
      expect(spec.damage).toBeLessThanOrEqual(2);
      expect(spec.reach).toBeGreaterThanOrEqual(60);
      expect(spec.reach).toBeLessThanOrEqual(100);
      expect(spec.swingMs).toBeGreaterThan(0);
      expect(spec.swingMs).toBeLessThanOrEqual(spec.cooldownMs);
    }
    // DPS ceilings: Bowser hits harder and wider but slower than Luigi; Waluigi is the fastest long-reach swatter.
    expect(SWAT.bowser.damage).toBe(2);
    expect(SWAT.bowser.reach).toBeGreaterThan(SWAT.mario.reach);
    expect(SWAT.bowser.cooldownMs).toBeGreaterThan(SWAT.daisy.cooldownMs);
    expect(SWAT.waluigi.reach).toBeGreaterThan(SWAT.peach.reach);
    expect(SWAT.waluigi.cooldownMs).toBeLessThan(SWAT.peach.cooldownMs);
    expect(SWAT.waluigi.cooldownMs).toBeGreaterThan(SWAT.mario.cooldownMs);
    // Normal-HP shiitake (3 HP): Bowser needs 2 swats (~680 ms apart), Waluigi 3 swats (~340 ms apart) — both kill fast.
    expect(Math.ceil(3 / SWAT.bowser.damage)).toBe(2);
    expect(Math.ceil(3 / SWAT.waluigi.damage)).toBe(3);
    expect((Math.ceil(3 / SWAT.bowser.damage) - 1) * SWAT.bowser.cooldownMs).toBeLessThanOrEqual(1000);
    expect((Math.ceil(3 / SWAT.waluigi.damage) - 1) * SWAT.waluigi.cooldownMs).toBeLessThanOrEqual(1000);
  });

  it('scales swat knockback: existing four keep base speed, Bowser strong, Waluigi light-medium', () => {
    expect(SHIITAKE_KNOCKBACK_SPEED).toBe(230);
    expect(RED_KNOCKBACK_SPEED).toBe(150);
    for (const id of ['mario', 'luigi', 'peach', 'daisy'] as const) {
      expect(swatKnockback(id)).toBe(SHIITAKE_KNOCKBACK_SPEED);
      expect(swatRedKnockback(id)).toBe(RED_KNOCKBACK_SPEED);
    }
    expect(swatKnockback('bowser')).toBe(380);
    expect(swatKnockback('waluigi')).toBe(270);
    expect(swatKnockback('bowser')).toBeGreaterThan(swatKnockback('waluigi'));
    expect(swatKnockback('waluigi')).toBeGreaterThan(SHIITAKE_KNOCKBACK_SPEED);
    expect(swatRedKnockback('bowser')).toBeGreaterThan(RED_KNOCKBACK_SPEED);
    expect(swatRedKnockback('waluigi')).toBeGreaterThan(RED_KNOCKBACK_SPEED);
    expect(swatRedKnockback('bowser')).toBeGreaterThan(swatRedKnockback('waluigi'));
  });

  it('hits radial targets within reach + pad regardless of facing, and misses outside', () => {
    expect(targetInSwatRange('mario', 0, 0, SWAT.mario.reach + SWAT_REACH_PAD, 0)).toBe(true);
    expect(targetInSwatRange('mario', 0, 0, SWAT.mario.reach + SWAT_REACH_PAD + 0.5, 0)).toBe(false);
    expect(targetInSwatRange('mario', 0, 0, -40, 0)).toBe(true);
    expect(targetInSwatRange('peach', 0, 0, 0, 90)).toBe(true);
    expect(targetInSwatRange('luigi', 0, 0, 70, 0)).toBe(true);
    expect(targetInSwatRange('luigi', 0, 0, 80, 0)).toBe(false);
    // Bowser Fire Burst (86 + 8 = 94 px) and Waluigi Racket Whirl (96 + 8 = 104 px).
    expect(targetInSwatRange('bowser', 0, 0, 94, 0)).toBe(true);
    expect(targetInSwatRange('bowser', 0, 0, 0, -94)).toBe(true);
    expect(targetInSwatRange('bowser', 0, 0, 94.5, 0)).toBe(false);
    expect(targetInSwatRange('waluigi', 0, 0, 104, 0)).toBe(true);
    expect(targetInSwatRange('waluigi', 0, 0, -80, -80)).toBe(false);
    expect(targetInSwatRange('waluigi', 0, 0, 104.5, 0)).toBe(false);
    const targets = [
      { id: 1, x: 30, y: 0 },
      { id: 2, x: 95, y: 0 },
      { id: 3, x: 0, y: -70 },
    ];
    expect(targetsInSwatRange('daisy', 0, 0, targets).map((t) => t.id)).toEqual([1, 3]);
    expect(targetsInSwatRange('peach', 0, 0, targets).map((t) => t.id)).toEqual([1, 2, 3]);
    expect(targetsInSwatRange('bowser', 0, 0, targets).map((t) => t.id)).toEqual([1, 3]);
    expect(targetsInSwatRange('waluigi', 0, 0, targets).map((t) => t.id)).toEqual([1, 2, 3]);
  });

  it('pays +20 only for swat kills; burrow/timeout kills pay nothing', () => {
    expect(SHIITAKE_POINTS).toBe(20);
    expect(shiitakeKillPoints('swat')).toBe(20);
    expect(shiitakeKillPoints('burrow')).toBe(0);
    expect(shiitakeKillPoints('timeout')).toBe(0);
  });

  it('balance: the red finder bonus (300) is worth 15 shiitake kills and far exceeds one kill', () => {
    expect(RED_FINDER_BONUS).toBe(300);
    expect(RED_FINDER_BONUS).toBe(SHIITAKE_POINTS * 15);
    expect(RED_FINDER_BONUS).toBeGreaterThan(SHIITAKE_POINTS);
    // A full 10-round match of max 4 kills per round (40 kills) is 800 points, so the bonus is big but not auto-win.
    expect(RED_FINDER_BONUS).toBeLessThan(SHIITAKE_POINTS * 4 * TOTAL_ROUNDS);
    // 300 is more than the maximum one can earn in a single 15 s fight with the fastest weapon (Mario 1 dmg / 300 ms vs HP 2).
    expect(RED_FINDER_BONUS).toBeGreaterThan(200);
  });

  it('awards +20 to the attacker who lands the final blow and leaves the other hero unchanged', () => {
    const start: Scores = { mario: 40, luigi: 20, peach: 0, daisy: 0, bowser: 0, waluigi: 0 };
    const after = applyShiitakeKill(start, 'luigi');
    expect(after).toEqual({ mario: 40, luigi: 40, peach: 0, daisy: 0, bowser: 0, waluigi: 0 });
    expect(start).toEqual({ mario: 40, luigi: 20, peach: 0, daisy: 0, bowser: 0, waluigi: 0 });
    expect(applyShiitakeKill(after, 'peach', 20)).toEqual({ mario: 40, luigi: 40, peach: 20, daisy: 0, bowser: 0, waluigi: 0 });
    // New heroes get the same +20 credit and never touch the others.
    expect(applyShiitakeKill(after, 'bowser')).toEqual({ mario: 40, luigi: 40, peach: 0, daisy: 0, bowser: 20, waluigi: 0 });
    expect(applyShiitakeKill(after, 'waluigi')).toEqual({ mario: 40, luigi: 40, peach: 0, daisy: 0, bowser: 0, waluigi: 20 });
  });

  it('red found + survived: only the finder gets +300', () => {
    const start: Scores = { mario: 60, luigi: 80, peach: 0, daisy: 0, bowser: 0, waluigi: 0 };
    expect(applyRedFound(start, 'luigi')).toEqual({ mario: 60, luigi: 380, peach: 0, daisy: 0, bowser: 0, waluigi: 0 });
    expect(applyRedFound(start, 'mario')).toEqual({ mario: 360, luigi: 80, peach: 0, daisy: 0, bowser: 0, waluigi: 0 });
    expect(applyRedFound(start, 'bowser')).toEqual({ mario: 60, luigi: 80, peach: 0, daisy: 0, bowser: 300, waluigi: 0 });
    expect(applyRedFound(start, 'waluigi')).toEqual({ mario: 60, luigi: 80, peach: 0, daisy: 0, bowser: 0, waluigi: 300 });
    expect(start).toEqual({ mario: 60, luigi: 80, peach: 0, daisy: 0, bowser: 0, waluigi: 0 });
  });

  it('red squished: the killer score is wiped to 0, the other hero and no bonus are untouched', () => {
    const start: Scores = { mario: 140, luigi: 80, peach: 0, daisy: 0, bowser: 0, waluigi: 0 };
    const after = applyRedWipe(start, 'mario');
    expect(after).toEqual({ mario: 0, luigi: 80, peach: 0, daisy: 0, bowser: 0, waluigi: 0 });
    expect(applyRedWipe(start, 'luigi')).toEqual({ mario: 140, luigi: 0, peach: 0, daisy: 0, bowser: 0, waluigi: 0 });
    // New heroes wipe only their own cumulative score, including points from earlier kills.
    expect(applyRedWipe({ ...start, bowser: 60, waluigi: 40 }, 'bowser')).toEqual({ mario: 140, luigi: 80, peach: 0, daisy: 0, bowser: 0, waluigi: 40 });
    expect(applyRedWipe({ ...start, bowser: 60, waluigi: 40 }, 'waluigi')).toEqual({ mario: 140, luigi: 80, peach: 0, daisy: 0, bowser: 60, waluigi: 0 });
    // Even the finder wiping it gets no bonus and keeps nothing.
    expect(applyRedWipe({ ...start, mario: 300 }, 'mario').mario).toBe(0);
    // Wiping a 0 score stays 0 (no negatives).
    expect(applyRedWipe({ mario: 0, luigi: 30, peach: 0, daisy: 0, bowser: 0, waluigi: 0 }, 'mario')).toEqual({ mario: 0, luigi: 30, peach: 0, daisy: 0, bowser: 0, waluigi: 0 });
    expect(start).toEqual({ mario: 140, luigi: 80, peach: 0, daisy: 0, bowser: 0, waluigi: 0 });
  });

  it('formats the ending reasons with the hero name', () => {
    expect(redFoundReason('Peach')).toBe('Red mushroom found by Peach!');
    expect(redSquishedReason('Daisy')).toBe('Red mushroom squished by Daisy!');
    expect(redFoundReason('Bowser')).toBe('Red mushroom found by Bowser!');
    expect(redSquishedReason('Waluigi')).toBe('Red mushroom squished by Waluigi!');
    const heroNames: Record<PlayerId, string> = { mario: 'Mario', luigi: 'Luigi', peach: 'Peach', daisy: 'Daisy', bowser: 'Bowser', waluigi: 'Waluigi' };
    for (const id of PLAYER_IDS) {
      expect(redFoundReason(heroNames[id])).toContain(heroNames[id]);
    }
  });

  it('builds six-key hero maps and supports Bowser/Waluigi rosters in side helpers', () => {
    expect(Object.keys(heroMap(0)).sort()).toEqual([...PLAYER_IDS].sort());
    expect(heroMap(7)).toMatchObject({ bowser: 7, waluigi: 7, mario: 7 });
    // resolvePickOutcome carries a Bowser/Waluigi finder through unchanged.
    expect(resolvePickOutcome([11], 11, 'bowser')).toEqual({ kind: 'red', redHouseId: 11, finder: 'bowser', wrongHouses: [] });
    expect(resolvePickOutcome([11, 7], 11, 'waluigi')).toEqual({ kind: 'red', redHouseId: 11, finder: 'waluigi', wrongHouses: [7] });
  });
});
