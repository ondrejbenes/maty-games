import Phaser from 'phaser';
import type { ControlSide, Difficulty, HudState, MatchResult, PlayerId, Scores } from '../../engine/types';
import { PLAYERS, getActiveHeroes, getSides } from '../../engine/config';
import { makeResult } from '../../engine/result';
import { AMBIENT_GLOWS, BEAM_TEX_OX, BEAM_TEX_W, GLOW_TEX_HALF, HERO_DRAW_H, HERO_TEX, TEX, buildTextures, propSprites } from './art';
import type { Sfx } from './sfx';
import {
  BEAM_ANGLE_DEG,
  BEAM_RANGE,
  CLOSE_REVEAL_RADIUS,
  DARK_ALPHA,
  FINISH_REASON,
  GHOST_COLORS,
  GHOST_COUNT,
  GHOST_MAX_SPEED,
  GHOST_NETTED_SPEED,
  GHOST_POINTS,
  GHOST_RADIUS,
  GHOST_SLOW_SPEED,
  GHOST_SPEED_RATE,
  GHOST_ACCEL_MS,
  GHOST_BOUNDS,
  HIDDEN_ALPHA,
  HUNT_CHIP_TEXT,
  INTRO_BANNER,
  INTRO_MS,
  MAX_HP,
  NET_HOLD_MS,
  NET_RADIUS,
  NETTED_SPEED_FACTOR,
  OBSTACLES,
  PLAYER_BOUNDS,
  PLAYER_RADIUS,
  PLAYER_SPEED,
  RESPAWN_MS,
  SPAWNS,
  SPAWN_AIM,
  SIDE_KEY_CODES,
  TIME_UP_BANNER,
  TIME_UP_MS,
  VIEW_H,
  VIEW_W,
  aimAngleRad,
  aimFromInput,
  aimVector,
  applyCatch,
  approachSpeed,
  beamOrigin,
  buildHud,
  catchFloater,
  difficultyChipText,
  facingForAim,
  fleeDirection,
  ghostAimPoint,
  ghostSpeedTarget,
  ghostVisibility,
  heroMap,
  heroTag,
  huntDurationMs,
  isAimDir,
  isGhostInBeam,
  isGhostNetted,
  moveVector,
  moveWithCollision,
  netCueText,
  netHoldFraction,
  nettingSide,
  noNetProgress,
  nudgeToWalkable,
  phaseLengthMs,
  resolveGhostDuration,
  sideInput,
  sideOfHero,
  spawnGhostSpot,
  stepGhostPosition,
  stepNetHold,
  tickRespawn,
  timeUpBannerSub,
  timeoutTransition,
  wanderDirection,
  type AimDir,
  type Facing,
  type GhostColor,
  type GhostDurationSec,
  type GhostState,
  type NetProgress,
  type Phase,
  type SideInput,
} from './rules';

export const SCENE_KEY = 'ghost-hunt';

const FONT = '"Press Start 2P", monospace';
/** Longest frame step simulated; larger hitches are dropped instead of teleporting entities. */
const MAX_FRAME_MS = 100;
const TAU = Math.PI * 2;

/**
 * Depth bands: backdrop 0, under-fog 16, y-sorted world props/shadows/players 100+y, darkness overlay 1500,
 * ambient + cone + aura additive glows 1505-1516, chevrons 1528, lit/hidden ghosts 1550 (above darkness so
 * hidden ghosts stay faintly visible and lit ghosts pop), fireflies 1560, front fog 1570, leaves/bats 1580,
 * FX 1600, nameplates 1800, floaters 1850, net progress ring/cues 1860, chips 2100, banners 2300+.
 */
const WORLD_BASE = 100;
const UNDER_FOG_DEPTH = 16;
const DARK_DEPTH = 1500;
const AMBIENT_GLOW_DEPTH = 1505;
const CONE_GLOW_DEPTH = 1512;
const AURA_DEPTH = 1514;
const CHEVRON_DEPTH = 1528;
const GHOST_GLOW_DEPTH = 1549;
const GHOST_BASE_DEPTH = 1550;
const FIREFLY_DEPTH = 1560;
const FRONT_FOG_DEPTH = 1570;
const LEAF_DEPTH = 1580;
const BAT_DEPTH = 1585;
const FX_DEPTH = 1600;
const NAME_DEPTH = 1800;
const FLOAT_DEPTH = 1850;
const RING_DEPTH = 1860;
const CUE_DEPTH = 1865;
const CHIP_DEPTH = 2100;
const INTRO_DEPTH = 2300;
const TIMEUP_DEPTH = 2310;

/** Warm aura erased around each hero so they are always readable on the dark ground. */
const PLAYER_AURA_RADIUS = 118;
const GHOST_GLOW_RADIUS = 68;
const NET_DISPLAY_SCALE = 0.9;
const NET_SWING_MS = 300;
const NET_FLASH_MS = 280;

const HERO_TEXT: Record<PlayerId, string> = {
  mario: '#ff9e96',
  luigi: '#9be59a',
  peach: '#ffb8dd',
  daisy: '#ffd27a',
  bowser: '#ffb070',
  waluigi: '#c9a6ff',
};
const SIDE_TEXT: Record<ControlSide, string> = { left: '#ffe066', right: '#bfe6ff' };
const SIDE_HEX: Record<ControlSide, number> = { left: 0xffe066, right: 0x9fd8ff };
const GHOST_TINTS: Record<GhostColor, number> = { white: 0xdfe8ff, cyan: 0x8fe9ff, lilac: 0xd2b0ff };

const GAME_CODES = new Set<string>([
  ...SIDE_KEY_CODES.left.up,
  ...SIDE_KEY_CODES.left.down,
  ...SIDE_KEY_CODES.left.left,
  ...SIDE_KEY_CODES.left.right,
  ...SIDE_KEY_CODES.right.up,
  ...SIDE_KEY_CODES.right.down,
  ...SIDE_KEY_CODES.right.left,
  ...SIDE_KEY_CODES.right.right,
]);

export interface GhostHuntConfig {
  durationSec: GhostDurationSec;
  difficulty: Difficulty;
  leftHero: PlayerId;
  rightHero: PlayerId;
}

export interface GhostHuntHooks {
  updateHud(state: HudState): void;
  finish(result: MatchResult): void;
  isExternallyPaused(): boolean;
  onReady(scene: GhostHuntScene): void;
}

export interface GhostPlayerSnapshot {
  id: PlayerId;
  side: ControlSide;
  tag: 'P1' | 'P2';
  x: number;
  y: number;
  aimDir: AimDir;
  /** Aim angle in radians (0 = right, PI/2 = down). */
  aimAngle: number;
  facing: Facing;
  speed: number;
  nettingId: number | null;
}

export interface GhostSnapshot {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** 'lit' = beam-lit; 'close' = revealed without a beam (close range or snared by a net); 'hidden' = faint. */
  state: GhostState;
  litBy: PlayerId[];
  color: GhostColor;
  points: number;
  speed: number;
  /** Current target speed from ghostSpeedTarget (40 / max / damped max while beam-lit + netted). */
  speedTarget: number;
  beamLit: boolean;
  closeRevealed: boolean;
  visible: boolean;
  /** Tied to a net this frame (contact or hold progress active). */
  netted: boolean;
  alive: boolean;
  respawnMs: number;
  /** Highest net-hold progress on this ghost (0..NET_HOLD_MS). */
  netProgressMs: number;
  netProgress: NetProgress;
  nettingBy: ControlSide | null;
  netContact: ControlSide[];
}

export interface CatchRecord {
  ghostId: number;
  hero: PlayerId;
  side: ControlSide;
  points: number;
  color: GhostColor;
  x: number;
  y: number;
  atMs: number;
}

export interface GhostHuntSnapshot {
  phase: Phase;
  timeLeftMs: number;
  durationSec: GhostDurationSec;
  difficulty: Difficulty;
  beamAngleDeg: number;
  ghostMaxSpeed: number;
  beamRange: number;
  leftHero: PlayerId;
  rightHero: PlayerId;
  sides: Record<ControlSide, PlayerId>;
  heroControls: Record<ControlSide, { move: string; jump: string; attack: string }>;
  scores: Scores;
  hp: Record<PlayerId, number>;
  maxHp: Record<PlayerId, number>;
  players: GhostPlayerSnapshot[];
  ghosts: GhostSnapshot[];
  constants: {
    BEAM_RANGE: number;
    BEAM_ANGLE_DEG: Record<Difficulty, number>;
    GHOST_MAX_SPEED: Record<Difficulty, number>;
    GHOST_NETTED_SPEED: Record<Difficulty, number>;
    NETTED_SPEED_FACTOR: number;
    CLOSE_REVEAL_RADIUS: number;
    GHOST_SLOW_SPEED: number;
    GHOST_ACCEL_MS: number;
    GHOST_SPEED_RATE: number;
    GHOST_COUNT: number;
    GHOST_POINTS: number;
    NET_RADIUS: number;
    NET_HOLD_MS: number;
    RESPAWN_MS: number;
    PLAYER_SPEED: number;
    PLAYER_RADIUS: number;
    INTRO_MS: number;
    TIME_UP_MS: number;
    DARK_ALPHA: number;
    HIDDEN_ALPHA: number;
  };
  lastCatch: CatchRecord | null;
  catchCounts: Record<PlayerId, number>;
  input: { held: string[]; left: SideInput; right: SideInput };
  ghostFrozen: boolean;
  paused: boolean;
  ended: boolean;
}

// ---------------------------------------------------------------- runtime types

interface PlayerRuntime {
  id: PlayerId;
  side: ControlSide;
  tag: 'P1' | 'P2';
  x: number;
  y: number;
  aimDir: AimDir;
  facing: Facing;
  moving: boolean;
  walkPhase: number;
  speed: number;
  nettingId: number | null;
  netHoldMs: number;
  netAnimMs: number;
  netFlashMs: number;
  shadow: Phaser.GameObjects.Image;
  sprite: Phaser.GameObjects.Image;
  net: Phaser.GameObjects.Image;
  torch: Phaser.GameObjects.Image;
  chevron: Phaser.GameObjects.Image;
  aura: Phaser.GameObjects.Image;
  coneGlow: Phaser.GameObjects.Image;
  plate: Phaser.GameObjects.Container;
}

