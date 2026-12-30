import { describe, expect, it } from 'vitest';
import type { Difficulty, SeasonId, SeasonSetting } from '../../engine/types';
import { PLAYER_IDS, SIDE_KEYS, getActiveHeroes, getSides } from '../../engine/config';
import {
  BOBOMB,
  BOO,
  CONTACT_DAMAGE,
  CONTACT_WINDUP_MS,
  ENEMY_HP,
  ENEMY_MOTION,
  ENEMY_POINTS,
  ENEMY_TYPES,
  FACING_CUE,
  FIREBALL_PROJECTILE,
  GAMEPLAY_KEY_CODES,
  HELD_WEAPONS,
  GROUND_TOP,
  HEART_PROJECTILE,
  INTRO_BANNER_MS,
  JUMP_HEIGHT,
  LAYOUTS,
  MAX_JUMP_GAP,
  MAX_JUMP_RISE,
  PLAYER,
  PLAYER_IFRAMES_MS,
  RESPAWN_MS,
  ROTATION_TYPES,
  SEASON_INFO,
  SLEEPY_HINT_MS,
  SLEEPY_IDLE_MS,
  SIDE_KEY_CODES,
  SIDE_SPAWNS,
  SPAWN,
  SPAWN_INVULN_MS,
  VIEW_H,
  VIEW_W,
  WEAPONS,
  advanceClock,
  advanceContactWindup,
  advanceFuse,
  advanceIdle,
  advanceProjectile,
  airSpawnCandidates,
  attackBox,
  blastDirectionX,
  booAimPoint,
  booStepVelocity,
  bobombSpawnEligible,
  canJumpBetween,
  clampBooPosition,
  clampTimeLeft,
  contactProgress,
  enemyStats,
  fuseBeepIntervalMs,
  fuseFlashOn,
  fuseFlashPeriodMs,
  fuseProgress,
  fuseSpinRadPerSec,
  getLayout,
  hasActiveInput,
  heldWeaponPose,
  heroInput,
  heroMap,
  heroTag,
  horizontalGap,
  initialHud,
  isFinalTenSeconds,
  isFuseDanger,
  isInBlastRadius,
  isSleepy,
  nextSpawnDelay,
  pickAirSpawnPoint,
  pickEnemyType,
  pickLayout,
  pickSpawnPoint,
  pickSpawnType,
  playerSpawn,
  pointsForKill,
  projectileRect,
  reachablePlatformIndices,
  rectsOverlap,
  resolveSeason,
  roundIntro,
  secondsLeftRoundedUp,
  spawnCandidates,
  spawnPointAllowed,
  spawnProjectile,
  spawnXForHero,
  spawnSurfaces,
  stageChipLabel,
  surfaceYAt,
} from './rules';
import type { EnemyType, PlatformSpec, SideInput } from './rules';
import { HERO_ART, type HeroArtId } from './hero-art';

const DIFFICULTIES: Difficulty[] = ['easy', 'normal', 'hard'];
const SEASONS: SeasonId[] = ['spring', 'summer', 'autumn', 'winter'];
const ZERO: Record<EnemyType, number> = { turtle: 0, mushroom: 0, boo: 0, bobomb: 0 };
const live = (turtle: number, mushroom: number, boo: number, bobomb = 0): Record<EnemyType, number> => ({ turtle, mushroom, boo, bobomb });

/** Small deterministic LCG for reproducible rarity statistics (returns floats in [0, 1)). */
function seededRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 0x1_0000_0000;
  };
}

const platformsOverlap = (a: PlatformSpec, b: PlatformSpec): boolean =>
  a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

// ---------------------------------------------------------------- stats

describe('difficulty stats', () => {
  it('uses the tuned HP table including Boo and the rare Bob-omb', () => {
    expect(ENEMY_HP).toEqual({
      easy: { turtle: 3, mushroom: 2, boo: 2, bobomb: 2 },
      normal: { turtle: 5, mushroom: 3, boo: 4, bobomb: 3 },
      hard: { turtle: 8, mushroom: 4, boo: 6, bobomb: 4 },
    });
  });

  it('keeps turtle HP strictly greatest at every difficulty', () => {
    for (const difficulty of DIFFICULTIES) {
      const hp = ENEMY_HP[difficulty];
      expect(hp.turtle).toBeGreaterThan(hp.mushroom);
      expect(hp.turtle).toBeGreaterThan(hp.boo);
      expect(hp.turtle).toBeGreaterThan(hp.bobomb);
      expect(hp.boo).toBeGreaterThanOrEqual(hp.mushroom);
      expect(hp.boo).toBeGreaterThanOrEqual(2);
    }
  });

  it('keeps turtle contact damage below shiitake contact damage and every type alive', () => {
    expect(ENEMY_TYPES).toEqual(['turtle', 'mushroom', 'boo', 'bobomb']);
    expect(ROTATION_TYPES).toEqual(['turtle', 'mushroom', 'boo']);
    expect(CONTACT_DAMAGE).toEqual({ turtle: 1, mushroom: 2, boo: 1, bobomb: 0 });
    expect(CONTACT_DAMAGE.turtle).toBeLessThan(CONTACT_DAMAGE.mushroom);
    expect(CONTACT_DAMAGE.boo).toBe(1);
    // Bob-omb never hurts by touch: only its fuse blast damages (2 hearts, see BOBOMB).
    expect(CONTACT_DAMAGE.bobomb).toBe(0);
    expect(BOBOMB.playerBlastDamage).toBe(2);
    for (const difficulty of DIFFICULTIES) {
      for (const type of ENEMY_TYPES) {
        const stats = enemyStats(difficulty, type);
        expect(stats.hp).toBe(ENEMY_HP[difficulty][type]);
        expect(stats.hp).toBeGreaterThanOrEqual(2);
        expect(stats.contactDamage).toBe(CONTACT_DAMAGE[type]);
        if (type === 'bobomb') expect(stats.contactDamage).toBe(0);
        else expect(stats.contactDamage).toBeGreaterThan(0);
        expect(stats.contactDamage).toBeLessThan(PLAYER.maxHp);
        expect(stats.points).toBe(ENEMY_POINTS[type]);
      }
    }
  });

  it('only raises enemy HP on harder difficulties (higher or equal for all types, strictly from easy to hard)', () => {
    for (const type of ENEMY_TYPES) {
      expect(ENEMY_HP.normal[type]).toBeGreaterThanOrEqual(ENEMY_HP.easy[type]);
      expect(ENEMY_HP.hard[type]).toBeGreaterThanOrEqual(ENEMY_HP.normal[type]);
      expect(ENEMY_HP.hard[type]).toBeGreaterThan(ENEMY_HP.easy[type]);
    }
    for (const difficulty of DIFFICULTIES) {
      for (const type of ENEMY_TYPES) expect(enemyStats(difficulty, type).contactDamage).toBe(CONTACT_DAMAGE[type]);
    }
  });

  it('marks only Boo as flying and keeps every enemy speed positive', () => {
    expect(ENEMY_MOTION.turtle.flying).toBe(false);
    expect(ENEMY_MOTION.mushroom.flying).toBe(false);
    expect(ENEMY_MOTION.boo.flying).toBe(true);
    expect(ENEMY_MOTION.bobomb.flying).toBe(false);
    // Bob-omb waddles slowly and never hops; its body sits on the ground like other ground enemies.
    expect(ENEMY_MOTION.bobomb.speed).toBe(52);
    expect(ENEMY_MOTION.bobomb.hopVelocity).toBe(0);
    expect(ENEMY_MOTION.bobomb.speed).toBeLessThan(ENEMY_MOTION.turtle.speed);
    for (const type of ENEMY_TYPES) {
      expect(ENEMY_MOTION[type].speed).toBeGreaterThan(0);
      expect(ENEMY_MOTION[type].bodyW).toBeGreaterThan(0);
      expect(ENEMY_MOTION[type].bodyH).toBeGreaterThan(0);
    }
    expect(ENEMY_MOTION.boo.speed).toBe(BOO.speed);
    expect(ENEMY_MOTION.boo.speed).toBeLessThan(ENEMY_MOTION.turtle.speed);
  });
});

describe('scoring', () => {
  it('awards 30 for a turtle, 20 for a shiitake, 40 for a Boo and 50 for a Bob-omb', () => {
    expect(ENEMY_POINTS).toEqual({ turtle: 30, mushroom: 20, boo: 40, bobomb: 50 });
    expect(ENEMY_POINTS.turtle).toBeGreaterThan(ENEMY_POINTS.mushroom);
    expect(ENEMY_POINTS.boo).toBeGreaterThan(ENEMY_POINTS.turtle);
    // Bob-omb is the rarest enemy and pays the highest reward.
    for (const type of ENEMY_TYPES) {
      if (type !== 'bobomb') expect(ENEMY_POINTS.bobomb).toBeGreaterThan(ENEMY_POINTS[type]);
    }
    expect(ENEMY_POINTS.bobomb).toBe(50);
    for (const difficulty of DIFFICULTIES) {
      expect(enemyStats(difficulty, 'turtle').points).toBe(30);
      expect(enemyStats(difficulty, 'mushroom').points).toBe(20);
      expect(enemyStats(difficulty, 'boo').points).toBe(40);
      expect(enemyStats(difficulty, 'bobomb').points).toBe(50);
      expect(enemyStats(difficulty, 'bobomb').contactDamage).toBe(0);
    }
  });

  it('only pays kill points for weapon kills: blast kills always pay 0 for every type', () => {
    for (const type of ENEMY_TYPES) {
      expect(pointsForKill(type, 'weapon')).toBe(ENEMY_POINTS[type]);
      expect(pointsForKill(type, 'blast')).toBe(0);
      expect(pointsForKill(type)).toBe(ENEMY_POINTS[type]);
    }
    expect(pointsForKill('bobomb', 'weapon')).toBe(50);
    expect(pointsForKill('bobomb', 'blast')).toBe(0);
    expect(pointsForKill('turtle', 'blast')).toBe(0);
    expect(pointsForKill('boo', 'blast')).toBe(0);
  });
});

// ---------------------------------------------------------------- Bob-omb fuse & blast

describe('Bob-omb fuse, blast radius and feedback curves', () => {
  it('uses the tuned Bob-omb constants', () => {
    expect(BOBOMB.fuseMs).toBe(5000);
    expect(BOBOMB.dangerMs).toBe(1500);
    expect(BOBOMB.blastRadius).toBe(170);
    expect(BOBOMB.playerBlastDamage).toBe(2);
    expect(BOBOMB.enemyBlastDamage).toBe(4);
    expect(BOBOMB.spawnChance).toBe(0.12);
    expect(BOBOMB.minElapsedMs).toBe(7000);
    expect(BOBOMB.respawnGapMs).toBe(12000);
    expect(BOBOMB.maxAlive).toBe(1);
    expect(BOBOMB.playerBlastDamage).toBeLessThan(PLAYER.maxHp);
    expect(BOBOMB.enemyBlastDamage).toBeGreaterThanOrEqual(Math.max(...DIFFICULTIES.map((d) => ENEMY_HP[d].bobomb)));
  });

  it('counts the fuse down with delta, never goes negative and only explodes at 0', () => {
    expect(advanceFuse(BOBOMB.fuseMs, 0)).toEqual({ fuseLeftMs: 5000, exploded: false });
    expect(advanceFuse(5000, 100)).toEqual({ fuseLeftMs: 4900, exploded: false });
    expect(advanceFuse(100, 99)).toEqual({ fuseLeftMs: 1, exploded: false });
    expect(advanceFuse(100, 100)).toEqual({ fuseLeftMs: 0, exploded: true });
    expect(advanceFuse(100, 100.5)).toEqual({ fuseLeftMs: 0, exploded: true });
    // Over-stepping a big hitch clamps at 0 and still explodes exactly once (fuse at 0 stays exploded).
    expect(advanceFuse(50, 5000)).toEqual({ fuseLeftMs: 0, exploded: true });
    expect(advanceFuse(0, 16)).toEqual({ fuseLeftMs: 0, exploded: true });
    // 5000 ms of 16.67 ms frames explodes on the 300th step, not earlier.
    let fuse: number = BOBOMB.fuseMs;
    let explodedAt = -1;
    for (let i = 1; i <= 400 && explodedAt < 0; i += 1) {
      const step = advanceFuse(fuse, 16.67);
      fuse = step.fuseLeftMs;
      expect(fuse).toBeGreaterThanOrEqual(0);
      if (step.exploded) explodedAt = i;
    }
    expect(explodedAt).toBeGreaterThanOrEqual(299);
    expect(explodedAt).toBeLessThanOrEqual(301);
    // Invalid input never produces NaN or a negative fuse.
    expect(advanceFuse(500, Number.NaN)).toEqual({ fuseLeftMs: 500, exploded: false });
    expect(advanceFuse(500, -50)).toEqual({ fuseLeftMs: 500, exploded: false });
    expect(advanceFuse(Number.NaN, 16)).toEqual({ fuseLeftMs: 0, exploded: true });
    expect(advanceFuse(99999, 16)).toEqual({ fuseLeftMs: 4984, exploded: false });
  });

  it('reports fuse progress and the last-1500 ms danger window', () => {
    expect(fuseProgress(5000)).toBe(0);
    expect(fuseProgress(2500)).toBeCloseTo(0.5);
    expect(fuseProgress(0)).toBe(1);
    expect(fuseProgress(-20)).toBe(1);
    expect(fuseProgress(Number.NaN)).toBe(1);
    expect(isFuseDanger(1501)).toBe(false);
    expect(isFuseDanger(1500)).toBe(true);
    expect(isFuseDanger(1)).toBe(true);
    expect(isFuseDanger(0)).toBe(false);
    expect(isFuseDanger(Number.NaN)).toBe(false);
  });

  it('speeds up the flash, key spin and beeps as the fuse burns down', () => {
    expect(fuseFlashPeriodMs(5000)).toBeCloseTo(BOBOMB.flashPeriodStartMs);
    expect(fuseFlashPeriodMs(0)).toBeCloseTo(BOBOMB.flashPeriodEndMs);
    expect(fuseSpinRadPerSec(5000)).toBeCloseTo(BOBOMB.spinStartRadPerSec);
    expect(fuseSpinRadPerSec(0)).toBeCloseTo(BOBOMB.spinEndRadPerSec);
    expect(fuseBeepIntervalMs(5000)).toBeCloseTo(BOBOMB.beepStartIntervalMs);
    expect(fuseBeepIntervalMs(0)).toBeCloseTo(BOBOMB.beepEndIntervalMs);
    let prevPeriod = Infinity;
    let prevSpin = -Infinity;
    let prevBeep = Infinity;
    for (let left = 5000; left >= 0; left -= 250) {
      const period = fuseFlashPeriodMs(left);
      const spin = fuseSpinRadPerSec(left);
      const beep = fuseBeepIntervalMs(left);
      expect(period).toBeLessThanOrEqual(prevPeriod);
      expect(spin).toBeGreaterThanOrEqual(prevSpin);
      expect(beep).toBeLessThanOrEqual(prevBeep);
      prevPeriod = period;
      prevSpin = spin;
      prevBeep = beep;
    }
    expect(fuseFlashPeriodMs(4500)).toBeGreaterThan(fuseFlashPeriodMs(1000));
    expect(fuseSpinRadPerSec(1000)).toBeGreaterThan(fuseSpinRadPerSec(4500));
    expect(fuseBeepIntervalMs(1000)).toBeLessThan(fuseBeepIntervalMs(4500));
    expect(fuseSpinRadPerSec(0)).toBeGreaterThan(fuseSpinRadPerSec(5000) * 4);
    // Flash blinks on and off within each period and stays stable on bad time values.
    const period = fuseFlashPeriodMs(4000);
    expect(fuseFlashOn(4000, period * 0.25)).toBe(true);
    expect(fuseFlashOn(4000, period * 0.75)).toBe(false);
    expect(fuseFlashOn(4000, -100)).toBe(true);
    expect(typeof fuseFlashOn(4000, Number.NaN)).toBe('boolean');
  });

  it('blast radius helper: inside/edge count as hit, outside and bad inputs miss', () => {
    const bx = 640;
    const by = 591;
    expect(isInBlastRadius(bx, by, bx, by)).toBe(true);
    expect(isInBlastRadius(bx, by, bx + 150, by)).toBe(true);
    expect(isInBlastRadius(bx, by, bx + 169.9, by)).toBe(true);
    expect(isInBlastRadius(bx, by, bx + 170, by)).toBe(true); // exactly on the edge
    expect(isInBlastRadius(bx, by, bx - 170, by)).toBe(true);
    expect(isInBlastRadius(bx, by, bx, by + 170)).toBe(true);
    expect(isInBlastRadius(bx, by, bx + 170.01, by)).toBe(false);
    expect(isInBlastRadius(bx, by, bx + 171, by)).toBe(false);
    expect(isInBlastRadius(bx, by, bx + 190, by)).toBe(false);
    expect(isInBlastRadius(bx, by, bx - 190, by)).toBe(false);
    // Diagonal distance 169.7 hits, 171.1 misses (true circle, not a box).
    expect(isInBlastRadius(bx, by, bx + 120, by - 120)).toBe(true);
    expect(isInBlastRadius(bx, by, bx + 130, by - 110)).toBe(false);
    // Square corners at (+160, -160) are outside even though both axes are inside 170.
    expect(isInBlastRadius(bx, by, bx + 160, by - 160)).toBe(false);
    // Custom radius and bad inputs.
    expect(isInBlastRadius(bx, by, bx + 50, by, 40)).toBe(false);
    expect(isInBlastRadius(bx, by, bx + 50, by, 50)).toBe(true);
    expect(isInBlastRadius(Number.NaN, by, bx, by)).toBe(false);
    expect(isInBlastRadius(bx, by, bx, by, -1)).toBe(false);
  });

  it('knocks victims away from the bomb centre horizontally (ties push right)', () => {
    expect(blastDirectionX(700, 500)).toBe(1);
    expect(blastDirectionX(300, 500)).toBe(-1);
    expect(blastDirectionX(500, 500)).toBe(1);
    expect(blastDirectionX(Number.NaN, 500)).toBe(1);
    expect(BOBOMB.knockbackX).toBeGreaterThan(0);
    expect(BOBOMB.knockbackY).toBeLessThan(0);
  });
});

