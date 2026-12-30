import type { ControlSide, Difficulty, HudState, PlayerId, SeasonId, SeasonSetting } from '../../engine/types';
import { PLAYER_IDS, getSides } from '../../engine/config';
import type { HeroRoster } from '../../engine/config';

export type EnemyType = 'turtle' | 'mushroom' | 'boo' | 'bobomb';
export type EnemyState = 'spawning' | 'active' | 'dying';
export type KillCause = 'weapon' | 'blast';
export type Facing = 1 | -1;

// ---------------------------------------------------------------- arena & physics

export const VIEW_W = 1280;
export const VIEW_H = 720;
export const GROUND_TOP = 620;
/** Horizontal playfield inset so bodies never leave the screen. */
export const WORLD_INSET = 24;
export const GRAVITY = 2100;

export type PlatformKind = 'stone' | 'brick';

export interface PlatformSpec {
  x: number;
  y: number;
  w: number;
  h: number;
  kind: PlatformKind;
}

export type LayoutId = 'twin-towers' | 'stairway' | 'floating-isles' | 'bridge-ledge' | 'sky-garden';

export interface LayoutSpec {
  id: LayoutId;
  /** Shown in the round intro and the in-stage chip. */
  name: string;
  platforms: readonly PlatformSpec[];
}

export const PLATFORM_H = 36;
/** Tallest vertical step a full jump may need to cover (apex is ~283 px, so this keeps a kid-friendly margin). */
export const MAX_JUMP_RISE = 245;
/** Widest horizontal gap a platform hop may need to cover (at a 245 px rise a full jump still travels ~195 px). */
export const MAX_JUMP_GAP = 140;

const STONE = (x: number, y: number, w: number): PlatformSpec => ({ x, y, w, h: PLATFORM_H, kind: 'stone' });
const BRICK = (x: number, y: number, w: number): PlatformSpec => ({ x, y, w, h: PLATFORM_H, kind: 'brick' });

/**
 * Handcrafted one-way platform layouts. Every layout is picked at random each round (independent of season)
 * and every platform is reachable from the ground with the standard jump (see `reachablePlatformIndices`).
 */
export const LAYOUTS: readonly LayoutSpec[] = [
  {
    id: 'twin-towers',
    name: 'TWIN TOWERS',
    platforms: [STONE(90, 480, 310), STONE(880, 480, 310), BRICK(480, 380, 320)],
  },
  {
    id: 'stairway',
    name: 'STAIRWAY',
    platforms: [STONE(70, 480, 220), BRICK(330, 400, 210), STONE(590, 325, 210), BRICK(850, 258, 280)],
  },
  {
    id: 'floating-isles',
    name: 'FLOATING ISLES',
    platforms: [STONE(80, 470, 230), BRICK(360, 365, 200), BRICK(720, 365, 200), STONE(970, 470, 230)],
  },
  {
    id: 'bridge-ledge',
    name: 'BRIDGE LEDGE',
    platforms: [STONE(70, 360, 230), BRICK(380, 490, 520), STONE(980, 360, 230)],
  },
  {
    id: 'sky-garden',
    name: 'SKY GARDEN',
    platforms: [STONE(50, 430, 240), BRICK(330, 320, 240), BRICK(710, 320, 240), STONE(990, 430, 240)],
  },
];

export const DEFAULT_LAYOUT_ID: LayoutId = 'twin-towers';

export function getLayout(id: LayoutId): LayoutSpec {
  const layout = LAYOUTS.find((l) => l.id === id);
  if (!layout) throw new Error(`Unknown layout: ${id}`);
  return layout;
}

/** Picks one of the layouts uniformly at random (fresh every round, even for a fixed season). */
export function pickLayout(rand: () => number = Math.random): LayoutSpec {
  const raw = rand();
  const r = Number.isFinite(raw) ? Math.min(Math.max(raw, 0), 0.999999) : 0;
  return LAYOUTS[Math.min(LAYOUTS.length - 1, Math.floor(r * LAYOUTS.length))]!;
}

/** Horizontal gap between two platform spans (0 when they overlap or touch). */
export function horizontalGap(a: PlatformSpec, b: PlatformSpec): number {
  if (a.x + a.w < b.x) return b.x - (a.x + a.w);
  if (b.x + b.w < a.x) return a.x - (b.x + b.w);
  return 0;
}

/** True when a player can hop from the top of `from` to the top of `to` (same or higher) with one full jump. */
export function canJumpBetween(
  from: PlatformSpec,
  to: PlatformSpec,
  maxRise: number = MAX_JUMP_RISE,
  maxGap: number = MAX_JUMP_GAP,
): boolean {
  return from.y - to.y <= maxRise && horizontalGap(from, to) <= maxGap;
}

/**
 * Indices of the layout's platforms reachable from the ground through a chain of full jumps.
 * A platform is a valid first hop when the ground can reach it (rise GROUND_TOP - y, gap 0).
 */
export function reachablePlatformIndices(layout: LayoutSpec): number[] {
  const platforms = layout.platforms;
  const reached = new Set<number>();
  const queue: number[] = [];
  platforms.forEach((p, i) => {
    if (GROUND_TOP - p.y <= MAX_JUMP_RISE) {
      reached.add(i);
      queue.push(i);
    }
  });
  while (queue.length > 0) {
    const i = queue.shift()!;
    platforms.forEach((target, j) => {
      if (reached.has(j)) return;
      if (canJumpBetween(platforms[i]!, target)) {
        reached.add(j);
        queue.push(j);
      }
    });
  }
  return [...reached].sort((a, b) => a - b);
}

/**
 * Spawn/respawn points by keyboard side. The hero on the LEFT side (P1, driven by A/D/W/F) always starts and
 * respawns on the left spawn, the hero on the RIGHT side (P2, arrows + Num 0) on the right spawn — regardless of
 * which character each player picked.
 */
export const SIDE_SPAWNS: Record<ControlSide, { x: number; y: number }> = {
  left: { x: 220, y: GROUND_TOP },
  right: { x: 1060, y: GROUND_TOP },
};

/** Spawn/respawn x for a hero: follows the hero's keyboard side (`leftHero` is P1 on the left, everyone else right). */
export function spawnXForHero(leftHero: PlayerId, hero: PlayerId): number {
  return SIDE_SPAWNS[hero === leftHero ? 'left' : 'right'].x;
}

/** Full spawn/respawn point (feet on the ground) for a hero under the current left-hero setting. */
export function playerSpawn(leftHero: PlayerId, hero: PlayerId): { x: number; y: number } {
  return { x: spawnXForHero(leftHero, hero), y: GROUND_TOP };
}

