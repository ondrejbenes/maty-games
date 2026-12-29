import { describe, expect, it } from 'vitest';
import type { PlayerId } from '../../engine/types';
import {
  CAR,
  CAR_BOUNDS,
  DIFFICULTY_HINTS,
  EXITS,
  FLOOR_A,
  FLOOR_B,
  FLOOR_C,
  FLOOR_D,
  GAMEPLAY_KEY_CODES,
  HATCHES,
  INTRO_HINTS,
  JUMP_APEX_PX,
  LEVEL_RISE,
  MAX_HP,
  MAX_JUMP_RISE_PX,
  MAX_ROUNDS,
  PICKUPS,
  PICKUP_POINTS,
  PLAYER_IFRAMES_MS,
  PLATFORMS,
  ROCK_TOP_Y,
  ROUNDS_TO_WIN,
  SIDE_KEY_CODES,
  STARTS,
  TIME_LIMITS_MS,
  TURTLE_CONTACT_X_MS,
  TURTLE_STARTS,
  TURTLE_WAIT_Y_MS,
  WAYPOINTS,
  WAYPOINT_EDGES,
  advanceContactWindup,
  advanceTurtleWait,
  applyRoundOutcome,
  buildHud,
  buildPlatformGraph,
  buildWaypointGraph,
  carTouchesPickup,
  collectPickupScore,
  contactProgress,
  corridorCapRise,
  decideMatchWinner,
  difficultyHintFor,
  dropLandingPlatform,
  exitTouched,
  firstEscape,
  getPlatform,
  getWaypoint,
  hatchClimb,
  hopFeasible,
  initialHud,
  initialMatchState,
  isMatchDecided,
  isTurtleWaiting,
  makeCarState,
  matchFinishReason,
  nearestWaypointId,
  reachablePlatforms,
  resolveRaceEnd,
  resolveRound,
  roomBoundsAt,
  stepToward,
  shortestWaypointPath,
  sideAxis,
  sideHero,
  stepCar,
  timeLimitFor,
  validateMaze,
  waitProgress,
  winPips,
  type MatchState,
  type RoundInput,
  type Side,
} from './rules';
import { SOLIDS } from './rules';

const NAMES = { leftName: 'Peach', rightName: 'Daisy' } as const;
const FLOOR_Y: Record<string, number> = { A: FLOOR_A, B: FLOOR_B, C: FLOOR_C, D: FLOOR_D };

function round(partial: Partial<RoundInput> = {}): RoundInput {
  return { escaped: null, timeUp: false, leftOut: false, rightOut: false, leftPoints: 0, rightPoints: 0, ...NAMES, ...partial };
}

function settle(car: ReturnType<typeof makeCarState>): void {
  for (let i = 0; i < 4; i += 1) stepCar(car, 16, { move: 0, jump: false }, SOLIDS);
}

/** Runs a car with a simple input script; `until` stops early when it returns true. */
function simulate(
  car: ReturnType<typeof makeCarState>,
  input: { move: -1 | 0 | 1; jumpEveryMs?: number; maxMs: number },
  until?: (c: ReturnType<typeof makeCarState>) => boolean,
): { jumped: number; landed: number; hitWall: number; elapsedMs: number } {
  const stepMs = 1000 / 60;
  let sinceJump = 1e9;
  let jumped = 0;
  let landed = 0;
  let hitWall = 0;
  let elapsedMs = 0;
  while (elapsedMs < input.maxMs) {
    let jump = false;
    if (input.jumpEveryMs !== undefined && car.grounded && sinceJump >= input.jumpEveryMs) {
      jump = true;
      sinceJump = 0;
    }
    const info = stepCar(car, stepMs, { move: input.move, jump }, SOLIDS);
    if (info.jumped) jumped += 1;
    if (info.landed) landed += 1;
    if (info.hitWall) hitWall += 1;
    sinceJump += stepMs;
    elapsedMs += stepMs;
    if (until?.(car)) break;
  }
  return { jumped, landed, hitWall, elapsedMs };
}

const onFloor = (car: { y: number }, level: keyof typeof FLOOR_Y): boolean => Math.abs(car.y - (FLOOR_Y[level]! - CAR.halfH)) < 1;

describe('Gold Mountain — difficulty time limits', () => {
  it('uses exact escape time limits per difficulty', () => {
    expect(TIME_LIMITS_MS).toEqual({ easy: 100000, normal: 80000, hard: 60000 });
    expect(timeLimitFor('easy')).toBe(100000);
    expect(timeLimitFor('normal')).toBe(80000);
    expect(timeLimitFor('hard')).toBe(60000);
  });

  it('orders limits easy > normal > hard', () => {
    expect(timeLimitFor('easy')).toBeGreaterThan(timeLimitFor('normal'));
    expect(timeLimitFor('normal')).toBeGreaterThan(timeLimitFor('hard'));
  });

  it('derives lobby hints from the limits (100s / 80s / 60s to escape)', () => {
    expect(DIFFICULTY_HINTS).toEqual({ easy: '100s to escape', normal: '80s to escape', hard: '60s to escape' });
    for (const d of ['easy', 'normal', 'hard'] as const) {
      expect(difficultyHintFor(d)).toBe(`${timeLimitFor(d) / 1000}s to escape`);
    }
  });

  it('keeps best-of-three and contact constants at documented values', () => {
    expect(ROUNDS_TO_WIN).toBe(2);
    expect(MAX_ROUNDS).toBe(3);
    expect(MAX_HP).toBe(5);
    expect(PICKUP_POINTS).toBe(10);
    expect(TURTLE_CONTACT_X_MS).toBe(1200);
    expect(TURTLE_WAIT_Y_MS).toBe(3000);
    expect(PLAYER_IFRAMES_MS).toBe(900);
  });
});