interface GhostRuntime {
  id: number;
  slot: number;
  color: GhostColor;
  alive: boolean;
  respawnMs: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  speed: number;
  /** Target speed chosen this frame (see ghostSpeedTarget). */
  speedTarget: number;
  /** Beam-lit (scared, fleeing, full or damped top speed). */
  lit: boolean;
  beamLit: boolean;
  closeRevealed: boolean;
  visible: boolean;
  netted: boolean;
  state: GhostState;
  litBy: PlayerId[];
  netProgress: NetProgress;
  nettingBy: ControlSide | null;
  netContact: ControlSide[];
  wanderAngle: number;
  turnMs: number;
  wiggleMs: number;
  hiddenPhase: number;
  glintMs: number;
  glintCooldown: number;
  shadow: Phaser.GameObjects.Image;
  sprite: Phaser.GameObjects.Image;
  glow: Phaser.GameObjects.Image;
  glint: Phaser.GameObjects.Image;
}

interface AmbientGlowObj {
  def: (typeof AMBIENT_GLOWS)[number];
  img: Phaser.GameObjects.Image;
}

interface FogPuff {
  img: Phaser.GameObjects.Image;
  x: number;
  y: number;
  vx: number;
  vy: number;
  baseAlpha: number;
  phase: number;
}

interface Firefly {
  img: Phaser.GameObjects.Image;
  x: number;
  y: number;
  vx: number;
  vy: number;
  phase: number;
  speed: number;
}

interface DriftLeaf {
  img: Phaser.GameObjects.Image;
  x: number;
  y: number;
  vx: number;
  vy: number;
  phase: number;
  spin: number;
}

interface SkyBat {
  img: Phaser.GameObjects.Image;
  x: number;
  y: number;
  vx: number;
  amp: number;
  phase: number;
  flap: number;
}

type FxObject = Phaser.GameObjects.Image | Phaser.GameObjects.Text;

interface FxItem {
  obj: FxObject;
  ageMs: number;
  lifeMs: number;
  tick: (item: FxItem, t: number, dt: number) => void;
}

interface FloatOpts {
  size?: number;
  lifeMs?: number;
  rise?: number;
}

function blockyRect(g: Phaser.GameObjects.Graphics, x: number, y: number, w: number, h: number, cut: number): void {
  g.fillRect(x + cut, y, w - cut * 2, h);
  g.fillRect(x, y + cut, w, h - cut * 2);
}

export class GhostHuntScene extends Phaser.Scene {
  private readonly cfg: GhostHuntConfig;
  private readonly hooks: GhostHuntHooks;
  private readonly sfx: Sfx;
  private readonly roster: { leftHero: PlayerId; rightHero: PlayerId };
  private readonly durationSec: GhostDurationSec;
  private readonly difficulty: Difficulty;

  // input
  private held = new Set<string>();
  private inputAttached = false;

  // world
  private players!: Record<ControlSide, PlayerRuntime>;
  private ghosts: GhostRuntime[] = [];
  private ambientGlows: AmbientGlowObj[] = [];
  private underFog: FogPuff[] = [];
  private frontFog: FogPuff[] = [];
  private fireflies: Firefly[] = [];
  private leaves: DriftLeaf[] = [];
  private bats: SkyBat[] = [];
  private fxs: FxItem[] = [];

  // darkness & beams
  private darkRt!: Phaser.GameObjects.RenderTexture;
  private glowStamp!: Phaser.GameObjects.Image;
  private coneStamps!: Record<Difficulty, Phaser.GameObjects.Image>;

  // ui
  private netGfx!: Phaser.GameObjects.Graphics;
  private netCues!: Record<ControlSide, Phaser.GameObjects.Text>;
  private introBanner!: Phaser.GameObjects.Container;
  private introShownMs = 0;
  private timeUpBanner!: Phaser.GameObjects.Container;
  private timeUpSub!: Phaser.GameObjects.Text;
  private timeUpShownMs = 0;
  private timeUpSubKey = '';

  // state
  private phase: Phase = 'intro';
  private phaseTimeLeftMs = INTRO_MS;
  private score: Scores = heroMap(0);
  private catchCounts: Record<PlayerId, number> = heroMap(0);
  private lastCatch: CatchRecord | null = null;
  private elapsedMs = 0;
  private lastTickSec = -1;
  private lastRevealSfxMs = -1000;
  private ghostFrozen = false;
  private ended = false;

  constructor(cfg: GhostHuntConfig, hooks: GhostHuntHooks, sfx: Sfx) {
    super(SCENE_KEY);
    this.cfg = cfg;
    this.hooks = hooks;
    this.sfx = sfx;
    this.durationSec = resolveGhostDuration(cfg.durationSec);
    this.difficulty = cfg.difficulty;
    this.roster = { leftHero: cfg.leftHero, rightHero: cfg.rightHero };
  }

  private get beamAngleDeg(): number {
    return BEAM_ANGLE_DEG[this.difficulty];
  }

  // ---------------------------------------------------------------- setup

  /** Mario and Luigi use the same photo sprites as Block Bros. Brawl (canonical right-facing PNGs). */
  preload(): void {
    this.load.image('mario', '/sprites/mario.png');
    this.load.image('luigi', '/sprites/luigi.png');
  }

  create(): void {
    buildTextures(this, [BEAM_ANGLE_DEG.easy, BEAM_ANGLE_DEG.normal, BEAM_ANGLE_DEG.hard]);
    this.cameras.main.setBackgroundColor('#080c1a');
    this.add.image(0, 0, TEX.bg).setOrigin(0, 0).setDepth(0);

    this.score = heroMap(0);
    this.catchCounts = heroMap(0);
    this.lastCatch = null;
    this.ended = false;
    this.ghostFrozen = false;
    this.elapsedMs = 0;

    this.buildProps();
    this.buildDarkness();
    this.buildAmbient();
    this.players = { left: this.makePlayer('left'), right: this.makePlayer('right') };
    this.buildGhosts();
    this.buildUi();
    this.buildInput();

    this.enterPhase('intro', INTRO_MS);
    this.updateAmbient(0);
    this.updateVisuals(0);
    this.pushHud();
    this.hooks.onReady(this);
  }

  private buildProps(): void {
    for (const prop of propSprites()) {
      const img = this.add.image(prop.x, prop.y, prop.tex).setOrigin(0.5, 1).setDepth(WORLD_BASE + prop.baseY);
      if (prop.kind === 'tree') img.setScale(0.92);
    }
  }

  private buildDarkness(): void {
    // 256x256 radial glow stamp (scaled per erase); cone stamps for the three beam angles (rotated to aim).
    this.glowStamp = this.make.image({ key: TEX.glow, add: false }).setOrigin(0.5, 0.5);
    this.coneStamps = {
      easy: this.make.image({ key: TEX.cone(BEAM_ANGLE_DEG.easy), add: false }).setOrigin(BEAM_TEX_OX / BEAM_TEX_W, 0.5),
      normal: this.make.image({ key: TEX.cone(BEAM_ANGLE_DEG.normal), add: false }).setOrigin(BEAM_TEX_OX / BEAM_TEX_W, 0.5),
      hard: this.make.image({ key: TEX.cone(BEAM_ANGLE_DEG.hard), add: false }).setOrigin(BEAM_TEX_OX / BEAM_TEX_W, 0.5),
    };
    this.darkRt = this.add.renderTexture(0, 0, VIEW_W, VIEW_H).setOrigin(0, 0).setDepth(DARK_DEPTH);

    for (const def of AMBIENT_GLOWS) {
      const img = this.add
        .image(def.x, def.y, TEX.glow)
        .setScale(def.radius / GLOW_TEX_HALF)
        .setTint(def.tint)
        .setAlpha(def.alpha)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setDepth(AMBIENT_GLOW_DEPTH);
      this.ambientGlows.push({ def, img });
    }
  }

