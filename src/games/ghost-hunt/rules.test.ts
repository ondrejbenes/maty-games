import { describe, expect, it } from 'vitest';
import type { Difficulty, PlayerId, Scores } from '../../engine/types';
import {
  AIM_DIRS,
  AIM_VECTORS,
  BEAM_ANGLE_DEG,
  BEAM_LABELS,
  BEAM_ORIGIN_FORWARD,
  BEAM_ORIGIN_LIFT,
  BEAM_RANGE,
  CLOSE_REVEAL_RADIUS,
  DARK_ALPHA,
  FINISH_REASON,
  GAMEPLAY_KEY_CODES,
  GHOST_ACCEL_MS,
  GHOST_BODY_LIFT,
  GHOST_BOUNDS,
  GHOST_COLORS,
  GHOST_COUNT,
  GHOST_DURATION_OPTIONS,
  GHOST_LABELS,
  GHOST_MAX_SPEED,
  GHOST_NETTED_SPEED,
  GHOST_POINTS,
  GHOST_RADIUS,
  GHOST_SLOW_SPEED,
  GHOST_SPEED_RATE,
  HIDDEN_ALPHA,
  HUNT_CHIP_TEXT,
  INTRO_BANNER,
  INTRO_MS,
  MAX_HP,
  NAMEPLATE_HALF_HEIGHT,
  NAMEPLATE_LIFT,
  NET_HOLD_MS,
  NET_RADIUS,
  NETTED_SPEED_FACTOR,
  OBSTACLES,
  PLAYER_BOUNDS,
  PLAYER_MIN_Y,
  PLAYER_RADIUS,
  PLAYER_SPEED,
  PLAYER_SPRITE_H,
  PLAY_BOUNDS,
  RESPAWN_MS,
  TOP_HUD_BAND_BOTTOM,
  SIDE_KEY_CODES,
  SPAWNS,
  SPAWN_AIM,
  SPAWN_MIN_GHOST_DIST,
  SPAWN_MIN_PLAYER_DIST,
  TIME_UP_MS,
  advanceNetHold,
  aimAngleRad,
  aimFromInput,
  aimVector,
  angleDiff,
  applyCatch,
  approachSpeed,
  beamOrigin,
  buildHud,
  catchFloater,
  closestPlayerInRange,
  degToRad,
  difficultyChipText,
  facingForAim,
  fleeDirection,
  ghostAimPoint,
  ghostSpeedTarget,
  ghostTargetSpeed,
  ghostVisibility,
  heroMap,
  hudTimeForPhase,
  huntDurationMs,
  initialHud,
  initialScores,
  inputDirection,
  isAimDir,
  isGhostCloseRevealed,
  isGhostInBeam,
  isGhostNetted,
  isPointInBeam,
  moveVector,
  moveWithCollision,
  netContactSides,
  netCueText,
  netHoldFraction,
  nettingSide,
  noNetProgress,
  normalizeAngle,
  nudgeToWalkable,
  phaseLengthMs,
  positionFree,
  radToDeg,
  resolveGhostDuration,
  sideInput,
  sideOfHero,
  spawnGhostSpot,
  stepGhostPosition,
  stepNetHold,
  tickRespawn,
  timeUpBannerSub,
  timeoutTransition,
  validateArena,
  wanderDirection,
  winnerByPoints,
  type AimDir,
  type NetStepPlayer,
} from './rules';

const ACTIVE: [PlayerId, PlayerId] = ['mario', 'luigi'];
const ROSTER = { leftHero: 'mario' as PlayerId, rightHero: 'luigi' as PlayerId };

describe('duration, phases, timers and HUD', () => {
  it('pins Ghost Hunt round lengths to 1 / 2 / 4 minutes and falls back to 2 minutes otherwise', () => {
    expect(GHOST_DURATION_OPTIONS).toEqual([60, 120, 240]);
    expect(resolveGhostDuration(60)).toBe(60);
    expect(resolveGhostDuration(120)).toBe(120);
    expect(resolveGhostDuration(240)).toBe(240);
    for (const bad of [300, 0, -60, 90, 121, undefined, null, '240', Number.NaN, Infinity]) {
      expect(resolveGhostDuration(bad)).toBe(120);
    }
    expect(huntDurationMs(60)).toBe(60000);
    expect(huntDurationMs(240)).toBe(240000);
    expect(huntDurationMs(300 as unknown as 60)).toBe(120000);
  });

  it('runs a single round: intro -> hunt -> timeUp -> finish', () => {
    expect(INTRO_MS).toBe(1500);
    expect(TIME_UP_MS).toBeGreaterThanOrEqual(600);
    expect(TIME_UP_MS).toBeLessThanOrEqual(900);
    expect(phaseLengthMs('intro', 240)).toBe(INTRO_MS);
    expect(phaseLengthMs('hunt', 240)).toBe(240000);
    expect(phaseLengthMs('timeUp', 60)).toBe(TIME_UP_MS);
    expect(timeoutTransition('intro')).toBe('hunt');
    expect(timeoutTransition('hunt')).toBe('timeUp');
    expect(timeoutTransition('timeUp')).toBe('finish');
    expect(FINISH_REASON).toBe("Time's up");
  });

  it('shows the full round clock on the HUD during intro, counts down in hunt and 00:00 on time-up', () => {
    expect(hudTimeForPhase('intro', INTRO_MS, 60)).toBe(60000);
    expect(hudTimeForPhase('intro', INTRO_MS, 120)).toBe(120000);
    expect(hudTimeForPhase('intro', INTRO_MS, 240)).toBe(240000);
    expect(hudTimeForPhase('hunt', 59000, 60)).toBe(59000);
    expect(hudTimeForPhase('hunt', 999999, 60)).toBe(60000);
    expect(hudTimeForPhase('hunt', -5, 60)).toBe(0);
    expect(hudTimeForPhase('timeUp', 700, 240)).toBe(0);
  });

  it('builds a six-key HUD with 5/5 hearts and points only for the two active heroes', () => {
    const score: Scores = { ...initialScores(), mario: 30, luigi: 10, peach: 999 };
    const hud = buildHud('hunt', 61000, 120, score, ROSTER);
    expect(Object.keys(hud.score).sort()).toEqual(['bowser', 'daisy', 'luigi', 'mario', 'peach', 'waluigi']);
    expect(hud.score).toMatchObject({ mario: 30, luigi: 10, peach: 0, daisy: 0, bowser: 0, waluigi: 0 });
    expect(hud.hp).toMatchObject({ mario: MAX_HP, luigi: MAX_HP, peach: 0, daisy: 0, bowser: 0, waluigi: 0 });
    expect(hud.maxHp).toMatchObject({ mario: MAX_HP, luigi: MAX_HP, peach: 0, daisy: 0, bowser: 0, waluigi: 0 });
    expect(hud.timeLeftMs).toBe(61000);
    expect(MAX_HP).toBe(5);
  });

  it('pushes an initial HUD with the full duration clock, 0 points and 5/5 hearts', () => {
    const hud = initialHud(ROSTER, 240);
    expect(hud.timeLeftMs).toBe(240000);
    expect(hud.score).toEqual(heroMap(0));
    expect(hud.hp).toMatchObject({ mario: 5, luigi: 5, peach: 0, daisy: 0, bowser: 0, waluigi: 0 });
    expect(hud.maxHp).toMatchObject({ mario: 5, luigi: 5, peach: 0, daisy: 0, bowser: 0, waluigi: 0 });
    expect(initialHud(ROSTER, 300 as unknown as 60).timeLeftMs).toBe(120000);
  });
});

describe('difficulty table', () => {
  const DIFFS: Difficulty[] = ['easy', 'normal', 'hard'];

  it('pins the exact beam angles (90 / 66 / 44 degrees) and that they strictly shrink with difficulty', () => {
    expect(BEAM_ANGLE_DEG).toEqual({ easy: 90, normal: 66, hard: 44 });
    for (const d of DIFFS) expect(BEAM_ANGLE_DEG[d]).toBeGreaterThan(0);
    expect(BEAM_ANGLE_DEG.easy).toBeGreaterThan(BEAM_ANGLE_DEG.normal);
    expect(BEAM_ANGLE_DEG.normal).toBeGreaterThan(BEAM_ANGLE_DEG.hard);
    expect(BEAM_ANGLE_DEG.easy).toBeLessThan(180);
  });

  it('pins the exact ghost top speeds (105 / 130 / 160 px/s) and that they strictly grow with difficulty', () => {
    expect(GHOST_MAX_SPEED).toEqual({ easy: 105, normal: 130, hard: 160 });
    for (const d of DIFFS) {
      expect(GHOST_MAX_SPEED[d]).toBeGreaterThan(GHOST_SLOW_SPEED);
      expect(GHOST_MAX_SPEED[d]).toBeLessThan(PLAYER_SPEED);
    }
    expect(GHOST_MAX_SPEED.easy).toBeLessThan(GHOST_MAX_SPEED.normal);
    expect(GHOST_MAX_SPEED.normal).toBeLessThan(GHOST_MAX_SPEED.hard);
    expect(GHOST_SLOW_SPEED).toBe(40);
    expect(PLAYER_SPEED).toBe(220);
    expect(BEAM_RANGE).toBe(360);
  });

  it('keeps difficulty copy labels distinct (wide / medium / narrow beam)', () => {
    expect(GHOST_LABELS).toEqual({ easy: 'EASY', normal: 'NORMAL', hard: 'HARD' });
    expect(BEAM_LABELS).toEqual({ easy: 'WIDE BEAM', normal: 'MEDIUM BEAM', hard: 'NARROW BEAM' });
    expect(difficultyChipText('easy')).toBe('EASY · WIDE BEAM');
    expect(difficultyChipText('normal')).toBe('NORMAL · MEDIUM BEAM');
    expect(difficultyChipText('hard')).toBe('HARD · NARROW BEAM');
  });

  it('derives a positive linear speed rate that covers hard max - slow in GHOST_ACCEL_MS', () => {
    expect(GHOST_ACCEL_MS).toBeGreaterThanOrEqual(200);
    expect(GHOST_ACCEL_MS).toBeLessThanOrEqual(300);
    expect(GHOST_SPEED_RATE).toBeGreaterThan(0);
    expect(GHOST_SPEED_RATE * (GHOST_ACCEL_MS / 1000)).toBeCloseTo(GHOST_MAX_SPEED.hard - GHOST_SLOW_SPEED, 6);
  });
});