describe('Gold Mountain — round resolution', () => {
  it('an escape wins the round even with fewer shiitake points', () => {
    const out = resolveRound(round({ escaped: 'left', leftPoints: 0, rightPoints: 90 }));
    expect(out).toMatchObject({ kind: 'escape', winner: 'left', escaped: 'left' });
    expect(out?.reason).toBe('Peach escaped Gold Mountain!');
    expect(out?.banner).toBe('PEACH ESCAPED!');
  });

  it('right-side escape resolves for P2', () => {
    const out = resolveRound(round({ escaped: 'right' }));
    expect(out).toMatchObject({ kind: 'escape', winner: 'right' });
    expect(out?.reason).toBe('Daisy escaped Gold Mountain!');
  });

  it('escape takes priority over timeout and both-out in the same frame', () => {
    expect(resolveRound(round({ escaped: 'right', timeUp: true, leftOut: true, rightOut: true, leftPoints: 50 }))).toMatchObject({
      kind: 'escape',
      winner: 'right',
    });
    expect(resolveRound(round({ escaped: 'left', leftOut: true, rightOut: true, rightPoints: 50 }))).toMatchObject({
      kind: 'escape',
      winner: 'left',
    });
  });

  it('same-frame double escape goes to P1 (left) deterministically', () => {
    expect(firstEscape({ left: true, right: true })).toBe('left');
    expect(firstEscape({ left: false, right: true })).toBe('right');
    expect(firstEscape({ left: false, right: false })).toBeNull();
  });

  it('returns null while the round is still running', () => {
    expect(resolveRound(round())).toBeNull();
    expect(resolveRound(round({ leftOut: true }))).toBeNull();
    expect(resolveRound(round({ rightOut: true, leftPoints: 30 }))).toBeNull();
  });

  it('timeout: the player with more shiitake points this round wins', () => {
    const out = resolveRound(round({ timeUp: true, leftPoints: 30, rightPoints: 10 }));
    expect(out).toMatchObject({ kind: 'time', winner: 'left', banner: "TIME'S UP!" });
    expect(out?.reason).toBe("Time's up! Peach scored more shiitake (30–10).");
    const right = resolveRound(round({ timeUp: true, leftPoints: 10, rightPoints: 40 }));
    expect(right).toMatchObject({ kind: 'time', winner: 'right' });
    expect(right?.reason).toBe("Time's up! Daisy scored more shiitake (40–10).");
  });

  it('timeout with level points is a drawn round (no round win)', () => {
    const out = resolveRound(round({ timeUp: true, leftPoints: 20, rightPoints: 20 }));
    expect(out).toMatchObject({ kind: 'time', winner: 'draw' });
    expect(out?.reason).toBe("Time's up! Shiitake points level at 20–20 — draw round.");
    expect(out?.banner).toBe("TIME'S UP!");
  });

  it('both cars out resolves on this round’s points (kind bothOut, not a timeout)', () => {
    const out = resolveRound(round({ leftOut: true, rightOut: true, leftPoints: 10, rightPoints: 30 }));
    expect(out).toMatchObject({ kind: 'bothOut', winner: 'right', banner: 'BOTH CARS WRECKED!' });
    expect(out?.reason).toBe('Both cars wrecked! Daisy scored more shiitake (30–10).');
    expect(out?.kind).not.toBe('time');
    expect(out?.banner).not.toBe("TIME'S UP!");
  });

  it('both cars out with level points is a drawn round (bothOut draw copy)', () => {
    const out = resolveRound(round({ leftOut: true, rightOut: true, leftPoints: 0, rightPoints: 0 }));
    expect(out).toMatchObject({ kind: 'bothOut', winner: 'draw', banner: 'BOTH CARS WRECKED!' });
    expect(out?.reason).toBe('Both cars wrecked! Shiitake points level at 0–0 — draw round.');
  });

  it('a timeout plus both out is reported as a timeout', () => {
    const out = resolveRound(round({ timeUp: true, leftOut: true, rightOut: true, leftPoints: 10, rightPoints: 0 }));
    expect(out).toMatchObject({ kind: 'time', winner: 'left' });
  });
});

describe('Gold Mountain — resolveRaceEnd (timeout vs both-out are derived from real facts)', () => {
  const end = (partial: Partial<Parameters<typeof resolveRaceEnd>[0]> = {}) =>
    resolveRaceEnd({ escaped: null, timeLeftMs: 40000, leftOut: false, rightOut: false, leftPoints: 0, rightPoints: 0, ...NAMES, ...partial });

  it('both cars out with time still on the clock is kind bothOut (never TIME’S UP)', () => {
    const out = end({ timeLeftMs: 41234, leftOut: true, rightOut: true, leftPoints: 10, rightPoints: 0 });
    expect(out).toMatchObject({ kind: 'bothOut', winner: 'left', escaped: null, banner: 'BOTH CARS WRECKED!' });
    expect(out?.reason).toBe('Both cars wrecked! Peach scored more shiitake (10–0).');
    expect(out?.reason.startsWith('Time')).toBe(false);
  });

  it('both cars out 0–0 with time remaining is a bothOut drawn round', () => {
    const out = end({ timeLeftMs: 5000, leftOut: true, rightOut: true, leftPoints: 0, rightPoints: 0 });
    expect(out).toMatchObject({ kind: 'bothOut', winner: 'draw', banner: 'BOTH CARS WRECKED!' });
    expect(out?.reason).toBe('Both cars wrecked! Shiitake points level at 0–0 — draw round.');
  });

  it('both cars out with only one side out is not a round end yet', () => {
    expect(end({ leftOut: true, rightOut: false, leftPoints: 50 })).toBeNull();
    expect(end({ leftOut: false, rightOut: true, rightPoints: 50 })).toBeNull();
    expect(end()).toBeNull();
  });

  it('true timeout (clock 0) keeps kind time, TIME’S UP! and the points rule', () => {
    const out = end({ timeLeftMs: 0, leftPoints: 30, rightPoints: 10 });
    expect(out).toMatchObject({ kind: 'time', winner: 'left', banner: "TIME'S UP!" });
    expect(out?.reason).toBe("Time's up! Peach scored more shiitake (30–10).");
    const draw = end({ timeLeftMs: 0, leftPoints: 20, rightPoints: 20 });
    expect(draw).toMatchObject({ kind: 'time', winner: 'draw', banner: "TIME'S UP!" });
    expect(draw?.reason).toBe("Time's up! Shiitake points level at 20–20 — draw round.");
  });

  it('timeout wins over both-out when the clock is 0 in the same frame', () => {
    const out = end({ timeLeftMs: 0, leftOut: true, rightOut: true, leftPoints: 0, rightPoints: 20 });
    expect(out).toMatchObject({ kind: 'time', winner: 'right', banner: "TIME'S UP!" });
    expect(out?.reason).toBe("Time's up! Daisy scored more shiitake (20–0).");
  });

  it('an escape still wins regardless of clock or both cars out', () => {
    expect(end({ escaped: 'right', timeLeftMs: 0, leftOut: true, rightOut: true, leftPoints: 90, rightPoints: 0 })).toMatchObject({
      kind: 'escape',
      winner: 'right',
      banner: 'DAISY ESCAPED!',
    });
    expect(end({ escaped: 'left', timeLeftMs: 30000, leftOut: true, rightOut: true, rightPoints: 90 })).toMatchObject({
      kind: 'escape',
      winner: 'left',
    });
  });
});

describe('Gold Mountain — intro key hints & win pips', () => {
  it('intro hints are plain-ASCII, bright-line friendly and name both sides’ controls', () => {
    expect(INTRO_HINTS.left).toContain('P1');
    expect(INTRO_HINTS.left).toContain('A / D');
    expect(INTRO_HINTS.left).toContain('W');
    expect(INTRO_HINTS.left).toContain('DRIVE');
    expect(INTRO_HINTS.left).toContain('HOP');
    expect(INTRO_HINTS.right).toContain('P2');
    expect(INTRO_HINTS.right).toContain('ARROW KEYS');
    expect(INTRO_HINTS.right).toContain('UP ARROW');
    expect(INTRO_HINTS.right).toContain('DRIVE');
    expect(INTRO_HINTS.right).toContain('HOP');
    // no thin arrow glyphs that vanish at 12 px in the pixel font
    for (const glyph of ['←', '→', '↑', '↓']) {
      expect(INTRO_HINTS.left).not.toContain(glyph);
      expect(INTRO_HINTS.right).not.toContain(glyph);
    }
    // both lines fit inside the 760 px intro panel at 13 px Press Start 2P (1 em advance per glyph)
    expect(INTRO_HINTS.left.length * 13).toBeLessThan(700);
    expect(INTRO_HINTS.right.length * 13).toBeLessThan(700);
  });

  it('win pips give two clearly separate slots: 0 wins empty/empty, 1 win filled/empty, 2 wins filled/filled', () => {
    expect(winPips(0)).toEqual([false, false]);
    expect(winPips(1)).toEqual([true, false]);
    expect(winPips(2)).toEqual([true, true]);
    expect(winPips(3)).toEqual([true, true]); // clamped to 2 slots
    expect(winPips(-1)).toEqual([false, false]);
    expect(winPips(Number.NaN)).toEqual([false, false]);
    expect(winPips(1, 3)).toEqual([true, false, false]);
    expect(winPips(0, 0)).toEqual([]);
  });
});

