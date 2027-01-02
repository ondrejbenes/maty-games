import { describe, expect, it } from 'vitest';
import {
  AUTO_PICK_MS,
  BITE_MAX_MS,
  BITE_MIN_MS,
  CAST_DOWN,
  CAST_OUT,
  ENDING_MS,
  EVIL_LEAP_MS,
  EVIL_RODS,
  EVIL_GRAB_MS as EVIL_GRAB_MS_VAL,
  SPLASH_AT_MS,
  THROW_ARC_HEIGHT,
  THROW_ARC_MS,
  THROW_START_MS,
  FISHING_LABEL,
  FLOATER_AUTO,
  FLOATER_GOOD,
  FLOATER_SPLASH,
  GOOD_FISH_POINTS,
  GOOD_RODS,
  GAMEPLAY_KEY_CODES,
  HINT_CHIP_TEXT,
  INTRO_BANNER,
  INTRO_MS,
  MAX_HP,
  PICK_PROMPTS,
  PICK_RADIUS,
  PICK_STATUS,
  PIER,
  PLAYER_MAX_Y,
  PLAYER_MIN_Y,
  PLAYER_SPEED,
  ROD_COLORS,
  ROD_COUNT,
  ROD_DEFS,
  SIDE_KEY_CODES,
  SPAWNS,
  WAITING_CATCH_LABEL,
  acrossPierLanding,
  WAITING_FOR,
  advanceBite,
  applyGoodCatch,
  bothPicked,
  bothWaiting,
  buildHud,
  canPickRod,
  clampToPier,
  createRodSet,
  decideWinner,
  endingCopy,
  evilCatchStage,
  facingForMove,
  finishReason,
  heroMap,
  initialHud,
  initialScores,
  inWater,
  moveOnPier,
  moveVector,
  nearestAvailableRod,
  onPier,
  pickAutoRod,
  pickTimerText,
  pierHalfWidth,
  playerSpawn,
  resolveBites,
  rodDef,
  rodInPickRange,
  rodsLeftText,
  rollBiteMs,
  sideInput,
  throwArcPoint,
  sideOfHero,
  tickPickTimer,
  validateLayout,
  waitingLabel,
  winnerName,
  type PendingBite,
  type PickRod,
  type WinnerInput,
} from './rules';

function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function rods(): PickRod[] {
  return ROD_DEFS.map((d) => ({ number: d.number, state: 'stand' as const, standX: d.standX, standY: d.standY }));
}

const ROSTER = { leftHero: 'mario', rightHero: 'luigi' } as const;
const COPY = { leftName: 'Mario', rightName: 'Luigi', leftHero: 'mario' as const, rightHero: 'luigi' as const };
const copyWith = (points: { left: number; right: number }) => ({ ...COPY, points });

function winnerInput(over: Partial<WinnerInput> = {}): WinnerInput {
  return { evilSides: [], exhausted: false, points: { left: 0, right: 0 }, leftHero: 'mario', rightHero: 'luigi', ...over };
}

function bite(side: 'left' | 'right', rodNumber: number, content: 'good' | 'evil'): PendingBite {
  return { side, rodNumber, content };
}

describe('fishing rods constants', () => {
  it('uses 8 rods: exactly 2 evil and 6 good (first pick evil 25% of the time), +1 per good fish', () => {
    expect(ROD_COUNT).toBe(8);
    expect(EVIL_RODS).toBe(2);
    expect(GOOD_RODS).toBe(6);
    expect(EVIL_RODS + GOOD_RODS).toBe(ROD_COUNT);
    expect(EVIL_RODS / ROD_COUNT).toBe(0.25);
    expect(GOOD_FISH_POINTS).toBe(1);
  });

  it('uses the specified bite window, auto-pick countdown, intro and ending beats', () => {
    expect(BITE_MIN_MS).toBe(900);
    expect(BITE_MAX_MS).toBe(1800);
    expect(AUTO_PICK_MS).toBe(15000);
    expect(INTRO_MS).toBe(1500);
    expect(ENDING_MS).toBeGreaterThanOrEqual(1600);
    expect(ENDING_MS).toBeLessThanOrEqual(2200);
    // evil catch timeline: leap -> grab -> throw across the pier -> splash -> gloat, all within ENDING_MS
    expect(EVIL_LEAP_MS).toBeGreaterThan(200);
    expect(EVIL_LEAP_MS + EVIL_GRAB_MS_VAL).toBe(THROW_START_MS);
    expect(THROW_START_MS + THROW_ARC_MS).toBe(SPLASH_AT_MS);
    expect(SPLASH_AT_MS).toBeLessThan(ENDING_MS);
    expect(ENDING_MS - SPLASH_AT_MS).toBeGreaterThanOrEqual(400);
    expect(MAX_HP).toBe(5);
    expect(PICK_RADIUS).toBeGreaterThanOrEqual(50);
    expect(PICK_RADIUS).toBeLessThanOrEqual(56);
    expect(PLAYER_SPEED).toBeGreaterThanOrEqual(220);
    expect(PLAYER_SPEED).toBeLessThanOrEqual(230);
  });
});