describe('arena, collision and bounds', () => {
  it('validates the fixed graveyard layout with no problems', () => {
    expect(validateArena()).toEqual([]);
  });

  it('lowers the player top boundary so hero, nameplate and upward net clear the top HUD chip band', () => {
    // Player bounds keep the arena's sides/bottom but stop feet at PLAYER_MIN_Y.
    expect(PLAYER_RADIUS).toBe(18);
    expect(PLAYER_BOUNDS.x).toBe(PLAY_BOUNDS.x);
    expect(PLAYER_BOUNDS.w).toBe(PLAY_BOUNDS.w);
    expect(PLAYER_BOUNDS.y + PLAYER_BOUNDS.h).toBe(PLAY_BOUNDS.y + PLAY_BOUNDS.h);
    expect(PLAYER_BOUNDS.y).toBe(PLAYER_MIN_Y - PLAYER_RADIUS);
    expect(PLAYER_MIN_Y).toBeGreaterThan(PLAY_BOUNDS.y + PLAYER_RADIUS);
    // Clearance arithmetic at the top boundary (feet = PLAYER_MIN_Y).
    const heroTop = PLAYER_MIN_Y - PLAYER_SPRITE_H;
    const plateTop = PLAYER_MIN_Y - PLAYER_SPRITE_H - NAMEPLATE_LIFT - NAMEPLATE_HALF_HEIGHT;
    // Upward net: origin 49 px above the feet (40 + 9 forward), hoop's far edge ~101.5 px from the texture's
    // grip origin (8.64 px in) at NET_DISPLAY_SCALE 0.9.
    const netTopUp = PLAYER_MIN_Y - 49 - (101.5 - 8.64) * 0.9;
    expect(heroTop).toBeGreaterThan(TOP_HUD_BAND_BOTTOM);
    expect(plateTop).toBeGreaterThan(TOP_HUD_BAND_BOTTOM);
    expect(netTopUp).toBeGreaterThan(TOP_HUD_BAND_BOTTOM);
    expect(TOP_HUD_BAND_BOTTOM).toBe(44);
    // Walking straight up clamps the feet at PLAYER_MIN_Y and leaves the hero on a walkable spot.
    const top = moveWithCollision(560, 300, 0, -5000, PLAYER_RADIUS, OBSTACLES, PLAYER_BOUNDS);
    expect(top.y).toBe(PLAYER_MIN_Y);
    expect(positionFree(top.x, top.y, PLAYER_RADIUS, OBSTACLES, PLAYER_BOUNDS)).toBe(true);
    // Debug placement (nudgeToWalkable with PLAYER_BOUNDS) snaps the old top-edge repro down to PLAYER_MIN_Y.
    const nudged = nudgeToWalkable(1120, 136, PLAYER_RADIUS, OBSTACLES, PLAYER_BOUNDS);
    expect(nudged.y).toBe(PLAYER_MIN_Y);
    expect(nudged.x).toBe(1120);
    expect(positionFree(nudged.x, nudged.y, PLAYER_RADIUS, OBSTACLES, PLAYER_BOUNDS)).toBe(true);
    // Both spawns remain inside the player bounds and clear of props; bottom boundary is unchanged.
    for (const side of ['left', 'right'] as const) {
      expect(positionFree(SPAWNS[side].x, SPAWNS[side].y, PLAYER_RADIUS, OBSTACLES, PLAYER_BOUNDS)).toBe(true);
    }
    const bottom = moveWithCollision(640, 600, 0, 5000, PLAYER_RADIUS, OBSTACLES, PLAYER_BOUNDS);
    expect(bottom.y).toBe(PLAY_BOUNDS.y + PLAY_BOUNDS.h - PLAYER_RADIUS);
  });

  it('keeps both spawns and the centre walkable and clear of obstacles', () => {
    for (const side of ['left', 'right'] as const) {
      const spawn = SPAWNS[side];
      expect(positionFree(spawn.x, spawn.y, PLAYER_RADIUS)).toBe(true);
      expect(spawn.x).toBeGreaterThan(PLAY_BOUNDS.x);
      expect(spawn.x).toBeLessThan(PLAY_BOUNDS.x + PLAY_BOUNDS.w);
      expect(spawn.y).toBeGreaterThan(PLAY_BOUNDS.y);
      expect(spawn.y).toBeLessThan(PLAY_BOUNDS.y + PLAY_BOUNDS.h);
      for (const rect of OBSTACLES) {
        const nx = Math.max(rect.x, Math.min(spawn.x, rect.x + rect.w));
        const ny = Math.max(rect.y, Math.min(spawn.y, rect.y + rect.h));
        expect(Math.hypot(spawn.x - nx, spawn.y - ny)).toBeGreaterThan(PLAYER_RADIUS + 20);
      }
    }
    expect(positionFree(640, 360, PLAYER_RADIUS)).toBe(true);
    expect(positionFree(640, 430, PLAYER_RADIUS)).toBe(true);
    expect(GHOST_BOUNDS.x).toBeGreaterThanOrEqual(0);
    expect(GHOST_BOUNDS.y + GHOST_BOUNDS.h).toBeLessThanOrEqual(720);
  });

  it('moves players with axis-separated sliding against obstacles and clamps them to the play bounds', () => {
    const rect = OBSTACLES[0]!;
    // Stand left of the tombstone, push right into its side, with a small downward drift: x stops at the wall, y slides.
    const startX = rect.x - PLAYER_RADIUS - 2;
    const startY = rect.y + 10;
    const pos = moveWithCollision(startX, startY, 20, 12, PLAYER_RADIUS);
    expect(pos.x).toBeLessThanOrEqual(rect.x - PLAYER_RADIUS + 1e-9);
    expect(pos.y).toBeCloseTo(startY + 12, 6);
    // Clamp to bounds far outside.
    const clamped = moveWithCollision(0, 0, -5000, 5000, PLAYER_RADIUS);
    expect(clamped.x).toBe(PLAY_BOUNDS.x + PLAYER_RADIUS);
    expect(clamped.y).toBe(PLAY_BOUNDS.y + PLAY_BOUNDS.h - PLAYER_RADIUS);
    // NaN-safe.
    const safe = moveWithCollision(Number.NaN, Number.NaN, Number.NaN, Number.NaN, PLAYER_RADIUS);
    expect(Number.isFinite(safe.x)).toBe(true);
    expect(Number.isFinite(safe.y)).toBe(true);
    expect(positionFree(safe.x, safe.y, PLAYER_RADIUS)).toBe(true);
  });

  it('nudges an overlapping point out to the nearest walkable spot', () => {
    const rect = OBSTACLES[1]!;
    const inside = { x: rect.x + rect.w / 2, y: rect.y + rect.h / 2 };
    expect(positionFree(inside.x, inside.y, PLAYER_RADIUS)).toBe(false);
    const nudged = nudgeToWalkable(inside.x, inside.y, PLAYER_RADIUS);
    expect(positionFree(nudged.x, nudged.y, PLAYER_RADIUS)).toBe(true);
    expect(nudgeToWalkable(650, 400, PLAYER_RADIUS)).toEqual({ x: 650, y: 400 });
  });
});