export const PLAYER = {
  maxHp: 5,
  speed: 275,
  jumpVelocity: -1090,
  coyoteMs: 100,
  jumpBufferMs: 120,
  bodyW: 44,
  bodyH: 92,
  spriteH: 124,
  attackMoveFactor: 0.6,
  hurtKnockbackX: 430,
  hurtKnockbackY: -350,
  hurtLockMs: 180,
} as const;

/** Peak jump height in px for the configured jump; used by tests to prove platform reachability. */
export const JUMP_HEIGHT = (PLAYER.jumpVelocity * PLAYER.jumpVelocity) / (2 * GRAVITY);

// ---------------------------------------------------------------- seasons

export interface SeasonInfo {
  id: SeasonId;
  label: string;
  /** Weather subtitle shown in the round intro (e.g. "FALLING LEAVES"). */
  weather: string;
  /** Sky-coloured loading background for the Phaser canvas. */
  sky: string;
}

export const SEASON_INFO: Record<SeasonId, SeasonInfo> = {
  spring: { id: 'spring', label: 'SPRING', weather: 'BLOSSOM SHOWERS', sky: '#6cc6f2' },
  summer: { id: 'summer', label: 'SUMMER', weather: 'SUNNY SPARKLES', sky: '#2f9bf0' },
  autumn: { id: 'autumn', label: 'AUTUMN', weather: 'FALLING LEAVES', sky: '#e59a4c' },
  winter: { id: 'winter', label: 'WINTER', weather: 'SNOWFALL', sky: '#9cc4e6' },
};

const SEASON_ORDER: readonly SeasonId[] = ['spring', 'summer', 'autumn', 'winter'];

/** Fixed seasons stay; `'random'` picks one of the four uniformly from `rand`. */
export function resolveSeason(setting: SeasonSetting, rand: () => number = Math.random): SeasonId {
  if (setting !== 'random') return setting;
  const raw = rand();
  const r = Number.isFinite(raw) ? Math.min(Math.max(raw, 0), 0.999999) : 0;
  return SEASON_ORDER[Math.min(SEASON_ORDER.length - 1, Math.floor(r * SEASON_ORDER.length))]!;
}

/** Round-intro copy: "AUTUMN · FALLING LEAVES" on top, the layout name underneath. */
export function roundIntro(season: SeasonId, layout: LayoutSpec): { weatherLine: string; layoutLine: string } {
  const info = SEASON_INFO[season];
  return { weatherLine: `${info.label} · ${info.weather}`, layoutLine: layout.name };
}

/** Small in-stage chip copy, e.g. "WINTER · TWIN TOWERS". */
export function stageChipLabel(season: SeasonId, layout: LayoutSpec): string {
  return `${SEASON_INFO[season].label} · ${layout.name}`;
}

// ---------------------------------------------------------------- combat

export const CONTACT_WINDUP_MS = 650;
export const PLAYER_IFRAMES_MS = 1300;
export const RESPAWN_MS = 1200;
export const SPAWN_INVULN_MS = 1500;

export type WeaponKind = 'melee' | 'projectile';

export interface ProjectileSpec {
  /** Straight horizontal speed, px/s. No gravity. */
  speed: number;
  /** Despawns once its age reaches this, or earlier on first enemy hit / leaving the arena. */
  lifetimeMs: number;
  width: number;
  height: number;
  /** Spawn offset in front of the player's body centre. */
  spawnOffsetX: number;
  /** Chest height above the player's feet (spawn point). */
  spawnOffsetY: number;
}

export interface WeaponSpec {
  name: string;
  kind: WeaponKind;
  cooldownMs: number;
  /** How long the swing/cast stays visually active after it starts (melee hitbox lifetime; cast pose for Peach). */
  activeMs: number;
  reach: number;
  damage: number;
  /** Knockback velocity applied to a hit enemy (x along the swing, y upward). */
  knockbackX: number;
  knockbackY: number;
  staggerMs: number;
  /** Present only for projectile weapons (Peach's Heart Wand, Bowser's Fire Flower). */
  projectile?: ProjectileSpec;
}

export const HEART_PROJECTILE: ProjectileSpec = {
  speed: 620,
  lifetimeMs: 1100,
  width: 32,
  height: 30,
  spawnOffsetX: 30,
  spawnOffsetY: 62,
};

/** Bowser's Fire Flower: a slower, heavier, shorter-range fireball than Peach's heart. */
export const FIREBALL_PROJECTILE: ProjectileSpec = {
  speed: 520,
  lifetimeMs: 650,
  width: 32,
  height: 28,
  spawnOffsetX: 34,
  spawnOffsetY: 64,
};

export const WEAPONS: Record<PlayerId, WeaponSpec> = {
  mario: { name: 'Sword', kind: 'melee', cooldownMs: 300, activeMs: 140, reach: 110, damage: 1, knockbackX: 260, knockbackY: -210, staggerMs: 170 },
  luigi: { name: 'Power Glove', kind: 'melee', cooldownMs: 600, activeMs: 180, reach: 95, damage: 2, knockbackX: 430, knockbackY: -290, staggerMs: 340 },
  peach: {
    name: 'Heart Wand',
    kind: 'projectile',
    cooldownMs: 420,
    activeMs: 150,
    reach: HEART_PROJECTILE.speed * (HEART_PROJECTILE.lifetimeMs / 1000),
    damage: 1,
    knockbackX: 230,
    knockbackY: -190,
    staggerMs: 160,
    projectile: HEART_PROJECTILE,
  },
  daisy: { name: 'Flower Hammer', kind: 'melee', cooldownMs: 650, activeMs: 190, reach: 108, damage: 2, knockbackX: 480, knockbackY: -320, staggerMs: 400 },
  bowser: {
    name: 'Fire Flower',
    kind: 'projectile',
    cooldownMs: 650,
    activeMs: 190,
    reach: FIREBALL_PROJECTILE.speed * (FIREBALL_PROJECTILE.lifetimeMs / 1000),
    damage: 2,
    knockbackX: 380,
    knockbackY: -260,
    staggerMs: 300,
    projectile: FIREBALL_PROJECTILE,
  },
  waluigi: { name: 'Racket', kind: 'melee', cooldownMs: 340, activeMs: 150, reach: 122, damage: 1, knockbackX: 300, knockbackY: -220, staggerMs: 200 },
};

// ---------------------------------------------------------------- held weapons & facing cue

/**
 * Always-visible held weapon mounting data. Angles are clockwise-positive screen degrees for a
 * right-facing hero; the left-facing pose is the exact mirror. Texture keys live in `art.ts`/`scene.ts`.
 */