// ---------------------------------------------------------------- Boo flight

describe('Boo Phantom flight rules', () => {
  it('clamps Boo inside its flight bounds so it can never leave the screen or sink into the ground', () => {
    expect(clampBooPosition(-500, -500)).toEqual({ x: BOO.minX, y: BOO.minY });
    expect(clampBooPosition(99999, 99999)).toEqual({ x: BOO.maxX, y: BOO.maxY });
    expect(clampBooPosition(640, 300)).toEqual({ x: 640, y: 300 });
    expect(clampBooPosition(Number.NaN, Number.NaN)).toEqual({ x: VIEW_W / 2, y: BOO.debugY });
    expect(BOO.minX).toBeGreaterThan(0);
    expect(BOO.maxX).toBeLessThan(VIEW_W);
    expect(BOO.maxY).toBeLessThan(GROUND_TOP);
    // the whole body stays above the ground even at the lowest flight height
    expect(BOO.maxY + ENEMY_MOTION.boo.bodyH / 2).toBeLessThan(GROUND_TOP);
    // and the "!" telegraph bubble (visual top - 132 for Boo) still fits on screen at the highest flight height
    expect(BOO.minY - 42 - 132).toBeGreaterThanOrEqual(0);
  });

  it('aims at torso/head height, where sword and glove both reach it (one-sided)', () => {
    const feetY = GROUND_TOP;
    const body = { x: 500 - PLAYER.bodyW / 2, y: feetY - PLAYER.bodyH, w: PLAYER.bodyW, h: PLAYER.bodyH };
    const aim = booAimPoint(500 + 70, feetY);
    expect(aim.y).toBe(feetY - BOO.aimOffsetY);
    const booRect = { x: aim.x - ENEMY_MOTION.boo.bodyW / 2, y: aim.y - ENEMY_MOTION.boo.bodyH / 2, w: ENEMY_MOTION.boo.bodyW, h: ENEMY_MOTION.boo.bodyH };
    for (const weapon of [WEAPONS.mario, WEAPONS.luigi]) {
      expect(rectsOverlap(attackBox(body, 1, weapon.reach), booRect)).toBe(true);
      expect(rectsOverlap(attackBox(body, -1, weapon.reach), booRect)).toBe(false);
    }
    // a Boo hovering at max height above a ground player stays out of reach (it has to drift down)
    const high = booAimPoint(500, feetY);
    high.y = BOO.minY - 60;
    const highRect = { x: high.x + 60 - 27, y: high.y - 27, w: 54, h: 54 };
    expect(rectsOverlap(attackBox(body, 1, WEAPONS.mario.reach), highRect)).toBe(false);
  });

  it('chases the aim point with capped speed plus a small hover sway', () => {
    const far = booStepVelocity({ x: 200, y: 300 }, { x: 1000, y: 500 }, false, 0);
    const mag = Math.hypot(far.vx, far.vy);
    const swayMax = Math.hypot(BOO.swayX, BOO.swayY);
    expect(far.vx).toBeGreaterThan(0);
    expect(far.vy).toBeGreaterThan(0);
    expect(mag).toBeLessThanOrEqual(BOO.speed + swayMax + 1e-9);
    expect(mag).toBeGreaterThan(BOO.speed * 0.8);
    const near = booStepVelocity({ x: 0, y: 0 }, { x: 50, y: 0 }, false, 0);
    expect(near.vx).toBeGreaterThan(0);
    expect(Math.abs(near.vy)).toBeLessThanOrEqual(BOO.swayY + 1e-9);
    // sway is bounded in both axes over time
    for (let t = 0; t < 5000; t += 37) {
      const v = booStepVelocity({ x: 0, y: 0 }, null, false, t);
      expect(Math.abs(v.vx)).toBeLessThanOrEqual(BOO.swayX + 1e-9);
      expect(Math.abs(v.vy)).toBeLessThanOrEqual(BOO.swayY + 1e-9);
    }
  });

  it('hovers gently in place when there is no target or it has reached the aim point', () => {
    for (const v of [booStepVelocity({ x: 300, y: 300 }, null, false, 1000), booStepVelocity({ x: 300, y: 300 }, { x: 301, y: 300 }, false, 1000)]) {
      expect(Math.hypot(v.vx, v.vy)).toBeLessThanOrEqual(Math.hypot(BOO.swayX, BOO.swayY) + 1e-9);
    }
  });

  it('backs away quickly while shy (faster than it chases) and stays shy for 800-1000 ms', () => {
    expect(BOO.shyMs).toBeGreaterThanOrEqual(800);
    expect(BOO.shyMs).toBeLessThanOrEqual(1000);
    expect(BOO.shySpeed).toBeGreaterThan(BOO.speed);
    const v = booStepVelocity({ x: 300, y: 300 }, { x: 400, y: 300 }, true, 0);
    expect(v.vx).toBeLessThan(0);
    expect(Math.abs(v.vy)).toBeLessThan(1e-9);
    expect(Math.hypot(v.vx, v.vy)).toBeCloseTo(BOO.shySpeed);
    const diag = booStepVelocity({ x: 300, y: 300 }, { x: 400, y: 500 }, true, 0);
    expect(diag.vx).toBeLessThan(0);
    expect(diag.vy).toBeLessThan(0);
    expect(Math.hypot(diag.vx, diag.vy)).toBeCloseTo(BOO.shySpeed);
    // stacked on the threat: backs straight up rather than dividing by zero
    const stacked = booStepVelocity({ x: 300, y: 300 }, { x: 300, y: 300 }, true, 0);
    expect(stacked.vy).toBeLessThan(0);
  });

  it('lets Boo reach the torso aim point of a player standing on every platform of every layout', () => {
    for (const layout of LAYOUTS) {
      for (const p of layout.platforms) {
        const aim = booAimPoint(640, p.y);
        expect(aim.y).toBe(p.y - BOO.aimOffsetY);
        expect(aim.y).toBeGreaterThanOrEqual(BOO.minY);
        expect(aim.y).toBeLessThanOrEqual(BOO.maxY);
      }
      // even the highest platform keeps the aim point inside Boo's flight bounds
      const highest = Math.min(...layout.platforms.map((p) => p.y));
      expect(highest - BOO.aimOffsetY).toBeGreaterThanOrEqual(BOO.minY);
    }
    // first Boo (after the opening pair) is guaranteed by the spawn constants to appear within 4 s
    expect(SPAWN.startDelayMs + SPAWN.cadenceMaxMs).toBeLessThanOrEqual(3_200);
    expect(SPAWN.startDelayMs + SPAWN.cadenceMaxMs + SPAWN.telegraphMs).toBeLessThanOrEqual(3_700);
  });

  it('uses the same windup rule as ground enemies: 6.5 ticks of 100 ms triggers at 650 ms, leaving resets', () => {
    let windup = 0;
    for (let i = 0; i < 6; i += 1) {
      const step = advanceContactWindup(windup, true, 100);
      expect(step.triggered).toBe(false);
      windup = step.windupMs;
    }
    expect(windup).toBe(600);
    expect(advanceContactWindup(windup, true, 100).triggered).toBe(true);
    expect(advanceContactWindup(windup, false, 100)).toEqual({ windupMs: 0, triggered: false });
  });
});

// ---------------------------------------------------------------- contact windup

describe('contact windup', () => {
  it('does not trigger before the threshold and accumulates while in contact', () => {
    let state = { windupMs: 0, triggered: false };
    for (let elapsed = 0; elapsed < CONTACT_WINDUP_MS - 50; elapsed += 50) {
      state = advanceContactWindup(state.windupMs, true, 50);
      expect(state.triggered).toBe(false);
    }
    expect(state.windupMs).toBe(600);
    expect(contactProgress(state.windupMs)).toBeCloseTo(600 / 650);
  });

  it('triggers exactly at the threshold and resets the windup', () => {
    expect(CONTACT_WINDUP_MS).toBe(650);
    const atThreshold = advanceContactWindup(600, true, 50);
    expect(atThreshold).toEqual({ windupMs: 0, triggered: true });
    const over = advanceContactWindup(640, true, 200);
    expect(over).toEqual({ windupMs: 0, triggered: true });
  });

  it('resets partial windups as soon as contact breaks, so partial progress never persists', () => {
    expect(advanceContactWindup(500, false, 50)).toEqual({ windupMs: 0, triggered: false });
    const restarted = advanceContactWindup(0, true, 300);
    expect(restarted).toEqual({ windupMs: 300, triggered: false });
    expect(advanceContactWindup(restarted.windupMs, true, 300).triggered).toBe(false);
    expect(advanceContactWindup(600, true, 50).triggered).toBe(true);
  });

  it('ignores non-positive, NaN or negative dt and advances after a trigger as a fresh windup', () => {
    expect(advanceContactWindup(100, true, 0)).toEqual({ windupMs: 100, triggered: false });
    expect(advanceContactWindup(100, true, -40)).toEqual({ windupMs: 100, triggered: false });
    expect(advanceContactWindup(100, true, Number.NaN)).toEqual({ windupMs: 100, triggered: false });
    expect(advanceContactWindup(-50, true, 100)).toEqual({ windupMs: 100, triggered: false });
    expect(advanceContactWindup(0, true, 650)).toEqual({ windupMs: 0, triggered: true });
  });

  it('clamps contact progress to 0..1', () => {
    expect(contactProgress(0)).toBe(0);
    expect(contactProgress(-10)).toBe(0);
    expect(contactProgress(400)).toBeCloseTo(400 / 650);
    expect(contactProgress(650)).toBe(1);
    expect(contactProgress(9999)).toBe(1);
    expect(contactProgress(Number.NaN)).toBe(0);
  });
});

// ---------------------------------------------------------------- attack hitbox

describe('attack hitbox', () => {
  const player = { x: 500, y: 528, w: 44, h: 92 }; // centre at (522, 574)
  const enemy = { x: 590, y: 576, w: 52, h: 46 };

  it('hits an enemy in front and misses one behind', () => {
    const right = attackBox(player, 1, WEAPONS.mario.reach);
    expect(rectsOverlap(right, enemy)).toBe(true);
    const left = attackBox(player, -1, WEAPONS.mario.reach);
    expect(rectsOverlap(left, enemy)).toBe(false);
  });

  it('reaches out to the weapon reach (and no further) without hitting far above or below', () => {
    const right = attackBox(player, 1, 110);
    // player centre is x=522, so the sword reaches to x=632
    expect(rectsOverlap(right, { x: 630, y: 576, w: 40, h: 46 })).toBe(true);
    expect(rectsOverlap(right, { x: 633, y: 576, w: 40, h: 46 })).toBe(false); // 633 > 522 + 110
    expect(rectsOverlap(attackBox(player, 1, 110, 6), { x: 600, y: 660, w: 40, h: 40 })).toBe(false); // beyond vertical slack
    expect(rectsOverlap(right, { x: 600, y: 300, w: 52, h: 46 })).toBe(false); // far above
    expect(rectsOverlap(right, { x: 600, y: 640, w: 52, h: 24 })).toBe(false); // far below
  });

  it('glove reaches less far than the sword but still connects at point-blank range', () => {
    const near = { x: 560, y: 576, w: 42, h: 46 };
    expect(rectsOverlap(attackBox(player, 1, WEAPONS.luigi.reach), near)).toBe(true);
    expect(WEAPONS.luigi.reach).toBeLessThan(WEAPONS.mario.reach);
  });
});