  private buildAmbient(): void {
    // low mist under the darkness (visible in beams) and light mist above it
    for (let i = 0; i < 6; i += 1) {
      const img = this.add
        .image(0, 0, TEX.fog)
        .setTint(0x93a8d8)
        .setAlpha(0.16)
        .setDepth(UNDER_FOG_DEPTH)
        .setBlendMode(Phaser.BlendModes.SCREEN);
      this.underFog.push({
        img,
        x: Math.random() * VIEW_W,
        y: 180 + Math.random() * 500,
        vx: 8 + Math.random() * 14,
        vy: (Math.random() - 0.5) * 4,
        baseAlpha: 0.12 + Math.random() * 0.08,
        phase: Math.random() * TAU,
      });
      img.setScale(1.4 + Math.random() * 0.8, 0.9 + Math.random() * 0.5);
    }
    for (let i = 0; i < 5; i += 1) {
      const img = this.add
        .image(0, 0, TEX.fog)
        .setTint(0xb8c4ff)
        .setAlpha(0.06)
        .setDepth(FRONT_FOG_DEPTH)
        .setBlendMode(Phaser.BlendModes.SCREEN);
      this.frontFog.push({
        img,
        x: Math.random() * VIEW_W,
        y: 200 + Math.random() * 480,
        vx: -10 - Math.random() * 12,
        vy: (Math.random() - 0.5) * 3,
        baseAlpha: 0.045 + Math.random() * 0.04,
        phase: Math.random() * TAU,
      });
      img.setScale(1.7 + Math.random() * 0.8, 1 + Math.random() * 0.4);
    }
    // fireflies drifting over the graveyard
    for (let i = 0; i < 18; i += 1) {
      const x = 60 + Math.random() * (VIEW_W - 120);
      const y = 150 + Math.random() * 520;
      const img = this.add.image(x, y, TEX.firefly).setDepth(FIREFLY_DEPTH).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0.8);
      this.fireflies.push({
        img,
        x,
        y,
        vx: (Math.random() - 0.5) * 22,
        vy: (Math.random() - 0.5) * 16,
        phase: Math.random() * TAU,
        speed: 0.6 + Math.random() * 0.8,
      });
    }
    // drifting autumn leaves
    for (let i = 0; i < 10; i += 1) {
      const x = Math.random() * VIEW_W;
      const y = Math.random() * VIEW_H;
      const img = this.add.image(x, y, TEX.leaf).setDepth(LEAF_DEPTH).setAlpha(0.8).setScale(0.9);
      this.leaves.push({
        img,
        x,
        y,
        vx: -18 - Math.random() * 26,
        vy: 16 + Math.random() * 22,
        phase: Math.random() * TAU,
        spin: (Math.random() - 0.5) * 2.4,
      });
    }
    // sky bats
    for (let i = 0; i < 3; i += 1) {
      const x = 120 + Math.random() * (VIEW_W - 240);
      const y = 18 + Math.random() * 48;
      const img = this.add.image(x, y, TEX.bat).setDepth(BAT_DEPTH).setAlpha(0.85).setScale(0.85);
      this.bats.push({
        img,
        x,
        y,
        vx: (i % 2 === 0 ? 1 : -1) * (42 + Math.random() * 34),
        amp: 6 + Math.random() * 10,
        phase: Math.random() * TAU,
        flap: 8 + Math.random() * 5,
      });
    }
  }

  private heroTexture(id: PlayerId): string {
    return HERO_TEX[id];
  }

  private makePlayer(side: ControlSide): PlayerRuntime {
    const id = side === 'left' ? this.cfg.leftHero : this.cfg.rightHero;
    const tag = heroTag(side);
    const spawn = { ...SPAWNS[side] };
    const aimDir = SPAWN_AIM[side];
    const facing: Facing = side === 'left' ? 1 : -1;
    const heroColor = Phaser.Display.Color.HexStringToColor(PLAYERS[id].color).color;

    const shadow = this.add.image(spawn.x, spawn.y + 4, TEX.shadow).setScale(0.85, 0.7).setDepth(WORLD_BASE + spawn.y - 6);
    const sprite = this.add.image(spawn.x, spawn.y, this.heroTexture(id)).setOrigin(0.5, 1);
    sprite.setScale(HERO_DRAW_H / sprite.height);
    sprite.setFlipX(facing < 0);
    sprite.setDepth(WORLD_BASE + spawn.y + 2);

    const net = this.add
      .image(spawn.x, spawn.y - 40, TEX.net)
      .setOrigin(0.08, 0.5)
      .setScale(NET_DISPLAY_SCALE)
      .setDepth(WORLD_BASE + spawn.y + 3);
    const torch = this.add
      .image(spawn.x, spawn.y - 24, TEX.flashlight)
      .setOrigin(0.15, 0.5)
      .setDepth(WORLD_BASE + spawn.y + 4);
    const chevron = this.add
      .image(spawn.x, spawn.y, TEX.chevron)
      .setOrigin(0.5, 0.5)
      .setDepth(CHEVRON_DEPTH)
      .setAlpha(0.88);
    const aura = this.add
      .image(spawn.x, spawn.y - 36, TEX.glow)
      .setScale(PLAYER_AURA_RADIUS / GLOW_TEX_HALF)
      .setTint(heroColor)
      .setAlpha(0.3)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(AURA_DEPTH);
    const coneGlow = this.add
      .image(spawn.x, spawn.y, TEX.cone(this.beamAngleDeg))
      .setOrigin(BEAM_TEX_OX / BEAM_TEX_W, 0.5)
      .setAlpha(0.34)
      .setTint(0xfff0c0)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(CONE_GLOW_DEPTH);

    const plate = this.add.container(spawn.x, spawn.y - HERO_DRAW_H - 12).setDepth(NAME_DEPTH);
    const pg = this.add.graphics();
    const tagText = this.add.text(0, 0, tag, { fontFamily: FONT, fontSize: '8px', color: side === 'left' ? '#ffe066' : '#bfe6ff' }).setOrigin(0.5);
    const nameText = this.add.text(0, 0, PLAYERS[id].name.toUpperCase(), { fontFamily: FONT, fontSize: '8px', color: HERO_TEXT[id] }).setOrigin(0.5);
    const tagW = Math.ceil(tagText.width) + 8;
    const nameW = Math.ceil(nameText.width);
    const total = tagW + 4 + nameW + 10;
    const h = 18;
    blockyRect(pg, -total / 2 - 2, -h / 2 - 2, total + 4, h + 4, 5);
    pg.fillStyle(0x120d20, 0.94);
    blockyRect(pg, -total / 2, -h / 2, total, h, 4);
    pg.fillStyle(heroColor, 1);
    pg.fillRect(-total / 2 + 4, -h / 2 + 2, 3, h - 4);
    pg.fillStyle(0xffffff, 0.12);
    pg.fillRect(-total / 2 + 10, -h / 2 + 2, total - 16, 2);
    tagText.setPosition(-total / 2 + 8 + tagW / 2, 1);
    nameText.setPosition(-total / 2 + 8 + tagW + 3 + nameW / 2, 1);
    plate.add([pg, tagText, nameText]);

    return {
      id,
      side,
      tag,
      x: spawn.x,
      y: spawn.y,
      aimDir,
      facing,
      moving: false,
      walkPhase: 0,
      speed: 0,
      nettingId: null,
      netHoldMs: 0,
      netAnimMs: 0,
      netFlashMs: 0,
      shadow,
      sprite,
      net,
      torch,
      chevron,
      aura,
      coneGlow,
      plate,
    };
  }

  private buildGhosts(): void {
    for (let i = 0; i < GHOST_COUNT; i += 1) {
      const shadow = this.add.image(0, 0, TEX.shadow).setScale(0.8, 0.65).setDepth(WORLD_BASE + 80).setVisible(false);
      const sprite = this.add
        .image(0, 0, TEX.ghost('white', false))
        .setOrigin(0.5, 0.92)
        .setDepth(GHOST_BASE_DEPTH + i * 0.01)
        .setVisible(false);
      const glow = this.add
        .image(0, 0, TEX.glow)
        .setScale(GHOST_GLOW_RADIUS / GLOW_TEX_HALF)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setDepth(GHOST_GLOW_DEPTH)
        .setVisible(false);
      const glint = this.add
        .image(0, 0, TEX.spark)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setScale(0.55)
        .setDepth(GHOST_BASE_DEPTH + 0.5)
        .setAlpha(0)
        .setVisible(false);
      this.ghosts.push({
        id: i + 1,
        slot: i,
        color: 'white',
        alive: false,
        respawnMs: 0,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        speed: GHOST_SLOW_SPEED,
        speedTarget: GHOST_SLOW_SPEED,
        lit: false,
        beamLit: false,
        closeRevealed: false,
        visible: false,
        netted: false,
        state: 'hidden',
        litBy: [],
        netProgress: noNetProgress(),
        nettingBy: null,
        netContact: [],
        wanderAngle: Math.random() * TAU,
        turnMs: 1000,
        wiggleMs: 0,
        hiddenPhase: Math.random() * TAU,
        glintMs: 0,
        glintCooldown: 2000,
        shadow,
        sprite,
        glow,
        glint,
      });
    }
  }

  private buildUi(): void {
    this.netGfx = this.add.graphics().setDepth(RING_DEPTH);
    this.netCues = {
      left: this.add.text(0, 0, '', { fontFamily: FONT, fontSize: '8px', color: SIDE_TEXT.left }).setOrigin(0.5, 1).setDepth(CUE_DEPTH),
      right: this.add.text(0, 0, '', { fontFamily: FONT, fontSize: '8px', color: SIDE_TEXT.right }).setOrigin(0.5, 1).setDepth(CUE_DEPTH),
    };
    for (const cue of [this.netCues.left, this.netCues.right]) {
      cue.setStroke('#0b0718', 5);
      cue.setShadow(2, 2, '#000000', 0, true, true);
      cue.setVisible(false);
    }

    // top-left difficulty chip
    this.makeChip(difficultyChipText(this.difficulty), 20, 26, 0x9b7cff, 0x160f2c, '#f3ecff', 'left');
    // top-right ghosts/points chip
    this.makeChip(HUNT_CHIP_TEXT, VIEW_W - 20, 26, 0xffa63c, 0x1a1024, '#fff1d6', 'right');

    this.buildIntroBanner();
    this.buildTimeUpBanner();
  }

  private makeChip(text: string, x: number, y: number, accent: number, inner: number, textColor: string, align: 'left' | 'right'): void {
    const t = this.add.text(0, 0, text, { fontFamily: FONT, fontSize: '9px', color: textColor }).setOrigin(0.5);
    const w = Math.ceil(t.width) + 26;
    const h = 28;
    const g = this.add.graphics();
    blockyRect(g, -w / 2 - 3, -h / 2 - 3, w + 6, h + 6, 6);
    g.fillStyle(0x0b0718, 0.9);
    blockyRect(g, -w / 2 - 3, -h / 2 - 3, w + 6, h + 6, 6);
    blockyRect(g, -w / 2, -h / 2, w, h, 4);
    g.fillStyle(accent, 1);
    blockyRect(g, -w / 2, -h / 2, w, h, 4);
    g.fillStyle(inner, 0.96);
    blockyRect(g, -w / 2 + 3, -h / 2 + 3, w - 6, h - 6, 3);
    g.fillStyle(0xffffff, 0.1);
    g.fillRect(-w / 2 + 10, -h / 2 + 5, w - 20, 2);
    const c = this.add.container(align === 'left' ? x + w / 2 : x - w / 2, y, [g, t]).setDepth(CHIP_DEPTH);
    c.setData('w', w);
  }

  private buildIntroBanner(): void {
    const accent = 0x9b7cff;
    const banner = this.add.container(VIEW_W / 2, 184).setDepth(INTRO_DEPTH).setAlpha(0);
    const title = this.add.text(0, -124, INTRO_BANNER.title, { fontFamily: FONT, fontSize: '24px', color: '#ffe066' }).setOrigin(0.5);
    title.setShadow(4, 4, '#1b0f2e', 0, true, true);
    const diff = this.add
      .text(0, -94, `${difficultyChipText(this.difficulty)} · ${phaseDurationLabel(this.durationSec)}`, { fontFamily: FONT, fontSize: '10px', color: '#d9c8ff' })
      .setOrigin(0.5);
    diff.setShadow(2, 2, '#1b0f2e', 0, true, true);
    const howTo = this.add.text(0, -68, INTRO_BANNER.howTo, { fontFamily: FONT, fontSize: '10px', color: '#fff4d6' }).setOrigin(0.5);
    howTo.setShadow(2, 2, '#1b0f2e', 0, true, true);
    const rule1 = this.add.text(0, -40, INTRO_BANNER.rule1, { fontFamily: FONT, fontSize: '11px', color: '#8ff0ff' }).setOrigin(0.5);
    rule1.setShadow(2, 2, '#1b0f2e', 0, true, true);
    const rule2 = this.add.text(0, -16, INTRO_BANNER.rule2, { fontFamily: FONT, fontSize: '9px', color: '#ffe9a0' }).setOrigin(0.5);
    rule2.setShadow(2, 2, '#1b0f2e', 0, true, true);
    const rule3 = this.add.text(0, 8, INTRO_BANNER.rule3, { fontFamily: FONT, fontSize: '9px', color: '#bfe6ff' }).setOrigin(0.5);
    rule3.setShadow(2, 2, '#1b0f2e', 0, true, true);
    const p1 = this.add.text(0, 38, INTRO_BANNER.p1, { fontFamily: FONT, fontSize: '10px', color: '#ffe066' }).setOrigin(0.5);
    p1.setShadow(2, 2, '#1b0f2e', 0, true, true);
    const p2 = this.add.text(0, 58, INTRO_BANNER.p2, { fontFamily: FONT, fontSize: '10px', color: '#bfe6ff' }).setOrigin(0.5);
    p2.setShadow(2, 2, '#1b0f2e', 0, true, true);
    const w = Math.max(560, title.width + 110, howTo.width + 96, rule2.width + 96, rule3.width + 96, p1.width + 90, p2.width + 90);
    const g = this.add.graphics();
    g.fillStyle(0x05030c, 0.4);
    blockyRect(g, -w / 2 + 6, -150, w, 236, 14);
    g.fillStyle(0x0e0a1c, 0.95);
    blockyRect(g, -w / 2 - 4, -160, w + 8, 256, 14);
    g.fillStyle(accent, 1);
    blockyRect(g, -w / 2, -156, w, 248, 12);
    g.fillStyle(0x171126, 0.96);
    blockyRect(g, -w / 2 + 5, -151, w - 10, 238, 9);
    g.fillStyle(0xffffff, 0.1);
    g.fillRect(-w / 2 + 18, -146, w - 36, 4);
    banner.add([g, title, diff, howTo, rule1, rule2, rule3, p1, p2]);
    this.introBanner = banner;
  }

  private buildTimeUpBanner(): void {
    const banner = this.add.container(VIEW_W / 2, 330).setDepth(TIMEUP_DEPTH).setAlpha(0).setScale(0.9);
    const title = this.add.text(0, -26, TIME_UP_BANNER.title, { fontFamily: FONT, fontSize: '30px', color: '#ffe066' }).setOrigin(0.5);
    title.setShadow(5, 5, '#1b0f2e', 0, true, true);
    const sub = this.add.text(0, 26, '', { fontFamily: FONT, fontSize: '11px', color: '#fff4d6' }).setOrigin(0.5);
    sub.setShadow(2, 2, '#1b0f2e', 0, true, true);
    const w = Math.max(470, title.width + 110, 420);
    const g = this.add.graphics();
    g.fillStyle(0x05030c, 0.45);
    blockyRect(g, -w / 2 + 6, -74, w, 132, 14);
    g.fillStyle(0x120c22, 0.95);
    blockyRect(g, -w / 2 - 4, -82, w + 8, 148, 14);
    g.fillStyle(0xffa63c, 1);
    blockyRect(g, -w / 2, -78, w, 140, 12);
    g.fillStyle(0x1a1226, 0.97);
    blockyRect(g, -w / 2 + 5, -73, w - 10, 130, 9);
    banner.add([g, title, sub]);
    this.timeUpBanner = banner;
    this.timeUpSub = sub;
  }

  // ---------------------------------------------------------------- input

  /**
   * Capture-phase window listeners on physical `event.code` (engine's document-level scroll guard runs in
   * the bubble phase and would block Phaser's own keyboard plugin for arrows). Only the 8 movement keys
   * are mapped; F / Numpad 0 / P / Escape are never touched here.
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
    this.held.clear();
  };

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const code = event.code;
    if (!GAME_CODES.has(code)) return;
    if (!this.scene.isActive()) return;
    this.held.add(code);
    event.preventDefault();
  };

  private readonly onKeyUp = (event: KeyboardEvent): void => {
    this.held.delete(event.code);
  };

  private readonly onWindowBlur = (): void => {
    this.held.clear();
  };

  // ---------------------------------------------------------------- phase machine

  private enterPhase(phase: Phase, timeLeftMs: number): void {
    this.phase = phase;
    this.phaseTimeLeftMs = Math.max(0, timeLeftMs);
    this.lastTickSec = -1;
  }

  private hpMap(): Record<PlayerId, number> {
    const hp = heroMap(0);
    hp[this.players.left.id] = MAX_HP;
    hp[this.players.right.id] = MAX_HP;
    return hp;
  }

  private pushHud(): void {
    if (this.ended) return;
    this.hooks.updateHud(buildHud(this.phase, this.phaseTimeLeftMs, this.durationSec, this.score, this.roster));
  }

  private startHunt(): void {
    this.enterPhase('hunt', huntDurationMs(this.durationSec));
    for (const side of ['left', 'right'] as const) {
      const p = this.players[side];
      p.nettingId = null;
      p.netHoldMs = 0;
      p.netAnimMs = 0;
      p.netFlashMs = 0;
      p.speed = 0;
      p.moving = false;
    }
    this.ghosts.forEach((g, index) => {
      this.spawnGhostInto(g, GHOST_COLORS[index % GHOST_COLORS.length]!);
    });
    this.sfx.start();
  }

  private enterTimeUp(): void {
    this.enterPhase('timeUp', TIME_UP_MS);
    this.timeUpShownMs = 0;
    this.timeUpSubKey = '';
    this.timeUpBanner.setAlpha(0).setScale(0.9);
    this.netGfx.clear();
    this.netCues.left.setVisible(false);
    this.netCues.right.setVisible(false);
    for (const side of ['left', 'right'] as const) {
      const p = this.players[side];
      p.speed = 0;
      p.moving = false;
    }
    // Freeze play and clear every net/contact/snare field together so the time-up snapshot never reports a
    // stale netContact, netted flag or hold timer; reveal flags are refreshed for the frozen positions.
    this.clearAllNetState();
    this.sfx.timeUp();
  }

  /** Clears net contact/progress/snare on all ghosts + both players and refreshes frozen reveal flags. */
  private clearAllNetState(): void {
    const players = this.playerList();
    for (const side of ['left', 'right'] as const) {
      const p = this.players[side];
      p.nettingId = null;
      p.netHoldMs = 0;
    }
    for (const g of this.ghosts) {
      g.netProgress = noNetProgress();
      g.nettingBy = null;
      g.netContact = [];
      g.netted = false;
      g.vx = 0;
      g.vy = 0;
      if (g.alive) {
        const vis = ghostVisibility(g.x, g.y, players, g.beamLit, false);
        g.beamLit = vis.beamLit;
        g.lit = vis.beamLit;
        g.closeRevealed = vis.closeRevealed;
        g.visible = vis.visible;
        g.state = vis.state;
        g.speedTarget = ghostSpeedTarget(this.difficulty, { beamLit: g.beamLit, netted: false });
      } else {
        g.beamLit = false;
        g.lit = false;
        g.closeRevealed = false;
        g.visible = false;
        g.state = 'hidden';
        g.speedTarget = GHOST_SLOW_SPEED;
      }
    }
  }

  private finishMatch(): void {
    if (this.ended) return;
    this.ended = true;
    this.clearAllNetState();
    const hp = this.hpMap();
    const maxHp = { ...hp };
    this.hooks.finish(makeResult(this.score, hp, maxHp, this.roster, FINISH_REASON));
  }

  private updatePhase(dt: number): void {
    this.phaseTimeLeftMs = Math.max(0, this.phaseTimeLeftMs - dt);
    if (this.phase === 'hunt' && this.phaseTimeLeftMs > 0) {
      const sec = Math.ceil(this.phaseTimeLeftMs / 1000);
      if (sec <= 5 && sec !== this.lastTickSec) {
        this.lastTickSec = sec;
        this.sfx.tick(sec === 1);
      }
    }
    if (this.phaseTimeLeftMs > 0) return;
    const next = timeoutTransition(this.phase);
    if (next === 'hunt') this.startHunt();
    else if (next === 'timeUp') this.enterTimeUp();
    else this.finishMatch();
  }

  // ---------------------------------------------------------------- ghosts

  private playerList(): { side: ControlSide; x: number; y: number }[] {
    return [
      { side: 'left', x: this.players.left.x, y: this.players.left.y },
      { side: 'right', x: this.players.right.x, y: this.players.right.y },
    ];
  }

  /** Places a fresh hidden ghost in its slot, >= 180 px from both heroes. */
  private spawnGhostInto(g: GhostRuntime, color: GhostColor): void {
    const players = this.playerList();
    const others = this.ghosts.filter((o) => o !== g && o.alive).map((o) => ({ x: o.x, y: o.y }));
    const spot = spawnGhostSpot(players, others);
    g.color = color;
    g.x = spot.x;
    g.y = spot.y;
    g.vx = 0;
    g.vy = 0;
    g.speed = GHOST_SLOW_SPEED;
    g.alive = true;
    g.respawnMs = 0;
    g.speedTarget = GHOST_SLOW_SPEED;
    g.lit = false;
    g.beamLit = false;
    g.closeRevealed = false;
    g.visible = false;
    g.netted = false;
    g.state = 'hidden';
    g.litBy = [];
    g.netProgress = noNetProgress();
    g.nettingBy = null;
    g.netContact = [];
    g.wanderAngle = Math.random() * TAU;
    g.turnMs = 700 + Math.random() * 1300;
    g.wiggleMs = 0;
    g.hiddenPhase = Math.random() * TAU;
    g.glintMs = 0;
    g.glintCooldown = 1400 + Math.random() * 2800;
  }

  private updateGhosts(dt: number): void {
    const players = this.playerList();
    const beamDeg = this.beamAngleDeg;
    for (const side of ['left', 'right'] as const) {
      this.players[side].nettingId = null;
      this.players[side].netHoldMs = 0;
    }
    for (const g of this.ghosts) {
      if (!g.alive) {
        const tick = tickRespawn(g.respawnMs, dt);
        g.respawnMs = tick.respawnMs;
        if (tick.ready) {
          const color = GHOST_COLORS[Math.floor(Math.random() * GHOST_COLORS.length)] ?? 'white';
          this.spawnGhostInto(g, color);
        }
        continue;
      }
      // 1. Flashlight cones: only a beam reveals the scared/fleeing look and speeds a ghost up.
      const litHeroes: PlayerId[] = [];
      const chasers: { x: number; y: number }[] = [];
      for (const side of ['left', 'right'] as const) {
        const p = this.players[side];
        if (isGhostInBeam(g.x, g.y, p, beamDeg)) {
          litHeroes.push(p.id);
          chasers.push({ x: p.x, y: p.y });
        }
      }
      const beamLit = litHeroes.length > 0;

      // 2. Fish-net hold: distance-only contact + continuous dt; beam light is NEVER required to net/catch.
      const wasNetting = g.nettingBy;
      const net = stepNetHold(g.netProgress, g.x, g.y, players, dt);
      g.netProgress = net.progress;
      g.netContact = net.contact;
      g.nettingBy = nettingSide(net.progress);
      if (net.caughtBy) {
        this.completeCatch(g, net.caughtBy);
        continue;
      }
      const netted = isGhostNetted(g.netContact, g.netProgress);
      g.netted = netted;
      if (g.nettingBy && wasNetting === null) this.sfx.netStart();
      for (const side of ['left', 'right'] as const) {
        if (net.contact.includes(side) && g.netProgress[side] > 0) {
          const p = this.players[side];
          if (p.nettingId === null || g.netProgress[side] > p.netHoldMs) {
            p.nettingId = g.id;
            p.netHoldMs = g.netProgress[side];
          }
        }
      }

      // 3. Reveal state: beam-lit OR close to a hero OR tied to a net (visible); otherwise faint hidden.
      const vis = ghostVisibility(g.x, g.y, players, beamLit, netted);
      g.beamLit = vis.beamLit;
      g.lit = vis.beamLit;
      g.litBy = vis.beamLit ? litHeroes : [];
      g.closeRevealed = vis.closeRevealed;
      g.netted = vis.netted;
      g.state = vis.state;
      const wasVisible = g.visible;
      g.visible = vis.visible;
      if (vis.visible && !wasVisible) this.onGhostRevealed(g, vis.beamLit);

      // 4. Movement: beam-lit ghosts flee (at damped speed while netted); everything else drifts at 40 px/s.
      // Close proximity alone is not "under light" and never speeds a ghost up.
      let dir: { x: number; y: number };
      if (vis.beamLit) {
        dir = fleeDirection(g.x, g.y, chasers);
      } else {
        g.turnMs -= dt;
        if (g.turnMs <= 0) {
          g.turnMs = 900 + Math.random() * 1400;
          g.wanderAngle += (Math.random() * 2 - 1) * 2.4;
        }
        dir = wanderDirection(g.wanderAngle);
      }
      const target = ghostSpeedTarget(this.difficulty, { beamLit: vis.beamLit, netted: vis.netted });
      g.speedTarget = target;
      g.speed = approachSpeed(g.speed, target, dt);
      g.vx = dir.x * g.speed;
      g.vy = dir.y * g.speed;
      if (!this.ghostFrozen) {
        const pos = stepGhostPosition(g.x, g.y, g.vx, g.vy, dt, GHOST_RADIUS, GHOST_BOUNDS);
        g.x = pos.x;
        g.y = pos.y;
        g.vx = pos.vx;
        g.vy = pos.vy;
        // Keep the flee direction biased outward so a reflected ghost keeps running away next frame.
        if (vis.beamLit) g.wanderAngle = Math.atan2(g.vy, g.vx);
      }
      if (netted) g.wiggleMs += dt;
    }
  }

  private onGhostRevealed(g: GhostRuntime, byBeam: boolean): void {
    g.glintMs = 0;
    if (this.elapsedMs - this.lastRevealSfxMs > 90) {
      this.lastRevealSfxMs = this.elapsedMs;
      this.sfx.reveal();
    }
    this.fxText(g.x, g.y - 74, '!', byBeam ? '#fff3a0' : '#9fe8ff', { size: byBeam ? 18 : 16, lifeMs: 520, rise: 20 });
  }

  /** Real catch path: +10 to the hero, poof + floater + sound, ghost hides and respawns after RESPAWN_MS. */
  private completeCatch(g: GhostRuntime, side: ControlSide): void {
    if (this.ended || this.phase !== 'hunt' || !g.alive) return;
    const p = this.players[side];
    this.score = applyCatch(this.score, p.id, GHOST_POINTS);
    this.catchCounts[p.id] = (this.catchCounts[p.id] ?? 0) + 1;
    this.lastCatch = {
      ghostId: g.id,
      hero: p.id,
      side,
      points: GHOST_POINTS,
      color: g.color,
      x: g.x,
      y: g.y,
      atMs: this.elapsedMs,
    };
    const gx = g.x;
    const gy = g.y;
    const tint = GHOST_TINTS[g.color];
    g.alive = false;
    g.respawnMs = RESPAWN_MS;
    g.lit = false;
    g.beamLit = false;
    g.closeRevealed = false;
    g.visible = false;
    g.netted = false;
    g.state = 'hidden';
    g.speedTarget = GHOST_SLOW_SPEED;
    g.litBy = [];
    g.netProgress = noNetProgress();
    g.nettingBy = null;
    g.netContact = [];
    g.vx = 0;
    g.vy = 0;
    g.speed = GHOST_SLOW_SPEED;
    g.sprite.setVisible(false);
    g.glow.setVisible(false);
    g.glint.setVisible(false);
    g.shadow.setVisible(false);
    p.nettingId = null;
    p.netHoldMs = 0;
    p.netAnimMs = NET_SWING_MS;
    p.netFlashMs = NET_FLASH_MS;

    this.sfx.catch();
    this.sfx.poof();
    this.fxText(gx, gy - 58, catchFloater(GHOST_POINTS), HERO_TEXT[p.id], { size: 16, lifeMs: 900, rise: 44 });
    this.fxBurst(gx, gy - 26, TEX.puff, [tint, 0xffffff], 7, 95, 420, 0.7);
    this.fxBurst(gx, gy - 26, TEX.spark, [0xfff3a0, tint], 8, 150, 460, 0.8);
  }

  // ---------------------------------------------------------------- players

  private updatePlayers(dt: number): void {
    for (const side of ['left', 'right'] as const) {
      const p = this.players[side];
      if (p.netAnimMs > 0) p.netAnimMs = Math.max(0, p.netAnimMs - dt);
      if (p.netFlashMs > 0) p.netFlashMs = Math.max(0, p.netFlashMs - dt);
      const input = sideInput(this.held, side);
      const aim = aimFromInput(input);
      if (aim) {
        p.aimDir = aim;
        p.facing = facingForAim(p.facing, aim);
      }
      const vec = moveVector(input);
      p.speed = Math.hypot(vec.vx, vec.vy);
      p.moving = p.speed > 0;
      if (p.moving) {
        const step = dt / 1000;
        const pos = moveWithCollision(p.x, p.y, vec.vx * step, vec.vy * step, PLAYER_RADIUS, OBSTACLES, PLAYER_BOUNDS);
        p.x = pos.x;
        p.y = pos.y;
        p.walkPhase += dt * 0.02;
      }
    }
  }

  // ---------------------------------------------------------------- ambient & fx (delta-driven)

  private updateAmbient(dt: number): void {
    const t = this.elapsedMs;
    for (const f of this.underFog) {
      f.x += f.vx * (dt / 1000);
      f.y += f.vy * (dt / 1000);
      if (f.x > VIEW_W + 180) f.x = -180;
      f.img.setPosition(f.x, f.y + Math.sin(t * 0.0006 + f.phase) * 8);
      f.img.setAlpha(f.baseAlpha * (0.85 + 0.15 * Math.sin(t * 0.0011 + f.phase)));
    }
    for (const f of this.frontFog) {
      f.x += f.vx * (dt / 1000);
      f.y += f.vy * (dt / 1000);
      if (f.x < -200) f.x = VIEW_W + 200;
      f.img.setPosition(f.x, f.y + Math.sin(t * 0.0007 + f.phase) * 10);
      f.img.setAlpha(f.baseAlpha * (0.8 + 0.2 * Math.sin(t * 0.0013 + f.phase)));
    }
    for (const fly of this.fireflies) {
      const pulse = 0.5 + 0.5 * Math.sin(t * 0.003 * fly.speed + fly.phase);
      fly.x += (fly.vx + Math.sin(t * 0.001 + fly.phase) * 12) * (dt / 1000);
      fly.y += (fly.vy + Math.cos(t * 0.0013 + fly.phase) * 9) * (dt / 1000);
      if (fly.x < 40 || fly.x > VIEW_W - 40) fly.vx *= -1;
      if (fly.y < 130 || fly.y > VIEW_H - 30) fly.vy *= -1;
      fly.img.setPosition(fly.x, fly.y);
      fly.img.setAlpha(0.18 + pulse * 0.72);
      fly.img.setScale(0.55 + pulse * 0.45);
    }
    for (const leaf of this.leaves) {
      leaf.phase += dt * 0.004;
      leaf.x += (leaf.vx + Math.sin(leaf.phase) * 22) * (dt / 1000);
      leaf.y += leaf.vy * (dt / 1000);
      if (leaf.y > VIEW_H + 14) {
        leaf.y = -14;
        leaf.x = 100 + Math.random() * (VIEW_W - 200);
      }
      if (leaf.x < -14) leaf.x = VIEW_W + 14;
      leaf.img.setPosition(leaf.x, leaf.y);
      leaf.img.setRotation(leaf.phase * leaf.spin);
      leaf.img.setAlpha(0.55 + 0.3 * Math.sin(leaf.phase * 1.7));
    }
    for (const bat of this.bats) {
      bat.phase += dt * 0.001;
      bat.x += bat.vx * (dt / 1000);
      if (bat.x > VIEW_W + 40) bat.x = -40;
      if (bat.x < -40) bat.x = VIEW_W + 40;
      const flap = 0.35 + 0.65 * Math.abs(Math.sin(t * 0.001 * bat.flap + bat.phase));
      bat.img.setPosition(bat.x, bat.y + Math.sin(t * 0.002 + bat.phase) * bat.amp);
      bat.img.setScale(0.85, 0.85 * flap);
    }
  }

  private addFx(obj: FxObject, lifeMs: number, tick: (item: FxItem, t: number, dt: number) => void): void {
    this.fxs.push({ obj, ageMs: 0, lifeMs, tick });
  }

  private fxText(x: number, y: number, text: string, color: string, opts: FloatOpts = {}): void {
    const size = opts.size ?? 12;
    const lifeMs = opts.lifeMs ?? 750;
    const rise = opts.rise ?? 34;
    const t = this.add
      .text(x, y, text, { fontFamily: FONT, fontSize: `${size}px`, color })
      .setOrigin(0.5, 0.5)
      .setDepth(FLOAT_DEPTH)
      .setStroke('#0b0718', Math.max(4, Math.round(size / 3)))
      .setShadow(2, 2, '#000000', 0, true, true);
    this.addFx(t, lifeMs, (item, k) => {
      item.obj.setPosition(x, y - rise * k);
      item.obj.setAlpha(k < 0.7 ? 1 : Math.max(0, 1 - (k - 0.7) / 0.3));
      item.obj.setScale(1 + 0.25 * Math.max(0, 1 - k * 5));
    });
  }

  private fxBurst(x: number, y: number, tex: string, tints: number[], count: number, speed: number, lifeMs: number, size: number): void {
    for (let i = 0; i < count; i += 1) {
      const a = (i / count) * TAU + Math.random() * 0.6;
      const sp = speed * (0.55 + Math.random() * 0.7);
      const vx = Math.cos(a) * sp;
      const vy = Math.sin(a) * sp - 18;
      const img = this.add
        .image(x, y, tex)
        .setDepth(FX_DEPTH + 2)
        .setTint(tints[i % tints.length] ?? 0xffffff)
        .setScale(size * (0.7 + Math.random() * 0.5))
        .setBlendMode(tex === TEX.spark ? Phaser.BlendModes.ADD : Phaser.BlendModes.NORMAL);
      const life = lifeMs * (0.75 + Math.random() * 0.4);
      this.addFx(img, life, (item, k, step) => {
        item.obj.x += vx * (step / 1000);
        item.obj.y += vy * (step / 1000);
        item.obj.setAlpha(Math.max(0, 1 - k));
        item.obj.setScale(size * (0.7 + 0.5 * k));
        item.obj.rotation += 0.005 * step;
      });
    }
  }

  private updateFx(dt: number): void {
    for (const item of [...this.fxs]) {
      item.ageMs += dt;
      const t = Math.min(1, item.ageMs / item.lifeMs);
      item.tick(item, t, dt);
      if (item.ageMs >= item.lifeMs) {
        const idx = this.fxs.indexOf(item);
        if (idx >= 0) this.fxs.splice(idx, 1);
        item.obj.destroy();
      }
    }
  }

  // ---------------------------------------------------------------- darkness & lighting

  private renderDarkness(): void {
    const rt = this.darkRt;
    rt.clear();
    rt.fill(0x05040f, DARK_ALPHA);
    // ambient glow holes (moon, windows, pumpkins)
    for (const gl of AMBIENT_GLOWS) {
      this.glowStamp.setScale((gl.radius * 0.92) / GLOW_TEX_HALF);
      rt.erase(this.glowStamp, gl.x, gl.y);
    }
    const coneStamp = this.coneStamps[this.difficulty];
    for (const side of ['left', 'right'] as const) {
      const p = this.players[side];
      // warm hero aura hole
      this.glowStamp.setScale((PLAYER_AURA_RADIUS * 0.88) / GLOW_TEX_HALF);
      rt.erase(this.glowStamp, p.x, p.y - 38);
      // flashlight beam hole
      const origin = beamOrigin(p.x, p.y, p.aimDir);
      coneStamp.setRotation(aimAngleRad(p.aimDir));
      rt.erase(coneStamp, origin.x, origin.y);
    }
    for (const g of this.ghosts) {
      if (!g.alive || !g.lit) continue;
      this.glowStamp.setScale((GHOST_GLOW_RADIUS * 0.75) / GLOW_TEX_HALF);
      rt.erase(this.glowStamp, g.x, g.y - 28);
    }
  }

  // ---------------------------------------------------------------- visuals

  private updateVisuals(dt: number): void {
    this.renderDarkness();
    this.updatePlayerVisuals();
    this.updateGhostVisuals(dt);
    this.updateOverlays();
  }

  private updatePlayerVisuals(): void {
    const t = this.elapsedMs;
    for (const side of ['left', 'right'] as const) {
      const p = this.players[side];
      const v = aimVector(p.aimDir);
      const angle = aimAngleRad(p.aimDir);
      const bob = p.moving ? -Math.abs(Math.sin(p.walkPhase)) * 3.2 : -Math.sin(t * 0.004 + (side === 'left' ? 0 : 1.7)) * 1.2;
      const depthY = WORLD_BASE + p.y;
      p.sprite.setPosition(p.x, p.y).setFlipX(p.facing < 0).setDepth(depthY + 2);
      p.sprite.y = p.y + bob;
      p.shadow.setPosition(p.x, p.y + 4).setDepth(depthY - 6);
      p.plate.setPosition(p.x, p.y - HERO_DRAW_H - 12);
      p.torch.setPosition(p.x + v.x * 8, p.y - 26 + v.y * 8).setRotation(angle).setDepth(depthY + 4);

      // fish net: rests on the aim side; when netting, scoops toward the ghost and flashes on catch
      const netting = p.nettingId !== null;
      let nx = p.x + v.x * 9;
      let ny = p.y - 40 + v.y * 9;
      let rot = angle;
      let scale = NET_DISPLAY_SCALE;
      if (netting) {
        const ghost = this.ghosts.find((g) => g.id === p.nettingId && g.alive);
        if (ghost) {
          const k = netHoldFraction(p.netHoldMs);
          const toGx = ghost.x - p.x;
          const toGy = ghostAimPoint(ghost.x, ghost.y).y - (p.y - 38);
          rot = Math.atan2(toGy, toGx);
          const lunge = 6 + 6 * k;
          nx += (toGx / (Math.hypot(toGx, toGy) || 1)) * lunge;
          ny += (toGy / (Math.hypot(toGx, toGy) || 1)) * lunge;
          scale = NET_DISPLAY_SCALE + 0.08 + 0.04 * Math.sin(t * 0.035 + p.x * 0.01);
        }
      } else if (p.netAnimMs > 0) {
        const k = 1 - p.netAnimMs / NET_SWING_MS;
        rot = angle + Math.sin(k * Math.PI * 2) * 0.55;
        scale = NET_DISPLAY_SCALE + 0.14 * Math.sin(k * Math.PI);
      } else if (p.moving) {
        rot = angle + Math.sin(p.walkPhase) * 0.09;
      } else {
        rot = angle + Math.sin(t * 0.0028 + (side === 'left' ? 0 : 1.3)) * 0.035;
      }
      p.net.setPosition(nx, ny + bob).setRotation(rot).setScale(scale).setDepth(depthY + 3);
      if (p.netFlashMs > 0) {
        p.net.setTintFill(0xfff6c8);
      } else if (p.nettingId !== null) {
        p.net.setTint(SIDE_HEX[side]);
      } else {
        p.net.clearTint();
      }

      // ground aim chevron, pointing where the flashlight is aimed
      const cv = 52;
      p.chevron
        .setPosition(p.x + v.x * cv, p.y - 6 + v.y * 34)
        .setRotation(angle)
        .setDepth(CHEVRON_DEPTH)
        .setAlpha(netting ? 1 : 0.82 + 0.1 * Math.sin(t * 0.006));

      // warm hero aura + flashlight cone additive glow
      p.aura
        .setPosition(p.x, p.y - 38)
        .setScale(PLAYER_AURA_RADIUS / GLOW_TEX_HALF)
        .setAlpha(0.26 + (netting ? 0.08 : 0.02 * Math.sin(t * 0.006)));
      const origin = beamOrigin(p.x, p.y, p.aimDir);
      p.coneGlow
        .setPosition(origin.x, origin.y)
        .setRotation(angle)
        .setAlpha(netting ? 0.4 : 0.32 + 0.025 * Math.sin(t * 0.011 + (side === 'left' ? 0 : 2)));
    }
  }

  private updateGhostVisuals(dt: number): void {
    const t = this.elapsedMs;
    for (const g of this.ghosts) {
      if (!g.alive) {
        g.sprite.setVisible(false);
        g.glow.setVisible(false);
        g.glint.setVisible(false);
        g.shadow.setVisible(false);
        continue;
      }
      const beamLit = g.beamLit;
      // close-revealed or snared outside the beam: clearly visible (normal cute look), not the scared/fleeing look
      const spotted = g.visible && !beamLit;
      const netting = g.nettingBy !== null;
      const wiggle = beamLit ? Math.sin(t * 0.035 + g.id * 1.3) * 2.4 : spotted ? Math.sin(t * 0.008 + g.id) * 1.2 : 0;
      const wiggleRot = netting
        ? Math.sin(t * 0.06 + g.id) * 0.2
        : beamLit
          ? Math.sin(t * 0.03 + g.id) * 0.09
          : spotted
            ? Math.sin(t * 0.006 + g.id) * 0.05
            : Math.sin(t * 0.004 + g.hiddenPhase) * 0.04;
      const bobY = beamLit
        ? Math.sin(t * 0.016 + g.id) * 3
        : spotted
          ? Math.sin(t * 0.008 + g.id) * 2.6
          : Math.sin(t * 0.003 + g.hiddenPhase) * 2.5;
      const netPush = netting ? Math.sin(t * 0.05 + g.id) * 2.5 : 0;

      g.sprite.setVisible(true).setTexture(TEX.ghost(g.color, beamLit));
      g.sprite.setPosition(g.x + wiggle + netPush, g.y + 2 + bobY).setRotation(wiggleRot).setDepth(GHOST_BASE_DEPTH + g.y / 1000);
      g.shadow.setVisible(!beamLit).setPosition(g.x, g.y + 4).setDepth(WORLD_BASE + g.y - 4).setAlpha(netting ? 0.7 : spotted ? 0.5 : 0.45);

      if (beamLit) {
        g.sprite.setAlpha(1);
        g.glow.setVisible(true).setPosition(g.x, g.y - 28).setTint(GHOST_TINTS[g.color]).setAlpha(0.42 + 0.14 * Math.sin(t * 0.012 + g.id) + (netting ? 0.16 : 0));
        g.glint.setVisible(false);
        g.glintMs = 0;
      } else if (spotted) {
        g.sprite.setAlpha(1);
        g.glow
          .setVisible(true)
          .setPosition(g.x, g.y - 28)
          .setTint(netting ? 0xffd98a : 0x9fe8ff)
          .setAlpha((netting ? 0.36 : 0.3) + 0.08 * Math.sin(t * 0.01 + g.id));
        g.glint.setVisible(false);
        g.glintMs = 0;
      } else {
        // hidden outside beam, close radius and net: faint shimmer + periodic eye glints
        const shimmer = HIDDEN_ALPHA + 0.02 * Math.sin(t * 0.0035 + g.hiddenPhase);
        g.sprite.setAlpha(shimmer);
        g.glow.setVisible(false);
        g.glintCooldown -= dt;
        if (g.glintCooldown <= 0 && g.glintMs <= 0) {
          g.glintMs = 520;
          g.glintCooldown = 2600 + Math.random() * 3200;
        }
        if (g.glintMs > 0) {
          g.glintMs = Math.max(0, g.glintMs - dt);
          const k = 1 - g.glintMs / 520;
          const a = Math.sin(k * Math.PI);
          g.glint.setVisible(true).setPosition(g.x + 6, g.y - 34 + bobY).setAlpha(a * 0.75).setScale(0.35 + 0.35 * a).setTint(0xcfe6ff);
        } else {
          g.glint.setVisible(false);
        }
      }
    }
  }

  private updateOverlays(): void {
    const t = this.elapsedMs;
    // net progress ring + cue near each ghost being netted
    this.netGfx.clear();
    this.netCues.left.setVisible(false);
    this.netCues.right.setVisible(false);
    if (this.phase === 'hunt') {
      // dotted cyan/gold "spotted" ring around close-revealed or snared ghosts that are outside the beam
      for (const g of this.ghosts) {
        if (!g.alive || !g.visible || g.beamLit) continue;
        const cx = g.x;
        const cy = g.y - 36;
        const pulse = 0.5 + 0.5 * Math.sin(t * 0.006 + g.id);
        for (let i = 0; i < 8; i += 1) {
          const a = (i / 8) * TAU + t * 0.0009;
          const dx = Math.round(cx + Math.cos(a) * 36);
          const dy = Math.round(cy + Math.sin(a) * 36);
          this.netGfx.fillStyle(0x0a0718, 0.6);
          this.netGfx.fillRect(dx - 4, dy - 4, 8, 8);
          this.netGfx.fillStyle(i % 2 === 0 ? 0x9fe8ff : 0xffd98a, 0.55 + 0.4 * pulse);
          this.netGfx.fillRect(dx - 3, dy - 3, 6, 6);
        }
      }
      for (const g of this.ghosts) {
        if (!g.alive || !g.nettingBy) continue;
        const side = g.nettingBy;
        const prog = g.netProgress[side];
        const frac = netHoldFraction(prog);
        const cx = g.x;
        const cy = g.y - 36;
        // dark backing disc + ring
        this.netGfx.fillStyle(0x0a0718, 0.55);
        this.netGfx.fillCircle(cx, cy, 25);
        this.netGfx.lineStyle(8, 0x0a0718, 0.9);
        this.netGfx.strokeCircle(cx, cy, 28);
        this.netGfx.lineStyle(6, SIDE_HEX[side], 0.95);
        this.netGfx.beginPath();
        this.netGfx.arc(cx, cy, 28, -Math.PI / 2, -Math.PI / 2 + Math.max(0.0001, frac) * TAU, false);
        this.netGfx.strokePath();
        // netting spark at ring start
        const px = cx + Math.cos(-Math.PI / 2 + frac * TAU) * 28;
        const py = cy + Math.sin(-Math.PI / 2 + frac * TAU) * 28;
        this.netGfx.fillStyle(0xffffff, 0.95);
        this.netGfx.fillRect(Math.round(px - 3), Math.round(py - 3), 6, 6);
        // percentage ring pulse
        if (frac > 0.82) {
          this.netGfx.lineStyle(3, 0xffffff, 0.35 + 0.35 * Math.sin(t * 0.04));
          this.netGfx.strokeCircle(cx, cy, 33);
        }
        const cue = this.netCues[side];
        cue.setVisible(true);
        cue.setText(`${side === 'left' ? 'P1' : 'P2'} ${netCueText(prog)}`);
        // keep the cue clear of both nametags (lift above them) and of the top chips (drop below the ring)
        let cueY = cy - 36;
        for (const s2 of ['left', 'right'] as const) {
          const pl = this.players[s2];
          const plateY = pl.y - HERO_DRAW_H - 12;
          if (Math.abs(cx - pl.x) < 82 && Math.abs(cueY - plateY) < 38) cueY = Math.min(cueY, plateY - 28);
        }
        if (cueY < 56) cueY = cy + 44;
        cue.setPosition(cx, cueY);
      }
    }
    // intro banner in/out animation
    if (this.phase === 'intro') {
      this.introShownMs += this.lastFrameDt;
      const inT = Math.min(1, this.introShownMs / 170);
      const outT = Math.min(1, Math.max(0, this.phaseTimeLeftMs / 240));
      const x = inT - 1;
      const back = 1 + 2.70158 * x * x * x + 1.70158 * x * x;
      this.introBanner.setAlpha(inT * outT);
      this.introBanner.setScale(inT >= 1 ? 1 : 0.92 + 0.08 * back);
    } else if (this.introBanner.alpha > 0) {
      this.introBanner.setAlpha(0);
    }
    // time-up banner
    if (this.phase === 'timeUp') {
      this.timeUpShownMs += this.lastFrameDt;
      const inT = Math.min(1, this.timeUpShownMs / 160);
      const outT = Math.min(1, Math.max(0, this.phaseTimeLeftMs / 160));
      const x = inT - 1;
      const back = 1 + 2.70158 * x * x * x + 1.70158 * x * x;
      this.timeUpBanner.setAlpha(inT * outT).setScale(inT >= 1 ? 1 : 0.9 + 0.1 * back);
      const sub = timeUpBannerSub(
        PLAYERS[this.players.left.id].name,
        this.score[this.players.left.id] ?? 0,
        PLAYERS[this.players.right.id].name,
        this.score[this.players.right.id] ?? 0,
      );
      if (sub !== this.timeUpSubKey) {
        this.timeUpSubKey = sub;
        this.timeUpSub.setText(sub);
      }
    } else if (this.timeUpBanner.alpha > 0) {
      this.timeUpBanner.setAlpha(0);
    }
  }

  private lastFrameDt = 0;

  // ---------------------------------------------------------------- main loop

  update(_time: number, delta: number): void {
    if (this.ended) return;
    // Safety net for pauses requested while the scene was still booting.
    if (this.hooks.isExternallyPaused()) return;
    // Clamp delta so a hitch or resume can never teleport timers, hold progress or entities.
    const dt = Math.min(Math.max(Number.isFinite(delta) ? delta : 0, 0), MAX_FRAME_MS);
    this.lastFrameDt = dt;
    this.elapsedMs += dt;

    this.updateAmbient(dt);
    this.updateFx(dt);
    this.updatePhase(dt);
    if (this.ended) return;
    if (this.phase === 'hunt') {
      this.updatePlayers(dt);
      this.updateGhosts(dt);
      if (this.ended) return;
    }
    this.updateVisuals(dt);
    this.pushHud();
  }

  // ---------------------------------------------------------------- debug API (dev only)

  debugSnapshot(): GhostHuntSnapshot {
    const hp = this.hpMap();
    const hud = buildHud(this.phase, this.phaseTimeLeftMs, this.durationSec, this.score, this.roster);
    const sides = getSides(this.roster);
    return {
      phase: this.phase,
      timeLeftMs: this.phaseTimeLeftMs,
      durationSec: this.durationSec,
      difficulty: this.difficulty,
      beamAngleDeg: this.beamAngleDeg,
      ghostMaxSpeed: GHOST_MAX_SPEED[this.difficulty],
      beamRange: BEAM_RANGE,
      leftHero: this.cfg.leftHero,
      rightHero: this.cfg.rightHero,
      sides,
      heroControls: {
        left: { move: 'W A S D', jump: '', attack: '' },
        right: { move: '← ↑ ↓ →', jump: '', attack: '' },
      },
      scores: { ...this.score },
      hp,
      maxHp: hud.maxHp,
      players: (['left', 'right'] as const).map((side) => {
        const p = this.players[side];
        return {
          id: p.id,
          side: p.side,
          tag: p.tag,
          x: p.x,
          y: p.y,
          aimDir: p.aimDir,
          aimAngle: aimAngleRad(p.aimDir),
          facing: p.facing,
          speed: p.speed,
          nettingId: p.nettingId,
        };
      }),
      ghosts: this.ghosts.map((g) => ({
        id: g.id,
        x: g.x,
        y: g.y,
        vx: g.vx,
        vy: g.vy,
        state: g.alive ? g.state : 'hidden',
        litBy: [...g.litBy],
        color: g.color,
        points: GHOST_POINTS,
        speed: g.speed,
        speedTarget: g.alive ? g.speedTarget : GHOST_SLOW_SPEED,
        beamLit: g.alive && g.beamLit,
        closeRevealed: g.alive && g.closeRevealed,
        visible: g.alive && g.visible,
        netted: g.alive && g.netted,
        alive: g.alive,
        respawnMs: g.respawnMs,
        netProgressMs: Math.max(g.netProgress.left, g.netProgress.right),
        netProgress: { left: g.netProgress.left, right: g.netProgress.right },
        nettingBy: g.nettingBy,
        netContact: [...g.netContact],
      })),
      constants: {
        BEAM_RANGE,
        BEAM_ANGLE_DEG: { ...BEAM_ANGLE_DEG },
        GHOST_MAX_SPEED: { ...GHOST_MAX_SPEED },
        GHOST_NETTED_SPEED: { ...GHOST_NETTED_SPEED },
        NETTED_SPEED_FACTOR,
        CLOSE_REVEAL_RADIUS,
        GHOST_SLOW_SPEED,
        GHOST_ACCEL_MS,
        GHOST_SPEED_RATE,
        GHOST_COUNT,
        GHOST_POINTS,
        NET_RADIUS,
        NET_HOLD_MS,
        RESPAWN_MS,
        PLAYER_SPEED,
        PLAYER_RADIUS,
        INTRO_MS,
        TIME_UP_MS,
        DARK_ALPHA,
        HIDDEN_ALPHA,
      },
      lastCatch: this.lastCatch ? { ...this.lastCatch } : null,
      catchCounts: { ...this.catchCounts },
      input: { held: [...this.held], left: sideInput(this.held, 'left'), right: sideInput(this.held, 'right') },
      ghostFrozen: this.ghostFrozen,
      paused: false,
      ended: this.ended,
    };
  }

  private activeSide(hero: PlayerId): ControlSide | null {
    return sideOfHero(hero, this.roster);
  }

  debugPlacePlayer(hero: PlayerId, x: number, y: number, aimDir?: AimDir): boolean {
    if (this.ended) return false;
    const side = this.activeSide(hero);
    if (!side) return false;
    if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
    if (aimDir !== undefined && !isAimDir(aimDir)) return false;
    const p = this.players[side];
    const pos = nudgeToWalkable(x, y, PLAYER_RADIUS, OBSTACLES, PLAYER_BOUNDS);
    p.x = pos.x;
    p.y = pos.y;
    p.moving = false;
    p.speed = 0;
    if (aimDir !== undefined) {
      p.aimDir = aimDir;
      p.facing = facingForAim(p.facing, aimDir);
    }
    return true;
  }

  debugPlaceGhost(id: number, x: number, y: number): boolean {
    if (this.ended || !Number.isFinite(x) || !Number.isFinite(y)) return false;
    const g = this.ghosts.find((gh) => gh.id === id && gh.alive);
    if (!g) return false;
    const minX = GHOST_BOUNDS.x + GHOST_RADIUS;
    const maxX = GHOST_BOUNDS.x + GHOST_BOUNDS.w - GHOST_RADIUS;
    const minY = GHOST_BOUNDS.y + GHOST_RADIUS;
    const maxY = GHOST_BOUNDS.y + GHOST_BOUNDS.h - GHOST_RADIUS;
    g.x = Math.min(maxX, Math.max(minX, x));
    g.y = Math.min(maxY, Math.max(minY, y));
    g.vx = 0;
    g.vy = 0;
    return true;
  }

  debugSetPlayerAim(hero: PlayerId, dir: AimDir): boolean {
    if (this.ended || !isAimDir(dir)) return false;
    const side = this.activeSide(hero);
    if (!side) return false;
    const p = this.players[side];
    p.aimDir = dir;
    p.facing = facingForAim(p.facing, dir);
    return true;
  }

  /**
   * Real net-catch completion for QA: requires hunt phase, an alive ghost and the chosen hero to be in
   * actual net contact (within NET_RADIUS). Sets that hero's hold timer to NET_HOLD_MS and runs the real
   * stepNetHold + completeCatch path (+10, poof, respawn timer, catch record). Hero defaults to the current
   * netter, else the closest hero in contact. Returns false when nobody (or the given hero) is in contact.
   */
  debugCatchGhost(id: number, hero?: PlayerId): boolean {
    if (this.ended || this.phase !== 'hunt') return false;
    const g = this.ghosts.find((gh) => gh.id === id && gh.alive);
    if (!g) return false;
    const players = this.playerList();
    let side: ControlSide | null = null;
    if (hero !== undefined) {
      side = this.activeSide(hero);
      if (!side) return false;
    } else if (g.nettingBy) {
      side = g.nettingBy;
    } else {
      let bestDist = Infinity;
      for (const p of players) {
        const d = Math.hypot(p.x - g.x, p.y - g.y);
        if (d <= NET_RADIUS + 1e-6 && d < bestDist) {
          bestDist = d;
          side = p.side;
        }
      }
    }
    if (!side) return false;
    const ps = players.find((p) => p.side === side);
    if (!ps) return false;
    if (Math.hypot(ps.x - g.x, ps.y - g.y) > NET_RADIUS + 1e-6) return false;
    const staged: NetProgress = { ...g.netProgress, [side]: NET_HOLD_MS };
    const result = stepNetHold(staged, g.x, g.y, players, 0);
    if (!result.caughtBy) return false;
    g.netProgress = result.progress;
    g.nettingBy = nettingSide(result.progress);
    this.completeCatch(g, result.caughtBy);
    return true;
  }

  /**
   * Sets one side's net-hold timer (0..NET_HOLD_MS) on an alive ghost. Real per-frame contact rules still
   * apply: stay in contact and the next frame(s) advance/complete the catch; leave and it resets to 0.
   */
  debugSetNetProgress(id: number, ms: number, hero?: PlayerId): boolean {
    if (this.ended || this.phase !== 'hunt') return false;
    const g = this.ghosts.find((gh) => gh.id === id && gh.alive);
    if (!g) return false;
    let side: ControlSide | null = hero !== undefined ? this.activeSide(hero) : g.nettingBy;
    if (!side) {
      let bestDist = Infinity;
      for (const sideKey of ['left', 'right'] as const) {
        const p = this.players[sideKey];
        const d = Math.hypot(p.x - g.x, p.y - g.y);
        if (d < bestDist) {
          bestDist = d;
          side = sideKey;
        }
      }
    }
    if (!side) return false;
    const value = Math.min(NET_HOLD_MS, Math.max(0, Number.isFinite(ms) ? ms : 0));
    g.netProgress[side] = value;
    g.nettingBy = nettingSide(g.netProgress);
    return true;
  }

  debugSetGhostFrozen(frozen: boolean): boolean {
    if (this.ended) return false;
    this.ghostFrozen = Boolean(frozen);
    return true;
  }

  debugSetGhostVelocity(id: number, vx: number, vy: number): boolean {
    if (this.ended || !Number.isFinite(vx) || !Number.isFinite(vy)) return false;
    const g = this.ghosts.find((gh) => gh.id === id && gh.alive);
    if (!g) return false;
    g.vx = vx;
    g.vy = vy;
    g.speed = Math.hypot(vx, vy);
    return true;
  }

  debugSetPhaseTimeLeft(ms: number): boolean {
    if (this.ended) return false;
    const value = Number.isFinite(ms) ? ms : 0;
    this.phaseTimeLeftMs = Math.min(phaseLengthMs(this.phase, this.durationSec), Math.max(0, value));
    this.lastTickSec = -1;
    return true;
  }

  debugGetConfig(): { durationSec: GhostDurationSec; difficulty: Difficulty; activeHeroes: [PlayerId, PlayerId] } {
    return { durationSec: this.durationSec, difficulty: this.difficulty, activeHeroes: getActiveHeroes(this.roster) };
  }

  shutdownScene(): void {
    this.detachInput();
    this.held.clear();
    for (const item of this.fxs) item.obj.destroy();
    this.fxs = [];
    this.ghosts = [];
  }
}

/** Short duration label for the intro banner, e.g. `1 MIN`, `4 MIN`. */
function phaseDurationLabel(durationSec: GhostDurationSec): string {
  const mins = durationSec / 60;
  return `${Number.isInteger(mins) ? mins : mins.toFixed(1)} MIN`;
}