describe('aim & movement helpers', () => {
  it('accepts exactly the 8 aim directions with unit vectors and consistent angles', () => {
    expect(AIM_DIRS).toHaveLength(8);
    const expectedAngles: Record<AimDir, number> = {
      right: 0,
      'down-right': Math.PI / 4,
      down: Math.PI / 2,
      'down-left': (3 * Math.PI) / 4,
      left: Math.PI,
      up: -Math.PI / 2,
      'up-left': (-3 * Math.PI) / 4,
      'up-right': -Math.PI / 4,
    };
    for (const dir of AIM_DIRS) {
      expect(isAimDir(dir)).toBe(true);
      const v = aimVector(dir);
      expect(Math.hypot(v.x, v.y)).toBeCloseTo(1, 6);
      expect(aimAngleRad(dir)).toBeCloseTo(expectedAngles[dir], 6);
      expect(v.x).toBeCloseTo(Math.cos(aimAngleRad(dir)), 6);
      expect(v.y).toBeCloseTo(Math.sin(aimAngleRad(dir)), 6);
    }
    expect(isAimDir('north')).toBe(false);
    expect(isAimDir('')).toBe(false);
    expect(isAimDir(null)).toBe(false);
    expect(AIM_VECTORS['up-left']).toEqual({ x: -Math.SQRT1_2, y: -Math.SQRT1_2 });
  });

  it('maps held keys to 8-direction aim and returns null when nothing is held', () => {
    const none = { up: false, down: false, left: false, right: false };
    expect(aimFromInput(none)).toBeNull();
    expect(aimFromInput({ ...none, right: true })).toBe('right');
    expect(aimFromInput({ ...none, left: true })).toBe('left');
    expect(aimFromInput({ ...none, up: true })).toBe('up');
    expect(aimFromInput({ ...none, down: true })).toBe('down');
    expect(aimFromInput({ ...none, up: true, right: true })).toBe('up-right');
    expect(aimFromInput({ ...none, up: true, left: true })).toBe('up-left');
    expect(aimFromInput({ ...none, down: true, right: true })).toBe('down-right');
    expect(aimFromInput({ ...none, down: true, left: true })).toBe('down-left');
    // opposing keys cancel out
    expect(aimFromInput({ ...none, left: true, right: true })).toBeNull();
    expect(aimFromInput({ ...none, left: true, right: true, up: true })).toBe('up');
    expect(inputDirection({ ...none, left: true, right: true, up: true, down: true })).toEqual({ x: 0, y: 0 });
  });

  it('moves with normalized diagonal speed and cancels opposite directions', () => {
    const base = { up: false, down: false, left: false, right: false };
    expect(moveVector(base)).toEqual({ vx: 0, vy: 0 });
    expect(moveVector({ ...base, right: true })).toEqual({ vx: PLAYER_SPEED, vy: 0 });
    expect(moveVector({ ...base, up: true })).toEqual({ vx: 0, vy: -PLAYER_SPEED });
    const diag = moveVector({ ...base, down: true, left: true });
    expect(Math.hypot(diag.vx, diag.vy)).toBeCloseTo(PLAYER_SPEED, 6);
    expect(diag.vx).toBeCloseTo(-PLAYER_SPEED * Math.SQRT1_2, 6);
    expect(diag.vy).toBeCloseTo(PLAYER_SPEED * Math.SQRT1_2, 6);
    expect(moveVector({ ...base, left: true, right: true, up: true })).toEqual({ vx: 0, vy: -PLAYER_SPEED });
    expect(moveVector({ ...base, right: true }, 100)).toEqual({ vx: 100, vy: 0 });
  });

  it('flips facing for horizontal aims and keeps it for vertical aims', () => {
    expect(facingForAim(1, 'left')).toBe(-1);
    expect(facingForAim(-1, 'right')).toBe(1);
    expect(facingForAim(-1, 'up-right')).toBe(1);
    expect(facingForAim(1, 'down-left')).toBe(-1);
    expect(facingForAim(1, 'up')).toBe(1);
    expect(facingForAim(-1, 'down')).toBe(-1);
  });

  it('wraps angle differences across the -PI / PI seam', () => {
    expect(normalizeAngle(0)).toBe(0);
    expect(normalizeAngle(Math.PI)).toBeCloseTo(Math.PI, 6);
    expect(normalizeAngle(-Math.PI)).toBeCloseTo(Math.PI, 6);
    expect(normalizeAngle(3 * Math.PI)).toBeCloseTo(Math.PI, 6);
    expect(normalizeAngle(5 * Math.PI / 2)).toBeCloseTo(Math.PI / 2, 6);
    expect(normalizeAngle(Number.NaN)).toBe(0);
    expect(angleDiff(Math.PI - 0.02, -Math.PI + 0.02)).toBeCloseTo(0.04, 6);
    expect(angleDiff(-Math.PI / 2, Math.PI / 2)).toBeCloseTo(Math.PI, 6);
    expect(angleDiff(0, degToRad(90))).toBeCloseTo(Math.PI / 2, 6);
    expect(radToDeg(degToRad(66))).toBeCloseTo(66, 6);
  });
});

describe('flashlight beam geometry', () => {
  const origin = { x: 100, y: 300 };

  it('includes the aim line, the exact range boundary and excludes beyond it', () => {
    const p = Math.PI / 2; // aim straight down
    expect(isPointInBeam(origin.x, origin.y + 100, origin.x, origin.y, p, 66)).toBe(true);
    expect(isPointInBeam(origin.x, origin.y + BEAM_RANGE, origin.x, origin.y, p, 66)).toBe(true);
    expect(isPointInBeam(origin.x, origin.y + BEAM_RANGE + 0.01, origin.x, origin.y, p, 66)).toBe(false);
    // the point at the origin itself is inside the cone
    expect(isPointInBeam(origin.x, origin.y, origin.x, origin.y, p, 66)).toBe(true);
    // behind the player is never lit
    expect(isPointInBeam(origin.x, origin.y - 20, origin.x, origin.y, p, 66)).toBe(false);
    expect(isPointInBeam(origin.x - 40, origin.y + 40, origin.x, origin.y, p, 66)).toBe(false);
  });

  it('treats the exact half-angle edges as inside for every difficulty and just outside as outside', () => {
    for (const diff of ['easy', 'normal', 'hard'] as const) {
      const angle = BEAM_ANGLE_DEG[diff];
      const half = degToRad(angle / 2);
      const aim = 0;
      const r = 200;
      for (const sign of [-1, 1]) {
        const a = aim + sign * half;
        const px = origin.x + Math.cos(a) * r;
        const py = origin.y + Math.sin(a) * r;
        expect(isPointInBeam(px, py, origin.x, origin.y, aim, angle)).toBe(true);
        const outA = aim + sign * (half + degToRad(0.5));
        const ox = origin.x + Math.cos(outA) * r;
        const oy = origin.y + Math.sin(outA) * r;
        expect(isPointInBeam(ox, oy, origin.x, origin.y, aim, angle)).toBe(false);
      }
      // centre line inside
      expect(isPointInBeam(origin.x + r, origin.y, origin.x, origin.y, aim, angle)).toBe(true);
    }
  });

  it('narrows with difficulty: an off-axis point is lit on EASY, maybe NORMAL and never on HARD', () => {
    const aim = 0;
    const at = (deg: number): { x: number; y: number } => ({
      x: origin.x + Math.cos(degToRad(deg)) * 220,
      y: origin.y + Math.sin(degToRad(deg)) * 220,
    });
    const p30 = at(30);
    const p40 = at(40);
    const p50 = at(50);
    expect(isPointInBeam(p30.x, p30.y, origin.x, origin.y, aim, BEAM_ANGLE_DEG.easy)).toBe(true);
    expect(isPointInBeam(p30.x, p30.y, origin.x, origin.y, aim, BEAM_ANGLE_DEG.normal)).toBe(true);
    expect(isPointInBeam(p30.x, p30.y, origin.x, origin.y, aim, BEAM_ANGLE_DEG.hard)).toBe(false);
    expect(isPointInBeam(p40.x, p40.y, origin.x, origin.y, aim, BEAM_ANGLE_DEG.normal)).toBe(false);
    expect(isPointInBeam(p50.x, p50.y, origin.x, origin.y, aim, BEAM_ANGLE_DEG.easy)).toBe(false);
    const litCount = [BEAM_ANGLE_DEG.easy, BEAM_ANGLE_DEG.normal, BEAM_ANGLE_DEG.hard].filter((a) =>
      isPointInBeam(p30.x, p30.y, origin.x, origin.y, aim, a),
    ).length;
    expect(litCount).toBe(2);
  });

  it('handles wrap-around beams at the left (PI) seam and validates bad input', () => {
    const aimLeft = Math.PI;
    const angle = BEAM_ANGLE_DEG.normal;
    const upSide = origin.x - Math.cos(degToRad(20)) * 150;
    const downSide = { x: origin.x - Math.cos(degToRad(20)) * 150, y: origin.y + Math.sin(degToRad(20)) * 150 };
    expect(isPointInBeam(upSide, origin.y - Math.sin(degToRad(20)) * 150, origin.x, origin.y, aimLeft, angle)).toBe(true);
    expect(isPointInBeam(downSide.x, downSide.y, origin.x, origin.y, aimLeft, angle)).toBe(true);
    expect(isPointInBeam(Number.NaN, 0, origin.x, origin.y, 0, 66)).toBe(false);
    expect(isPointInBeam(origin.x + 10, origin.y, origin.x, origin.y, 0, 0)).toBe(false);
    expect(isPointInBeam(origin.x + 10, origin.y, origin.x, origin.y, 0, 66, 0)).toBe(false);
  });

  it('places the beam origin forward and lifted from the feet, and aims at the ghost body centre', () => {
    const right = beamOrigin(640, 400, 'right');
    expect(right).toEqual({ x: 640 + BEAM_ORIGIN_FORWARD, y: 400 - BEAM_ORIGIN_LIFT });
    const up = beamOrigin(640, 400, 'up');
    expect(up).toEqual({ x: 640, y: 400 - BEAM_ORIGIN_LIFT - BEAM_ORIGIN_FORWARD });
    expect(ghostAimPoint(300, 500)).toEqual({ x: 300, y: 500 - GHOST_BODY_LIFT });
    expect(BEAM_ORIGIN_FORWARD).toBeGreaterThan(0);
    expect(BEAM_ORIGIN_LIFT).toBeGreaterThan(0);
  });

  it('isGhostInBeam lights a ghost straight ahead in range and ignores one behind or too far', () => {
    const player = { x: 400, y: 420, aimDir: 'right' as AimDir };
    const ahead = { x: 400 + 200, y: 420 - 12 }; // same height as the beam origin + ghost body lift
    expect(isGhostInBeam(ahead.x, ahead.y, player, BEAM_ANGLE_DEG.normal)).toBe(true);
    expect(isGhostInBeam(400 - 120, 420 - 12, player, BEAM_ANGLE_DEG.normal)).toBe(false);
    const tooFar = { x: beamOrigin(400, 420, 'right').x + BEAM_RANGE + 20, y: 420 - 12 };
    expect(isGhostInBeam(tooFar.x, tooFar.y, player, BEAM_ANGLE_DEG.normal)).toBe(false);
    const upPlayer = { x: 640, y: 400, aimDir: 'up' as AimDir };
    expect(isGhostInBeam(640, 400 - 200, upPlayer, BEAM_ANGLE_DEG.hard)).toBe(true);
    expect(isGhostInBeam(640 + 80, 400 - 160, upPlayer, BEAM_ANGLE_DEG.hard)).toBe(false);
    // diagonal aim
    const diag = { x: 400, y: 400, aimDir: 'down-right' as AimDir };
    expect(isGhostInBeam(400 + 150, 400 + 150, diag, BEAM_ANGLE_DEG.hard)).toBe(true);
    expect(isGhostInBeam(400 - 150, 400 - 150, diag, BEAM_ANGLE_DEG.hard)).toBe(false);
    // two beams from different heroes can both cover the same ghost
    const p1 = { x: 400, y: 420, aimDir: 'right' as AimDir };
    const p2 = { x: 700, y: 420, aimDir: 'left' as AimDir };
    expect(isGhostInBeam(550, 420 - 12, p1, BEAM_ANGLE_DEG.normal)).toBe(true);
    expect(isGhostInBeam(550, 420 - 12, p2, BEAM_ANGLE_DEG.normal)).toBe(true);
  });
});