describe('weapons balance', () => {
  it('defines all six hero weapons as data with the agreed specs', () => {
    expect(Object.keys(WEAPONS).sort()).toEqual([...PLAYER_IDS].sort());
    expect(PLAYER_IDS).toHaveLength(6);
    const sword = WEAPONS.mario;
    const glove = WEAPONS.luigi;
    const wand = WEAPONS.peach;
    const hammer = WEAPONS.daisy;
    const flower = WEAPONS.bowser;
    const racket = WEAPONS.waluigi;
    expect(sword).toMatchObject({ name: 'Sword', kind: 'melee', cooldownMs: 300, reach: 110, damage: 1 });
    expect(glove).toMatchObject({ name: 'Power Glove', kind: 'melee', cooldownMs: 600, reach: 95, damage: 2 });
    expect(wand).toMatchObject({ name: 'Heart Wand', kind: 'projectile', cooldownMs: 420, damage: 1 });
    expect(wand.projectile).toEqual(HEART_PROJECTILE);
    expect(hammer).toMatchObject({ name: 'Flower Hammer', kind: 'melee', cooldownMs: 650, reach: 108, damage: 2 });
    expect(flower).toMatchObject({
      name: 'Fire Flower',
      kind: 'projectile',
      cooldownMs: 650,
      damage: 2,
      knockbackX: 380,
      knockbackY: -260,
      staggerMs: 300,
    });
    expect(flower.projectile).toEqual(FIREBALL_PROJECTILE);
    expect(flower.projectile).toMatchObject({ speed: 520, lifetimeMs: 650, width: 32, height: 28 });
    expect(flower.reach).toBeCloseTo(520 * 0.65);
    expect(racket).toMatchObject({
      name: 'Racket',
      kind: 'melee',
      cooldownMs: 340,
      reach: 122,
      damage: 1,
      knockbackX: 300,
      knockbackY: -220,
      staggerMs: 200,
    });
    // Waluigi's racket has the longest melee reach; Bowser's fireball is shorter but heavier than Peach's heart.
    for (const hero of ['mario', 'luigi', 'daisy'] as const) {
      expect(racket.reach).toBeGreaterThan(WEAPONS[hero].reach);
    }
    expect(flower.damage).toBeGreaterThan(wand.damage);
    expect(flower.cooldownMs).toBeGreaterThan(wand.cooldownMs);
    expect(flower.projectile!.speed).toBeLessThan(wand.projectile!.speed);
    expect(flower.reach).toBeLessThan(wand.reach / 2 + 10);
    expect(flower.reach).toBeGreaterThan(300);
    // Sword stays fast/light; glove & hammer are heavy; hammer hits a little harder than the glove.
    expect(glove.knockbackX).toBeGreaterThan(sword.knockbackX);
    expect(glove.staggerMs).toBeGreaterThan(sword.staggerMs);
    expect(hammer.damage).toBe(glove.damage);
    expect(hammer.knockbackX).toBeGreaterThan(glove.knockbackX);
    expect(hammer.knockbackY).toBeLessThan(glove.knockbackY);
    expect(hammer.staggerMs).toBeGreaterThan(glove.staggerMs);
    expect(hammer.reach).toBeGreaterThan(glove.reach);
    expect(wand.knockbackX).toBeLessThan(glove.knockbackX);
    expect(wand.staggerMs).toBeLessThan(glove.staggerMs);
    // Knockback y is upward (negative).
    for (const hero of PLAYER_IDS) {
      const spec = WEAPONS[hero];
      expect(spec.damage).toBeGreaterThan(0);
      expect(spec.cooldownMs).toBeGreaterThan(0);
      expect(spec.knockbackY).toBeLessThan(0);
      expect(spec.staggerMs).toBeGreaterThan(0);
    }
    expect(hammer.activeMs).toBeGreaterThan(glove.activeMs);
  });

  it('keeps all six heroes viable in a score race: melee DPS cluster, ranged reach and kill speeds under 3.5 s', () => {
    const sword = WEAPONS.mario;
    const glove = WEAPONS.luigi;
    const wand = WEAPONS.peach;
    const hammer = WEAPONS.daisy;
    const flower = WEAPONS.bowser;
    const racket = WEAPONS.waluigi;
    const dps = (spec: { damage: number; cooldownMs: number }): number => spec.damage / (spec.cooldownMs / 1000);
    // Sword and glove match; hammer and Bowser's fireball are slightly slower per hit but smash harder.
    expect(dps(sword)).toBeCloseTo(dps(glove));
    expect(dps(hammer)).toBeGreaterThan(dps(sword) * 0.85);
    expect(dps(flower)).toBeCloseTo(dps(hammer));
    expect(dps(flower)).toBeGreaterThan(dps(sword) * 0.85);
    expect(dps(flower)).toBeLessThan(dps(sword));
    // Waluigi's fast long poke sits between Peach and the top melee DPS — viable, never broken.
    expect(dps(racket)).toBeGreaterThan(2.5);
    expect(dps(racket)).toBeLessThan(dps(sword));
    expect(racket.cooldownMs).toBeGreaterThanOrEqual(sword.cooldownMs);
    expect(racket.damage).toBe(1);
    // Ranged DPS: Peach is lowest per second (longest range); Bowser trades range for double damage.
    expect(dps(wand)).toBeGreaterThan(2);
    expect(dps(wand)).toBeLessThan(dps(sword));
    // Peach's projectile crosses a large slice of the 1280 px arena before expiring; Bowser's is medium range.
    const range = wand.projectile!.speed * (wand.projectile!.lifetimeMs / 1000);
    expect(range).toBeGreaterThan(600);
    expect(range).toBeLessThan(VIEW_W);
    expect(wand.reach).toBeCloseTo(range);
    const fireRange = flower.projectile!.speed * (flower.projectile!.lifetimeMs / 1000);
    expect(fireRange).toBeCloseTo(338);
    expect(fireRange).toBeGreaterThan(300);
    expect(fireRange).toBeLessThan(range / 1.8);
    expect(flower.reach).toBeCloseTo(fireRange);
    // Every enemy (Boo included) dies in under 3 s of focused melee hits and under 3.5 s of ranged hits on every difficulty.
    for (const difficulty of DIFFICULTIES) {
      for (const type of ENEMY_TYPES) {
        const hp = ENEMY_HP[difficulty][type];
        for (const spec of [sword, glove, hammer, racket]) {
          expect(Math.ceil(hp / spec.damage) * spec.cooldownMs).toBeLessThan(3000);
        }
        expect(Math.ceil(hp / wand.damage) * wand.cooldownMs).toBeLessThan(3500);
        expect(Math.ceil(hp / flower.damage) * flower.cooldownMs).toBeLessThan(3500);
      }
    }
  });

  it('uses the kid-friendly tuning constants for hp, timers and forgiveness windows', () => {
    expect(PLAYER.maxHp).toBe(5);
    expect(PLAYER.coyoteMs).toBe(100);
    expect(PLAYER.jumpBufferMs).toBe(120);
    expect(PLAYER_IFRAMES_MS).toBe(1300);
    expect(RESPAWN_MS).toBe(1200);
    expect(SPAWN_INVULN_MS).toBe(1500);
  });
});

// ---------------------------------------------------------------- projectiles

describe('Heart Wand projectile helpers', () => {
  const playerBody = { x: 500 - PLAYER.bodyW / 2, y: GROUND_TOP - PLAYER.bodyH, w: PLAYER.bodyW, h: PLAYER.bodyH };

  it('spawns at chest height in front of the player, flying straight along facing with no gravity', () => {
    const right = spawnProjectile(playerBody, 1, HEART_PROJECTILE);
    expect(right.x).toBe(500 + HEART_PROJECTILE.spawnOffsetX);
    expect(right.y).toBe(GROUND_TOP - HEART_PROJECTILE.spawnOffsetY);
    expect(right.vx).toBe(HEART_PROJECTILE.speed);
    expect(right.vy).toBe(0);
    expect(right.ageMs).toBe(0);
    const left = spawnProjectile(playerBody, -1, HEART_PROJECTILE);
    expect(left.x).toBe(500 - HEART_PROJECTILE.spawnOffsetX);
    expect(left.vx).toBe(-HEART_PROJECTILE.speed);
    expect(left.vy).toBe(0);
    expect(left.y).toBe(right.y);
  });

  it('moves at ~620 px/s horizontally, keeps its height and expires after ~1.1 s', () => {
    expect(HEART_PROJECTILE.speed).toBe(620);
    expect(HEART_PROJECTILE.lifetimeMs).toBe(1100);
    let p = spawnProjectile({ x: 100, y: 528, w: 44, h: 92 }, 1, HEART_PROJECTILE);
    const y0 = p.y;
    let expired = false;
    let steps = 0;
    while (!expired && steps < 200) {
      const next = advanceProjectile(p, 50, HEART_PROJECTILE);
      expect(next.y).toBe(y0);
      expect(next.expired).toBe(steps + 1 >= 22);
      p = { x: next.x, y: next.y, vx: next.vx, vy: next.vy, ageMs: next.ageMs };
      expired = next.expired;
      steps += 1;
    }
    expect(expired).toBe(true);
    expect(p.ageMs).toBe(HEART_PROJECTILE.lifetimeMs);
    expect(p.x).toBeCloseTo(122 + HEART_PROJECTILE.spawnOffsetX + HEART_PROJECTILE.speed * (HEART_PROJECTILE.lifetimeMs / 1000));
  });

  it('travels left, ignores invalid dt, and expires when leaving the arena', () => {
    let p = spawnProjectile({ x: 1000, y: 528, w: 44, h: 92 }, -1, HEART_PROJECTILE);
    const startX = p.x;
    const still = advanceProjectile(p, 0, HEART_PROJECTILE);
    expect(still.x).toBe(startX);
    expect(still.ageMs).toBe(0);
    expect(still.expired).toBe(false);
    const bad = advanceProjectile(p, Number.NaN, HEART_PROJECTILE);
    expect(bad.x).toBe(startX);
    expect(bad.ageMs).toBe(0);
    const neg = advanceProjectile(p, -50, HEART_PROJECTILE);
    expect(neg.x).toBe(startX);
    expect(neg.expired).toBe(false);
    // Stepping left from near the left edge leaves the arena before the lifetime is over.
    let left = { ...p, x: 10 };
    let seenExpired = false;
    for (let i = 0; i < 5; i += 1) {
      const next = advanceProjectile(left, 50, HEART_PROJECTILE);
      left = { x: next.x, y: next.y, vx: next.vx, vy: next.vy, ageMs: next.ageMs };
      if (next.expired) {
        seenExpired = true;
        break;
      }
    }
    expect(seenExpired).toBe(true);
    expect(left.x).toBeLessThan(0);
    expect(left.ageMs).toBeLessThan(HEART_PROJECTILE.lifetimeMs);
    // The right edge too.
    const rightOff = advanceProjectile({ x: VIEW_W - 2, y: 300, vx: HEART_PROJECTILE.speed, vy: 0, ageMs: 0 }, 50, HEART_PROJECTILE);
    expect(rightOff.expired).toBe(true);
  });

  it('is a compact hitbox that overlaps ground enemies and a Boo hovering at torso height (one-sided, both facings)', () => {
    expect(HEART_PROJECTILE.width).toBeGreaterThanOrEqual(24);
    expect(HEART_PROJECTILE.height).toBeGreaterThanOrEqual(24);
    // Ground turtle / shiitake directly in front of a standing shooter, reached after ~100 ms of flight.
    const p = spawnProjectile(playerBody, 1, HEART_PROJECTILE);
    const moved = advanceProjectile(p, 100, HEART_PROJECTILE);
    const heart = projectileRect(moved.x, moved.y, HEART_PROJECTILE);
    const turtle = { x: 500 + 72, y: GROUND_TOP - ENEMY_MOTION.turtle.bodyH, w: ENEMY_MOTION.turtle.bodyW, h: ENEMY_MOTION.turtle.bodyH };
    expect(rectsOverlap(heart, turtle)).toBe(true);
    const mushroom = { x: 500 + 64, y: GROUND_TOP - ENEMY_MOTION.mushroom.bodyH, w: ENEMY_MOTION.mushroom.bodyW, h: ENEMY_MOTION.mushroom.bodyH };
    expect(rectsOverlap(heart, mushroom)).toBe(true);
    // Boo at its torso/head aim point in front of the shooter.
    const aim = booAimPoint(500 + 74, GROUND_TOP);
    const boo = { x: aim.x - ENEMY_MOTION.boo.bodyW / 2, y: aim.y - ENEMY_MOTION.boo.bodyH / 2, w: ENEMY_MOTION.boo.bodyW, h: ENEMY_MOTION.boo.bodyH };
    const heartAtBoo = projectileRect(aim.x, p.y, HEART_PROJECTILE);
    expect(rectsOverlap(heartAtBoo, boo)).toBe(true);
    // Facing left: the projectile travels left and the rect follows it.
    const leftP = advanceProjectile(spawnProjectile(playerBody, -1, HEART_PROJECTILE), 100, HEART_PROJECTILE);
    const leftHeart = projectileRect(leftP.x, leftP.y, HEART_PROJECTILE);
    const turtleBehind = { x: 500 - 72 - ENEMY_MOTION.turtle.bodyW, y: GROUND_TOP - ENEMY_MOTION.turtle.bodyH, w: ENEMY_MOTION.turtle.bodyW, h: ENEMY_MOTION.turtle.bodyH };
    expect(rectsOverlap(leftHeart, turtleBehind)).toBe(true);
    expect(rectsOverlap(leftHeart, turtle)).toBe(false);
  });
});

