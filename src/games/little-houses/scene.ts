import Phaser from 'phaser';
import type { ControlSide, Difficulty, HudState, MatchResult, PlayerId, Scores, SeasonId } from '../../engine/types';
import { PLAYERS, PLAYER_IDS, getActiveHeroes, getSides } from '../../engine/config';
import { makeResult } from '../../engine/result';
import { TEX, buildTextures } from './art';
import type { Sfx } from './sfx';
import {
  CONTACT_DAMAGE,
  CONTACT_WINDUP_MS,
  DOOR_OPEN_MS,
  ENDING_MS,
  FIGHT_END_MS,
  FIGHT_MS,
  GAMEPLAY_KEY_CODES,
  HOUSES,
  HOUSE_BODY,
  HURT_KNOCKBACK_SPEED,
  INTRO_MS,
  KNOCKBACK_DECAY_MS,
  KNOCK_HOP_MS,
  KNOCK_RADIUS,
  MAX_HP,
  NO_KNOCK_MS,
  OBSTACLES,
  PHASE_MS,
  PICK_MS,
  PLAZA_CENTER,
  PLAZA_FOUNTAIN,
  PLAYER_IFRAMES_MS,
  PLAYER_RADIUS,
  PLAYER_SPEED,
  POOF_MS,
  RED_FINDER_BONUS,
  RED_HP,
  RED_KNOCKBACK_SPEED,
  RED_MS,
  RED_RADIUS,
  RED_SPEED,
  RESPAWN_MS,
  SHIITAKE_CONTACT_RANGE,
  SHIITAKE_KNOCKBACK_SPEED,
  SHIITAKE_POINTS,
  SHIITAKE_RADIUS,
  SHIITAKE_SPEED,
  SHIITAKE_STAGGER_MS,
  SPAWNS,
  SPAWN_FACING,
  SPAWN_INVULN_MS,
  SWAT,
  TOTAL_ROUNDS,
  VIEW_H,
  VIEW_W,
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
  heroMap,
  heroTag,
  hudTimeForPhase,
  moveVector,
  moveWithCollision,
  nearestKnockableHouse,
  nextFacing,
  nextRound,
  noKnocks,
  nudgeToWalkable,
  phaseChipText,
  pickRedHouse,
  pickStatusText,
  positionFree,
  redFoundReason,
  redSpawnPoint,
  redSquishedReason,
  redWanderBounds,
  resolveAction,
  resolvePickOutcome,
  rollShiitakeCounts,
  seasonTagline,
  shouldOpenDoors,
  shiitakeHp,
  shiitakeKillPoints,
  sideInput,
  spawnShiitakePositions,
  stepToward,
  swatKnockback,
  swatRedKnockback,
  targetInSwatRange,
  type Facing,
  type HouseSpec,
  type KnockState,
  type Phase,
  type PickOutcome,
  type SideInput,
} from './rules';

export const SCENE_KEY = 'little-houses';

const FONT = '"Press Start 2P", monospace';
/** Longest frame step the round simulates; larger hitches are dropped instead of teleporting entities. */
const MAX_FRAME_MS = 100;
/** Displayed hero height in px (town scale: readable but smaller than the platformer's 124 px). */
const HERO_DRAW_H = 80;
/**
 * Depth bands: backdrop 0, weather behind 12, houses & ground entities 100 + y (feet / house front base),
 * weather front 1500, ground rings 100 + y - 2, FX 1600, door prompt 1700, nameplates 1800, telegraphs 1850,
 * floating text 1900, chips 2100, flash banner 2200, intro banner 2300.
 */
const DEPTH_BASE = 100;
const WEATHER_BACK_DEPTH = 12;
const WEATHER_FRONT_DEPTH = 1500;
const FX_DEPTH = 1600;
const PROMPT_DEPTH = 1700;
const NAME_DEPTH = 1800;
const WARN_DEPTH = 1850;
const FLOAT_DEPTH = 1900;
/** Door knock badges: above heroes/nameplates/floating text, below the HUD chips. */
const BADGE_DEPTH = 2050;
const CHIP_DEPTH = 2100;
const BANNER_DEPTH = 2200;
const INTRO_DEPTH = 2300;

const HERO_TEXT: Record<PlayerId, string> = {
  mario: '#ff9e96',
  luigi: '#9be59a',
  peach: '#ffb8dd',
  daisy: '#ffd27a',
  bowser: '#ffc07a',
  waluigi: '#d0b0ff',
};
const HERO_FLOAT: Record<PlayerId, string> = {
  mario: '#ff8a7a',
  luigi: '#8ff09a',
  peach: '#ffc2e2',
  daisy: '#ffe08a',
  bowser: '#ffb04a',
  waluigi: '#c9a0ff',
};
const HERO_FX: Record<PlayerId, number[]> = {
  mario: [0x2bb5d6, 0x5b3aa8, 0xff8a7a],
  luigi: [0xf28a2a, 0x2f6df0, 0x8ff09a],
  peach: [0xff86c2, 0xffffff, 0xffd76a],
  daisy: [0xffb52e, 0xffffff, 0x4fc98a],
  bowser: [0xff7a2a, 0xffd23f, 0x3f9a3a],
  waluigi: [0x9d6bff, 0xffd23f, 0x5a2a8a],
};
const SEASON_ACCENT: Record<SeasonId, number> = { spring: 0xff8fbd, summer: 0xffd23f, autumn: 0xf08a2e, winter: 0x9fd4ff };

const KILL_COLORS = [0xffe066, 0xffffff, 0xff9a4a, 0xffd23f];
const RED_COLORS = [0xff4a4a, 0xffd23f, 0xffffff, 0xff8a7a];

/** Always-held weapon mount per hero (right-facing, relative to the hero's feet). */
const HELD: Record<PlayerId, { tex: string; restX: number; restY: number; restAngle: number; scale: number; swingX: number; swingY: number; swingAngle: number }> = {
  mario: { tex: TEX.sword, restX: 28, restY: -46, restAngle: -36, scale: 0.74, swingX: 34, swingY: -44, swingAngle: 38 },
  luigi: { tex: TEX.glove, restX: 28, restY: -38, restAngle: 8, scale: 0.58, swingX: 44, swingY: -42, swingAngle: -6 },
  peach: { tex: TEX.wand, restX: 25, restY: -52, restAngle: 12, scale: 0.84, swingX: 30, swingY: -60, swingAngle: -22 },
  daisy: { tex: TEX.hammer, restX: 33, restY: -42, restAngle: 24, scale: 0.6, swingX: 44, swingY: -46, swingAngle: 96 },
  bowser: { tex: TEX.flame, restX: 34, restY: -36, restAngle: 6, scale: 0.72, swingX: 44, swingY: -40, swingAngle: -28 },
  waluigi: { tex: TEX.racket, restX: 30, restY: -46, restAngle: -18, scale: 0.72, swingX: 42, swingY: -50, swingAngle: 54 },
};

const GAME_CODES = new Set<string>(GAMEPLAY_KEY_CODES);

export interface LittleHousesConfig {
  difficulty: Difficulty;
  /** Already resolved by `create()`: fixed seasons stay, `random` was rolled once for this match. */
  season: SeasonId;
  leftHero: PlayerId;
  rightHero: PlayerId;
}

export interface LittleHousesHooks {
  updateHud(state: HudState): void;
  finish(result: MatchResult): void;
  isExternallyPaused(): boolean;
  onReady(scene: LittleHousesScene): void;
}

export interface HouseSnapshot {
  number: number;
  col: number;
  row: number;
  x: number;
  y: number;
  doorX: number;
  doorY: number;
  cleared: boolean;
  isRed: boolean;
}

export interface PlayerSnapshot {
  id: PlayerId;
  side: ControlSide;
  tag: 'P1' | 'P2';
  x: number;
  y: number;
  hp: number;
  score: number;
  alive: boolean;
  facing: Facing;
  attacking: boolean;
  cooldownMs: number;
  invulnMs: number;
  knockMs: number;
  respawnMs: number;
  weapon: string;
  heldVisible: boolean;
  heldTexture: string;
  flipX: boolean;
}

export interface ShiitakeSnapshot {
  id: number;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  state: 'active' | 'dying';
  facing: Facing;
  contact: Record<PlayerId, number>;
}

export interface RedSnapshot {
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  alive: boolean;
}

export interface InputSnapshot {
  held: string[];
  left: SideInput;
  right: SideInput;
}

export interface LittleHousesSnapshot {
  phase: Phase;
  round: number;
  phaseTimeLeftMs: number;
  resolvedSeason: SeasonId;
  leftHero: PlayerId;
  rightHero: PlayerId;
  sides: Record<ControlSide, PlayerId>;
  scores: Scores;
  hp: Record<PlayerId, number>;
  maxHp: Record<PlayerId, number>;
  redHouseId: number;
  redRevealed: boolean;
  finder: PlayerId | null;
  houses: HouseSnapshot[];
  /** The two active players in side order [left (P1), right (P2)]. */
  players: PlayerSnapshot[];
  shiitakes: ShiitakeSnapshot[];
  redMushroom: RedSnapshot | null;
  lastReason: string;
  input: InputSnapshot;
  /** Pending knock house per hero for the current round (inactive heroes null), reset every round. */
  knocks: Record<PlayerId, number | null>;
  /** Heroes whose knock is registered and who therefore cannot knock again this round. */
  lockedIn: Record<PlayerId, boolean>;
  /** Sides in knock-registration order (first knocker first; left before right within a frame). */
  knockOrder: ControlSide[];
  /** Unique knocked houses resolved at the doors-open beat (empty before it / after round reset). */
  openedHouses: number[];
  /** Outcome of the latest doors-open beat. */
  pickOutcome: 'none' | 'fight' | 'red';
}

// ---------------------------------------------------------------- runtime types

interface PlayerRuntime {
  id: PlayerId;
  side: ControlSide;
  tag: 'P1' | 'P2';
  x: number;
  y: number;
  facing: Facing;
  hp: number;
  alive: boolean;
  respawnMs: number;
  invulnMs: number;
  hurtFlashMs: number;
  cooldownMs: number;
  swingMs: number;
  swingTotalMs: number;
  attackDir: Facing;
  hitIds: Set<number>;
  redHit: boolean;
  kx: number;
  ky: number;
  knockMs: number;
  moving: boolean;
  shadow: Phaser.GameObjects.Image;
  sprite: Phaser.GameObjects.Image;
  held: Phaser.GameObjects.Image;
  cue: Phaser.GameObjects.Image;
  plate: Phaser.GameObjects.Container;
}

interface ShiitakeRuntime {
  id: number;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  state: 'active' | 'dying';
  cause: 'swat' | 'burrow' | 'timeout';
  stateMs: number;
  facing: Facing;
  kx: number;
  ky: number;
  staggerMs: number;
  hitFlashMs: number;
  bobMs: number;
  attackRecoverMs: number;
  /** Sideways wall-detour while a house body blocks the straight chase (ms left, direction and axis). */
  detourMs: number;
  detourDir: Facing;
  detourAxis: 'x' | 'y';
  contact: Record<PlayerId, number>;
  hpDrawn: number;
  shadow: Phaser.GameObjects.Image;
  sprite: Phaser.GameObjects.Image;
  warn: Phaser.GameObjects.Container;
  warnBar: Phaser.GameObjects.Graphics;
  hpGfx: Phaser.GameObjects.Graphics;
}

interface RedRuntime {
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  facing: Facing;
  kx: number;
  ky: number;
  hitFlashMs: number;
  hopMs: number;
  retargetMs: number;
  targetX: number;
  targetY: number;
  homeX: number;
  homeY: number;
  celebrate: boolean;
  poofMs: number;
  hpDrawn: number;
  shadow: Phaser.GameObjects.Image;
  sprite: Phaser.GameObjects.Image;
  ring: Phaser.GameObjects.Image;
  sparkles: Phaser.GameObjects.Image[];
  hpGfx: Phaser.GameObjects.Graphics;
}

interface HouseRuntime {
  spec: HouseSpec;
  img: Phaser.GameObjects.Image;
  doorOpen: Phaser.GameObjects.Image;
  overlay: Phaser.GameObjects.Image;
  sign: Phaser.GameObjects.Container;
  badge: Phaser.GameObjects.Container;
  knockBadge: Record<ControlSide, Chip>;
  /** Remaining door-knock / doors-open wobble (ms); decays to 0 and rests at the lot centre. */
  wobbleMs: number;
  wobbleTotalMs: number;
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

type FxObject = Phaser.GameObjects.Image | Phaser.GameObjects.Text | Phaser.GameObjects.Container;

interface FxItem {
  obj: FxObject;
  ageMs: number;
  lifeMs: number;
  tick: (item: FxItem, t: number, dt: number) => void;
  /** Transient centre-screen flash banners (FIGHT!, TIME'S UP!, POINTS WIPED! ...) are cleared on round start. */
  banner: boolean;
}

interface Chip {
  container: Phaser.GameObjects.Container;
  bg: Phaser.GameObjects.Graphics;
  text: Phaser.GameObjects.Text;
  setText(next: string, accent?: number): void;
}

export class LittleHousesScene extends Phaser.Scene {
  private readonly cfg: LittleHousesConfig;
  private readonly hooks: LittleHousesHooks;
  private readonly sfx: Sfx;
  private readonly roster: { leftHero: PlayerId; rightHero: PlayerId };