describe('ghost speed and flee AI', () => {
  it('targets slow speed while hidden and the difficulty max while lit', () => {
    for (const diff of ['easy', 'normal', 'hard'] as const) {
      expect(ghostTargetSpeed(diff, false)).toBe(GHOST_SLOW_SPEED);
      expect(ghostTargetSpeed(diff, true)).toBe(GHOST_MAX_SPEED[diff]);
      expect(ghostTargetSpeed(diff, true)).toBeGreaterThan(ghostTargetSpeed(diff, false));
    }
    expect(ghostTargetSpeed('bogus' as Difficulty, true)).toBe(GHOST_MAX_SPEED.normal);
  });

  it('accelerates toward the target without overshooting and reaches it within GHOST_ACCEL_MS', () => {
    expect(approachSpeed(40, 160, 0)).toBe(40);
    const mid = approachSpeed(40, 160, 100);
    expect(mid).toBeGreaterThan(40);
    expect(mid).toBeLessThan(160);
    expect(approachSpeed(40, 160, GHOST_ACCEL_MS)).toBe(160);
    expect(approachSpeed(40, GHOST_MAX_SPEED.easy, GHOST_ACCEL_MS)).toBe(GHOST_MAX_SPEED.easy);
    expect(approachSpeed(40, GHOST_MAX_SPEED.normal, GHOST_ACCEL_MS)).toBe(GHOST_MAX_SPEED.normal);
    expect(approachSpeed(40, 160, 5000)).toBe(160);
    // decays back to slow when the light leaves
    const decaying = approachSpeed(160, GHOST_SLOW_SPEED, 60);
    expect(decaying).toBeLessThan(160);
    expect(decaying).toBeGreaterThan(GHOST_SLOW_SPEED);
    expect(approachSpeed(160, GHOST_SLOW_SPEED, GHOST_ACCEL_MS)).toBe(GHOST_SLOW_SPEED);
    // invalid input is safe
    expect(approachSpeed(Number.NaN, 100, 50)).toBeCloseTo((GHOST_SPEED_RATE * 50) / 1000, 6);
    expect(approachSpeed(50, 100, -20)).toBe(50);
    expect(approachSpeed(50, 100, Number.NaN)).toBe(50);
  });

  it('flees directly away from the nearest lit-by hero and stays a unit vector', () => {
    const away = fleeDirection(600, 400, [{ x: 500, y: 400 }]);
    expect(away.x).toBeCloseTo(1, 6);
    expect(away.y).toBeCloseTo(0, 6);
    const diag = fleeDirection(500, 300, [{ x: 400, y: 400 }]);
    expect(diag.x).toBeCloseTo(Math.SQRT1_2, 6);
    expect(diag.y).toBeCloseTo(-Math.SQRT1_2, 6);
    expect(Math.hypot(diag.x, diag.y)).toBeCloseTo(1, 6);
    // nearest wins when two heroes light the same ghost
    const near = fleeDirection(600, 400, [
      { x: 400, y: 400 },
      { x: 570, y: 400 },
    ]);
    expect(near.x).toBeCloseTo(1, 6);
    expect(near.y).toBeCloseTo(0, 6);
    // ghost exactly on the chaser -> deterministic unit vector
    const same = fleeDirection(600, 400, [{ x: 600, y: 400 }]);
    expect(Math.hypot(same.x, same.y)).toBeCloseTo(1, 6);
    // no chasers -> unit vector
    const none = fleeDirection(600, 400, []);
    expect(Math.hypot(none.x, none.y)).toBeCloseTo(1, 6);
  });

  it('slides along arena edges instead of burying into walls, and still returns a unit vector', () => {
    // ghost hugging the top wall, chaser directly below it: pure "away" would push straight into the wall,
    // so the outward component is dropped and the ghost slips sideways along the fence
    const top = GHOST_BOUNDS.y + GHOST_RADIUS + 2;
    const dir = fleeDirection(600, top, [{ x: 600, y: top + 120 }]);
    expect(Math.hypot(dir.x, dir.y)).toBeCloseTo(1, 6);
    expect(Math.abs(dir.y)).toBeLessThan(1e-6);
    expect(Math.abs(dir.x)).toBeCloseTo(1, 6);
    // hugging the right wall with the chaser to the left: slides vertically along the fence, not into it
    const right = GHOST_BOUNDS.x + GHOST_BOUNDS.w - GHOST_RADIUS - 2;
    const dir2 = fleeDirection(right, 400, [{ x: right - 150, y: 400 }]);
    expect(Math.hypot(dir2.x, dir2.y)).toBeCloseTo(1, 6);
    expect(Math.abs(dir2.x)).toBeLessThan(1e-6);
    expect(Math.abs(dir2.y)).toBeCloseTo(1, 6);
    // near the bottom wall with the chaser above: slides sideways instead of pressing into the fence
    const bottom = GHOST_BOUNDS.y + GHOST_BOUNDS.h - GHOST_RADIUS - 2;
    const dir3 = fleeDirection(600, bottom, [{ x: 600, y: bottom - 120 }]);
    expect(Math.abs(dir3.y)).toBeLessThan(1e-6);
    expect(Math.abs(dir3.x)).toBeCloseTo(1, 6);
    // near a wall but already fleeing inward is untouched (chaser between the ghost and the left fence)
    const left = GHOST_BOUNDS.x + GHOST_RADIUS + 2;
    const inward = fleeDirection(left, 400, [{ x: left - 100, y: 400 }]);
    expect(inward.x).toBeCloseTo(1, 6);
    expect(inward.y).toBeCloseTo(0, 6);
    // in a corner with the chaser diagonally inward: both outward parts are dropped -> still a unit vector
    const corner = fleeDirection(right, top, [{ x: right - 100, y: top + 100 }]);
    expect(Math.hypot(corner.x, corner.y)).toBeCloseTo(1, 6);
    // deterministic
    expect(fleeDirection(700, 300, [{ x: 600, y: 300 }])).toEqual(fleeDirection(700, 300, [{ x: 600, y: 300 }]));
  });

  it('integrates ghosts by velocity, reflects off fences and never leaves the bounds', () => {
    const moved = stepGhostPosition(400, 400, 100, -50, 100, GHOST_RADIUS, GHOST_BOUNDS);
    expect(moved.x).toBeCloseTo(410, 6);
    expect(moved.y).toBeCloseTo(395, 6);
    const maxX = GHOST_BOUNDS.x + GHOST_BOUNDS.w - GHOST_RADIUS;
    const bounced = stepGhostPosition(maxX - 2, 400, 200, 0, 50, GHOST_RADIUS, GHOST_BOUNDS);
    expect(bounced.x).toBeLessThanOrEqual(maxX + 1e-6);
    expect(bounced.x).toBeGreaterThanOrEqual(GHOST_BOUNDS.x + GHOST_RADIUS - 1e-6);
    expect(bounced.vx).toBeLessThan(0);
    const minY = GHOST_BOUNDS.y + GHOST_RADIUS;
    const bouncedTop = stepGhostPosition(400, minY + 1, 0, -300, 50, GHOST_RADIUS, GHOST_BOUNDS);
    expect(bouncedTop.y).toBeGreaterThanOrEqual(minY - 1e-6);
    expect(bouncedTop.vy).toBeGreaterThan(0);
    // huge dt still stays inside
    const wild = stepGhostPosition(400, 400, 99999, -99999, 100000, GHOST_RADIUS, GHOST_BOUNDS);
    expect(wild.x).toBeGreaterThanOrEqual(GHOST_BOUNDS.x + GHOST_RADIUS - 1e-6);
    expect(wild.x).toBeLessThanOrEqual(maxX + 1e-6);
    expect(wild.y).toBeGreaterThanOrEqual(minY - 1e-6);
    // zero / bad dt
    expect(stepGhostPosition(400, 400, 100, 100, 0).x).toBe(400);
    expect(stepGhostPosition(400, 400, Number.NaN, Number.NaN, Number.NaN).x).toBe(400);
    // hidden wander helper
    const w = wanderDirection(0.7);
    expect(Math.hypot(w.x, w.y)).toBeCloseTo(1, 6);
    expect(wanderDirection(Number.NaN)).toEqual({ x: 1, y: 0 });
  });
});