export interface HeldWeaponSpec {
  /** Grip point relative to the texture centre (right-facing, unrotated), texture px. */
  gripFromCenterX: number;
  gripFromCenterY: number;
  /** Front-hand grip position relative to the player's feet at rest, facing right. */
  restGripX: number;
  restGripY: number;
  restAngleDeg: number;
  restScale: number;
  /** Full attack animation (windup, strike at 55 %, recovery); always >= WEAPONS[id].activeMs. */
  attackAnimMs: number;
  /** Extra forward angle while sleepy: the weapon droops but stays visible. */
  sleepyDroopDeg: number;
  /** Walk sway amplitude in degrees. */
  swayDeg: number;
  /** Idle/walk phase offset (ms) so both heroes never bob in lockstep. */
  phaseMs: number;
}

export const HELD_WEAPONS: Record<PlayerId, HeldWeaponSpec> = {
  mario: { gripFromCenterX: -32, gripFromCenterY: 0, restGripX: 36, restGripY: -52, restAngleDeg: -38, restScale: 0.88, attackAnimMs: 255, sleepyDroopDeg: 50, swayDeg: 5, phaseMs: 0 },
  luigi: { gripFromCenterX: 0, gripFromCenterY: 16, restGripX: 44, restGripY: -46, restAngleDeg: 8, restScale: 0.64, attackAnimMs: 327, sleepyDroopDeg: 28, swayDeg: 2.5, phaseMs: 700 },
  peach: { gripFromCenterX: 0, gripFromCenterY: 18, restGripX: 36, restGripY: -56, restAngleDeg: 10, restScale: 0.95, attackAnimMs: 273, sleepyDroopDeg: 46, swayDeg: 4, phaseMs: 1400 },
  daisy: { gripFromCenterX: 0, gripFromCenterY: 32, restGripX: 46, restGripY: -44, restAngleDeg: 26, restScale: 0.68, attackAnimMs: 345, sleepyDroopDeg: 24, swayDeg: 3.5, phaseMs: 2100 },
  bowser: { gripFromCenterX: 0, gripFromCenterY: 24, restGripX: 46, restGripY: -48, restAngleDeg: 8, restScale: 0.86, attackAnimMs: 345, sleepyDroopDeg: 40, swayDeg: 3.5, phaseMs: 2800 },
  waluigi: { gripFromCenterX: 0, gripFromCenterY: 30, restGripX: 40, restGripY: -46, restAngleDeg: 16, restScale: 0.78, attackAnimMs: 273, sleepyDroopDeg: 34, swayDeg: 5, phaseMs: 3500 },
};

export interface HeldPoseInput {
  /** 0..1 progress through the attack animation, or null when not attacking. */
  attackPhase: number | null;
  /** Scene time in ms (idle/walk sway; frozen on pause). */
  timeMs: number;
  /** Horizontal speed magnitude in px/s. */
  speed: number;
  grounded: boolean;
  vy: number;
  sleepy: boolean;
}

export interface HeldWeaponPose {
  /** Weapon centre offset from the player's feet (sprite origin), px. */
  x: number;
  y: number;
  /** Phaser rotation in degrees (clockwise-positive). */
  angleDeg: number;
  flipX: boolean;
  scale: number;
}

interface GripPose {
  gx: number;
  gy: number;
  angleDeg: number;
  scale: number;
}

interface AttackKey extends GripPose {
  t: number;
}

/** Windup and strike keyframes per hero; rest comes from HELD_WEAPONS and recovery ends at 100 %. */
const ATTACK_KEYS: Record<PlayerId, [AttackKey, AttackKey]> = {
  mario: [
    { t: 0.18, gx: 36, gy: -58, angleDeg: -88, scale: 0.9 },
    { t: 0.55, gx: 42, gy: -54, angleDeg: 28, scale: 0.9 },
  ],
  luigi: [
    { t: 0.18, gx: 30, gy: -46, angleDeg: 2, scale: 0.72 },
    { t: 0.55, gx: 82, gy: -52, angleDeg: -8, scale: 1.0 },
  ],
  peach: [
    { t: 0.18, gx: 30, gy: -62, angleDeg: -20, scale: 0.95 },
    { t: 0.55, gx: 46, gy: -68, angleDeg: 26, scale: 1.06 },
  ],
  daisy: [
    { t: 0.18, gx: 44, gy: -64, angleDeg: -96, scale: 0.82 },
    { t: 0.55, gx: 50, gy: -40, angleDeg: 96, scale: 0.92 },
  ],
  bowser: [
    { t: 0.18, gx: 34, gy: -64, angleDeg: -16, scale: 0.92 },
    { t: 0.55, gx: 54, gy: -58, angleDeg: 14, scale: 1.0 },
  ],
  waluigi: [
    { t: 0.18, gx: 22, gy: -66, angleDeg: -62, scale: 0.8 },
    { t: 0.55, gx: 74, gy: -52, angleDeg: 72, scale: 0.95 },
  ],
};

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
const easeInOut = (t: number): number => (t < 0.5 ? 2 * t * t : 1 - ((-2 * t + 2) ** 2) / 2);
const easeOutCubic = (t: number): number => 1 - (1 - t) ** 3;
const mixNum = (a: number, b: number, t: number): number => a + (b - a) * t;

function mixPose(a: GripPose, b: GripPose, t: number): GripPose {
  return {
    gx: mixNum(a.gx, b.gx, t),
    gy: mixNum(a.gy, b.gy, t),
    angleDeg: mixNum(a.angleDeg, b.angleDeg, t),
    scale: mixNum(a.scale, b.scale, t),
  };
}

/** Windup -> strike (at 55 %, when the hitbox ends) -> recover to rest at 100 %. */
function attackGripPose(hero: PlayerId, phase: number): GripPose {
  const spec = HELD_WEAPONS[hero];
  const rest: GripPose = { gx: spec.restGripX, gy: spec.restGripY, angleDeg: spec.restAngleDeg, scale: spec.restScale };
  const [windup, strike] = ATTACK_KEYS[hero];
  const p = clamp01(phase);
  if (p <= windup.t) return mixPose(rest, windup, easeInOut(p / windup.t));
  if (p <= strike.t) return mixPose(windup, strike, easeOutCubic((p - windup.t) / (strike.t - windup.t)));
  return mixPose(strike, rest, easeInOut((p - strike.t) / (1 - strike.t)));
}

/**
 * Always-held weapon pose for a living hero, from facing/attack/sleep/motion state. The left-facing
 * pose is the exact horizontal mirror of the right-facing one (flipX + negated angle around the
 * flipped texture centre), so the weapon always sits on the facing side and bobs/swings identically.
 */