  // input
  private held = new Set<string>();
  private inputAttached = false;

  // world objects
  private houseById = new Map<number, HouseRuntime>();
  private players!: Record<ControlSide, PlayerRuntime>;
  private shiitakes: ShiitakeRuntime[] = [];
  private red: RedRuntime | null = null;
  private weather: WeatherParticle[] = [];
  private butterflies: Butterfly[] = [];
  private fxs: FxItem[] = [];

  // ui
  private seasonChip!: Chip;
  private roundChip!: Chip;
  private finderChip!: Chip;
  private statusChip!: Chip;
  private roundChipText = '';
  private statusText = '';
  private statusAccent = -1;
  private prompt!: Chip;
  private promptKey = '';
  private doorGlow!: Phaser.GameObjects.Image;
  private introBanner!: Phaser.GameObjects.Container;
  private introRoundLine!: Phaser.GameObjects.Text;

  // state
  private phase: Phase = 'intro';
  private phaseTimeLeftMs = INTRO_MS;
  private round = 1;
  private redHouseId = 1;
  private redRevealed = false;
  private finder: PlayerId | null = null;
  private cleared = new Set<number>();
  private score: Scores = heroMap(0);
  private knocks: KnockState = noKnocks();
  private knockOrder: ControlSide[] = [];
  private pickOutcome: PickOutcome | null = null;
  private openedHouses: number[] = [];
  private lastReason = '';
  private nextShiitakeId = 1;
  private elapsedMs = 0;
  private lastTickSec = -1;
  private ended = false;

  constructor(cfg: LittleHousesConfig, hooks: LittleHousesHooks, sfx: Sfx) {
    super(SCENE_KEY);
    this.cfg = cfg;
    this.hooks = hooks;
    this.sfx = sfx;
    this.roster = { leftHero: cfg.leftHero, rightHero: cfg.rightHero };
  }

  // ---------------------------------------------------------------- setup

  preload(): void {
    this.load.image('mario', '/sprites/mario.png');
    this.load.image('luigi', '/sprites/luigi.png');
  }

  create(): void {
    const { season } = this.cfg;
    buildTextures(this, season);
    this.cameras.main.setBackgroundColor('#7fd35a');
    this.add.image(0, 0, TEX.bg(season)).setOrigin(0, 0).setDepth(0);
    // Fountain draws above heroes standing north of it (depth follows its front base).
    this.add.image(PLAZA_CENTER.x, PLAZA_CENTER.y - 28, TEX.fountain).setOrigin(0.5, 0.5).setDepth(DEPTH_BASE + PLAZA_FOUNTAIN.y + PLAZA_FOUNTAIN.h);

    this.redHouseId = pickRedHouse();
    this.cleared = new Set();
    this.score = heroMap(0);
    this.round = 1;
    this.finder = null;
    this.redRevealed = false;
    this.lastReason = '';
    this.nextShiitakeId = 1;
    this.ended = false;

    this.buildHouses();
    this.buildWeather();
    this.players = { left: this.makePlayer('left'), right: this.makePlayer('right') };
    this.buildUi();
    this.buildInput();

    this.enterPhase('intro', INTRO_MS);
    this.updateWeather(0);
    this.updateVisuals();
    this.pushHud();
    this.hooks.onReady(this);
  }

  private buildHouses(): void {
    const { season } = this.cfg;
    for (const house of HOUSES) {
      const baseDepth = DEPTH_BASE + house.y + HOUSE_BODY.bottom;
      const img = this.add.image(house.x, house.y, TEX.house(season, house.variant)).setDepth(baseDepth);
      const doorOpen = this.add.image(house.x, house.y + 24, TEX.doorOpen).setDepth(baseDepth + 0.1).setVisible(false);
      const overlay = this.add.image(house.x, house.y, TEX.cleared).setDepth(baseDepth + 0.2).setVisible(false);
      const badge = this.makeNumberBadge(house.number, house.x, house.y + 4, baseDepth + 0.4);
      const sign = this.makeChip('EMPTY', { fontSize: 9, accent: 0xff6a5a, textColor: '#fff4d6', height: 24, padX: 9, depth: baseDepth + 0.5 });
      sign.container.setPosition(house.x, house.y - 22).setVisible(false);
      // P1/P2 knock markers sit on the door above heroes/nameplates so they stay visible when someone stands there.
      const badgeP1 = this.makeChip('P1', { fontSize: 8, accent: 0xffd23f, textColor: '#3a1f0c', height: 18, padX: 5, depth: BADGE_DEPTH, inner: 0xffe9a0 });
      const badgeP2 = this.makeChip('P2', { fontSize: 8, accent: 0x5bb4f0, textColor: '#0d2a44', height: 18, padX: 5, depth: BADGE_DEPTH, inner: 0xbfe4ff });
      badgeP1.container.setVisible(false);
      badgeP2.container.setVisible(false);
      this.houseById.set(house.number, {
        spec: house,
        img,
        doorOpen,
        overlay,
        sign: sign.container,
        badge: badge.container,
        knockBadge: { left: badgeP1, right: badgeP2 },
        wobbleMs: 0,
        wobbleTotalMs: 1,
      });
    }
    this.doorGlow = this.add
      .image(0, 0, TEX.doorGlow)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(DEPTH_BASE + 200)
      .setVisible(false);
  }

  private makeNumberBadge(number: number, x: number, y: number, depth: number): Chip {
    const text = String(number);
    const chip = this.makeChip(text, { fontSize: 11, accent: 0x1b140d, textColor: '#3a1f0c', height: 24, padX: 8, depth, inner: 0xfff3d6 });
    chip.container.setPosition(x, y);
    return chip;
  }

  private makeChip(
    initial: string,
    opts: { fontSize: number; accent: number; textColor: string; height: number; padX: number; depth: number; inner?: number },
  ): Chip {
    const container = this.add.container(0, 0).setDepth(opts.depth);
    const bg = this.add.graphics();
    const text = this.add
      .text(0, Math.round(opts.fontSize * 0.08), initial, { fontFamily: FONT, fontSize: `${opts.fontSize}px`, color: opts.textColor })
      .setOrigin(0.5);
    container.add([bg, text]);
    const h = opts.height;
    const cut = Math.min(7, Math.round(h / 4));
    const chip: Chip = {
      container,
      bg,
      text,
      setText(next: string, accent?: number): void {
        const color = accent ?? opts.accent;
        if (text.text !== next) text.setText(next);
        const w = Math.max(h, Math.ceil(text.width) + opts.padX * 2);
        bg.clear();
        blockyRect(bg, -w / 2 + 3, -h / 2 + 4, w, h, cut);
        bg.fillStyle(0x000000, 0.3);
        bg.fillRect(-w / 2 + 3 + cut, -h / 2 + 4, w - cut * 2, h);
        bg.fillStyle(0x1b140d, 0.95);
        blockyRect(bg, -w / 2 - 3, -h / 2 - 3, w + 6, h + 6, cut + 2);
        bg.fillStyle(color, 0.98);
        blockyRect(bg, -w / 2, -h / 2, w, h, cut);
        bg.fillStyle(opts.inner ?? 0x221913, 0.96);
        blockyRect(bg, -w / 2 + 3, -h / 2 + 3, w - 6, h - 6, Math.max(2, cut - 3));
        bg.fillStyle(0xffffff, 0.12);
        bg.fillRect(-w / 2 + cut + 4, -h / 2 + 5, w - (cut + 4) * 2, 3);
      },
    };
    chip.setText(initial);
    return chip;
  }

  private buildUi(): void {
    this.seasonChip = this.makeChip(seasonTagline(this.cfg.season), {
      fontSize: 9,
      accent: SEASON_ACCENT[this.cfg.season],
      textColor: '#fff6e0',
      height: 26,
      padX: 11,
      depth: CHIP_DEPTH,
    });
    // Left-aligned at x = 20: chip width is stable for a whole match (text never changes).
    this.seasonChip.container.setPosition(20 + (Math.ceil(this.seasonChip.text.width) + 22) / 2, 28);

    this.roundChip = this.makeChip('', { fontSize: 11, accent: SEASON_ACCENT[this.cfg.season], textColor: '#fff6e0', height: 30, padX: 14, depth: CHIP_DEPTH });
    this.roundChip.container.setPosition(VIEW_W / 2, 28);

    this.finderChip = this.makeChip('', { fontSize: 10, accent: 0xffd23f, textColor: '#fff6e0', height: 28, padX: 12, depth: CHIP_DEPTH });
    this.finderChip.container.setPosition(VIEW_W / 2, 62).setVisible(false);

    this.statusChip = this.makeChip('', { fontSize: 9, accent: 0x3a2a20, textColor: '#fff4d6', height: 26, padX: 11, depth: CHIP_DEPTH });
    this.statusChip.container.setPosition(VIEW_W / 2, 62).setVisible(false);

    this.prompt = this.makeChip('', { fontSize: 11, accent: 0x1b140d, textColor: '#3a1f0c', height: 28, padX: 11, depth: PROMPT_DEPTH, inner: 0xffe066 });
    this.prompt.container.setVisible(false);

    // intro banner
    const banner = this.add.container(VIEW_W / 2, 190).setDepth(INTRO_DEPTH).setAlpha(0);
    const title = this.add.text(0, -20, 'LITTLE HOUSES', { fontFamily: FONT, fontSize: '30px', color: '#ffe066' }).setOrigin(0.5);
    title.setShadow(4, 4, '#1b140d', 0, true, true);
    const weather = this.add.text(0, 16, seasonTagline(this.cfg.season), { fontFamily: FONT, fontSize: '12px', color: '#fff4d6' }).setOrigin(0.5);
    weather.setShadow(2, 2, '#1b140d', 0, true, true);
    const roundLine = this.add.text(0, 42, phaseChipText(TOTAL_ROUNDS, 'pick'), { fontFamily: FONT, fontSize: '12px', color: '#ffe066' }).setOrigin(0.5);
    roundLine.setShadow(2, 2, '#1b140d', 0, true, true);
    // Size the plate for the widest label (round 10, two-digit) so every round 1..10 fits; show round 1 now.
    const w = Math.max(title.width + 100, weather.width + 96, roundLine.width + 96);
    roundLine.setText(phaseChipText(1, 'pick'));
    const g = this.add.graphics();
    g.fillStyle(0x0a0705, 0.35);
    blockyRect(g, -w / 2 + 6, -66, w, 132, 14);
    g.fillStyle(0x1b140d, 0.94);
    blockyRect(g, -w / 2 - 4, -76, w + 8, 152, 14);
    g.fillStyle(SEASON_ACCENT[this.cfg.season], 1);
    blockyRect(g, -w / 2, -72, w, 144, 12);
    g.fillStyle(0x221913, 0.95);
    blockyRect(g, -w / 2 + 5, -67, w - 10, 134, 9);
    g.fillStyle(0xffffff, 0.1);
    g.fillRect(-w / 2 + 18, -62, w - 36, 4);
    banner.add([g, title, weather, roundLine]);
    this.introBanner = banner;
    this.introRoundLine = roundLine;
  }

  private heroTexture(id: PlayerId): string {
    switch (id) {
      case 'mario':
        return 'mario';
      case 'luigi':
        return 'luigi';
      case 'peach':
        return TEX.peach;
      case 'daisy':
        return TEX.daisy;
      case 'bowser':
        return TEX.bowser;
      case 'waluigi':
        return TEX.waluigi;
    }
  }