describe('fish-net contact hold and catching', () => {
  const players: NetStepPlayer[] = [
    { side: 'left', x: 400, y: 400 },
    { side: 'right', x: 900, y: 400 },
  ];

  it('pins the net radius and hold time, and reports sides in contact (inclusive edge)', () => {
    expect(NET_RADIUS).toBeGreaterThanOrEqual(44);
    expect(NET_RADIUS).toBeLessThanOrEqual(50);
    // 594 ms = 66 % of the original 900 ms hold
    expect(NET_HOLD_MS).toBe(594);
    expect(NET_HOLD_MS).toBe(900 * 0.66);
    const gx = 400 + NET_RADIUS;
    expect(netContactSides(gx, 400, players)).toEqual(['left']);
    expect(netContactSides(gx + 0.01, 400, players)).toEqual([]);
    expect(netContactSides(400, 400, players, 0)).toEqual(['left']);
    expect(netContactSides(650, 400, [{ side: 'left', x: 600, y: 400 }, { side: 'right', x: 700, y: 400 }], 60)).toEqual(['left', 'right']);
    expect(netContactSides(Number.NaN, 400, players)).toEqual([]);
  });

  it('builds net hold per frame, pauses with dt=0, clamps at hold time and resets when contact breaks', () => {
    expect(advanceNetHold(0, true, 250)).toBe(250);
    expect(advanceNetHold(250, true, 250)).toBe(500);
    expect(advanceNetHold(500, true, 0)).toBe(500);
    expect(advanceNetHold(500, true, 50)).toBe(550);
    expect(advanceNetHold(550, true, 100)).toBe(NET_HOLD_MS);
    expect(advanceNetHold(590, true, 1000)).toBe(NET_HOLD_MS);
    // leaving the net radius wipes progress completely (no partial credit)
    expect(advanceNetHold(590, false, 16)).toBe(0);
    expect(advanceNetHold(100, false, 0)).toBe(0);
    // invalid input is safe
    expect(advanceNetHold(Number.NaN, true, 100)).toBe(100);
    expect(advanceNetHold(100, true, Number.NaN)).toBe(100);
    expect(advanceNetHold(100, true, -50)).toBe(100);
    expect(advanceNetHold(100, true, 100, 250)).toBe(200);
  });

  it('computes the progress fraction and picks the leading netting side (ties -> left)', () => {
    expect(netHoldFraction(0)).toBe(0);
    expect(netHoldFraction(NET_HOLD_MS / 2)).toBe(0.5);
    expect(netHoldFraction(NET_HOLD_MS)).toBe(1);
    expect(netHoldFraction(NET_HOLD_MS * 3)).toBe(1);
    expect(netHoldFraction(-50)).toBe(0);
    expect(netHoldFraction(Number.NaN)).toBe(0);
    expect(netHoldFraction(50, 0)).toBe(1);
    expect(nettingSide(noNetProgress())).toBeNull();
    expect(nettingSide({ left: 100, right: 0 })).toBe('left');
    expect(nettingSide({ left: 0, right: 100 })).toBe('right');
    expect(nettingSide({ left: 100, right: 100 })).toBe('left');
    expect(nettingSide({ left: 200, right: 450 })).toBe('right');
    expect(noNetProgress()).toEqual({ left: 0, right: 0 });
  });

  it('does not catch on first contact: a short hold builds progress but leaves the ghost free', () => {
    const gx = 410;
    const gy = 400;
    let progress = noNetProgress();
    // 37 frames x 16 ms = 592 ms, still 2 ms short of NET_HOLD_MS (594)
    for (let i = 0; i < 37; i += 1) {
      const res = stepNetHold(progress, gx, gy, players, 16);
      progress = res.progress;
      expect(res.caughtBy).toBeNull();
      expect(res.contact).toEqual(['left']);
    }
    expect(progress.left).toBe(592);
    expect(progress.right).toBe(0);
    expect(nettingSide(progress)).toBe('left');
    expect(netHoldFraction(progress.left)).toBeCloseTo(592 / NET_HOLD_MS, 6);
    // one more frame at 16 ms crosses the hold and catches
    const last = stepNetHold(progress, gx, gy, players, 16);
    expect(last.caughtBy).toBe('left');
    expect(last.completing).toEqual(['left']);
    expect(last.progress.left).toBe(NET_HOLD_MS);
  });

  it('resets the hold to 0 the moment the hero leaves the net radius (break before completion)', () => {
    // left hero builds 550 ms in contact (just under NET_HOLD_MS = 594)
    let progress = noNetProgress();
    for (let i = 0; i < 55; i += 1) {
      const res = stepNetHold(progress, 430, 400, players, 10);
      progress = res.progress;
      expect(res.caughtBy).toBeNull();
    }
    expect(progress.left).toBe(550);
    // ghost darts just outside NET_RADIUS from the left hero -> progress 0, no catch
    const ghostFar = { x: 400 + NET_RADIUS + 5, y: 400 };
    const broke = stepNetHold(progress, ghostFar.x, ghostFar.y, players, 100);
    expect(broke.contact).toEqual([]);
    expect(broke.progress).toEqual({ left: 0, right: 0 });
    expect(broke.caughtBy).toBeNull();
    expect(nettingSide(broke.progress)).toBeNull();
    // coming back restarts from zero: 550 ms is not enough
    const back = stepNetHold(broke.progress, 430, 400, players, 550);
    expect(back.progress.left).toBe(550);
    expect(back.caughtBy).toBeNull();
    // 44 ms more reaches 594 ms -> caught
    const finish = stepNetHold(back.progress, 430, 400, players, 44);
    expect(finish.caughtBy).toBe('left');
    expect(finish.progress.left).toBe(NET_HOLD_MS);
  });

  it('catches exactly at NET_HOLD_MS (594 ms) and never earlier', () => {
    const justShort = stepNetHold(noNetProgress(), 420, 400, players, 593);
    expect(justShort.caughtBy).toBeNull();
    expect(justShort.progress.left).toBe(593);
    // 593 ms + 0 ms is still not a catch
    const stillShort = stepNetHold(justShort.progress, 420, 400, players, 0);
    expect(stillShort.caughtBy).toBeNull();
    expect(stillShort.progress.left).toBe(593);
    // the final 1 ms reaches the hold and completes the catch
    const exact = stepNetHold(justShort.progress, 420, 400, players, 1);
    expect(exact.caughtBy).toBe('left');
    expect(exact.completing).toEqual(['left']);
    expect(exact.progress.left).toBe(NET_HOLD_MS);
    // a single 594 ms step from zero also catches (inclusive boundary); 593 does not
    expect(stepNetHold(noNetProgress(), 420, 400, players, 593).caughtBy).toBeNull();
    expect(stepNetHold(noNetProgress(), 420, 400, players, 594).caughtBy).toBe('left');
  });

  it('tracks both heroes independently: the first to fill the hold catches, the other keeps their own timer', () => {
    // both heroes within NET_RADIUS of the ghost (radius 60 custom so both reach)
    const both: NetStepPlayer[] = [
      { side: 'left', x: 400, y: 400 },
      { side: 'right', x: 440, y: 400 },
    ];
    const ghost = { x: 420, y: 400 };
    // right hero already held 300 ms; left starts fresh
    const step1 = stepNetHold({ left: 0, right: 300 }, ghost.x, ghost.y, both, 200, { radius: 60 });
    expect(step1.contact).toEqual(['left', 'right']);
    expect(step1.progress).toEqual({ left: 200, right: 500 });
    expect(step1.caughtBy).toBeNull();
    // 94 ms later the right hero finishes first; left reaches 294 but is cleared after the catch
    const step2 = stepNetHold(step1.progress, ghost.x, ghost.y, both, 94, { radius: 60 });
    expect(step2.caughtBy).toBe('right');
    expect(step2.completing).toEqual(['right']);
    expect(step2.progress).toEqual({ left: 0, right: NET_HOLD_MS });
    // without the finishing side, left keeps its own timer and needs the remaining 394 ms
    const step3 = stepNetHold({ left: 200, right: 0 }, ghost.x, ghost.y, [both[0]!], 200, { radius: 60 });
    expect(step3.caughtBy).toBeNull();
    expect(step3.progress.left).toBe(400);
  });

  it('breaks same-frame ties by closest hero, then left/P1 when equally close', () => {
    const both: NetStepPlayer[] = [
      { side: 'left', x: 400, y: 400 },
      { side: 'right', x: 460, y: 400 },
    ];
    const ready = { left: NET_HOLD_MS - 50, right: NET_HOLD_MS - 50 };
    // ghost closer to the right hero -> right catches
    const closerRight = stepNetHold(ready, 445, 400, both, 100, { radius: 60 });
    expect(closerRight.completing).toEqual(['left', 'right']);
    expect(closerRight.caughtBy).toBe('right');
    expect(closerRight.progress).toEqual({ left: 0, right: NET_HOLD_MS });
    // ghost exactly in the middle -> left/P1 wins the tie
    const tie = stepNetHold(ready, 430, 400, both, 100, { radius: 60 });
    expect(tie.completing).toEqual(['left', 'right']);
    expect(tie.caughtBy).toBe('left');
    expect(tie.progress).toEqual({ left: NET_HOLD_MS, right: 0 });
    // ghost closer to left -> left
    const closerLeft = stepNetHold(ready, 415, 400, both, 100, { radius: 60 });
    expect(closerLeft.caughtBy).toBe('left');
  });

  it('honours custom radius and hold length and handles a zero hold time', () => {
    const res = stepNetHold({ left: 0, right: 0 }, 470, 400, players, 100, { radius: 40, holdMs: 100 });
    expect(res.contact).toEqual([]);
    expect(res.caughtBy).toBeNull();
    const custom = stepNetHold({ left: 80, right: 0 }, 420, 400, players, 20, { holdMs: 100 });
    expect(custom.caughtBy).toBe('left');
    const instant = stepNetHold({ left: 0, right: 0 }, 420, 400, players, 0, { holdMs: 0 });
    expect(instant.caughtBy).toBe('left');
  });

  it('finds the closest hero in range for tie-breaks and debug defaults (ties -> left)', () => {
    expect(closestPlayerInRange(400 + NET_RADIUS, 400, players)?.side).toBe('left');
    expect(closestPlayerInRange(400 + NET_RADIUS + 1, 400, players)).toBeNull();
    expect(closestPlayerInRange(602, 400, [{ side: 'left', x: 600, y: 400 }, { side: 'right', x: 604, y: 400 }])?.side).toBe('left');
    expect(closestPlayerInRange(605, 400, [{ side: 'left', x: 600, y: 400 }, { side: 'right', x: 604, y: 400 }])?.side).toBe('right');
  });
});