export function heldWeaponPose(hero: PlayerId, dir: Facing, input: HeldPoseInput): HeldWeaponPose {
  const spec = HELD_WEAPONS[hero];
  const phase = input.attackPhase !== null && Number.isFinite(input.attackPhase) ? clamp01(input.attackPhase) : null;
  let pose: GripPose;
  if (phase !== null) {
    pose = attackGripPose(hero, phase);
  } else {
    const t = Number.isFinite(input.timeMs) ? input.timeMs : 0;
    const speed = Number.isFinite(input.speed) ? Math.abs(input.speed) : 0;
    const vy = Number.isFinite(input.vy) ? input.vy : 0;
    const moving = input.grounded && speed > 20;
    pose = { gx: spec.restGripX, gy: spec.restGripY, angleDeg: spec.restAngleDeg, scale: spec.restScale };
    if (input.grounded) {
      const wave = moving ? Math.sin((t + spec.phaseMs) * 0.018) : Math.sin((t + spec.phaseMs) * 0.0035);
      pose.gy += wave * (moving ? 2.5 : 1.2);
      if (moving) pose.angleDeg += wave * spec.swayDeg;
    } else {
      pose.angleDeg += Math.max(-6, Math.min(6, vy / 150));
    }
    if (input.sleepy) {
      pose.angleDeg += spec.sleepyDroopDeg;
      pose.gy += 5;
    }
  }
  const flipX = dir < 0;
  const angleDeg = flipX ? -pose.angleDeg : pose.angleDeg;
  const a = angleDeg * (Math.PI / 180);
  // Grip offset from the texture centre: mirrored on x for a left-facing hero, then rotated with the image.
  const lx = (flipX ? -spec.gripFromCenterX : spec.gripFromCenterX) * pose.scale;
  const ly = spec.gripFromCenterY * pose.scale;
  const rx = lx * Math.cos(a) - ly * Math.sin(a);
  const ry = lx * Math.sin(a) + ly * Math.cos(a);
  return { x: dir * pose.gx - rx, y: pose.gy - ry, angleDeg, flipX, scale: pose.scale };
}

/** Ground facing cue (blocky hero-coloured chevron at the feet): offset from the player's feet, facing right. */
export const FACING_CUE = { offsetX: 38, offsetY: -8 } as const;

/** A straight-flying hero projectile (Peach's heart, Bowser's fireball): position, velocity and age. */
export interface ProjectileState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  ageMs: number;
}

/** Spawns a projectile from the player's body rectangle in front of the body, flying straight along `facing`. */
export function spawnProjectile(body: Rect, facing: Facing, spec: ProjectileSpec): ProjectileState {
  return {
    x: body.x + body.w / 2 + facing * spec.spawnOffsetX,
    y: body.y + body.h - spec.spawnOffsetY,
    vx: facing * spec.speed,
    vy: 0,
    ageMs: 0,
  };
}

/**
 * Advances a projectile by `dtMs` (no gravity). It expires on reaching its lifetime or once its centre
 * leaves the arena rectangle. Invalid dt is ignored; age never goes backwards.
 */
export function advanceProjectile(
  p: ProjectileState,
  dtMs: number,
  spec: ProjectileSpec,
): ProjectileState & { expired: boolean } {
  const step = Number.isFinite(dtMs) ? Math.max(0, dtMs) : 0;
  const s = step / 1000;
  const ageMs = Math.min(spec.lifetimeMs, Math.max(0, Number.isFinite(p.ageMs) ? p.ageMs : 0) + step);
  const x = p.x + p.vx * s;
  const y = p.y + p.vy * s;
  const expired = ageMs >= spec.lifetimeMs || x < 0 || x > VIEW_W || y < 0 || y > VIEW_H;
  return { x, y, vx: p.vx, vy: p.vy, ageMs, expired };
}

/** Axis-aligned hit rectangle of a projectile centred on (x, y). */
export function projectileRect(x: number, y: number, spec: ProjectileSpec): Rect {
  return { x: x - spec.width / 2, y: y - spec.height / 2, w: spec.width, h: spec.height };
}

/** Fills a hero map (every PlayerId) with the same value (zero-fill for inactive heroes, score/hp maps, etc.). */
export function heroMap(value = 0): Record<PlayerId, number> {
  const map = {} as Record<PlayerId, number>;
  for (const id of PLAYER_IDS) map[id] = value;
  return map;
}

export interface EnemyMotion {
  speed: number;
  hopVelocity: number;
  bodyW: number;
  bodyH: number;
  flying: boolean;
}

/** Every enemy type (stats tables, tests, debug spawn). */
export const ENEMY_TYPES: readonly EnemyType[] = ['turtle', 'mushroom', 'boo', 'bobomb'];
/** Base rotation bag order: ground enemies walk, then a Boo floats in, repeat. Bob-omb is NOT in the bag (rare roll). */
export const ROTATION_TYPES: readonly EnemyType[] = ['turtle', 'mushroom', 'boo'];

/**
 * Contact damage in hearts. Turtle and Boo are the light pokers, shiitake is the heavy one.
 * Bob-omb is 0: touching it does nothing (it only hurts through its fuse explosion).
 */
export const CONTACT_DAMAGE: Record<EnemyType, number> = { turtle: 1, mushroom: 2, boo: 1, bobomb: 0 };
/** Kill points, awarded to the player who lands the killing blow. Bob-omb is the rarest, so it pays most (50). */
export const ENEMY_POINTS: Record<EnemyType, number> = { turtle: 30, mushroom: 20, boo: 40, bobomb: 50 };

/** Difficulty changes enemy HP only. Invariants: turtle HP is strictly greatest; turtle damage < shiitake damage. */
export const ENEMY_HP: Record<Difficulty, Record<EnemyType, number>> = {
  easy: { turtle: 3, mushroom: 2, boo: 2, bobomb: 2 },
  normal: { turtle: 5, mushroom: 3, boo: 4, bobomb: 3 },
  hard: { turtle: 8, mushroom: 4, boo: 6, bobomb: 4 },
};

export const ENEMY_MOTION: Record<EnemyType, EnemyMotion> = {
  turtle: { speed: 64, hopVelocity: -810, bodyW: 64, bodyH: 54, flying: false },
  mushroom: { speed: 46, hopVelocity: -790, bodyW: 52, bodyH: 56, flying: false },
  // Boo ignores gravity and platforms: `speed` is the cap used by `booStepVelocity`.
  boo: { speed: 58, hopVelocity: 0, bodyW: 54, bodyH: 54, flying: true },
  // Bob-omb walks slowly (no hops); the art is 120x110 and its body sits at the bottom centre of the sprite.
  bobomb: { speed: 52, hopVelocity: 0, bodyW: 58, bodyH: 58, flying: false },
};

