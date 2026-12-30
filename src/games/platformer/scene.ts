import Phaser from 'phaser';
import type { ControlSide, Difficulty, HudState, MatchResult, PlayerId, Scores, SeasonId } from '../../engine/types';
import { PLAYER_IDS, SIDE_KEYS, getSides } from '../../engine/config';
import { makeResult } from '../../engine/result';
import { BOBOMB_ART, TEX, buildTextures } from './art';
import type { Sfx } from './sfx';
import {
  BOBOMB,
  BOO,
  CONTACT_WINDUP_MS,
  ENEMY_MOTION,
  FACING_CUE,
  HELD_WEAPONS,
  ENEMY_POINTS,
  GAMEPLAY_KEY_CODES,
  GRAVITY,
  GROUND_TOP,
  INTRO_BANNER_MS,
  PLAYER,
  PLAYER_IFRAMES_MS,
  RESPAWN_MS,
  SEASON_INFO,
  SLEEPY_HINT_MS,
  SPAWN,
  SPAWN_INVULN_MS,
  VIEW_H,
  VIEW_W,
  WEAPONS,
  WORLD_INSET,
  advanceClock,
  advanceContactWindup,
  advanceFuse,
  advanceIdle,
  advanceProjectile,
  attackBox,
  blastDirectionX,
  booAimPoint,
  booStepVelocity,
  clampBooPosition,
  clampTimeLeft,
  contactProgress,
  enemyStats,
  fuseBeepIntervalMs,
  fuseFlashOn,
  fuseProgress,
  fuseSpinRadPerSec,
  hasActiveInput,
  heroInput,
  heroMap,
  heroTag,
  heldWeaponPose,
  isFinalTenSeconds,
  isFuseDanger,
  isInBlastRadius,
  isSleepy,
  nextSpawnDelay,
  pickAirSpawnPoint,
  pickSpawnPoint,
  pickSpawnType,
  playerSpawn,
  pointsForKill,
  projectileRect,
  rectsOverlap,
  roundIntro,
  secondsLeftRoundedUp,
  spawnProjectile,
  stageChipLabel,
  surfaceYAt,
  type EnemyState,
  type EnemyType,
  type Facing,
  type KillCause,
  type LayoutId,
  type LayoutSpec,
  type ProjectileSpec,
  type ProjectileState,
  type Rect,
  type WeaponSpec,
} from './rules';

export const SCENE_KEY = 'brawl';

type Body = Phaser.Physics.Arcade.Body;

export interface BrawlConfig {
  durationSec: number;
  difficulty: Difficulty;
  /** Already resolved by `create()`: fixed seasons stay, `random` was rolled once for this round. */
  season: SeasonId;
  /** Layout rolled once for this round (fresh every round, independent of season). */
  layout: LayoutSpec;
  /** Hero on the left keyboard side (P1, keys A/D/W/F). */
  leftHero: PlayerId;
  /** Hero on the right keyboard side (P2, arrows + Num 0). Always distinct from `leftHero`. */
  rightHero: PlayerId;
}

export interface BrawlHooks {
  updateHud(state: HudState): void;
  finish(result: MatchResult): void;
  isExternallyPaused(): boolean;
  onReady(scene: BrawlScene): void;
}

export interface PlayerSnapshot {
  id: PlayerId;
  x: number;
  y: number;
  vx: number;
  vy: number;
  grounded: boolean;
  alive: boolean;
  hp: number;
  maxHp: number;
  score: number;
  facing: Facing;
  side: ControlSide;
  tag: 'P1' | 'P2';
  /** Render depth of the player sprite (20). */
  depth: number;
  respawnMs: number;
  invulnMs: number;
  spawnInvulnMs: number;
  attacking: boolean;
  attackCooldownMs: number;
  /** Milliseconds without movement/jump input (caps at SLEEPY_IDLE_MS). */
  idleMs: number;
  /** True once idleMs reaches SLEEPY_IDLE_MS: attacks fizzle until movement/jump input wakes the player. */
  sleepy: boolean;
  weapon: string;
  /** Body sprite texture key (photo sprite for Mario/Luigi, procedural hero art for the rest). */
  texture: string;
  /** Body sprite flip (canonical right-facing art is flipped only when facing left). */
  flipX: boolean;
  /** Always-held weapon sprite state (independent image above the body, depth 21). */
  heldVisible: boolean;
  heldTexture: string;
  heldX: number;
  heldY: number;
  heldDepth: number;
  heldFlipX: boolean;
  heldAngle: number;
  heldAlpha: number;
  /** Ground facing cue (hero-coloured chevron at the feet pointing along facing). */
  facingCueX: number;
  facingCueVisible: boolean;
}

export interface EnemySnapshot {
  id: number;
  type: EnemyType;
  hp: number;
  maxHp: number;
  x: number;
  y: number;
  state: EnemyState;
  facing: Facing;
  flying: boolean;
  shyMs: number;
  /** Render depth of the enemy sprite: ground enemies 15, Boo 22 (above players at 20, below nameplates 44 / telegraph 60). */
  depth: number;
  /** Bob-omb only: ms left on the lit fuse (null for other enemies, while spawning and after death/explosion). */
  fuseLeftMs: number | null;
  contact: Record<PlayerId, number>;
}

export interface BobombSnapshotConfig {
  fuseMs: number;
  blastRadius: number;
  playerBlastDamage: number;
  enemyBlastDamage: number;
  spawnChance: number;
  minElapsedMs: number;
  respawnGapMs: number;
  maxAlive: number;
  /** Scene time of the last Bob-omb kill/explosion (frozen by pause), or null if none has left yet. */
  lastLeftElapsedMs: number | null;
}

export interface HeroControlSnapshot {
  side: ControlSide;
  tag: 'P1' | 'P2';
  move: string;
  jump: string;
  attack: string;
}

export interface ProjectileSnapshot {
  id: number;
  owner: PlayerId;
  /** Texture key of the flying projectile (heart or fireball). */
  texture: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  ageMs: number;
  dir: Facing;
  depth: number;
}

export interface BrawlSnapshot {
  timeLeftMs: number;
  elapsedMs: number;
  score: Scores;
  hp: Record<PlayerId, number>;
  maxHp: Record<PlayerId, number>;
  /** Active heroes only (the two on the keyboard sides); inactive heroes are absent. */
  players: Partial<Record<PlayerId, PlayerSnapshot>>;
  /** In-flight hero projectiles (Peach's Heart Wand hearts, Bowser's Fire Flower fireballs). */
  projectiles: ProjectileSnapshot[];
  enemies: EnemySnapshot[];
  liveEnemies: number;
  initialSpawnDone: boolean;
  nextSpawnMs: number;
  /** Bob-omb blast radius in px and the full Bob-omb tuning block for QA assertions. */
  blastRadius: number;
  bobomb: BobombSnapshotConfig;
  resolvedSeason: SeasonId;
  layoutId: LayoutId;
  layoutName: string;
  leftHero: PlayerId;
  rightHero: PlayerId;
  activeHeroes: [PlayerId, PlayerId];
  sides: Record<ControlSide, PlayerId>;
  /** Action labels for the two active heroes (inactive heroes are absent). */
  heroControls: Partial<Record<PlayerId, HeroControlSnapshot>>;
}

interface PlayerState {
  id: PlayerId;
  sprite: Phaser.Physics.Arcade.Sprite;
  /** Always-visible held weapon, drawn above the body (depth 21) and animated in place for attacks. */
  held: Phaser.GameObjects.Image;
  /** Hero-coloured blocky ground chevron at the feet pointing along facing (depth 14, hidden while dead). */
  cue: Phaser.GameObjects.Image;
  plate: Phaser.GameObjects.Container;
  /** Blocky "Zzz" speech bubble shown above the nameplate while sleepy (hidden otherwise). */
  zzz: Phaser.GameObjects.Container;
  facing: Facing;
  hp: number;
  alive: boolean;
  respawnMs: number;
  invulnMs: number;
  spawnInvulnMs: number;
  hurtLockMs: number;
  coyoteMs: number;
  jumpBufferMs: number;
  attackCooldownMs: number;
  attackActiveMs: number;
  attackDir: Facing;
  /** Remaining / total ms of the held-weapon attack animation (windup, strike, recovery). */
  attackAnimMs: number;
  attackAnimTotalMs: number;
  hitIds: Set<number>;
  /** Smooth extra height added to this player's nameplate when both nameplates would overlap. */
  plateLift: number;
  /** Milliseconds without movement/jump input; caps at SLEEPY_IDLE_MS. */
  idleMs: number;
  /** Throttle timer for the sleepy attack fizzle puff + "MOVE TO WAKE!" hint. */
  fizzleMs: number;
  /** Short flash timer right after waking up. */
  wakeFlashMs: number;
  /** Accumulator for drifting "Zzz" particles while asleep. */
  zzzMs: number;
}

interface ProjectileRuntime {
  id: number;
  owner: PlayerId;
  dir: Facing;
  spec: ProjectileSpec;
  state: ProjectileState;
  image: Phaser.GameObjects.Image;
  trail?: Phaser.GameObjects.Particles.ParticleEmitter;
}

interface EnemyRuntime {
  id: number;
  type: EnemyType;
  hp: number;
  maxHp: number;
  contactDamage: number;
  points: number;
  state: EnemyState;
  stateMs: number;
  sprite: Phaser.Physics.Arcade.Sprite;
  facing: Facing;
  staggerMs: number;
  hopMs: number;
  hitFlashMs: number;
  bob: number;
  /** Boo only: remaining shy time after a non-lethal hit (covers face, backs away, no contact windups). */
  shyMs: number;
  /** Boo only: soft ghost trail behind the sprite. */
  trail?: Phaser.GameObjects.Particles.ParticleEmitter;
  /** Bob-omb only: lit fuse remaining in ms (null while spawning, after defuse and after the blast). */
  fuseLeftMs: number | null;
  /** Bob-omb only: ms since the fuse lit (delta-driven, never negative, frozen on pause). */
  fuseClockMs: number;
  /** Bob-omb only: countdown to the next accelerating beep. */
  beepMs: number;
  /** Bob-omb only: accumulated key spin angle in radians. */
  keyAngle: number;
  keyImg: Phaser.GameObjects.Image | null;
  keyGlow: Phaser.GameObjects.Image | null;
  /** Additive red/white pulse over the cube body while the fuse blinks (keeps the art readable). */
  bodyGlow: Phaser.GameObjects.Image | null;
  spark: Phaser.GameObjects.Particles.ParticleEmitter | null;
  /** Bob-omb only: guards against a second blast from the same bomb. */
  exploded: boolean;
  contact: Record<PlayerId, number>;
  hpBar: Phaser.GameObjects.Graphics;
  warnGfx: Phaser.GameObjects.Graphics;
}

interface WeatherParticle {
  img: Phaser.GameObjects.Image;
  x: number;
  y: number;
  vx: number;
  vy: number;
  swayAmp: number;
  swayFreq: number;
  phase: number;
  spin: number;
}

interface Butterfly {
  img: Phaser.GameObjects.Image;
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  speed: number;
  phase: number;
  baseScale: number;
}

const NAME: Record<PlayerId, { label: string; text: string; border: number; float: string }> = {
  mario: { label: 'MARIO', text: '#ff9e96', border: 0xe53935, float: '#ff8a7a' },
  luigi: { label: 'LUIGI', text: '#9be59a', border: 0x2e9e3e, float: '#8ff09a' },
  peach: { label: 'PEACH', text: '#ffb8dd', border: 0xff86c2, float: '#ffc2e2' },
  daisy: { label: 'DAISY', text: '#ffd27a', border: 0xffb52e, float: '#ffe08a' },
  bowser: { label: 'BOWSER', text: '#ffbe7a', border: 0xe8812c, float: '#ffb066' },
  waluigi: { label: 'WALUIGI', text: '#cdb0ff', border: 0x9d6bff, float: '#c9a8ff' },
};

/** Body sprite texture per hero (photo sprites for Mario/Luigi, procedural voxel art for the rest). */
const SPRITE_TEX: Record<PlayerId, string> = {
  mario: 'mario',
  luigi: 'luigi',
  peach: TEX.peach,
  daisy: TEX.daisy,
  bowser: TEX.bowser,
  waluigi: TEX.waluigi,
};

/** Always-held weapon texture per hero (one image per player, depth 21). */
const WEAPON_TEX: Record<PlayerId, string> = {
  mario: TEX.sword,
  luigi: TEX.glove,
  peach: TEX.wand,
  daisy: TEX.hammer,
  bowser: TEX.flower,
  waluigi: TEX.racket,
};

/** Per-hero particle colours for respawns and knockout bursts. */
const HERO_FX: Record<PlayerId, { respawn: number; burst: number[] }> = {
  mario: { respawn: 0xff8a7a, burst: [0x2bb5d6, 0x5b3aa8, 0xff8a7a] },
  luigi: { respawn: 0x8ff09a, burst: [0xf28a2a, 0x2f6df0, 0x8ff09a] },
  peach: { respawn: 0xffb0d9, burst: [0xff86c2, 0xffffff, 0xffd76a] },
  daisy: { respawn: 0xffd27a, burst: [0xffb52e, 0xffffff, 0x4fc98a] },
  bowser: { respawn: 0xffb066, burst: [0xf08a24, 0xffe066, 0x238a3c] },
  waluigi: { respawn: 0xc9a8ff, burst: [0x9d6bff, 0xffd23f, 0xffffff] },
};

/** Accent colour per season for the intro banner and the in-stage chip. */
const SEASON_ACCENT: Record<SeasonId, number> = {
  spring: 0xff8fbd,
  summer: 0xffd23f,
  autumn: 0xf08a2e,
  winter: 0x9fd4ff,
};

const FONT = '"Press Start 2P", monospace';
/** Depth bands: backdrop 0, weather back 2-3, platforms 5, weather front 12, facing cue 14, ground enemies 15-16, Boo trail 19, players 20, held weapons 21, Boo 22-23, attack FX / projectiles 24-26, bursts 30, chip 40, nameplates 44, Zzz bubble 45, floating text 46, telegraph 60, intro banner 75. */
const HELD_DEPTH = 21;
const CUE_DEPTH = 14;
const NAME_DEPTH = 44;
const ZZZ_DEPTH = 45;
const WARN_DEPTH = 60;
/** Boo draws above player sprites (20) but below attack FX (24-26), nameplates (44) and the telegraph (60). */
const BOO_DEPTH = 22;
const BOO_TRAIL_DEPTH = 19;
/** Bob-omb wind-up key (above its ground sprite at 15 / HP pips 16, below players 20) and its fuse spark. */
const BOMB_KEY_GLOW_DEPTH = 16;
const BOMB_KEY_DEPTH = 17;
const BOMB_SPARK_DEPTH = 23;
/** Blast scorch decal sits on platforms (5) below enemies; explosion bursts draw above the telegraph layer (60). */
const SCORCH_DEPTH = 6;
const BOOM_DEPTH = 63;
const CHIP_DEPTH = 40;
const INTRO_DEPTH = 75;
/** Longest frame step the round simulates; larger hitches are dropped instead of teleporting entities. */
const MAX_FRAME_MS = 100;

const GAME_CODES = new Set<string>(GAMEPLAY_KEY_CODES);

export class BrawlScene extends Phaser.Scene {
  private readonly cfg: BrawlConfig;
  private readonly hooks: BrawlHooks;
  private readonly sfx: Sfx;
  /** The two active heroes in side order: [left (P1), right (P2)]. */
  private readonly activeHeroes: [PlayerId, PlayerId];
  private readonly heroSide: Partial<Record<PlayerId, ControlSide>>;

  private playerGroup!: Phaser.Physics.Arcade.Group;
  private enemyGroup!: Phaser.Physics.Arcade.Group;
  private solids!: Phaser.Physics.Arcade.StaticGroup;
  /** Physically held gameplay key codes (the eight mapped codes); actions are derived per side every frame. */
  private held = new Set<string>();
  private inputAttached = false;
  private players: Partial<Record<PlayerId, PlayerState>> = {};
  private enemies: EnemyRuntime[] = [];
  private projectiles: ProjectileRuntime[] = [];
  private weather: WeatherParticle[] = [];
  private butterflies: Butterfly[] = [];