  private makePlayer(side: ControlSide): PlayerRuntime {
    const id = side === 'left' ? this.cfg.leftHero : this.cfg.rightHero;
    const tag = heroTag(side);
    const spawn = SPAWNS[side];
    const facing = SPAWN_FACING[side];
    const shadow = this.add.image(spawn.x, spawn.y + 3, TEX.shadow).setScale(0.9).setDepth(DEPTH_BASE + spawn.y - 5);
    const sprite = this.add.image(spawn.x, spawn.y, this.heroTexture(id)).setOrigin(0.5, 1);
    sprite.setScale(HERO_DRAW_H / sprite.height);
    const cue = this.add.image(spawn.x, spawn.y - 4, TEX.cue).setTint(Phaser.Display.Color.HexStringToColor(PLAYERS[id].color).color).setScale(0.82);
    const held = this.add.image(spawn.x, spawn.y - 44, HELD[id].tex).setOrigin(0.5, 0.5).setScale(HELD[id].scale);

    // nameplate: P1/P2 badge + hero name in a small dark chip
    const plate = this.add.container(spawn.x, spawn.y - HERO_DRAW_H - 10).setDepth(NAME_DEPTH);
    const pg = this.add.graphics();
    const tagText = this.add.text(0, 0, tag, { fontFamily: FONT, fontSize: '8px', color: side === 'left' ? '#ffe066' : '#bfe6ff' }).setOrigin(0.5);
    const nameText = this.add.text(0, 0, PLAYERS[id].name.toUpperCase(), { fontFamily: FONT, fontSize: '8px', color: HERO_TEXT[id] }).setOrigin(0.5);
    const tagW = Math.ceil(tagText.width) + 8;
    const nameW = Math.ceil(nameText.width);
    const total = tagW + 4 + nameW + 10;
    const h = 18;
    const heroColor = Phaser.Display.Color.HexStringToColor(PLAYERS[id].color).color;
    blockyRect(pg, -total / 2 - 2, -h / 2 - 2, total + 4, h + 4, 5);
    pg.fillStyle(0x1b140d, 0.92);
    pg.fillRect(-total / 2 - 2 + 5, -h / 2 - 2, total + 4 - 10, h + 4);
    blockyRect(pg, -total / 2 - 2, -h / 2 - 2, total + 4, h + 4, 5);
    pg.fillStyle(0x1b140d, 0.92);
    blockyRect(pg, -total / 2, -h / 2, total, h, 4);
    pg.fillStyle(heroColor, 1);
    pg.fillRect(-total / 2 + 4, -h / 2 + 2, 3, h - 4);
    tagText.setPosition(-total / 2 + 8 + tagW / 2, 1);
    nameText.setPosition(-total / 2 + 8 + tagW + 3 + nameW / 2, 1);
    plate.add([pg, tagText, nameText]);

    return {
      id,
      side,
      tag,
      x: spawn.x,
      y: spawn.y,
      facing,
      hp: MAX_HP,
      alive: true,
      respawnMs: 0,
      invulnMs: 0,
      hurtFlashMs: 0,
      cooldownMs: 0,
      swingMs: 0,
      swingTotalMs: 1,
      attackDir: facing,
      hitIds: new Set<number>(),
      redHit: false,
      kx: 0,
      ky: 0,
      knockMs: 0,
      moving: false,
      shadow,
      sprite,
      held,
      cue,
      plate,
    };
  }

  // ---------------------------------------------------------------- weather (cosmetic, delta-driven)

  private addWeather(
    texture: string,
    depth: number,
    count: number,
    make: (index: number) => { vx: number; vy: number; alpha: number; scale: number; swayAmp?: number; swayFreq?: number; spin?: number; tint?: number[]; glow?: boolean },
  ): void {
    for (let i = 0; i < count; i += 1) {
      const def = make(i);
      const x = Math.random() * VIEW_W;
      const y = Math.random() * VIEW_H;
      const img = this.add.image(x, y, texture).setDepth(depth).setAlpha(def.alpha).setScale(def.scale);
      if (def.tint && def.tint.length > 0) img.setTint(def.tint[Math.floor(Math.random() * def.tint.length)]!);
      if (def.glow) img.setBlendMode(Phaser.BlendModes.ADD);
      img.rotation = Math.random() * Math.PI * 2;
      this.weather.push({
        img,
        x,
        y,
        vx: def.vx,
        vy: def.vy,
        swayAmp: def.swayAmp ?? 0,
        swayFreq: def.swayFreq ?? 1,
        phase: Math.random() * Math.PI * 2,
        spin: def.spin ?? 0,
      });
    }
  }