/**
 * Rare Bob-omb tuning: auto-lit fuse, circular blast, rewards and rarity. All pure helpers below read these.
 * - Defused before the fuse ends: +50 to the killer, no explosion.
 * - Fuse reaches 0: one 170 px blast, 2 hearts to heroes, 4 HP to other enemies, 0 points for the Bob-omb.
 */
export const BOBOMB = {
  /** Auto-lit fuse length once the puff telegraph ends and the Bob-omb turns active. */
  fuseMs: 5000,
  /** Last stretch of the fuse: pulsing danger ring at the true blast radius + "!" warning bubble. */
  dangerMs: 1500,
  /** Circular blast radius in px around the Bob-omb body centre. */
  blastRadius: 170,
  /** Hearts taken by every vulnerable hero inside the radius. */
  playerBlastDamage: 2,
  /** HP taken by every other active enemy inside the radius. */
  enemyBlastDamage: 4,
  /** Blast knockback velocity for heroes (x away from the bomb, y upward) and stagger for surviving enemies. */
  knockbackX: 520,
  knockbackY: -360,
  staggerMs: 340,
  /** Rarity: chance per spawn attempt once eligible, earliest spawn, gap after the previous Bob-omb left, max alive. */
  spawnChance: 0.12,
  minElapsedMs: 7000,
  respawnGapMs: 12000,
  maxAlive: 1,
  /** Fuse feedback curves (all lerp with fuse progress): blink period, key spin speed, beep interval. */
  flashPeriodStartMs: 420,
  flashPeriodEndMs: 90,
  spinStartRadPerSec: 2.4,
  spinEndRadPerSec: 20,
  beepStartIntervalMs: 620,
  beepEndIntervalMs: 110,
} as const;

function clampUnit(value: number): number {
  return Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;
}

/** True when a target point (body centre) lies inside the circular blast (edge counts as inside). */
export function isInBlastRadius(
  bombX: number,
  bombY: number,
  targetX: number,
  targetY: number,
  radius: number = BOBOMB.blastRadius,
): boolean {
  if (!Number.isFinite(bombX) || !Number.isFinite(bombY) || !Number.isFinite(targetX) || !Number.isFinite(targetY)) return false;
  if (!Number.isFinite(radius) || radius < 0) return false;
  return Math.hypot(targetX - bombX, targetY - bombY) <= radius;
}

/**
 * Advances a lit fuse by `dtMs`. The fuse never goes negative; `exploded` is true on the step that
 * reaches 0 (and for an already-zero fuse), so the scene can fire the blast exactly once.
 */
export function advanceFuse(
  fuseLeftMs: number,
  dtMs: number,
  totalMs: number = BOBOMB.fuseMs,
): { fuseLeftMs: number; exploded: boolean } {
  const total = Number.isFinite(totalMs) ? Math.max(0, totalMs) : BOBOMB.fuseMs;
  const base = Number.isFinite(fuseLeftMs) ? Math.min(total, Math.max(0, fuseLeftMs)) : 0;
  const step = Number.isFinite(dtMs) ? Math.max(0, dtMs) : 0;
  if (base <= 0) return { fuseLeftMs: 0, exploded: true };
  const left = Math.max(0, base - step);
  return { fuseLeftMs: left, exploded: left <= 0 };
}

/** Fuse progress 0..1 (0 = just lit, 1 = burnt out). */
export function fuseProgress(fuseLeftMs: number, totalMs: number = BOBOMB.fuseMs): number {
  const total = Number.isFinite(totalMs) && totalMs > 0 ? totalMs : BOBOMB.fuseMs;
  const left = Number.isFinite(fuseLeftMs) ? Math.min(total, Math.max(0, fuseLeftMs)) : 0;
  return clampUnit(1 - left / total);
}

/** True while the lit fuse is in its final danger window (last 1500 ms, still > 0). */
export function isFuseDanger(fuseLeftMs: number, dangerMs: number = BOBOMB.dangerMs): boolean {
  return Number.isFinite(fuseLeftMs) && fuseLeftMs > 0 && fuseLeftMs <= dangerMs;
}

/** Body blink period in ms: starts calm at 420 ms and speeds up to 90 ms as the fuse burns out. */
export function fuseFlashPeriodMs(fuseLeftMs: number, totalMs: number = BOBOMB.fuseMs): number {
  const u = fuseProgress(fuseLeftMs, totalMs);
  return BOBOMB.flashPeriodStartMs - (BOBOMB.flashPeriodStartMs - BOBOMB.flashPeriodEndMs) * Math.pow(u, 1.6);
}

/** Whether the body flash is in its "on" half at fuse-clock time `timeMs` (ms since the fuse was lit, delta-driven). */
export function fuseFlashOn(fuseLeftMs: number, timeMs: number, totalMs: number = BOBOMB.fuseMs): boolean {
  const period = fuseFlashPeriodMs(fuseLeftMs, totalMs);
  const t = Number.isFinite(timeMs) && timeMs > 0 ? timeMs : 0;
  return t % period < period / 2;
}

/** Wind-up key spin speed (rad/s): fast enough to read as a wind-up toy, accelerating toward the blast. */
export function fuseSpinRadPerSec(fuseLeftMs: number, totalMs: number = BOBOMB.fuseMs): number {
  const u = fuseProgress(fuseLeftMs, totalMs);
  return BOBOMB.spinStartRadPerSec + (BOBOMB.spinEndRadPerSec - BOBOMB.spinStartRadPerSec) * Math.pow(u, 1.5);
}

/** Accelerating fuse beep interval (ms): long at the start, rapid clicks in the final stretch. */
export function fuseBeepIntervalMs(fuseLeftMs: number, totalMs: number = BOBOMB.fuseMs): number {
  const u = fuseProgress(fuseLeftMs, totalMs);
  return BOBOMB.beepStartIntervalMs - (BOBOMB.beepStartIntervalMs - BOBOMB.beepEndIntervalMs) * Math.pow(u, 1.5);
}

/** Kill points for an enemy: weapon defuse/kill pays its points to the killer, a blast kill always pays 0. */
export function pointsForKill(type: EnemyType, cause: KillCause = 'weapon'): number {
  return cause === 'blast' ? 0 : ENEMY_POINTS[type];
}

/** Direction (x) to knock a victim away from the blast centre: away horizontally, right as tie-breaker. */
export function blastDirectionX(victimX: number, bombX: number): Facing {
  if (!Number.isFinite(victimX) || !Number.isFinite(bombX)) return 1;
  return victimX < bombX ? -1 : 1;
}