  private nextEnemyId = 1;
  private nextProjectileId = 1;
  private score: Scores = heroMap(0);
  private timeLeftMs: number;
  private elapsedMs = 0;
  private ended = false;
  private initialSpawnDone = false;
  private spawnTimerMs = 0;
  private lastSpawnType: EnemyType | null = null;
  /** Elapsed scene time when the previous Bob-omb was defused or exploded (null = none has left yet). */
  private lastBobombLeftMs: number | null = null;
  private lastTickSec = -1;

  constructor(cfg: BrawlConfig, hooks: BrawlHooks, sfx: Sfx) {
    super(SCENE_KEY);
    this.cfg = cfg;
    this.hooks = hooks;
    this.sfx = sfx;
    this.activeHeroes = [cfg.leftHero, cfg.rightHero];
    this.heroSide = { [cfg.leftHero]: 'left', [cfg.rightHero]: 'right' };
    this.timeLeftMs = clampTimeLeft(cfg.durationSec * 1000);
  }

  // ---------------------------------------------------------------- setup

  preload(): void {
    this.load.image('mario', '/sprites/mario.png');
    this.load.image('luigi', '/sprites/luigi.png');
  }

  create(): void {
    const { season, layout } = this.cfg;
    buildTextures(this, season, layout);
    this.physics.world.gravity.y = GRAVITY;
    this.physics.world.setBounds(WORLD_INSET, -600, VIEW_W - WORLD_INSET * 2, VIEW_H + 600);
    this.cameras.main.setBounds(0, 0, VIEW_W, VIEW_H);
    this.cameras.main.setBackgroundColor(SEASON_INFO[season].sky);

    this.add.image(0, 0, TEX.bg(season, layout.id)).setOrigin(0, 0).setDepth(0);
    this.buildSolids();
    this.buildWeather();

    this.playerGroup = this.physics.add.group();
    this.enemyGroup = this.physics.add.group();
    this.physics.add.collider(this.playerGroup, this.solids);
    // Only ground enemies join enemyGroup; Boo is created outside it so it ignores platforms and gravity.
    this.physics.add.collider(this.enemyGroup, this.solids);

    this.players = {};
    for (const id of this.activeHeroes) this.players[id] = this.makePlayer(id);
    this.buildInput();
    this.buildIntro();
    this.buildStageChip();

    this.pushHud();
    this.hooks.onReady(this);
  }

  private buildSolids(): void {
    const { season, layout } = this.cfg;
    this.solids = this.physics.add.staticGroup();
    const ground = this.solids.create(VIEW_W / 2, GROUND_TOP + (VIEW_H - GROUND_TOP) / 2, TEX.px) as Phaser.Physics.Arcade.Image;
    ground.setVisible(false).setDisplaySize(VIEW_W, VIEW_H - GROUND_TOP).refreshBody();
    layout.platforms.forEach((p, i) => {
      const img = this.solids.create(p.x + p.w / 2, p.y + p.h / 2, TEX.platform(season, layout.id, i)) as Phaser.Physics.Arcade.Image;
      img.setDepth(5);
      const body = img.body as Phaser.Physics.Arcade.StaticBody;
      // one-way: only collide with things landing on the top
      body.checkCollision.down = false;
      body.checkCollision.left = false;
      body.checkCollision.right = false;
    });
  }

  // ---------------------------------------------------------------- intro banner & stage chip

  private blockyRect(g: Phaser.GameObjects.Graphics, x: number, y: number, w: number, h: number, cut: number): void {
    g.fillRect(x + cut, y, w - cut * 2, h);
    g.fillRect(x, y + cut, w, h - cut * 2);
  }

  private buildIntro(): void {
    const intro = roundIntro(this.cfg.season, this.cfg.layout);
    const accent = SEASON_ACCENT[this.cfg.season];
    const container = this.add.container(VIEW_W / 2, 248).setDepth(INTRO_DEPTH).setAlpha(0).setScale(0.86);
    const weatherText = this.add.text(0, -22, intro.weatherLine, { fontFamily: FONT, fontSize: '20px', color: '#fff4d6' }).setOrigin(0.5);
    const layoutText = this.add.text(0, 22, intro.layoutLine, { fontFamily: FONT, fontSize: '36px', color: '#ffe066' }).setOrigin(0.5);
    weatherText.setShadow(3, 3, '#1b140d', 0, true, true);
    layoutText.setShadow(4, 4, '#1b140d', 0, true, true);
    const w = Math.max(weatherText.width + 96, layoutText.width + 110);
    const g = this.add.graphics();
    g.fillStyle(0x0a0705, 0.35);
    this.blockyRect(g, -w / 2 + 6, -56, w, 124, 14);
    g.fillStyle(0x1b140d, 0.94);
    this.blockyRect(g, -w / 2 - 4, -66, w + 8, 132, 14);
    g.fillStyle(accent, 1);
    this.blockyRect(g, -w / 2, -62, w, 124, 12);
    g.fillStyle(0x221913, 0.94);
    this.blockyRect(g, -w / 2 + 5, -57, w - 10, 114, 9);
    g.fillStyle(0xffffff, 0.10);
    g.fillRect(-w / 2 + 18, -52, w - 36, 4);
    container.add([g, weatherText, layoutText]);

    this.tweens.add({ targets: container, alpha: 1, scale: 1, duration: 220, ease: 'Back.easeOut' });
    // The banner is fully gone exactly at INTRO_BANNER_MS, when the sleepy idle grace period ends.
    const bannerFadeMs = 250;
    this.tweens.add({
      targets: container,
      alpha: 0,
      y: container.y - 18,
      delay: INTRO_BANNER_MS - bannerFadeMs,
      duration: bannerFadeMs,
      ease: 'Cubic.easeIn',
      onComplete: () => container.destroy(),
    });

    const go = this.add
      .text(VIEW_W / 2, 322, 'GO!', { fontFamily: FONT, fontSize: '46px', color: '#ffe066', stroke: '#1b140d', strokeThickness: 10 })
      .setOrigin(0.5)
      .setDepth(INTRO_DEPTH)
      .setScale(0.5)
      .setAlpha(0);
    this.tweens.add({ targets: go, alpha: 1, scale: 1, delay: 1360, duration: 220, ease: 'Back.easeOut' });
    this.tweens.add({ targets: go, alpha: 0, y: 282, delay: 2080, duration: 360, ease: 'Cubic.easeIn', onComplete: () => go.destroy() });
  }

  /** Small persistent top-centre plate: season + layout, so players and QA can always see the round's theme. */
  private buildStageChip(): void {
    const text = this.add.text(0, 0, stageChipLabel(this.cfg.season, this.cfg.layout), { fontFamily: FONT, fontSize: '11px', color: '#fff6e0' }).setOrigin(0.5);
    text.setShadow(2, 2, '#000000', 0, true, true);
    const w = Math.ceil(text.width) + 30;
    const g = this.add.graphics();
    g.fillStyle(0x1b140d, 0.86);
    this.blockyRect(g, -w / 2 - 3, -16, w + 6, 32, 7);
    g.fillStyle(SEASON_ACCENT[this.cfg.season], 0.95);
    this.blockyRect(g, -w / 2, -13, w, 26, 6);
    g.fillStyle(0x1b140d, 0.9);
    this.blockyRect(g, -w / 2 + 3, -10, w - 6, 20, 4);
    this.add.container(VIEW_W / 2, 26, [g, text]).setDepth(CHIP_DEPTH).setAlpha(0.92);
  }

  // ---------------------------------------------------------------- ambient weather (cosmetic only)

  private addWeather(
    texture: string,
    depth: number,
    count: number,
    make: (index: number) => Partial<WeatherParticle> & { x?: number; y?: number; vx: number; vy: number; alpha: number; scale: number; tint?: number[]; glow?: boolean },
  ): void {
    for (let i = 0; i < count; i += 1) {
      const def = make(i);
      const img = this.add.image(def.x ?? Math.random() * VIEW_W, def.y ?? Math.random() * VIEW_H, texture).setDepth(depth);
      img.setAlpha(def.alpha).setScale(def.scale);
      if (def.tint && def.tint.length > 0) img.setTint(def.tint[Math.floor(Math.random() * def.tint.length)]!);
      if (def.glow) img.setBlendMode(Phaser.BlendModes.ADD);
      img.rotation = Math.random() * Math.PI * 2;
      this.weather.push({
        img,
        x: img.x,
        y: img.y,
        vx: def.vx,
        vy: def.vy,
        swayAmp: def.swayAmp ?? 0,
        swayFreq: def.swayFreq ?? 1,
        phase: def.phase ?? Math.random() * Math.PI * 2,
        spin: def.spin ?? 0,
      });
    }
  }

  private buildWeather(): void {
    const rnd = (min: number, max: number): number => min + Math.random() * (max - min);
    const W = TEX.weather;
    switch (this.cfg.season) {
      case 'spring': {
        // drifting pink/white petals (behind gameplay) + a light blossom shower (subtle foreground accent)
        this.addWeather(W.petal, 3, 26, () => ({
          y: rnd(-20, VIEW_H),
          vx: rnd(-34, -10),
          vy: rnd(36, 70),
          swayAmp: rnd(18, 40),
          swayFreq: rnd(0.7, 1.5),
          spin: rnd(-2.2, 2.2),
          alpha: rnd(0.8, 0.95),
          scale: rnd(0.85, 1.3),
          tint: [0xffffff, 0xffe3ef, 0xffd0e2, 0xffc0d8],
        }));
        this.addWeather(W.rain, 12, 16, () => ({
          y: rnd(-20, VIEW_H),
          vx: rnd(-70, -40),
          vy: rnd(280, 400),
          alpha: rnd(0.26, 0.38),
          scale: rnd(0.9, 1.2),
        }));
        break;
      }
      case 'summer': {
        // golden pollen / sun sparkles drifting upward on the breeze + a few fluttering butterflies
        this.addWeather(W.spark, 3, 30, () => ({
          y: rnd(0, VIEW_H),
          vx: rnd(6, 22),
          vy: rnd(-30, -12),
          swayAmp: rnd(8, 20),
          swayFreq: rnd(0.8, 1.8),
          spin: rnd(-0.5, 0.5),
          alpha: rnd(0.55, 0.9),
          scale: rnd(0.5, 0.95),
          tint: [0xffffff, 0xfff0a0, 0xffe066],
          glow: true,
        }));
        this.addWeather(W.spark, 12, 8, () => ({
          y: rnd(0, VIEW_H),
          vx: rnd(10, 26),
          vy: rnd(-22, -8),
          swayAmp: rnd(10, 22),
          swayFreq: rnd(0.7, 1.4),
          spin: rnd(-0.6, 0.6),
          alpha: rnd(0.36, 0.5),
          scale: rnd(1.0, 1.5),
          tint: [0xffffff, 0xfff0a0],
          glow: true,
        }));
        const tints = [0xffd84a, 0xff8ac4, 0x9fe0ff];
        for (let i = 0; i < 3; i += 1) {
          const img = this.add.image(0, 0, W.butterfly).setDepth(12).setAlpha(0.9).setTint(tints[i]!).setScale(0.9);
          this.butterflies.push({
            img,
            cx: rnd(240, 1040),
            cy: rnd(190, 420),
            rx: rnd(70, 150),
            ry: rnd(22, 50),
            speed: rnd(0.0005, 0.0008),
            phase: rnd(0, Math.PI * 2),
            baseScale: rnd(0.8, 1.0),
          });
        }
        break;
      }
      case 'autumn': {
        // swirling orange/red/yellow leaves blown across by the wind
        this.addWeather(W.leaf, 3, 26, () => ({
          y: rnd(-20, VIEW_H),
          vx: rnd(-62, -22),
          vy: rnd(40, 80),
          swayAmp: rnd(30, 62),
          swayFreq: rnd(0.9, 2.0),
          spin: rnd(-2.6, 2.6),
          alpha: rnd(0.85, 0.95),
          scale: rnd(0.9, 1.4),
          tint: [0xffffff, 0xffc466, 0xff9a4a, 0xffd870, 0xf07a3a],
        }));
        this.addWeather(W.leaf, 12, 6, () => ({
          y: rnd(-20, VIEW_H),
          vx: rnd(-70, -30),
          vy: rnd(46, 76),
          swayAmp: rnd(36, 58),
          swayFreq: rnd(0.8, 1.5),
          spin: rnd(-2.0, 2.0),
          alpha: rnd(0.4, 0.52),
          scale: rnd(1.5, 1.9),
          tint: [0xffffff, 0xffb04a, 0xf08a3a],
        }));
        break;
      }
      default: {
        // winter: lots of small snowflakes behind gameplay + fewer, bigger, slightly faster flakes in front
        this.addWeather(W.snow, 3, 58, () => ({
          y: rnd(-20, VIEW_H),
          vx: rnd(-18, 4),
          vy: rnd(34, 78),
          swayAmp: rnd(12, 30),
          swayFreq: rnd(0.6, 1.5),
          alpha: rnd(0.72, 0.95),
          scale: rnd(0.55, 1.1),
          tint: [0xffffff, 0xecf6ff, 0xd8ecff],
        }));
        this.addWeather(W.flake, 12, 14, () => ({
          y: rnd(-20, VIEW_H),
          vx: rnd(-24, 2),
          vy: rnd(66, 108),
          swayAmp: rnd(20, 36),
          swayFreq: rnd(0.5, 1.1),
          spin: rnd(-0.8, 0.8),
          alpha: rnd(0.46, 0.58),
          scale: rnd(0.75, 1.15),
        }));
        break;
      }
    }
  }

  private updateWeather(dt: number): void {
    const s = dt / 1000;
    const t = this.elapsedMs / 1000;
    for (const p of this.weather) {
      p.x += (p.vx + Math.sin(t * p.swayFreq + p.phase) * p.swayAmp) * s;
      p.y += p.vy * s;
      if (p.spin !== 0) p.img.rotation += p.spin * s;
      if (p.vy >= 0 && p.y > VIEW_H + 24) {
        p.y = -24;
        p.x = Math.random() * VIEW_W;
      } else if (p.vy < 0 && p.y < -24) {
        p.y = VIEW_H + 24;
        p.x = Math.random() * VIEW_W;
      }
      if (p.x < -34) p.x += VIEW_W + 68;
      else if (p.x > VIEW_W + 34) p.x -= VIEW_W + 68;
      p.img.setPosition(p.x, p.y);
    }
    for (const b of this.butterflies) {
      const a = this.elapsedMs * b.speed + b.phase;
      const x = b.cx + Math.sin(a) * b.rx;
      const y = b.cy + Math.sin(a * 2.1 + 0.7) * b.ry + Math.sin(a * 0.6) * 8;
      const dir = Math.cos(a);
      const flap = 0.35 + 0.65 * Math.abs(Math.sin(this.elapsedMs * 0.018 + b.phase));
      b.img.setPosition(x, y);
      b.img.setFlipX(dir < 0);
      b.img.setScale(b.baseScale * flap, b.baseScale);
      b.img.setAngle(Math.sin(a * 1.3) * 10);
    }
  }

  // ---------------------------------------------------------------- players

  private spriteKeyFor(id: PlayerId): string {
    return SPRITE_TEX[id];
  }

  private weaponTexFor(id: PlayerId): string {
    return WEAPON_TEX[id];
  }