describe('pier layout & rod definitions', () => {
  it('defines 8 rods with unique numbers and 8 distinct colors, four on each rail', () => {
    expect(ROD_DEFS).toHaveLength(8);
    expect(ROD_DEFS.map((r) => r.number)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(new Set(ROD_DEFS.map((r) => r.color)).size).toBe(8);
    expect(ROD_COLORS).toHaveLength(8);
    expect(ROD_DEFS.filter((r) => r.side === 'left').map((r) => r.number)).toEqual([1, 2, 3, 4]);
    expect(ROD_DEFS.filter((r) => r.side === 'right').map((r) => r.number)).toEqual([5, 6, 7, 8]);
    expect(rodDef(1)?.number).toBe(1);
    expect(rodDef(8)?.number).toBe(8);
    expect(rodDef(0)).toBeUndefined();
    expect(rodDef(9)).toBeUndefined();
  });

  it('has a valid fixed layout: stands on the deck, spots walkable, bobbers over the lake, no overlaps', () => {
    expect(validateLayout()).toEqual([]);
    for (const rod of ROD_DEFS) {
      expect(Math.abs(rod.standX - PIER.cx)).toBeLessThan(pierHalfWidth(rod.standY));
      expect(onPier(rod.spotX, rod.spotY, 16)).toBe(true);
      expect(inWater(rod.bobberX, rod.bobberY)).toBe(true);
      expect(Math.abs(rod.spotX - rod.standX)).toBe(52);
      expect(rod.standX + (rod.side === 'left' ? -CAST_OUT : CAST_OUT)).toBe(rod.bobberX);
      expect(rod.standY + CAST_DOWN).toBe(rod.bobberY);
    }
    // every stand pair is well spaced
    for (let i = 0; i < ROD_DEFS.length; i += 1) {
      for (let j = i + 1; j < ROD_DEFS.length; j += 1) {
        const a = ROD_DEFS[i]!;
        const b = ROD_DEFS[j]!;
        expect(Math.hypot(a.standX - b.standX, a.standY - b.standY)).toBeGreaterThanOrEqual(90);
      }
    }
  });

  it('starts both anglers on the pier with room below the top chips', () => {
    expect(onPier(SPAWNS.left.x, SPAWNS.left.y, 16)).toBe(true);
    expect(onPier(SPAWNS.right.x, SPAWNS.right.y, 16)).toBe(true);
    expect(playerSpawn('left')).toEqual(SPAWNS.left);
    expect(playerSpawn('left')).not.toBe(SPAWNS.left);
    expect(PLAYER_MIN_Y - 90 - 12 - 11).toBeGreaterThan(44 + 12);
  });

  it('finds lake water beyond the rail and keeps the deck walkable (trapezoid widens toward the viewer)', () => {
    expect(pierHalfWidth(PIER.topY)).toBe(PIER.topHalfW);
    expect(pierHalfWidth(PIER.bottomY)).toBe(PIER.bottomHalfW);
    expect(pierHalfWidth(500)).toBeGreaterThan(pierHalfWidth(300));
    expect(onPier(640, 400, 16)).toBe(true);
    expect(inWater(60, 400)).toBe(true);
    expect(onPier(60, 400)).toBe(false);
    expect(inWater(640, 400)).toBe(false);
    expect(onPier(640, 120)).toBe(false); // above the walkable top edge
    expect(onPier(640, 715)).toBe(false); // beyond the front edge
  });
});

describe('createRodSet', () => {
  it('creates 8 entries ordered 1..8 with exactly 2 evil and 6 good fish', () => {
    const set = createRodSet(seeded(1234));
    expect(set).toHaveLength(8);
    expect(set.map((e) => e.rodNumber)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(set.filter((e) => e.content === 'evil')).toHaveLength(2);
    expect(set.filter((e) => e.content === 'good')).toHaveLength(6);
  });

  it('keeps the 2/6 split for many random seeds and shuffles the positions', () => {
    const layouts = new Set<string>();
    const evilPairs = new Set<string>();
    for (let seed = 0; seed < 240; seed += 1) {
      const set = createRodSet(seeded(seed * 7919 + 3));
      expect(set.filter((e) => e.content === 'evil').length).toBe(2);
      expect(set.filter((e) => e.content === 'good').length).toBe(6);
      layouts.add(set.map((e) => (e.content === 'evil' ? 'E' : 'G')).join(''));
      evilPairs.add(set.filter((e) => e.content === 'evil').map((e) => e.rodNumber).join('-'));
    }
    // all 28 unordered evil pairs are reachable; no fixed/seeded layout
    expect(layouts.size).toBeGreaterThan(20);
    expect(evilPairs.size).toBe((ROD_COUNT * (ROD_COUNT - 1)) / 2);
  });

  it('is deterministic for the same RNG and handles boundary RNG values', () => {
    const a = createRodSet(seeded(42));
    const b = createRodSet(seeded(42));
    expect(a).toEqual(b);
    const zero = createRodSet(() => 0);
    const almostOne = createRodSet(() => 0.999999);
    expect(zero.filter((e) => e.content === 'evil')).toHaveLength(2);
    expect(almostOne.filter((e) => e.content === 'evil')).toHaveLength(2);
    const weird = createRodSet(() => Number.NaN);
    expect(weird.filter((e) => e.content === 'evil')).toHaveLength(2);
    // two fresh sets from independent random draws differ (not a fixed layout)
    const r1 = createRodSet(Math.random).map((e) => e.content).join('');
    const r2 = createRodSet(Math.random).map((e) => e.content).join('');
    const r3 = createRodSet(Math.random).map((e) => e.content).join('');
    expect(new Set([r1, r2, r3]).size).toBeGreaterThan(1);
    // fresh array each call
    expect(createRodSet(seeded(1))).not.toBe(a);
  });
});

describe('rollBiteMs & pickAutoRod', () => {
  it('rolls bite waits inclusive between 900 and 1800 ms', () => {
    expect(rollBiteMs(() => 0)).toBe(900);
    expect(rollBiteMs(() => 0.999999)).toBe(1800);
    expect(rollBiteMs(() => 0.5)).toBe(1350);
    expect(rollBiteMs(() => Number.NaN)).toBe(900);
    expect(rollBiteMs(() => 1)).toBe(1800);
  });

  it('spreads bite rolls across the whole window and hits both ends', () => {
    const rand = seeded(99);
    const seen = new Set<number>();
    for (let i = 0; i < 4000; i += 1) {
      const ms = rollBiteMs(rand);
      expect(ms).toBeGreaterThanOrEqual(BITE_MIN_MS);
      expect(ms).toBeLessThanOrEqual(BITE_MAX_MS);
      expect(Number.isInteger(ms)).toBe(true);
      seen.add(ms);
    }
    expect(seen.has(900)).toBe(true);
    expect(seen.has(1800)).toBe(true);
    expect(seen.size).toBeGreaterThan(300);
  });

  it('picks a uniform random rod from the available list and null when none remain', () => {
    expect(pickAutoRod([], () => 0.5)).toBeNull();
    expect(pickAutoRod([3], () => 0)).toBe(3);
    expect(pickAutoRod([1, 2, 3, 4], () => 0)).toBe(1);
    expect(pickAutoRod([1, 2, 3, 4], () => 0.999999)).toBe(4);
    expect(pickAutoRod([1, 2, 3, 4], () => 0.6)).toBe(3);
    expect(pickAutoRod([1, 2, 3, 4], () => Number.NaN)).toBe(1);
    const rand = seeded(7);
    const seen = new Set<number>();
    for (let i = 0; i < 200; i += 1) seen.add(pickAutoRod([2, 4, 6, 8], rand)!);
    expect([...seen].sort((a, b) => a - b)).toEqual([2, 4, 6, 8]);
  });
});

describe('rod pick validation', () => {
  it('allows a free angler within PICK_RADIUS of an unclaimed stand during the pick phase only', () => {
    const rod = ROD_DEFS[0]!;
    const near = { state: 'free' as const, x: rod.standX + PICK_RADIUS, y: rod.standY };
    const stand = { ...rod, state: 'stand' as const };
    expect(rodInPickRange(near.x, near.y, rod)).toBe(true);
    expect(rodInPickRange(rod.spotX, rod.spotY, rod)).toBe(true); // own fishing spot is in range
    expect(canPickRod('pick', near, stand)).toBe(true);
    // never during the synchronized fishing phase, intro, ending or after the finish
    expect(canPickRod('fishing', near, stand)).toBe(false);
    expect(canPickRod('intro', near, stand)).toBe(false);
    expect(canPickRod('ending', near, stand)).toBe(false);
    expect(canPickRod('finished', near, stand)).toBe(false);
    // an angler who already picked (or is otherwise busy) cannot pick a second rod
    expect(canPickRod('pick', { ...near, state: 'picked' }, stand)).toBe(false);
    expect(canPickRod('pick', { ...near, state: 'fishing' }, stand)).toBe(false);
    expect(canPickRod('pick', { ...near, state: 'waiting' }, stand)).toBe(false);
    expect(canPickRod('pick', { ...near, state: 'thrown' }, stand)).toBe(false);
    expect(canPickRod('pick', { ...near, state: 'safe' }, stand)).toBe(false);
  });

  it('rejects rods already claimed or resolved and heroes just outside the radius', () => {
    const rod = ROD_DEFS[2]!;
    const atSpot = { state: 'free' as const, x: rod.spotX, y: rod.spotY };
    expect(canPickRod('pick', atSpot, { ...rod, state: 'held' })).toBe(false);
    expect(canPickRod('pick', atSpot, { ...rod, state: 'good' })).toBe(false);
    expect(canPickRod('pick', atSpot, { ...rod, state: 'evil' })).toBe(false);
    expect(canPickRod('pick', atSpot, { ...rod, state: 'caught' })).toBe(false);
    const far = { state: 'free' as const, x: rod.standX + PICK_RADIUS + 0.5, y: rod.standY };
    expect(canPickRod('pick', far, { ...rod, state: 'stand' })).toBe(false);
    expect(canPickRod('pick', { state: 'free', x: Number.NaN, y: rod.standY }, { ...rod, state: 'stand' })).toBe(false);
  });

  it('finds the nearest claimable rod for a free hero, ignoring claimed ones and breaking ties by number', () => {
    const list = rods();
    const r1 = ROD_DEFS[0]!;
    const free = { state: 'free' as const, x: r1.spotX, y: r1.spotY };
    expect(nearestAvailableRod(free, list)).toBe(1);
    expect(nearestAvailableRod({ ...free, state: 'fishing' }, list)).toBeNull();
    expect(nearestAvailableRod({ ...free, state: 'picked' }, list)).toBeNull();
    list[0] = { ...list[0]!, state: 'held' };
    expect(nearestAvailableRod(free, list)).toBeNull(); // spot of rod 1 is far from other stands
    const tie: PickRod[] = [
      { number: 6, state: 'stand', standX: 600, standY: 336 },
      { number: 2, state: 'stand', standX: 600, standY: 420 },
      { number: 4, state: 'stand', standX: 640, standY: 420 },
    ];
    const p = { state: 'free' as const, x: 600, y: 378 };
    expect(nearestAvailableRod(p, tie, 50)).toBe(2);
  });
});

describe('bite timers, shared pick window & round transitions', () => {
  it('advances a bite timer and clamps at zero', () => {
    expect(advanceBite(1000, 160)).toBe(840);
    expect(advanceBite(100, 250)).toBe(0);
    expect(advanceBite(0, 16)).toBe(0);
    expect(advanceBite(500, -30)).toBe(500);
    expect(advanceBite(Number.NaN, 16)).toBe(0);
  });

  it('ticks the single shared 15 s pick clock, expires at 0 and stays null outside the pick phase', () => {
    expect(tickPickTimer(15000, 160)).toEqual({ leftMs: 14840, expired: false });
    expect(tickPickTimer(100, 160)).toEqual({ leftMs: 0, expired: true });
    expect(tickPickTimer(0, 16)).toEqual({ leftMs: 0, expired: true });
    expect(tickPickTimer(null, 16)).toEqual({ leftMs: null, expired: false });
    expect(tickPickTimer(1000, -50)).toEqual({ leftMs: 1000, expired: false });
    // picking early never resets the clock: same shared value keeps ticking down
    let left: number | null = AUTO_PICK_MS;
    for (let i = 0; i < 40; i += 1) left = tickPickTimer(left, 100).leftMs;
    expect(left).toBe(11000);
    expect(tickPickTimer(left, 11000).expired).toBe(true);
  });

  it('formats the shared pick countdown chip, e.g. PICK A ROD! 0:15', () => {
    expect(pickTimerText(15000)).toBe('PICK A ROD! 0:15');
    expect(pickTimerText(14840)).toBe('PICK A ROD! 0:15');
    expect(pickTimerText(8000)).toBe('PICK A ROD! 0:08');
    expect(pickTimerText(8001)).toBe('PICK A ROD! 0:09');
    expect(pickTimerText(400)).toBe('PICK A ROD! 0:01');
    expect(pickTimerText(0)).toBe('PICK A ROD! 0:00');
    expect(pickTimerText(null)).toBe('');
  });

  it('only leaves the pick phase once BOTH anglers hold a rod (first picker waits)', () => {
    expect(bothPicked({ left: 'picked', right: 'free' })).toBe(false);
    expect(bothPicked({ left: 'free', right: 'picked' })).toBe(false);
    expect(bothPicked({ left: 'free', right: 'free' })).toBe(false);
    expect(bothPicked({ left: 'picked', right: 'picked' })).toBe(true);
    expect(bothPicked({ left: 'picked', right: 'fishing' })).toBe(false);
    expect(bothWaiting({ left: 'waiting', right: 'waiting' })).toBe(true);
    expect(bothWaiting({ left: 'waiting', right: 'fishing' })).toBe(false);
    expect(bothWaiting({ left: 'waiting', right: 'free' })).toBe(false);
  });
});

describe('bite batch resolution', () => {
  it('resolves a lone good fish as +1 and nothing evil', () => {
    expect(resolveBites([bite('left', 3, 'good')])).toEqual({
      good: [{ side: 'left', rodNumber: 3, points: 1 }],
      evil: [],
    });
    expect(resolveBites([])).toEqual({ good: [], evil: [] });
  });

  it('resolves a lone evil fish as evil only', () => {
    expect(resolveBites([bite('right', 7, 'evil')])).toEqual({
      good: [],
      evil: [{ side: 'right', rodNumber: 7 }],
    });
  });

  it('keeps both the good +1 and the evil catch when one of each lands in the same frame', () => {
    const res = resolveBites([bite('left', 2, 'good'), bite('right', 5, 'evil')]);
    expect(res.good).toEqual([{ side: 'left', rodNumber: 2, points: 1 }]);
    expect(res.evil).toEqual([{ side: 'right', rodNumber: 5 }]);
  });

  it('reports both evil catches when both anglers hook evil fish in the same batch', () => {
    const res = resolveBites([bite('left', 1, 'evil'), bite('right', 8, 'evil')]);
    expect(res.good).toEqual([]);
    expect(res.evil.map((e) => e.side)).toEqual(['left', 'right']);
  });

  it('resolves two good fish independently and keeps only the first bite per side', () => {
    const res = resolveBites([bite('left', 2, 'good'), bite('right', 4, 'good'), bite('left', 6, 'evil')]);
    expect(res.good.map((g) => g.side)).toEqual(['left', 'right']);
    expect(res.evil).toEqual([]);
  });

  it('applies +1 without mutating the scores map', () => {
    const before = heroMap(0);
    const after = applyGoodCatch(before, 'peach');
    expect(after.peach).toBe(1);
    expect(before.peach).toBe(0);
    expect(applyGoodCatch(after, 'peach').peach).toBe(2);
    expect(applyGoodCatch({ ...after, bowser: 3 }, 'bowser', 2).bowser).toBe(5);
  });
});

describe('decideWinner', () => {
  it('does not end the match while no evil fish was caught and rods remain', () => {
    expect(decideWinner(winnerInput({ points: { left: 3, right: 0 } }))).toEqual({
      over: false,
      winner: null,
      reasonKind: 'none',
      threwSides: [],
    });
  });

  it('throws the evil catcher and awards the win to the OTHER angler even with fewer points', () => {
    // P1 (Mario) has 2 points, P2 (Luigi) has 0; Mario hooks the evil fish -> Luigi wins.
    const d = decideWinner(winnerInput({ evilSides: ['left'], points: { left: 2, right: 0 } }));
    expect(d).toEqual({ over: true, winner: 'luigi', reasonKind: 'evil', threwSides: ['left'] });
    const d2 = decideWinner(winnerInput({ evilSides: ['right'], points: { left: 4, right: 0 } }));
    expect(d2.winner).toBe('mario');
    expect(d2.threwSides).toEqual(['right']);
    expect(d2.reasonKind).toBe('evil');
  });

  it('is a draw when both anglers hook evil fish (same frame or batch)', () => {
    const both = decideWinner(winnerInput({ evilSides: ['left', 'right'], points: { left: 0, right: 2 } }));
    expect(both).toEqual({ over: true, winner: 'draw', reasonKind: 'evil', threwSides: ['left', 'right'] });
    const dupes = decideWinner(winnerInput({ evilSides: ['right', 'right', 'left'], points: { left: 0, right: 2 } }));
    expect(dupes.winner).toBe('draw');
    expect(dupes.threwSides).toEqual(['right', 'left']);
  });

  it('falls back to points when all rods are used with no evil fish', () => {
    const win = decideWinner(winnerInput({ exhausted: true, points: { left: 3, right: 2 } }));
    expect(win).toEqual({ over: true, winner: 'mario', reasonKind: 'exhausted', threwSides: [] });
    const winRight = decideWinner(winnerInput({ exhausted: true, points: { left: 1, right: 2 } }));
    expect(winRight.winner).toBe('luigi');
    const tie = decideWinner(winnerInput({ exhausted: true, points: { left: 2, right: 2 } }));
    expect(tie.winner).toBe('draw');
    expect(tie.over).toBe(true);
    expect(tie.reasonKind).toBe('exhausted');
  });

  it('lets the evil fish rule win over exhaustion and ignores invalid sides', () => {
    const d = decideWinner(winnerInput({ evilSides: ['left'], exhausted: true, points: { left: 5, right: 0 } }));
    expect(d.winner).toBe('luigi');
    expect(d.reasonKind).toBe('evil');
    const bogus = decideWinner(winnerInput({ evilSides: ['up' as 'left'], exhausted: true, points: { left: 0, right: 1 } }));
    expect(bogus.reasonKind).toBe('exhausted');
    expect(bogus.winner).toBe('luigi');
    expect(decideWinner(winnerInput({ evilSides: ['left'], points: { left: -3, right: Number.NaN } })).winner).toBe('luigi');
  });

  it('names the winner and formats the results reason for every ending', () => {
    const evilLeft = decideWinner(winnerInput({ evilSides: ['left'], points: { left: 2, right: 0 } }));
    expect(finishReason(evilLeft, { ...COPY, points: { left: 2, right: 0 } })).toBe('Mario hooked an evil spiky fish — Luigi wins!');
    const evilRight = decideWinner(winnerInput({ evilSides: ['right'], points: { left: 0, right: 2 } }));
    expect(finishReason(evilRight, { ...COPY, points: { left: 0, right: 2 } })).toBe('Luigi hooked an evil spiky fish — Mario wins!');
    const both = decideWinner(winnerInput({ evilSides: ['left', 'right'], points: { left: 1, right: 1 } }));
    expect(finishReason(both, { ...COPY, points: { left: 1, right: 1 } })).toBe('Both anglers hooked evil fish — draw!');
    const exhaustedLeft = decideWinner(winnerInput({ exhausted: true, points: { left: 3, right: 2 } }));
    expect(finishReason(exhaustedLeft, { ...COPY, points: { left: 3, right: 2 } })).toBe('All rods used — Mario wins on points 3–2!');
    const exhaustedRight = decideWinner(winnerInput({ exhausted: true, points: { left: 1, right: 3 } }));
    expect(finishReason(exhaustedRight, { ...COPY, points: { left: 1, right: 3 } })).toBe('All rods used — Luigi wins on points 3–1!');
    const tie = decideWinner(winnerInput({ exhausted: true, points: { left: 2, right: 2 } }));
    expect(finishReason(tie, { ...COPY, points: { left: 2, right: 2 } })).toBe('All rods used — draw on points 2–2!');
    expect(finishReason(decideWinner(winnerInput()), { ...COPY, points: { left: 0, right: 0 } })).toBe('');
  });

  it('uses the active hero names for non-default rosters (e.g. Peach vs Waluigi)', () => {
    const peachRoster = { leftHero: 'peach' as const, rightHero: 'waluigi' as const };
    const copy = { leftName: 'Peach', rightName: 'Waluigi', points: { left: 1, right: 0 }, ...peachRoster };
    const d = decideWinner(winnerInput({ evilSides: ['right'], points: { left: 1, right: 0 }, ...peachRoster }));
    expect(d.winner).toBe('peach');
    expect(finishReason(d, copy)).toBe('Waluigi hooked an evil spiky fish — Peach wins!');
    expect(winnerName('peach', copy)).toBe('Peach');
    expect(winnerName('waluigi', copy)).toBe('Waluigi');
    expect(winnerName('draw', copy)).toBe('draw');
    expect(winnerName(null, copy)).toBe('draw');
  });
});

describe('ending banner copy', () => {
  it('announces SPLASH + winner on an evil catch and draw when both splash', () => {
    const single = decideWinner(winnerInput({ evilSides: ['left'], points: { left: 2, right: 0 } }));
    expect(endingCopy(single, copyWith({ left: 2, right: 0 }))).toEqual({
      title: 'SPLASH!',
      sub: 'EVIL FISH! MARIO IS ALL WET — LUIGI WINS!',
    });
    const singleRight = decideWinner(winnerInput({ evilSides: ['right'], points: { left: 0, right: 1 } }));
    expect(endingCopy(singleRight, copyWith({ left: 0, right: 1 }))).toEqual({
      title: 'SPLASH!',
      sub: 'EVIL FISH! LUIGI IS ALL WET — MARIO WINS!',
    });
    const both = decideWinner(winnerInput({ evilSides: ['left', 'right'], points: { left: 0, right: 0 } }));
    expect(endingCopy(both, copyWith({ left: 0, right: 0 }))).toEqual({ title: 'SPLASH!', sub: 'BOTH ANGLERS ARE ALL WET — DRAW!' });
  });

  it('announces ALL RODS USED with the points winner or draw', () => {
    const win = decideWinner(winnerInput({ exhausted: true, points: { left: 2, right: 3 } }));
    expect(endingCopy(win, copyWith({ left: 2, right: 3 }))).toEqual({ title: 'ALL RODS USED!', sub: 'LUIGI WINS 3–2!' });
    const tie = decideWinner(winnerInput({ exhausted: true, points: { left: 4, right: 4 } }));
    expect(endingCopy(tie, copyWith({ left: 4, right: 4 }))).toEqual({ title: 'ALL RODS USED!', sub: 'DRAW ON POINTS 4–4!' });
    expect(endingCopy(decideWinner(winnerInput()), copyWith({ left: 0, right: 0 }))).toEqual({ title: '', sub: '' });
  });
});

describe('evil fish leap & across-the-pier throw helpers', () => {
  it('hurls a left-rail angler into the RIGHT water and a right-rail angler into the LEFT water', () => {
    for (const rod of ROD_DEFS) {
      const landing = acrossPierLanding(rod.side, rod.spotY);
      // opposite side of the pier from the stand
      if (rod.side === 'left') expect(landing.x).toBeGreaterThan(PIER.cx);
      else expect(landing.x).toBeLessThan(PIER.cx);
      // lands in open lake water, not on the deck
      expect(inWater(landing.x, landing.y)).toBe(true);
      expect(onPier(landing.x, landing.y, 16)).toBe(false);
      // at least ~90 px beyond the far rail and inside the 1280x720 frame
      expect(Math.abs(landing.x - PIER.cx)).toBeGreaterThan(pierHalfWidth(landing.y) + 90);
      expect(landing.x).toBeGreaterThanOrEqual(44);
      expect(landing.x).toBeLessThanOrEqual(1280 - 44);
      expect(landing.y).toBeGreaterThanOrEqual(196);
      expect(landing.y).toBeLessThanOrEqual(694);
      // roughly same / slightly closer-to-viewer y, and a long horizontal throw across the deck
      expect(landing.y).toBeGreaterThan(rod.spotY);
      expect(landing.y - rod.spotY).toBeLessThanOrEqual(40);
      expect(Math.abs(landing.x - rod.spotX)).toBeGreaterThan(420);
    }
  });

  it('is deterministic, clamps out-of-range y and handles non-finite input safely', () => {
    expect(acrossPierLanding('left', 300)).toEqual(acrossPierLanding('left', 300));
    const hi = acrossPierLanding('left', 9999);
    expect(hi.y).toBe(684);
    expect(inWater(hi.x, hi.y)).toBe(true);
    const lo = acrossPierLanding('right', -9999);
    expect(lo.y).toBe(196);
    expect(inWater(lo.x, lo.y)).toBe(true);
    expect(Number.isFinite(acrossPierLanding('left', Number.NaN).x)).toBe(true);
  });

  it('follows a long arc that starts at the stand, peaks mid-pier and ends at the landing point', () => {
    for (const rod of ROD_DEFS) {
      const landing = acrossPierLanding(rod.side, rod.spotY);
      const start = throwArcPoint(rod.spotX, rod.spotY, landing.x, landing.y, 0);
      const mid = throwArcPoint(rod.spotX, rod.spotY, landing.x, landing.y, 0.5);
      const end = throwArcPoint(rod.spotX, rod.spotY, landing.x, landing.y, 1);
      expect(start).toEqual({ x: rod.spotX, y: rod.spotY, lift: 0 });
      expect(end.x).toBeCloseTo(landing.x, 5);
      expect(end.y).toBeCloseTo(landing.y, 5);
      expect(end.lift).toBeCloseTo(0, 5);
      expect(mid.lift).toBeCloseTo(THROW_ARC_HEIGHT, 5);
      expect(mid.x).toBeCloseTo((rod.spotX + landing.x) / 2, 5);
      // mid-flight the hero is lifted high and over the deck (between the two rails)
      expect(onPier(mid.x, mid.y, 0)).toBe(true);
      expect(mid.y - mid.lift).toBeLessThan(mid.y - 120);
      // monotonic ground track across the pier
      const q1 = throwArcPoint(rod.spotX, rod.spotY, landing.x, landing.y, 0.25);
      const q3 = throwArcPoint(rod.spotX, rod.spotY, landing.x, landing.y, 0.75);
      if (rod.side === 'left') {
        expect(q1.x).toBeGreaterThan(rod.spotX);
        expect(q3.x).toBeGreaterThan(q1.x);
        expect(q3.x).toBeLessThan(landing.x);
      } else {
        expect(q1.x).toBeLessThan(rod.spotX);
        expect(q3.x).toBeLessThan(q1.x);
        expect(q3.x).toBeGreaterThan(landing.x);
      }
    }
    expect(throwArcPoint(0, 0, 100, 0, -1).x).toBe(0);
    expect(throwArcPoint(0, 0, 100, 0, 2).x).toBe(100);
  });

  it('splits the ending beat into leap, grab, throw, splash and gloat stages', () => {
    expect(evilCatchStage(0)).toEqual({ stage: 'leap', k: 0 });
    expect(evilCatchStage(EVIL_LEAP_MS / 2).stage).toBe('leap');
    expect(evilCatchStage(EVIL_LEAP_MS / 2).k).toBeCloseTo(0.5, 5);
    expect(evilCatchStage(EVIL_LEAP_MS)).toEqual({ stage: 'grab', k: 0 });
    expect(evilCatchStage(THROW_START_MS - 1).stage).toBe('grab');
    expect(evilCatchStage(THROW_START_MS)).toEqual({ stage: 'throw', k: 0 });
    const midThrow = evilCatchStage(THROW_START_MS + THROW_ARC_MS / 2);
    expect(midThrow.stage).toBe('throw');
    expect(midThrow.k).toBeCloseTo(0.5, 5);
    expect(evilCatchStage(SPLASH_AT_MS)).toEqual({ stage: 'gloat', k: 0 });
    expect(evilCatchStage(SPLASH_AT_MS + 210).stage).toBe('gloat');
    expect(evilCatchStage(SPLASH_AT_MS + 420)).toEqual({ stage: 'gloat', k: 1 });
    expect(evilCatchStage(ENDING_MS)).toEqual({ stage: 'gloat', k: 1 });
    expect(evilCatchStage(Number.NaN)).toEqual({ stage: 'leap', k: 0 });
  });
});

describe('movement & pier bounds', () => {
  it('normalizes diagonal movement and picks facing from horizontal motion', () => {
    const straight = moveVector({ up: false, down: false, left: false, right: true });
    expect(straight).toEqual({ vx: PLAYER_SPEED, vy: 0 });
    const diag = moveVector({ up: true, down: false, left: false, right: true });
    expect(Math.hypot(diag.vx, diag.vy)).toBeCloseTo(PLAYER_SPEED, 5);
    expect(diag.vx).toBeCloseTo(PLAYER_SPEED * Math.SQRT1_2, 5);
    expect(diag.vy).toBeCloseTo(-PLAYER_SPEED * Math.SQRT1_2, 5);
    expect(moveVector({ up: true, down: true, left: true, right: true })).toEqual({ vx: 0, vy: 0 });
    expect(facingForMove(1, -10)).toBe(-1);
    expect(facingForMove(-1, 10)).toBe(1);
    expect(facingForMove(-1, 0)).toBe(-1);
  });

  it('clamps points onto the pier trapezoid and keeps both anglers inside while walking', () => {
    expect(clampToPier(10, 400, 16)).toEqual({ x: PIER.cx - pierHalfWidth(400) + 16, y: 400 });
    expect(clampToPier(1270, 400, 16)).toEqual({ x: PIER.cx + pierHalfWidth(400) - 16, y: 400 });
    expect(clampToPier(640, 10, 16).y).toBe(PLAYER_MIN_Y);
    expect(clampToPier(640, 9999, 16).y).toBe(PLAYER_MAX_Y);
    // walking hard left into the rail stops at the rail instead of leaving the deck
    let pos = { x: 640, y: 400 };
    for (let i = 0; i < 40; i += 1) pos = moveOnPier(pos.x, pos.y, -20, 0);
    expect(onPier(pos.x, pos.y, 16)).toBe(true);
    expect(pos.x).toBeCloseTo(PIER.cx - pierHalfWidth(400) + 16, 5);
    // walking up along the sloped rail slides inward and stays on the pier
    for (let i = 0; i < 80; i += 1) pos = moveOnPier(pos.x, pos.y, -20, -16);
    expect(onPier(pos.x, pos.y, 16)).toBe(true);
    expect(pos.y).toBe(PLAYER_MIN_Y);
  });

  it('lets a hero walk from each spawn to every rod fishing spot without leaving the pier', () => {
    for (const side of ['left', 'right'] as const) {
      for (const rod of ROD_DEFS) {
        let pos = { ...SPAWNS[side] };
        for (let i = 0; i < 600; i += 1) {
          const dx = rod.spotX - pos.x;
          const dy = rod.spotY - pos.y;
          const dist = Math.hypot(dx, dy);
          if (dist < 2) break;
          const step = Math.min(dist, 12);
          pos = moveOnPier(pos.x, pos.y, (dx / dist) * step, (dy / dist) * step, 16);
        }
        expect(Math.hypot(rod.spotX - pos.x, rod.spotY - pos.y)).toBeLessThan(3);
        expect(onPier(pos.x, pos.y, 16)).toBe(true);
        expect(rodInPickRange(pos.x, pos.y, rod)).toBe(true);
      }
    }
  });
});

describe('input, HUD & copy', () => {
  it('maps 10 physical keys: WASD + F for P1 and arrows + Num 0 for P2', () => {
    expect(GAMEPLAY_KEY_CODES).toEqual([
      'KeyW',
      'KeyS',
      'KeyA',
      'KeyD',
      'KeyF',
      'ArrowUp',
      'ArrowDown',
      'ArrowLeft',
      'ArrowRight',
      'Numpad0',
    ]);
    expect(new Set(GAMEPLAY_KEY_CODES).size).toBe(10);
    expect(SIDE_KEY_CODES.left.action).toEqual(['KeyF']);
    expect(SIDE_KEY_CODES.right.action).toEqual(['Numpad0']);
    expect(GAMEPLAY_KEY_CODES).not.toContain('KeyP');
    expect(GAMEPLAY_KEY_CODES).not.toContain('Escape');
    const held = new Set(['KeyW', 'KeyA', 'KeyF']);
    expect(sideInput(held, 'left')).toEqual({ up: true, down: false, left: true, right: false, action: true });
    expect(sideInput(new Set(['ArrowRight', 'Numpad0']), 'right')).toEqual({
      up: false,
      down: false,
      left: false,
      right: true,
      action: true,
    });
  });

  it('builds the HUD with zero time left, 5/5 hearts for active heroes and zeros for the rest', () => {
    const hud = initialHud(ROSTER);
    expect(hud.timeLeftMs).toBe(0);
    expect(hud.score).toEqual(initialScores());
    expect(hud.hp).toEqual({ mario: 5, luigi: 5, peach: 0, daisy: 0, bowser: 0, waluigi: 0 });
    expect(hud.maxHp).toEqual(hud.hp);
    const scored = buildHud({ ...heroMap(0), mario: 2, peach: 4 }, { leftHero: 'peach', rightHero: 'waluigi' });
    expect(scored.score.mario).toBe(2);
    expect(scored.score.peach).toBe(4);
    expect(scored.hp).toEqual({ mario: 0, luigi: 0, peach: 5, daisy: 0, bowser: 0, waluigi: 5 });
    expect(scored.maxHp.peach).toBe(5);
    expect(scored.timeLeftMs).toBe(0);
  });

  it('resolves active hero sides', () => {
    expect(sideOfHero('mario', ROSTER)).toBe('left');
    expect(sideOfHero('luigi', ROSTER)).toBe('right');
    expect(sideOfHero('peach', ROSTER)).toBeNull();
    expect(sideOfHero('bowser', { leftHero: 'bowser', rightHero: 'waluigi' })).toBe('left');
  });

  it('provides the intro rules, pick prompts, chip copy and fishing label', () => {
    expect(INTRO_BANNER.title).toBe('FISHING RODS!');
    expect(INTRO_BANNER.rule1).toBe('BOTH PICK A ROD: F / NUM 0 AT A STAND');
    expect(INTRO_BANNER.rule2).toBe('15 SECONDS TO CHOOSE — THEN BOTH FISH BITE!');
    expect(INTRO_BANNER.rule3).toBe('GOOD FISH = +1 POINT');
    expect(INTRO_BANNER.rule4).toBe('EVIL SPIKY FISH = SPLASH! GAME OVER');
    expect(INTRO_BANNER.rule5).toBe('LAST ANGLER STANDING WINS!');
    expect(PICK_STATUS).toBe('PICK A ROD!');
    expect(PICK_STATUS.length).toBeGreaterThan(0);
    expect(WAITING_FOR).toEqual({ left: 'WAITING FOR P2…', right: 'WAITING FOR P1…' });
    // The waiting angler's own pill names the OTHER angler (left = P1 waits for P2, right = P2 waits for P1).
    expect(waitingLabel('left')).toBe('WAITING FOR P2…');
    expect(waitingLabel('right')).toBe('WAITING FOR P1…');
    expect(waitingLabel('left')).not.toBe(waitingLabel('right'));
    expect(WAITING_CATCH_LABEL).toContain('WAITING');
    expect(FLOATER_AUTO).toBe('AUTO PICK!');
    expect(FLOATER_GOOD).toBe('+1');
    expect(FLOATER_SPLASH).toBe('SPLASH!');
    expect(PICK_PROMPTS).toEqual({ left: 'F: PICK ROD!', right: 'Num 0: PICK ROD!' });
    expect(rodsLeftText(8)).toBe('RODS LEFT: 8/8');
    expect(rodsLeftText(0)).toBe('RODS LEFT: 0/8');
    expect(rodsLeftText(-2)).toBe('RODS LEFT: 0/8');
    expect(rodsLeftText(20)).toBe('RODS LEFT: 8/8');
    expect(HINT_CHIP_TEXT).toContain('+1');
    expect(HINT_CHIP_TEXT).toContain('SPLASH');
    expect(FISHING_LABEL).toBe('FISHING');
  });
});