/** Boo Phantom flight/behaviour tuning (all pure, driven by `booStepVelocity`). */
export const BOO = {
  /** Chase speed cap, px/s. Slow enough for a five-year-old to outrun and swing at. */
  speed: 58,
  /** Retreat speed while shy after taking a hit, px/s. */
  shySpeed: 150,
  /** How long Boo covers its face and backs away after a non-lethal hit. */
  shyMs: 850,
  /** Hover sway added to the steering velocity (px/s) and its time constants (per ms). */
  swayX: 14,
  swayY: 9,
  swayFreqX: 0.0021,
  swayFreqY: 0.0031,
  /** Boo aims this many px above the player's feet (torso/head height) so sword and glove can reach it. */
  aimOffsetY: 74,
  /** Stop steering once this close to the aim point. */
  stopDist: 5,
  /** Flight bounds for Boo's centre so the sprite, HP pips and "!" bubble always stay on screen. */
  minX: 56,
  maxX: VIEW_W - 56,
  /** Chosen so Boo's "!" bubble, windup bar and HP pips stay on screen above its body even at max height. */
  minY: 182,
  maxY: GROUND_TOP - 60,
  /** Clearance kept around platforms when picking air spawn points. */
  spawnPad: 20,
  /** Default air height for `spawnEnemy('boo')` without a y. */
  debugY: 280,
} as const;

/** Pads a number into Boo's flight bounds. Boo never lands, so it can never fall out of the arena. */
export function clampBooPosition(x: number, y: number): { x: number; y: number } {
  return {
    x: Math.min(BOO.maxX, Math.max(BOO.minX, Number.isFinite(x) ? x : VIEW_W / 2)),
    y: Math.min(BOO.maxY, Math.max(BOO.minY, Number.isFinite(y) ? y : BOO.debugY)),
  };
}

/** Boo aims for the player's torso/head so it regularly drifts into sword and glove reach. */
export function booAimPoint(playerX: number, playerFeetY: number): { x: number; y: number } {
  return { x: playerX, y: playerFeetY - BOO.aimOffsetY };
}

/**
 * Boo's steering velocity for one frame:
 * - chasing: capped at BOO.speed toward the aim point, plus a gentle sine hover sway;
 * - shy (just hit): backs away from the threat at BOO.shySpeed (sway muted);
 * - no target: hovers in place on the same sway.
 */
export function booStepVelocity(
  pos: { x: number; y: number },
  target: { x: number; y: number } | null,
  shy: boolean,
  timeMs: number,
  phaseMs = 0,
): { vx: number; vy: number } {
  const swayX = Math.cos((timeMs + phaseMs) * BOO.swayFreqX) * BOO.swayX;
  const swayY = Math.sin((timeMs + phaseMs) * BOO.swayFreqY) * BOO.swayY;
  if (!target) return { vx: swayX, vy: swayY };
  const dx = target.x - pos.x;
  const dy = target.y - pos.y;
  const dist = Math.hypot(dx, dy);
  if (shy) {
    if (dist < 0.001) return { vx: 0, vy: -BOO.shySpeed };
    return { vx: (-dx / dist) * BOO.shySpeed, vy: (-dy / dist) * BOO.shySpeed };
  }
  if (dist <= BOO.stopDist) return { vx: swayX, vy: swayY };
  const speed = Math.min(BOO.speed, dist * 3);
  return { vx: (dx / dist) * speed + swayX, vy: (dy / dist) * speed + swayY };
}

export interface EnemyStats {
  hp: number;
  contactDamage: number;
  points: number;
}

export function enemyStats(difficulty: Difficulty, type: EnemyType): EnemyStats {
  return {
    hp: ENEMY_HP[difficulty][type],
    contactDamage: CONTACT_DAMAGE[type],
    points: ENEMY_POINTS[type],
  };
}

// ---------------------------------------------------------------- spawning

export const SPAWN = {
  cap: 6,
  startCount: 2,
  startDelayMs: 900,
  cadenceMinMs: 1700,
  cadenceMaxMs: 2300,
  telegraphMs: 450,
  retryMs: 450,
  minPlayerDist: 180,
  minEnemyDist: 100,
  /** At most this many Boos alive (spawning + active) at once. */
  maxBoos: 2,
  /** Ground/platform spawn edge margin. */
  surfaceMargin: 36,
  groundSpawnMargin: 80,
} as const;

export interface SpawnSurface {
  y: number;
  minX: number;
  maxX: number;
}

/** Spots ground enemies may spawn on: the ground plus every platform top of the chosen layout. */
export function spawnSurfaces(layout: LayoutSpec): SpawnSurface[] {
  const surfaces: SpawnSurface[] = [{ y: GROUND_TOP, minX: SPAWN.groundSpawnMargin, maxX: VIEW_W - SPAWN.groundSpawnMargin }];
  for (const p of layout.platforms) {
    surfaces.push({ y: p.y, minX: p.x + SPAWN.surfaceMargin, maxX: p.x + p.w - SPAWN.surfaceMargin });
  }
  return surfaces;
}

export function nextSpawnDelay(rand: () => number = Math.random): number {
  return Math.round(SPAWN.cadenceMinMs + rand() * (SPAWN.cadenceMaxMs - SPAWN.cadenceMinMs));
}

function nextInCycle(last: EnemyType | null): EnemyType[] {
  const start = last ? ROTATION_TYPES.indexOf(last) + 1 : 0;
  const order: EnemyType[] = [];
  for (let i = 0; i < ROTATION_TYPES.length; i += 1) order.push(ROTATION_TYPES[(start + i) % ROTATION_TYPES.length]!);
  return order;
}

/**
 * Rotation/bag over [turtle, mushroom, boo] (Bob-omb is never part of the base rotation; see `pickSpawnType`):
 * 1. If any allowed type is missing from the arena, the next missing type in rotation order is forced
 *    (so all three keep appearing; Boo can never be skipped once none is alive).
 * 2. Otherwise the next type in rotation after `last` that is allowed is picked.
 * Boo is never picked while `live.boo >= maxBoos`. A `bobomb` count in `live` is ignored here.
 */
export function pickEnemyType(
  live: Partial<Record<EnemyType, number>>,
  last: EnemyType | null,
  maxBoos: number = SPAWN.maxBoos,
): EnemyType {
  const count = (t: EnemyType): number => {
    const n = live[t];
    return typeof n === 'number' && Number.isFinite(n) ? Math.max(0, n) : 0;
  };
  const order = nextInCycle(last);
  const allowed = order.filter((t) => t !== 'boo' || count('boo') < maxBoos);
  const pool = allowed.length > 0 ? allowed : order.filter((t) => t !== 'boo');
  const missing = pool.find((t) => count(t) === 0);
  return missing ?? pool[0] ?? 'turtle';
}