  private makePlayer(id: PlayerId): PlayerState {
    // Spawn/respawn follows the keyboard side (left-side hero = left spawn), not the character.
    const spawn = playerSpawn(this.cfg.leftHero, id);
    const facing: Facing = this.heroSide[id] === 'left' ? 1 : -1;
    const sprite = this.playerGroup.create(spawn.x, spawn.y, this.spriteKeyFor(id)) as Phaser.Physics.Arcade.Sprite;
    sprite.setOrigin(0.5, 1).setDepth(20);
    const scale = PLAYER.spriteH / sprite.height;
    sprite.setScale(scale);
    const body = sprite.body as Body;
    body.updateBounds();
    const bw = Math.round(PLAYER.bodyW / scale);
    const bh = Math.round(PLAYER.bodyH / scale);
    body.setSize(bw, bh, false);
    body.setOffset((sprite.width - bw) / 2, sprite.height - bh);
    sprite.setCollideWorldBounds(true);
    sprite.setFlipX(facing < 0);

    // Always-held weapon (one per hero, reused for the attack animation — never a second floating copy).
    const held = this.add.image(spawn.x, spawn.y, this.weaponTexFor(id)).setDepth(HELD_DEPTH);
    // Ground facing cue: hero-coloured chevron just ahead of the feet, mirrored with facing.
    const cue = this.add.image(spawn.x, spawn.y, TEX.cue).setDepth(CUE_DEPTH).setTint(NAME[id].border);

    // Place the nameplate right away so it never sits at (0, 0) before the first updateVisuals() tick
    // (e.g. when the round boots already paused).
    const plate = this.makeNameplate(id);
    plate.setPosition(spawn.x, spawn.y - PLAYER.bodyH - 56);
    const zzz = this.makeZzzBubble();

    const player: PlayerState = {
      id,
      sprite,
      held,
      cue,
      plate,
      zzz,
      facing,
      hp: PLAYER.maxHp,
      alive: true,
      respawnMs: 0,
      invulnMs: 0,
      spawnInvulnMs: 0,
      hurtLockMs: 0,
      coyoteMs: 0,
      jumpBufferMs: 0,
      attackCooldownMs: 0,
      attackActiveMs: 0,
      attackDir: 1,
      attackAnimMs: 0,
      attackAnimTotalMs: 1,
      hitIds: new Set<number>(),
      plateLift: 0,
      idleMs: 0,
      fizzleMs: 0,
      wakeFlashMs: 0,
      zzzMs: 0,
    };
    this.applyHeldPose(player, 0, false);
    return player;
  }

  /** Positions the held weapon (rest/attack/sleepy/sway pose) and the ground facing cue from live state. */
  private applyHeldPose(p: PlayerState, timeMs: number, sleepy: boolean): void {
    const body = p.sprite.body as Body;
    const grounded = body.blocked.down || body.touching.down;
    // Hitbox-active swings stay locked to attackDir; afterwards the pose follows facing (body flip stays in sync).
    const dir: Facing = p.attackActiveMs > 0 ? p.attackDir : p.facing;
    const attacking = p.attackAnimMs > 0 && p.attackAnimTotalMs > 0;
    const pose = heldWeaponPose(p.id, dir, {
      attackPhase: attacking ? 1 - p.attackAnimMs / p.attackAnimTotalMs : null,
      timeMs,
      speed: Math.abs(body.velocity.x),
      grounded,
      vy: body.velocity.y,
      sleepy,
    });
    p.held
      .setPosition(Math.round(p.sprite.x + pose.x), Math.round(p.sprite.y + pose.y))
      .setAngle(pose.angleDeg)
      .setFlipX(pose.flipX)
      .setScale(pose.scale);
    p.cue
      .setPosition(Math.round(p.sprite.x + p.facing * FACING_CUE.offsetX), Math.round(p.sprite.y + FACING_CUE.offsetY))
      .setFlipX(p.facing < 0);
  }

  /** Blocky grey-blue "Zzz" bubble shown above the nameplate while a player is sleepy. */
  private makeZzzBubble(): Phaser.GameObjects.Container {
    const w = 60;
    const h = 28;
    const g = this.add.graphics();
    const plate = (x: number, y: number, pw: number, ph: number, cut: number) => this.blockyRect(g, x, y, pw, ph, cut);
    g.fillStyle(0x0a0705, 0.45);
    plate(-w / 2 + 3, -h / 2 + 5, w, h, 6);
    g.fillStyle(0x1b140d, 1);
    plate(-w / 2 - 3, -h / 2 - 3, w + 6, h + 6, 6);
    g.fillStyle(0x7d8ba6, 1);
    plate(-w / 2, -h / 2, w, h, 4);
    g.fillStyle(0x232c3d, 1);
    plate(-w / 2 + 4, -h / 2 + 4, w - 8, h - 8, 3);
    g.fillStyle(0xffffff, 0.12);
    g.fillRect(-w / 2 + 8, -h / 2 + 5, w - 16, 3);
    // small blocky bubbles trailing off the top-right corner
    g.fillStyle(0x1b140d, 1);
    g.fillRect(w / 2 - 4, -h / 2 - 12, 10, 10);
    g.fillRect(w / 2 + 6, -h / 2 - 22, 8, 8);
    g.fillStyle(0xaab7d0, 1);
    g.fillRect(w / 2 - 2, -h / 2 - 10, 6, 6);
    g.fillRect(w / 2 + 8, -h / 2 - 20, 4, 4);
    const label = this.add
      .text(0, 0, 'Zzz', { fontFamily: FONT, fontSize: '11px', color: '#eaf1ff' })
      .setOrigin(0.5, 0.5);
    label.setShadow(2, 2, '#0a0d14', 0, true, true);
    return this.add.container(0, 0, [g, label]).setDepth(ZZZ_DEPTH).setVisible(false);
  }

  private makeNameplate(id: PlayerId): Phaser.GameObjects.Container {
    const info = NAME[id];
    const side = this.heroSide[id]!;
    const tag = heroTag(side);
    const text = this.add
      .text(11, -1, info.label, { fontFamily: FONT, fontSize: '13px', color: info.text })
      .setOrigin(0.5, 0.5);
    text.setShadow(2, 2, '#000000', 0, true, true);
    const w = Math.ceil(text.width) + 50;
    const h = 26;
    const g = this.add.graphics();
    const plate = (x: number, y: number, pw: number, ph: number, cut: number) => this.blockyRect(g, x, y, pw, ph, cut);
    // drop shadow
    g.fillStyle(0x0a0705, 0.5);
    plate(-w / 2 + 3, -h / 2 + 5, w + 6, h + 6, 6);
    // ink frame + team-colour border + dark fill
    g.fillStyle(0x1b140d, 1);
    plate(-w / 2 - 3, -h / 2 - 3, w + 6, h + 6, 6);
    g.fillStyle(info.border, 1);
    plate(-w / 2, -h / 2, w, h, 4);
    g.fillStyle(0x221913, 1);
    plate(-w / 2 + 4, -h / 2 + 4, w - 8, h - 8, 3);
    // top gloss
    g.fillStyle(0xffffff, 0.12);
    g.fillRect(-w / 2 + 8, -h / 2 + 5, w - 16, 3);
    // blocky pointer
    g.fillStyle(0x1b140d, 1);
    g.fillRect(-8, h / 2 + 2, 16, 8);
    g.fillRect(-4, h / 2 + 10, 8, 4);
    g.fillStyle(info.border, 1);
    g.fillRect(-5, h / 2 + 3, 10, 5);
    g.fillStyle(0x221913, 1);
    g.fillRect(-5, h / 2 + 8, 10, 3);
    // P1 / P2 side badge (derived from leftHero, so it always tells the truth, swapped or not)
    const bx = -w / 2 + 6;
    g.fillStyle(0x0a0705, 1);
    plate(bx - 1, -11, 30, 22, 4);
    g.fillStyle(side === 'left' ? 0xffd23f : 0x5fb8f0, 1);
    plate(bx + 1, -9, 26, 18, 3);
    g.fillStyle(0x221913, 1);
    g.fillRect(bx + 4, -8, 20, 16);
    const badge = this.add
      .text(bx + 14, -1, tag, { fontFamily: FONT, fontSize: '9px', color: side === 'left' ? '#ffe066' : '#bfe6ff' })
      .setOrigin(0.5, 0.5);
    return this.add.container(0, 0, [g, badge, text]).setDepth(NAME_DEPTH);
  }

  /**
   * The engine calls preventDefault() on arrow keys at document level, and Phaser's own keyboard
   * plugin ignores already-prevented events. So input is tracked here with capture-phase window
   * listeners, which see every key before the engine's scroll guard runs.
   * Right-side attack is Numpad 0 (`Numpad0`, layout-independent physical code; works with NumLock on or off).
   * Ctrl is not a gameplay key, so Ctrl chords (including Ctrl+P) are left to the browser.
   */
  private buildInput(): void {
    if (this.inputAttached) return;
    this.inputAttached = true;
    window.addEventListener('keydown', this.onKeyDown, true);
    window.addEventListener('keyup', this.onKeyUp, true);
    window.addEventListener('blur', this.onWindowBlur);
    this.events.on(Phaser.Scenes.Events.PAUSE, this.onScenePause, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, this.detachInput, this);
  }

  private detachInput(): void {
    if (!this.inputAttached) return;
    this.inputAttached = false;
    window.removeEventListener('keydown', this.onKeyDown, true);
    window.removeEventListener('keyup', this.onKeyUp, true);
    window.removeEventListener('blur', this.onWindowBlur);
    this.events.off(Phaser.Scenes.Events.PAUSE, this.onScenePause, this);
    this.held.clear();
  }