describe('Gold Mountain — best-of-three match', () => {
  const win = (escaped: Side, leftPoints = 0, rightPoints = 0) => resolveRound(round({ escaped, leftPoints, rightPoints }))!;

  it('applyRoundOutcome banks points and round wins (draws bank points only)', () => {
    let state = initialMatchState();
    state = applyRoundOutcome(state, win('left', 20, 10));
    expect(state).toEqual({ roundWins: { left: 1, right: 0 }, totalPoints: { left: 20, right: 10 }, roundsPlayed: 1 });
    const draw = resolveRound(round({ timeUp: true, leftPoints: 10, rightPoints: 10 }))!;
    state = applyRoundOutcome(state, draw);
    expect(state.roundWins).toEqual({ left: 1, right: 0 });
    expect(state.totalPoints).toEqual({ left: 30, right: 20 });
    expect(state.roundsPlayed).toBe(2);
  });

  it('isMatchDecided: 2 wins ends early, 3 rounds always ends, a 4th round is never played', () => {
    expect(isMatchDecided({ roundWins: { left: 1, right: 0 }, totalPoints: { left: 0, right: 0 }, roundsPlayed: 1 })).toBe(false);
    expect(isMatchDecided({ roundWins: { left: 1, right: 1 }, totalPoints: { left: 0, right: 0 }, roundsPlayed: 2 })).toBe(false);
    expect(isMatchDecided({ roundWins: { left: 2, right: 0 }, totalPoints: { left: 0, right: 0 }, roundsPlayed: 2 })).toBe(true);
    expect(isMatchDecided({ roundWins: { left: 1, right: 2 }, totalPoints: { left: 0, right: 0 }, roundsPlayed: 3 })).toBe(true);
    expect(isMatchDecided({ roundWins: { left: 1, right: 1 }, totalPoints: { left: 0, right: 0 }, roundsPlayed: 3 })).toBe(true);
    expect(isMatchDecided({ roundWins: { left: 0, right: 0 }, totalPoints: { left: 0, right: 0 }, roundsPlayed: 3 })).toBe(true);
  });

  it('decideMatchWinner: more round wins wins even with fewer total points', () => {
    const state: MatchState = { roundWins: { left: 2, right: 0 }, totalPoints: { left: 0, right: 120 }, roundsPlayed: 2 };
    expect(decideMatchWinner(state)).toBe('left');
    const reverse: MatchState = { roundWins: { left: 1, right: 2 }, totalPoints: { left: 90, right: 20 }, roundsPlayed: 3 };
    expect(decideMatchWinner(reverse)).toBe('right');
  });

  it('decideMatchWinner: tied round wins fall back to total shiitake points', () => {
    expect(decideMatchWinner({ roundWins: { left: 1, right: 1 }, totalPoints: { left: 70, right: 90 }, roundsPlayed: 3 })).toBe('right');
    expect(decideMatchWinner({ roundWins: { left: 0, right: 0 }, totalPoints: { left: 30, right: 10 }, roundsPlayed: 3 })).toBe('left');
  });

  it('decideMatchWinner: draw only when rounds and points are both level', () => {
    expect(decideMatchWinner({ roundWins: { left: 1, right: 1 }, totalPoints: { left: 50, right: 50 }, roundsPlayed: 3 })).toBe('draw');
    expect(decideMatchWinner({ roundWins: { left: 0, right: 0 }, totalPoints: { left: 0, right: 0 }, roundsPlayed: 3 })).toBe('draw');
  });

  it('matchFinishReason formats wins, points tiebreak and draw like the spec', () => {
    const wins: MatchState = { roundWins: { left: 2, right: 1 }, totalPoints: { left: 60, right: 120 }, roundsPlayed: 3 };
    expect(matchFinishReason(wins, 'Peach', 'Daisy')).toBe('Best of 3: Peach wins 2–1 (60–120 pts)');
    const early: MatchState = { roundWins: { left: 2, right: 0 }, totalPoints: { left: 0, right: 40 }, roundsPlayed: 2 };
    expect(matchFinishReason(early, 'Peach', 'Daisy')).toBe('Best of 3: Peach wins 2–0 (0–40 pts)');
    const tie: MatchState = { roundWins: { left: 1, right: 1 }, totalPoints: { left: 70, right: 90 }, roundsPlayed: 3 };
    expect(matchFinishReason(tie, 'Mario', 'Luigi')).toBe('Best of 3 tied 1–1 — Luigi wins on points 90–70');
    const draw: MatchState = { roundWins: { left: 1, right: 1 }, totalPoints: { left: 50, right: 50 }, roundsPlayed: 3 };
    expect(matchFinishReason(draw, 'Peach', 'Daisy')).toBe('Draw — levels on rounds and points');
  });

  it('scripted 2–1 match: P1, P2, P1 rounds end 2–1 for P1 only after round 3', () => {
    let state = initialMatchState();
    state = applyRoundOutcome(state, win('left', 10, 20));
    expect(isMatchDecided(state)).toBe(false);
    state = applyRoundOutcome(state, win('right', 30, 10));
    expect(isMatchDecided(state)).toBe(false);
    state = applyRoundOutcome(state, win('left', 0, 40));
    expect(isMatchDecided(state)).toBe(true);
    expect(decideMatchWinner(state)).toBe('left');
    expect(state.roundWins).toEqual({ left: 2, right: 1 });
    expect(state.totalPoints).toEqual({ left: 40, right: 70 });
    expect(matchFinishReason(state, 'Peach', 'Daisy')).toBe('Best of 3: Peach wins 2–1 (40–70 pts)');
  });

  it('scripted 2–0 match ends after round 2 and never plays round 3', () => {
    let state = initialMatchState();
    state = applyRoundOutcome(state, win('left'));
    state = applyRoundOutcome(state, win('left'));
    expect(isMatchDecided(state)).toBe(true);
    expect(state.roundsPlayed).toBe(2);
    expect(decideMatchWinner(state)).toBe('left');
  });

  it('trustWinner scenario: P1 escapes twice with 0 pickups, P2 only farms shiitake', () => {
    let state = initialMatchState();
    state = applyRoundOutcome(state, win('left', 0, 60));
    state = applyRoundOutcome(state, win('left', 0, 60));
    expect(isMatchDecided(state)).toBe(true);
    const winner = decideMatchWinner(state);
    expect(winner).toBe('left');
    expect(state.totalPoints.right).toBeGreaterThan(state.totalPoints.left);
    expect(matchFinishReason(state, 'Mario', 'Luigi')).toBe('Best of 3: Mario wins 2–0 (0–120 pts)');
    expect(matchFinishReason(state, 'Mario', 'Luigi', winner)).toContain('Mario wins 2–0');
  });

  it('three drawn rounds end in a draw or a points tiebreak', () => {
    const drawRound = resolveRound(round({ timeUp: true, leftPoints: 10, rightPoints: 10 }))!;
    let state = initialMatchState();
    for (let i = 0; i < 3; i += 1) state = applyRoundOutcome(state, drawRound);
    expect(isMatchDecided(state)).toBe(true);
    expect(state.roundWins).toEqual({ left: 0, right: 0 });
    expect(decideMatchWinner(state)).toBe('draw');
    expect(matchFinishReason(state, 'Peach', 'Daisy')).toBe('Draw — levels on rounds and points');

    let tb = initialMatchState();
    tb = applyRoundOutcome(tb, resolveRound(round({ timeUp: true, leftPoints: 30, rightPoints: 10 }))!);
    tb = applyRoundOutcome(tb, resolveRound(round({ timeUp: true, leftPoints: 10, rightPoints: 10 }))!);
    tb = applyRoundOutcome(tb, win('right'));
    expect(tb.roundWins).toEqual({ left: 1, right: 1 });
    expect(decideMatchWinner(tb)).toBe('left');
    expect(matchFinishReason(tb, 'Peach', 'Daisy')).toBe('Best of 3 tied 1–1 — Peach wins on points 40–20');
  });
});