export interface BobombRarityState {
  /** Scene time since the round started, ms (frozen by pause). */
  elapsedMs: number;
  /** True while a Bob-omb is spawning or active (max 1 alive). */
  bobombAlive: boolean;
  /** Ms since the previous Bob-omb left (defused or exploded); Infinity when none has ever spawned. */
  sinceBobombLeftMs: number;
}

/** Bob-omb may be rolled only when none is alive, the round is ≥ 7 s old and ≥ 12 s passed since the last left. */
export function bobombSpawnEligible(state: BobombRarityState): boolean {
  if (state.bobombAlive) return false;
  if (!Number.isFinite(state.elapsedMs) || state.elapsedMs < BOBOMB.minElapsedMs) return false;
  if (state.sinceBobombLeftMs === Infinity) return true;
  return Number.isFinite(state.sinceBobombLeftMs) && state.sinceBobombLeftMs >= BOBOMB.respawnGapMs;
}

/**
 * Spawn attempt picker: a rare Bob-omb roll first, otherwise the normal [turtle, mushroom, boo] rotation.
 * - The roll happens only when `bobombSpawnEligible(state)`; `rand()` is called at most once and only then,
 *   so ineligible attempts leave the injected RNG untouched.
 * - A roll strictly below `BOBOMB.spawnChance` (0.12) returns `'bobomb'`; any other roll (or a non-finite
 *   roll) falls through to `pickEnemyType`, which keeps its missing-type forcing, Boo cap and 3-type rotation.
 * - `last` is the last base-rotation type; the scene does not update it when a Bob-omb spawns.
 */
export function pickSpawnType(
  live: Partial<Record<EnemyType, number>>,
  last: EnemyType | null,
  rand: () => number = Math.random,
  state: BobombRarityState = { elapsedMs: 0, bobombAlive: false, sinceBobombLeftMs: Infinity },
  maxBoos: number = SPAWN.maxBoos,
): EnemyType {
  const liveBobomb = live.bobomb;
  const bobombAlive = state.bobombAlive || (typeof liveBobomb === 'number' && Number.isFinite(liveBobomb) && liveBobomb > 0);
  if (bobombSpawnEligible({ ...state, bobombAlive })) {
    const raw = rand();
    const roll = typeof raw === 'number' && Number.isFinite(raw) ? raw : 1;
    if (roll < BOBOMB.spawnChance) return 'bobomb';
  }
  return pickEnemyType(live, last, maxBoos);
}

/** Ground (or platform) top surface directly under `x` in the chosen layout. */
export function surfaceYAt(layout: LayoutSpec, x: number, inset = 14): number {
  for (const p of layout.platforms) {
    if (x >= p.x + inset && x <= p.x + p.w - inset) return p.y;
  }
  return GROUND_TOP;
}

export function spawnPointAllowed(
  x: number,
  y: number,
  playerXs: readonly number[],
  enemies: readonly { x: number; y: number }[],
): boolean {
  for (const px of playerXs) {
    if (Math.abs(px - x) < SPAWN.minPlayerDist) return false;
  }
  for (const e of enemies) {
    if (Math.abs(e.x - x) < SPAWN.minEnemyDist && Math.abs(e.y - y) < 80) return false;
  }
  return true;
}

/** Evenly spaced candidate spawn points on every ground/platform surface of the layout. */
export function spawnCandidates(layout: LayoutSpec): { x: number; y: number }[] {
  const points: { x: number; y: number }[] = [];
  for (const s of spawnSurfaces(layout)) {
    for (let x = s.minX; x <= s.maxX; x += 20) points.push({ x, y: s.y });
  }
  return points;
}

/** Picks a random valid ground/platform spawn point, or null if every candidate is too close to a player/enemy. */
export function pickSpawnPoint(
  layout: LayoutSpec,
  playerXs: readonly number[],
  enemies: readonly { x: number; y: number }[],
  rand: () => number = Math.random,
): { x: number; y: number } | null {
  const valid = spawnCandidates(layout).filter((p) => spawnPointAllowed(p.x, p.y, playerXs, enemies));
  if (valid.length === 0) return null;
  const index = Math.min(valid.length - 1, Math.floor(rand() * valid.length));
  return valid[index]!;
}

const AIR_GRID_X = 100;
const AIR_GRID_Y: readonly number[] = [200, 260, 320, 380, 440, 500];

/**
 * Air spawn points for Boo: a grid of points clear of every platform (with `BOO.spawnPad` clearance) and
 * far enough from the ground/ceiling that Boo, its HP pips and its "!" bubble all fit on screen.
 * Returned coordinates are Boo's body centre.
 */
export function airSpawnCandidates(layout: LayoutSpec): { x: number; y: number }[] {
  const halfW = ENEMY_MOTION.boo.bodyW / 2 + BOO.spawnPad;
  const halfH = ENEMY_MOTION.boo.bodyH / 2 + BOO.spawnPad;
  const points: { x: number; y: number }[] = [];
  for (let x = AIR_GRID_X; x <= VIEW_W - AIR_GRID_X; x += 40) {
    for (const y of AIR_GRID_Y) {
      if (y - halfH < BOO.minY - 10 || y + halfH > BOO.maxY + 10) continue;
      const box: Rect = { x: x - halfW, y: y - halfH, w: halfW * 2, h: halfH * 2 };
      if (layout.platforms.some((p) => rectsOverlap(box, { x: p.x, y: p.y, w: p.w, h: p.h }))) continue;
      points.push({ x, y });
    }
  }
  return points;
}

/** Picks a random valid air spawn point for Boo, or null when every air point is too close to a player/enemy. */
export function pickAirSpawnPoint(
  layout: LayoutSpec,
  playerXs: readonly number[],
  enemies: readonly { x: number; y: number }[],
  rand: () => number = Math.random,
): { x: number; y: number } | null {
  const valid = airSpawnCandidates(layout).filter((p) => spawnPointAllowed(p.x, p.y, playerXs, enemies));
  if (valid.length === 0) return null;
  const index = Math.min(valid.length - 1, Math.floor(rand() * valid.length));
  return valid[index]!;
}

// ---------------------------------------------------------------- input sides

export interface SideInput {
  left: boolean;
  right: boolean;
  jump: boolean;
  attack: boolean;
}

/** Physical `KeyboardEvent.code` bindings for each fixed keyboard side (P2 attack = numpad zero, `Numpad0`). */
export const SIDE_KEY_CODES: Record<ControlSide, { left: readonly string[]; right: readonly string[]; jump: readonly string[]; attack: readonly string[] }> = {
  left: { left: ['KeyA'], right: ['KeyD'], jump: ['KeyW'], attack: ['KeyF'] },
  right: { left: ['ArrowLeft'], right: ['ArrowRight'], jump: ['ArrowUp'], attack: ['Numpad0'] },
};