  private readonly onScenePause = (): void => {
    // Never leave a held key stuck while the scene is paused.
    this.held.clear();
  };

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    // Gameplay keys are all unmodified; Ctrl/Meta/Alt chords belong to the browser (e.g. Ctrl+P prints).
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const code = event.code;
    if (!GAME_CODES.has(code)) return;
    // While paused the listener stays attached for keyup, but does not record or prevent anything.
    if (!this.scene.isActive()) return;
    this.held.add(code);
    // Stop browser defaults on every mapped gameplay key (Numpad0, F, WASD, arrows). Plain P/Escape are not mapped.
    event.preventDefault();
  };

  private readonly onKeyUp = (event: KeyboardEvent): void => {
    this.held.delete(event.code);
  };

  private readonly onWindowBlur = (): void => {
    this.held.clear();
  };

  // ---------------------------------------------------------------- main loop

  update(_time: number, delta: number): void {
    if (this.ended) return;
    // Safety net for pauses requested while the scene was still booting (before Phaser marked it PAUSED).
    if (this.hooks.isExternallyPaused()) return;
    // Clamp delta so a hitch or resume can never teleport the round clock or combat timers.
    const dt = Math.min(Math.max(Number.isFinite(delta) ? delta : 0, 0), MAX_FRAME_MS);

    this.timeLeftMs = advanceClock(this.timeLeftMs, dt);
    if (this.timeLeftMs <= 0) {
      this.endRound();
      return;
    }
    if (isFinalTenSeconds(this.timeLeftMs)) {
      const sec = secondsLeftRoundedUp(this.timeLeftMs);
      if (sec !== this.lastTickSec) {
        this.lastTickSec = sec;
        this.sfx.tick(sec <= 3);
      }
    }

    this.elapsedMs += dt;
    this.updateWeather(dt);
    this.updateSpawns(dt);
    this.updatePlayers(dt);
    this.updateProjectiles(dt);
    this.updateEnemies(dt);
    this.updateContacts(dt);
    this.updateVisuals(dt);
    this.pushHud();
  }

  // ---------------------------------------------------------------- spawning

  private liveEnemies(): EnemyRuntime[] {
    return this.enemies.filter((e) => e.state !== 'dying');
  }

  private playerAnchors(): number[] {
    return this.activeHeroes.map((id) => {
      const p = this.players[id]!;
      return p.alive ? p.sprite.x : playerSpawn(this.cfg.leftHero, id).x;
    });
  }

  private updateSpawns(dt: number): void {
    if (!this.initialSpawnDone) {
      if (this.elapsedMs >= SPAWN.startDelayMs) {
        this.initialSpawnDone = true;
        this.spawnEnemy('turtle');
        this.spawnEnemy('mushroom');
        this.lastSpawnType = 'mushroom';
        this.spawnTimerMs = nextSpawnDelay();
      }
      return;
    }
    this.spawnTimerMs -= dt;
    if (this.spawnTimerMs > 0) return;
    const live = this.liveEnemies();
    if (live.length >= SPAWN.cap) {
      this.spawnTimerMs = SPAWN.retryMs;
      return;
    }
    const counts: Record<EnemyType, number> = { turtle: 0, mushroom: 0, boo: 0, bobomb: 0 };
    for (const e of live) counts[e.type] += 1;
    // Rare Bob-omb roll first (only when eligible); base rotation continues unchanged when it does not fire.
    const type = pickSpawnType(counts, this.lastSpawnType, Math.random, {
      elapsedMs: this.elapsedMs,
      bobombAlive: counts.bobomb > 0,
      sinceBobombLeftMs: this.lastBobombLeftMs === null ? Infinity : this.elapsedMs - this.lastBobombLeftMs,
    });
    if (this.spawnEnemy(type)) {
      if (type !== 'bobomb') this.lastSpawnType = type;
      this.spawnTimerMs = nextSpawnDelay();
    } else {
      this.spawnTimerMs = SPAWN.retryMs;
    }
  }

  /** Gameplay spawn: picks a valid spot away from players and runs the puff telegraph. */
  private spawnEnemy(type: EnemyType): boolean {
    const anchors = this.playerAnchors();
    const others = this.liveEnemies().map((e) => ({ x: e.sprite.x, y: e.sprite.y }));
    if (type === 'boo') {
      const air = pickAirSpawnPoint(this.cfg.layout, anchors, others);
      if (!air) return false;
      this.addEnemy(type, air.x, air.y, 'spawning');
      return true;
    }
    const point = pickSpawnPoint(this.cfg.layout, anchors, others);
    if (!point) return false;
    this.addEnemy(type, point.x, point.y, 'spawning');
    return true;
  }

  private addEnemy(type: EnemyType, x: number, y: number, state: EnemyState): EnemyRuntime {
    const motion = ENEMY_MOTION[type];
    const stats = enemyStats(this.cfg.difficulty, type);
    const isBoo = type === 'boo';
    let sprite: Phaser.Physics.Arcade.Sprite;
    let trail: Phaser.GameObjects.Particles.ParticleEmitter | undefined;
    if (isBoo) {
      // Boo's (x, y) is its body centre. It is deliberately NOT in enemyGroup: no platform collider.
      sprite = this.physics.add.sprite(x, y, TEX.boo);
      // Boo renders in front of player sprites (20) so its face / shy hands stay visible while latched on a player,
      // but still below attack FX (24-26), nameplates (44), floating text (46) and the telegraph (60).
      sprite.setOrigin(0.5, 0.5).setDepth(BOO_DEPTH);
      const body = sprite.body as Body;
      body.setAllowGravity(false);
      body.setSize(motion.bodyW, motion.bodyH, false);
      body.setOffset((sprite.width - motion.bodyW) / 2, (sprite.height - motion.bodyH) / 2);
      trail = this.add
        .particles(0, 0, TEX.soft, {
          follow: sprite,
          followOffset: { x: 0, y: 10 },
          frequency: 120,
          lifespan: 430,
          quantity: 1,
          speed: { min: 4, max: 18 },
          alpha: { start: 0.5, end: 0 },
          scale: { start: 0.55, end: 0.15 },
          tint: 0xbfe0ff,
          blendMode: Phaser.BlendModes.ADD,
        })
        .setDepth(BOO_TRAIL_DEPTH);
      trail.stop();
    } else {
      const groundTex = type === 'turtle' ? TEX.turtle : type === 'mushroom' ? TEX.mushroom : TEX.bobomb;
      sprite = this.enemyGroup.create(x, y, groundTex) as Phaser.Physics.Arcade.Sprite;
      sprite.setOrigin(0.5, 1).setDepth(15);
      const body = sprite.body as Body;
      body.setSize(motion.bodyW, motion.bodyH, false);
      body.setOffset((sprite.width - motion.bodyW) / 2, sprite.height - motion.bodyH);
      sprite.setCollideWorldBounds(true);
    }

    const isBomb = type === 'bobomb';
    let keyImg: Phaser.GameObjects.Image | null = null;
    let keyGlow: Phaser.GameObjects.Image | null = null;
    let bodyGlow: Phaser.GameObjects.Image | null = null;
    let spark: Phaser.GameObjects.Particles.ParticleEmitter | null = null;
    if (isBomb) {
      // Additive pulse mask over the cube body (depth 16, above the ground sprite at 15, below the key at 17).
      bodyGlow = this.add.image(x, y - 50, TEX.bombGlow).setDepth(16).setBlendMode(Phaser.BlendModes.ADD).setTint(0xff5a3c).setAlpha(0);
      // The cyan wind-up key is its own image so it can spin/glow; the soft additive halo sits behind its bow.
      keyGlow = this.add
        .image(x + BOBOMB_ART.keyAnchor.x + 20, y + BOBOMB_ART.keyAnchor.y, TEX.soft)
        .setDepth(BOMB_KEY_GLOW_DEPTH)
        .setTint(0x5fe6ff)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setAlpha(0)
        .setScale(1.6);
      keyImg = this.add.image(x + BOBOMB_ART.keyAnchor.x, y + BOBOMB_ART.keyAnchor.y, TEX.bobombKey).setOrigin(0.06, 0.5).setDepth(BOMB_KEY_DEPTH);
      spark = this.add
        .particles(0, 0, TEX.px, {
          follow: sprite,
          followOffset: { x: BOBOMB_ART.fuseTip.x, y: BOBOMB_ART.fuseTip.y },
          frequency: 42,
          lifespan: 360,
          quantity: 1,
          speed: { min: 14, max: 58 },
          angle: { min: 200, max: 340 },
          gravityY: 170,
          alpha: { start: 1, end: 0 },
          scale: { start: 0.6, end: 0.12 },
          tint: [0xffffff, 0xffe066, 0xffb02e, 0xff6a3c],
          blendMode: Phaser.BlendModes.ADD,
        })
        .setDepth(BOMB_SPARK_DEPTH);
      spark.stop();
    }

    const enemy: EnemyRuntime = {
      id: this.nextEnemyId++,
      type,
      hp: stats.hp,
      maxHp: stats.hp,
      contactDamage: stats.contactDamage,
      points: stats.points,
      state,
      stateMs: state === 'spawning' ? SPAWN.telegraphMs : 0,
      sprite,
      facing: this.playerAnchors()[0]! < x ? -1 : 1,
      staggerMs: 0,
      hopMs: 700 + Math.random() * 1400,
      hitFlashMs: 0,
      bob: Math.random() * 1000,
      shyMs: 0,
      trail,
      fuseLeftMs: null,
      fuseClockMs: 0,
      beepMs: 0,
      keyAngle: 0,
      keyImg,
      keyGlow,
      bodyGlow,
      spark,
      exploded: false,
      contact: heroMap(0),
      // Boo's HP pips sit above its sprite (and above the player it is latched on); ground enemies keep depth 16.
      hpBar: this.add.graphics().setDepth(isBoo ? BOO_DEPTH + 1 : 16),
      warnGfx: this.add.graphics().setDepth(WARN_DEPTH),
    };

    if (state === 'spawning') {
      (sprite.body as Body).enable = false;
      sprite.setAlpha(0.45);
      if (isBoo) {
        this.sfx.booAppear();
        this.burst(x, y, 12, [0xffffff, 0xcfe8ff, 0xa9d4ff], { speedMin: 40, speedMax: 130, lifespanMin: 260, lifespanMax: 500, gravity: -30, sizeStart: 1.4 });
      } else {
        this.sfx.puff();
        this.burst(x, y - 28, 10, isBomb ? [0xffffff, 0xffe066, 0x5fe6ff] : 0xffffff, { speedMin: 40, speedMax: 130, lifespanMin: 260, lifespanMax: 480, gravity: -30, sizeStart: 1.5 });
      }
    } else if (trail) {
      trail.start();
    }
    this.enemies.push(enemy);
    // A debug-spawned Bob-omb starts active, so its fuse lights right away; natural spawns light it after the puff.
    if (isBomb && state === 'active') this.lightBobombFuse(enemy);
    return enemy;
  }

  private lightBobombFuse(e: EnemyRuntime): void {
    e.fuseLeftMs = BOBOMB.fuseMs;
    e.fuseClockMs = 0;
    e.beepMs = 0;
    e.keyAngle = 0;
    e.spark?.start();
    this.sfx.ignite();
  }

  /** Stops a Bob-omb fuse for good (defused, blast-killed or exploded) and starts the respawn gap clock. */
  private cancelBobombFuse(e: EnemyRuntime): void {
    if (e.type !== 'bobomb') return;
    if (e.fuseLeftMs !== null) {
      e.fuseLeftMs = null;
      this.lastBobombLeftMs = this.elapsedMs;
    }
    e.spark?.stop();
    e.keyGlow?.setAlpha(0);
    e.bodyGlow?.setAlpha(0);
  }

  private removeEnemy(enemy: EnemyRuntime): void {
    this.enemies = this.enemies.filter((e) => e !== enemy);
    enemy.trail?.destroy();
    enemy.spark?.destroy();
    enemy.keyGlow?.destroy();
    enemy.keyImg?.destroy();
    enemy.bodyGlow?.destroy();
    enemy.hpBar.destroy();
    enemy.warnGfx.destroy();
    enemy.sprite.destroy();
  }

  private removeAllEnemies(): void {
    for (const e of [...this.enemies]) this.removeEnemy(e);
  }

  private removeProjectile(proj: ProjectileRuntime): void {
    this.projectiles = this.projectiles.filter((p) => p !== proj);
    proj.trail?.destroy();
    proj.image.destroy();
  }

  private removeAllProjectiles(): void {
    for (const proj of [...this.projectiles]) this.removeProjectile(proj);
  }

  // ---------------------------------------------------------------- players

  private updatePlayers(dt: number): void {
    const input = heroInput(this.held, this.cfg);
    for (const id of this.activeHeroes) {
      const p = this.players[id]!;
      if (!p.alive) {
        // Dead/respawning players never accumulate idle time; respawn resets the timer.
        p.respawnMs -= dt;
        if (p.respawnMs <= 0) this.respawnPlayer(p);
        continue;
      }
      p.invulnMs = Math.max(0, p.invulnMs - dt);
      p.spawnInvulnMs = Math.max(0, p.spawnInvulnMs - dt);
      p.hurtLockMs = Math.max(0, p.hurtLockMs - dt);
      p.attackCooldownMs = Math.max(0, p.attackCooldownMs - dt);
      p.attackActiveMs = Math.max(0, p.attackActiveMs - dt);
      p.attackAnimMs = Math.max(0, p.attackAnimMs - dt);
      p.fizzleMs = Math.max(0, p.fizzleMs - dt);
      p.wakeFlashMs = Math.max(0, p.wakeFlashMs - dt);

      const body = p.sprite.body as Body;
      const actions = input[id];
      const left = actions.left;
      const right = actions.right;
      const jumpHeld = actions.jump;
      const attackHeld = actions.attack;
      const grounded = body.blocked.down || body.touching.down;

      // Sleepy rule: only real movement/jump intent resets the idle timer; holding attack never does,
      // and holding both opposite directions cancels out (net horizontal input 0) so it is not activity.
      const move = (right ? 1 : 0) - (left ? 1 : 0);
      const activeInput = hasActiveInput(actions);
      // Intro grace: the idle timer stays at 0 until the season/layout banner has finished.
      const inIntroGrace = this.elapsedMs < INTRO_BANNER_MS;
      const wasSleepy = isSleepy(p.idleMs);
      p.idleMs = inIntroGrace ? 0 : advanceIdle(p.idleMs, activeInput, dt);
      const sleepy = isSleepy(p.idleMs);
      if (wasSleepy && !sleepy) this.wakeUp(p);

      // Facing follows net movement before any attack starts this frame, so a same-frame reverse + attack
      // swings/fires in the new direction; it never flips mid-swing and never while hurt-locked.
      if (p.hurtLockMs <= 0 && move !== 0 && p.attackActiveMs <= 0) p.facing = move > 0 ? 1 : -1;

      // attacking: holding the key repeats as soon as the cooldown ends; sleepy attacks fizzle harmlessly
      if (attackHeld && p.attackCooldownMs <= 0) {
        if (sleepy) this.fizzleAttack(p);
        else this.startAttack(p);
      }

      if (p.hurtLockMs <= 0) {
        const speed = PLAYER.speed * (p.attackActiveMs > 0 ? PLAYER.attackMoveFactor : 1);
        body.setVelocityX(move * speed);
      }

      // coyote time + jump buffer (holding jump keeps the buffer topped up for auto-hops)
      if (grounded && body.velocity.y >= 0) p.coyoteMs = PLAYER.coyoteMs;
      else p.coyoteMs = Math.max(0, p.coyoteMs - dt);
      if (jumpHeld) p.jumpBufferMs = PLAYER.jumpBufferMs;
      else p.jumpBufferMs = Math.max(0, p.jumpBufferMs - dt);

      if (p.jumpBufferMs > 0 && p.coyoteMs > 0 && p.hurtLockMs <= 0) {
        body.setVelocityY(PLAYER.jumpVelocity);
        p.jumpBufferMs = 0;
        p.coyoteMs = 0;
        this.sfx.jump();
        this.burst(p.sprite.x, p.sprite.y - 4, 5, 0xf6ead0, { speedMin: 30, speedMax: 95, angleMin: 190, angleMax: 350, lifespanMin: 150, lifespanMax: 280, gravity: -40, sizeStart: 1 });
      }

      if (p.attackActiveMs > 0 && WEAPONS[id].kind === 'melee') this.processAttackHits(p);
    }
  }

  /**
   * Movement/jump input ended a sleepy spell: clear the fizzle-hint throttle and flash awake. The attack
   * cooldown is not touched here — after 2500 ms idle it is already 0, so a still-held attack key fires on
   * the next frame if the cooldown is ready.
   */
  private wakeUp(p: PlayerState): void {
    p.fizzleMs = 0;
    p.wakeFlashMs = 180;
    this.burst(p.sprite.x, p.sprite.y - 78, 8, [0xffffff, 0xfff3b0, 0xbfe0ff], { speedMin: 50, speedMax: 160, lifespanMin: 180, lifespanMax: 320, gravity: -120, sizeStart: 1 });
    this.sfx.puff();
  }

  /** Attack attempt while sleepy: no swing, no damage, no projectile — just a throttled grey puff and hint. */
  private fizzleAttack(p: PlayerState): void {
    if (p.fizzleMs > 0) return;
    p.fizzleMs = SLEEPY_HINT_MS;
    const dir = p.facing;
    // Fizzle puff comes off the (drooped) held weapon rather than empty air.
    const cx = Math.round(p.held.x);
    const cy = Math.round(p.held.y);
    const puff = this.add.image(cx, cy, TEX.soft).setDepth(25).setTint(0xb7c1d4).setAlpha(0.9).setScale(0.7);
    this.tweens.add({ targets: puff, scale: 1.7, alpha: 0, x: cx + dir * 14, duration: 240, ease: 'Cubic.easeOut', onComplete: () => puff.destroy() });
    this.burst(cx, cy, 6, [0xc9d2e4, 0x9aa6bd, 0xffffff], { speedMin: 25, speedMax: 85, lifespanMin: 160, lifespanMax: 320, gravity: -80, sizeStart: 1.1 });
    const top = (p.sprite.body as Body).top;
    this.floatText(p.sprite.x, Math.max(28, top - 160), 'MOVE TO WAKE!', '#ffe066', 12, 26, 820);
    this.sfx.fizzle();
  }

  private startAttack(p: PlayerState): void {
    const spec = WEAPONS[p.id];
    p.attackCooldownMs = spec.cooldownMs;
    p.attackActiveMs = spec.activeMs;
    p.attackAnimMs = HELD_WEAPONS[p.id].attackAnimMs;
    p.attackAnimTotalMs = HELD_WEAPONS[p.id].attackAnimMs;
    p.attackDir = p.facing;
    p.hitIds.clear();
    switch (p.id) {
      case 'mario':
        this.spawnSwordSwing(p, spec);
        this.sfx.slash();
        break;
      case 'luigi':
        this.spawnGlovePunch(p);
        this.sfx.whoosh();
        break;
      case 'peach':
        this.spawnWandCast(p);
        this.spawnHeroProjectile(p, spec);
        break;
      case 'daisy':
        this.spawnHammerSmash(p, spec);
        this.sfx.hammer();
        break;
      case 'bowser':
        this.spawnFlowerCast(p);
        this.spawnHeroProjectile(p, spec);
        break;
      case 'waluigi':
        this.spawnRacketSwing(p, spec);
        this.sfx.racket();
        break;
    }
    if (spec.kind === 'melee') this.processAttackHits(p);
  }

  private processAttackHits(p: PlayerState): void {
    const spec = WEAPONS[p.id];
    if (spec.kind !== 'melee') return;
    const box = attackBox(this.rectOf(p.sprite), p.attackDir, spec.reach);
    for (const e of [...this.enemies]) {
      if (e.state !== 'active' || p.hitIds.has(e.id)) continue;
      if (!rectsOverlap(box, this.rectOf(e.sprite))) continue;
      p.hitIds.add(e.id);
      this.hitEnemy(e, spec.damage, p.id, p.attackDir);
    }
  }

  private spawnSwordSwing(p: PlayerState, spec: WeaponSpec): void {
    const dir = p.attackDir;
    const bx = p.sprite.x;
    const by = p.sprite.y;
    // The held sword itself swings via applyHeldPose(); this only adds the arc and whoosh streak.
    const slash = this.add.image(bx + dir * 40, by - 64, TEX.slash).setDepth(25).setFlipX(dir < 0);
    slash.setAlpha(1).setScale(0.8).setAngle(-32 * dir);
    this.tweens.add({ targets: slash, scale: 1.22, angle: 16 * dir, duration: 250, ease: 'Cubic.easeOut', onComplete: () => slash.destroy() });
    this.tweens.add({ targets: slash, alpha: 0, delay: 130, duration: 130, ease: 'Cubic.easeIn' });
    // little whoosh streak at the front
    const spark = this.add.image(bx + dir * (spec.reach - 20), by - 64, TEX.px).setDepth(25).setTint(0xd8f6ff).setAlpha(0.7);
    spark.setDisplaySize(10, 64).setAngle(18 * dir);
    this.tweens.add({ targets: spark, alpha: 0, scaleX: 2, x: spark.x + dir * 14, duration: 150, onComplete: () => spark.destroy() });
  }

  /** Luigi's worn glove thrusts forward via applyHeldPose(); this only adds the shockwave and streak. */
  private spawnGlovePunch(p: PlayerState): void {
    const dir = p.attackDir;
    const bx = p.sprite.x;
    const by = p.sprite.y;
    // expanding blocky shockwave
    const shock = this.add.image(bx + dir * 58, by - 62, TEX.shock).setDepth(24).setFlipX(dir < 0);
    shock.setScale(0.45).setAlpha(1);
    this.tweens.add({ targets: shock, scale: 1.15, alpha: 0, x: shock.x + dir * 18, duration: 300, ease: 'Cubic.easeOut', onComplete: () => shock.destroy() });
    const streak = this.add.image(bx + dir * 36, by - 60, TEX.px).setDepth(25).setTint(0x9fd0ff).setAlpha(0.75);
    streak.setDisplaySize(10, 46).setAngle(90);
    this.tweens.add({ targets: streak, alpha: 0, scaleX: 1.8, scaleY: 1.5, x: streak.x + dir * 30, duration: 140, onComplete: () => streak.destroy() });
  }

  /** Peach's held wand raises/waves via applyHeldPose(); this only adds the cast flash + sparkles. */
  private spawnWandCast(p: PlayerState): void {
    const dir = p.attackDir;
    const bx = p.sprite.x;
    const by = p.sprite.y;
    const flash = this.add.image(bx + dir * 46, by - 78, TEX.soft).setDepth(25).setTint(0xffc2e2).setAlpha(0.95).setScale(0.5);
    this.tweens.add({ targets: flash, scale: 1.25, alpha: 0, duration: 220, ease: 'Cubic.easeOut', onComplete: () => flash.destroy() });
    this.burst(bx + dir * 42, by - 74, 5, [0xffb8dd, 0xffffff, 0xff86c2], { speedMin: 30, speedMax: 110, lifespanMin: 150, lifespanMax: 300, gravity: -60, sizeStart: 0.9 });
  }

  /** Per-hero projectile look: texture, trail tint and impact FX colours (Peach heart / Bowser fireball). */
  private projectileLook(owner: PlayerId): {
    texture: string;
    flipX: boolean;
    trailTint: number[];
    hitTint: number;
    missTint: number;
    hitColors: number[];
    missColors: number[];
  } {
    if (owner === 'bowser') {
      return {
        texture: TEX.fireball,
        flipX: true,
        trailTint: [0xffe066, 0xff9a2e, 0xf0512a],
        hitTint: 0xff9a2e,
        missTint: 0xffc266,
        hitColors: [0xffe066, 0xff9a2e, 0xffffff, 0xf0512a],
        missColors: [0xffc266, 0xffe066],
      };
    }
    return {
      texture: TEX.heart,
      flipX: false,
      trailTint: [0xffc2e2, 0xffffff, 0xff86c2],
      hitTint: 0xff86c2,
      missTint: 0xffd0e8,
      hitColors: [0xff86c2, 0xffffff, 0xffe066, 0xff5fa8],
      missColors: [0xffd0e8, 0xffffff],
    };
  }

  /**
   * Generic hero projectile (Peach's heart, Bowser's fireball): straight, no gravity, hits the first active
   * enemy once and despawns. The held weapon animates in place; no duplicate weapon image is spawned.
   */
  private spawnHeroProjectile(p: PlayerState, spec: WeaponSpec): void {
    const pspec = spec.projectile;
    if (!pspec) return;
    const look = this.projectileLook(p.id);
    const state = spawnProjectile(this.rectOf(p.sprite), p.facing, pspec);
    const image = this.add.image(Math.round(state.x), Math.round(state.y), look.texture).setDepth(25);
    if (look.flipX) image.setFlipX(p.facing < 0);
    const trail = this.add
      .particles(0, 0, TEX.px, {
        follow: image,
        followOffset: { x: -p.facing * 8, y: 0 },
        frequency: p.id === 'bowser' ? 30 : 38,
        lifespan: p.id === 'bowser' ? 280 : 260,
        quantity: 1,
        speed: { min: 8, max: 34 },
        alpha: { start: 0.85, end: 0 },
        scale: { start: p.id === 'bowser' ? 0.75 : 0.6, end: 0.14 },
        tint: look.trailTint,
      })
      .setDepth(24);
    this.projectiles.push({
      id: this.nextProjectileId++,
      owner: p.id,
      dir: p.facing,
      spec: pspec,
      state,
      image,
      trail,
    });
    if (p.id === 'bowser') this.sfx.fire();
    else this.sfx.wand();
  }

  private updateProjectiles(dt: number): void {
    for (const proj of [...this.projectiles]) {
      const next = advanceProjectile(proj.state, dt, proj.spec);
      proj.state = { x: next.x, y: next.y, vx: next.vx, vy: next.vy, ageMs: next.ageMs };
      proj.image.setPosition(Math.round(proj.state.x), Math.round(proj.state.y));
      const box = projectileRect(proj.state.x, proj.state.y, proj.spec);
      let hit: EnemyRuntime | null = null;
      for (const e of this.enemies) {
        if (e.state !== 'active') continue;
        if (rectsOverlap(box, this.rectOf(e.sprite))) {
          hit = e;
          break;
        }
      }
      if (hit) {
        // Despawns on the first enemy hit; no friendly fire and no double hits.
        const spec = WEAPONS[proj.owner];
        this.removeProjectile(proj);
        this.hitEnemy(hit, spec.damage, proj.owner, proj.dir);
        this.projectileImpactFx(proj.owner, proj.state.x, proj.state.y, true);
      } else if (next.expired) {
        this.removeProjectile(proj);
        this.projectileImpactFx(proj.owner, proj.state.x, proj.state.y, false);
      }
    }
  }

  private projectileImpactFx(owner: PlayerId, x: number, y: number, hit: boolean): void {
    const look = this.projectileLook(owner);
    const fx = this.add.image(x, y, TEX.soft).setDepth(25).setTint(hit ? look.hitTint : look.missTint).setAlpha(0.9).setScale(0.6);
    this.tweens.add({ targets: fx, scale: hit ? 1.9 : 1.2, alpha: 0, duration: hit ? 220 : 160, ease: 'Cubic.easeOut', onComplete: () => fx.destroy() });
    this.burst(
      x,
      y,
      hit ? 14 : 6,
      hit ? look.hitColors : look.missColors,
      { speedMin: hit ? 80 : 30, speedMax: hit ? 240 : 90, lifespanMin: 180, lifespanMax: hit ? 420 : 260, gravity: hit ? 260 : -60, sizeStart: 1.0 },
    );
    if (owner === 'bowser') {
      // Extra blocky ember poof ring so fireball impacts read apart from Peach's heart sparkles.
      const poof = this.add.image(x, y, TEX.soft).setDepth(25).setTint(hit ? 0xffe066 : 0xf08a24).setAlpha(0.85).setScale(hit ? 0.5 : 0.35);
      this.tweens.add({ targets: poof, scale: hit ? 1.5 : 0.9, alpha: 0, duration: hit ? 240 : 180, ease: 'Cubic.easeOut', onComplete: () => poof.destroy() });
    }
  }

  /** Bowser's held Fire Flower raises/pulses via applyHeldPose(); this adds the flame flash + embers. */
  private spawnFlowerCast(p: PlayerState): void {
    const dir = p.attackDir;
    const bx = p.sprite.x;
    const by = p.sprite.y;
    const flash = this.add.image(bx + dir * 50, by - 72, TEX.soft).setDepth(25).setTint(0xffb04a).setAlpha(0.95).setScale(0.6);
    this.tweens.add({ targets: flash, scale: 1.5, alpha: 0, duration: 220, ease: 'Cubic.easeOut', onComplete: () => flash.destroy() });
    this.burst(bx + dir * 48, by - 70, 8, [0xffe066, 0xff9a2e, 0xf0512a], { speedMin: 40, speedMax: 150, lifespanMin: 160, lifespanMax: 320, gravity: -80, sizeStart: 1.0 });
  }

  /** Waluigi's held racket swings via applyHeldPose(); this adds the long whipping arc + spin streak. */
  private spawnRacketSwing(p: PlayerState, spec: WeaponSpec): void {
    const dir = p.attackDir;
    const bx = p.sprite.x;
    const by = p.sprite.y;
    const arc = this.add.image(bx + dir * (spec.reach - 58), by - 62, TEX.racketArc).setDepth(25).setFlipX(dir < 0);
    arc.setAlpha(0.95).setScale(0.72).setAngle(-58 * dir);
    this.tweens.add({
      targets: arc,
      scale: 1.12,
      angle: 46 * dir,
      alpha: 0,
      duration: 250,
      ease: 'Cubic.easeOut',
      onComplete: () => arc.destroy(),
    });
    const streak = this.add.image(bx + dir * (spec.reach - 34), by - 62, TEX.px).setDepth(25).setTint(0xd9c2ff).setAlpha(0.8);
    streak.setDisplaySize(12, 74).setAngle(-22 * dir);
    this.tweens.add({ targets: streak, alpha: 0, scaleX: 2, scaleY: 1.35, angle: 18 * dir, x: streak.x + dir * 16, duration: 160, onComplete: () => streak.destroy() });
    this.burst(bx + dir * (spec.reach - 26), by - 62, 6, [0xcdb0ff, 0xffd23f, 0xffffff], { speedMin: 50, speedMax: 170, lifespanMin: 140, lifespanMax: 280, gravity: 120, sizeStart: 0.9 });
  }

  /** Daisy's Flower Hammer: overhead golden mallet with a white daisy, chunky petal shockwave and ground dust. */
  private spawnHammerSmash(p: PlayerState, spec: WeaponSpec): void {
    const dir = p.attackDir;
    const bx = p.sprite.x;
    const by = p.sprite.y;
    const shock = this.add.image(bx + dir * (spec.reach - 34), by - 60, TEX.flowerShock).setDepth(24).setFlipX(dir < 0);
    shock.setScale(0.35).setAlpha(0.95);
    this.tweens.add({
      targets: shock,
      scale: 1.05,
      alpha: 0,
      angle: 36 * dir,
      x: shock.x + dir * 16,
      duration: 330,
      ease: 'Cubic.easeOut',
      onComplete: () => shock.destroy(),
    });
    // The held hammer itself swings via applyHeldPose(); this only adds the petal shockwave, burst and dust.
    this.burst(bx + dir * (spec.reach - 24), by - 62, 8, [0xffffff, 0xffe066, 0xffb52e], { speedMin: 80, speedMax: 240, lifespanMin: 180, lifespanMax: 360, gravity: 420, sizeStart: 1.2 });
    const dust = this.add.image(bx + dir * (spec.reach - 40), by - 12, TEX.px).setDepth(24).setTint(0xffe6a8).setAlpha(0.85);
    dust.setDisplaySize(12, 40).setAngle(18 * dir);
    this.tweens.add({ targets: dust, alpha: 0, scaleX: 2.4, x: dust.x + dir * 18, duration: 170, onComplete: () => dust.destroy() });
  }

  private respawnPlayer(p: PlayerState): void {
    const spawn = playerSpawn(this.cfg.leftHero, p.id);
    const body = p.sprite.body as Body;
    p.sprite.setPosition(spawn.x, spawn.y).setVisible(true).setAlpha(1).setRotation(0);
    body.enable = true;
    body.reset(spawn.x, spawn.y);
    body.setVelocity(0, 0);
    p.alive = true;
    p.hp = PLAYER.maxHp;
    p.respawnMs = 0;
    p.invulnMs = 0;
    p.spawnInvulnMs = SPAWN_INVULN_MS;
    p.hurtLockMs = 0;
    p.attackActiveMs = 0;
    p.attackAnimMs = 0;
    p.attackCooldownMs = 0;
    p.idleMs = 0;
    p.fizzleMs = 0;
    p.wakeFlashMs = 0;
    p.zzzMs = 0;
    p.facing = this.heroSide[p.id] === 'left' ? 1 : -1;
    p.held.setVisible(true).setAlpha(1);
    p.cue.setVisible(true);
    p.plate.setVisible(true);
    p.zzz.setVisible(false);
    this.burst(spawn.x, spawn.y - 56, 18, HERO_FX[p.id].respawn, { speedMin: 60, speedMax: 220, gravity: -120, lifespanMin: 300, lifespanMax: 600, sizeStart: 1.2 });
    this.sfx.respawn();
    this.pushHud();
  }

  // ---------------------------------------------------------------- combat

  private hitEnemy(enemy: EnemyRuntime, amount: number, byPlayer: PlayerId, dir: Facing): boolean {
    if (enemy.state !== 'active' || amount <= 0 || this.ended) return false;
    const spec = WEAPONS[byPlayer];
    enemy.hp = Math.max(0, enemy.hp - amount);
    enemy.hitFlashMs = 110;
    if (enemy.hp <= 0) {
      this.killEnemy(enemy, byPlayer);
      return true;
    }
    const cy = this.enemyCenterY(enemy);
    if (enemy.type === 'boo') {
      // Boo turns shy: covers its face, backs away quickly and drops any contact windup.
      enemy.shyMs = BOO.shyMs;
      enemy.staggerMs = Math.min(spec.staggerMs, 160);
      this.clearContacts(enemy);
      this.sfx.booShy();
    } else {
      enemy.staggerMs = spec.staggerMs;
      enemy.hopMs = Math.max(enemy.hopMs, 400);
      const body = enemy.sprite.body as Body;
      body.setVelocity(dir * spec.knockbackX, spec.knockbackY);
    }
    const hx = enemy.sprite.x + dir * 8;
    const hy = cy;
    this.sfx.hit();
    const sparkColors = enemy.type === 'boo' ? [0xffffff, 0xbfe0ff, 0xffd6a0] : enemy.type === 'bobomb' ? [0xffffff, 0xffe066, 0x5fe6ff] : [0xffffff, 0xffe066];
    this.burst(hx, hy, 10, sparkColors, { speedMin: 90, speedMax: 280, lifespanMin: 180, lifespanMax: 380, gravity: 500, sizeStart: 0.9 });
    const floatY = enemy.type === 'boo' ? hy - 52 : enemy.type === 'bobomb' ? enemy.sprite.y - 130 : enemy.sprite.y - 78;
    this.floatText(hx, floatY, `-${amount}`, '#ffffff', 15, 34, 520);
    this.cameras.main.shake(55, 0.002);
    return true;
  }

  /**
   * Single death path. Weapon kills (defuse included) pay `pointsForKill(type)` to `byPlayer`; blast kills
   * pass `byPlayer = null, cause = 'blast'` so they never award points. A dying Bob-omb never explodes:
   * its fuse is cancelled here, so pre-fuse destruction and blast kills both stay silent.
   */
  private killEnemy(enemy: EnemyRuntime, byPlayer: PlayerId | null, cause: KillCause = 'weapon'): void {
    if (enemy.state === 'dying') return;
    enemy.state = 'dying';
    enemy.hp = 0;
    enemy.shyMs = 0;
    this.clearContacts(enemy);
    this.cancelBobombFuse(enemy);
    enemy.hpBar.clear();
    enemy.warnGfx.clear();
    enemy.trail?.stop();
    const body = enemy.sprite.body as Body;
    body.setVelocity(0, 0);
    body.enable = false;

    const points = pointsForKill(enemy.type, cause);
    if (byPlayer && points > 0) this.score[byPlayer] += points;
    const cy = this.enemyCenterY(enemy);
    const colors =
      enemy.type === 'turtle'
        ? [0x5cc94b, 0xffd15a, 0xf3e2b0]
        : enemy.type === 'mushroom'
          ? [0xc05a2a, 0xf2d8a6, 0x1c120c]
          : enemy.type === 'bobomb'
            ? [0xffe066, 0xffffff, 0x5fe6ff, 0xffb52e, 0x263250]
            : [0xffffff, 0xcfe8ff, 0x9fc4ee, 0x7fb0e6];
    this.burst(enemy.sprite.x, cy, 22, colors, { speedMin: 90, speedMax: 300, lifespanMin: 320, lifespanMax: 620, gravity: enemy.type === 'boo' ? 180 : 700, sizeStart: 1.2 });
    if (byPlayer && points > 0) {
      const floatY = enemy.type === 'boo' ? cy - 58 : enemy.type === 'bobomb' ? enemy.sprite.y - 136 : enemy.sprite.y - 80;
      const label = enemy.type === 'bobomb' ? `DEFUSED! +${points}` : `+${points}`;
      const floatX = enemy.type === 'bobomb' ? Phaser.Math.Clamp(enemy.sprite.x, 120, VIEW_W - 120) : enemy.sprite.x;
      this.floatText(floatX, floatY, label, NAME[byPlayer].float, enemy.type === 'bobomb' ? 17 : 22, enemy.type === 'bobomb' ? 62 : 58, 900);
    }
    this.sfx.pop();
    if (enemy.type === 'boo') this.sfx.booPop();
    this.pushHud();
    const extras = [enemy.keyImg, enemy.keyGlow, enemy.bodyGlow].filter((img): img is Phaser.GameObjects.Image => img !== null);
    if (extras.length > 0) this.tweens.add({ targets: extras, alpha: 0, duration: 300, ease: 'Quad.easeOut' });
    this.tweens.add({
      targets: enemy.sprite,
      y: enemy.sprite.y - 52,
      angle: 200 * enemy.facing,
      alpha: 0,
      duration: 430,
      ease: 'Quad.easeOut',
      onComplete: () => this.removeEnemy(enemy),
    });
  }

  // ---------------------------------------------------------------- Bob-omb blast

  private rectCenter(r: Rect): { x: number; y: number } {
    return { x: r.x + r.w / 2, y: r.y + r.h / 2 };
  }

  /** Physics-body centre of an enemy: the true origin for Bob-omb blast distances. */
  private enemyBlastCenter(e: EnemyRuntime): { x: number; y: number } {
    return this.rectCenter(this.rectOf(e.sprite));
  }

  /**
   * Fuse hit 0: one circular blast centred on the Bob-omb body centre. The bomb is removed first (it can
   * never explode twice or be scored), then every vulnerable player inside `BOBOMB.blastRadius` loses
   * exactly 2 hearts and every other active enemy inside loses 4 HP. Blast kills never award points.
   */
  private explodeBobomb(e: EnemyRuntime): void {
    if (this.ended || e.exploded || e.state !== 'active') return;
    e.exploded = true;
    e.state = 'dying';
    e.hp = 0;
    this.clearContacts(e);
    const center = this.enemyBlastCenter(e);
    const body = e.sprite.body as Body;
    body.setVelocity(0, 0);
    body.enable = false;
    this.cancelBobombFuse(e);
    this.removeEnemy(e);
    this.spawnExplosionFx(center.x, center.y);

    // Heroes: hit i-frames and spawn invulnerability skip the blast; sleeping heroes still get hurt.
    for (const id of this.activeHeroes) {
      const p = this.players[id]!;
      if (!p.alive || p.invulnMs > 0 || p.spawnInvulnMs > 0) continue;
      const pc = this.rectCenter(this.rectOf(p.sprite));
      if (!isInBlastRadius(center.x, center.y, pc.x, pc.y, BOBOMB.blastRadius)) continue;
      this.applyBlastDamage(p, center.x);
    }

    // Other enemies: spawning (invulnerable) and dying enemies are skipped.
    for (const other of [...this.enemies]) {
      if (other === e || other.state !== 'active') continue;
      const oc = this.enemyBlastCenter(other);
      if (!isInBlastRadius(center.x, center.y, oc.x, oc.y, BOBOMB.blastRadius)) continue;
      other.hp = Math.max(0, other.hp - BOBOMB.enemyBlastDamage);
      other.hitFlashMs = 110;
      if (other.hp <= 0) {
        // Blast kills: normal death burst/fade, zero points, and a Bob-omb killed this way does not explode.
        this.killEnemy(other, null, 'blast');
        continue;
      }
      const dir = blastDirectionX(oc.x, center.x);
      if (other.type === 'boo') {
        other.shyMs = BOO.shyMs;
        other.staggerMs = Math.min(BOBOMB.staggerMs, 160);
        this.clearContacts(other);
        this.sfx.booShy();
      } else {
        other.staggerMs = BOBOMB.staggerMs;
        other.hopMs = Math.max(other.hopMs, 400);
        (other.sprite.body as Body).setVelocity(dir * BOBOMB.knockbackX * 0.8, BOBOMB.knockbackY * 0.75);
      }
      this.sfx.hit();
      this.burst(oc.x, oc.y, 10, [0xffffff, 0xffe066, 0xff8a3c], { speedMin: 90, speedMax: 280, lifespanMin: 180, lifespanMax: 380, gravity: 500, sizeStart: 0.9 });
      const floatY = other.type === 'boo' ? oc.y - 52 : other.type === 'bobomb' ? other.sprite.y - 130 : other.sprite.y - 78;
      this.floatText(oc.x, floatY, `-${BOBOMB.enemyBlastDamage}`, '#ffffff', 15, 34, 520);
    }
    this.pushHud();
  }

  /** Blast hit on a hero: 2 hearts, radial knockback away from the bomb, i-frames, contact windups cancelled. */
  private applyBlastDamage(p: PlayerState, bombX: number): void {
    if (!p.alive || this.ended) return;
    p.hp = Math.max(0, p.hp - BOBOMB.playerBlastDamage);
    p.invulnMs = PLAYER_IFRAMES_MS;
    p.hurtLockMs = PLAYER.hurtLockMs;
    p.attackActiveMs = 0;
    p.attackAnimMs = 0;
    for (const e of this.enemies) e.contact[p.id] = 0;
    const dir = blastDirectionX(p.sprite.x, bombX);
    const body = p.sprite.body as Body;
    body.setVelocity(dir * BOBOMB.knockbackX, BOBOMB.knockbackY);
    this.sfx.hurt();
    this.cameras.main.shake(120, 0.006);
    this.burst(p.sprite.x, p.sprite.y - 56, 12, 0xff6a5a, { speedMin: 90, speedMax: 260, lifespanMin: 240, lifespanMax: 480, gravity: 700, sizeStart: 1 });
    this.floatText(p.sprite.x, p.sprite.y - 136, `-${BOBOMB.playerBlastDamage}`, '#ff5a4a', 20, 40, 700);
    if (p.hp <= 0) this.killPlayer(p);
  }

  /** Blocky explosion FX: expanding ring at the true 170 px radius, hot core, debris, scorch decal, shake, BOOM. */
  private spawnExplosionFx(x: number, y: number): void {
    const cx = Math.round(x);
    const cy = Math.round(y);
    this.sfx.explode();
    this.cameras.main.shake(200, 0.012);
    this.cameras.main.flash(90, 255, 240, 200);

    // Scorch decal on the surface under the blast, fading out over 0.8 s.
    const scorch = this.add.image(cx, surfaceYAt(this.cfg.layout, cx, 20) - 4, TEX.scorch).setDepth(SCORCH_DEPTH).setAlpha(0.62);
    this.tweens.add({ targets: scorch, alpha: 0, duration: 800, ease: 'Cubic.easeIn', onComplete: () => scorch.destroy() });

    // Expanding bright dashed ring; at scale 1 its dashes sit at exactly BOBOMB.blastRadius (170 px).
    const ring = this.add.image(cx, cy, TEX.boomRing).setDepth(BOOM_DEPTH + 1).setScale(0.28).setAlpha(1);
    this.tweens.add({
      targets: ring,
      scale: 1,
      alpha: 0.92,
      duration: 250,
      ease: 'Cubic.easeOut',
      onComplete: () => {
        this.tweens.add({ targets: ring, alpha: 0, duration: 180, ease: 'Cubic.easeIn', onComplete: () => ring.destroy() });
      },
    });

    // White-hot additive flash, then the big blocky burst.
    const flash = this.add.image(cx, cy, TEX.soft).setDepth(BOOM_DEPTH + 2).setTint(0xfff6c8).setBlendMode(Phaser.BlendModes.ADD).setScale(1.2).setAlpha(1);
    this.tweens.add({ targets: flash, scale: 12, alpha: 0, duration: 240, ease: 'Cubic.easeOut', onComplete: () => flash.destroy() });
    const boom = this.add.image(cx, cy, TEX.boom).setDepth(BOOM_DEPTH).setScale(0.55).setAlpha(1);
    this.tweens.add({ targets: boom, scale: 3.5, angle: 12, duration: 170, ease: 'Cubic.easeOut' });
    this.tweens.add({ targets: boom, scale: 4, alpha: 0, delay: 170, duration: 320, ease: 'Cubic.easeIn', onComplete: () => boom.destroy() });

    // Fire chunks and dark blocky smoke debris.
    this.burst(cx, cy, 30, [0xffffff, 0xfff3a0, 0xffd23f, 0xff8a1e, 0xf0512a], { speedMin: 160, speedMax: 560, lifespanMin: 280, lifespanMax: 640, gravity: 520, sizeStart: 2.0 });
    this.burst(cx, cy, 24, [0x2b2f3a, 0x3d4350, 0x1b1f29, 0x565d6b], { speedMin: 40, speedMax: 250, lifespanMin: 420, lifespanMax: 820, gravity: -200, sizeStart: 2.4 });
    this.floatText(Phaser.Math.Clamp(cx, 90, VIEW_W - 90), cy - 84, 'BOOM!', '#ffb02e', 28, 58, 950);
  }

  private applyContactDamage(enemy: EnemyRuntime, p: PlayerState): void {
    if (!p.alive || this.ended) return;
    p.hp = Math.max(0, p.hp - enemy.contactDamage);
    p.invulnMs = PLAYER_IFRAMES_MS;
    p.hurtLockMs = PLAYER.hurtLockMs;
    p.attackActiveMs = 0;
    p.attackAnimMs = 0;
    const away: Facing = (Math.sign(p.sprite.x - enemy.sprite.x) || -p.facing) as Facing;
    const body = p.sprite.body as Body;
    body.setVelocity(away * PLAYER.hurtKnockbackX, PLAYER.hurtKnockbackY);
    this.sfx.hurt();
    this.cameras.main.shake(110, 0.0055);
    this.burst(p.sprite.x, p.sprite.y - 56, 12, 0xff6a5a, { speedMin: 90, speedMax: 260, lifespanMin: 240, lifespanMax: 480, gravity: 700, sizeStart: 1 });
    this.floatText(p.sprite.x, p.sprite.y - 136, `-${enemy.contactDamage}`, '#ff5a4a', 20, 40, 700);
    if (p.hp <= 0) this.killPlayer(p);
    this.pushHud();
  }

  private killPlayer(p: PlayerState): void {
    p.alive = false;
    p.respawnMs = RESPAWN_MS;
    p.invulnMs = 0;
    p.spawnInvulnMs = 0;
    p.hurtLockMs = 0;
    p.attackActiveMs = 0;
    p.attackAnimMs = 0;
    p.attackCooldownMs = 0;
    p.idleMs = 0;
    p.fizzleMs = 0;
    p.wakeFlashMs = 0;
    const body = p.sprite.body as Body;
    body.setVelocity(0, 0);
    body.enable = false;
    const x = p.sprite.x;
    const y = p.sprite.y;
    p.sprite.setVisible(false).setAlpha(1);
    p.held.setVisible(false);
    p.cue.setVisible(false);
    p.plate.setVisible(false);
    p.zzz.setVisible(false);
    for (const e of this.enemies) e.contact[p.id] = 0;
    this.burst(x, y - 56, 26, HERO_FX[p.id].burst, {
      speedMin: 90,
      speedMax: 300,
      lifespanMin: 360,
      lifespanMax: 680,
      gravity: 650,
      sizeStart: 1.3,
    });
    this.floatText(x, y - 140, `${NAME[p.id].label} DOWN!`, NAME[p.id].float, 15, 44, 900);
    this.sfx.hurt();
    this.pushHud();
  }

  // ---------------------------------------------------------------- enemies

  /** Vertical centre of an enemy's sprite for bursts and floating text. */
  private enemyCenterY(e: EnemyRuntime): number {
    return e.type === 'boo' ? e.sprite.y : e.sprite.y - 32;
  }

  /** Top edge of an enemy's sprite (used to place HP pips and the windup bubble/bar). */
  private enemyVisualTop(e: EnemyRuntime): number {
    return e.type === 'boo' ? e.sprite.y - e.sprite.displayHeight / 2 : e.sprite.y - e.sprite.displayHeight;
  }

  private updateEnemies(dt: number): void {
    // Snapshot iteration: a Bob-omb blast removes the bomb (and may kill others) mid-loop.
    for (const e of [...this.enemies]) {
      if (e.state === 'dying') continue;
      e.hitFlashMs = Math.max(0, e.hitFlashMs - dt);
      e.shyMs = Math.max(0, e.shyMs - dt);
      const body = e.sprite.body as Body;

      if (e.state === 'spawning') {
        e.bob += dt;
        e.stateMs -= dt;
        if (e.stateMs <= 0) {
          e.state = 'active';
          e.stateMs = 0;
          e.sprite.setAlpha(1);
          body.enable = true;
          body.reset(e.sprite.x, e.sprite.y);
          body.setVelocity(0, 0);
          e.trail?.start();
          // The fuse only lights once the puff telegraph ends (while spawning the Bob-omb is invulnerable/uncounted).
          if (e.type === 'bobomb') this.lightBobombFuse(e);
          const colors = e.type === 'boo' ? [0xffffff, 0xcfe8ff, 0xa9d4ff] : e.type === 'bobomb' ? [0xffffff, 0xffe066, 0x5fe6ff] : [0xffffff];
          this.burst(e.sprite.x, this.enemyCenterY(e), 9, colors, { speedMin: 60, speedMax: 170, lifespanMin: 180, lifespanMax: 340, gravity: 120, sizeStart: 1.1 });
        }
        continue;
      }

      e.bob += dt;
      if (e.type === 'bobomb' && e.fuseLeftMs !== null) {
        // Auto fuse: counts down with the clamped frame delta (pause freezes it, round end stops update()).
        e.fuseClockMs += dt;
        const fuse = advanceFuse(e.fuseLeftMs, dt);
        e.fuseLeftMs = fuse.fuseLeftMs;
        if (fuse.exploded) {
          this.explodeBobomb(e);
          continue;
        }
        e.beepMs -= dt;
        if (e.beepMs <= 0) {
          this.sfx.fuseBeep(fuseProgress(e.fuseLeftMs));
          e.beepMs = fuseBeepIntervalMs(e.fuseLeftMs);
        }
      }
      if (e.staggerMs > 0) {
        e.staggerMs = Math.max(0, e.staggerMs - dt);
        if (e.type === 'boo') body.setVelocity(0, 0);
        continue;
      }

      if (e.type === 'boo') {
        this.updateBoo(e, dt, body);
        continue;
      }

      // Windup latch: while touching a vulnerable player the enemy freezes and telegraphs,
      // so walking/knocked out of its body cancels the windup cleanly.
      if (this.enemyHasWindup(e)) {
        body.setVelocityX(0);
        continue;
      }

      // chase the nearest living player, patrol when nobody is up
      let target: PlayerState | null = null;
      let bestDx = Infinity;
      for (const id of this.activeHeroes) {
        const p = this.players[id]!;
        if (!p.alive) continue;
        const dx = Math.abs(p.sprite.x - e.sprite.x);
        if (dx < bestDx) {
          bestDx = dx;
          target = p;
        }
      }
      const motion = ENEMY_MOTION[e.type];
      const grounded = body.blocked.down || body.touching.down;
      let dir: Facing | 0 = e.facing;
      if (target) {
        const dx = target.sprite.x - e.sprite.x;
        if (Math.abs(dx) > 10) dir = dx > 0 ? 1 : -1;
        else if (target.sprite.y > e.sprite.y + 60 && grounded) dir = e.facing; // walk off the ledge toward a player below
        else dir = 0;
      }
      if (dir !== 0) e.facing = dir;
      body.setVelocityX(dir * motion.speed);

      // turn around at the arena walls so nobody ever grinds against a bound
      if (grounded && ((body.blocked.left && dir < 0) || (body.blocked.right && dir > 0))) {
        e.facing = dir > 0 ? -1 : 1;
        body.setVelocityX(e.facing * motion.speed);
      }

      // lively hops: occasionally, and quickly when the target is on a platform above (Bob-omb never hops)
      if (e.type === 'bobomb') continue;
      e.hopMs -= dt;
      if (target) {
        const targetBody = target.sprite.body as Body;
        const targetAbove = targetBody.bottom < body.top - 24 || target.sprite.y < e.sprite.y - 70;
        if (targetAbove && e.hopMs > 240) e.hopMs = 240;
      }
      if (grounded && e.hopMs <= 0) {
        body.setVelocityY(motion.hopVelocity);
        e.hopMs = 1600 + Math.random() * 1300;
      }
    }
  }

  /**
   * Boo Phantom AI: no gravity, no platform collisions, always clamped inside its flight bounds.
   * Chases the nearest living player at torso/head height (capped speed + sine hover), freezes while
   * winding up a contact, and backs away quickly while shy after a hit.
   */
  private updateBoo(e: EnemyRuntime, dt: number, body: Body): void {
    // Hard clamp in case Boo was placed or nudged outside the flight box.
    const fixed = clampBooPosition(e.sprite.x, e.sprite.y);
    if (fixed.x !== e.sprite.x || fixed.y !== e.sprite.y) body.reset(fixed.x, fixed.y);

    let target: PlayerState | null = null;
    let best = Infinity;
    for (const id of this.activeHeroes) {
      const p = this.players[id]!;
      if (!p.alive) continue;
      const aim = booAimPoint(p.sprite.x, p.sprite.y);
      const d = Math.hypot(aim.x - e.sprite.x, aim.y - e.sprite.y);
      if (d < best) {
        best = d;
        target = p;
      }
    }
    const aim = target ? booAimPoint(target.sprite.x, target.sprite.y) : null;
    if (aim) {
      const dx = aim.x - e.sprite.x;
      if (Math.abs(dx) > 6) e.facing = dx > 0 ? 1 : -1;
    }

    // Windup latch (never while shy): hover still and let the 650 ms telegraph play out.
    if (e.shyMs <= 0 && this.enemyHasWindup(e)) {
      body.setVelocity(0, 0);
      return;
    }

    const v = booStepVelocity({ x: e.sprite.x, y: e.sprite.y }, aim, e.shyMs > 0, this.elapsedMs, e.id * 311);
    const step = dt / 1000;
    if (step <= 0) {
      body.setVelocity(v.vx, v.vy);
      return;
    }
    // Steer toward the clamped next position so the arena bounds can never be crossed.
    const next = clampBooPosition(e.sprite.x + v.vx * step, e.sprite.y + v.vy * step);
    body.setVelocity((next.x - e.sprite.x) / step, (next.y - e.sprite.y) / step);
  }

  /** Contact windup: pure per-pair timing driven by body-rectangle overlap. */
  private updateContacts(dt: number): void {
    for (const e of [...this.enemies]) {
      if (e.state !== 'active') continue;
      // Bob-omb has no contact windup at all (contact damage 0): touching it does nothing.
      if (e.type === 'bobomb') {
        this.clearContacts(e);
        continue;
      }
      if (e.type === 'boo' && e.shyMs > 0) {
        // A shy Boo covers its face: no contact windups at all while it retreats.
        this.clearContacts(e);
        continue;
      }
      const enemyRect = this.rectOf(e.sprite);
      for (const id of this.activeHeroes) {
        const p = this.players[id]!;
        const vulnerable = p.alive && p.invulnMs <= 0 && p.spawnInvulnMs <= 0;
        const inContact = vulnerable && rectsOverlap(enemyRect, this.rectOf(p.sprite));
        const step = advanceContactWindup(e.contact[id], inContact, dt, CONTACT_WINDUP_MS);
        e.contact[id] = step.windupMs;
        if (step.triggered) {
          this.clearContacts(e);
          this.applyContactDamage(e, p);
          break; // windups on this enemy were just reset
        }
      }
    }
  }

  private clearContacts(e: EnemyRuntime): void {
    for (const id of PLAYER_IDS) e.contact[id] = 0;
  }

  private enemyHasWindup(e: EnemyRuntime): boolean {
    return PLAYER_IDS.some((id) => e.contact[id] > 0);
  }

  // ---------------------------------------------------------------- visuals

  private updateVisuals(dt: number): void {
    const t = this.time.now;
    for (const id of this.activeHeroes) {
      const p = this.players[id]!;
      if (!p.alive) {
        p.zzz.setVisible(false);
        p.held.setVisible(false);
        p.cue.setVisible(false);
        continue;
      }
      const body = p.sprite.body as Body;
      const invuln = p.invulnMs > 0 || p.spawnInvulnMs > 0;
      p.sprite.setAlpha(invuln ? (Math.floor(t / 70) % 2 === 0 ? 0.35 : 1) : 1);
      const flipX = p.facing < 0;
      p.sprite.setFlipX(flipX);
      const grounded = body.blocked.down || body.touching.down;
      const runTilt = grounded && Math.abs(body.velocity.x) > 20 ? Math.sin(t * 0.02) * 0.035 : 0;
      const airTilt = grounded ? 0 : Phaser.Math.Clamp(body.velocity.y / 6000, -0.06, 0.09);
      const sleepy = isSleepy(p.idleMs);
      // Sleepy pose: a slight forward droop on top of the normal run/air tilt.
      p.sprite.setRotation(runTilt + airTilt + (sleepy ? 0.085 : 0));

      const threatened = this.enemies.some((e) => e.state === 'active' && e.contact[id] > 0);
      let tint: number | null = null;
      if (threatened) {
        if (Math.floor(t / 90) % 2 === 0) tint = 0xffc2b0;
      } else if (p.wakeFlashMs > 0) {
        tint = 0xfff3b0;
      } else if (sleepy) {
        // Cool grey-blue tint marks a sleeping player even before the Zzz bubble is read.
        tint = 0xb9c6dc;
      }
      if (tint === null) {
        p.sprite.clearTint();
        p.held.clearTint();
      } else {
        p.sprite.setTint(tint);
        p.held.setTint(tint);
      }

      // Always-held weapon: one image per hero, drawn above the body (21), alpha-synced with the blinking
      // sprite, visible while alive; it animates in place for attacks instead of spawning a second weapon.
      this.applyHeldPose(p, t, sleepy);
      p.held.setVisible(true).setAlpha(p.sprite.alpha);
      p.cue.setVisible(true);

      // When both players stand together the plates would stack on each other: the right-side hero's
      // plate glides up 30 px so both names stay readable regardless of which heroes are playing.
      const mateId = this.activeHeroes[0] === p.id ? this.activeHeroes[1] : this.activeHeroes[0];
      const mate = this.players[mateId]!;
      const wantsLift = this.heroSide[p.id] === 'right' && mate.alive && Math.abs(mate.sprite.x - p.sprite.x) < 84;
      p.plateLift += ((wantsLift ? 30 : 0) - p.plateLift) * Math.min(1, dt / 70);
      p.plate.setPosition(Math.round(p.sprite.x), Math.round(body.top - 56 - p.plateLift));

      // Blocky "Zzz" bubble above the nameplate band (depth 45: over nameplates, under floating text/telegraphs).
      p.zzz.setVisible(sleepy);
      if (sleepy) {
        const bob = Math.round(Math.sin(t * 0.006 + (this.heroSide[p.id] === 'left' ? 0 : 1.7)) * 3);
        const zx = Phaser.Math.Clamp(Math.round(p.sprite.x + p.facing * 32), 40, VIEW_W - 40);
        const zy = Math.max(22, Math.round(body.top - 130 + bob));
        p.zzz.setPosition(zx, zy);
        p.zzz.setAlpha(0.92 + 0.08 * Math.sin(t * 0.008));
        p.zzzMs += dt;
        if (p.zzzMs >= 680) {
          p.zzzMs = 0;
          const z = this.add.image(zx + 16, zy - 8, TEX.zzz).setDepth(ZZZ_DEPTH).setAlpha(0.95).setScale(0.8);
          this.tweens.add({ targets: z, y: z.y - 26, x: z.x + 14, alpha: 0, scale: 1.15, duration: 900, ease: 'Cubic.easeOut', onComplete: () => z.destroy() });
        }
      } else {
        p.zzzMs = 0;
      }
    }

    for (const e of this.enemies) {
      if (e.state === 'dying') continue;
      const body = e.sprite.body as Body;
      const visualTop = this.enemyVisualTop(e);

      if (e.state === 'spawning') {
        e.sprite.setAlpha(0.35 + 0.4 * Math.abs(Math.sin(e.bob * 0.02)));
        e.sprite.setRotation(Math.sin(e.bob * 0.03) * 0.12);
        if (e.type === 'bobomb') this.updateBobombAccessories(e, dt, true);
        e.hpBar.clear();
        e.warnGfx.clear();
        continue;
      }

      // Boo swaps to its shy "hands over face" art while retreating.
      if (e.type === 'boo') {
        const key = e.shyMs > 0 ? TEX.booShy : TEX.boo;
        if (e.sprite.texture.key !== key) e.sprite.setTexture(key);
      }
      if (e.type === 'bobomb') this.updateBobombAccessories(e, dt, false);

      const grounded = body.blocked.down || body.touching.down;
      let windup = 0;
      for (const id of PLAYER_IDS) windup = Math.max(windup, e.contact[id]);
      let tilt: number;
      if (e.type === 'boo') {
        tilt = Math.sin(e.bob * 0.0032) * 0.07 + Phaser.Math.Clamp(body.velocity.x / 520, -0.16, 0.16);
        if (e.shyMs > 0) tilt += Math.sin(e.bob * 0.055) * 0.06;
      } else if (e.type === 'bobomb') {
        // Blocky cube waddles gently while walking, tiny idle wobble otherwise.
        const moving = grounded && Math.abs(body.velocity.x) > 8;
        const bobTilt = moving ? Math.sin(e.bob * 0.014) * 0.075 : Math.sin(e.bob * 0.004) * 0.02;
        const airTilt = grounded ? 0 : Phaser.Math.Clamp(body.velocity.y / 6000, -0.06, 0.1) * e.facing;
        tilt = bobTilt + airTilt;
      } else {
        const moving = grounded && Math.abs(body.velocity.x) > 10;
        const bobTilt = moving ? Math.sin(e.bob * 0.016) * 0.11 : Math.sin(e.bob * 0.004) * 0.03;
        const airTilt = grounded ? 0 : Phaser.Math.Clamp(body.velocity.y / 5200, -0.1, 0.16) * e.facing;
        tilt = bobTilt + airTilt;
      }
      const wiggle = windup > 0 ? Math.sin(e.bob * 0.075) * 0.13 : 0;
      e.sprite.setRotation(tilt + wiggle);
      e.sprite.setFlipX(e.facing < 0);

      if (e.hitFlashMs > 0) e.sprite.setTintFill(0xffffff);
      else if (e.type === 'bobomb' && e.fuseLeftMs !== null) {
        // Fuse blink: the additive bodyGlow pulses red -> white-hot ever faster; only the final stretch also
        // flicks the whole sprite white-hot, so the blocky face stays readable for most of the fuse.
        const u = fuseProgress(e.fuseLeftMs);
        if (u > 0.78 && fuseFlashOn(e.fuseLeftMs, e.fuseClockMs)) e.sprite.setTintFill(0xfff1e0);
        else e.sprite.clearTint();
      } else if (windup > 0) {
        if (Math.floor(e.bob / 55) % 2 === 0) e.sprite.setTint(0xffb060);
        else e.sprite.clearTint();
      } else e.sprite.clearTint();

      // HP pips above damaged enemies
      const bar = e.hpBar;
      bar.clear();
      if (e.hp < e.maxHp && e.hp > 0) {
        const pw = Math.max(1, e.maxHp) * 8 + 4;
        const bx = Math.round(e.sprite.x - pw / 2);
        // Bob-omb pips sit above its fuse bar (bar occupies visualTop-25..-11, bubble visualTop-84..-46).
        const by = Math.round(visualTop - (e.type === 'bobomb' ? 40 : 12));
        const pipColor = e.type === 'turtle' ? 0x7be05a : e.type === 'mushroom' ? 0xff7a52 : e.type === 'bobomb' ? 0xffb52e : 0x9fd8ff;
        bar.fillStyle(0x1b140d, 1).fillRect(bx - 2, by - 2, pw + 4, 12);
        bar.fillStyle(0x3a2a20, 1).fillRect(bx, by, pw, 8);
        for (let i = 0; i < e.maxHp; i += 1) {
          const on = i < e.hp;
          bar.fillStyle(on ? pipColor : 0x2a1f18, 1);
          bar.fillRect(bx + 2 + i * 8, by + 2, 6, 4);
        }
        bar.fillStyle(0xffffff, 0.35).fillRect(bx + 2, by + 2, pw - 4, 1);
      }

      // telegraphs at WARN_DEPTH (above every nameplate): Bob-omb fuse bar/ring/bubble, or contact windup.
      const warn = e.warnGfx;
      warn.clear();
      if (e.type === 'bobomb') {
        if (e.fuseLeftMs !== null) this.drawBobombFuseUi(e, warn, visualTop);
      } else if (windup > 0) {
        const prog = contactProgress(windup, CONTACT_WINDUP_MS);
        const cx = Math.round(e.sprite.x);
        // Shift the bubble toward the enemy's outer shoulder, away from the player it is winding up on,
        // and raise it above the nameplate band so plates never cover the "!".
        let side = e.facing;
        let threatMs = 0;
        for (const id of this.activeHeroes) {
          if (e.contact[id] > threatMs) {
            threatMs = e.contact[id];
            const dx = e.sprite.x - this.players[id]!.sprite.x;
            side = Math.abs(dx) > 6 ? (dx > 0 ? 1 : -1) : e.facing;
          }
        }
        const bobY = Math.floor(e.bob / 90) % 2 === 0 ? 0 : -3;
        // Boo latches onto the player at torso height, where the default bar/bubble spot would sit on the
        // player's nameplate; lift its telegraph clear above the nameplate band.
        const bubbleLift = e.type === 'boo' ? 132 : 94;
        const barLift = e.type === 'boo' ? 86 : 32;
        const bubbleY = Math.round(visualTop - bubbleLift) + bobY;
        const bx = Math.round(cx + side * 30 - 15);
        const tailCx = bx + 15 - side * 8;
        // bubble shadow + ink frame (cut corners + tail) + yellow fill + "!"
        warn.fillStyle(0x0a0705, 0.45).fillRect(bx - 1, bubbleY + 4, 32, 30);
        warn.fillStyle(0x1b140d, 1);
        warn.fillRect(bx + 4, bubbleY, 22, 30);
        warn.fillRect(bx, bubbleY + 4, 30, 22);
        warn.fillRect(tailCx - 5, bubbleY + 28, 10, 4);
        warn.fillRect(tailCx - 3, bubbleY + 32, 6, 4);
        warn.fillStyle(0xffe066, 1);
        warn.fillRect(bx + 4, bubbleY + 3, 22, 24);
        warn.fillRect(bx + 3, bubbleY + 5, 24, 20);
        warn.fillRect(tailCx - 2, bubbleY + 28, 4, 4);
        warn.fillRect(bx + 6, bubbleY + 5, 18, 2);
        warn.fillStyle(0x1b140d, 1);
        warn.fillRect(bx + 12, bubbleY + 7, 6, 11);
        warn.fillRect(bx + 12, bubbleY + 20, 6, 5);
        // filling bar centered over the enemy
        const bw = 54;
        const barX = cx - bw / 2;
        const barY = Math.round(visualTop - barLift);
        warn.fillStyle(0x1b140d, 0.94).fillRect(barX - 3, barY - 3, bw + 6, 16);
        warn.fillStyle(0x3a2a20, 1).fillRect(barX, barY, bw, 10);
        const fill = Math.round(bw * prog);
        if (fill > 0) {
          warn.fillStyle(prog < 0.55 ? 0xffe066 : 0xff5a3c, 1).fillRect(barX, barY, fill, 10);
          warn.fillStyle(0xffffff, 0.45).fillRect(barX, barY, fill, 2);
        }
        // tick marks
        warn.fillStyle(0x1b140d, 0.5);
        for (let i = 1; i < 4; i += 1) warn.fillRect(barX + Math.round((bw * i) / 4), barY, 2, 10);
      }
    }
  }

  /**
   * Bob-omb key + glow: dim and still while the puff telegraph is playing, then spinning ever faster with a
   * pulsing cyan glow while the fuse burns. `dt`-driven so pause freezes the spin.
   */
  private updateBobombAccessories(e: EnemyRuntime, dt: number, spawning: boolean): void {
    if (!e.keyImg) return;
    const kx = Math.round(e.sprite.x + BOBOMB_ART.keyAnchor.x);
    const ky = Math.round(e.sprite.y + BOBOMB_ART.keyAnchor.y);
    if (spawning || e.fuseLeftMs === null) {
      e.keyImg.setPosition(kx, ky).setRotation(-0.25).setAlpha(spawning ? 0.75 : 1);
      e.keyGlow?.setPosition(kx + 20, ky).setAlpha(0);
      e.bodyGlow?.setPosition(kx - BOBOMB_ART.keyAnchor.x, ky - BOBOMB_ART.keyAnchor.y - 50).setAlpha(0);
      return;
    }
    e.keyAngle = (e.keyAngle + fuseSpinRadPerSec(e.fuseLeftMs) * (dt / 1000)) % (Math.PI * 2);
    const u = fuseProgress(e.fuseLeftMs);
    e.keyImg.setPosition(kx, ky).setRotation(-0.25 + e.keyAngle).setAlpha(1);
    e.keyGlow?.setPosition(kx + 20, ky).setAlpha(Math.min(1, 0.25 + 0.5 * u + 0.15 * Math.sin(e.bob * 0.02)));
    const on = fuseFlashOn(e.fuseLeftMs, e.fuseClockMs);
    e.bodyGlow
      ?.setPosition(Math.round(e.sprite.x), Math.round(e.sprite.y - 50))
      .setTint(u > 0.55 ? 0xffe2cc : 0xff5a3c)
      .setAlpha(on ? (0.16 + 0.52 * u) * (0.75 + 0.25 * Math.sin(e.bob * 0.05)) : 0);
  }

  /**
   * Fuse UI at WARN_DEPTH (60, above players, nameplates and weather without touching any enemy telegraph):
   * a shrinking fuse bar above the bomb, and in the last `BOBOMB.dangerMs` a blinking blocky "!" bubble plus
   * a pulsing dashed danger ring drawn at exactly `BOBOMB.blastRadius` around the bomb's body centre.
   */
  private drawBobombFuseUi(e: EnemyRuntime, g: Phaser.GameObjects.Graphics, visualTop: number): void {
    const left = e.fuseLeftMs ?? 0;
    const remaining = 1 - fuseProgress(left);
    const cx = Math.round(e.sprite.x);
    const barW = 46;
    const barX = cx - barW / 2;
    const barY = Math.round(visualTop - 22);
    g.fillStyle(0x1b140d, 0.94).fillRect(barX - 3, barY - 3, barW + 6, 14);
    g.fillStyle(0x3a2a20, 1).fillRect(barX, barY, barW, 8);
    const fill = Math.max(0, Math.round(barW * remaining));
    if (fill > 0) {
      const color = remaining > 0.5 ? 0x7be05a : remaining > 0.25 ? 0xffe066 : 0xff5a3c;
      g.fillStyle(color, 1).fillRect(barX, barY, fill, 8);
      g.fillStyle(0xffffff, 0.4).fillRect(barX, barY, fill, 2);
    }
    g.fillStyle(0x1b140d, 0.55);
    for (let i = 1; i < 4; i += 1) g.fillRect(barX + Math.round((barW * i) / 4), barY, 2, 8);

    if (!isFuseDanger(left)) return;
    const center = this.enemyBlastCenter(e);
    const blink = Math.floor(e.bob / 110) % 2 === 0;
    const pulse = 0.6 + 0.4 * Math.abs(Math.sin(e.bob * 0.012));
    const r = BOBOMB.blastRadius;
    const dashes = 44;
    for (let i = 0; i < dashes; i += 1) {
      if (!blink && i % 2 === 0) continue; // alternates solid ring <-> every-other dash so the ring visibly pulses
      const a = (i / dashes) * Math.PI * 2 + e.bob * 0.0006;
      const x = Math.round(center.x + Math.cos(a) * r);
      const y = Math.round(center.y + Math.sin(a) * r);
      g.fillStyle(0x1b140d, 0.72 * pulse).fillRect(x - 8, y - 8, 16, 16);
      g.fillStyle(blink ? 0xff4a3a : 0xffe066, 0.95 * pulse).fillRect(x - 5, y - 5, 10, 10);
    }
    // Warning bubble: blocky "!" above the fuse bar, pulsing between yellow and red-orange.
    const bobY = Math.floor(e.bob / 90) % 2 === 0 ? 0 : -3;
    const bx = cx - 15;
    const bubbleY = Math.round(visualTop - 84) + bobY;
    const bubbleFill = blink ? 0xff5a3c : 0xffe066;
    g.fillStyle(0x0a0705, 0.45).fillRect(bx - 1, bubbleY + 4, 32, 30);
    g.fillStyle(0x1b140d, 1);
    g.fillRect(bx + 4, bubbleY, 22, 30);
    g.fillRect(bx, bubbleY + 4, 30, 22);
    g.fillRect(cx - 5, bubbleY + 28, 10, 4);
    g.fillRect(cx - 3, bubbleY + 32, 6, 4);
    g.fillStyle(bubbleFill, 1);
    g.fillRect(bx + 4, bubbleY + 3, 22, 24);
    g.fillRect(bx + 3, bubbleY + 5, 24, 20);
    g.fillRect(cx - 2, bubbleY + 28, 4, 4);
    g.fillRect(bx + 6, bubbleY + 5, 18, 2);
    g.fillStyle(0x1b140d, 1);
    g.fillRect(bx + 12, bubbleY + 7, 6, 11);
    g.fillRect(bx + 12, bubbleY + 20, 6, 5);
  }

  // ---------------------------------------------------------------- helpers

  private rectOf(sprite: Phaser.Physics.Arcade.Sprite): Rect {
    const b = sprite.body as Body;
    return { x: b.x, y: b.y, w: b.width, h: b.height };
  }

  private floatText(x: number, y: number, text: string, color: string, size = 18, rise = 46, duration = 650): void {
    const label = this.add
      .text(Math.round(x), Math.round(y), text, { fontFamily: FONT, fontSize: `${size}px`, color, stroke: '#1b140d', strokeThickness: 6 })
      .setOrigin(0.5, 0.5)
      .setDepth(46);
    this.tweens.add({ targets: label, y: label.y - rise, alpha: { from: 1, to: 0 }, duration, ease: 'Cubic.easeOut', onComplete: () => label.destroy() });
  }

  private burst(
    x: number,
    y: number,
    count: number,
    tint: number | number[],
    opts: {
      speedMin?: number;
      speedMax?: number;
      lifespanMin?: number;
      lifespanMax?: number;
      gravity?: number;
      sizeStart?: number;
      angleMin?: number;
      angleMax?: number;
    } = {},
  ): void {
    const emitter = this.add
      .particles(x, y, TEX.px, {
        speed: { min: opts.speedMin ?? 70, max: opts.speedMax ?? 230 },
        angle: { min: opts.angleMin ?? 0, max: opts.angleMax ?? 360 },
        lifespan: { min: opts.lifespanMin ?? 260, max: opts.lifespanMax ?? 520 },
        scale: { start: opts.sizeStart ?? 1, end: 0.15 },
        gravityY: opts.gravity ?? 800,
        tint,
        emitting: false,
      })
      .setDepth(30);
    emitter.explode(count, x, y);
    this.time.delayedCall(1000, () => {
      if (emitter.scene) emitter.destroy();
    });
  }

  private buildMaps(): { score: Scores; hp: Record<PlayerId, number>; maxHp: Record<PlayerId, number> } {
    const score = heroMap(0);
    const hp = heroMap(0);
    const maxHp = heroMap(0);
    for (const id of this.activeHeroes) {
      const p = this.players[id]!;
      score[id] = this.score[id] ?? 0;
      hp[id] = p.hp;
      maxHp[id] = PLAYER.maxHp;
    }
    return { score, hp, maxHp };
  }

  private pushHud(): void {
    if (this.ended) return;
    const maps = this.buildMaps();
    this.hooks.updateHud({ timeLeftMs: this.timeLeftMs, ...maps });
  }

  private endRound(): void {
    if (this.ended) return;
    this.ended = true;
    this.timeLeftMs = 0;
    const maps = this.buildMaps();
    this.hooks.updateHud({ timeLeftMs: 0, ...maps });
    this.sfx.timeUp();
    this.hooks.finish(makeResult(maps.score, maps.hp, maps.maxHp, { leftHero: this.cfg.leftHero, rightHero: this.cfg.rightHero }, 'Time up'));
  }

  // ---------------------------------------------------------------- debug API (dev only)

  private isActiveHero(id: PlayerId): boolean {
    return this.activeHeroes.includes(id);
  }

  private heroControlsFor(id: PlayerId): HeroControlSnapshot {
    const side = this.heroSide[id]!;
    const keys = SIDE_KEYS[side];
    return { side, tag: heroTag(side), move: keys.move, jump: keys.jump, attack: keys.attack };
  }

  debugSnapshot(): BrawlSnapshot {
    const players: Partial<Record<PlayerId, PlayerSnapshot>> = {};
    for (const id of this.activeHeroes) {
      const p = this.players[id]!;
      const body = p.sprite.body as Body;
      players[id] = {
        id,
        x: Math.round(p.sprite.x * 10) / 10,
        y: Math.round(p.sprite.y * 10) / 10,
        vx: Math.round(body.velocity.x),
        vy: Math.round(body.velocity.y),
        grounded: p.alive && (body.blocked.down || body.touching.down),
        alive: p.alive,
        hp: p.hp,
        maxHp: PLAYER.maxHp,
        score: this.score[id] ?? 0,
        facing: p.facing,
        side: this.heroSide[id]!,
        tag: heroTag(this.heroSide[id]!),
        depth: p.sprite.depth,
        respawnMs: Math.round(p.respawnMs),
        invulnMs: Math.round(p.invulnMs),
        spawnInvulnMs: Math.round(p.spawnInvulnMs),
        attacking: p.attackActiveMs > 0,
        attackCooldownMs: Math.round(p.attackCooldownMs),
        idleMs: Math.round(p.idleMs),
        sleepy: isSleepy(p.idleMs),
        weapon: WEAPONS[id].name,
        texture: p.sprite.texture.key,
        flipX: p.sprite.flipX,
        heldVisible: p.held.visible,
        heldTexture: p.held.texture.key,
        heldX: Math.round(p.held.x * 10) / 10,
        heldY: Math.round(p.held.y * 10) / 10,
        heldDepth: p.held.depth,
        heldFlipX: p.held.flipX,
        heldAngle: Math.round(p.held.angle * 10) / 10,
        heldAlpha: Math.round(p.held.alpha * 100) / 100,
        facingCueX: Math.round(p.cue.x * 10) / 10,
        facingCueVisible: p.cue.visible,
      };
    }
    const maps = this.buildMaps();
    const heroControls: Partial<Record<PlayerId, HeroControlSnapshot>> = {};
    for (const id of this.activeHeroes) heroControls[id] = this.heroControlsFor(id);
    return {
      timeLeftMs: Math.round(this.timeLeftMs),
      elapsedMs: Math.round(this.elapsedMs),
      score: maps.score,
      hp: maps.hp,
      maxHp: maps.maxHp,
      players,
      projectiles: this.projectiles.map((p) => ({
        id: p.id,
        owner: p.owner,
        texture: p.image.texture.key,
        x: Math.round(p.state.x * 10) / 10,
        y: Math.round(p.state.y * 10) / 10,
        vx: Math.round(p.state.vx),
        vy: Math.round(p.state.vy),
        ageMs: Math.round(p.state.ageMs),
        dir: p.dir,
        depth: p.image.depth,
      })),
      enemies: this.enemies.map((e) => {
        const contact = heroMap(0);
        for (const id of PLAYER_IDS) contact[id] = Math.round(e.contact[id]);
        return {
          id: e.id,
          type: e.type,
          hp: e.hp,
          maxHp: e.maxHp,
          x: Math.round(e.sprite.x * 10) / 10,
          y: Math.round(e.sprite.y * 10) / 10,
          state: e.state,
          facing: e.facing,
          flying: ENEMY_MOTION[e.type].flying,
          shyMs: Math.round(e.shyMs),
          depth: e.sprite.depth,
          fuseLeftMs: e.fuseLeftMs === null ? null : Math.round(e.fuseLeftMs),
          contact,
        };
      }),
      liveEnemies: this.liveEnemies().length,
      initialSpawnDone: this.initialSpawnDone,
      nextSpawnMs: Math.round(this.spawnTimerMs),
      blastRadius: BOBOMB.blastRadius,
      bobomb: {
        fuseMs: BOBOMB.fuseMs,
        blastRadius: BOBOMB.blastRadius,
        playerBlastDamage: BOBOMB.playerBlastDamage,
        enemyBlastDamage: BOBOMB.enemyBlastDamage,
        spawnChance: BOBOMB.spawnChance,
        minElapsedMs: BOBOMB.minElapsedMs,
        respawnGapMs: BOBOMB.respawnGapMs,
        maxAlive: BOBOMB.maxAlive,
        lastLeftElapsedMs: this.lastBobombLeftMs === null ? null : Math.round(this.lastBobombLeftMs),
      },
      resolvedSeason: this.cfg.season,
      layoutId: this.cfg.layout.id,
      layoutName: this.cfg.layout.name,
      leftHero: this.cfg.leftHero,
      rightHero: this.cfg.rightHero,
      activeHeroes: [this.activeHeroes[0], this.activeHeroes[1]],
      sides: getSides(this.cfg),
      heroControls,
    };
  }

  debugSetTimeLeft(ms: number): boolean {
    if (this.ended) return false;
    this.timeLeftMs = clampTimeLeft(ms);
    this.pushHud();
    return true;
  }

  /**
   * Spawns an immediately active enemy (no telegraph). `x`/`y` are optional:
   * ground enemies treat `y` as the surface (feet) under it; Boo treats `(x, y)` as its air position
   * (body centre) and defaults to (640, BOO.debugY).
   */
  debugSpawnEnemy(type: EnemyType, x?: number, y?: number): number | null {
    if (this.ended) return null;
    if (type === 'boo') {
      const pos = clampBooPosition(x === undefined ? VIEW_W / 2 : x, y === undefined ? BOO.debugY : y);
      return this.addEnemy('boo', pos.x, pos.y, 'active').id;
    }
    const sx = x === undefined ? 640 : Phaser.Math.Clamp(Math.round(x), WORLD_INSET + 30, VIEW_W - WORLD_INSET - 30);
    const sy = y !== undefined ? y : surfaceYAt(this.cfg.layout, sx);
    return this.addEnemy(type, sx, sy, 'active').id;
  }

  debugDamageEnemy(id: number, amount: number, byPlayer: PlayerId): boolean {
    if (this.ended || !this.isActiveHero(byPlayer)) return false;
    const enemy = this.enemies.find((e) => e.id === id);
    if (!enemy || enemy.state !== 'active') return false;
    const p = this.players[byPlayer]!;
    const dir: Facing = enemy.sprite.x >= p.sprite.x ? 1 : -1;
    return this.hitEnemy(enemy, Math.max(1, Math.round(amount)), byPlayer, dir);
  }

  /** Dev QA helper: overwrite an active Bob-omb's remaining fuse (0..BOBOMB.fuseMs); 0 explodes on the next frame. */
  debugSetEnemyFuse(id: number, ms: number): boolean {
    if (this.ended) return false;
    const enemy = this.enemies.find((e) => e.id === id);
    if (!enemy || enemy.type !== 'bobomb' || enemy.state !== 'active' || enemy.fuseLeftMs === null) return false;
    if (!Number.isFinite(ms)) return false;
    enemy.fuseLeftMs = Phaser.Math.Clamp(Math.round(ms), 0, BOBOMB.fuseMs);
    enemy.beepMs = 0;
    return true;
  }

  debugPlacePlayer(id: PlayerId, x: number, y?: number): boolean {
    if (this.ended || !this.isActiveHero(id)) return false;
    const p = this.players[id]!;
    if (!p.alive) return false;
    const px = Phaser.Math.Clamp(Math.round(x), WORLD_INSET + 40, VIEW_W - WORLD_INSET - 40);
    const py = y !== undefined ? y : surfaceYAt(this.cfg.layout, px);
    const body = p.sprite.body as Body;
    p.sprite.setPosition(px, py);
    body.reset(px, py);
    body.setVelocity(0, 0);
    return true;
  }

  debugClearInvuln(id: PlayerId): boolean {
    if (!this.isActiveHero(id)) return false;
    const p = this.players[id]!;
    p.invulnMs = 0;
    p.spawnInvulnMs = 0;
    return true;
  }

  debugSetPlayerHp(id: PlayerId, hp: number): boolean {
    if (this.ended || !this.isActiveHero(id)) return false;
    const p = this.players[id]!;
    if (!p.alive) return false;
    p.hp = Phaser.Math.Clamp(Math.round(hp), 0, PLAYER.maxHp);
    this.pushHud();
    return true;
  }

  debugGetConfig(): { difficulty: Difficulty; durationSec: number; points: Record<EnemyType, number> } {
    return { difficulty: this.cfg.difficulty, durationSec: this.cfg.durationSec, points: { ...ENEMY_POINTS } };
  }

  /** Clear any leftover scene timers/tweens/listeners before the game is destroyed. */
  shutdownScene(): void {
    this.detachInput();
    try {
      this.tweens.killAll();
      this.time.removeAllEvents();
    } catch {
      /* ignore */
    }
    this.removeAllProjectiles();
    this.removeAllEnemies();
    for (const id of this.activeHeroes) {
      const p = this.players[id];
      if (!p) continue;
      p.zzz.destroy();
      p.held.destroy();
      p.cue.destroy();
    }
    for (const p of this.weather) p.img.destroy();
    this.weather = [];
    for (const b of this.butterflies) b.img.destroy();
    this.butterflies = [];
  }
}