describe('Bowser Fire Flower projectile helpers', () => {
  const playerBody = { x: 500 - PLAYER.bodyW / 2, y: GROUND_TOP - PLAYER.bodyH, w: PLAYER.bodyW, h: PLAYER.bodyH };
  const flower = WEAPONS.bowser;
  const fire = flower.projectile!;

  it('specs a medium-range heavy fireball: 2 damage, ~650 ms cooldown, 520 px/s, 650 ms lifetime (~338 px)', () => {
    expect(flower.kind).toBe('projectile');
    expect(flower.damage).toBe(2);
    expect(flower.cooldownMs).toBe(650);
    expect(fire).toEqual(FIREBALL_PROJECTILE);
    expect(fire.speed).toBe(520);
    expect(fire.lifetimeMs).toBe(650);
    expect(fire.width).toBe(32);
    expect(fire.height).toBe(28);
    expect(fire.speed * (fire.lifetimeMs / 1000)).toBeCloseTo(338);
    expect(flower.reach).toBeCloseTo(338);
    expect(flower.knockbackX).toBe(380);
    expect(flower.knockbackY).toBe(-260);
    expect(flower.staggerMs).toBe(300);
  });

  it('spawns in front of Bowser, flies straight with no gravity both ways and expires at 650 ms', () => {
    const right = spawnProjectile(playerBody, 1, fire);
    expect(right.x).toBe(500 + fire.spawnOffsetX);
    expect(right.y).toBe(GROUND_TOP - fire.spawnOffsetY);
    expect(right.vx).toBe(520);
    expect(right.vy).toBe(0);
    expect(right.ageMs).toBe(0);
    const left = spawnProjectile(playerBody, -1, fire);
    expect(left.x).toBe(500 - fire.spawnOffsetX);
    expect(left.vx).toBe(-520);
    expect(left.vy).toBe(0);
    expect(left.y).toBe(right.y);

    // Low gravity-free steps in the middle of the arena: 13 steps of 50 ms reach the 650 ms lifetime.
    let p = spawnProjectile({ x: 300, y: 528, w: 44, h: 92 }, 1, fire);
    const y0 = p.y;
    let expired = false;
    let steps = 0;
    while (!expired && steps < 100) {
      const next = advanceProjectile(p, 50, fire);
      expect(next.y).toBe(y0);
      expect(next.expired).toBe(steps + 1 >= 13);
      p = { x: next.x, y: next.y, vx: next.vx, vy: next.vy, ageMs: next.ageMs };
      expired = next.expired;
      steps += 1;
    }
    expect(expired).toBe(true);
    expect(p.ageMs).toBe(650);
    expect(p.x).toBeCloseTo(322 + fire.spawnOffsetX + 520 * 0.65);

    // Invalid dt is ignored; leaving the arena expires early.
    const still = advanceProjectile(spawnProjectile(playerBody, 1, fire), 0, fire);
    expect(still.expired).toBe(false);
    const bad = advanceProjectile(spawnProjectile(playerBody, 1, fire), Number.NaN, fire);
    expect(bad.x).toBe(500 + fire.spawnOffsetX - PLAYER.bodyW / 2 + PLAYER.bodyW / 2);
    const offRight = advanceProjectile({ x: VIEW_W - 2, y: 300, vx: fire.speed, vy: 0, ageMs: 0 }, 50, fire);
    expect(offRight.expired).toBe(true);
    expect(offRight.ageMs).toBeLessThan(fire.lifetimeMs);
  });

  it('is a 32x28 one-sided hitbox that overlaps ground enemies, Bob-omb and a Boo at torso height', () => {
    const moved = advanceProjectile(spawnProjectile(playerBody, 1, fire), 100, fire);
    const rect = projectileRect(moved.x, moved.y, fire);
    expect(rect.w).toBe(32);
    expect(rect.h).toBe(28);
    const turtle = { x: 500 + 72, y: GROUND_TOP - ENEMY_MOTION.turtle.bodyH, w: ENEMY_MOTION.turtle.bodyW, h: ENEMY_MOTION.turtle.bodyH };
    const mushroom = { x: 500 + 64, y: GROUND_TOP - ENEMY_MOTION.mushroom.bodyH, w: ENEMY_MOTION.mushroom.bodyW, h: ENEMY_MOTION.mushroom.bodyH };
    const bobomb = { x: 500 + 70, y: GROUND_TOP - ENEMY_MOTION.bobomb.bodyH, w: ENEMY_MOTION.bobomb.bodyW, h: ENEMY_MOTION.bobomb.bodyH };
    expect(rectsOverlap(rect, turtle)).toBe(true);
    expect(rectsOverlap(rect, mushroom)).toBe(true);
    expect(rectsOverlap(rect, bobomb)).toBe(true);
    const aim = booAimPoint(500 + 74, GROUND_TOP);
    const boo = { x: aim.x - ENEMY_MOTION.boo.bodyW / 2, y: aim.y - ENEMY_MOTION.boo.bodyH / 2, w: ENEMY_MOTION.boo.bodyW, h: ENEMY_MOTION.boo.bodyH };
    expect(rectsOverlap(projectileRect(aim.x, spawnProjectile(playerBody, 1, fire).y, fire), boo)).toBe(true);
    // One-sided: nothing behind Bowser is hit.
    const leftP = advanceProjectile(spawnProjectile(playerBody, -1, fire), 100, fire);
    expect(rectsOverlap(projectileRect(leftP.x, leftP.y, fire), turtle)).toBe(false);
    const behind = { x: 500 - 72 - ENEMY_MOTION.turtle.bodyW, y: GROUND_TOP - ENEMY_MOTION.turtle.bodyH, w: ENEMY_MOTION.turtle.bodyW, h: ENEMY_MOTION.turtle.bodyH };
    expect(rectsOverlap(projectileRect(leftP.x, leftP.y, fire), behind)).toBe(true);
  });

  it('deals 2 damage: one-shots easy shiitake/Boo and defuses a Bob-omb on 2 hits at hardest (kill credit to Bowser rules)', () => {
    // Pure kill math: weapon kills pay the full enemy points to the killer (Bowser), and 2 damage kills
    // EASY turtle (3 HP) in 2 hits, NORMAL shiitake in 2, etc.
    for (const type of ENEMY_TYPES) {
      expect(pointsForKill(type, 'weapon')).toBe(ENEMY_POINTS[type]);
      expect(pointsForKill(type, 'blast')).toBe(0);
    }
    expect(Math.ceil(ENEMY_HP.easy.turtle / flower.damage)).toBe(2);
    expect(Math.ceil(ENEMY_HP.easy.mushroom / flower.damage)).toBe(1);
    expect(Math.ceil(ENEMY_HP.normal.turtle / flower.damage)).toBe(3);
    expect(Math.ceil(ENEMY_HP.normal.bobomb / flower.damage)).toBe(2);
    // Hard turtle needs 4 fireballs at 650 ms -> 2.6 s, under the 3.5 s ranged budget.
    expect(Math.ceil(ENEMY_HP.hard.turtle / flower.damage) * flower.cooldownMs).toBeLessThan(3500);
  });
});

describe('Waluigi Racket mechanics', () => {
  const body = { x: 500 - PLAYER.bodyW / 2, y: GROUND_TOP - PLAYER.bodyH, w: PLAYER.bodyW, h: PLAYER.bodyH };
  const racket = WEAPONS.waluigi;

  it('specs a fast long poke: 1 damage, 340 ms cooldown, 122 px reach (longest melee), light knockback/stagger', () => {
    expect(racket.kind).toBe('melee');
    expect(racket.damage).toBe(1);
    expect(racket.cooldownMs).toBe(340);
    expect(racket.reach).toBe(122);
    expect(racket.knockbackX).toBe(300);
    expect(racket.knockbackY).toBe(-220);
    expect(racket.staggerMs).toBe(200);
    expect(racket.projectile).toBeUndefined();
    expect(racket.activeMs).toBe(150);
    for (const hero of PLAYER_IDS) {
      if (hero === 'waluigi') continue;
      if (WEAPONS[hero].kind !== 'melee') continue;
      expect(racket.reach).toBeGreaterThan(WEAPONS[hero].reach);
    }
  });

  it('hits at 122 px reach one-sided and misses just beyond it; Boo and ground enemies both connect', () => {
    const inReach = { x: 500 + 118, y: GROUND_TOP - 46, w: 24, h: 46 };
    const outOfReach = { x: 500 + 126, y: GROUND_TOP - 46, w: 24, h: 46 };
    expect(rectsOverlap(attackBox(body, 1, racket.reach), inReach)).toBe(true);
    expect(rectsOverlap(attackBox(body, 1, racket.reach), outOfReach)).toBe(false);
    expect(rectsOverlap(attackBox(body, -1, racket.reach), inReach)).toBe(false);
    expect(rectsOverlap(attackBox(body, -1, racket.reach), { x: 500 - 118 - 24, y: GROUND_TOP - 46, w: 24, h: 46 })).toBe(true);
    const aim = booAimPoint(500 + 116, GROUND_TOP);
    const boo = { x: aim.x - ENEMY_MOTION.boo.bodyW / 2, y: aim.y - ENEMY_MOTION.boo.bodyH / 2, w: ENEMY_MOTION.boo.bodyW, h: ENEMY_MOTION.boo.bodyH };
    expect(rectsOverlap(attackBox(body, 1, racket.reach), boo)).toBe(true);
  });

  it('has no broken 2-hit exploit: 1 damage per swing, slower than sword, viable DPS under 3.0', () => {
    const sword = WEAPONS.mario;
    const dps = (spec: { damage: number; cooldownMs: number }): number => spec.damage / (spec.cooldownMs / 1000);
    expect(dps(racket)).toBeLessThanOrEqual(3);
    expect(dps(racket)).toBeLessThan(dps(sword));
    expect(racket.cooldownMs).toBeGreaterThanOrEqual(sword.cooldownMs);
    expect(dps(racket)).toBeGreaterThan(2.5);
    // A single swing can never kill a 2+ HP enemy, so one swing cannot double-dip points.
    for (const difficulty of DIFFICULTIES) {
      for (const type of ENEMY_TYPES) {
        expect(ENEMY_HP[difficulty][type]).toBeGreaterThan(racket.damage);
        expect(Math.ceil(ENEMY_HP[difficulty][type] / racket.damage) * racket.cooldownMs).toBeLessThan(3000);
      }
    }
    // No friendly fire: hit tests only ever consider enemy runtime list; Racket has no projectile spec.
    expect(racket.projectile).toBeUndefined();
  });
});

// ---------------------------------------------------------------- procedural hero art

describe('procedural hero art (hero-art.ts)', () => {
  const procedural: HeroArtId[] = ['peach', 'daisy', 'bowser', 'waluigi'];

  it('covers exactly the four procedural heroes (no photo heroes)', () => {
    expect(Object.keys(HERO_ART).sort()).toEqual([...procedural].sort());
    expect(HERO_ART).not.toHaveProperty('mario');
    expect(HERO_ART).not.toHaveProperty('luigi');
  });

  it('keeps every hero grid 20 columns wide with palette-only glyphs, and Bowser/Waluigi at 20x32', () => {
    for (const id of procedural) {
      const { rows, palette } = HERO_ART[id];
      expect(rows.length).toBeGreaterThanOrEqual(32);
      for (const row of rows) expect(row.length).toBe(20);
      for (const row of rows) {
        for (const ch of row) {
          if (ch === '.') continue;
          expect(palette[ch], `${id} glyph ${ch}`).toBeDefined();
        }
      }
    }
    expect(HERO_ART.bowser.rows).toHaveLength(32);
    expect(HERO_ART.waluigi.rows).toHaveLength(32);
    // Bowser uses dark-green shell + cream horns/spikes, orange body, red mane and black cuffs.
    const bowserColors = new Set(Object.values(HERO_ART.bowser.palette));
    expect(bowserColors.has('#238a3c')).toBe(true); // dark green shell
    expect(bowserColors.has('#fff0c0')).toBe(true); // cream horns/rim
    expect(bowserColors.has('#f08a24')).toBe(true); // orange body
    expect(bowserColors.has('#e03528')).toBe(true); // red mane
    expect(bowserColors.has('#231c18')).toBe(true); // black cuffs
    // Waluigi uses purple cap/overalls, yellow emblem/buttons, pale face, pink nose and black mustache.
    const waluigiColors = new Set(Object.values(HERO_ART.waluigi.palette));
    expect(waluigiColors.has('#7b3fc4')).toBe(true); // purple
    expect(waluigiColors.has('#ffd23f')).toBe(true); // yellow
    expect(waluigiColors.has('#f4d6b8')).toBe(true); // pale face
    expect(waluigiColors.has('#f49aa8')).toBe(true); // pink nose
    expect(waluigiColors.has('#241a12')).toBe(true); // black mustache
  });
});

// ---------------------------------------------------------------- sleepy

describe('sleepy anti-camping rule', () => {
  it('uses a 2500 ms idle limit and a 900 ms hint throttle', () => {
    expect(SLEEPY_IDLE_MS).toBe(2500);
    expect(SLEEPY_HINT_MS).toBe(900);
  });

  it('accumulates only while inactive and becomes sleepy exactly at >= 2500 ms', () => {
    let idle = 0;
    for (let i = 0; i < 24; i += 1) {
      idle = advanceIdle(idle, false, 100);
      expect(isSleepy(idle)).toBe(false);
    }
    expect(idle).toBe(2400);
    idle = advanceIdle(idle, false, 100);
    expect(idle).toBe(2500);
    expect(isSleepy(idle)).toBe(true);
    // Holds at the cap no matter how long the player stands still.
    expect(advanceIdle(idle, false, 100)).toBe(2500);
    expect(advanceIdle(2499, false, 5000)).toBe(2500);
  });

  it('resets instantly on any movement/jump input (even after being sleepy)', () => {
    expect(advanceIdle(2500, true, 16)).toBe(0);
    expect(advanceIdle(1200, true, 100)).toBe(0);
    expect(advanceIdle(0, true, 100)).toBe(0);
    let idle = advanceIdle(advanceIdle(0, false, 1000), true, 100);
    expect(idle).toBe(0);
    expect(isSleepy(idle)).toBe(false);
    // 2500 ms of continuous attack-only frames (activeInput false) still sleeps.
    for (let t = 0; t < 25; t += 1) idle = advanceIdle(idle, false, 100);
    expect(isSleepy(idle)).toBe(true);
  });

  it('never goes negative or exceeds the limit on bad inputs', () => {
    expect(advanceIdle(-500, false, 100)).toBe(100);
    expect(advanceIdle(0, false, -100)).toBe(0);
    expect(advanceIdle(0, false, Number.NaN)).toBe(0);
    expect(advanceIdle(Number.NaN, false, 100)).toBe(100);
    expect(advanceIdle(200, false, 100, -50)).toBe(0);
    expect(advanceIdle(200, false, 100, 0)).toBe(0);
    expect(advanceIdle(9999, false, 100)).toBe(SLEEPY_IDLE_MS);
    expect(isSleepy(2499)).toBe(false);
    expect(isSleepy(2500)).toBe(true);
    expect(isSleepy(Number.NaN)).toBe(false);
  });
});