describe('Gold Mountain — contact windup, turtle wait, pickups', () => {
  it('windup does not trigger before X and triggers exactly at X', () => {
    let ms = 0;
    let triggered = false;
    for (let i = 0; i < 5; i += 1) {
      const step = advanceContactWindup(ms, true, 200);
      ms = step.ms;
      triggered = triggered || step.triggered;
    }
    expect(ms).toBe(1000);
    expect(triggered).toBe(false);
    expect(advanceContactWindup(ms, true, 200)).toEqual({ ms: 1200, triggered: true });
  });

  it('windup accumulates fractional frames and triggers on the frame that crosses X', () => {
    let ms = 0;
    let hitFrame = -1;
    for (let frame = 1; frame <= 100; frame += 1) {
      const step = advanceContactWindup(ms, true, 1000 / 60);
      ms = step.ms;
      if (step.triggered) {
        hitFrame = frame;
        break;
      }
    }
    expect(hitFrame).toBeGreaterThanOrEqual(72);
    expect(hitFrame).toBeLessThanOrEqual(73);
    expect(ms).toBe(1200);
  });

  it('contact break resets the windup to zero (no damage)', () => {
    let ms = 0;
    ms = advanceContactWindup(ms, true, 800).ms;
    expect(ms).toBe(800);
    const broken = advanceContactWindup(ms, false, 16);
    expect(broken).toEqual({ ms: 0, triggered: false });
    expect(advanceContactWindup(broken.ms, true, 1100)).toEqual({ ms: 1100, triggered: false });
  });

  it('contact progress clamps to 0..1', () => {
    expect(contactProgress(0)).toBe(0);
    expect(contactProgress(600)).toBeCloseTo(0.5);
    expect(contactProgress(5000)).toBe(1);
    expect(contactProgress(-10)).toBe(0);
  });

  it('turtle wait Y counts down to 0, the turtle is waiting only while > 0 and reattacks after Y', () => {
    let wait = TURTLE_WAIT_Y_MS;
    expect(isTurtleWaiting(wait)).toBe(true);
    expect(waitProgress(wait)).toBe(1);
    for (let i = 0; i < 5; i += 1) wait = advanceTurtleWait(wait, 600);
    expect(wait).toBe(0);
    expect(isTurtleWaiting(wait)).toBe(false);
    expect(waitProgress(wait)).toBe(0);
    expect(advanceTurtleWait(100, 500)).toBe(0);
    expect(waitProgress(1500)).toBeCloseTo(0.5);
  });

  it('a fresh windup is needed after the wait expires (second hit takes another full X)', () => {
    expect(advanceContactWindup(1200 - 16, true, 16).triggered).toBe(true);
    let wait = advanceTurtleWait(TURTLE_WAIT_Y_MS, 1500);
    expect(isTurtleWaiting(wait)).toBe(true);
    wait = advanceTurtleWait(wait, 1500);
    expect(isTurtleWaiting(wait)).toBe(false);
    expect(advanceContactWindup(0, true, 1000).triggered).toBe(false);
    expect(advanceContactWindup(1000, true, 200).triggered).toBe(true);
  });

  it('pickups give +10 to the collector round and total scores', () => {
    expect(collectPickupScore({ round: 20, total: 50 })).toEqual({ round: 30, total: 60, gained: 10 });
    expect(collectPickupScore({ round: 0, total: 0 }, 20)).toEqual({ round: 20, total: 20, gained: 20 });
    expect(PICKUPS.every((p) => p.value === PICKUP_POINTS)).toBe(true);
  });

  it('pickup overlap uses the car box (works on the floor and at a hop apex)', () => {
    const air = PICKUPS.find((p) => p.id === 'p2')!;
    const ground = { x: air.x, y: FLOOR_D - CAR.halfH };
    expect(carTouchesPickup(ground, air)).toBe(false); // p2 needs a hop
    expect(carTouchesPickup({ x: air.x, y: ground.y - 40 }, air)).toBe(true);
    const floorPickup = PICKUPS.find((p) => p.id === 'p3')!;
    expect(carTouchesPickup({ x: floorPickup.x, y: FLOOR_D - CAR.halfH }, floorPickup)).toBe(true);
    expect(carTouchesPickup({ x: floorPickup.x - 90, y: FLOOR_D - CAR.halfH }, floorPickup)).toBe(false);
  });
});