describe('scoring, winner and respawn', () => {
  it('awards +10 per caught ghost cumulatively without mutating the input map', () => {
    expect(GHOST_POINTS).toBe(10);
    const start = initialScores();
    const after1 = applyCatch(start, 'mario');
    expect(after1.mario).toBe(10);
    expect(after1.luigi).toBe(0);
    expect(start.mario).toBe(0);
    const after2 = applyCatch(after1, 'mario');
    expect(after2.mario).toBe(20);
    expect(after1.mario).toBe(10);
    expect(applyCatch(after2, 'luigi').luigi).toBe(10);
    expect(applyCatch(after2, 'peach' as PlayerId).mario).toBe(20);
    const malformed = { ...initialScores(), mario: Number.NaN };
    expect(applyCatch(malformed, 'mario').mario).toBe(10);
    expect(catchFloater()).toBe('+10');
    expect(catchFloater(20)).toBe('+20');
  });

  it('picks the higher active score as winner and a draw on equal points (inactive heroes ignored)', () => {
    const tie: Scores = { ...initialScores(), peach: 500 };
    expect(winnerByPoints(tie, ...ACTIVE)).toBe('draw');
    expect(winnerByPoints({ ...initialScores(), mario: 30, luigi: 20 }, ...ACTIVE)).toBe('mario');
    expect(winnerByPoints({ ...initialScores(), mario: 10, luigi: 40, peach: 999 }, ...ACTIVE)).toBe('luigi');
    expect(winnerByPoints({ ...initialScores(), mario: 10, luigi: 10, bowser: 90 }, ...ACTIVE)).toBe('draw');
  });

  it('respawns a caught ghost after 1.4 s (inside the 1.2-1.6 s window) via a delta-driven countdown', () => {
    expect(RESPAWN_MS).toBeGreaterThanOrEqual(1200);
    expect(RESPAWN_MS).toBeLessThanOrEqual(1600);
    expect(RESPAWN_MS).toBe(1400);
    expect(tickRespawn(RESPAWN_MS, 0)).toEqual({ respawnMs: RESPAWN_MS, ready: false });
    expect(tickRespawn(RESPAWN_MS, 1399).ready).toBe(false);
    expect(tickRespawn(RESPAWN_MS, 1400)).toEqual({ respawnMs: 0, ready: true });
    expect(tickRespawn(100, 500)).toEqual({ respawnMs: 0, ready: true });
    expect(tickRespawn(100, -50)).toEqual({ respawnMs: 100, ready: false });
    expect(tickRespawn(100, Number.NaN)).toEqual({ respawnMs: 100, ready: false });
    expect(tickRespawn(-5, 10)).toEqual({ respawnMs: 0, ready: true });
  });

  it('keeps ghost count, points and variety constants pinned', () => {
    expect(GHOST_COUNT).toBe(5);
    expect(GHOST_RADIUS).toBeGreaterThan(0);
    expect(GHOST_COLORS).toEqual(['white', 'cyan', 'lilac']);
    expect(new Set(GHOST_COLORS).size).toBe(3);
    expect(DARK_ALPHA).toBeGreaterThanOrEqual(0.78);
    expect(DARK_ALPHA).toBeLessThanOrEqual(0.85);
    expect(HIDDEN_ALPHA).toBeGreaterThanOrEqual(0.06);
    expect(HIDDEN_ALPHA).toBeLessThanOrEqual(0.14);
    expect(SPAWN_MIN_PLAYER_DIST).toBe(180);
  });
});

describe('ghost spawn placement', () => {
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

  it('spawns inside the ghost bounds and at least 180 px from both players (and spread from other ghosts)', () => {
    const players = [SPAWNS.left, SPAWNS.right];
    for (let seed = 1; seed <= 60; seed += 1) {
      const rand = seeded(seed * 7919);
      const ghosts: { x: number; y: number }[] = [];
      for (let i = 0; i < 5; i += 1) {
        const spot = spawnGhostSpot(players, ghosts, rand);
        expect(spot.x).toBeGreaterThanOrEqual(GHOST_BOUNDS.x + GHOST_RADIUS);
        expect(spot.x).toBeLessThanOrEqual(GHOST_BOUNDS.x + GHOST_BOUNDS.w - GHOST_RADIUS);
        expect(spot.y).toBeGreaterThanOrEqual(GHOST_BOUNDS.y + GHOST_RADIUS);
        expect(spot.y).toBeLessThanOrEqual(GHOST_BOUNDS.y + GHOST_BOUNDS.h - GHOST_RADIUS);
        for (const p of players) expect(Math.hypot(spot.x - p.x, spot.y - p.y)).toBeGreaterThanOrEqual(SPAWN_MIN_PLAYER_DIST);
        for (const g of ghosts) expect(Math.hypot(spot.x - g.x, spot.y - g.y)).toBeGreaterThanOrEqual(SPAWN_MIN_GHOST_DIST);
        ghosts.push(spot);
      }
      // no duplicates
      expect(new Set(ghosts.map((g) => `${g.x.toFixed(2)},${g.y.toFixed(2)}`)).size).toBe(5);
    }
  });

  it('is deterministic for a given rand source and still returns an in-bounds spot when the arena is crowded', () => {
    const players = [SPAWNS.left, SPAWNS.right];
    const a = spawnGhostSpot(players, [], seeded(42));
    const b = spawnGhostSpot(players, [], seeded(42));
    expect(a).toEqual(b);
    // players standing on every corner: fallback must still be inside bounds and at least try to stay away
    const crowded = [
      { x: 60, y: 140 },
      { x: 1220, y: 140 },
      { x: 60, y: 680 },
      { x: 1220, y: 680 },
    ];
    const spot = spawnGhostSpot(crowded, [], seeded(9));
    expect(spot.x).toBeGreaterThanOrEqual(GHOST_BOUNDS.x + GHOST_RADIUS);
    expect(spot.x).toBeLessThanOrEqual(GHOST_BOUNDS.x + GHOST_BOUNDS.w - GHOST_RADIUS);
    expect(spot.y).toBeGreaterThanOrEqual(GHOST_BOUNDS.y + GHOST_RADIUS);
    expect(spot.y).toBeLessThanOrEqual(GHOST_BOUNDS.y + GHOST_BOUNDS.h - GHOST_RADIUS);
    for (const p of crowded) expect(Math.hypot(spot.x - p.x, spot.y - p.y)).toBeGreaterThanOrEqual(SPAWN_MIN_PLAYER_DIST);
  });
});