describe('weapon reach for all six heroes', () => {
  it('melee weapons (sword, glove, hammer, racket) reach a Boo at aim height and ground enemies one-sided; ranged weapons spawn in front', () => {
    const feetY = GROUND_TOP;
    const body = { x: 500 - PLAYER.bodyW / 2, y: feetY - PLAYER.bodyH, w: PLAYER.bodyW, h: PLAYER.bodyH };
    const aim = booAimPoint(500 + 70, feetY);
    const booRect = { x: aim.x - ENEMY_MOTION.boo.bodyW / 2, y: aim.y - ENEMY_MOTION.boo.bodyH / 2, w: ENEMY_MOTION.boo.bodyW, h: ENEMY_MOTION.boo.bodyH };
    for (const hero of ['mario', 'luigi', 'daisy', 'waluigi'] as const) {
      const reach = WEAPONS[hero].reach;
      expect(WEAPONS[hero].kind).toBe('melee');
      expect(rectsOverlap(attackBox(body, 1, reach), booRect)).toBe(true);
      expect(rectsOverlap(attackBox(body, -1, reach), booRect)).toBe(false);
    }
    // Daisy's longer reach connects where the glove falls just short (x = 500 + 100).
    const farEnemy = { x: 500 + 100, y: feetY - 46, w: 40, h: 46 };
    expect(rectsOverlap(attackBox(body, 1, WEAPONS.daisy.reach), farEnemy)).toBe(true);
    expect(rectsOverlap(attackBox(body, 1, WEAPONS.luigi.reach), farEnemy)).toBe(false);
    // Waluigi's racket is the longest melee poke: it reaches an enemy 118 px ahead that even the hammer misses,
    // but still one-sided (never behind him).
    const racketFar = { x: 500 + 120, y: feetY - 46, w: 40, h: 46 };
    expect(rectsOverlap(attackBox(body, 1, WEAPONS.waluigi.reach), racketFar)).toBe(true);
    expect(rectsOverlap(attackBox(body, -1, WEAPONS.waluigi.reach), racketFar)).toBe(false);
    expect(rectsOverlap(attackBox(body, 1, WEAPONS.daisy.reach), racketFar)).toBe(false);
    expect(rectsOverlap(attackBox(body, 1, WEAPONS.mario.reach), racketFar)).toBe(false);
    // Bowser's Fire Flower is a projectile weapon too: chest-height fireball in front, no melee hitbox.
    expect(WEAPONS.bowser.kind).toBe('projectile');
    const fire = spawnProjectile(body, 1, WEAPONS.bowser.projectile!);
    expect(fire.x).toBe(500 + WEAPONS.bowser.projectile!.spawnOffsetX);
    expect(fire.y).toBe(feetY - WEAPONS.bowser.projectile!.spawnOffsetY);
    expect(rectsOverlap(attackBox(body, 1, WEAPONS.waluigi.reach), booRect)).toBe(true);
    // Peach's wand is a projectile weapon: no melee hitbox, spawns a heart at chest height in front.
    expect(WEAPONS.peach.kind).toBe('projectile');
    const heart = spawnProjectile(body, 1, WEAPONS.peach.projectile!);
    expect(heart.x).toBe(500 + WEAPONS.peach.projectile!.spawnOffsetX);
    expect(heart.y).toBe(feetY - WEAPONS.peach.projectile!.spawnOffsetY);
    expect(heart.y).toBeLessThan(feetY - PLAYER.bodyH / 2 + 30); // around chest/torso height
  });

  it('caps projectile age at its lifetime and expires a projectile that leaves on the very next step', () => {
    const spec = WEAPONS.peach.projectile!;
    const p = { x: 600, y: 558, vx: spec.speed, vy: 0, ageMs: spec.lifetimeMs - 10 };
    const last = advanceProjectile(p, 20, spec);
    expect(last.ageMs).toBe(spec.lifetimeMs);
    expect(last.expired).toBe(true);
    const offLeft = advanceProjectile({ x: 700, y: 558, vx: -spec.speed, vy: 0, ageMs: 0 }, 5000, spec);
    expect(offLeft.expired).toBe(true);
    expect(offLeft.ageMs).toBe(spec.lifetimeMs);
    expect(offLeft.x).toBeLessThan(0);
  });

  it('defines active input as net horizontal movement or jump; opposite directions cancel out', () => {
    const input = (left: boolean, right: boolean, jump: boolean) => ({ left, right, jump });
    // Single direction or jump counts as activity.
    expect(hasActiveInput(input(true, false, false))).toBe(true);
    expect(hasActiveInput(input(false, true, false))).toBe(true);
    expect(hasActiveInput(input(false, false, true))).toBe(true);
    expect(hasActiveInput(input(true, false, true))).toBe(true);
    // Holding both opposite directions cancels out: standing still is NOT activity (unless jumping).
    expect(hasActiveInput(input(true, true, false))).toBe(false);
    expect(hasActiveInput(input(true, true, true))).toBe(true);
    // No input (attack-only or idle) is not activity.
    expect(hasActiveInput(input(false, false, false))).toBe(false);
    // Attack is ignored even when present on the full SideInput object.
    const full = (left: boolean, right: boolean, jump: boolean, attack: boolean): SideInput => ({ left, right, jump, attack });
    expect(hasActiveInput(full(true, true, false, true))).toBe(false);
    expect(hasActiveInput(full(false, false, false, true))).toBe(false);
    expect(hasActiveInput(full(false, true, false, true))).toBe(true);
  });

  it('does not let the A+D / left+right stationary exploit reset the idle timer', () => {
    const full = (left: boolean, right: boolean, jump: boolean, attack: boolean): SideInput => ({ left, right, jump, attack });
    // Holding both directions plus attack: activeInput stays false, so the timer reaches 2500 and caps.
    let idle = 0;
    for (let i = 0; i < 25; i += 1) {
      const held: SideInput = { left: true, right: true, jump: false, attack: true };
      idle = advanceIdle(idle, hasActiveInput(held), 100);
      if (i < 24) expect(isSleepy(idle)).toBe(false);
    }
    expect(idle).toBe(SLEEPY_IDLE_MS);
    expect(isSleepy(idle)).toBe(true);
    // Pressing one direction (or jump) immediately wakes and resets the timer.
    expect(advanceIdle(idle, hasActiveInput(full(false, true, false, true)), 100)).toBe(0);
    expect(advanceIdle(idle, hasActiveInput(full(true, true, true, true)), 100)).toBe(0);
  });

  it('keeps the intro grace constant aligned with the banner and sleep onset', () => {
    // Banner finishes at 1500 ms; a player who never touches movement/jump sleeps at 1500 + 2500 = 4000 ms.
    expect(INTRO_BANNER_MS).toBe(1500);
    expect(INTRO_BANNER_MS + SLEEPY_IDLE_MS).toBe(4000);
    expect(INTRO_BANNER_MS).toBeGreaterThan(SLEEPY_HINT_MS);
    expect(INTRO_BANNER_MS).toBeLessThan(SLEEPY_IDLE_MS);
  });

  it('supports a custom idle limit and keeps advancing from the cap only when reset', () => {
    expect(advanceIdle(0, false, 100, 500)).toBe(100);
    expect(advanceIdle(450, false, 100, 500)).toBe(500);
    expect(isSleepy(500, 500)).toBe(true);
    expect(isSleepy(499, 500)).toBe(false);
    expect(advanceIdle(500, true, 100, 500)).toBe(0);
    expect(advanceIdle(500, false, 100, 500)).toBe(500);
  });
});

// ---------------------------------------------------------------- seasons