/** Every physical key the game maps (and preventDefaults while running). P and Escape are deliberately absent. */
export const GAMEPLAY_KEY_CODES: readonly string[] = [
  ...SIDE_KEY_CODES.left.left,
  ...SIDE_KEY_CODES.left.right,
  ...SIDE_KEY_CODES.left.jump,
  ...SIDE_KEY_CODES.left.attack,
  ...SIDE_KEY_CODES.right.left,
  ...SIDE_KEY_CODES.right.right,
  ...SIDE_KEY_CODES.right.jump,
  ...SIDE_KEY_CODES.right.attack,
];

/** Derives the four actions of one keyboard side from the set of physically held key codes. */
export function sideInput(held: { has(code: string): boolean }, side: ControlSide): SideInput {
  const keys = SIDE_KEY_CODES[side];
  return {
    left: keys.left.some((code) => held.has(code)),
    right: keys.right.some((code) => held.has(code)),
    jump: keys.jump.some((code) => held.has(code)),
    attack: keys.attack.some((code) => held.has(code)),
  };
}

/** Resolves every hero's actions: left keys drive `leftHero`, right keys drive `rightHero`, inactive heroes get nothing. */
export function heroInput(held: { has(code: string): boolean }, roster: HeroRoster): Record<PlayerId, SideInput> {
  const none: SideInput = { left: false, right: false, jump: false, attack: false };
  const sides = getSides(roster);
  const left = sideInput(held, 'left');
  const right = sideInput(held, 'right');
  const map = {} as Record<PlayerId, SideInput>;
  for (const id of PLAYER_IDS) map[id] = none;
  map[sides.left] = left;
  map[sides.right] = right;
  return map;
}

/**
 * Whether one side's input expresses real movement intent for the sleepy rule: a non-zero net
 * horizontal direction (exactly one of left/right held) or jump input. Holding both left and right
 * cancels out and is NOT activity, and attack input is ignored.
 */
export function hasActiveInput(input: Pick<SideInput, 'left' | 'right' | 'jump'>): boolean {
  return Boolean(input.left) !== Boolean(input.right) || Boolean(input.jump);
}

/** HUD / nameplate player tag for a keyboard side. */
export function heroTag(side: ControlSide): 'P1' | 'P2' {
  return side === 'left' ? 'P1' : 'P2';
}

// ---------------------------------------------------------------- sleepy (anti-camping)

/** Idle time without movement/jump input before a player becomes sleepy (attacking never resets it). */
export const SLEEPY_IDLE_MS = 2500;
/** Throttle for the sleepy attack-fizzle puff + "MOVE TO WAKE!" hint. */
export const SLEEPY_HINT_MS = 900;
/**
 * Length of the round intro banner (season/layout plate, ms since scene create). The sleepy idle
 * timer is paused during this grace period so players watching the banner do not start sleepy;
 * after it, a stationary player falls asleep at INTRO_BANNER_MS + SLEEPY_IDLE_MS (~4000 ms).
 */
export const INTRO_BANNER_MS = 1500;

/**
 * Advances a player's idle timer. `activeInput` comes from `hasActiveInput` (net horizontal movement or
 * jump; opposite directions held together and attack do not count) and resets the timer to 0; otherwise it
 * grows by `dtMs` and caps at `limitMs` (so `idleMs >= limitMs` means sleepy). Non-finite/negative dt and
 * negative idle values are sanitised.
 */
export function advanceIdle(idleMs: number, activeInput: boolean, dtMs: number, limitMs: number = SLEEPY_IDLE_MS): number {
  if (activeInput) return 0;
  const limit = Number.isFinite(limitMs) ? Math.max(0, limitMs) : SLEEPY_IDLE_MS;
  const base = Number.isFinite(idleMs) ? Math.min(limit, Math.max(0, idleMs)) : 0;
  const step = Number.isFinite(dtMs) ? Math.max(0, dtMs) : 0;
  return Math.min(limit, base + step);
}

/** A living player is sleepy once their idle timer reaches the limit. */
export function isSleepy(idleMs: number, limitMs: number = SLEEPY_IDLE_MS): boolean {
  return Number.isFinite(idleMs) && idleMs >= limitMs;
}

// ---------------------------------------------------------------- contact windup

export interface ContactStep {
  windupMs: number;
  triggered: boolean;
}

/**
 * Advances one enemy/player contact windup by `dtMs`.
 * Out of contact resets progress to 0 (partial windups never persist).
 * Reaching the threshold returns `triggered: true` and resets progress for the next windup.
 */
export function advanceContactWindup(
  currentMs: number,
  inContact: boolean,
  dtMs: number,
  windupMs: number = CONTACT_WINDUP_MS,
): ContactStep {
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

// ---------------------------------------------------------------- geometry

/** Axis-aligned rectangle with top-left origin, in world px. */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** One-sided hitbox in front of the attacker's body. */
export function attackBox(body: Rect, facing: Facing, reach: number, verticalSlack = 16): Rect {
  const cx = body.x + body.w / 2;
  const cy = body.y + body.h / 2;
  const core = 12;
  const w = reach + core;
  const h = body.h + verticalSlack * 2;
  return { x: facing > 0 ? cx - core : cx + core - w, y: cy - h / 2, w, h };
}

export function rectsOverlap(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

// ---------------------------------------------------------------- clock & HUD

export function clampTimeLeft(ms: number): number {
  return Number.isFinite(ms) ? Math.max(0, ms) : 0;
}

export function advanceClock(timeLeftMs: number, dtMs: number): number {
  const dt = Number.isFinite(dtMs) ? Math.max(0, dtMs) : 0;
  return clampTimeLeft(clampTimeLeft(timeLeftMs) - dt);
}

/** Whole seconds shown on a countdown clock (rounds up, so 00:01 shows during the last second). */
export function secondsLeftRoundedUp(ms: number): number {
  return Math.ceil(clampTimeLeft(ms) / 1000);
}

export function isFinalTenSeconds(ms: number): boolean {
  return ms > 0 && ms <= 10_000;
}

/** Initial HUD snapshot: all hero keys present, active heroes at full HP, inactive heroes zeroed. */
export function initialHud(durationSec: number, roster: HeroRoster): HudState {
  const active = new Set<PlayerId>([roster.leftHero, roster.rightHero]);
  const hp = heroMap(0);
  const maxHp = heroMap(0);
  for (const id of PLAYER_IDS) {
    if (!active.has(id)) continue;
    hp[id] = PLAYER.maxHp;
    maxHp[id] = PLAYER.maxHp;
  }
  return {
    timeLeftMs: clampTimeLeft(durationSec * 1000),
    score: heroMap(0),
    hp,
    maxHp,
  };
}