describe('close-range reveal, net snare and speed targets', () => {
  const p1 = { x: 400, y: 400 };
  const p2 = { x: 900, y: 400 };
  const both = [p1, p2];
  const players: NetStepPlayer[] = [
    { side: 'left', x: 400, y: 400 },
    { side: 'right', x: 900, y: 400 },
  ];

  it('pins CLOSE_REVEAL_RADIUS = 80 (> NET_RADIUS) and NETTED_SPEED_FACTOR = 0.6 with damped speeds 63 / 78 / 96', () => {
    expect(CLOSE_REVEAL_RADIUS).toBe(80);
    expect(CLOSE_REVEAL_RADIUS).toBeGreaterThan(NET_RADIUS);
    expect(NETTED_SPEED_FACTOR).toBe(0.6);
    expect(GHOST_NETTED_SPEED.easy).toBeCloseTo(63, 6);
    expect(GHOST_NETTED_SPEED.normal).toBeCloseTo(78, 6);
    expect(GHOST_NETTED_SPEED.hard).toBeCloseTo(96, 6);
    for (const d of ['easy', 'normal', 'hard'] as const) {
      expect(GHOST_NETTED_SPEED[d]).toBeCloseTo(GHOST_MAX_SPEED[d] * NETTED_SPEED_FACTOR, 6);
      expect(GHOST_NETTED_SPEED[d]).toBeGreaterThan(GHOST_SLOW_SPEED);
    }
  });

  it('reveals a ghost within CLOSE_REVEAL_RADIUS of any player (inclusive edge, only living players, invalid safe)', () => {
    expect(isGhostCloseRevealed(p1.x + CLOSE_REVEAL_RADIUS, p1.y, both)).toBe(true);
    expect(isGhostCloseRevealed(p1.x + CLOSE_REVEAL_RADIUS + 0.01, p1.y, both)).toBe(false);
    expect(isGhostCloseRevealed(p1.x - 70, p1.y, [p1])).toBe(true);
    // diagonal boundary: 80 px along a 45-degree diagonal counts, just beyond does not
    const k = CLOSE_REVEAL_RADIUS * Math.SQRT1_2;
    expect(isGhostCloseRevealed(p1.x + k, p1.y + k, [p1])).toBe(true);
    expect(isGhostCloseRevealed(p1.x + k + 0.5, p1.y + k + 0.5, [p1])).toBe(false);
    // only living players count: once the nearby hero is gone the ghost is no longer close-revealed
    expect(isGhostCloseRevealed(p1.x + 70, p1.y, both)).toBe(true);
    expect(isGhostCloseRevealed(p1.x + 70, p1.y, [p2])).toBe(false);
    expect(isGhostCloseRevealed(p1.x + 70, p1.y, [])).toBe(false);
    // the second hero also reveals
    expect(isGhostCloseRevealed(p2.x - 64, p2.y + 20, both)).toBe(true);
    expect(isGhostCloseRevealed(p2.x - 90, p2.y, both)).toBe(false);
    // custom radius + invalid input
    expect(isGhostCloseRevealed(p1.x + 50, p1.y, [p1], 40)).toBe(false);
    expect(isGhostCloseRevealed(p1.x + 40, p1.y, [p1], 40)).toBe(true);
    expect(isGhostCloseRevealed(Number.NaN, 400, both)).toBe(false);
    expect(isGhostCloseRevealed(480, 400, [{ x: Number.NaN, y: 400 }])).toBe(false);
    expect(NET_RADIUS).toBeLessThan(CLOSE_REVEAL_RADIUS);
  });

  it('marks a ghost visible when beam-lit OR close-revealed OR netted, with hidden only outside all three', () => {
    const far = p1.x + 300;
    // beam-lit far away -> lit/scared look
    expect(ghostVisibility(far, 400, both, true)).toEqual({ beamLit: true, closeRevealed: false, netted: false, visible: true, state: 'lit' });
    // unlit at 70 px -> close-revealed, visible 'close' (not lit)
    expect(ghostVisibility(p1.x + 70, 400, both, false)).toEqual({ beamLit: false, closeRevealed: true, netted: false, visible: true, state: 'close' });
    // unlit at exactly 80 px -> still close-revealed; 81 px -> hidden
    expect(ghostVisibility(p1.x + 80, 400, both, false).visible).toBe(true);
    expect(ghostVisibility(p1.x + 80, 400, both, false).state).toBe('close');
    expect(ghostVisibility(p1.x + 81, 400, both, false)).toEqual({ beamLit: false, closeRevealed: false, netted: false, visible: false, state: 'hidden' });
    // unlit at 140 px and far from everyone -> hidden
    expect(ghostVisibility(p1.x + 140, 400, both, false).visible).toBe(false);
    // netted keeps a far unlit ghost visible even outside the close radius
    const snared = ghostVisibility(far, 400, both, false, true);
    expect(snared).toEqual({ beamLit: false, closeRevealed: false, netted: true, visible: true, state: 'close' });
    // beam-lit + netted stays 'lit' (scared look) unless netted flag only applies to visuals; state precedence = lit
    expect(ghostVisibility(p1.x + 30, 400, both, true, true)).toEqual({ beamLit: true, closeRevealed: true, netted: true, visible: true, state: 'lit' });
    // unlit at 70 px + netted -> still 'close', visible
    expect(ghostVisibility(p1.x + 70, 400, both, false, true).visible).toBe(true);
  });

  it('detects a netted ghost from contact or active hold progress and clears it when both are empty', () => {
    expect(isGhostNetted(['left'], noNetProgress())).toBe(true);
    expect(isGhostNetted(['left', 'right'], { left: 0, right: 0 })).toBe(true); // contact alone is enough
    expect(isGhostNetted([], { left: 0, right: 0 })).toBe(false);
    expect(isGhostNetted([], { left: 1, right: 0 })).toBe(true);
    expect(isGhostNetted([], { left: 0, right: 120 })).toBe(true);
    expect(isGhostNetted([], noNetProgress())).toBe(false);
    expect(isGhostNetted(undefined, { left: 0, right: 0 })).toBe(false);
    expect(isGhostNetted(undefined, undefined)).toBe(false);
    expect(isGhostNetted([], { left: -5, right: Number.NaN })).toBe(false);
  });

  it('targets 40 unlit, full difficulty max when lit and un-netted, and 60 % max when lit + netted', () => {
    // unlit: hidden, close-revealed, or netted in the dark all wander at 40 px/s (close proximity is not light)
    for (const d of ['easy', 'normal', 'hard'] as const) {
      expect(ghostSpeedTarget(d, { beamLit: false })).toBe(40);
      expect(ghostSpeedTarget(d, { beamLit: false, netted: true })).toBe(40);
      expect(ghostSpeedTarget(d, { beamLit: true, netted: false })).toBe(GHOST_MAX_SPEED[d]);
      expect(ghostSpeedTarget(d, { beamLit: true, netted: true })).toBeCloseTo(GHOST_MAX_SPEED[d] * NETTED_SPEED_FACTOR, 6);
    }
    expect(ghostSpeedTarget('easy', { beamLit: true, netted: false })).toBe(105);
    expect(ghostSpeedTarget('normal', { beamLit: true, netted: false })).toBe(130);
    expect(ghostSpeedTarget('hard', { beamLit: true, netted: false })).toBe(160);
    expect(ghostSpeedTarget('easy', { beamLit: true, netted: true })).toBeCloseTo(63, 6);
    expect(ghostSpeedTarget('normal', { beamLit: true, netted: true })).toBeCloseTo(78, 6);
    expect(ghostSpeedTarget('hard', { beamLit: true, netted: true })).toBeCloseTo(96, 6);
    // damped speed still clearly outruns the slow wander, and is strictly slower than an un-netted lit ghost
    for (const d of ['easy', 'normal', 'hard'] as const) {
      expect(ghostSpeedTarget(d, { beamLit: true, netted: true })).toBeGreaterThan(GHOST_SLOW_SPEED);
      expect(ghostSpeedTarget(d, { beamLit: true, netted: true })).toBeLessThan(ghostSpeedTarget(d, { beamLit: true, netted: false }));
    }
    // legacy helper matches un-netted behaviour
    expect(ghostTargetSpeed('hard', true)).toBe(160);
    expect(ghostTargetSpeed('hard', true)).toBe(ghostSpeedTarget('hard', { beamLit: true, netted: false }));
    expect(ghostTargetSpeed('normal', false)).toBe(40);
    expect(ghostSpeedTarget('bogus' as Difficulty, { beamLit: true, netted: false })).toBe(GHOST_MAX_SPEED.normal);
  });

  it('net hold/catch never depends on beam light: an unlit far ghost nets and catches at 594 ms', () => {
    // Ghost conceptually "hidden" (no beam, no close radius) and another player far away: contact is all that matters.
    let progress = noNetProgress();
    let caughtAt = -1;
    for (let ms = 10; ms <= 700; ms += 10) {
      const res = stepNetHold(progress, 415, 400, players, 10); // 15 px from the left hero
      progress = res.progress;
      if (res.caughtBy) {
        caughtAt = ms;
        break;
      }
    }
    expect(caughtAt).toBe(600); // first 10 ms tick at/after 594 ms
    expect(NET_HOLD_MS).toBe(594);
  });

  it('keeps net progress climbing when the ghost is no longer beam-lit (slips out of the cone) but stays in contact', () => {
    const ghostAt = { x: 430, y: 400 };
    // Frame A: ghost is beam-lit, contact for 250 ms -> progress 250, netted true
    const a = stepNetHold(noNetProgress(), ghostAt.x, ghostAt.y, players, 250);
    expect(a.progress.left).toBe(250);
    expect(a.caughtBy).toBeNull();
    expect(isGhostNetted(a.contact, a.progress)).toBe(true);
    // ghost slips out of the beam (beamLit flips to false) but distance is still <= NET_RADIUS: no reset
    const visBefore = ghostVisibility(ghostAt.x, ghostAt.y, players, true, true);
    const visAfter = ghostVisibility(ghostAt.x, ghostAt.y, players, false, true);
    expect(visBefore.state).toBe('lit');
    expect(visAfter).toEqual({ beamLit: false, closeRevealed: true, netted: true, visible: true, state: 'close' });
    // Frame B: 160 ms more unlit, still in contact -> 410, not caught yet
    const b = stepNetHold(a.progress, ghostAt.x, ghostAt.y, players, 160);
    expect(b.progress.left).toBe(410);
    expect(b.caughtBy).toBeNull();
    expect(b.contact).toEqual(['left']);
    // Frame C: 184 ms more -> 594 exactly, caught even though it was never beam-lit in this stretch
    const c = stepNetHold(b.progress, ghostAt.x, ghostAt.y, players, 184);
    expect(c.progress.left).toBe(NET_HOLD_MS);
    expect(c.caughtBy).toBe('left');
    // the netted speed damping applies only while beam-lit; unlit stays 40
    expect(ghostSpeedTarget('hard', { beamLit: true, netted: true })).toBeCloseTo(96, 6);
    expect(ghostSpeedTarget('hard', { beamLit: false, netted: true })).toBe(40);
  });

  it('breaks the hold only when contact leaves NET_RADIUS, even if the ghost is still close-revealed', () => {
    // 400 ms of hold while in contact
    const held = stepNetHold(noNetProgress(), 430, 400, players, 400);
    expect(held.progress.left).toBe(400);
    // ghost drifts out to 60 px: still close-revealed (<= 80) and visible, but outside NET_RADIUS (46) -> progress 0
    const drifted = { x: 400 + 60, y: 400 };
    const brk = stepNetHold(held.progress, drifted.x, drifted.y, players, 100);
    expect(brk.contact).toEqual([]);
    expect(brk.progress).toEqual({ left: 0, right: 0 });
    expect(brk.caughtBy).toBeNull();
    expect(isGhostNetted(brk.contact, brk.progress)).toBe(false);
    const vis = ghostVisibility(drifted.x, drifted.y, players, false, isGhostNetted(brk.contact, brk.progress));
    expect(vis).toEqual({ beamLit: false, closeRevealed: true, netted: false, visible: true, state: 'close' });
    // ghost stops at 70 px and the player closes back in: progress restarts at 0, not 400
    const reopen = stepNetHold(brk.progress, 400 + 70, 400, players, 200);
    expect(reopen.progress.left).toBe(0);
    const approach = stepNetHold(reopen.progress, 400 + NET_RADIUS, 400, players, 300);
    expect(approach.progress.left).toBe(300);
    expect(approach.caughtBy).toBeNull();
    const finish = stepNetHold(approach.progress, 400 + NET_RADIUS, 400, players, 294);
    expect(finish.caughtBy).toBe('left');
    expect(finish.progress.left).toBe(NET_HOLD_MS);
  });

  it('fades a close-revealed ghost back to hidden once it leaves the 80 px radius (unlit, not netted) and lets it be approached in the dark', () => {
    let gx = 400 + 70;
    const gy = 400;
    const near = ghostVisibility(gx, gy, [p1], false, false);
    expect(near.visible).toBe(true);
    expect(near.closeRevealed).toBe(true);
    expect(near.state).toBe('close');
    expect(ghostSpeedTarget('normal', { beamLit: near.beamLit, netted: near.netted })).toBe(40);
    // ghost wanders out past 80 px -> fades back to faint hidden, still slow 40
    gx = 400 + 80.5;
    const gone = ghostVisibility(gx, gy, [p1], false, false);
    expect(gone).toEqual({ beamLit: false, closeRevealed: false, netted: false, visible: false, state: 'hidden' });
    expect(ghostSpeedTarget('normal', { beamLit: gone.beamLit, netted: gone.netted })).toBe(40);
    // another hero standing nearby reveals it again
    expect(ghostVisibility(gx, gy, [p1, { x: gx + 50, y: gy }], false, false).visible).toBe(true);
    // player walks up in the dark (no beam): contact starts from 0 and a full unlit hold catches
    let progress = noNetProgress();
    const nudge = stepNetHold(progress, 400 + 60, 400, players, 300);
    expect(nudge.progress.left).toBe(0); // 60 px: close-revealed but out of net reach
    const contact = stepNetHold(nudge.progress, 400 + 46, 400, players, 300);
    expect(contact.progress.left).toBe(300);
    expect(contact.caughtBy).toBeNull();
    const caught = stepNetHold(contact.progress, 400 + 46, 400, players, 294);
    expect(caught.caughtBy).toBe('left');
    expect(caught.progress.left).toBe(NET_HOLD_MS);
  });
});