describe('season resolution', () => {
  it('keeps a fixed season no matter what rand returns', () => {
    const rands = [() => 0, () => 0.25, () => 0.5, () => 0.75, () => 0.999999, () => Number.NaN];
    for (const season of SEASONS) {
      for (const rand of rands) expect(resolveSeason(season, rand)).toBe(season);
    }
  });

  it('resolves random uniformly over the four seasons (fresh each call)', () => {
    expect(resolveSeason('random', () => 0)).toBe('spring');
    expect(resolveSeason('random', () => 0.2499)).toBe('spring');
    expect(resolveSeason('random', () => 0.25)).toBe('summer');
    expect(resolveSeason('random', () => 0.5)).toBe('autumn');
    expect(resolveSeason('random', () => 0.75)).toBe('winter');
    expect(resolveSeason('random', () => 0.999999)).toBe('winter');
    // out-of-range / NaN rand is safe and never returns undefined
    for (const value of [-1, 1, 42, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(SEASONS).toContain(resolveSeason('random', () => value));
    }
    const counts: Record<SeasonId, number> = { spring: 0, summer: 0, autumn: 0, winter: 0 };
    const N = 4000;
    for (let i = 0; i < N; i += 1) counts[resolveSeason('random', () => (i + 0.5) / N)] += 1;
    for (const season of SEASONS) expect(counts[season]).toBe(N / 4);
  });

  it('resolves all four seasons from a realistic random sequence without bias to one value', () => {
    let seed = 1234567;
    const rand = (): number => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    };
    const pick = (setting: SeasonSetting): SeasonId => resolveSeason(setting, rand);
    const seen = new Set<SeasonId>();
    for (let i = 0; i < 40; i += 1) seen.add(pick('random'));
    expect(seen.size).toBe(4);
    expect(pick('winter')).toBe('winter');
    expect(pick('spring')).toBe('spring');
  });

  it('describes every season with a unique weather name, intro line and stage chip', () => {
    const layout = getLayout('twin-towers');
    const labels = new Set<string>();
    const weathers = new Set<string>();
    for (const season of SEASONS) {
      const info = SEASON_INFO[season];
      expect(info.id).toBe(season);
      expect(info.label).toBe(season.toUpperCase());
      labels.add(info.label);
      weathers.add(info.weather);
      const intro = roundIntro(season, layout);
      expect(intro.weatherLine).toBe(`${info.label} · ${info.weather}`);
      expect(intro.layoutLine).toBe('TWIN TOWERS');
      expect(stageChipLabel(season, layout)).toBe(`${info.label} · TWIN TOWERS`);
      expect(info.sky).toMatch(/^#[0-9a-f]{6}$/i);
    }
    expect(labels.size).toBe(4);
    expect(weathers.size).toBe(4);
    expect(SEASON_INFO.autumn.weather).toBe('FALLING LEAVES');
    expect(SEASON_INFO.winter.weather).toBe('SNOWFALL');
  });
});

// ---------------------------------------------------------------- layouts

describe('arena layouts', () => {
  it('offers at least four distinct handcrafted layouts with 3-4 platforms each', () => {
    expect(LAYOUTS.length).toBeGreaterThanOrEqual(4);
    expect(new Set(LAYOUTS.map((l) => l.id)).size).toBe(LAYOUTS.length);
    expect(new Set(LAYOUTS.map((l) => l.name)).size).toBe(LAYOUTS.length);
    for (const layout of LAYOUTS) {
      expect(layout.name.length).toBeGreaterThan(0);
      expect(layout.platforms.length).toBeGreaterThanOrEqual(3);
      expect(layout.platforms.length).toBeLessThanOrEqual(4);
      expect(getLayout(layout.id)).toBe(layout);
    }
    expect(LAYOUTS.map((l) => l.id)).toContain('twin-towers');
    expect(getLayout('twin-towers').platforms).toHaveLength(3);
  });

  it('gives every layout different geometry', () => {
    const signatures = LAYOUTS.map((layout) => layout.platforms.map((p) => `${p.x},${p.y},${p.w},${p.h}`).join('|'));
    expect(new Set(signatures).size).toBe(LAYOUTS.length);
  });

  it('keeps every layout in bounds, clear of the player spawns, and with non-overlapping platforms', () => {
    for (const layout of LAYOUTS) {
      for (const p of layout.platforms) {
        expect(p.x).toBeGreaterThanOrEqual(30);
        expect(p.x + p.w).toBeLessThanOrEqual(VIEW_W - 30);
        expect(p.y).toBeGreaterThanOrEqual(240);
        expect(p.y + p.h).toBeLessThan(GROUND_TOP - 60);
        expect(p.w).toBeGreaterThanOrEqual(180);
        expect(p.h).toBe(36);
        expect(['stone', 'brick']).toContain(p.kind);
        // never overlapping a standing player at either spawn
        for (const spawn of Object.values(SIDE_SPAWNS)) {
          const spawnBody = { x: spawn.x - PLAYER.bodyW / 2, y: spawn.y - PLAYER.bodyH, w: PLAYER.bodyW, h: PLAYER.bodyH };
          expect(rectsOverlap(p, spawnBody)).toBe(false);
        }
      }
      for (let i = 0; i < layout.platforms.length; i += 1) {
        for (let j = i + 1; j < layout.platforms.length; j += 1) {
          expect(platformsOverlap(layout.platforms[i]!, layout.platforms[j]!)).toBe(false);
        }
      }
    }
  });

  it('keeps every hop within the jump limits and makes every platform reachable from the ground', () => {
    expect(JUMP_HEIGHT).toBeGreaterThan(MAX_JUMP_RISE + 20);
    for (const layout of LAYOUTS) {
      const reachable = reachablePlatformIndices(layout);
      expect(reachable).toHaveLength(layout.platforms.length);
      // at least one platform can be reached straight from the ground
      expect(layout.platforms.some((p) => GROUND_TOP - p.y <= MAX_JUMP_RISE)).toBe(true);
      for (const p of layout.platforms) {
        expect(GROUND_TOP - p.y <= MAX_JUMP_RISE || layout.platforms.some((q) => q !== p && canJumpBetween(q, p))).toBe(true);
      }
      // a representative hop used by the graph is within both limits
      const [a, b] = layout.platforms;
      if (a && b && canJumpBetween(a, b)) {
        expect(a.y - b.y).toBeLessThanOrEqual(MAX_JUMP_RISE);
        expect(horizontalGap(a, b)).toBeLessThanOrEqual(MAX_JUMP_GAP);
      }
    }
    // jump feasibility matches the physics: a full jump can rise MAX_JUMP_RISE and still travel MAX_JUMP_GAP
    const riseTime = (v: number, g: number, h: number): number => (v + Math.sqrt(v * v - 2 * g * h)) / g;
    const t = riseTime(-PLAYER.jumpVelocity, 2100, MAX_JUMP_RISE);
    expect(PLAYER.speed * t).toBeGreaterThan(MAX_JUMP_GAP);
  });

  it('picks layouts uniformly at random and ignores bad rand values', () => {
    expect(pickLayout(() => 0).id).toBe(LAYOUTS[0]!.id);
    expect(pickLayout(() => 0.999999).id).toBe(LAYOUTS[LAYOUTS.length - 1]!.id);
    expect(LAYOUTS).toContain(pickLayout(() => Number.NaN));
    expect(LAYOUTS).toContain(pickLayout(() => -3));
    expect(LAYOUTS).toContain(pickLayout(() => 7));
    const counts = new Map<string, number>();
    const N = 5000;
    for (let i = 0; i < N; i += 1) {
      const id = pickLayout(() => (i + 0.5) / N).id;
      counts.set(id, (counts.get(id) ?? 0) + 1);
    }
    for (const layout of LAYOUTS) expect(counts.get(layout.id)).toBe(N / LAYOUTS.length);
  });

  it('finds the surface under any x for the chosen layout', () => {
    const twins = getLayout('twin-towers');
    expect(surfaceYAt(twins, 640)).toBe(380);
    expect(surfaceYAt(twins, 240)).toBe(480);
    expect(surfaceYAt(twins, 1040)).toBe(480);
    expect(surfaceYAt(twins, 60)).toBe(GROUND_TOP);
    expect(surfaceYAt(twins, 440)).toBe(GROUND_TOP);
    const stairs = getLayout('stairway');
    expect(surfaceYAt(stairs, 150)).toBe(480);
    expect(surfaceYAt(stairs, 420)).toBe(400);
    expect(surfaceYAt(stairs, 690)).toBe(325);
    expect(surfaceYAt(stairs, 990)).toBe(258);
    const bridge = getLayout('bridge-ledge');
    expect(surfaceYAt(bridge, 640)).toBe(490);
    expect(surfaceYAt(bridge, 180)).toBe(360);
    expect(surfaceYAt(bridge, 640, 0)).toBe(490);
    expect(surfaceYAt(bridge, 385, 0)).toBe(490); // edge belongs to the bridge at inset 0
    expect(surfaceYAt(bridge, 385, 14)).toBe(GROUND_TOP); // but not with the default edge margin
  });

  it('gives every layout enough ground/platform spawn surfaces with usable margins', () => {
    for (const layout of LAYOUTS) {
      const surfaces = spawnSurfaces(layout);
      expect(surfaces).toHaveLength(layout.platforms.length + 1);
      for (const s of surfaces) {
        expect(s.minX).toBeGreaterThanOrEqual(SPAWN.groundSpawnMargin);
        expect(s.maxX).toBeLessThanOrEqual(VIEW_W - SPAWN.groundSpawnMargin);
        expect(s.maxX - s.minX).toBeGreaterThanOrEqual(100);
      }
      const candidates = spawnCandidates(layout);
      const surfacesHit = new Set(candidates.map((c) => c.y));
      for (const s of surfaces) expect(surfacesHit.has(s.y)).toBe(true);
    }
  });

  it('offers plenty of air spawn points for Boo, none inside or hugging a platform', () => {
    for (const layout of LAYOUTS) {
      const air = airSpawnCandidates(layout);
      expect(air.length).toBeGreaterThanOrEqual(12);
      const halfW = ENEMY_MOTION.boo.bodyW / 2 + BOO.spawnPad;
      const halfH = ENEMY_MOTION.boo.bodyH / 2 + BOO.spawnPad;
      for (const point of air) {
        const box = { x: point.x - halfW, y: point.y - halfH, w: halfW * 2, h: halfH * 2 };
        for (const p of layout.platforms) expect(rectsOverlap(box, p)).toBe(false);
        expect(point.x).toBeGreaterThanOrEqual(BOO.minX);
        expect(point.x).toBeLessThanOrEqual(BOO.maxX);
        expect(point.y).toBeGreaterThanOrEqual(BOO.minY);
        expect(point.y).toBeLessThanOrEqual(BOO.maxY);
      }
    }
  });
});

// ---------------------------------------------------------------- spawning

describe('enemy spawning rules', () => {
  it('forces a Boo first after the opening turtle + shiitake pair, then rotates through all three', () => {
    expect(pickEnemyType(live(1, 1, 0), 'mushroom')).toBe('boo');
    expect(pickEnemyType(live(1, 1, 1), 'boo')).toBe('turtle');
    expect(pickEnemyType(live(2, 1, 1), 'turtle')).toBe('mushroom');
    expect(pickEnemyType(live(2, 2, 1), 'mushroom')).toBe('boo');
    // never more than two Boos
    expect(pickEnemyType(live(2, 2, 2), 'boo')).toBe('turtle');
    expect(pickEnemyType(live(0, 2, 2), 'turtle')).toBe('turtle');
    // when no Boo is alive it is forced back in
    expect(pickEnemyType(live(2, 2, 0), 'mushroom')).toBe('boo');
    expect(pickEnemyType(live(1, 1, 0), 'turtle')).toBe('boo');
    // with no history the rotation starts at turtle
    expect(pickEnemyType(ZERO, null)).toBe('turtle');
  });

  it('keeps rotating turtle/mushroom/Boo with the cap and never starves a type', () => {
    const counts = live(1, 1, 0);
    let last: EnemyType | null = 'mushroom';
    const sequence: EnemyType[] = [];
    const seen = new Set<EnemyType>();
    for (let i = 0; i < 6; i += 1) {
      const type = pickEnemyType(counts, last);
      counts[type] += 1;
      last = type;
      sequence.push(type);
      seen.add(type);
      expect(counts.boo).toBeLessThanOrEqual(SPAWN.maxBoos);
    }
    expect(sequence).toEqual(['boo', 'turtle', 'mushroom', 'boo', 'turtle', 'mushroom']);
    expect(counts).toEqual(live(3, 3, 2));
    expect(seen.size).toBe(3);
    // arena full: whichever type frees up first gets picked again in cycle order
    expect(pickEnemyType(live(3, 3, 2), 'mushroom')).toBe('turtle');
    expect(pickEnemyType(live(3, 0, 2), 'boo')).toBe('mushroom');
    expect(pickEnemyType(live(3, 3, 1), 'mushroom')).toBe('boo');
    expect(pickEnemyType(live(2, 3, 2), 'turtle')).toBe('mushroom');
    expect(pickEnemyType(live(0, 2, 2), 'mushroom')).toBe('turtle');
  });

  it('forces every missing type back in, in rotation order', () => {
    expect(pickEnemyType(live(0, 2, 1), 'boo')).toBe('turtle');
    expect(pickEnemyType(live(2, 0, 1), 'turtle')).toBe('mushroom');
    expect(pickEnemyType(live(0, 0, 1), 'boo')).toBe('turtle');
    expect(pickEnemyType(live(0, 0, 1), 'turtle')).toBe('mushroom');
    expect(pickEnemyType(live(0, 2, 2), 'turtle')).toBe('turtle');
    expect(pickEnemyType(live(2, 0, 2), 'turtle')).toBe('mushroom');
    // a live Bob-omb count never enters the base rotation, caps or missing-type forcing
    expect(pickEnemyType(live(1, 1, 0, 1), 'mushroom')).toBe('boo');
    expect(pickEnemyType(live(2, 2, 2, 1), 'boo')).toBe('turtle');
    expect(pickEnemyType(live(0, 0, 1, 1), 'boo')).toBe('turtle');
    // negative / NaN counts never break the picker
    expect(ENEMY_TYPES).toContain(pickEnemyType(live(Number.NaN, -1, 0), null));
    expect(ENEMY_TYPES).toContain(pickEnemyType(live(Number.NaN, -1, 0, Number.NaN), null));
  });

  it('keeps spawn cadence inside 1.7-2.3 s (same on every difficulty) with cap 6 and max 2 Boos', () => {
    expect(nextSpawnDelay(() => 0)).toBe(SPAWN.cadenceMinMs);
    expect(nextSpawnDelay(() => 0.999999)).toBe(SPAWN.cadenceMaxMs);
    expect(SPAWN.cadenceMinMs).toBe(1700);
    expect(SPAWN.cadenceMaxMs).toBe(2300);
    expect(SPAWN.cap).toBe(6);
    expect(SPAWN.maxBoos).toBe(2);
    expect(SPAWN.startCount).toBe(2);
    expect(SPAWN.startDelayMs + SPAWN.cadenceMaxMs).toBeLessThanOrEqual(3500);
    expect(nextSpawnDelay.toString()).not.toContain('difficulty');
  });

  it('rejects spawn points within 180 px of a player and near another enemy', () => {
    expect(spawnPointAllowed(100, GROUND_TOP, [279], [])).toBe(false); // 179 px
    expect(spawnPointAllowed(100, GROUND_TOP, [280], [])).toBe(true); // exactly 180 px
    expect(spawnPointAllowed(100, GROUND_TOP, [900, 100], [])).toBe(false);
    expect(spawnPointAllowed(100, GROUND_TOP, [900], [{ x: 150, y: GROUND_TOP }])).toBe(false);
    expect(spawnPointAllowed(100, GROUND_TOP, [900], [{ x: 150, y: 480 }])).toBe(true); // different surface
  });

  it('picks valid ground/platform points on every layout and returns null when nothing is valid', () => {
    const playerXs = [SIDE_SPAWNS.left.x, SIDE_SPAWNS.right.x];
    for (const layout of LAYOUTS) {
      let sawGround = false;
      let sawPlatform = false;
      for (let i = 0; i < 80; i += 1) {
        const point = pickSpawnPoint(layout, playerXs, [], () => (i + 0.5) / 80);
        expect(point).not.toBeNull();
        if (!point) continue;
        for (const px of playerXs) expect(Math.abs(px - point.x)).toBeGreaterThanOrEqual(180);
        if (point.y === GROUND_TOP) sawGround = true;
        else sawPlatform = true;
        const onSurface =
          point.y === GROUND_TOP || layout.platforms.some((p) => p.y === point.y && point.x >= p.x && point.x <= p.x + p.w);
        expect(onSurface).toBe(true);
      }
      expect(sawGround).toBe(true);
      expect(sawPlatform).toBe(true);
      expect(pickSpawnPoint(layout, Array.from({ length: 40 }, (_, i) => i * 30), [])).toBeNull();
    }
  });

  it('picks Boo air spawn points away from players and other enemies, and null when every air point is blocked', () => {
    const playerXs = [SIDE_SPAWNS.left.x, SIDE_SPAWNS.right.x];
    for (const layout of LAYOUTS) {
      for (let i = 0; i < 40; i += 1) {
        const point = pickAirSpawnPoint(layout, playerXs, [], () => (i + 0.5) / 40);
        expect(point).not.toBeNull();
        if (!point) continue;
        for (const px of playerXs) expect(Math.abs(px - point.x)).toBeGreaterThanOrEqual(SPAWN.minPlayerDist);
        // no ground enemy sits right on top of the chosen air point
        expect(spawnPointAllowed(point.x, point.y, [], [{ x: point.x + 50, y: point.y + 20 }])).toBe(false);
        expect(spawnPointAllowed(point.x, point.y, [], [{ x: point.x + 150, y: point.y }])).toBe(true);
      }
      // a wall of players across every column blocks every air point
      expect(pickAirSpawnPoint(layout, Array.from({ length: 100 }, (_, i) => i * 13), [])).toBeNull();
    }
  });
});

// ---------------------------------------------------------------- rare Bob-omb spawning

describe('rare Bob-omb spawning', () => {
  const ready = { elapsedMs: 8000, bobombAlive: false, sinceBobombLeftMs: Infinity };
  const never = (): number => {
    throw new Error('rand must not be called');
  };

  it('is eligible only after 7 s, when none is alive and 12 s passed since the previous one left', () => {
    expect(bobombSpawnEligible({ elapsedMs: 0, bobombAlive: false, sinceBobombLeftMs: Infinity })).toBe(false);
    expect(bobombSpawnEligible({ elapsedMs: 6999, bobombAlive: false, sinceBobombLeftMs: Infinity })).toBe(false);
    expect(bobombSpawnEligible({ elapsedMs: 7000, bobombAlive: false, sinceBobombLeftMs: Infinity })).toBe(true);
    expect(bobombSpawnEligible({ elapsedMs: 7000, bobombAlive: true, sinceBobombLeftMs: Infinity })).toBe(false);
    expect(bobombSpawnEligible({ elapsedMs: 20000, bobombAlive: false, sinceBobombLeftMs: 11999 })).toBe(false);
    expect(bobombSpawnEligible({ elapsedMs: 20000, bobombAlive: false, sinceBobombLeftMs: 12000 })).toBe(true);
    expect(bobombSpawnEligible({ elapsedMs: 20000, bobombAlive: true, sinceBobombLeftMs: 50000 })).toBe(false);
    expect(bobombSpawnEligible({ elapsedMs: Number.NaN, bobombAlive: false, sinceBobombLeftMs: Infinity })).toBe(false);
    expect(bobombSpawnEligible({ elapsedMs: 9000, bobombAlive: false, sinceBobombLeftMs: Number.NaN })).toBe(false);
    expect(bobombSpawnEligible({ elapsedMs: 9000, bobombAlive: false, sinceBobombLeftMs: -5 })).toBe(false);
  });

  it('rolls a Bob-omb with chance 0.12 (strictly below), then falls back to the normal rotation', () => {
    // Eligible: rolls below 0.12 spawn a Bob-omb...
    expect(pickSpawnType(live(1, 1, 1), 'boo', () => 0, ready)).toBe('bobomb');
    expect(pickSpawnType(live(1, 1, 1), 'boo', () => 0.119999, ready)).toBe('bobomb');
    // ...while 0.12 exactly and anything above falls through to the base rotation (Boo missing -> forced Boo).
    expect(pickSpawnType(live(1, 1, 1), 'boo', () => 0.12, ready)).toBe('turtle');
    expect(pickSpawnType(live(1, 1, 1), 'boo', () => 0.5, ready)).toBe('turtle');
    expect(pickSpawnType(live(1, 1, 1), 'boo', () => 0.999999, ready)).toBe('turtle');
    expect(pickSpawnType(live(1, 1, 0), 'mushroom', () => 0.5, ready)).toBe('boo');
    expect(pickSpawnType(live(2, 2, 1), 'mushroom', () => 0.5, ready)).toBe('boo');
    expect(pickSpawnType(live(2, 2, 2), 'boo', () => 0.5, ready)).toBe('turtle');
    expect(pickSpawnType(live(2, 0, 2), 'turtle', () => 0.5, ready)).toBe('mushroom');
    // Non-finite rolls safely fall back to the base rotation.
    expect(pickSpawnType(live(1, 1, 0), 'mushroom', () => Number.NaN, ready)).toBe('boo');
    expect(pickSpawnType(live(1, 1, 0), 'mushroom', () => Infinity, ready)).toBe('boo');
    // The base rotation after a Bob-omb continues from the last base type (scene does not update `last`).
    expect(pickSpawnType(live(1, 1, 1, 0), 'mushroom', () => 0.9, ready)).toBe('boo');
    expect(pickSpawnType(live(1, 1, 1, 0), 'boo', () => 0.9, ready)).toBe('turtle');
  });

  it('never rolls (and never consumes RNG) while ineligible or while a Bob-omb is alive', () => {
    // Before 7 s: the opening waves can never contain a Bob-omb, even with the luckiest roll.
    for (const elapsedMs of [0, 900, 2500, 6999]) {
      for (let r = 0; r < 1; r += 0.05) {
        const type = pickSpawnType(live(1, 1, 0), 'mushroom', () => r, { elapsedMs, bobombAlive: false, sinceBobombLeftMs: Infinity });
        expect(type).not.toBe('bobomb');
        expect(type).toBe('boo');
      }
      expect(pickSpawnType(live(1, 1, 0), 'mushroom', never, { elapsedMs, bobombAlive: false, sinceBobombLeftMs: Infinity })).toBe('boo');
    }
    // Inside the 12 s respawn gap: no roll.
    expect(pickSpawnType(live(1, 1, 1), 'boo', never, { elapsedMs: 20000, bobombAlive: false, sinceBobombLeftMs: 11999 })).toBe('turtle');
    // Cap: one alive (state flag or live count) blocks the roll entirely.
    expect(pickSpawnType(live(1, 1, 1, 1), 'boo', never, ready)).toBe('turtle');
    expect(pickSpawnType(live(1, 1, 1, 1), 'boo', never, { ...ready, bobombAlive: true })).toBe('turtle');
    expect(pickSpawnType(live(1, 1, 1, 2), 'boo', never, { ...ready, elapsedMs: 999999 })).toBe('turtle');
    // Boo cap 2 stays intact on fallback.
    expect(pickSpawnType(live(3, 3, 2), 'mushroom', () => 0.5, ready)).toBe('turtle');
    expect(pickSpawnType(live(3, 3, 2), 'mushroom', () => 0.01, ready)).toBe('bobomb');
    // One eligible attempt consumes exactly one roll; ineligible attempts consume none.
    let rolls = 0;
    pickSpawnType(live(2, 2, 2), 'boo', () => { rolls += 1; return 0.5; }, ready);
    expect(rolls).toBe(1);
    rolls = 0;
    pickSpawnType(live(2, 2, 2), 'boo', () => { rolls += 1; return 0.5; }, { ...ready, elapsedMs: 6999 });
    expect(rolls).toBe(0);
  });

  it('rolls Bob-ombs at ~12% across many eligible attempts (seeded) and 0% while ineligible', () => {
    const rng = seededRng(20261227);
    const attempts = 20000;
    let bobombs = 0;
    for (let i = 0; i < attempts; i += 1) {
      if (pickSpawnType(live(1, 1, 1), 'boo', rng, ready) === 'bobomb') bobombs += 1;
    }
    const rate = bobombs / attempts;
    expect(rate).toBeGreaterThan(0.1);
    expect(rate).toBeLessThan(0.14);
    let early = 0;
    for (let i = 0; i < attempts; i += 1) {
      if (pickSpawnType(live(1, 1, 1), 'boo', rng, { ...ready, elapsedMs: 6999 }) === 'bobomb') early += 1;
    }
    expect(early).toBe(0);
  });

  it('rarely shows up over a simulated 120 s round: never before 7 s, one alive at a time, 12 s gap after it leaves', () => {
    const rng = seededRng(1337);
    const spawnTimes: number[] = [];
    let nextAttempt = SPAWN.startDelayMs;
    let lastLeft: number | null = null;
    let aliveUntil = -1;
    // Simulated cadence: an attempt every 2 s (inside the real 1.7-2.3 s range) for the first 120 s;
    // a natural Bob-omb lives 450 ms telegraph + 5000 ms fuse = 5450 ms, then counts as "left".
    while (nextAttempt < 120000) {
      const t = nextAttempt;
      if (aliveUntil >= 0 && t >= aliveUntil) {
        lastLeft = aliveUntil;
        aliveUntil = -1;
      }
      const alive = aliveUntil >= 0;
      const type = pickSpawnType(live(1, 1, 1, alive ? 1 : 0), 'boo', rng, {
        elapsedMs: t,
        bobombAlive: alive,
        sinceBobombLeftMs: lastLeft === null ? Infinity : t - lastLeft,
      });
      if (type === 'bobomb') {
        expect(alive).toBe(false);
        expect(t).toBeGreaterThanOrEqual(BOBOMB.minElapsedMs);
        if (lastLeft !== null) expect(t - lastLeft).toBeGreaterThanOrEqual(BOBOMB.respawnGapMs);
        spawnTimes.push(t);
        aliveUntil = t + SPAWN.telegraphMs + BOBOMB.fuseMs;
      }
      nextAttempt += 2000;
    }
    // Roughly 1-2 sightings in a 120 s round (never every wave).
    expect(spawnTimes.length).toBeGreaterThanOrEqual(1);
    expect(spawnTimes.length).toBeLessThanOrEqual(4);
    expect(spawnTimes[0]).toBeGreaterThanOrEqual(BOBOMB.minElapsedMs);
    for (let i = 1; i < spawnTimes.length; i += 1) {
      expect(spawnTimes[i]! - spawnTimes[i - 1]!).toBeGreaterThanOrEqual(BOBOMB.respawnGapMs + SPAWN.telegraphMs + BOBOMB.fuseMs);
    }
  });
});

// ---------------------------------------------------------------- input sides

describe('keyboard sides and hero assignment', () => {
  const marioLuigi = { leftHero: 'mario' as const, rightHero: 'luigi' as const };
  const luigiMario = { leftHero: 'luigi' as const, rightHero: 'mario' as const };
  it('maps left keys to A/D/W/F and right keys to arrows + Num 0, with no Ctrl or Slash binding', () => {
    expect(SIDE_KEY_CODES.left).toEqual({ left: ['KeyA'], right: ['KeyD'], jump: ['KeyW'], attack: ['KeyF'] });
    expect(SIDE_KEY_CODES.right).toEqual({
      left: ['ArrowLeft'],
      right: ['ArrowRight'],
      jump: ['ArrowUp'],
      attack: ['Numpad0'],
    });
    expect(GAMEPLAY_KEY_CODES).toEqual([
      'KeyA', 'KeyD', 'KeyW', 'KeyF', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'Numpad0',
    ]);
    for (const code of ['ControlLeft', 'ControlRight', 'Slash', 'KeyP', 'Escape']) {
      expect(GAMEPLAY_KEY_CODES).not.toContain(code);
    }
    expect(new Set(GAMEPLAY_KEY_CODES).size).toBe(GAMEPLAY_KEY_CODES.length);
    // Ctrl is no longer mapped; the numpad zero is the right-side attack.
    expect(SIDE_KEY_CODES.right.attack).toEqual(['Numpad0']);
    const ctrlOnly = heroInput(new Set(['ControlLeft', 'ControlRight']), marioLuigi);
    for (const hero of PLAYER_IDS) expect(ctrlOnly[hero].attack).toBe(false);
    // labels agree with the engine's lobby cards
    expect(SIDE_KEYS.left.attack).toBe('F');
    expect(SIDE_KEYS.right.attack).toBe('Num 0');
  });

  it('derives side actions from held physical codes (Numpad0 attacks right, nothing is exclusive)', () => {
    expect(heroTag('left')).toBe('P1');
    expect(heroTag('right')).toBe('P2');
    const none = new Set<string>();
    expect(heroInput(none, marioLuigi).mario).toEqual({ left: false, right: false, jump: false, attack: false });
    const leftOnly = new Set(['KeyA', 'KeyW', 'KeyF']);
    expect(heroInput(leftOnly, marioLuigi).mario).toEqual({ left: true, right: false, jump: true, attack: true });
    expect(heroInput(new Set(['KeyD']), marioLuigi).mario.right).toBe(true);
    const held = new Set(['ArrowLeft', 'ArrowUp', 'Numpad0']);
    expect(heroInput(held, marioLuigi).luigi).toEqual({ left: true, right: false, jump: true, attack: true });
    expect(heroInput(held, marioLuigi).mario).toEqual({ left: false, right: false, jump: false, attack: false });
    expect(heroInput(new Set(['ArrowRight', 'Numpad0']), marioLuigi).luigi.right).toBe(true);
    // Ctrl keys do nothing on either side.
    for (const ctrl of ['ControlLeft', 'ControlRight']) {
      const c = heroInput(new Set([ctrl, 'ArrowLeft']), marioLuigi);
      expect(c.luigi).toEqual({ left: true, right: false, jump: false, attack: false });
      expect(c.mario.attack).toBe(false);
    }
  });

  it('default config (Mario left, Luigi right): Mario gets WASD+F, Luigi gets arrows + Num 0', () => {
    expect(getSides(marioLuigi)).toEqual({ left: 'mario', right: 'luigi' });
    const held = new Set(['KeyA', 'KeyD', 'KeyW', 'KeyF', 'Numpad0', 'ArrowLeft']);
    const input = heroInput(held, marioLuigi);
    expect(input.mario).toEqual({ left: true, right: true, jump: true, attack: true });
    expect(input.luigi).toEqual({ left: true, right: false, jump: false, attack: true });
    expect(heroInput(new Set(['Numpad0']), marioLuigi).luigi.attack).toBe(true);
  });

  it('swapped config (Luigi left, Mario right): Luigi gets WASD+F (glove), Mario gets arrows + Num 0 (sword)', () => {
    expect(getSides(luigiMario)).toEqual({ left: 'luigi', right: 'mario' });
    const f = heroInput(new Set(['KeyF']), luigiMario);
    expect(f.luigi.attack).toBe(true);
    expect(f.mario.attack).toBe(false);
    const c = heroInput(new Set(['Numpad0']), luigiMario);
    expect(c.mario.attack).toBe(true);
    expect(c.luigi.attack).toBe(false);
    const arrows = heroInput(new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'Numpad0']), luigiMario);
    expect(arrows.mario).toEqual({ left: true, right: true, jump: true, attack: true });
    expect(arrows.luigi).toEqual({ left: false, right: false, jump: false, attack: false });
    const wasd = heroInput(new Set(['KeyA', 'KeyD', 'KeyW', 'KeyF']), luigiMario);
    expect(wasd.luigi).toEqual({ left: true, right: true, jump: true, attack: true });
    expect(wasd.mario).toEqual({ left: false, right: false, jump: false, attack: false });
  });

  it('drives Peach and Daisy by side for both hero orders and leaves inactive heroes idle', () => {
    const peachDaisy = { leftHero: 'peach' as const, rightHero: 'daisy' as const };
    const daisyPeach = { leftHero: 'daisy' as const, rightHero: 'peach' as const };
    const leftKeys = new Set(['KeyA', 'KeyD', 'KeyW', 'KeyF']);
    const rightKeys = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'Numpad0']);
    const pdLeft = heroInput(leftKeys, peachDaisy);
    expect(pdLeft.peach).toEqual({ left: true, right: true, jump: true, attack: true });
    expect(pdLeft.daisy).toEqual({ left: false, right: false, jump: false, attack: false });
    expect(pdLeft.mario).toEqual({ left: false, right: false, jump: false, attack: false });
    expect(pdLeft.luigi).toEqual({ left: false, right: false, jump: false, attack: false });
    const pdRight = heroInput(rightKeys, peachDaisy);
    expect(pdRight.daisy).toEqual({ left: true, right: true, jump: true, attack: true });
    expect(pdRight.peach).toEqual({ left: false, right: false, jump: false, attack: false });
    // Swapped: Daisy takes F on the left, Peach takes Num 0 on the right.
    expect(heroInput(new Set(['KeyF']), daisyPeach).daisy.attack).toBe(true);
    expect(heroInput(new Set(['KeyF']), daisyPeach).peach.attack).toBe(false);
    expect(heroInput(new Set(['Numpad0']), daisyPeach).peach.attack).toBe(true);
    expect(heroInput(new Set(['Numpad0']), daisyPeach).daisy.attack).toBe(false);
    // All 12 rosters: left keys only touch the left hero, right keys only the right hero.
    for (const left of PLAYER_IDS) {
      for (const right of PLAYER_IDS) {
        if (left === right) continue;
        const roster = { leftHero: left, rightHero: right };
        const l = heroInput(leftKeys, roster);
        const r = heroInput(rightKeys, roster);
        for (const hero of PLAYER_IDS) {
          const isLeft = hero === left;
          const isRight = hero === right;
          expect(l[hero]).toEqual({ left: isLeft, right: isLeft, jump: isLeft, attack: isLeft });
          expect(r[hero]).toEqual({ left: isRight, right: isRight, jump: isRight, attack: isRight });
        }
        expect(getActiveHeroes(roster)).toEqual([left, right]);
      }
    }
  });

  it('lets P1 keep moving/jumping/attacking while P2 holds Num 0', () => {
    const held = new Set(['Numpad0', 'KeyA', 'KeyD', 'KeyW', 'KeyF']);
    const input = heroInput(held, marioLuigi);
    expect(input.luigi.attack).toBe(true);
    expect(input.mario).toEqual({ left: true, right: true, jump: true, attack: true });
    // releasing Num 0 stops only the right-side attack
    held.delete('Numpad0');
    expect(heroInput(held, marioLuigi).luigi.attack).toBe(false);
    expect(heroInput(held, marioLuigi).mario.attack).toBe(true);
    // holding a Ctrl key alongside WASD never fires P2's attack
    const ctrlHeld = new Set(['ControlLeft', 'ControlRight', 'KeyA', 'KeyD', 'KeyW', 'KeyF']);
    expect(heroInput(ctrlHeld, marioLuigi).luigi.attack).toBe(false);
    expect(heroInput(ctrlHeld, marioLuigi).mario).toEqual({ left: true, right: true, jump: true, attack: true });
  });
});