  private buildWeather(): void {
    const rnd = (min: number, max: number): number => min + Math.random() * (max - min);
    const W = TEX.weather;
    switch (this.cfg.season) {
      case 'spring': {
        this.addWeather(W.petal, WEATHER_BACK_DEPTH, 22, () => ({
          vx: rnd(-34, -10), vy: rnd(34, 66), swayAmp: rnd(18, 40), swayFreq: rnd(0.7, 1.5), spin: rnd(-2.2, 2.2),
          alpha: rnd(0.8, 0.95), scale: rnd(0.85, 1.25), tint: [0xffffff, 0xffe3ef, 0xffd0e2, 0xffc0d8],
        }));
        this.addWeather(W.rain, WEATHER_FRONT_DEPTH, 12, () => ({
          vx: rnd(-70, -40), vy: rnd(280, 400), alpha: rnd(0.2, 0.3), scale: rnd(0.9, 1.2),
        }));
        break;
      }
      case 'summer': {
        this.addWeather(W.spark, WEATHER_BACK_DEPTH, 24, () => ({
          vx: rnd(6, 22), vy: rnd(-30, -12), swayAmp: rnd(8, 20), swayFreq: rnd(0.8, 1.8), spin: rnd(-0.5, 0.5),
          alpha: rnd(0.5, 0.85), scale: rnd(0.5, 0.9), tint: [0xffffff, 0xfff0a0, 0xffe066], glow: true,
        }));
        this.addWeather(W.spark, WEATHER_FRONT_DEPTH, 5, () => ({
          vx: rnd(10, 26), vy: rnd(-22, -8), swayAmp: rnd(10, 22), swayFreq: rnd(0.7, 1.4), spin: rnd(-0.6, 0.6),
          alpha: rnd(0.3, 0.42), scale: rnd(1.0, 1.4), tint: [0xffffff, 0xfff0a0], glow: true,
        }));
        const tints = [0xffd84a, 0xff8ac4, 0x9fe0ff];
        for (let i = 0; i < 3; i += 1) {
          const img = this.add.image(0, 0, W.butterfly).setDepth(WEATHER_FRONT_DEPTH).setAlpha(0.85).setTint(tints[i]!).setScale(0.9);
          this.butterflies.push({
            img,
            cx: rnd(240, 1040),
            cy: rnd(200, 520),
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
        this.addWeather(W.leaf, WEATHER_BACK_DEPTH, 22, () => ({
          vx: rnd(-62, -22), vy: rnd(40, 80), swayAmp: rnd(30, 62), swayFreq: rnd(0.9, 2.0), spin: rnd(-2.6, 2.6),
          alpha: rnd(0.85, 0.95), scale: rnd(0.9, 1.35), tint: [0xffffff, 0xffc466, 0xff9a4a, 0xffd870, 0xf07a3a],
        }));
        this.addWeather(W.leaf, WEATHER_FRONT_DEPTH, 5, () => ({
          vx: rnd(-70, -30), vy: rnd(46, 76), swayAmp: rnd(36, 58), swayFreq: rnd(0.8, 1.5), spin: rnd(-2.0, 2.0),
          alpha: rnd(0.34, 0.44), scale: rnd(1.4, 1.8), tint: [0xffffff, 0xffb04a, 0xf08a3a],
        }));
        break;
      }
      default: {
        this.addWeather(W.snow, WEATHER_BACK_DEPTH, 46, () => ({
          vx: rnd(-18, 4), vy: rnd(34, 78), swayAmp: rnd(12, 30), swayFreq: rnd(0.6, 1.5),
          alpha: rnd(0.72, 0.95), scale: rnd(0.55, 1.05), tint: [0xffffff, 0xecf6ff, 0xd8ecff],
        }));
        this.addWeather(W.flake, WEATHER_FRONT_DEPTH, 12, () => ({
          vx: rnd(-24, 2), vy: rnd(66, 108), swayAmp: rnd(20, 36), swayFreq: rnd(0.5, 1.1), spin: rnd(-0.8, 0.8),
          alpha: rnd(0.4, 0.5), scale: rnd(0.75, 1.1),
        }));
        break;
      }
    }
  }

  private updateWeather(dt: number): void {
    const s = dt / 1000;
    const t = this.elapsedMs / 1000;
    for (const p of this.weather) {
      if (dt > 0) {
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
      }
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

  // ---------------------------------------------------------------- fx helpers

  private addFx(obj: FxObject, lifeMs: number, tick: (item: FxItem, t: number, dt: number) => void, banner = false): void {
    this.fxs.push({ obj, ageMs: 0, lifeMs, tick, banner });
  }

  /** Destroys every live transient flash banner (only banners; other FX keep running). */
  private clearFlashBanners(): void {
    for (const item of [...this.fxs]) {
      if (!item.banner) continue;
      const idx = this.fxs.indexOf(item);
      if (idx >= 0) this.fxs.splice(idx, 1);
      item.obj.destroy();
    }
  }

  /** Intro banner round line always mirrors the current round (ROUND <N> / 10 · PICK A HOUSE!). */
  private syncIntroRoundLine(): void {
    const label = phaseChipText(this.round, 'pick');
    if (this.introRoundLine.text !== label) this.introRoundLine.setText(label);
  }

  private fxText(x: number, y: number, text: string, color: string, opts: { size?: number; lifeMs?: number; rise?: number } = {}): void {
    const size = opts.size ?? 12;
    const lifeMs = opts.lifeMs ?? 900;
    const rise = opts.rise ?? 26;
    const obj = this.add
      .text(x, y, text, { fontFamily: FONT, fontSize: `${size}px`, color, stroke: '#1b140d', strokeThickness: Math.max(3, Math.round(size / 3)) })
      .setOrigin(0.5)
      .setDepth(FLOAT_DEPTH);
    this.addFx(obj, lifeMs, (item, p) => {
      obj.setPosition(x, y - rise * p);
      obj.setAlpha(p < 0.7 ? 1 : Math.max(0, 1 - (p - 0.7) / 0.3));
      obj.setScale(1 + 0.14 * Math.sin(Math.min(1, item.ageMs / 140) * Math.PI));
    });
  }

  private fxSprite(
    tex: string,
    x: number,
    y: number,
    fromScale: number,
    toScale: number,
    lifeMs: number,
    opts: { rise?: number; flipX?: boolean; angleFrom?: number; angleTo?: number; additive?: boolean; depth?: number; fadePower?: number } = {},
  ): void {
    const obj = this.add.image(x, y, tex).setDepth(opts.depth ?? FX_DEPTH).setScale(fromScale);
    if (opts.flipX) obj.setFlipX(true);
    if (opts.additive) obj.setBlendMode(Phaser.BlendModes.ADD);
    obj.setAngle(opts.angleFrom ?? 0);
    const rise = opts.rise ?? 0;
    const fadePower = opts.fadePower ?? 1.4;
    this.addFx(obj, lifeMs, (_item, p) => {
      const e = 1 - (1 - p) * (1 - p);
      obj.setScale(fromScale + (toScale - fromScale) * e);
      obj.setPosition(x, y - rise * e);
      if (opts.angleTo !== undefined) obj.setAngle((opts.angleFrom ?? 0) + (opts.angleTo - (opts.angleFrom ?? 0)) * p);
      obj.setAlpha(Math.max(0, 1 - Math.pow(p, fadePower)));
    });
  }

  private fxBurst(x: number, y: number, colors: number[], count = 8, speed = 90, lifeMs = 380, size = 6): void {
    for (let i = 0; i < count; i += 1) {
      const a = (i / count) * Math.PI * 2 + Math.random() * 0.5;
      const sp = speed * (0.55 + Math.random() * 0.6);
      const img = this.add.image(x, y, TEX.px).setDisplaySize(size, size).setTint(colors[i % colors.length]!).setDepth(FX_DEPTH);
      const vx = Math.cos(a) * sp;
      const vy = Math.sin(a) * sp - 30;
      this.addFx(img, lifeMs, (item, _p, dt) => {
        const s = dt / 1000;
        img.x += vx * s;
        img.y += vy * s;
        img.setAlpha(Math.max(0, 1 - item.ageMs / lifeMs));
      });
    }
  }

  private flashBanner(title: string, sub: string | null, accent: number, lifeMs: number): void {
    const container = this.add.container(VIEW_W / 2, 250).setDepth(BANNER_DEPTH).setAlpha(0).setScale(0.7);
    const t1 = this.add.text(0, sub ? -11 : 0, title, { fontFamily: FONT, fontSize: '26px', color: '#fff4d6' }).setOrigin(0.5);
    t1.setShadow(3, 3, '#1b140d', 0, true, true);
    let t2: Phaser.GameObjects.Text | null = null;
    if (sub) {
      t2 = this.add.text(0, 21, sub, { fontFamily: FONT, fontSize: '11px', color: '#ffe066' }).setOrigin(0.5);
      t2.setShadow(2, 2, '#1b140d', 0, true, true);
    }
    const w = Math.max(t1.width, t2 ? t2.width : 0) + 78;
    const g = this.add.graphics();
    g.fillStyle(0x0a0705, 0.35);
    blockyRect(g, -w / 2 + 6, -36, w, 82, 12);
    g.fillStyle(0x1b140d, 0.95);
    blockyRect(g, -w / 2 - 4, -45, w + 8, 100, 14);
    g.fillStyle(accent, 1);
    blockyRect(g, -w / 2, -41, w, 92, 12);
    g.fillStyle(0x221913, 0.95);
    blockyRect(g, -w / 2 + 5, -36, w - 10, 82, 9);
    g.fillStyle(0xffffff, 0.1);
    g.fillRect(-w / 2 + 18, -31, w - 36, 4);
    container.add([g, t1]);
    if (t2) container.add(t2);
    this.addFx(container, lifeMs, (item, p) => {
      const intro = Math.min(1, item.ageMs / 170);
      const x = intro - 1;
      const back = 1 + 2.70158 * x * x * x + 1.70158 * x * x;
      container.setScale(intro >= 1 ? 1 : 0.7 + 0.3 * back);
      const fade = p > 0.78 ? Math.max(0, 1 - (p - 0.78) / 0.22) : 1;
      container.setAlpha(Math.min(1, intro * 2) * fade);
      container.y = 250 - 12 * Math.max(0, (p - 0.78) / 0.22);
    }, true);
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

  // ---------------------------------------------------------------- input

  /**
   * Capture-phase window listeners on physical `event.code`: the engine's document-level scroll guard runs
   * later in the bubble phase and would make Phaser's own keyboard plugin ignore Arrow keys.
   * P and Escape are never mapped or prevented here — they stay with the engine's pause toggle.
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
    // Never leave a held key stuck while paused.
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
    for (const side of ['left', 'right'] as const) {
      const p = this.players[side];
      hp[p.id] = p.alive ? p.hp : 0;
    }
    return hp;
  }

  private pushHud(): void {
    if (this.ended) return;
    this.hooks.updateHud(
      buildHud(this.phase, this.phaseTimeLeftMs, this.score, this.hpMap(), this.roster),
    );
  }

  /** Starts round `round` (1..10): intro beat, both heroes reset in the plaza at full hearts. */
  private startRound(round: number): void {
    this.round = round;
    this.knocks = noKnocks();
    this.knockOrder = [];
    this.pickOutcome = null;
    this.openedHouses = [];
    this.statusText = '';
    // A fast-cleared fight can leave its FIGHT! flash banner alive into the next intro: drop stale banners.
    this.clearFlashBanners();
    this.syncIntroRoundLine();
    this.clearShiitakes();
    this.destroyRed();
    for (const house of this.houseById.values()) {
      house.wobbleMs = 0;
      house.img.setPosition(house.spec.x, house.spec.y);
      house.overlay.setPosition(house.spec.x, house.spec.y);
      house.doorOpen.setPosition(house.spec.x, house.spec.y + 24).setVisible(false);
    }
    for (const side of ['left', 'right'] as const) {
      const p = this.players[side];
      const spawn = SPAWNS[side];
      p.x = spawn.x;
      p.y = spawn.y;
      p.facing = SPAWN_FACING[side];
      p.hp = MAX_HP;
      p.alive = true;
      p.respawnMs = 0;
      p.invulnMs = 0;
      p.hurtFlashMs = 0;
      p.cooldownMs = 0;
      p.swingMs = 0;
      p.knockMs = 0;
      p.kx = 0;
      p.ky = 0;
      p.hitIds.clear();
      p.redHit = false;
      p.moving = false;
    }
    this.enterPhase('intro', INTRO_MS);
    this.pushHud();
  }

  private markHouseCleared(number: number): void {
    const house = this.houseById.get(number);
    if (!house) return;
    house.img.setTint(0x8f8f8f);
    house.doorOpen.setVisible(false);
    house.overlay.setVisible(true);
    house.sign.setVisible(true);
  }

  /** Pick timer hit 0: open pending knock(s) together, or show the no-knock beat when nobody knocked. */
  private handlePickTimeout(): void {
    if (shouldOpenDoors(this.knocks, 0)) {
      this.openDoors();
      return;
    }
    this.sfx.timeUp();
    this.clearFlashBanners();
    this.flashBanner('NO KNOCKS!', "TIME'S UP! NO DOOR OPENED!", SEASON_ACCENT[this.cfg.season], 650);
    this.enterPhase('noKnock', NO_KNOCK_MS);
    this.pushHud();
  }

  /** Wobbles a house's door/graphics for `ms` (knock feedback and the doors-open shake). */
  private wobbleHouse(number: number, ms: number): void {
    const house = this.houseById.get(number);
    if (!house) return;
    house.wobbleMs = Math.max(house.wobbleMs, ms);
    house.wobbleTotalMs = Math.max(ms, 1);
  }

  /**
   * Records one player's pending knock for this pick round (shared by real keys and the debug hook).
   * The first knock only locks that player in; the second knock opens both doors immediately.
   */
  private registerKnock(houseNumber: number, side: ControlSide): boolean {
    if (this.ended || !Number.isInteger(houseNumber)) return false;
    const house = getHouse(houseNumber);
    if (!house || this.cleared.has(houseNumber)) return false;
    if (!canKnock(this.knocks, side, this.phase)) return false;
    const player = this.players[side];
    if (!player.alive || player.knockMs > 0) return false;
    this.knocks[side] = houseNumber;
    if (!this.knockOrder.includes(side)) this.knockOrder.push(side);
    player.knockMs = KNOCK_HOP_MS;
    player.facing = house.doorX >= player.x ? 1 : -1;
    player.attackDir = player.facing;
    player.swingMs = 0;
    player.cooldownMs = 0;
    player.hitIds.clear();
    this.wobbleHouse(houseNumber, 320);
    this.sfx.knock();
    this.fxText(house.doorX, house.doorY - 26, `${player.tag} KNOCK!`, side === 'left' ? '#ffe066' : '#bfe6ff', { size: 10, lifeMs: 650, rise: 20 });
    this.fxSprite(TEX.star, house.doorX - 16, house.doorY - 10, 0.7, 1.2, 340, { additive: true });
    this.fxSprite(TEX.star, house.doorX + 16, house.doorY - 14, 0.7, 1.2, 340, { additive: true });
    this.pushHud();
    if (this.knocks.left !== null && this.knocks.right !== null) this.openDoors();
    return true;
  }

  /** Doors-open beat: resolves both pending knocks together (deduped), then queues the fight or red phase. */
  private openDoors(): void {
    if (this.ended || this.phase !== 'pick') return;
    const opened = collectOpenedHouses(this.knocks, this.knockOrder);
    if (opened.length === 0) return;
    const finderSide = finderFor(this.knocks, this.redHouseId, this.knockOrder);
    const finder = finderSide ? this.players[finderSide].id : null;
    const outcome = resolvePickOutcome(opened, this.redHouseId, finder);
    this.openedHouses = [...opened];
    this.pickOutcome = outcome;
    for (const number of opened) {
      this.cleared.add(number);
      this.wobbleHouse(number, DOOR_OPEN_MS);
      const house = this.houseById.get(number);
      if (house) house.doorOpen.setVisible(true);
    }
    for (const side of ['left', 'right'] as const) {
      const number = this.knocks[side];
      if (number === null) continue;
      const player = this.players[side];
      const house = getHouse(number);
      if (!house) continue;
      player.facing = house.doorX >= player.x ? 1 : -1;
      player.attackDir = player.facing;
      player.swingMs = 0;
    }
    this.redRevealed = outcome.kind === 'red';
    this.finder = outcome.kind === 'red' ? outcome.finder : null;
    this.doorGlow.setVisible(false);
    this.prompt.container.setVisible(false);
    this.clearFlashBanners();
    this.sfx.doorOpen();
    for (const number of opened) {
      const house = getHouse(number);
      if (!house) continue;
      this.fxText(house.doorX, house.doorY - 28, 'OPEN!', '#ffe066', { size: 10, lifeMs: 620, rise: 20 });
      this.fxSprite(TEX.star, house.doorX, house.doorY - 8, 0.8, 1.5, 420, { additive: true });
    }
    const sub = opened.length > 1 ? `HOUSES ${opened.map((n) => `#${n}`).join(' & ')}!` : `HOUSE #${opened[0]}!`;
    this.flashBanner('DOORS OPEN!', sub, 0x4fc98a, 650);
    this.enterPhase('knock', DOOR_OPEN_MS);
    this.pushHud();
  }

  /** Ends the doors-open beat: boards every opened house and closes the door-open overlays. */
  private finishOpenBeat(): void {
    for (const number of this.openedHouses) this.markHouseCleared(number);
  }

  /** Spawns one independent 2-4 shiitake wave per opened wrong house. Returns the number spawned. */
  private spawnShiitakeWave(houses: readonly number[]): number {
    if (houses.length === 0) return 0;
    const avoid: { x: number; y: number }[] = [];
    for (const side of ['left', 'right'] as const) {
      const p = this.players[side];
      if (p.alive) avoid.push({ x: p.x, y: p.y });
    }
    const hp = shiitakeHp(this.cfg.difficulty);
    let total = 0;
    for (const wave of rollShiitakeCounts(houses)) {
      const house = getHouse(wave.houseId);
      if (!house) continue;
      const spots = spawnShiitakePositions(house, wave.count, Math.random, avoid);
      for (const spot of spots) {
        this.addShiitake(spot.x, spot.y, hp);
        total += 1;
      }
    }
    if (total > 0) this.sfx.spawn();
    return total;
  }

  private startFightPhase(): void {
    const outcome = this.pickOutcome;
    if (!outcome || outcome.kind !== 'fight') {
      this.startRound(nextRound(this.round) ?? this.round);
      return;
    }
    this.finishOpenBeat();
    const spawned = this.spawnShiitakeWave(outcome.houses);
    this.enterPhase('fight', FIGHT_MS);
    this.clearFlashBanners();
    this.flashBanner('FIGHT!', `${spawned} SHIITAKE! SWAT THEM!`, 0xff7a3a, 800);
    this.pushHud();
  }

  private endFight(reason: 'cleared' | 'timeout'): void {
    if (this.phase !== 'fight') return;
    if (reason === 'timeout') {
      for (const s of this.shiitakes) {
        if (s.state === 'active') this.killShiitake(s, null, 'timeout');
      }
      this.sfx.timeUp();
      this.clearFlashBanners();
      this.flashBanner("TIME'S UP!", 'THEY BURROWED AWAY!', 0xff9a4a, 800);
    }
    this.enterPhase('fightEnd', FIGHT_END_MS);
    this.pushHud();
  }

  /** Ends a fightEnd or noKnock beat: next round, or the 10-round finish. */
  private advanceAfterBeat(): void {
    const next = nextRound(this.round);
    if (next === null) {
      this.lastReason = '10 rounds complete';
      this.enterPhase('ending', ENDING_MS);
      this.pushHud();
      return;
    }
    this.startRound(next);
  }

  private startRedPhase(): void {
    const outcome = this.pickOutcome;
    if (!outcome || outcome.kind !== 'red') {
      this.startFightPhase();
      return;
    }
    const redHouse = getHouse(outcome.redHouseId);
    if (!redHouse) {
      this.startRound(nextRound(this.round) ?? this.round);
      return;
    }
    this.finishOpenBeat();
    const spawned = this.spawnShiitakeWave(outcome.wrongHouses);
    const spot = redSpawnPoint(redHouse);
    this.spawnRed(spot.x, spot.y, RED_HP);
    this.enterPhase('red', RED_MS);
    this.sfx.fanfare();
    const name = this.finder ? PLAYERS[this.finder].name.toUpperCase() : '';
    this.clearFlashBanners();
    const sub = spawned > 0 ? `FOUND BY ${name}! + ${spawned} SHIITAKE!` : `FOUND BY ${name}! DON'T SQUISH IT!`;
    this.flashBanner('RED MUSHROOM!', sub, 0xffd23f, 1150);
    this.pushHud();
  }

  /** Remaining shiitake vanish at match end (0 points, no burrow banner). */
  private vanishShiitakes(): void {
    for (const s of [...this.shiitakes]) {
      if (s.state === 'active') this.killShiitake(s, null, 'timeout');
    }
  }

  private onRedSurvived(): void {
    const finder = this.finder;
    this.vanishShiitakes();
    if (!finder) {
      this.lastReason = '10 rounds complete';
      this.enterPhase('ending', ENDING_MS);
      return;
    }
    const name = PLAYERS[finder].name;
    this.score = applyRedFound(this.score, finder);
    if (this.red) this.red.celebrate = true;
    this.lastReason = redFoundReason(name);
    this.enterPhase('redBonus', ENDING_MS);
    this.sfx.bonus();
    this.flashBanner(`+${RED_FINDER_BONUS} RED BONUS!`, `FOUND BY ${name.toUpperCase()}!`, 0xffd23f, 1200);
    const ps = this.players.left.id === finder ? this.players.left : this.players.right;
    this.fxText(ps.x, ps.y - HERO_DRAW_H - 18, `+${RED_FINDER_BONUS}`, HERO_FLOAT[finder], { size: 16, lifeMs: 1100, rise: 34 });
    this.fxBurst(ps.x, ps.y - 40, [0xffd23f, 0xffffff, 0xffe066], 12, 110, 620, 6);
    this.pushHud();
  }

  private squishRed(killer: PlayerId): void {
    if (!this.red) return;
    const name = PLAYERS[killer].name;
    this.red.alive = false;
    this.red.hp = 0;
    this.red.poofMs = 0;
    this.red.celebrate = false;
    this.score = applyRedWipe(this.score, killer);
    this.lastReason = redSquishedReason(name);
    this.vanishShiitakes();
    this.enterPhase('redWipe', ENDING_MS);
    this.sfx.sad();
    this.flashBanner('POINTS WIPED!', `OH NO! ${name.toUpperCase()} SQUISHED IT!`, 0xff5a5a, 1250);
    const ps = this.players.left.id === killer ? this.players.left : this.players.right;
    this.fxText(ps.x, ps.y - HERO_DRAW_H - 18, '0 PTS!', '#ff8a7a', { size: 14, lifeMs: 1100, rise: 32 });
    this.fxBurst(this.red.x, this.red.y - 36, RED_COLORS, 12, 120, 560, 7);
    this.pushHud();
  }

  private finishGame(): void {
    if (this.ended) return;
    this.ended = true;
    this.hooks.finish(makeResult(this.score, this.hpMap(), heroMap(MAX_HP), this.roster, this.lastReason));
  }

  private updatePhase(dt: number): void {
    if (this.ended) return;
    this.phaseTimeLeftMs = Math.max(0, this.phaseTimeLeftMs - dt);
    const phase = this.phase;
    if (phase === 'pick' || phase === 'fight' || phase === 'red') {
      if (this.phaseTimeLeftMs > 0 && this.phaseTimeLeftMs <= 3000) {
        const sec = Math.ceil(this.phaseTimeLeftMs / 1000);
        if (sec !== this.lastTickSec) {
          this.lastTickSec = sec;
          this.sfx.tick(sec <= 1);
        }
      }
    }
    switch (phase) {
      case 'intro': {
        if (this.phaseTimeLeftMs <= 0) {
          this.enterPhase('pick', PICK_MS);
        }
        break;
      }
      case 'pick': {
        if (this.phaseTimeLeftMs <= 0) this.handlePickTimeout();
        break;
      }
      case 'knock': {
        if (this.phaseTimeLeftMs <= 0) {
          if (this.pickOutcome?.kind === 'red') this.startRedPhase();
          else this.startFightPhase();
        }
        break;
      }
      case 'noKnock': {
        if (this.phaseTimeLeftMs <= 0) this.advanceAfterBeat();
        break;
      }
      case 'fight': {
        if (this.phaseTimeLeftMs <= 0) this.endFight('timeout');
        else if (!this.shiitakes.some((s) => s.state === 'active')) this.endFight('cleared');
        break;
      }
      case 'fightEnd': {
        if (this.phaseTimeLeftMs <= 0) this.advanceAfterBeat();
        break;
      }
      case 'red': {
        if (this.phaseTimeLeftMs <= 0 && this.red && this.red.alive) this.onRedSurvived();
        break;
      }
      case 'redBonus':
      case 'redWipe':
      case 'ending': {
        if (this.phaseTimeLeftMs <= 0) this.finishGame();
        break;
      }
      default:
        break;
    }
  }

  // ---------------------------------------------------------------- players

  private updatePlayers(dt: number): void {
    for (const side of ['left', 'right'] as const) {
      const p = this.players[side];
      const input = sideInput(this.held, side);

      // timers
      p.invulnMs = Math.max(0, p.invulnMs - dt);
      p.hurtFlashMs = Math.max(0, p.hurtFlashMs - dt);
      p.cooldownMs = Math.max(0, p.cooldownMs - dt);
      p.knockMs = Math.max(0, p.knockMs - dt);
      if (p.swingMs > 0) p.swingMs = Math.max(0, p.swingMs - dt);
      p.moving = false;

      if (!p.alive) {
        p.respawnMs = Math.max(0, p.respawnMs - dt);
        if (p.respawnMs <= 0) this.respawnPlayer(p);
        continue;
      }

      const phase = this.phase;
      const canMove = (phase === 'pick' || phase === 'fight' || phase === 'red') && p.knockMs <= 0;
      if (canMove) {
        const v = moveVector(input, PLAYER_SPEED);
        p.facing = nextFacing(p.facing, input);
        const decay = Math.max(0, 1 - dt / KNOCKBACK_DECAY_MS);
        const pos = moveWithCollision(p.x, p.y, (v.vx + p.kx) * (dt / 1000), (v.vy + p.ky) * (dt / 1000), PLAYER_RADIUS);
        p.moving = pos.x !== p.x || pos.y !== p.y;
        p.x = pos.x;
        p.y = pos.y;
        p.kx *= decay;
        p.ky *= decay;
      } else if (Math.abs(p.kx) > 1 || Math.abs(p.ky) > 1) {
        const decay = Math.max(0, 1 - dt / KNOCKBACK_DECAY_MS);
        const pos = moveWithCollision(p.x, p.y, p.kx * (dt / 1000), p.ky * (dt / 1000), PLAYER_RADIUS);
        p.x = pos.x;
        p.y = pos.y;
        p.kx *= decay;
        p.ky *= decay;
      }

      if (!input.action) continue;

      if (phase === 'pick') {
        // A locked-in hero (already knocked) ignores further action presses; only a cleared house puffs.
        if (p.knockMs > 0 || this.knocks[side] !== null) continue;
        const outcome = resolveAction('pick', p.x, p.y, this.cleared, KNOCK_RADIUS);
        if (outcome.kind === 'knock') {
          // Both knocks can register in the same frame (left then right): the second opens the doors.
          this.registerKnock(outcome.houseNumber, side);
          if (this.phase !== 'pick') break;
        } else if (outcome.kind === 'puff') {
          if (p.cooldownMs <= 0) {
            p.cooldownMs = 260;
            const house = getHouse(outcome.houseNumber);
            if (house) {
              this.fxText(house.doorX, house.doorY - 20, 'EMPTY!', '#d6d0c2', { size: 10, lifeMs: 600, rise: 18 });
              this.fxSprite(TEX.puff, house.doorX, house.doorY - 8, 0.6, 1.1, 300, {});
              this.sfx.puff();
            }
          }
        } else if (outcome.kind === 'swat' && p.cooldownMs <= 0) {
          this.startSwat(p, false);
        }
      } else if (phase === 'fight' || phase === 'red') {
        if (p.cooldownMs <= 0) this.startSwat(p, true);
      }
    }
  }

  private respawnPlayer(p: PlayerRuntime): void {
    const spawn = SPAWNS[p.side];
    p.alive = true;
    p.hp = MAX_HP;
    p.x = spawn.x;
    p.y = spawn.y;
    p.facing = SPAWN_FACING[p.side];
    p.invulnMs = SPAWN_INVULN_MS;
    p.hurtFlashMs = 0;
    p.kx = 0;
    p.ky = 0;
    p.knockMs = 0;
    p.cooldownMs = 0;
    p.swingMs = 0;
    this.sfx.respawn();
    this.fxText(p.x, p.y - HERO_DRAW_H, 'BACK IN!', HERO_FLOAT[p.id], { size: 10, lifeMs: 800, rise: 22 });
    this.fxSprite(TEX.star, p.x, p.y - 44, 0.6, 1.4, 360, { additive: true, rise: 10 });
    this.fxBurst(p.x, p.y - 36, HERO_FX[p.id]!, 8, 80, 380, 5);
  }

  /** Swats with the hero's held weapon. `canHit` is false for the harmless pick-phase swat. */
  private startSwat(p: PlayerRuntime, canHit: boolean): void {
    const spec = SWAT[p.id];
    p.cooldownMs = spec.cooldownMs;
    p.swingMs = spec.swingMs;
    p.swingTotalMs = spec.swingMs;
    p.attackDir = p.facing;
    p.hitIds.clear();
    p.redHit = false;

    if (p.id === 'mario') this.sfx.slash();
    else if (p.id === 'luigi') this.sfx.whoosh();
    else if (p.id === 'peach') this.sfx.wand();
    else if (p.id === 'daisy') this.sfx.hammer();
    else if (p.id === 'bowser') this.sfx.fireBurst();
    else this.sfx.racket();

    // Weapon FX (the held weapon itself animates in place; these are the arc / pulse / shockwave / flames).
    if (p.id === 'mario') {
      this.fxSprite(TEX.slash, p.x + p.facing * 26, p.y - 36, 0.62, 0.78, 220, { flipX: p.facing < 0, angleFrom: p.facing * -14, angleTo: p.facing * 14 });
    } else if (p.id === 'luigi') {
      this.fxSprite(TEX.shock, p.x + p.facing * 24, p.y - 34, 0.45, 1.0, 280, {});
    } else if (p.id === 'peach') {
      this.fxSprite(TEX.heartPulse, p.x, p.y - 8, 0.45, 1.06, 380, { depth: DEPTH_BASE + p.y - 2, fadePower: 1.1 });
    } else if (p.id === 'daisy') {
      this.fxSprite(TEX.flowerShock, p.x, p.y - 6, 0.45, 1.02, 360, { depth: DEPTH_BASE + p.y - 2, fadePower: 1.1 });
    } else if (p.id === 'bowser') {
      // Fire Burst: radial flame pulse around Bowser + forward flame jet from his mouth.
      this.fxSprite(TEX.fireBurst, p.x, p.y - 8, 0.42, 0.98, 420, { depth: DEPTH_BASE + p.y - 2, fadePower: 1.1 });
      this.fxSprite(TEX.fireJet, p.x + p.facing * 36, p.y - 40, 0.55, 1.05, 300, { flipX: p.facing < 0, additive: true });
      this.fxBurst(p.x + p.facing * 34, p.y - 40, [0xffd23f, 0xff8a2a, 0xff3a2a], 7, 130, 360, 6);
    } else {
      // Racket Whirl: spinning purple/yellow racket arcs sweeping the full 96 px reach.
      const spinFrom = p.facing > 0 ? 0 : 180;
      this.fxSprite(TEX.racketWhirl, p.x, p.y - 8, 0.55, 0.98, 280, {
        depth: DEPTH_BASE + p.y - 2,
        angleFrom: spinFrom,
        angleTo: spinFrom + p.facing * 300,
        fadePower: 1.0,
      });
      this.fxBurst(p.x + p.facing * 30, p.y - 34, [0xffd23f, 0x9d6bff, 0xffffff], 5, 110, 280, 5);
    }

    if (!canHit) return;

    if (this.phase === 'fight' || this.phase === 'red') {
      for (const s of [...this.shiitakes]) {
        if (s.state !== 'active' || p.hitIds.has(s.id)) continue;
        if (!targetInSwatRange(p.id, p.x, p.y, s.x, s.y)) continue;
        p.hitIds.add(s.id);
        this.damageShiitakeInternal(s, spec.damage, p.id, p.x, p.y, swatKnockback(p.id));
      }
    }
    if (this.phase === 'red' && this.red && this.red.alive && !p.redHit) {
      if (targetInSwatRange(p.id, p.x, p.y, this.red.x, this.red.y)) {
        p.redHit = true;
        this.damageRedInternal(spec.damage, p.id, p.x, p.y, swatRedKnockback(p.id));
      }
    }
  }

  private hurtPlayer(p: PlayerRuntime, dmg: number, fromX: number, fromY: number): void {
    if (!p.alive || p.invulnMs > 0) return;
    p.hp = Math.max(0, p.hp - dmg);
    p.invulnMs = PLAYER_IFRAMES_MS;
    p.hurtFlashMs = 200;
    p.swingMs = 0;
    p.knockMs = 0;
    const dir = stepToward(fromX, fromY, p.x, p.y, 0);
    const nx = dir.dist > 0.5 ? dir.x : p.x >= fromX ? 1 : -1;
    const ny = dir.dist > 0.5 ? dir.y : 0;
    p.kx = nx * HURT_KNOCKBACK_SPEED;
    p.ky = ny * HURT_KNOCKBACK_SPEED;
    this.sfx.hurt();
    this.fxText(p.x, p.y - HERO_DRAW_H, `-${dmg}`, '#ff8a7a', { size: 13, lifeMs: 700, rise: 24 });
    this.fxBurst(p.x, p.y - 40, HERO_FX[p.id]!, 8, 90, 320, 5);
    if (p.hp <= 0) {
      p.alive = false;
      p.respawnMs = RESPAWN_MS;
      p.kx = 0;
      p.ky = 0;
      this.sfx.ko();
      this.fxText(p.x, p.y - HERO_DRAW_H - 14, 'OUCH!', '#ffd23f', { size: 12, lifeMs: 900, rise: 26 });
      this.fxBurst(p.x, p.y - 40, HERO_FX[p.id]!, 12, 130, 480, 6);
    }
    this.pushHud();
  }

  // ---------------------------------------------------------------- shiitakes

  private addShiitake(x: number, y: number, hp: number): ShiitakeRuntime {
    const id = this.nextShiitakeId;
    this.nextShiitakeId += 1;
    const shadow = this.add.image(x, y + 3, TEX.shadow).setScale(0.72);
    const sprite = this.add.image(x, y, TEX.shiitake).setOrigin(0.5, 0.96).setScale(0.86);
    const warn = this.add.container(x, y - 64).setDepth(WARN_DEPTH).setVisible(false);
    const bubble = this.add.graphics();
    blockyRect(bubble, -15, -26, 30, 26, 6);
    bubble.fillStyle(0x1b140d, 0.95);
    bubble.fillRect(-15 + 6, -26, 18, 26);
    blockyRect(bubble, -15, -26, 30, 26, 6);
    bubble.fillStyle(0xffd23f, 0.98);
    blockyRect(bubble, -12, -23, 24, 20, 4);
    bubble.fillStyle(0x1b140d, 1);
    bubble.fillRect(-13, -6, 6, 5);
    bubble.fillRect(7, -6, 6, 5);
    bubble.fillRect(-2, -3, 4, 3);
    const bang = this.add.text(0, -13, '!', { fontFamily: FONT, fontSize: '11px', color: '#1b140d' }).setOrigin(0.5);
    const barBg = this.add.graphics();
    blockyRect(barBg, -20, 4, 40, 11, 3);
    barBg.fillStyle(0x1b140d, 0.95);
    barBg.fillRect(-20 + 3, 4, 34, 11);
    blockyRect(barBg, -20, 4, 40, 11, 3);
    barBg.fillStyle(0x2a1c12, 0.95);
    blockyRect(barBg, -17, 6, 34, 7, 2);
    const warnBar = this.add.graphics();
    warn.add([bubble, bang, barBg, warnBar]);
    const hpGfx = this.add.graphics().setDepth(WARN_DEPTH);
    const s: ShiitakeRuntime = {
      id,
      x,
      y,
      hp,
      maxHp: hp,
      state: 'active',
      cause: 'swat',
      stateMs: 0,
      facing: -1,
      kx: 0,
      ky: 0,
      staggerMs: 0,
      hitFlashMs: 0,
      bobMs: Math.random() * 1000,
      attackRecoverMs: 260,
      detourMs: 0,
      detourDir: 1,
      detourAxis: 'x',
      contact: heroMap(0),
      hpDrawn: -1,
      shadow,
      sprite,
      warn,
      warnBar,
      hpGfx,
    };
    this.shiitakes.push(s);
    this.drawShiitakeHp(s);
    // pop-in puff
    this.fxSprite(TEX.puff, x, y - 20, 0.5, 1.3, 300, {});
    return s;
  }

  private drawShiitakeHp(s: ShiitakeRuntime): void {
    if (s.hp === s.hpDrawn) return;
    s.hpDrawn = s.hp;
    const g = s.hpGfx;
    g.clear();
    const pipW = 9;
    const gap = 3;
    const total = s.maxHp * pipW + (s.maxHp - 1) * gap;
    for (let i = 0; i < s.maxHp; i += 1) {
      const px0 = -total / 2 + i * (pipW + gap);
      g.fillStyle(0x1b140d, 0.95);
      g.fillRect(px0 - 1, -1, pipW + 2, 8);
      g.fillStyle(i < s.hp ? 0xffd23f : 0x3a2a20, 1);
      g.fillRect(px0, 0, pipW, 6);
      if (i < s.hp) {
        g.fillStyle(0xfff3b0, 0.9);
        g.fillRect(px0, 0, pipW, 2);
      }
    }
  }

  private killShiitake(s: ShiitakeRuntime, byHero: PlayerId | null, cause: 'swat' | 'burrow' | 'timeout'): void {
    if (s.state !== 'active') return;
    s.state = 'dying';
    s.stateMs = 0;
    s.cause = cause;
    s.contact = heroMap(0);
    s.kx = 0;
    s.ky = 0;
    s.staggerMs = 0;
    s.warn.setVisible(false);
    s.hpGfx.clear();
    const pts = shiitakeKillPoints(cause === 'swat' ? 'swat' : cause);
    if (cause === 'swat' && byHero && pts > 0) {
      this.score = applyShiitakeKill(this.score, byHero, pts);
      this.fxText(s.x, s.y - 44, `+${SHIITAKE_POINTS}`, HERO_FLOAT[byHero], { size: 13, lifeMs: 900, rise: 30 });
      this.fxBurst(s.x, s.y - 26, KILL_COLORS, 10, 110, 420, 6);
      this.fxSprite(TEX.puff, s.x, s.y - 24, 0.6, 1.5, 320, {});
      this.sfx.pop();
      this.pushHud();
    } else {
      this.fxSprite(TEX.puff, s.x, s.y - 18, 0.5, 1.1, 300, {});
      this.sfx.puff();
    }
  }

  private damageShiitakeInternal(
    s: ShiitakeRuntime,
    amount: number,
    byHero: PlayerId,
    fromX: number,
    fromY: number,
    knockback: number = SHIITAKE_KNOCKBACK_SPEED,
  ): boolean {
    if (s.state !== 'active') return false;
    const dmg = Math.floor(Number.isFinite(amount) ? amount : 0);
    if (dmg <= 0) return false;
    const speed = Number.isFinite(knockback) ? knockback : SHIITAKE_KNOCKBACK_SPEED;
    s.hp = Math.max(0, s.hp - dmg);
    s.hitFlashMs = 130;
    s.staggerMs = SHIITAKE_STAGGER_MS;
    s.contact = heroMap(0);
    const dir = stepToward(fromX, fromY, s.x, s.y, 0);
    const nx = dir.dist > 0.5 ? dir.x : s.x >= fromX ? 1 : -1;
    const ny = dir.dist > 0.5 ? dir.y : 0;
    s.kx = nx * speed;
    s.ky = ny * speed;
    this.fxSprite(TEX.hit, s.x, s.y - 28, 0.7, 1.25, 190, {});
    this.sfx.hit();
    if (s.hp <= 0) this.killShiitake(s, byHero, 'swat');
    else this.fxText(s.x, s.y - 48, `-${dmg}`, '#ffffff', { size: 10, lifeMs: 520, rise: 18 });
    return true;
  }

  private clearShiitakes(): void {
    for (const s of this.shiitakes) {
      s.shadow.destroy();
      s.sprite.destroy();
      s.warn.destroy();
      s.hpGfx.destroy();
    }
    this.shiitakes = [];
  }

  private removeShiitake(s: ShiitakeRuntime): void {
    const idx = this.shiitakes.indexOf(s);
    if (idx >= 0) this.shiitakes.splice(idx, 1);
    s.shadow.destroy();
    s.sprite.destroy();
    s.warn.destroy();
    s.hpGfx.destroy();
  }

  private updateShiitakes(dt: number): void {
    const living = (['left', 'right'] as const).map((side) => this.players[side]).filter((p) => p.alive);
    for (const s of [...this.shiitakes]) {
      if (s.state === 'dying') {
        s.stateMs += dt;
        if (s.stateMs >= POOF_MS) this.removeShiitake(s);
        continue;
      }
      s.bobMs += dt;
      s.attackRecoverMs = Math.max(0, s.attackRecoverMs - dt);
      s.hitFlashMs = Math.max(0, s.hitFlashMs - dt);
      if (s.staggerMs > 0) {
        s.staggerMs = Math.max(0, s.staggerMs - dt);
        const decay = Math.max(0, 1 - dt / KNOCKBACK_DECAY_MS);
        const pos = moveWithCollision(s.x, s.y, s.kx * (dt / 1000), s.ky * (dt / 1000), SHIITAKE_RADIUS, OBSTACLES);
        s.x = pos.x;
        s.y = pos.y;
        s.kx *= decay;
        s.ky *= decay;
        continue;
      }
      s.kx = 0;
      s.ky = 0;
      const chasing = this.phase === 'fight' || this.phase === 'fightEnd' || this.phase === 'red';
      if (s.attackRecoverMs > 0 || living.length === 0 || !chasing) continue;
      let target = living[0]!;
      let best = Infinity;
      for (const p of living) {
        const d = Math.hypot(p.x - s.x, p.y - s.y);
        if (d < best) {
          best = d;
          target = p;
        }
      }
      const dir = stepToward(s.x, s.y, target.x, target.y, 26);
      if (dir.x === 0 && dir.y === 0) continue;
      const speed = SHIITAKE_SPEED * (dt / 1000);
      const before = Math.hypot(target.x - s.x, target.y - s.y);
      // Steering: direct chase; when a house wall blocks the straight path, sidestep around its nearer
      // edge until real progress toward the hero resumes, so mushrooms never hug a wall forever.
      if (s.detourMs > 0) {
        s.detourMs -= dt;
        const mx = s.detourAxis === 'x' ? s.detourDir * speed : dir.x * speed * 0.2;
        const my = s.detourAxis === 'y' ? s.detourDir * speed : dir.y * speed * 0.2;
        const pos = moveWithCollision(s.x, s.y, mx, my, SHIITAKE_RADIUS, OBSTACLES);
        if (Math.hypot(pos.x - s.x, pos.y - s.y) < speed * 0.25) {
          s.detourDir = s.detourDir === 1 ? -1 : 1;
          s.detourMs = Math.max(s.detourMs, 300);
        } else {
          const after = Math.hypot(target.x - pos.x, target.y - pos.y);
          if (after < before - speed * 0.7) s.detourMs = 0;
        }
        s.x = pos.x;
        s.y = pos.y;
        if (Math.abs(mx) > 0.01) s.facing = mx > 0 ? 1 : -1;
      } else {
        const pos = moveWithCollision(s.x, s.y, dir.x * speed, dir.y * speed, SHIITAKE_RADIUS, OBSTACLES);
        const after = Math.hypot(target.x - pos.x, target.y - pos.y);
        if (before - after < speed * 0.35) {
          const plan = detourPlan(s.x, s.y, target.x, target.y, OBSTACLES, SHIITAKE_RADIUS);
          s.detourDir = plan.dir;
          s.detourAxis = plan.axis;
          s.detourMs = 520;
        }
        s.x = pos.x;
        s.y = pos.y;
        if (Math.abs(dir.x) > 0.08) s.facing = dir.x > 0 ? 1 : -1;
      }
    }
  }

  private updateContacts(dt: number): void {
    if (this.phase !== 'fight' && this.phase !== 'red') {
      for (const s of this.shiitakes) s.contact = heroMap(0);
      return;
    }
    for (const s of this.shiitakes) {
      if (s.state !== 'active') continue;
      for (const side of ['left', 'right'] as const) {
        const p = this.players[side];
        const blocked = !p.alive || p.invulnMs > 0 || s.staggerMs > 0 || s.attackRecoverMs > 0;
        const inContact = !blocked && Math.hypot(p.x - s.x, p.y - s.y) <= SHIITAKE_CONTACT_RANGE;
        const step = advanceContactWindup(s.contact[p.id], inContact, dt, CONTACT_WINDUP_MS);
        s.contact[p.id] = step.windupMs;
        if (step.triggered) {
          s.contact = heroMap(0);
          s.attackRecoverMs = 420;
          this.hurtPlayer(p, CONTACT_DAMAGE, s.x, s.y);
          break;
        }
      }
    }
  }

  // ---------------------------------------------------------------- red mushroom

  private spawnRed(x: number, y: number, hp: number): void {
    this.destroyRed();
    const shadow = this.add.image(x, y + 4, TEX.shadow).setScale(1.25, 1.0);
    const ring = this.add.image(x, y, TEX.redRing).setScale(1.0).setBlendMode(Phaser.BlendModes.ADD);
    const sprite = this.add.image(x, y, TEX.red).setOrigin(0.5, 0.94).setScale(0.8);
    const sparkles = [0, 1, 2].map(() => this.add.image(x, y - 40, TEX.star).setBlendMode(Phaser.BlendModes.ADD).setDepth(FX_DEPTH - 20));
    const hpGfx = this.add.graphics().setDepth(WARN_DEPTH);
    this.red = {
      x,
      y,
      hp,
      maxHp: hp,
      alive: true,
      facing: -1,
      kx: 0,
      ky: 0,
      hitFlashMs: 0,
      hopMs: 0,
      retargetMs: 0,
      targetX: x,
      targetY: y,
      homeX: x,
      homeY: y,
      celebrate: false,
      poofMs: 0,
      hpDrawn: -1,
      shadow,
      sprite,
      ring,
      sparkles,
      hpGfx,
    };
    this.drawRedHp();
    this.fxSprite(TEX.star, x, y - 44, 0.6, 2.2, 480, { additive: true, rise: 14 });
    this.fxSprite(TEX.puff, x, y - 24, 0.6, 1.8, 360, {});
  }

  private drawRedHp(): void {
    const r = this.red;
    if (!r || r.hp === r.hpDrawn) return;
    r.hpDrawn = r.hp;
    const g = r.hpGfx;
    g.clear();
    const pipW = 12;
    const gap = 4;
    const total = r.maxHp * pipW + (r.maxHp - 1) * gap;
    for (let i = 0; i < r.maxHp; i += 1) {
      const px0 = -total / 2 + i * (pipW + gap);
      g.fillStyle(0x1b140d, 0.95);
      g.fillRect(px0 - 1, -1, pipW + 2, 10);
      g.fillStyle(i < r.hp ? 0xff4a4a : 0x3a2a20, 1);
      g.fillRect(px0, 0, pipW, 8);
      if (i < r.hp) {
        g.fillStyle(0xffb0a8, 0.95);
        g.fillRect(px0, 0, pipW, 2);
      }
    }
  }

  private destroyRed(): void {
    const r = this.red;
    if (!r) return;
    r.shadow.destroy();
    r.sprite.destroy();
    r.ring.destroy();
    r.hpGfx.destroy();
    for (const sp of r.sparkles) sp.destroy();
    this.red = null;
  }

  private damageRedInternal(
    amount: number,
    byHero: PlayerId,
    fromX: number,
    fromY: number,
    knockback: number = RED_KNOCKBACK_SPEED,
  ): boolean {
    const r = this.red;
    if (this.phase !== 'red' || !r || !r.alive) return false;
    const dmg = Math.floor(Number.isFinite(amount) ? amount : 0);
    if (dmg <= 0) return false;
    const speed = Number.isFinite(knockback) ? knockback : RED_KNOCKBACK_SPEED;
    r.hp = Math.max(0, r.hp - dmg);
    r.hitFlashMs = 140;
    const dir = stepToward(fromX, fromY, r.x, r.y, 0);
    const nx = dir.dist > 0.5 ? dir.x : r.x >= fromX ? 1 : -1;
    const ny = dir.dist > 0.5 ? dir.y : 0;
    r.kx = nx * speed;
    r.ky = ny * speed;
    r.retargetMs = 0;
    this.fxSprite(TEX.hit, r.x, r.y - 40, 0.8, 1.4, 200, {});
    this.sfx.hit();
    this.drawRedHp();
    if (r.hp <= 0) this.squishRed(byHero);
    else this.fxText(r.x, r.y - 70, `-${dmg}`, '#ffffff', { size: 11, lifeMs: 520, rise: 18 });
    return true;
  }

  private pickRedTarget(): void {
    const r = this.red;
    if (!r) return;
    const house = getHouse(this.redHouseId);
    const box = redWanderBounds(house ? house : { doorX: r.homeX, doorY: r.homeY - 6 });
    for (let attempt = 0; attempt < 8; attempt += 1) {
      const tx = box.x + Math.random() * box.w;
      const ty = box.y + Math.random() * box.h;
      if (positionFree(tx, ty, RED_RADIUS) || attempt === 7) {
        r.targetX = tx;
        r.targetY = ty;
        break;
      }
    }
    r.retargetMs = 900 + Math.random() * 1100;
  }

  private updateRed(dt: number): void {
    const r = this.red;
    if (!r) return;
    if (!r.alive) {
      // sad poof: shrink, spin and fade
      r.poofMs += dt;
      return;
    }
    r.hitFlashMs = Math.max(0, r.hitFlashMs - dt);
    r.hopMs += dt;
    const decay = Math.max(0, 1 - dt / KNOCKBACK_DECAY_MS);
    if (Math.abs(r.kx) > 1 || Math.abs(r.ky) > 1) {
      const pos = moveWithCollision(r.x, r.y, r.kx * (dt / 1000), r.ky * (dt / 1000), RED_RADIUS, OBSTACLES);
      r.x = pos.x;
      r.y = pos.y;
      r.kx *= decay;
      r.ky *= decay;
    }
    if (this.phase !== 'red') return;
    r.retargetMs -= dt;
    const d = Math.hypot(r.targetX - r.x, r.targetY - r.y);
    if (r.retargetMs <= 0 || d < 8) this.pickRedTarget();
    const dir = stepToward(r.x, r.y, r.targetX, r.targetY, 6);
    if (dir.x !== 0 || dir.y !== 0) {
      const pos = moveWithCollision(r.x, r.y, dir.x * RED_SPEED * (dt / 1000), dir.y * RED_SPEED * (dt / 1000), RED_RADIUS, OBSTACLES);
      if (Math.hypot(pos.x - r.x, pos.y - r.y) < 0.05) r.retargetMs = 0;
      r.x = pos.x;
      r.y = pos.y;
      if (Math.abs(dir.x) > 0.2) r.facing = dir.x > 0 ? 1 : -1;
    }
  }

  // ---------------------------------------------------------------- visuals

  private updateVisuals(): void {
    this.updatePlayerVisuals();
    this.updateShiitakeVisuals();
    this.updateRedVisuals();
    this.updateChips();
    this.updatePrompt();
  }

  private updatePlayerVisuals(): void {
    const pl = this.players.left;
    const pr = this.players.right;
    // Keep the two nameplates readable when both heroes stand close together: lift the right one.
    const platesOverlap = pl.alive && pr.alive && Math.abs(pl.x - pr.x) < 86 && Math.abs(pl.y - pr.y) < 44;
    for (const side of ['left', 'right'] as const) {
      const p = this.players[side];
      const spec = HELD[p.id];
      const visible = p.alive;
      p.sprite.setVisible(visible);
      p.held.setVisible(visible);
      p.cue.setVisible(visible);
      p.shadow.setVisible(visible);
      p.plate.setVisible(visible);
      if (!visible) continue;

      // knock animation: three quick hops toward the door
      let hopX = 0;
      let hopY = 0;
      let knockSwing = 0;
      if (p.knockMs > 0) {
        const kt = 1 - p.knockMs / KNOCK_HOP_MS;
        const pulse = Math.abs(Math.sin(kt * Math.PI * 3));
        hopX = p.facing * pulse * 6;
        hopY = pulse * 5;
        knockSwing = pulse;
      }
      const sx = p.x + hopX;
      const sy = p.y - hopY;
      const depth = DEPTH_BASE + p.y;
      const f = p.swingMs > 0 || p.knockMs > 0 ? p.attackDir : p.facing;
      p.sprite.setPosition(sx, sy);
      p.sprite.setFlipX(f < 0);
      p.sprite.setDepth(depth);
      p.shadow.setPosition(p.x, p.y + 3).setDepth(depth - 5).setAlpha(0.95);
      p.cue.setPosition(p.x + f * (24 + 6 * knockSwing), p.y - 4).setFlipX(f < 0).setDepth(depth - 3);

      // invulnerability blink + hurt flash
      const blink = p.invulnMs > 0 && Math.floor(p.invulnMs / 90) % 2 === 0;
      const alpha = blink ? 0.42 : 1;
      p.sprite.setAlpha(alpha);
      p.held.setAlpha(alpha);
      if (p.hurtFlashMs > 0) p.sprite.setTintFill(0xffffff);
      else p.sprite.clearTint();

      // held weapon: always visible, swings forward on swat / knock
      let swingAmount = 0;
      if (p.swingMs > 0 && p.swingTotalMs > 0) {
        const st = 1 - p.swingMs / p.swingTotalMs;
        swingAmount = Math.sin(Math.min(1, st * 1.2) * Math.PI);
      }
      if (knockSwing > swingAmount) swingAmount = knockSwing;
      const bob = p.moving ? Math.sin(this.elapsedMs * 0.016 + (side === 'left' ? 0 : 1.7)) * 1.6 : Math.sin(this.elapsedMs * 0.004 + (side === 'left' ? 0 : 2.1)) * 1.0;
      const offX = spec.restX + (spec.swingX - spec.restX) * swingAmount;
      const offY = spec.restY + bob - hopY + (spec.swingY - spec.restY) * swingAmount;
      const angle = spec.restAngle + (spec.swingAngle - spec.restAngle) * swingAmount;
      p.held.setPosition(p.x + hopX + f * offX, p.y + offY);
      p.held.setFlipX(f < 0);
      p.held.setAngle(f < 0 ? -angle : angle);
      p.held.setDepth(depth + 1);
      p.held.setScale(spec.scale);

      // nameplate
      p.plate.setPosition(p.x, p.y - HERO_DRAW_H - 12 - (platesOverlap && side === 'right' ? 20 : 0)).setDepth(NAME_DEPTH);
    }
  }

  private updateShiitakeVisuals(): void {
    for (const s of this.shiitakes) {
      const depth = DEPTH_BASE + s.y;
      if (s.state === 'dying') {
        const t = Math.min(1, s.stateMs / POOF_MS);
        if (s.cause === 'swat') {
          s.sprite.setPosition(s.x, s.y - t * 6).setScale(0.86 * (1 + 0.45 * t)).setAlpha(1 - t).setAngle(t * 18);
        } else {
          s.sprite.setPosition(s.x, s.y + t * 12).setScale(0.86 * (1 - 0.6 * t)).setAlpha(1 - t);
        }
        s.sprite.clearTint();
        s.shadow.setPosition(s.x, s.y + 3).setAlpha(Math.max(0, 0.95 * (1 - t)));
        continue;
      }
      s.sprite.setVisible(true);
      s.shadow.setVisible(true);
      const hop = Math.abs(Math.sin(s.bobMs * 0.009)) * 4;
      const wobble = s.staggerMs > 0 ? Math.sin(s.bobMs * 0.05) * 8 : Math.sin(s.bobMs * 0.011) * 4;
      s.sprite.setPosition(s.x, s.y - hop);
      s.sprite.setAngle(wobble);
      s.sprite.setFlipX(s.facing > 0);
      s.sprite.setScale(0.86);
      s.sprite.setAlpha(1);
      s.sprite.setDepth(depth);
      if (s.hitFlashMs > 0) s.sprite.setTintFill(0xffffff);
      else s.sprite.clearTint();
      s.shadow.setPosition(s.x, s.y + 3).setDepth(depth - 5).setScale(0.72 - hop * 0.02);
      // hp pips
      this.drawShiitakeHp(s);
      s.hpGfx.setPosition(s.x, s.y - 56);
      // contact telegraph: shared bubble + bar for the strongest windup on any hero
      let progress = 0;
      for (const side of ['left', 'right'] as const) {
        const p = this.players[side];
        progress = Math.max(progress, contactProgress(s.contact[p.id], CONTACT_WINDUP_MS));
      }
      if (progress > 0) {
        s.warn.setVisible(true).setPosition(s.x, s.y - 64 - hop);
        const g = s.warnBar;
        g.clear();
        const w = Math.round(34 * progress);
        if (w > 0) {
          g.fillStyle(progress > 0.7 ? 0xff4a3a : 0xffb52e, 1);
          g.fillRect(-17, 6, w, 7);
          g.fillStyle(0xffffff, 0.5);
          g.fillRect(-17, 6, w, 2);
        }
      } else if (s.warn.visible) {
        s.warn.setVisible(false);
      }
    }
  }

  private updateRedVisuals(): void {
    const r = this.red;
    if (!r) return;
    const depth = DEPTH_BASE + r.y;
    if (!r.alive) {
      const t = Math.min(1, r.poofMs / 460);
      r.sprite.setPosition(r.x, r.y - 4).setScale(0.8 * (1 - 0.45 * t)).setAngle(t * 40).setAlpha(Math.max(0, 1 - t)).clearTint();
      r.sprite.setDepth(depth);
      r.shadow.setAlpha(Math.max(0, 0.95 * (1 - t)));
      r.ring.setVisible(false);
      for (const sp of r.sparkles) sp.setVisible(false);
      r.hpGfx.clear();
      return;
    }
    const celebrate = r.celebrate;
    const hop = celebrate ? Math.abs(Math.sin(r.hopMs * 0.016)) * 12 : Math.abs(Math.sin(r.hopMs * 0.014)) * 5;
    const tilt = Math.sin(r.hopMs * 0.012) * 5;
    r.sprite.setPosition(r.x, r.y - hop);
    r.sprite.setAngle(tilt);
    r.sprite.setFlipX(r.facing < 0);
    r.sprite.setScale(0.8);
    r.sprite.setAlpha(1);
    r.sprite.setDepth(depth + 2);
    if (r.hitFlashMs > 0) r.sprite.setTintFill(0xffffff);
    else r.sprite.clearTint();
    r.shadow.setPosition(r.x, r.y + 4).setDepth(depth - 2).setScale(1.25 - hop * 0.02, 1.0).setAlpha(0.95);
    // pulsing golden target ring under the red mushroom
    const pulse = 0.5 + 0.5 * Math.sin(this.elapsedMs * 0.008);
    r.ring.setVisible(true).setPosition(r.x, r.y + 1).setDepth(depth - 1).setScale(0.92 + pulse * 0.14).setAlpha(0.65 + pulse * 0.3);
    // orbiting golden sparkles
    r.sparkles.forEach((sp, i) => {
      const a = this.elapsedMs * 0.0042 + (i * Math.PI * 2) / 3;
      const rad = 38 + Math.sin(this.elapsedMs * 0.006 + i) * 5;
      sp.setVisible(true);
      sp.setPosition(r.x + Math.cos(a) * rad, r.y - 40 + Math.sin(a) * rad * 0.55 - hop * 0.4);
      sp.setScale(0.7 + 0.35 * Math.abs(Math.sin(this.elapsedMs * 0.009 + i * 1.3)));
      sp.setAlpha(0.65 + 0.35 * Math.abs(Math.sin(this.elapsedMs * 0.007 + i)));
      sp.setDepth(FX_DEPTH - 20);
    });
    this.drawRedHp();
    r.hpGfx.setPosition(r.x, r.y - 86);
  }

  /** True when a 28 px prompt chip centred at (x, y) would overlap a visible top HUD chip. */
  private promptHitsTopChips(x: number, y: number, promptW: number): boolean {
    const hit = (cx: number, cy: number, w: number, h: number): boolean =>
      Math.abs(x - cx) < (promptW + w) / 2 && Math.abs(y - cy) < (28 + h) / 2;
    const seasonW = Math.max(26, Math.ceil(this.seasonChip.text.width) + 22);
    if (hit(20 + seasonW / 2, 28, seasonW, 26)) return true;
    const roundW = Math.max(30, Math.ceil(this.roundChip.text.width) + 28);
    if (hit(VIEW_W / 2, 28, roundW, 30)) return true;
    if (this.statusChip.container.visible) {
      const statusW = Math.max(26, Math.ceil(this.statusChip.text.width) + 22);
      if (hit(VIEW_W / 2, 62, statusW, 26)) return true;
    }
    if (this.finderChip.container.visible) {
      const finderW = Math.max(28, Math.ceil(this.finderChip.text.width) + 24);
      if (hit(VIEW_W / 2, 62, finderW, 28)) return true;
    }
    return false;
  }

  private updatePrompt(): void {
    if (this.phase !== 'pick' || this.ended) {
      if (this.doorGlow.visible) this.doorGlow.setVisible(false);
      if (this.prompt.container.visible) this.prompt.container.setVisible(false);
      return;
    }
    let bestSide: ControlSide | null = null;
    let bestHouse: HouseSpec | null = null;
    let bestDist = Infinity;
    for (const side of ['left', 'right'] as const) {
      const p = this.players[side];
      // Locked-in heroes (already knocked this round) never get a knock prompt again.
      if (!p.alive || p.knockMs > 0 || this.knocks[side] !== null) continue;
      const house = nearestKnockableHouse(p.x, p.y, this.cleared, KNOCK_RADIUS);
      if (!house) continue;
      const dist = Math.hypot(p.x - house.doorX, p.y - house.doorY);
      if (dist < bestDist) {
        bestDist = dist;
        bestHouse = house;
        bestSide = side;
      }
    }
    if (!bestHouse || !bestSide) {
      if (this.doorGlow.visible) this.doorGlow.setVisible(false);
      if (this.prompt.container.visible) this.prompt.container.setVisible(false);
      return;
    }
    const keyLabel = bestSide === 'left' ? 'F' : 'Num 0';
    const label = `${keyLabel}: KNOCK!`;
    if (label !== this.promptKey) {
      this.promptKey = label;
      this.prompt.setText(label);
    }
    const glowDepth = DEPTH_BASE + bestHouse.y + HOUSE_BODY.bottom + 0.6;
    const pulse = 0.5 + 0.5 * Math.sin(this.elapsedMs * 0.012);
    this.doorGlow
      .setVisible(true)
      .setPosition(bestHouse.doorX, bestHouse.doorY - 14)
      .setDepth(glowDepth)
      .setAlpha(0.55 + pulse * 0.35)
      .setScale(0.95 + pulse * 0.12);
    const promptW = Math.max(28, Math.ceil(this.prompt.text.width) + 22);
    const aboveY = bestHouse.y - 68 - pulse * 4;
    // A top-row prompt above the roof would sit under the round/status chips (house 3 fully hidden), so drop it below the door.
    const promptY = this.promptHitsTopChips(bestHouse.doorX, aboveY, promptW) ? bestHouse.doorY + 28 : aboveY;
    this.prompt.container
      .setVisible(true)
      .setPosition(bestHouse.doorX, promptY)
      .setScale(0.96 + pulse * 0.06);
  }

  /** Door-knock wobble: quick horizontal shake around the lot centre, resting exactly at spec.x. */
  private updateHouses(dt: number): void {
    for (const house of this.houseById.values()) {
      if (house.wobbleMs <= 0) continue;
      house.wobbleMs = Math.max(0, house.wobbleMs - dt);
      const k = house.wobbleMs / house.wobbleTotalMs;
      const off = house.wobbleMs > 0 ? Math.sin((1 - k) * Math.PI * 5) * 3.5 * k : 0;
      house.img.x = house.spec.x + off;
      house.overlay.x = house.spec.x + off;
      house.doorOpen.x = house.spec.x + off;
    }
  }

  /** P1/P2 knock badges on each door, driven by the pending knocks (both badges when both picked it). */
  private updateKnockMarkers(): void {
    for (const house of this.houseById.values()) {
      const number = house.spec.number;
      const byLeft = this.knocks.left === number;
      const byRight = this.knocks.right === number;
      const badgeY = house.spec.y + 24;
      const b1 = house.knockBadge.left.container;
      const b2 = house.knockBadge.right.container;
      b1.setVisible(byLeft);
      b2.setVisible(byRight);
      if (byLeft && byRight) {
        b1.setPosition(house.spec.x - 13, badgeY);
        b2.setPosition(house.spec.x + 13, badgeY);
      } else if (byLeft || byRight) {
        (byLeft ? b1 : b2).setPosition(house.spec.x, badgeY);
      }
    }
  }

  private updateChips(): void {
    const roundText = phaseChipText(this.round, this.phase);
    if (roundText !== this.roundChipText) {
      this.roundChipText = roundText;
      this.roundChip.setText(roundText);
    }
    // Pick status pill: who has knocked / who we are waiting for; hidden outside the pick phase.
    if (this.phase === 'pick' && !this.ended) {
      const text = pickStatusText(this.knocks);
      let accent = 0x4a341b;
      if (this.knocks.left !== null && this.knocks.right !== null) accent = 0x4fc98a;
      else if (this.knocks.left !== null) accent = 0xffd23f;
      else if (this.knocks.right !== null) accent = 0x5bb4f0;
      if (text !== this.statusText || accent !== this.statusAccent) {
        this.statusText = text;
        this.statusAccent = accent;
        this.statusChip.setText(text, accent);
      }
      this.statusChip.container.setVisible(true);
    } else if (this.statusChip.container.visible) {
      this.statusChip.container.setVisible(false);
    }
    if (this.finder && this.redRevealed) {
      const heroColor = Phaser.Display.Color.HexStringToColor(PLAYERS[this.finder].color).color;
      const label = `FOUND BY ${PLAYERS[this.finder].name.toUpperCase()}!`;
      if (this.finderChip.text.text !== label) this.finderChip.setText(label, heroColor);
      this.finderChip.container.setVisible(true);
    } else {
      this.finderChip.container.setVisible(false);
    }
    // intro banner fades in/out with the intro phase timer (no tweens: pause freezes it automatically)
    if (this.phase === 'intro') {
      const elapsed = INTRO_MS - this.phaseTimeLeftMs;
      const fadeIn = Math.min(1, elapsed / 170);
      const fadeOut = Math.min(1, Math.max(0, this.phaseTimeLeftMs - 30) / 230);
      this.introBanner.setAlpha(fadeIn * fadeOut);
      this.introBanner.setScale(0.9 + 0.1 * fadeIn);
      this.introBanner.y = 190 - (1 - fadeIn) * 12;
    } else if (this.introBanner.alpha !== 0) {
      this.introBanner.setAlpha(0);
    }
  }

  // ---------------------------------------------------------------- main loop

  update(_time: number, delta: number): void {
    if (this.ended) return;
    // Safety net for pauses requested while the scene was still booting (before Phaser marked it PAUSED).
    if (this.hooks.isExternallyPaused()) return;
    // Clamp delta so a hitch or resume can never teleport timers or entities.
    const dt = Math.min(Math.max(Number.isFinite(delta) ? delta : 0, 0), MAX_FRAME_MS);
    this.elapsedMs += dt;

    this.updateWeather(dt);
    this.updateFx(dt);
    this.updatePhase(dt);
    if (this.ended) return;
    this.updatePlayers(dt);
    this.updateShiitakes(dt);
    this.updateContacts(dt);
    this.updateRed(dt);
    // Fight ends as soon as the last active shiitake is gone (death poofs keep animating into the beat).
    if (this.phase === 'fight' && !this.shiitakes.some((s) => s.state === 'active')) this.endFight('cleared');
    this.updateHouses(dt);
    this.updateKnockMarkers();
    this.updateVisuals();
    this.pushHud();
  }

  // ---------------------------------------------------------------- debug API (dev only)

  debugSnapshot(): LittleHousesSnapshot {
    const hp = this.hpMap();
    const knocks = {} as Record<PlayerId, number | null>;
    const lockedIn = {} as Record<PlayerId, boolean>;
    for (const id of PLAYER_IDS) {
      knocks[id] = null;
      lockedIn[id] = false;
    }
    for (const side of ['left', 'right'] as const) {
      const p = this.players[side];
      knocks[p.id] = this.knocks[side];
      lockedIn[p.id] = this.knocks[side] !== null;
    }
    return {
      phase: this.phase,
      round: this.round,
      phaseTimeLeftMs: this.phaseTimeLeftMs,
      resolvedSeason: this.cfg.season,
      leftHero: this.cfg.leftHero,
      rightHero: this.cfg.rightHero,
      sides: getSides(this.roster),
      scores: { ...this.score },
      hp,
      maxHp: buildHud(this.phase, this.phaseTimeLeftMs, this.score, hp, this.roster).maxHp,
      redHouseId: this.redHouseId,
      redRevealed: this.redRevealed,
      finder: this.finder,
      houses: HOUSES.map((h) => ({
        number: h.number,
        col: h.col,
        row: h.row,
        x: h.x,
        y: h.y,
        doorX: h.doorX,
        doorY: h.doorY,
        cleared: this.cleared.has(h.number),
        isRed: h.number === this.redHouseId,
      })),
      players: (['left', 'right'] as const).map((side) => {
        const p = this.players[side];
        return {
          id: p.id,
          side: p.side,
          tag: p.tag,
          x: p.x,
          y: p.y,
          hp: p.alive ? p.hp : 0,
          score: this.score[p.id] ?? 0,
          alive: p.alive,
          facing: p.facing,
          attacking: p.swingMs > 0,
          cooldownMs: p.cooldownMs,
          invulnMs: p.invulnMs,
          knockMs: p.knockMs,
          respawnMs: p.respawnMs,
          weapon: SWAT[p.id].name,
          heldVisible: p.held.visible,
          heldTexture: p.held.texture.key,
          flipX: p.sprite.flipX,
        };
      }),
      shiitakes: this.shiitakes.map((s) => ({
        id: s.id,
        x: s.x,
        y: s.y,
        hp: s.hp,
        maxHp: s.maxHp,
        state: s.state,
        facing: s.facing,
        contact: { ...s.contact },
      })),
      redMushroom: this.red ? { x: this.red.x, y: this.red.y, hp: this.red.hp, maxHp: this.red.maxHp, alive: this.red.alive } : null,
      lastReason: this.lastReason,
      input: { held: [...this.held], left: sideInput(this.held, 'left'), right: sideInput(this.held, 'right') },
      knocks,
      lockedIn,
      knockOrder: [...this.knockOrder],
      openedHouses: [...this.openedHouses],
      pickOutcome: this.pickOutcome?.kind ?? 'none',
    };
  }

  /** Records a pending knock through the same path as real keys (position-independent; second knock opens doors). */
  debugKnockHouse(houseId: number, byHero?: PlayerId): boolean {
    if (this.ended || this.phase !== 'pick') return false;
    let side: ControlSide | null = null;
    if (byHero === undefined || byHero === this.cfg.leftHero) side = 'left';
    else if (byHero === this.cfg.rightHero) side = 'right';
    if (byHero !== undefined && byHero !== this.cfg.leftHero && byHero !== this.cfg.rightHero) return false;
    if (!side) return false;
    return this.registerKnock(houseId, side);
  }

  debugPlacePlayer(hero: PlayerId, x: number, y: number): boolean {
    if (this.ended) return false;
    const p = this.activePlayer(hero);
    if (!p || !p.alive) return false;
    const pos = nudgeToWalkable(x, y, PLAYER_RADIUS);
    p.x = pos.x;
    p.y = pos.y;
    p.kx = 0;
    p.ky = 0;
    return true;
  }

  debugDamageShiitake(id: number, amount: number, byHero: PlayerId): boolean {
    if (this.ended) return false;
    const p = this.activePlayer(byHero);
    if (!p) return false;
    const s = this.shiitakes.find((item) => item.id === id && item.state === 'active');
    if (!s) return false;
    return this.damageShiitakeInternal(s, amount, byHero, s.x - 1, s.y);
  }

  debugDamageRed(amount: number, byHero: PlayerId): boolean {
    if (this.ended || this.phase !== 'red') return false;
    const p = this.activePlayer(byHero);
    if (!p || !this.red || !this.red.alive) return false;
    return this.damageRedInternal(amount, byHero, this.red.x - 1, this.red.y);
  }

  debugSetPhaseTimeLeft(ms: number): boolean {
    if (this.ended) return false;
    const value = Number.isFinite(ms) ? ms : 0;
    this.phaseTimeLeftMs = Math.min(PHASE_MS[this.phase], Math.max(0, value));
    return true;
  }

  private activePlayer(hero: PlayerId): PlayerRuntime | null {
    if (hero === this.cfg.leftHero) return this.players.left;
    if (hero === this.cfg.rightHero) return this.players.right;
    return null;
  }

  debugGetConfig(): { difficulty: Difficulty; season: SeasonId; timeLeftMs: number; hudTimeMs: number; activeHeroes: [PlayerId, PlayerId] } {
    return {
      difficulty: this.cfg.difficulty,
      season: this.cfg.season,
      timeLeftMs: this.phaseTimeLeftMs,
      hudTimeMs: hudTimeForPhase(this.phase, this.phaseTimeLeftMs),
      activeHeroes: getActiveHeroes(this.roster),
    };
  }

  shutdownScene(): void {
    this.detachInput();
    this.held.clear();
    this.clearShiitakes();
    this.destroyRed();
    for (const item of this.fxs) item.obj.destroy();
    this.fxs = [];
    this.weather = [];
    this.butterflies = [];
    this.houseById.clear();
  }
}

/** Blocky rectangle with cut corners, used by chips, banners and telegraph bubbles. */
function blockyRect(g: Phaser.GameObjects.Graphics, x: number, y: number, w: number, h: number, cut: number): void {
  g.fillRect(x + cut, y, w - cut * 2, h);
  g.fillRect(x, y + cut, w, h - cut * 2);
}