describe('Gold Mountain — car physics', () => {
  it('jump apex is ~152 px (free jump in a hatch) and is within the 110–135 design window? no — 150+ by design', () => {
    expect(JUMP_APEX_PX).toBeCloseTo(152, 0);
    expect(JUMP_APEX_PX).toBeGreaterThan(120 + 20);
    // x=330 on D is under hatch HC_L [280,380]: no ceiling, so the full arc is unobstructed
    const car = makeCarState(330, FLOOR_D - CAR.halfH);
    settle(car);
    const startY = car.y;
    let minY = car.y;
    let jumped = 0;
    const stepMs = 1000 / 60;
    for (let i = 0; i < 70; i += 1) {
      const info = stepCar(car, stepMs, { move: 0, jump: i === 0 }, SOLIDS);
      if (info.jumped) jumped += 1;
      minY = Math.min(minY, car.y);
    }
    expect(jumped).toBe(1);
    expect(startY - minY).toBeGreaterThan(145);
    expect(startY - minY).toBeLessThan(160);
    expect(car.grounded).toBe(true);
    expect(car.y).toBeCloseTo(FLOOR_D - CAR.halfH, 1);
  });

  it('holding jump does not auto-hop: a single press jumps once', () => {
    const car = makeCarState(330, FLOOR_D - CAR.halfH);
    settle(car);
    let jumps = 0;
    for (let i = 0; i < 120; i += 1) {
      const info = stepCar(car, 1000 / 60, { move: 0, jump: i === 0 }, SOLIDS);
      if (info.jumped) jumps += 1;
    }
    expect(jumps).toBe(1);
    expect(car.grounded).toBe(true);
  });

  it('accelerates to max speed 265 px/s, turns around quickly and friction stops it', () => {
    const car = makeCarState(900, FLOOR_D - CAR.halfH);
    settle(car);
    simulate(car, { move: 1, maxMs: 400 });
    expect(car.vx).toBeCloseTo(CAR.maxSpeed, 0);
    expect(car.facing).toBe(1);
    const xAtFlip = car.x;
    simulate(car, { move: -1, maxMs: 600 }, (c) => c.vx <= -CAR.maxSpeed + 1);
    expect(car.vx).toBeLessThan(-CAR.maxSpeed + 5);
    expect(car.facing).toBe(-1);
    expect(car.x).toBeLessThan(xAtFlip);
    simulate(car, { move: 0, maxMs: 400 }, (c) => c.vx === 0);
    expect(car.vx).toBe(0);
  });

  it('brakes harder when pressing against existing momentum', () => {
    const car = makeCarState(900, FLOOR_D - CAR.halfH);
    settle(car);
    simulate(car, { move: 1, maxMs: 400 });
    const before = car.vx;
    stepCar(car, 50, { move: -1, jump: false }, SOLIDS);
    // 50 ms of brakeDecel (3200) sheds ~160 px/s (friction alone would only shed 110)
    expect(car.vx).toBeLessThan(before - 140);
    stepCar(car, 60, { move: -1, jump: false }, SOLIDS);
    // 110 ms total flips the velocity to the opposite direction (friction alone would need 121 ms with no thrust)
    expect(car.vx).toBeLessThan(0);
  });

  it('coyote time allows a hop shortly after driving off a ledge', () => {
    // A1 right edge (x = 380) over hatch HA1; drive off and press jump ~50 ms later
    const car = makeCarState(330, FLOOR_A - CAR.halfH, 1);
    settle(car);
    simulate(car, { move: 1, maxMs: 1000 }, (c) => c.x > 380 + CAR.halfW + 2);
    expect(car.grounded).toBe(false);
    stepCar(car, 33, { move: 1, jump: false }, SOLIDS);
    const info = stepCar(car, 16, { move: 1, jump: true }, SOLIDS);
    expect(info.jumped).toBe(true);
    expect(car.vy).toBeLessThan(-500);
  });

  it('jump buffer fires a jump pressed just before landing', () => {
    const car = makeCarState(330, FLOOR_D - CAR.halfH, 1);
    settle(car);
    const floorY = FLOOR_D - CAR.halfH;
    let jumps = 0;
    let pressedSecond = false;
    for (let i = 0; i < 120 && jumps < 2; i += 1) {
      const first = i === 0;
      const falling = car.vy > 0 && !car.grounded;
      const pressBuffered = !pressedSecond && !first && falling && car.y > floorY - 22 && car.y < floorY - 2;
      if (pressBuffered) pressedSecond = true;
      const info = stepCar(car, 1000 / 60, { move: 0, jump: first || pressBuffered }, SOLIDS);
      if (info.jumped) jumps += 1;
    }
    expect(pressedSecond).toBe(true);
    expect(jumps).toBe(2);
  });

  it('collides with tunnel walls, rock walls and stays inside the 1280x720 bounds', () => {
    // D floor right end: driving right stops at the right rock wall (CAR_BOUNDS.maxX = 1214)
    const right = makeCarState(1050, FLOOR_D - CAR.halfH, 1);
    settle(right);
    const res = simulate(right, { move: 1, jumpEveryMs: 200, maxMs: 1200 });
    expect(res.hitWall).toBeGreaterThan(0);
    expect(right.x).toBeLessThanOrEqual(CAR_BOUNDS.maxX + 0.01);
    expect(right.x).toBeGreaterThan(CAR_BOUNDS.maxX - 5);
    expect(right.x + CAR.halfW).toBeLessThanOrEqual(1240.01);
    expect(right.y).toBeLessThanOrEqual(FLOOR_D - CAR.halfH + 0.01);
    // left end too
    const left = makeCarState(200, FLOOR_D - CAR.halfH, -1);
    settle(left);
    simulate(left, { move: -1, maxMs: 1500 }, (c) => c.x <= CAR_BOUNDS.minX + 0.5);
    expect(left.x).toBeGreaterThanOrEqual(CAR_BOUNDS.minX - 0.01);
    expect(left.x - CAR.halfW).toBeGreaterThanOrEqual(WALL_LEFT - 0.01);
    // top rock band: jumping in the top corridor is capped below y = ROCK_TOP_Y
    const top = makeCarState(200, FLOOR_A - CAR.halfH, 1);
    settle(top);
    let minY = top.y;
    for (let i = 0; i < 80; i += 1) {
      stepCar(top, 1000 / 60, { move: 0, jump: i === 0 }, SOLIDS);
      minY = Math.min(minY, top.y);
    }
    expect(minY - CAR.halfH).toBeGreaterThanOrEqual(ROCK_TOP_Y - 0.01);
    expect(top.y).toBeLessThanOrEqual(FLOOR_A - CAR.halfH + 0.01);
  });

  it('a slab-capped tunnel limits jumps to the corridor clearance; hatches give full headroom', () => {
    // Under the C slab on D (x=500): clear 104 -> rise capped at 60
    const capped = makeCarState(500, FLOOR_D - CAR.halfH, 1);
    settle(capped);
    const y0 = capped.y;
    let minY = y0;
    for (let i = 0; i < 80; i += 1) {
      stepCar(capped, 1000 / 60, { move: 0, jump: i === 0 }, SOLIDS);
      minY = Math.min(minY, capped.y);
    }
    expect(y0 - minY).toBeGreaterThan(55);
    expect(y0 - minY).toBeLessThan(64);
    expect(minY - CAR.halfH).toBeGreaterThanOrEqual(FLOOR_C + 16 - 0.01);
    // in hatch HC_L (x=330) the same jump rises the full apex
    const open = makeCarState(330, FLOOR_D - CAR.halfH, 1);
    settle(open);
    const o0 = open.y;
    let oMin = o0;
    for (let i = 0; i < 80; i += 1) {
      stepCar(open, 1000 / 60, { move: 0, jump: i === 0 }, SOLIDS);
      oMin = Math.min(oMin, open.y);
    }
    expect(o0 - oMin).toBeGreaterThan(140);
  });

  it('climbs hatch HC_L from D to C1 (bump + jump, holding left)', () => {
    const car = makeCarState(330, FLOOR_D - CAR.halfH, -1);
    settle(car);
    // jump inside the hatch column, then hold left to land on C1 [40,280]
    let jumped = false;
    for (let i = 0; i < 240; i += 1) {
      const press = !jumped && car.grounded && Math.abs(car.x - 330) < 2;
      if (press) jumped = true;
      if (press) stepCar(car, 1000 / 60, { move: 0, jump: true }, SOLIDS);
      else stepCar(car, 1000 / 60, { move: -1, jump: false }, SOLIDS);
      if (jumped && car.grounded) break;
    }
    expect(onFloor(car, 'C')).toBe(true);
    expect(car.x).toBeLessThan(280 - CAR.halfW + 2);
    expect(car.x).toBeGreaterThan(WALL_LEFT);
  });

  it('climbs hatch HC_L from D to C2 (jump then hold right)', () => {
    const car = makeCarState(330, FLOOR_D - CAR.halfH, 1);
    settle(car);
    let jumped = false;
    for (let i = 0; i < 240; i += 1) {
      const press = !jumped && car.grounded && Math.abs(car.x - 330) < 2;
      if (press) jumped = true;
      stepCar(car, 1000 / 60, { move: press ? 0 : 1, jump: press }, SOLIDS);
      if (jumped && car.grounded) break;
    }
    expect(onFloor(car, 'C')).toBe(true);
    expect(car.x).toBeGreaterThan(380 + CAR.halfW - 2);
  });

  it('climbs any hatch by bumping the upper floor edge and jumping (hold toward it)', () => {
    // Each hatch: lower-floor y, upper left room, upper right room, hatch [x0, x1]
    const cases: { lower: keyof typeof FLOOR_Y; hatch: [number, number]; dir: -1 | 1; expectLevel: keyof typeof FLOOR_Y }[] = [
      { lower: 'D', hatch: [280, 380], dir: -1, expectLevel: 'C' },
      { lower: 'D', hatch: [280, 380], dir: 1, expectLevel: 'C' },
      { lower: 'D', hatch: [660, 760], dir: -1, expectLevel: 'C' },
      { lower: 'D', hatch: [660, 760], dir: 1, expectLevel: 'C' },
      { lower: 'D', hatch: [1000, 1100], dir: -1, expectLevel: 'C' },
      { lower: 'D', hatch: [1000, 1100], dir: 1, expectLevel: 'C' },
      { lower: 'C', hatch: [160, 260], dir: -1, expectLevel: 'B' },
      { lower: 'C', hatch: [160, 260], dir: 1, expectLevel: 'B' },
      { lower: 'C', hatch: [560, 660], dir: -1, expectLevel: 'B' },
      { lower: 'C', hatch: [560, 660], dir: 1, expectLevel: 'B' },
      { lower: 'C', hatch: [900, 1000], dir: -1, expectLevel: 'B' },
      { lower: 'C', hatch: [900, 1000], dir: 1, expectLevel: 'B' },
      { lower: 'B', hatch: [380, 480], dir: -1, expectLevel: 'A' },
      { lower: 'B', hatch: [380, 480], dir: 1, expectLevel: 'A' },
      { lower: 'B', hatch: [760, 860], dir: -1, expectLevel: 'A' },
      { lower: 'B', hatch: [760, 860], dir: 1, expectLevel: 'A' },
    ];
    for (const c of cases) {
      const lowerY = FLOOR_Y[c.lower]!;
      const targetEdge = c.dir < 0 ? c.hatch[0] : c.hatch[1];
      // start just inside the hatch, run toward the upper floor edge (the slab side) and bump it
      const startX = (c.hatch[0] + c.hatch[1]) / 2 - c.dir * 20;
      const car = makeCarState(startX, lowerY - CAR.halfH, c.dir);
      settle(car);
      // run until pressed against the upper slab's side wall, then bump + jump while holding toward it
      let jumped = false;
      let ok = false;
      for (let i = 0; i < 420; i += 1) {
        const atWall = Math.abs(car.x - (targetEdge - c.dir * (CAR.halfW + 1))) < 1.5 && car.grounded;
        const press = !jumped && (atWall || i === 0);
        if (press) jumped = true;
        stepCar(car, 1000 / 60, { move: c.dir, jump: press }, SOLIDS);
        if (jumped && car.grounded) {
          ok = onFloor(car, c.expectLevel);
          break;
        }
      }
      expect(ok, `climb hatch [${c.hatch[0]},${c.hatch[1]}] from ${c.lower} dir ${c.dir} -> x=${car.x.toFixed(1)} y=${car.y.toFixed(1)}`).toBe(true);
    }
  });

  it('cannot climb 120 px without a hatch (slab ceiling caps the jump inside a room)', () => {
    // x=500 on D is under the solid part of the C slab (between hatches HC_L and HC_M)
    const car = makeCarState(500, FLOOR_D - CAR.halfH, 1);
    settle(car);
    simulate(car, { move: 0, jumpEveryMs: 250, maxMs: 1500 });
    simulate(car, { move: 0, maxMs: 600 }, (c) => c.grounded);
    expect(car.y).toBeGreaterThan(FLOOR_C + 10);
    expect(onFloor(car, 'D')).toBe(true);
  });

  it('falls through a hatch and lands on the room below (C2 -> D, A1 -> B2)', () => {
    const c = makeCarState(420, FLOOR_C - CAR.halfH, -1);
    settle(c);
    simulate(c, { move: -1, maxMs: 2500 }, (x) => x.grounded && onFloor(x, 'D'));
    expect(onFloor(c, 'D')).toBe(true);
    expect(c.x).toBeLessThan(380 + CAR.halfW + 2);
    const a = makeCarState(370, FLOOR_A - CAR.halfH, 1);
    settle(a);
    simulate(a, { move: 1, maxMs: 2500 }, (x) => x.grounded && onFloor(x, 'B'));
    expect(onFloor(a, 'B')).toBe(true);
    expect(a.x).toBeGreaterThan(380);
  });

  it('can hop an air pickup under the tunnel ceiling (capped rise 60 > 26 needed)', () => {
    // D air pickup p2 at x=560: run under it and hop
    const car = makeCarState(560, FLOOR_D - CAR.halfH, 1);
    settle(car);
    const air = PICKUPS.find((p) => p.id === 'p2')!;
    let minTop = car.y - CAR.halfH;
    for (let i = 0; i < 40; i += 1) {
      stepCar(car, 1000 / 60, { move: 0, jump: i === 0 }, SOLIDS);
      minTop = Math.min(minTop, car.y - CAR.halfH);
    }
    expect(minTop).toBeLessThanOrEqual(air.y + 13);
    expect(corridorCapRise('D')).toBeGreaterThanOrEqual(60);
  });

  it('drop shaft landing picks the topmost room under the car', () => {
    expect(dropLandingPlatform(getPlatform('A1')!, 'right')).toBe('B2');
    expect(dropLandingPlatform(getPlatform('A1')!, 'left')).toBeNull();
    expect(dropLandingPlatform(getPlatform('A2')!, 'left')).toBe('B2');
    expect(dropLandingPlatform(getPlatform('A2')!, 'right')).toBe('B3');
    expect(dropLandingPlatform(getPlatform('A3')!, 'left')).toBe('B3');
    expect(dropLandingPlatform(getPlatform('B1')!, 'right')).toBe('C1');
    expect(dropLandingPlatform(getPlatform('B2')!, 'left')).toBe('C1');
    expect(dropLandingPlatform(getPlatform('B2')!, 'right')).toBe('C2');
    expect(dropLandingPlatform(getPlatform('B3')!, 'left')).toBe('C2');
    expect(dropLandingPlatform(getPlatform('B3')!, 'right')).toBe('C3');
    expect(dropLandingPlatform(getPlatform('B4')!, 'left')).toBe('C3');
    expect(dropLandingPlatform(getPlatform('C1')!, 'right')).toBe('D');
    expect(dropLandingPlatform(getPlatform('C4')!, 'left')).toBe('D');
  });
});