// ---------------------------------------------------------------- clock & HUD

describe('round clock and HUD helpers', () => {
  it('clamps negative or invalid values to zero', () => {
    expect(clampTimeLeft(1500)).toBe(1500);
    expect(clampTimeLeft(-20)).toBe(0);
    expect(clampTimeLeft(Number.NaN)).toBe(0);
    expect(clampTimeLeft(Number.POSITIVE_INFINITY)).toBe(0);
  });

  it('counts down and clamps at zero', () => {
    expect(advanceClock(60_000, 16)).toBe(59_984);
    expect(advanceClock(500, 600)).toBe(0);
    expect(advanceClock(500, 500)).toBe(0);
    expect(advanceClock(1000, -100)).toBe(1000);
    expect(advanceClock(1000, Number.NaN)).toBe(1000);
    expect(advanceClock(0, 16)).toBe(0);
  });

  it('formats seconds by rounding up and flags the final ten seconds', () => {
    expect(secondsLeftRoundedUp(120_000)).toBe(120);
    expect(secondsLeftRoundedUp(60_000)).toBe(60);
    expect(secondsLeftRoundedUp(59_984)).toBe(60);
    expect(secondsLeftRoundedUp(59_001)).toBe(60);
    expect(secondsLeftRoundedUp(1)).toBe(1);
    expect(secondsLeftRoundedUp(0)).toBe(0);
    expect(isFinalTenSeconds(10_000)).toBe(true);
    expect(isFinalTenSeconds(10_001)).toBe(false);
    expect(isFinalTenSeconds(0)).toBe(false);
    expect(isFinalTenSeconds(-5)).toBe(false);
  });

  it('builds the initial 6-key HUD state: active heroes full, inactive heroes zeroed', () => {
    for (const durationSec of [60, 120, 300] as const) {
      const hud = initialHud(durationSec, { leftHero: 'mario', rightHero: 'luigi' });
      expect(hud).toEqual({
        timeLeftMs: durationSec * 1000,
        score: { mario: 0, luigi: 0, peach: 0, daisy: 0, bowser: 0, waluigi: 0 },
        hp: { mario: 5, luigi: 5, peach: 0, daisy: 0, bowser: 0, waluigi: 0 },
        maxHp: { mario: 5, luigi: 5, peach: 0, daisy: 0, bowser: 0, waluigi: 0 },
      });
    }
    const pd = initialHud(60, { leftHero: 'peach', rightHero: 'daisy' });
    expect(pd.hp).toEqual({ mario: 0, luigi: 0, peach: 5, daisy: 5, bowser: 0, waluigi: 0 });
    expect(pd.maxHp).toEqual({ mario: 0, luigi: 0, peach: 5, daisy: 5, bowser: 0, waluigi: 0 });
    expect(pd.score).toEqual({ mario: 0, luigi: 0, peach: 0, daisy: 0, bowser: 0, waluigi: 0 });
    expect(heroMap(3)).toEqual({ mario: 3, luigi: 3, peach: 3, daisy: 3, bowser: 3, waluigi: 3 });
    const bw = initialHud(60, { leftHero: 'bowser', rightHero: 'waluigi' });
    expect(bw.hp).toEqual({ mario: 0, luigi: 0, peach: 0, daisy: 0, bowser: 5, waluigi: 5 });
    expect(bw.maxHp).toEqual({ mario: 0, luigi: 0, peach: 0, daisy: 0, bowser: 5, waluigi: 5 });
    expect(Object.keys(pd.hp).sort()).toEqual([...PLAYER_IDS].sort());
  });

  it('keeps only the two active heroes at full HP for every one of the 30 rosters', () => {
    for (const left of PLAYER_IDS) {
      for (const right of PLAYER_IDS) {
        if (left === right) continue;
        const hud = initialHud(120, { leftHero: left, rightHero: right });
        for (const id of PLAYER_IDS) {
          const active = id === left || id === right;
          expect(hud.hp[id]).toBe(active ? PLAYER.maxHp : 0);
          expect(hud.maxHp[id]).toBe(active ? PLAYER.maxHp : 0);
          expect(hud.score[id]).toBe(0);
        }
        expect(Object.keys(hud.score)).toHaveLength(6);
        expect(Object.keys(hud.hp)).toHaveLength(6);
        expect(Object.keys(hud.maxHp)).toHaveLength(6);
      }
    }
  });

  it('keeps the arena view 16:9 and puts the two side spawns apart on the ground', () => {
    expect(VIEW_W).toBe(1280);
    expect(VIEW_H).toBe(720);
    expect(VIEW_W / VIEW_H).toBeCloseTo(16 / 9);
    expect(GROUND_TOP).toBe(620);
    expect(SIDE_SPAWNS.left).toEqual({ x: 220, y: GROUND_TOP });
    expect(SIDE_SPAWNS.right).toEqual({ x: 1060, y: GROUND_TOP });
    expect(SIDE_SPAWNS.left.x).toBeLessThan(VIEW_W / 2);
    expect(SIDE_SPAWNS.right.x).toBeGreaterThan(VIEW_W / 2);
    expect(SIDE_SPAWNS.right.x - SIDE_SPAWNS.left.x).toBeGreaterThanOrEqual(SPAWN.minPlayerDist * 3);
  });

  it('spawns/respawns each active hero on its keyboard side for every roster (x=220 left, x=1060 right)', () => {
    for (const leftHero of PLAYER_IDS) {
      for (const rightHero of PLAYER_IDS) {
        if (leftHero === rightHero) continue;
        const roster = { leftHero, rightHero };
        for (const id of getActiveHeroes(roster)) {
          const expectLeft = id === leftHero;
          expect(playerSpawn(leftHero, id)).toEqual(expectLeft ? SIDE_SPAWNS.left : SIDE_SPAWNS.right);
          expect(spawnXForHero(leftHero, id)).toBe(expectLeft ? 220 : 1060);
        }
      }
    }
    expect(playerSpawn('mario', 'mario')).toEqual(SIDE_SPAWNS.left);
    expect(playerSpawn('mario', 'luigi')).toEqual(SIDE_SPAWNS.right);
    expect(playerSpawn('luigi', 'luigi')).toEqual(SIDE_SPAWNS.left);
    expect(playerSpawn('luigi', 'mario')).toEqual(SIDE_SPAWNS.right);
    // Default roster: Mario left, Luigi right. Peach/Daisy swap sides purely by roster, not by hero.
    expect(playerSpawn('peach', 'peach')).toEqual(SIDE_SPAWNS.left);
    expect(playerSpawn('peach', 'daisy')).toEqual(SIDE_SPAWNS.right);
    expect(playerSpawn('daisy', 'daisy')).toEqual(SIDE_SPAWNS.left);
    expect(playerSpawn('daisy', 'peach')).toEqual(SIDE_SPAWNS.right);
    expect(playerSpawn('mario', 'peach')).toEqual(SIDE_SPAWNS.right);
    expect(playerSpawn('peach', 'mario')).toEqual(SIDE_SPAWNS.right);
    // New heroes follow the same keyboard-side spawn rule, including swapped rosters.
    expect(playerSpawn('bowser', 'waluigi')).toEqual(SIDE_SPAWNS.right);
    expect(playerSpawn('waluigi', 'bowser')).toEqual(SIDE_SPAWNS.right);
    expect(playerSpawn('waluigi', 'waluigi')).toEqual(SIDE_SPAWNS.left);
    expect(playerSpawn('waluigi', 'peach')).toEqual(SIDE_SPAWNS.right);
    expect(playerSpawn('bowser', 'luigi')).toEqual(SIDE_SPAWNS.right);
    expect(playerSpawn('luigi', 'bowser')).toEqual(SIDE_SPAWNS.right);
  });
});