describe('input sides, copy and helpers', () => {
  it('maps only the 8 movement codes (WASD / arrows); F, Numpad0, P and Escape are unused', () => {
    expect([...GAMEPLAY_KEY_CODES].sort()).toEqual(
      ['ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'KeyA', 'KeyD', 'KeyS', 'KeyW'].sort(),
    );
    expect(new Set(GAMEPLAY_KEY_CODES).size).toBe(8);
    for (const unused of ['KeyF', 'Numpad0', 'KeyP', 'Escape', 'Space', 'Enter']) {
      expect(GAMEPLAY_KEY_CODES).not.toContain(unused);
    }
    expect(SIDE_KEY_CODES.left).toEqual({ up: ['KeyW'], down: ['KeyS'], left: ['KeyA'], right: ['KeyD'] });
    expect(SIDE_KEY_CODES.right).toEqual({ up: ['ArrowUp'], down: ['ArrowDown'], left: ['ArrowLeft'], right: ['ArrowRight'] });
    const held = new Set(['KeyW', 'KeyD']);
    expect(sideInput(held, 'left')).toEqual({ up: true, down: false, left: false, right: true });
    expect(sideInput(held, 'right')).toEqual({ up: false, down: false, left: false, right: false });
    expect(sideInput(new Set(['ArrowLeft', 'ArrowDown']), 'right')).toEqual({ up: false, down: true, left: true, right: false });
    expect(sideInput(new Set(['KeyF', 'Numpad0']), 'left')).toEqual({ up: false, down: false, left: false, right: false });
  });

  it('resolves hero sides and default aims', () => {
    expect(sideOfHero('mario', ROSTER)).toBe('left');
    expect(sideOfHero('luigi', ROSTER)).toBe('right');
    expect(sideOfHero('peach', ROSTER)).toBeNull();
    expect(SPAWN_AIM).toEqual({ left: 'right', right: 'left' });
  });

  it('carries clear intro/help copy about light, fish nets and the hold rule', () => {
    expect(INTRO_BANNER.title).toBe('GHOST HUNT!');
    expect(INTRO_BANNER.howTo).toContain('SHINE YOUR LIGHT');
    expect(INTRO_BANNER.howTo).toContain('NET THEM!');
    expect(INTRO_BANNER.rule1).toBe('HOLD GHOSTS IN YOUR NET!');
    expect(INTRO_BANNER.rule2).toBe('KEEP THEM IN YOUR NET FOR A MOMENT TO CATCH!');
    expect(INTRO_BANNER.rule3).toBe('GHOST OUTSIDE THE LIGHT? GET CLOSE AND NET IT ANYWAY!');
    expect(INTRO_BANNER.p1).toBe('P1 W A S D HUNT!');
    expect(INTRO_BANNER.p2).toBe('P2 ARROW KEYS HUNT!');
    // no thin arrow glyphs in the pixel-font banner
    for (const line of Object.values(INTRO_BANNER)) expect(line).not.toMatch(/[←↑↓→]/);
    expect(HUNT_CHIP_TEXT).toBe('5 GHOSTS · +10 EACH');
    expect(netCueText(0)).toBe('NETTING…');
    expect(netCueText(267)).toBe('NETTING…'); // < 45 % of 594 (267.3 ms)
    expect(netCueText(270)).toBe('0.4s'); // 324 ms left -> ceil(3.24)/10
    expect(netCueText(300)).toBe('0.3s'); // 294 ms left
    expect(netCueText(593)).toBe('0.1s');
    expect(netCueText(NET_HOLD_MS)).toBe('0.0s');
    expect(netCueText(Number.NaN)).toBe('NETTING…');
    expect(timeUpBannerSub('Mario', 30, 'Luigi', 20)).toBe('P1 MARIO 30 · P2 LUIGI 20');
    expect(timeUpBannerSub('Bowser', Number.NaN, 'Waluigi', 0)).toBe('P1 BOWSER 0 · P2 WALUIGI 0');
  });
});