describe('Gold Mountain — maze validation & reachability', () => {
  it('validateMaze reports no problems for the fixed maze', () => {
    expect(validateMaze()).toEqual([]);
  });

  it('has 4 tunnel levels and 8 hatches of 100 px on a 20 px grid', () => {
    expect(new Set(PLATFORMS.map((p) => p.level))).toEqual(new Set(['A', 'B', 'C', 'D']));
    expect(HATCHES.length).toBe(8);
    expect(HATCHES.every((h) => h.x1 - h.x0 === 100 && h.x0 % 20 === 0 && h.x1 % 20 === 0)).toBe(true);
    expect(PLATFORMS.length).toBe(12);
    for (const p of PLATFORMS) {
      expect(p.x0 % 20).toBe(0);
      expect(p.x1 % 20).toBe(0);
      expect(p.y % 20).toBe(0);
    }
  });

  it('has at least 3 (5) exits with unique ids, each resting on a reachable room', () => {
    expect(EXITS.length).toBeGreaterThanOrEqual(3);
    expect(new Set(EXITS.map((e) => e.id)).size).toBe(EXITS.length);
    expect(new Set(EXITS.map((e) => e.label)).size).toBe(EXITS.length);
    const reach = reachablePlatforms('D');
    for (const e of EXITS) {
      expect(e.rect.y + e.rect.h).toBe(e.y);
      expect(e.rect.y).toBeGreaterThanOrEqual(ROCK_TOP_Y);
      const room = getPlatform(e.room)!;
      expect(room.y).toBe(e.y);
      expect(room.x0).toBeLessThanOrEqual(e.rect.x);
      expect(room.x1).toBeGreaterThanOrEqual(e.rect.x + e.rect.w);
      expect(reach.has(room.id)).toBe(true);
      expect(e.level).toBe(room.level);
    }
  });

  it('places 12–18 stationary pickups on reachable rooms (4 of them in the air)', () => {
    expect(PICKUPS.length).toBeGreaterThanOrEqual(12);
    expect(PICKUPS.length).toBeLessThanOrEqual(18);
    const reach = reachablePlatforms('D');
    const air = PICKUPS.filter((p) => p.air);
    expect(air.length).toBe(4);
    for (const p of PICKUPS) {
      expect(reach.has(p.platform)).toBe(true);
      expect(p.value).toBe(10);
    }
    expect(new Set(PICKUPS.map((p) => p.platform)).size).toBeGreaterThanOrEqual(8);
  });

  it('starts stand on solid ground on the bottom level, P1 left of center and P2 right', () => {
    for (const side of ['left', 'right'] as const) {
      const s = STARTS[side];
      expect(s.y).toBe(FLOOR_D - CAR.halfH);
      const car = makeCarState(s.x, s.y, s.facing);
      for (let i = 0; i < 5; i += 1) stepCar(car, 16, { move: 0, jump: false }, SOLIDS);
      expect(car.grounded).toBe(true);
      expect(car.y).toBeCloseTo(s.y, 1);
      expect(car.x).toBeCloseTo(s.x, 1);
    }
    expect(STARTS.left.x).toBeLessThan(640);
    expect(STARTS.right.x).toBeGreaterThan(640);
    expect(STARTS.left.x).toBeLessThan(STARTS.right.x);
    expect(EXITS.some((e) => exitTouched(STARTS.left, e) || exitTouched(STARTS.right, e))).toBe(false);
  });

  it('reachability BFS reaches every room and every exit room from D through hatch climbs', () => {
    const adj = buildPlatformGraph();
    const reach = reachablePlatforms('D', adj);
    expect(reach.size).toBe(PLATFORMS.length);
    // D -> all C rooms
    for (const id of ['C1', 'C2', 'C3', 'C4']) expect(adj.get('D')?.has(id), `D->${id}`).toBe(true);
    // C4 is a dead end: pipe room, no climb up (HB_R sits over C3)
    expect(adj.get('C4')?.has('B3')).toBe(false);
    expect(adj.get('C4')?.has('B4')).toBe(false);
    // B1 is a dead end too
    expect(adj.get('B1')?.has('A1')).toBe(false);
    // B4 cannot climb to A3 (HA2 sits over B3)
    expect(adj.get('B4')?.has('A3')).toBe(false);
    // B2 -> A1 and A2; B3 -> A2 and A3
    expect(adj.get('B2')?.has('A1')).toBe(true);
    expect(adj.get('B2')?.has('A2')).toBe(true);
    expect(adj.get('B3')?.has('A2')).toBe(true);
    expect(adj.get('B3')?.has('A3')).toBe(true);
    // the top-left vault (A1, A2) has no onward exit: drop back down to B2/B3
    expect(adj.get('A1')?.has('B2')).toBe(true);
    expect(adj.get('A2')?.has('B3')).toBe(true);
  });

  it('hatchClimb is hatch-accurate (C1 -> B1/B2, C2 -> B2/B3, C3 -> B3/B4)', () => {
    const p = (id: string) => getPlatform(id)!;
    expect(hatchClimb(p('C1'), p('B1'))).toBe(true);
    expect(hatchClimb(p('C1'), p('B2'))).toBe(true);
    expect(hatchClimb(p('C2'), p('B2'))).toBe(true);
    expect(hatchClimb(p('C2'), p('B3'))).toBe(true);
    expect(hatchClimb(p('C2'), p('B1'))).toBe(false);
    expect(hatchClimb(p('C3'), p('B3'))).toBe(true);
    expect(hatchClimb(p('C3'), p('B4'))).toBe(true);
    expect(hatchClimb(p('C4'), p('B4'))).toBe(false);
    expect(hatchClimb(p('B1'), p('A1'))).toBe(false);
    expect(hatchClimb(p('B2'), p('A1'))).toBe(true);
    expect(hatchClimb(p('B3'), p('A3'))).toBe(true);
    expect(hatchClimb(p('B4'), p('A3'))).toBe(false);
    expect(hatchClimb(p('D'), p('B2'))).toBe(false);
  });

  it('hopFeasible: 120 px hatch climb ok; same-level 100 px hatch never crossable under the ceiling', () => {
    expect(hopFeasible(LEVEL_RISE, 0)).toBe(true);
    expect(hopFeasible(140, 0)).toBe(false);
    expect(hopFeasible(120, 0, corridorCapRise('C'))).toBe(false);
    expect(hopFeasible(0, 100, corridorCapRise('A'))).toBe(false);
    expect(hopFeasible(0, 100, corridorCapRise('C'))).toBe(false);
    expect(hopFeasible(0, 40, corridorCapRise('A'))).toBe(false); // even a 40 px gap cannot be hopped in-tunnel
    // open-air sanity: 120 px rise from the lower floor inside the hatch needs ~0.37 s -> ~87 px at 90 % speed
    expect(MAX_JUMP_RISE_PX).toBeGreaterThan(120);
    expect(corridorCapRise('A')).toBe(76);
    expect(corridorCapRise('D')).toBe(60);
  });

  it('turtle waypoint graph is connected, stays on room floors and uses 120 px hatch hop edges', () => {
    const graph = buildWaypointGraph();
    const ids = WAYPOINTS.map((w) => w.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.length).toBeGreaterThanOrEqual(30);
    for (const id of ids) {
      expect(shortestWaypointPath(graph, 'd1', id), `d1->${id}`).not.toBeNull();
      expect(getWaypoint(id)).toBeDefined();
    }
    for (const w of WAYPOINTS) {
      for (const s of SOLIDS) {
        const hit = w.x - CAR.halfW < s.x + s.w && w.x + CAR.halfW > s.x && w.y - CAR.halfH < s.y + s.h && w.y + CAR.halfH > s.y;
        expect(hit, `waypoint ${w.id}`).toBe(false);
      }
      // every waypoint sits on a room floor (feet = y + halfH)
      const floorY = w.y + CAR.halfH;
      expect(PLATFORMS.some((p) => p.y === floorY && w.x >= p.x0 + CAR.halfW && w.x <= p.x1 - CAR.halfW), `waypoint ${w.id} on floor`).toBe(true);
    }
    const hops = WAYPOINT_EDGES.filter((e) => e.kind === 'hop');
    expect(hops.length).toBe(16);
    expect(hops.every((e) => Math.abs(getWaypoint(e.a)!.y - getWaypoint(e.b)!.y) === LEVEL_RISE)).toBe(true);
  });

  it('turtles start on graph nodes away from the start chamber; paths use the expected hatches', () => {
    expect(TURTLE_STARTS.length).toBeGreaterThanOrEqual(2);
    expect(TURTLE_STARTS.length).toBeLessThanOrEqual(3);
    const graph = buildWaypointGraph();
    const ids = WAYPOINTS.map((w) => w.id);
    for (const t of TURTLE_STARTS) {
      const w = getWaypoint(t.node)!;
      expect(t.x).toBe(w.x);
      expect(t.y).toBe(w.y);
      expect(EXITS.some((e) => exitTouched(t, e))).toBe(false);
    }
    expect(nearestWaypointId(STARTS.left.x, STARTS.left.y)).toBe('d5');
    expect(nearestWaypointId(STARTS.right.x, STARTS.right.y)).toBe('d6');
    // every hero position on a room floor is within contact range (52 px) of a waypoint or reachable by pursuit
    expect(roomBoundsAt(560, 618)).toEqual({ x0: 66, x1: 1214 });
    expect(roomBoundsAt(200, 498)).toEqual({ x0: 66, x1: 254 });
    expect(roomBoundsAt(320, 498)).toBeNull(); // hatch HC_L is not a room
    expect(stepToward(0, 10, 3)).toBe(3);
    expect(stepToward(0, 2, 3)).toBe(2);
    expect(stepToward(5, 0, 3)).toBe(2);
    // C-level turtle (c5, room C3) to a hero in B4: hatch HB_R -> b7 -> b8
    const path = shortestWaypointPath(graph, 'c5', 'b8')!;
    expect(path).toEqual(['c5', 'c6', 'b7', 'b8']);
    // D-left turtle to a hero in the top-left vault A1: HC_L -> c2 -> HB_L -> b2 -> HA1 -> a2 -> a1? (B2 -> A1 via HA1)
    const vault = shortestWaypointPath(graph, 'd2', 'a1')!;
    expect(vault).toEqual(['d2', 'd3', 'c2', 'b2', 'b3', 'a2', 'a1']);
    // D-right turtle to the top corridor A3: HC_R -> c6 -> HB_R -> b6 -> b5 -> HA2 -> a5...
    const top = shortestWaypointPath(graph, 'd9', 'a7')!;
    expect(top).toEqual(['d9', 'd8', 'c6', 'b6', 'b5', 'a5', 'a6', 'a7']);
    for (const a of ids) for (const b of ids) expect(shortestWaypointPath(graph, a, b), `${a}->${b}`).not.toBeNull();
  });

  it('exits span three tunnels (5 pipes, none trivially on the start level D) and surface positions stay on the summit', () => {
    const levels = new Set(EXITS.map((e) => e.level));
    expect(levels).toEqual(new Set(['A', 'B', 'C']));
    expect(EXITS.length).toBe(5);
    expect(EXITS.some((e) => e.level === 'D')).toBe(false);
    for (const e of EXITS) {
      expect(e.surfaceX).toBeGreaterThanOrEqual(120);
      expect(e.surfaceX).toBeLessThanOrEqual(1160);
    }
  });
});