describe('held weapons and facing cue', () => {
  const restInput = { attackPhase: null, timeMs: 0, speed: 0, grounded: true, vy: 0, sleepy: false };

  it('mounts a weapon for all six heroes with attack animation covering the hitbox window', () => {
    for (const id of PLAYER_IDS) {
      const spec = HELD_WEAPONS[id];
      expect(spec.attackAnimMs).toBeGreaterThanOrEqual(WEAPONS[id].activeMs);
      expect(spec.attackAnimMs).toBeGreaterThan(0);
      expect(spec.restScale).toBeGreaterThan(0);
      expect(Number.isFinite(spec.restGripX + spec.restGripY + spec.restAngleDeg + spec.sleepyDroopDeg + spec.swayDeg)).toBe(true);
    }
  });

  it('places the held weapon in front of the hero at rest, mirrored exactly when facing left', () => {
    for (const id of PLAYER_IDS) {
      const right = heldWeaponPose(id, 1, restInput);
      const left = heldWeaponPose(id, -1, restInput);
      expect(right.flipX).toBe(false);
      expect(left.flipX).toBe(true);
      expect(right.x).toBeGreaterThan(20); // clear in front of the 44 px body / torso letters
      expect(left.x).toBeCloseTo(-right.x, 9);
      expect(left.y).toBeCloseTo(right.y, 9);
      expect(left.angleDeg).toBeCloseTo(-right.angleDeg, 9);
      expect(left.scale).toBeCloseTo(right.scale, 9);
    }
  });

  it('mirrors every attack phase, sleepy, walk and air pose across facing', () => {
    const inputs = [
      { ...restInput, attackPhase: 0 },
      { ...restInput, attackPhase: 0.18 },
      { ...restInput, attackPhase: 0.55 },
      { ...restInput, attackPhase: 1 },
      { ...restInput, sleepy: true },
      { ...restInput, speed: 200, timeMs: 123 },
      { ...restInput, grounded: false, vy: -900 },
    ];
    for (const id of PLAYER_IDS) {
      for (const input of inputs) {
        const r = heldWeaponPose(id, 1, input);
        const l = heldWeaponPose(id, -1, input);
        expect(l.x).toBeCloseTo(-r.x, 9);
        expect(l.y).toBeCloseTo(r.y, 9);
        expect(l.angleDeg).toBeCloseTo(-r.angleDeg, 9);
        expect(l.flipX).toBe(true);
        expect(l.scale).toBeCloseTo(r.scale, 9);
      }
    }
  });

  it('swings/thrusts/casts/smashes forward during the attack and returns to the rest pose', () => {
    for (const id of PLAYER_IDS) {
      const rest = heldWeaponPose(id, 1, restInput);
      const start = heldWeaponPose(id, 1, { ...restInput, attackPhase: 0 });
      const strike = heldWeaponPose(id, 1, { ...restInput, attackPhase: 0.55 });
      const done = heldWeaponPose(id, 1, { ...restInput, attackPhase: 1 });
      expect(start.x).toBeCloseTo(rest.x, 6);
      expect(done.x).toBeCloseTo(start.x, 6);
      expect(done.y).toBeCloseTo(start.y, 6);
      expect(done.angleDeg).toBeCloseTo(start.angleDeg, 6);
      expect(done.scale).toBeCloseTo(start.scale, 9);
      // Strike reaches further forward and keeps the weapon clear of the ground line (feet y = 0).
      expect(strike.x).toBeGreaterThan(rest.x + 5);
      expect(strike.y - 20).toBeLessThan(0);
      // Out-of-range / non-finite phases clamp back to rest instead of producing NaN poses.
      expect(heldWeaponPose(id, 1, { ...restInput, attackPhase: -2 }).x).toBeCloseTo(start.x, 6);
      expect(heldWeaponPose(id, 1, { ...restInput, attackPhase: 5 }).x).toBeCloseTo(start.x, 6);
      expect(heldWeaponPose(id, 1, { ...restInput, attackPhase: Number.NaN }).x).toBeCloseTo(rest.x, 6);
      expect(heldWeaponPose(id, -1, { ...restInput, attackPhase: 5 }).x).toBeCloseTo(-start.x, 6);
    }
  });

  it('droops the weapon while sleepy and tilts it with walk sway and air velocity', () => {
    for (const id of PLAYER_IDS) {
      const rest = heldWeaponPose(id, 1, restInput);
      const sleepy = heldWeaponPose(id, 1, { ...restInput, sleepy: true });
      expect(sleepy.angleDeg).toBeGreaterThan(rest.angleDeg + 10);
      expect(sleepy.y).toBeGreaterThan(rest.y); // hand/weapon lowers, still above the feet
      expect(sleepy.y).toBeLessThan(0);
      const jumping = heldWeaponPose(id, 1, { ...restInput, grounded: false, vy: -900 });
      const falling = heldWeaponPose(id, 1, { ...restInput, grounded: false, vy: 900 });
      expect(jumping.angleDeg).toBeLessThan(rest.angleDeg);
      expect(falling.angleDeg).toBeGreaterThan(rest.angleDeg);
    }
    const a = heldWeaponPose('mario', 1, { ...restInput, speed: 275, timeMs: 40 });
    const b = heldWeaponPose('mario', 1, { ...restInput, speed: 275, timeMs: 127 });
    expect(a.angleDeg).not.toBeCloseTo(b.angleDeg, 3);
  });

  it("holds Bowser's Fire Flower and Waluigi's Racket at the front side with distinct attack keyframes", () => {
    for (const id of ['bowser', 'waluigi'] as const) {
      const rest = heldWeaponPose(id, 1, restInput);
      const windup = heldWeaponPose(id, 1, { ...restInput, attackPhase: 0.18 });
      const strike = heldWeaponPose(id, 1, { ...restInput, attackPhase: 0.55 });
      expect(rest.x).toBeGreaterThan(20);
      expect(rest.y).toBeLessThan(-40); // held up beside the torso, clear of the ground
      expect(windup.angleDeg).not.toBeCloseTo(rest.angleDeg, 2);
      expect(strike.angleDeg).not.toBeCloseTo(rest.angleDeg, 2);
      expect(strike.x).toBeGreaterThan(rest.x + 5);
      // Sleepy droop keeps each weapon visible above the feet.
      const sleepy = heldWeaponPose(id, 1, { ...restInput, sleepy: true });
      expect(sleepy.angleDeg).toBeGreaterThan(rest.angleDeg + 10);
      expect(sleepy.y).toBeLessThan(0);
      // Grip stays in the hand: weapon centre is reachable from the rest grip offset.
      const spec = HELD_WEAPONS[id];
      expect(Math.hypot(spec.gripFromCenterX, spec.gripFromCenterY)).toBeGreaterThan(0);
    }
    // Racket swings through a much wider arc than the Fire Flower pulse (whipping swing vs raised torch).
    const racketRest = heldWeaponPose('waluigi', 1, restInput).angleDeg;
    const racketStrike = heldWeaponPose('waluigi', 1, { ...restInput, attackPhase: 0.55 }).angleDeg;
    expect(Math.abs(racketStrike - racketRest)).toBeGreaterThan(40);
    // Held attack animation length matches the 55 % strike convention for the new heroes.
    expect(HELD_WEAPONS.bowser.attackAnimMs).toBe(Math.round(WEAPONS.bowser.activeMs / 0.55));
    expect(HELD_WEAPONS.waluigi.attackAnimMs).toBe(Math.round(WEAPONS.waluigi.activeMs / 0.55));
  });

  it('keeps the ground facing cue ahead of the feet, pointing along facing', () => {
    expect(FACING_CUE.offsetX).toBeGreaterThan(PLAYER.bodyW / 2);
    expect(FACING_CUE.offsetX).toBeLessThan(60);
    expect(FACING_CUE.offsetY).toBeLessThan(0);
    expect(FACING_CUE.offsetY).toBeGreaterThan(-PLAYER.bodyH / 2);
  });
});