describe('Gold Mountain — HUD & input helpers', () => {
  const roster = { leftHero: 'peach' as PlayerId, rightHero: 'daisy' as PlayerId };

  it('HUD shows the full limit during intro, the countdown while racing and 0 after the round', () => {
    const base = { timeLimitMs: 80000, timeLeftMs: 42000, totalPoints: { left: 30, right: 10 }, hp: { left: 3, right: 5 } };
    expect(buildHud(roster, { ...base, phase: 'intro' }).timeLeftMs).toBe(80000);
    expect(buildHud(roster, { ...base, phase: 'race' }).timeLeftMs).toBe(42000);
    expect(buildHud(roster, { ...base, phase: 'roundEnd' }).timeLeftMs).toBe(0);
    expect(buildHud(roster, { ...base, phase: 'matchEnd' }).timeLeftMs).toBe(0);
  });

  it('HUD maps cumulative points and current HP onto the active heroes only (4 keys, inactive 0)', () => {
    const hud = buildHud(roster, {
      phase: 'race',
      timeLimitMs: 60000,
      timeLeftMs: 1000,
      totalPoints: { left: 50, right: 20 },
      hp: { left: 0, right: 4 },
    });
    expect(hud).toEqual({
      timeLeftMs: 1000,
      score: { mario: 0, luigi: 0, peach: 50, daisy: 20 },
      hp: { mario: 0, luigi: 0, peach: 0, daisy: 4 },
      maxHp: { mario: 0, luigi: 0, peach: 5, daisy: 5 },
    });
  });

  it('initialHud shows the difficulty limit with full hearts and zero score', () => {
    const hud = initialHud(roster, 'hard');
    expect(hud.timeLeftMs).toBe(60000);
    expect(hud.score).toEqual({ mario: 0, luigi: 0, peach: 0, daisy: 0 });
    expect(hud.hp).toEqual({ mario: 0, luigi: 0, peach: 5, daisy: 5 });
    expect(hud.maxHp).toEqual({ mario: 0, luigi: 0, peach: 5, daisy: 5 });
    expect(
      buildHud(
        { leftHero: 'mario', rightHero: 'luigi' },
        { phase: 'intro', timeLimitMs: 100000, timeLeftMs: 0, totalPoints: { left: 0, right: 0 }, hp: { left: 5, right: 5 } },
      ).timeLeftMs,
    ).toBe(100000);
  });

  it('sideHero follows the roster sides (auto-swap safe)', () => {
    expect(sideHero(roster, 'left')).toBe('peach');
    expect(sideHero(roster, 'right')).toBe('daisy');
    expect(sideHero({ leftHero: 'luigi', rightHero: 'mario' }, 'left')).toBe('luigi');
  });

  it('input helpers map exactly the six gameplay codes (no attack keys, no P/Esc)', () => {
    expect(GAMEPLAY_KEY_CODES).toEqual(['KeyA', 'KeyD', 'KeyW', 'ArrowLeft', 'ArrowRight', 'ArrowUp']);
    expect(SIDE_KEY_CODES.left).toEqual({ left: 'KeyA', right: 'KeyD', jump: 'KeyW' });
    expect(SIDE_KEY_CODES.right).toEqual({ left: 'ArrowLeft', right: 'ArrowRight', jump: 'ArrowUp' });
    expect(new Set(GAMEPLAY_KEY_CODES).size).toBe(6);
    for (const banned of ['KeyF', 'Numpad0', 'KeyP', 'Escape', 'Space', 'KeyS', 'ArrowDown', 'Slash']) {
      expect(GAMEPLAY_KEY_CODES).not.toContain(banned);
    }
    const held = (...codes: string[]) => new Set(codes);
    expect(sideAxis(held('KeyA'), 'left')).toBe(-1);
    expect(sideAxis(held('KeyD'), 'left')).toBe(1);
    expect(sideAxis(held('KeyA', 'KeyD'), 'left')).toBe(0);
    expect(sideAxis(held(), 'left')).toBe(0);
    expect(sideAxis(held('ArrowLeft'), 'right')).toBe(-1);
    expect(sideAxis(held('ArrowRight'), 'right')).toBe(1);
    expect(sideAxis(held('ArrowLeft', 'ArrowRight'), 'right')).toBe(0);
    expect(sideAxis(held('KeyA'), 'right')).toBe(0);
  });

  it('car boxes do not tunnel through the 16 px slabs at max fall speed', () => {
    // (710, 450) is inside hatch HC_M [660,760] below the B slab; HC_M is a hole in the C slab, so it falls to D
    const throughHole = makeCarState(710, 450, 1);
    throughHole.vy = CAR.maxFall;
    for (let i = 0; i < 30; i += 1) stepCar(throughHole, 1000 / 60, { move: 0, jump: false }, SOLIDS);
    expect(onFloor(throughHole, 'D')).toBe(true);
    // (430, 430) is inside room C2 (C slab [380,660] below at y=520 is solid): it must stop on C2, not tunnel to D
    const onSlab = makeCarState(430, 430, 1);
    onSlab.vy = CAR.maxFall;
    stepCar(onSlab, 1000 / 60, { move: 0, jump: false }, SOLIDS);
    for (let i = 0; i < 20; i += 1) stepCar(onSlab, 1000 / 60, { move: 0, jump: false }, SOLIDS);
    expect(onSlab.y).toBeCloseTo(FLOOR_C - CAR.halfH, 0);
    expect(onSlab.grounded).toBe(true);
  });
});

const WALL_LEFT = 40;
