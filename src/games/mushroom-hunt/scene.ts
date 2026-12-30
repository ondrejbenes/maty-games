import Phaser from 'phaser';
import type { ControlSide, HudState, MatchResult, PlayerId, Scores, SeasonId } from '../../engine/types';
import { PLAYERS, getActiveHeroes, getSides } from '../../engine/config';
import { makeResult } from '../../engine/result';
import { HERO_DRAW_H, HERO_TEX, MUSHROOM_DRAW_SIZE, TEX, buildTextures } from './art';
import type { Sfx } from './sfx';
import {
  ATTACK_BANNER_TITLE,
  ATTACK_RADIUS,
  ATTACK_SWING_MS,
  COLLECT_MS,
  FINISH_REASON,
  GAMEPLAY_KEY_CODES,
  GREEN_POINTS,
  HOUSES,
  HOUSE_BODY,
  INTRO_HINTS,
  INTRO_MS,
  KNOCK_HOP_MS,
  KNOCK_MS,
  KNOCK_PROMPTS,
  MAX_HP,
  MUSHROOM_SPAWN_MS,
  MUSHROOM_WAIT_MS,
  NO_KNOCK_MS,
  OBSTACLES,
  PHASE_MS,
  PLAYER_RADIUS,
  RED_POINTS,
  ROUND_END_MS,
  SEASON_INFO,
  SIDE_KEY_CODES,
  SPAWNS,
  SPAWN_FACING,
  TOTAL_ROUNDS,
  VIEW_H,
  VIEW_W,
  WHIFF_FLOATER,
  applyAttackPenalty,
  applyCollect,
  attackBannerSub,
  buildHud,
  canKnockHouse,
  collectEndReason,
  collectStatusText,
  generateRoundStashes,
  heroMap,
  heroTag,
  introTitle,
  knockEndsEarly,
  knockStatusText,
  knockTimeoutTransition,
  moveVector,
  moveWithCollision,
  nextFacing,
  nextRound,
  noKnocks,
  nudgeToWalkable,
  penaltyFloater,
  phaseChipText,
  promptHouse,
  remainingMushrooms,
  resolveAction,
  roundEndBannerSub,
  seasonTagline,
  sideInput,
  spawnMushroomPositions,
  stepCollection,
  waitLabel,
  type ActionOutcome,
  type AttackTarget,
  type CollectMushroom,
  type CollectPlayer,
  type Facing,
  type HouseSpec,
  type KnockTracker,
  type MushroomColor,
  type MushroomState,
  type Phase,
  type SideInput,
  type StashEntry,
} from './rules';

export const SCENE_KEY = 'mushroom-hunt';

const FONT = '"Press Start 2P", monospace';
/** Longest frame step simulated; larger hitches are dropped instead of teleporting entities. */
const MAX_FRAME_MS = 100;
/**
 * Depth bands: backdrop 0, weather behind 12, ground entities & houses 100 + y (front base),
 * weather front 1500, FX 1600, door prompt 1700, nameplates 1800, collect ring/bar 1850, wait labels 1880,
 * roof number badges + OPEN signs 2050, floating text 2080 (above signs so WHIFF! / -N PTS! / +10 stay
 * readable at doors), chips 2100, flash banner 2200, intro banner 2300, red flash 2400.
 */
const DEPTH_BASE = 100;
const WEATHER_BACK_DEPTH = 12;
const WEATHER_FRONT_DEPTH = 1500;
const FX_DEPTH = 1600;
const PROMPT_DEPTH = 1700;
const NAME_DEPTH = 1800;
const PROGRESS_DEPTH = 1850;
const WAIT_LABEL_DEPTH = 1880;
const SIGN_DEPTH = 2050;
const FLOAT_DEPTH = 2080;
const CHIP_DEPTH = 2100;
const BANNER_DEPTH = 2200;
const INTRO_DEPTH = 2300;
const FLASH_DEPTH = 2400;

const HERO_TEXT: Record<PlayerId, string> = {
  mario: '#ff9e96',
  luigi: '#9be59a',
  peach: '#ffb8dd',
  daisy: '#ffd27a',
  bowser: '#ffb070',
  waluigi: '#c9a6ff',
};
const SEASON_ACCENT: Record<SeasonId, number> = { spring: 0xff8fbd, summer: 0xffd23f, autumn: 0xf08a2e, winter: 0x9fd4ff };
const GREEN_FLOAT = '#8bff9a';
const RED_FLOAT = '#ff8a8a';

const GAME_CODES = new Set<string>(GAMEPLAY_KEY_CODES);
/** Physical action-key codes per side (edge-triggered; derived from the shared key table). */
const ACTION_CODES: Record<ControlSide, Set<string>> = {
  left: new Set(SIDE_KEY_CODES.left.action),
  right: new Set(SIDE_KEY_CODES.right.action),
};

export interface MushroomHuntConfig {
  /** Already resolved by `create()`: fixed seasons stay, `random` was rolled once for this match. */
  season: SeasonId;
  leftHero: PlayerId;
  rightHero: PlayerId;
}

export interface MushroomHuntHooks {
  updateHud(state: HudState): void;
  finish(result: MatchResult): void;
  isExternallyPaused(): boolean;
  onReady(scene: MushroomHuntScene): void;
}

export interface HouseDebugSnapshot {
  number: number;
  col: number;
  row: number;
  x: number;
  y: number;
  doorX: number;
  doorY: number;
  opened: boolean;
  knockedBy: PlayerId | null;
  mushrooms: { id: number; color: MushroomColor }[];
}

export interface MushroomDebugSnapshot {
  id: number;
  house: number;
  color: MushroomColor;
  points: number;
  x: number;
  y: number;
  state: MushroomState;
  progressMs: number;
  collectorId: PlayerId | null;
}

export interface PlayerDebugSnapshot {
  id: PlayerId;
  side: ControlSide;
  tag: 'P1' | 'P2';
  x: number;
  y: number;
  score: number;
  knockedHouse: number | null;
  knockCount: number;
  attackPenalties: number;
  /** Harmless swings that hit no mushroom (cumulative this match). */
  whiffs: number;
  collectingId: number | null;
}

export interface PenaltyRecord {
  hero: PlayerId;
  side: ControlSide;
  /** Ids of the active mushrooms the penalized swing hit (at least one). */
  hitIds: number[];
  /** Points the hero lost (their cumulative score before the wipe). */
  lostPoints: number;
  scoreBefore: number;
  round: number;
}

export interface WhiffRecord {
  hero: PlayerId;
  side: ControlSide;
  round: number;
}

/** Result of the debug `attack(hero)` swing helper (the real action-key path). */
export interface MushroomHuntSwingResult {
  outcome: 'knock' | 'attack' | 'whiff';
  /** True only when the swing hit at least one active mushroom and wiped the hero's score. */
  penalty: boolean;
  hitIds: number[];
}

export interface MushroomHuntSnapshot {
  phase: Phase;
  round: number;
  totalRounds: number;
  phaseTimeLeftMs: number;
  resolvedSeason: SeasonId;
  leftHero: PlayerId;
  rightHero: PlayerId;
  sides: Record<ControlSide, PlayerId>;
  scores: Scores;
  hp: Record<PlayerId, number>;
  maxHp: Record<PlayerId, number>;
  houses: HouseDebugSnapshot[];
  mushrooms: MushroomDebugSnapshot[];
  players: PlayerDebugSnapshot[];
  lastPenalty: PenaltyRecord | null;
  lastWhiff: WhiffRecord | null;
  lastReason: string;
  input: { held: string[]; left: SideInput; right: SideInput };
  constants: {
    KNOCK_MS: number;
    COLLECT_MS: number;
    MUSHROOM_WAIT_MS: number;
    INTRO_MS: number;
    NO_KNOCK_MS: number;
    ROUND_END_MS: number;
    TOTAL_ROUNDS: number;
    GREEN_POINTS: number;
    RED_POINTS: number;
    ATTACK_RADIUS: number;
    MAX_HP: number;
  };
}

// ---------------------------------------------------------------- runtime types

interface PlayerRuntime {
  id: PlayerId;
  side: ControlSide;
  tag: 'P1' | 'P2';
  x: number;
  y: number;
  facing: Facing;
  knockedHouse: number | null;
  knockCount: number;
  attackPenalties: number;
  whiffs: number;
  hopMs: number;
  swingMs: number;
  hitFlashMs: number;
  moving: boolean;
  shadow: Phaser.GameObjects.Image;
  sprite: Phaser.GameObjects.Image;
  cue: Phaser.GameObjects.Image;
  plate: Phaser.GameObjects.Container;
}

interface MushroomRuntime {
  id: number;
  house: number;
  color: MushroomColor;
  points: number;
  x: number;
  y: number;
  state: MushroomState;
  progressMs: number;
  collectorId: PlayerId | null;
  /** Countdown from MUSHROOM_SPAWN_MS to 0 while state === 'spawning'. */
  spawnMs: number;
  bobPhase: number;
  sprite: Phaser.GameObjects.Image;
  shadow: Phaser.GameObjects.Image;
  spark: Phaser.GameObjects.Image;
  label: Phaser.GameObjects.Text;
}

interface HouseRuntime {
  spec: HouseSpec;
  img: Phaser.GameObjects.Image;
  doorOpen: Phaser.GameObjects.Image;
  sign: Chip;
  badge: Chip;
  opened: boolean;
  knockedBy: PlayerId | null;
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
  /** Transient centre-screen flash banners are cleared on round start. */
  banner: boolean;
}

interface Chip {
  container: Phaser.GameObjects.Container;
  bg: Phaser.GameObjects.Graphics;
  text: Phaser.GameObjects.Text;
  w: number;
  h: number;
  setText(next: string, accent?: number, inner?: number, textColor?: string): void;
}

interface ChipOpts {
  fontSize: number;
  accent: number;
  inner?: number;
  textColor: string;
  height: number;
  padX: number;
  depth: number;
}

/** One-shot floating text helper options. */
interface FloatOpts {
  size?: number;
  lifeMs?: number;
  rise?: number;
}

export class MushroomHuntScene extends Phaser.Scene {
  private readonly cfg: MushroomHuntConfig;
  private readonly hooks: MushroomHuntHooks;
  private readonly sfx: Sfx;
  private readonly roster: { leftHero: PlayerId; rightHero: PlayerId };

  // input
  private held = new Set<string>();
  private pendingActions: ControlSide[] = [];
  private inputAttached = false;

  // world objects
  private houseByNumber = new Map<number, HouseRuntime>();
  private players!: Record<ControlSide, PlayerRuntime>;
  private mushrooms: MushroomRuntime[] = [];
  private weather: WeatherParticle[] = [];
  private butterflies: Butterfly[] = [];
  private fxs: FxItem[] = [];

  // ui
  private seasonChip!: Chip;
  private roundChip!: Chip;
  private statusChip!: Chip;
  private roundPips: Chip[] = [];
  private promptChips!: Record<ControlSide, Chip>;
  private glows!: Record<ControlSide, Phaser.GameObjects.Image>;
  private progressGfx!: Phaser.GameObjects.Graphics;
  private introBanner!: Phaser.GameObjects.Container;
  private introTitleText!: Phaser.GameObjects.Text;
  private introShownMs = 0;
  private flashRect!: Phaser.GameObjects.Rectangle;
  private seasonChipBaseX = 20;
  private roundChipText = '';
  private statusText = '';
  private statusAccent = -1;
  private pipKey = '';

  // state
  private phase: Phase = 'intro';
  private phaseTimeLeftMs = INTRO_MS;
  private round = 1;
  private stashes: StashEntry[][] = [];
  private knocks: KnockTracker = noKnocks();
  private score: Scores = heroMap(0);
  private lastPenalty: PenaltyRecord | null = null;
  private lastWhiff: WhiffRecord | null = null;
  private lastReason = '';
  private nextMushroomId = 1;
  private elapsedMs = 0;
  private lastTickSec = -1;
  private penaltyFlashMs = 0;
  private ended = false;

  constructor(cfg: MushroomHuntConfig, hooks: MushroomHuntHooks, sfx: Sfx) {
    super(SCENE_KEY);
    this.cfg = cfg;
    this.hooks = hooks;
    this.sfx = sfx;
    this.roster = { leftHero: cfg.leftHero, rightHero: cfg.rightHero };
  }

  // ---------------------------------------------------------------- setup

  /** Mario and Luigi use the same photo sprites as Block Bros. Brawl (canonical right-facing PNGs). */
  preload(): void {
    this.load.image('mario', '/sprites/mario.png');
    this.load.image('luigi', '/sprites/luigi.png');
  }

  create(): void {
    const { season } = this.cfg;
    buildTextures(this, season);
    this.cameras.main.setBackgroundColor(SEASON_INFO[season].sky);
    this.add.image(0, 0, TEX.bg(season)).setOrigin(0, 0).setDepth(0);

    this.score = heroMap(0);
    this.round = 1;
    this.ended = false;
    this.lastPenalty = null;
    this.lastWhiff = null;
    this.lastReason = '';
    this.nextMushroomId = 1;
    this.elapsedMs = 0;

    this.buildHouses();
    this.buildWeather();
    this.players = { left: this.makePlayer('left'), right: this.makePlayer('right') };
    this.buildUi();
    this.buildInput();

    this.startRound(1);
    this.updateWeather(0);
    this.updateVisuals(0);
    this.pushHud();
    this.hooks.onReady(this);
  }

  private buildHouses(): void {
    const { season } = this.cfg;
    for (const house of HOUSES) {
      const baseDepth = DEPTH_BASE + house.y + HOUSE_BODY.bottom;
      const img = this.add.image(house.x, house.y + HOUSE_BODY.bottom, TEX.house(season, house.variant)).setOrigin(0.5, 1).setDepth(baseDepth);
      const doorOpen = this.add.image(house.x, house.y + HOUSE_BODY.bottom, TEX.doorOpen).setOrigin(0.5, 1).setDepth(baseDepth + 0.25).setVisible(false);
      const badge = this.makeChip(String(house.number), { fontSize: 11, accent: 0x24121c, inner: 0xfff3d6, textColor: '#3a1f0c', height: 28, padX: 9, depth: SIGN_DEPTH });
      badge.container.setPosition(house.x, house.y - 51);
      const sign = this.makeChip('OPEN!', { fontSize: 9, accent: 0x2fa85a, inner: 0x1c3a26, textColor: '#fff7e0', height: 22, padX: 8, depth: SIGN_DEPTH });
      sign.container.setPosition(house.x, house.y - 20).setVisible(false);
      this.houseByNumber.set(house.number, {
        spec: house,
        img,
        doorOpen,
        sign,
        badge,
        opened: false,
        knockedBy: null,
        wobbleMs: 0,
        wobbleTotalMs: 1,
      });
    }
  }

  private makeChip(initial: string, opts: ChipOpts): Chip {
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
      w: h,
      h,
      setText(next: string, accent?: number, inner?: number, textColor?: string): void {
        const color = accent ?? opts.accent;
        const innerColor = inner ?? opts.inner ?? 0x221913;
        const textCol = textColor ?? opts.textColor;
        if (text.text !== next) text.setText(next);
        if (text.style.color !== textCol) text.setColor(textCol);
        const w = Math.max(h, Math.ceil(text.width) + opts.padX * 2);
        chip.w = w;
        bg.clear();
        bg.fillStyle(0x000000, 0.3);
        blockyRect(bg, -w / 2 + 3, -h / 2 + 4, w, h, cut);
        bg.fillStyle(0x1b140d, 0.95);
        blockyRect(bg, -w / 2 - 3, -h / 2 - 3, w + 6, h + 6, cut + 2);
        bg.fillStyle(color, 0.98);
        blockyRect(bg, -w / 2, -h / 2, w, h, cut);
        bg.fillStyle(innerColor, 0.96);
        blockyRect(bg, -w / 2 + 3, -h / 2 + 3, w - 6, h - 6, Math.max(2, cut - 3));
        bg.fillStyle(0xffffff, 0.12);
        bg.fillRect(-w / 2 + cut + 4, -h / 2 + 5, w - (cut + 4) * 2, 3);
      },
    };
    chip.setText(initial);
    return chip;
  }

  private buildUi(): void {
    const accent = SEASON_ACCENT[this.cfg.season];

    this.seasonChip = this.makeChip(seasonTagline(this.cfg.season), {
      fontSize: 9,
      accent,
      inner: 0x221913,
      textColor: '#fff6e0',
      height: 26,
      padX: 11,
      depth: CHIP_DEPTH,
    });
    this.seasonChipBaseX = 20;
    this.seasonChip.container.setPosition(this.seasonChipBaseX + this.seasonChip.w / 2, 28);

    this.roundChip = this.makeChip('', { fontSize: 11, accent, textColor: '#fff6e0', height: 30, padX: 14, depth: CHIP_DEPTH });
    this.roundChip.container.setPosition(VIEW_W / 2, 28);

    this.statusChip = this.makeChip('', { fontSize: 9, accent: 0x3a2a20, textColor: '#fff4d6', height: 26, padX: 11, depth: CHIP_DEPTH });
    this.statusChip.container.setPosition(VIEW_W / 2, 62).setVisible(false);

    // 4-round progress chips, right-aligned in the top row (R1..R4).
    for (let i = 0; i < TOTAL_ROUNDS; i += 1) {
      const pip = this.makeChip(`R${i + 1}`, { fontSize: 8, accent: 0x3a2f28, inner: 0x221913, textColor: '#b9a896', height: 22, padX: 6, depth: CHIP_DEPTH });
      pip.container.setPosition(VIEW_W - 22 - (TOTAL_ROUNDS - 1 - i) * 32, 28);
      this.roundPips.push(pip);
    }

    this.promptChips = {
      left: this.makeChip(KNOCK_PROMPTS.left, { fontSize: 11, accent: 0x1b140d, inner: 0xffe066, textColor: '#3a1f0c', height: 28, padX: 11, depth: PROMPT_DEPTH }),
      right: this.makeChip(KNOCK_PROMPTS.right, { fontSize: 11, accent: 0x1b140d, inner: 0xffe066, textColor: '#3a1f0c', height: 28, padX: 11, depth: PROMPT_DEPTH }),
    };
    this.promptChips.left.container.setVisible(false);
    this.promptChips.right.container.setVisible(false);

    const glowL = this.add.image(0, 0, TEX.doorGlow).setBlendMode(Phaser.BlendModes.ADD).setDepth(DEPTH_BASE + 100).setVisible(false);
    const glowR = this.add.image(0, 0, TEX.doorGlow).setBlendMode(Phaser.BlendModes.ADD).setDepth(DEPTH_BASE + 100).setVisible(false);
    this.glows = { left: glowL, right: glowR };

    this.progressGfx = this.add.graphics().setDepth(PROGRESS_DEPTH);

    // red full-screen penalty flash (fades out during its 420 ms life)
    this.flashRect = this.add.rectangle(VIEW_W / 2, VIEW_H / 2, VIEW_W, VIEW_H, 0xff2a2a, 1).setDepth(FLASH_DEPTH).setAlpha(0);

    this.buildIntroBanner();
  }

  private buildIntroBanner(): void {
    const accent = SEASON_ACCENT[this.cfg.season];
    const banner = this.add.container(VIEW_W / 2, 198).setDepth(INTRO_DEPTH).setAlpha(0);
    const title = this.add.text(0, -98, introTitle(4), { fontFamily: FONT, fontSize: '22px', color: '#ffe066' }).setOrigin(0.5);
    title.setShadow(4, 4, '#1b140d', 0, true, true);
    const season = this.add.text(0, -62, seasonTagline(this.cfg.season), { fontFamily: FONT, fontSize: '11px', color: '#fff4d6' }).setOrigin(0.5);
    season.setShadow(2, 2, '#1b140d', 0, true, true);
    const p1 = this.add.text(0, -26, INTRO_HINTS.p1, { fontFamily: FONT, fontSize: '10px', color: '#ffe9a0' }).setOrigin(0.5);
    p1.setShadow(2, 2, '#1b140d', 0, true, true);
    const p2 = this.add.text(0, -6, INTRO_HINTS.p2, { fontFamily: FONT, fontSize: '10px', color: '#bfe6ff' }).setOrigin(0.5);
    p2.setShadow(2, 2, '#1b140d', 0, true, true);
    const rule1 = this.add.text(0, 28, INTRO_HINTS.rule1, { fontFamily: FONT, fontSize: '10px', color: '#fff4d6' }).setOrigin(0.5);
    rule1.setShadow(2, 2, '#1b140d', 0, true, true);
    const rule2 = this.add.text(0, 45, INTRO_HINTS.rule2, { fontFamily: FONT, fontSize: '10px', color: '#ff9a8a' }).setOrigin(0.5);
    rule2.setShadow(2, 2, '#1b140d', 0, true, true);
    const rule3 = this.add.text(0, 64, INTRO_HINTS.rule3, { fontFamily: FONT, fontSize: '10px', color: '#a8f0b8' }).setOrigin(0.5);
    rule3.setShadow(2, 2, '#1b140d', 0, true, true);
    const w = Math.max(520, title.width + 110, p1.width + 90, p2.width + 90, rule1.width + 90, rule2.width + 90, rule3.width + 90);
    const g = this.add.graphics();
    g.fillStyle(0x0a0705, 0.35);
    blockyRect(g, -w / 2 + 6, -138, w, 228, 14);
    g.fillStyle(0x1b140d, 0.94);
    blockyRect(g, -w / 2 - 4, -148, w + 8, 248, 14);
    g.fillStyle(accent, 1);
    blockyRect(g, -w / 2, -144, w, 240, 12);
    g.fillStyle(0x1e1813, 0.95);
    blockyRect(g, -w / 2 + 5, -139, w - 10, 230, 9);
    g.fillStyle(0xffffff, 0.1);
    g.fillRect(-w / 2 + 18, -134, w - 36, 4);
    banner.add([g, title, season, p1, p2, rule1, rule2, rule3]);
    this.introBanner = banner;
    this.introTitleText = title;
  }

  private heroTexture(id: PlayerId): string {
    return HERO_TEX[id];
  }

  private makePlayer(side: ControlSide): PlayerRuntime {
    const id = side === 'left' ? this.cfg.leftHero : this.cfg.rightHero;
    const tag = heroTag(side);
    const spawn = { ...SPAWNS[side] };
    const facing: Facing = SPAWN_FACING[side];
    const shadow = this.add.image(spawn.x, spawn.y + 4, TEX.shadow).setScale(0.95).setDepth(DEPTH_BASE + spawn.y - 5);
    const sprite = this.add.image(spawn.x, spawn.y, this.heroTexture(id)).setOrigin(0.5, 1);
    const drawH = HERO_DRAW_H[id];
    // Same height for photo sprites (768 px tall PNGs) and voxel canvases (128 px); width follows each aspect.
    sprite.setScale(drawH / sprite.height);
    sprite.setFlipX(facing < 0);
    const cue = this.add.image(spawn.x, spawn.y - 4, TEX.cue).setTint(Phaser.Display.Color.HexStringToColor(PLAYERS[id].color).color).setScale(0.85);
    cue.setFlipX(facing < 0);

    const plate = this.add.container(spawn.x, spawn.y - drawH - 10).setDepth(NAME_DEPTH);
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
      knockedHouse: null,
      knockCount: 0,
      attackPenalties: 0,
      whiffs: 0,
      hopMs: 0,
      swingMs: 0,
      hitFlashMs: 0,
      moving: false,
      shadow,
      sprite,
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
        this.addWeather(W.petal, WEATHER_BACK_DEPTH, 24, () => ({
          vx: rnd(-34, -10),
          vy: rnd(34, 66),
          swayAmp: rnd(18, 40),
          swayFreq: rnd(0.7, 1.5),
          spin: rnd(-2.2, 2.2),
          alpha: rnd(0.8, 0.95),
          scale: rnd(0.85, 1.3),
          tint: [0xffffff, 0xffe3ef, 0xffd0e2, 0xffc0d8],
        }));
        this.addWeather(W.rain, WEATHER_FRONT_DEPTH, 12, () => ({
          vx: rnd(-70, -40),
          vy: rnd(280, 400),
          alpha: rnd(0.18, 0.28),
          scale: rnd(0.9, 1.2),
        }));
        break;
      }
      case 'summer': {
        this.addWeather(W.spark, WEATHER_BACK_DEPTH, 26, () => ({
          vx: rnd(6, 22),
          vy: rnd(-30, -12),
          swayAmp: rnd(8, 20),
          swayFreq: rnd(0.8, 1.8),
          spin: rnd(-0.5, 0.5),
          alpha: rnd(0.5, 0.85),
          scale: rnd(0.5, 0.9),
          tint: [0xffffff, 0xfff0a0, 0xffe066],
          glow: true,
        }));
        this.addWeather(W.spark, WEATHER_FRONT_DEPTH, 5, () => ({
          vx: rnd(10, 26),
          vy: rnd(-22, -8),
          swayAmp: rnd(10, 22),
          swayFreq: rnd(0.7, 1.4),
          spin: rnd(-0.6, 0.6),
          alpha: rnd(0.3, 0.42),
          scale: rnd(1.0, 1.4),
          tint: [0xffffff, 0xfff0a0],
          glow: true,
        }));
        const tints = [0xffd84a, 0xff8ac4, 0x9fe0ff];
        for (let i = 0; i < 3; i += 1) {
          const img = this.add.image(0, 0, W.butterfly).setDepth(WEATHER_FRONT_DEPTH).setAlpha(0.85).setTint(tints[i]!).setScale(0.9);
          this.butterflies.push({
            img,
            cx: rnd(240, 1040),
            cy: rnd(210, 520),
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
        this.addWeather(W.leaf, WEATHER_BACK_DEPTH, 24, () => ({
          vx: rnd(-62, -22),
          vy: rnd(40, 80),
          swayAmp: rnd(30, 62),
          swayFreq: rnd(0.9, 2.0),
          spin: rnd(-2.6, 2.6),
          alpha: rnd(0.85, 0.95),
          scale: rnd(0.9, 1.4),
          tint: [0xffffff, 0xffc466, 0xff9a4a, 0xffd870, 0xf07a3a],
        }));
        this.addWeather(W.leaf, WEATHER_FRONT_DEPTH, 5, () => ({
          vx: rnd(-70, -30),
          vy: rnd(46, 76),
          swayAmp: rnd(36, 58),
          swayFreq: rnd(0.8, 1.5),
          spin: rnd(-2.0, 2.0),
          alpha: rnd(0.34, 0.44),
          scale: rnd(1.4, 1.8),
          tint: [0xffffff, 0xffb04a, 0xf08a3a],
        }));
        break;
      }
      default: {
        this.addWeather(W.snow, WEATHER_BACK_DEPTH, 46, () => ({
          vx: rnd(-18, 4),
          vy: rnd(34, 78),
          swayAmp: rnd(12, 30),
          swayFreq: rnd(0.6, 1.5),
          alpha: rnd(0.72, 0.95),
          scale: rnd(0.6, 1.1),
          tint: [0xffffff, 0xecf6ff, 0xd8ecff],
        }));
        this.addWeather(W.flake, WEATHER_FRONT_DEPTH, 12, () => ({
          vx: rnd(-24, 2),
          vy: rnd(66, 108),
          swayAmp: rnd(20, 36),
          swayFreq: rnd(0.5, 1.1),
          spin: rnd(-0.8, 0.8),
          alpha: rnd(0.4, 0.5),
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

  private clearFlashBanners(): void {
    for (const item of [...this.fxs]) {
      if (!item.banner) continue;
      const idx = this.fxs.indexOf(item);
      if (idx >= 0) this.fxs.splice(idx, 1);
      item.obj.destroy();
    }
  }

  private fxText(x: number, y: number, text: string, color: string, opts: FloatOpts = {}): void {
    const size = opts.size ?? 12;
    const lifeMs = opts.lifeMs ?? 900;
    const rise = opts.rise ?? 28;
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
    opts: { rise?: number; flipX?: boolean; angleFrom?: number; angleTo?: number; additive?: boolean; depth?: number; fadePower?: number; tint?: number } = {},
  ): void {
    const obj = this.add.image(x, y, tex).setDepth(opts.depth ?? FX_DEPTH).setScale(fromScale);
    if (opts.flipX) obj.setFlipX(true);
    if (opts.additive) obj.setBlendMode(Phaser.BlendModes.ADD);
    if (opts.tint !== undefined) obj.setTint(opts.tint);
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
    const container = this.add.container(VIEW_W / 2, 392).setDepth(BANNER_DEPTH).setAlpha(0).setScale(0.7);
    const t1 = this.add.text(0, sub ? -11 : 0, title, { fontFamily: FONT, fontSize: '24px', color: '#fff4d6' }).setOrigin(0.5);
    t1.setShadow(3, 3, '#1b140d', 0, true, true);
    let t2: Phaser.GameObjects.Text | null = null;
    if (sub) {
      t2 = this.add.text(0, 21, sub, { fontFamily: FONT, fontSize: '10px', color: '#ffe066' }).setOrigin(0.5);
      t2.setShadow(2, 2, '#1b140d', 0, true, true);
    }
    const w = Math.max(t1.width, t2 ? t2.width : 0) + 74;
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
    this.addFx(
      container,
      lifeMs,
      (item, p) => {
        const intro = Math.min(1, item.ageMs / 170);
        const x = intro - 1;
        const back = 1 + 2.70158 * x * x * x + 1.70158 * x * x;
        container.setScale(intro >= 1 ? 1 : 0.7 + 0.3 * back);
        const fade = p > 0.78 ? Math.max(0, 1 - (p - 0.78) / 0.22) : 1;
        container.setAlpha(Math.min(1, intro * 2) * fade);
        container.y = 392 - 12 * Math.max(0, (p - 0.78) / 0.22);
      },
      true,
    );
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
   * Movement keys are level-held; action keys are edge-triggered (keydown, no auto-repeat) so holding or
   * double-tapping F / Num 0 can never turn into an accidental attack.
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
    this.pendingActions = [];
  }

  private readonly onScenePause = (): void => {
    this.held.clear();
    this.pendingActions = [];
  };

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const code = event.code;
    if (!GAME_CODES.has(code)) return;
    if (!this.scene.isActive()) return;
    this.held.add(code);
    event.preventDefault();
    if (event.repeat) return;
    if (ACTION_CODES.left.has(code)) this.pendingActions.push('left');
    else if (ACTION_CODES.right.has(code)) this.pendingActions.push('right');
  };

  private readonly onKeyUp = (event: KeyboardEvent): void => {
    this.held.delete(event.code);
  };

  private readonly onWindowBlur = (): void => {
    this.held.clear();
    this.pendingActions = [];
  };

  // ---------------------------------------------------------------- phase machine

  private enterPhase(phase: Phase, timeLeftMs: number): void {
    this.phase = phase;
    this.phaseTimeLeftMs = Math.max(0, timeLeftMs);
    this.lastTickSec = -1;
  }

  private hpMap(): Record<PlayerId, number> {
    const hp = heroMap(0);
    for (const side of ['left', 'right'] as const) hp[this.players[side].id] = MAX_HP;
    return hp;
  }

  private pushHud(): void {
    if (this.ended) return;
    this.hooks.updateHud(buildHud(this.phase, this.phaseTimeLeftMs, this.score, this.roster));
  }

  private openedSet(): Set<number> {
    const set = new Set<number>();
    for (const [number, house] of this.houseByNumber) if (house.opened) set.add(number);
    return set;
  }

  /** Starts round `round` (1..4): fresh intro beat, players back on the plaza, all houses closed + restocked. */
  private startRound(round: number): void {
    this.round = round;
    this.knocks = noKnocks();
    this.clearFlashBanners();
    this.destroyMushrooms();
    this.penaltyFlashMs = 0;
    this.flashRect.setAlpha(0);
    this.lastReason = '';
    this.stashes = generateRoundStashes();

    for (const house of this.houseByNumber.values()) {
      house.opened = false;
      house.knockedBy = null;
      house.wobbleMs = 0;
      house.img.setPosition(house.spec.x, house.spec.y + HOUSE_BODY.bottom).setAngle(0).clearTint();
      house.doorOpen.setVisible(false);
      house.sign.container.setVisible(false);
      house.badge.setText(String(house.spec.number));
    }
    for (const side of ['left', 'right'] as const) {
      const p = this.players[side];
      p.x = SPAWNS[side].x;
      p.y = SPAWNS[side].y;
      p.facing = SPAWN_FACING[side];
      p.knockedHouse = null;
      p.knockCount = 0;
      p.hopMs = 0;
      p.swingMs = 0;
      p.hitFlashMs = 0;
      p.moving = false;
      p.sprite.setAngle(0).clearTint();
    }

    this.syncIntroRoundLine();
    this.introShownMs = 0;
    this.introBanner.setAlpha(0).setScale(0.94);
    this.enterPhase('intro', INTRO_MS);
    this.updateVisuals(0);
    this.pushHud();
    this.sfx.start();
  }

  private syncIntroRoundLine(): void {
    const label = introTitle(this.round);
    if (this.introTitleText.text !== label) this.introTitleText.setText(label);
  }

  /** Action key pressed for `side` (real key edge or debug helper): knock, mushroom-hit penalty, or whiff. */
  private handleAction(side: ControlSide): void {
    this.performAction(side);
  }

  /**
   * The single real action-key path: knock at a closed door during knock phase, else swing — an attack
   * penalty ONLY when an active mushroom is within ATTACK_RADIUS, otherwise a harmless whiff.
   */
  private performAction(side: ControlSide): MushroomHuntSwingResult {
    if (this.ended) return { outcome: 'whiff', penalty: false, hitIds: [] };
    const p = this.players[side];
    const outcome: ActionOutcome = resolveAction(this.phase, p.knockedHouse, p.x, p.y, this.openedSet(), this.mushrooms);
    if (outcome.kind === 'knock') {
      this.registerKnock(side, outcome.houseNumber);
      return { outcome: 'knock', penalty: false, hitIds: [] };
    }
    if (outcome.kind === 'attack') {
      const hitIds = outcome.hits.map((h) => h.id);
      this.registerAttack(side, outcome.hits);
      return { outcome: 'attack', penalty: true, hitIds };
    }
    this.registerWhiff(side);
    return { outcome: 'whiff', penalty: false, hitIds: [] };
  }

  /** Opens a closed house for `side`: the only place mushrooms spawn and the only safe use of the action key. */
  private registerKnock(side: ControlSide, houseNumber: number): boolean {
    if (!canKnockHouse(this.phase, this.knocks, side, houseNumber, this.openedSet())) return false;
    const house = this.houseByNumber.get(houseNumber);
    if (!house) return false;
    const p = this.players[side];
    this.knocks[side] = houseNumber;
    p.knockedHouse = houseNumber;
    p.knockCount += 1;
    p.hopMs = KNOCK_HOP_MS;
    p.facing = house.spec.doorX >= p.x ? 1 : -1;

    house.opened = true;
    house.knockedBy = p.id;
    house.wobbleMs = 320;
    house.wobbleTotalMs = 320;
    house.doorOpen.setVisible(true);
    house.sign.container.setVisible(true);

    const spawned = this.spawnHouseMushrooms(house);
    const name = PLAYERS[p.id].name;
    this.lastReason = `House #${houseNumber} opened by ${name}!`;
    this.sfx.knock();
    this.sfx.doorOpen();
    this.sfx.spawn();
    this.fxBurst(house.spec.doorX, house.spec.doorY - 8, [0xffe066, 0xffffff, 0xffb84a, 0x8af09a], 10, 110, 420, 6);
    this.fxText(house.spec.x, house.spec.y - 92, `HOUSE #${houseNumber} OPEN!`, '#ffe066', { size: 12, lifeMs: 1100 });
    this.fxText(house.spec.x, house.spec.y - 72, `${spawned} MUSHROOM${spawned === 1 ? '' : 'S'}!`, '#fff4d6', { size: 9, lifeMs: 1100 });

    if (knockEndsEarly(this.knocks)) this.enterCollect('both');
    this.pushHud();
    return true;
  }

  /**
   * The swing hit at least one active mushroom: the hero's whole cumulative score immediately becomes 0
   * with unmistakable feedback (banner, floater, swat, red flash, sad sound). Mushrooms are never collected
   * or removed by the hit, and the other hero is untouched.
   */
  private registerAttack(side: ControlSide, hits: readonly AttackTarget[]): void {
    if (this.ended) return;
    const p = this.players[side];
    const before = Math.max(0, Math.floor(Number.isFinite(this.score[p.id]) ? this.score[p.id]! : 0));
    this.score = applyAttackPenalty(this.score, p.id);
    p.attackPenalties += 1;
    p.swingMs = ATTACK_SWING_MS;
    p.hitFlashMs = 340;
    p.hopMs = 0;
    const hitIds = hits.map((h) => h.id);
    // A hit mushroom is never collected/removed by the swing, but any wait in progress on it starts over.
    for (const hit of hits) {
      const rt = this.mushroomById(hit.id);
      if (rt && rt.state === 'collecting') {
        rt.state = 'ready';
        rt.progressMs = 0;
        rt.collectorId = null;
      }
    }
    this.lastPenalty = { hero: p.id, side, hitIds, lostPoints: before, scoreBefore: before, round: this.round };
    const name = PLAYERS[p.id].name;
    this.lastReason = `${name} swung at a mushroom (${hitIds.length}) — points wiped to 0!`;
    this.penaltyFlashMs = ATTACK_SWING_MS;
    this.sfx.penalty();

    this.flashBanner(ATTACK_BANNER_TITLE, attackBannerSub(name, hitIds.length), 0xff4a3a, 1350);
    this.fxText(p.x, p.y - 126, penaltyFloater(before), '#ff7a6a', { size: 16, lifeMs: 1200, rise: 34 });
    this.fxSprite(TEX.swat, p.x + 30 * p.facing, p.y - 42, 0.7, 1.1, 360, { flipX: p.facing < 0, rise: 6 });
    for (const hit of hits) {
      this.fxBurst(hit.x, hit.y - 18, [0xff4a4a, 0xffffff, 0xffd23f, 0xff8a7a], 6, 100, 360, 6);
    }
    this.cameras.main.shake(160, 0.006);
    this.pushHud();
  }

  /** A swing that hit no mushroom: harmless swat animation + neutral WHIFF! floater, no penalty at all. */
  private registerWhiff(side: ControlSide): void {
    if (this.ended) return;
    const p = this.players[side];
    p.whiffs += 1;
    p.swingMs = ATTACK_SWING_MS;
    this.lastWhiff = { hero: p.id, side, round: this.round };
    this.lastReason = `${PLAYERS[p.id].name} swung at nothing — harmless whiff!`;
    this.sfx.whiff();
    this.fxText(p.x, p.y - 124, WHIFF_FLOATER, '#e8f4ff', { size: 10, lifeMs: 700, rise: 20 });
    this.fxSprite(TEX.whiff, p.x + 28 * p.facing, p.y - 42, 0.6, 1.0, 260, { flipX: p.facing < 0, rise: 4 });
  }

  private enterCollect(cause: 'both' | 'timeout'): void {
    this.enterPhase('collect', COLLECT_MS);
    this.pendingActions = [];
    this.setPromptVisible('left', false, 0, 0);
    this.setPromptVisible('right', false, 0, 0);
    this.lastReason = cause === 'both' ? 'Both heroes knocked — collect time!' : "Knock time's up — collect what popped out!";
    this.flashBanner('COLLECT!', 'WAIT 1s AT EACH MUSHROOM!', 0x2fa85a, 1150);
    this.sfx.collectStart();
    this.pushHud();
  }

  private enterNoKnock(): void {
    this.enterPhase('noKnock', NO_KNOCK_MS);
    this.pendingActions = [];
    this.lastReason = 'No knocks — no mushrooms this round!';
    this.flashBanner('NO KNOCKS!', 'NO MUSHROOMS THIS ROUND!', 0xff8a4a, NO_KNOCK_MS + 120);
    this.sfx.noKnock();
    this.pushHud();
  }

  /** Ends the collect phase (all collected or timer 0): remaining mushrooms vanish for 0 points. */
  private endCollect(reason: 'allCollected' | 'timeout'): void {
    if (this.phase !== 'collect') return;
    let vanished = 0;
    for (const m of this.mushrooms) {
      if (m.state === 'spawning' || m.state === 'ready' || m.state === 'collecting') {
        m.state = 'gone';
        m.progressMs = 0;
        m.collectorId = null;
        vanished += 1;
        this.fxSprite(TEX.puff, m.x, m.y - 18, 0.7, 1.3, 320, { rise: 14, depth: FX_DEPTH });
      }
    }
    if (vanished > 0) {
      this.sfx.timeUp();
      this.flashBanner("TIME'S UP!", `${vanished} MUSHROOM${vanished === 1 ? '' : 'S'} GONE · 0 PTS`, 0xff8a4a, ROUND_END_MS + 120);
    }
    this.enterRoundEnd(reason);
  }

  private enterRoundEnd(reason: 'allCollected' | 'timeout'): void {
    this.enterPhase('roundEnd', ROUND_END_MS);
    this.pendingActions = [];
    this.lastReason = reason === 'allCollected' ? `Round ${this.round}: all mushrooms collected!` : `Round ${this.round}: collect time up!`;
    const left = this.players.left;
    const right = this.players.right;
    this.flashBanner(
      `ROUND ${this.round} DONE!`,
      roundEndBannerSub(PLAYERS[left.id].name, this.score[left.id] ?? 0, PLAYERS[right.id].name, this.score[right.id] ?? 0),
      SEASON_ACCENT[this.cfg.season],
      ROUND_END_MS + 60,
    );
    this.sfx.roundEnd();
    this.pushHud();
  }

  private advanceAfterRoundBeat(): void {
    const next = nextRound(this.round);
    if (next === null) {
      this.finishMatch();
      return;
    }
    this.startRound(next);
  }

  private finishMatch(): void {
    if (this.ended) return;
    this.lastReason = FINISH_REASON;
    this.lastPenalty = this.lastPenalty ?? null;
    const hud = buildHud('roundEnd', 0, this.score, this.roster);
    this.pushHud();
    this.ended = true;
    this.pendingActions = [];
    this.setPromptVisible('left', false, 0, 0);
    this.setPromptVisible('right', false, 0, 0);
    this.hooks.finish(makeResult(hud.score, hud.hp, hud.maxHp, this.roster, FINISH_REASON));
  }

  // ---------------------------------------------------------------- mushrooms

  private spawnHouseMushrooms(house: HouseRuntime): number {
    const stash = this.stashes[house.spec.number - 1] ?? [];
    const avoid = [this.players.left, this.players.right].map((p) => ({ x: p.x, y: p.y }));
    const spots = spawnMushroomPositions(house.spec, stash.length, Math.random, avoid);
    let spawned = 0;
    for (let i = 0; i < stash.length && i < spots.length; i += 1) {
      const entry = stash[i]!;
      const spot = spots[i]!;
      this.addMushroom(entry, house.spec.number, spot.x, spot.y);
      spawned += 1;
    }
    return spawned;
  }

  private addMushroom(entry: StashEntry, houseNumber: number, x: number, y: number): MushroomRuntime {
    const id = this.nextMushroomId;
    this.nextMushroomId += 1;
    const shadow = this.add.image(x, y + 2, TEX.shadow).setScale(0.62).setDepth(DEPTH_BASE + y - 2);
    const sprite = this.add.image(x, y, TEX.mushroom(entry.color)).setOrigin(0.5, 0.86).setDepth(DEPTH_BASE + y - 1).setScale(0.2);
    const spark = this.add.image(x + 14, y - 38, TEX.star).setScale(0.45).setTint(0xfff3a0).setBlendMode(Phaser.BlendModes.ADD).setDepth(DEPTH_BASE + y + 0.5);
    const label = this.add
      .text(x, y - 54, '', { fontFamily: FONT, fontSize: '8px', color: '#fff4d6', stroke: '#1b140d', strokeThickness: 3 })
      .setOrigin(0.5)
      .setDepth(WAIT_LABEL_DEPTH)
      .setVisible(false);
    const runtime: MushroomRuntime = {
      id,
      house: houseNumber,
      color: entry.color,
      points: entry.points,
      x,
      y,
      state: 'spawning',
      progressMs: 0,
      collectorId: null,
      spawnMs: MUSHROOM_SPAWN_MS,
      bobPhase: Math.random() * Math.PI * 2,
      sprite,
      shadow,
      spark,
      label,
    };
    this.mushrooms.push(runtime);
    const colors = entry.color === 'red' ? [0xff4a4a, 0xffffff, 0xffd23f, 0xffa08a] : [0x3ecf5a, 0xfff3c4, 0x8af09a, 0xffffff];
    this.fxBurst(x, y - 16, colors, 7, 80, 380, 6);
    return runtime;
  }

  private destroyMushrooms(): void {
    for (const m of this.mushrooms) {
      m.sprite.destroy();
      m.shadow.destroy();
      m.spark.destroy();
      m.label.destroy();
    }
    this.mushrooms = [];
    this.progressGfx.clear();
  }

  private mushroomById(id: number): MushroomRuntime | undefined {
    return this.mushrooms.find((m) => m.id === id);
  }

  /** Awards a mushroom to `side` through the real collect path (+10 green / +20 red) and plays its FX. */
  private completeCollect(m: MushroomRuntime, side: ControlSide): void {
    if (m.state === 'collected' || m.state === 'gone') return;
    const p = this.players[side];
    m.state = 'collected';
    m.progressMs = MUSHROOM_WAIT_MS;
    m.collectorId = p.id;
    m.sprite.setVisible(false);
    m.shadow.setVisible(false);
    m.spark.setVisible(false);
    m.label.setVisible(false);
    const before = this.score[p.id] ?? 0;
    this.score = applyCollect(this.score, p.id, m.color);
    const gained = (this.score[p.id] ?? 0) - before;
    const name = PLAYERS[p.id].name;
    this.lastReason = `${name} collected a ${m.color} mushroom (+${gained})!`;
    const colors = m.color === 'red' ? [0xff4a4a, 0xffd23f, 0xffffff, 0xff8a7a] : [0x3ecf5a, 0xfff3c4, 0x8fe07a, 0xffffff];
    this.fxBurst(m.x, m.y - 18, colors, 10, 120, 420, 6);
    this.fxSprite(TEX.star, m.x, m.y - 16, 0.6, 1.9, 380, { rise: 18, additive: true, tint: m.color === 'red' ? 0xff8a8a : 0x9aff9a });
    this.fxSprite(TEX.puff, m.x, m.y - 16, 0.6, 1.25, 300, { rise: 12 });
    this.fxText(m.x, m.y - 44, `+${gained}`, m.color === 'red' ? RED_FLOAT : GREEN_FLOAT, { size: m.color === 'red' ? 16 : 13, lifeMs: 950, rise: 30 });
    if (m.color === 'red') this.sfx.collectRed();
    else this.sfx.collectGreen();
    this.pushHud();
  }

  private updateMushroomSpawns(dt: number): void {
    for (const m of this.mushrooms) {
      if (m.state !== 'spawning') continue;
      m.spawnMs = Math.max(0, m.spawnMs - dt);
      if (m.spawnMs <= 0) {
        m.state = 'ready';
        m.progressMs = 0;
        m.collectorId = null;
      }
    }
  }

  private updateCollect(dt: number): void {
    const players: CollectPlayer[] = (['left', 'right'] as const).map((side) => {
      const p = this.players[side];
      return { side, id: p.id, x: p.x, y: p.y };
    });
    const input: CollectMushroom[] = this.mushrooms
      .filter((m) => m.state === 'ready' || m.state === 'collecting')
      .map((m) => ({ id: m.id, x: m.x, y: m.y, state: m.state, progressMs: m.progressMs, collectorId: m.collectorId }));
    if (input.length === 0) {
      // Nothing collectable yet: only end when no mushrooms are left at all (spawning mushrooms still count).
      if (remainingMushrooms(this.mushrooms) === 0) this.endCollect('allCollected');
      return;
    }
    const res = stepCollection(players, input, dt);
    for (const m of res.mushrooms) {
      const rt = this.mushroomById(m.id);
      if (!rt) continue;
      rt.progressMs = m.progressMs;
      rt.collectorId = m.collectorId;
      // Completed mushrooms are handed to completeCollect below (it applies the score, FX and state).
      if (m.state !== 'collected') rt.state = m.state;
    }
    for (const ev of res.collected) {
      const rt = this.mushroomById(ev.id);
      if (rt) this.completeCollect(rt, ev.side);
    }
    const reason = collectEndReason(this.mushrooms, this.phaseTimeLeftMs);
    if (reason) this.endCollect(reason);
  }

  // ---------------------------------------------------------------- per-frame updates

  private updatePhase(dt: number): void {
    this.phaseTimeLeftMs = Math.max(0, this.phaseTimeLeftMs - dt);
    if ((this.phase === 'knock' || this.phase === 'collect') && this.phaseTimeLeftMs > 0) {
      const sec = Math.ceil(this.phaseTimeLeftMs / 1000);
      if (sec <= 3 && sec !== this.lastTickSec) {
        this.lastTickSec = sec;
        this.sfx.tick(sec === 1);
      }
    }
    if (this.phaseTimeLeftMs > 0) return;
    switch (this.phase) {
      case 'intro':
        this.enterPhase('knock', KNOCK_MS);
        this.lastReason = 'Knock time! Press your action key at a closed door.';
        break;
      case 'knock': {
        const next = knockTimeoutTransition(this.knocks);
        if (next === 'noKnock') this.enterNoKnock();
        else this.enterCollect('timeout');
        break;
      }
      case 'collect':
        this.endCollect('timeout');
        break;
      case 'noKnock':
      case 'roundEnd':
        this.advanceAfterRoundBeat();
        break;
      default:
        break;
    }
  }

  private updatePlayers(dt: number): void {
    // Process queued action presses in arrival order (left is pushed first on a same-frame tie).
    while (this.pendingActions.length > 0) {
      const side = this.pendingActions.shift()!;
      this.handleAction(side);
      if (this.ended) return;
    }
    const canMove = this.phase === 'knock' || this.phase === 'collect';
    for (const side of ['left', 'right'] as const) {
      const p = this.players[side];
      if (p.hopMs > 0) p.hopMs = Math.max(0, p.hopMs - dt);
      if (p.swingMs > 0) p.swingMs = Math.max(0, p.swingMs - dt);
      if (p.hitFlashMs > 0) p.hitFlashMs = Math.max(0, p.hitFlashMs - dt);
      if (!canMove) {
        p.moving = false;
        continue;
      }
      const input = sideInput(this.held, side);
      const vec = moveVector(input);
      p.moving = vec.vx !== 0 || vec.vy !== 0;
      if (p.moving) {
        p.facing = nextFacing(p.facing, input);
        const step = dt / 1000;
        const pos = moveWithCollision(p.x, p.y, vec.vx * step, vec.vy * step, PLAYER_RADIUS, OBSTACLES);
        p.x = pos.x;
        p.y = pos.y;
      }
    }
  }

  private updateHouses(dt: number): void {
    for (const house of this.houseByNumber.values()) {
      if (house.wobbleMs <= 0) continue;
      house.wobbleMs = Math.max(0, house.wobbleMs - dt);
      const t = 1 - house.wobbleMs / house.wobbleTotalMs;
      const amp = 5 * (1 - t);
      const dx = Math.sin(t * Math.PI * 6) * amp;
      const baseY = house.spec.y + HOUSE_BODY.bottom;
      house.img.setPosition(house.spec.x + dx, baseY);
      house.doorOpen.setPosition(house.spec.x + dx, baseY);
      house.sign.container.setPosition(house.spec.x + dx, house.spec.y - 20);
      house.badge.container.setPosition(house.spec.x + dx, house.spec.y - 51);
      if (house.wobbleMs <= 0) {
        house.img.setPosition(house.spec.x, baseY);
        house.doorOpen.setPosition(house.spec.x, baseY);
        house.sign.container.setPosition(house.spec.x, house.spec.y - 20);
        house.badge.container.setPosition(house.spec.x, house.spec.y - 51);
      }
    }
  }

  private updatePlayerVisuals(): void {
    const bothClose = Math.abs(this.players.left.x - this.players.right.x) < 84 && Math.abs(this.players.left.y - this.players.right.y) < 44;
    for (const side of ['left', 'right'] as const) {
      const p = this.players[side];
      const drawH = HERO_DRAW_H[p.id];
      const hopT = p.hopMs > 0 ? 1 - p.hopMs / KNOCK_HOP_MS : 1;
      const hop = p.hopMs > 0 ? Math.sin(hopT * Math.PI) * 13 : 0;
      const swingT = p.swingMs > 0 ? 1 - p.swingMs / ATTACK_SWING_MS : 1;
      const swing = p.swingMs > 0 ? Math.sin(swingT * Math.PI) : 0;
      const lunge = swing * 15 * p.facing;
      const angle = swing * 15 * p.facing;
      const bob = p.moving ? Math.abs(Math.sin(this.elapsedMs * 0.018)) * 2.5 : 0;
      p.sprite.setPosition(p.x + lunge, p.y - hop - bob);
      p.sprite.setFlipX(p.facing < 0);
      p.sprite.setAngle(angle);
      p.sprite.setDepth(DEPTH_BASE + p.y + 1);
      if (p.hitFlashMs > 0) p.sprite.setTint(0xff6a5a);
      else p.sprite.clearTint();
      p.shadow.setPosition(p.x, p.y + 4);
      p.shadow.setDepth(DEPTH_BASE + p.y - 5);
      p.shadow.setScale(0.95 - hop * 0.012 + swing * 0.06, 0.95 - hop * 0.006 + swing * 0.06);
      p.cue.setPosition(p.x, p.y - 4);
      p.cue.setFlipX(p.facing < 0);
      p.cue.setDepth(DEPTH_BASE + p.y + 2);
      const lift = side === 'right' && bothClose ? 22 : 0;
      p.plate.setPosition(p.x, p.y - drawH - 10 - hop * 0.5 - lift);
    }
  }

  private updateMushroomVisuals(): void {
    const rune = MUSHROOM_DRAW_SIZE / 64;
    this.progressGfx.clear();
    for (const m of this.mushrooms) {
      const active = m.state === 'spawning' || m.state === 'ready' || m.state === 'collecting';
      m.sprite.setVisible(active);
      m.shadow.setVisible(active);
      m.spark.setVisible(active && m.state !== 'spawning');
      if (!active) {
        m.label.setVisible(false);
        continue;
      }
      const bob = Math.sin(this.elapsedMs * 0.004 + m.bobPhase) * 2.2;
      if (m.state === 'spawning') {
        const t = 1 - m.spawnMs / MUSHROOM_SPAWN_MS;
        const ease = 1 - (1 - t) * (1 - t);
        const scale = rune * (0.25 + 0.95 * ease);
        m.sprite.setPosition(m.x, m.y - (1 - t) * 6).setScale(scale).setAngle((1 - t) * -16);
      } else {
        const wobble = m.state === 'collecting' ? Math.sin(this.elapsedMs * 0.02 + m.bobPhase) * 3 : 0;
        m.sprite.setPosition(m.x, m.y - Math.max(0, bob) * 0.6).setScale(rune).setAngle(wobble);
      }
      m.sprite.setDepth(DEPTH_BASE + m.y - 1);
      m.shadow.setPosition(m.x, m.y + 2).setDepth(DEPTH_BASE + m.y - 2);
      m.spark.setPosition(m.x + 15, m.y - 40 + Math.sin(this.elapsedMs * 0.006 + m.bobPhase) * 3).setDepth(DEPTH_BASE + m.y + 0.5);
      m.spark.setAlpha(0.55 + 0.4 * Math.sin(this.elapsedMs * 0.008 + m.bobPhase)).setScale(0.36 + 0.1 * Math.sin(this.elapsedMs * 0.008 + m.bobPhase));

      if (m.state === 'collecting' && m.collectorId) {
        const heroId = m.collectorId;
        const color = Phaser.Display.Color.HexStringToColor(PLAYERS[heroId].color).color;
        const textColor = HERO_TEXT[heroId];
        const p = Math.min(1, Math.max(0, m.progressMs / MUSHROOM_WAIT_MS));
        const cx = m.x;
        const cy = m.y - 20;
        // ring around the mushroom
        this.progressGfx.lineStyle(7, 0x1b140d, 0.8);
        this.progressGfx.beginPath();
        this.progressGfx.arc(cx, cy, 27, 0, Math.PI * 2);
        this.progressGfx.strokePath();
        this.progressGfx.lineStyle(4, 0xffffff, 0.35);
        this.progressGfx.beginPath();
        this.progressGfx.arc(cx, cy, 27, 0, Math.PI * 2);
        this.progressGfx.strokePath();
        if (p > 0) {
          this.progressGfx.lineStyle(5, color, 1);
          this.progressGfx.beginPath();
          this.progressGfx.arc(cx, cy, 27, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * p);
          this.progressGfx.strokePath();
        }
        // blocky progress bar above the mushroom
        const bx = m.x - 25;
        const by = m.y - 70;
        this.progressGfx.fillStyle(0x1b140d, 0.92);
        this.progressGfx.fillRect(bx - 3, by - 3, 56, 16);
        this.progressGfx.fillStyle(0x3a2f28, 1);
        this.progressGfx.fillRect(bx, by, 50, 10);
        if (p > 0) {
          this.progressGfx.fillStyle(color, 1);
          this.progressGfx.fillRect(bx, by, Math.round(50 * p), 10);
          this.progressGfx.fillStyle(0xffffff, 0.28);
          this.progressGfx.fillRect(bx, by, Math.round(50 * p), 3);
        }
        m.label.setVisible(true);
        const text = waitLabel(m.progressMs);
        if (m.label.text !== text) m.label.setText(text);
        m.label.setColor(textColor);
        m.label.setPosition(m.x, m.y - 56).setDepth(WAIT_LABEL_DEPTH);
      } else {
        m.label.setVisible(false);
      }
    }
  }

  private setPromptVisible(side: ControlSide, visible: boolean, x: number, y: number): void {
    const chip = this.promptChips[side];
    chip.container.setVisible(visible);
    if (visible) chip.container.setPosition(x, y);
    this.glows[side].setVisible(false);
  }

  private updatePrompts(): void {
    const housesBySide: Partial<Record<ControlSide, HouseSpec | null>> = {};
    for (const side of ['left', 'right'] as const) {
      const p = this.players[side];
      housesBySide[side] = promptHouse(this.phase, p.knockedHouse, p.x, p.y, this.openedSet());
    }
    const sameHouse = housesBySide.left && housesBySide.right && housesBySide.left.number === housesBySide.right.number;
    for (const side of ['left', 'right'] as const) {
      const house = housesBySide[side] ?? null;
      const chip = this.promptChips[side];
      const glow = this.glows[side];
      if (!house) {
        chip.container.setVisible(false);
        glow.setVisible(false);
        continue;
      }
      let px = house.x;
      if (sameHouse) px += side === 'left' ? -46 : 46;
      let py = house.y - 92 + Math.sin(this.elapsedMs * 0.009) * 3;
      if (this.promptHitsTopChips(px, py, chip.w + 8, chip.h + 8)) py = house.doorY + 32;
      chip.container.setVisible(true).setPosition(px, py);
      const doorHouseDepth = DEPTH_BASE + house.y + HOUSE_BODY.bottom;
      glow
        .setVisible(true)
        .setPosition(house.x, house.y + 48)
        .setDepth(doorHouseDepth + 0.35)
        .setScale(0.9)
        .setAlpha(0.6 + 0.25 * Math.sin(this.elapsedMs * 0.01));
    }
  }

  private promptHitsTopChips(x: number, y: number, w: number, h: number): boolean {
    const rects: { x: number; y: number; w: number; h: number }[] = [
      { x: this.seasonChip.container.x - this.seasonChip.w / 2, y: 28 - 13, w: this.seasonChip.w, h: 26 },
      { x: this.roundChip.container.x - this.roundChip.w / 2, y: 28 - 15, w: this.roundChip.w, h: 30 },
      { x: 1136, y: 16, w: 128, h: 26 },
    ];
    if (this.statusChip.container.visible) {
      rects.push({ x: this.statusChip.container.x - this.statusChip.w / 2, y: 62 - 13, w: this.statusChip.w, h: 26 });
    }
    const left = x - w / 2;
    const top = y - h / 2;
    return rects.some((r) => left < r.x + r.w && left + w > r.x && top < r.y + r.h && top + h > r.y);
  }

  private updateIntroBanner(dt: number): void {
    if (this.phase !== 'intro') {
      if (this.introBanner.alpha > 0) this.introBanner.setAlpha(0);
      return;
    }
    this.introShownMs += dt;
    const inT = Math.min(1, this.introShownMs / 160);
    const outT = Math.min(1, Math.max(0, this.phaseTimeLeftMs / 220));
    const x = inT - 1;
    const back = 1 + 2.70158 * x * x * x + 1.70158 * x * x;
    this.introBanner.setAlpha(inT * outT);
    this.introBanner.setScale(inT >= 1 ? 1 : 0.92 + 0.08 * back);
  }

  private updateChips(): void {
    const roundText = phaseChipText(this.round, this.phase);
    if (roundText !== this.roundChipText) {
      this.roundChipText = roundText;
      this.roundChip.container.setVisible(true);
      this.roundChip.setText(roundText, SEASON_ACCENT[this.cfg.season]);
    }
    // 4-round progress chips
    const pipKey = `${this.round}:${this.phase === 'roundEnd' ? 'done' : 'live'}`;
    if (pipKey !== this.pipKey) {
      this.pipKey = pipKey;
      for (let i = 0; i < this.roundPips.length; i += 1) {
        const n = i + 1;
        const done = n < this.round || (n === this.round && this.phase === 'roundEnd');
        const current = n === this.round && !done;
        const accent = done ? 0x3f8a52 : current ? SEASON_ACCENT[this.cfg.season] : 0x3a2f28;
        const inner = done ? 0x1f4a2c : current ? 0x2a211a : 0x221913;
        const textColor = done ? '#c8f0d0' : current ? '#fff6e0' : '#a8988a';
        this.roundPips[i]!.setText(`R${n}`, accent, inner, textColor);
        this.roundPips[i]!.container.setAlpha(current ? 1 : done ? 0.92 : 0.7);
      }
    }
    // status pill
    let status: string | null = null;
    let accent = 0x3a2a20;
    if (this.phase === 'knock') {
      status = knockStatusText(this.knocks);
      accent = this.knocks.left !== null || this.knocks.right !== null ? 0xd9a020 : 0x3a2a20;
    } else if (this.phase === 'collect') {
      const remaining = remainingMushrooms(this.mushrooms);
      const collecting = this.mushrooms.filter((m) => m.state === 'collecting').length;
      status = collectStatusText(remaining, collecting);
      accent = 0x2f8a5a;
    }
    if (!status) {
      this.statusChip.container.setVisible(false);
    } else {
      this.statusChip.container.setVisible(true);
      if (status !== this.statusText || accent !== this.statusAccent) {
        this.statusText = status;
        this.statusAccent = accent;
        this.statusChip.setText(status, accent, 0x221913, '#fff4d6');
        this.statusChip.container.setPosition(VIEW_W / 2, 62);
      }
    }
  }

  private updateVisuals(dt: number): void {
    this.updateHouses(dt);
    this.updatePlayerVisuals();
    this.updateMushroomVisuals();
    this.updatePrompts();
    this.updateChips();
    this.updateIntroBanner(dt);
  }

  // ---------------------------------------------------------------- main loop

  update(_time: number, delta: number): void {
    if (this.ended) return;
    // Safety net for pauses requested while the scene was still booting (before Phaser marked it PAUSED).
    if (this.hooks.isExternallyPaused()) return;
    // Clamp delta so a hitch or resume can never teleport timers, progress bars or entities.
    const dt = Math.min(Math.max(Number.isFinite(delta) ? delta : 0, 0), MAX_FRAME_MS);
    this.elapsedMs += dt;

    if (this.penaltyFlashMs > 0) {
      this.penaltyFlashMs = Math.max(0, this.penaltyFlashMs - dt);
      this.flashRect.setAlpha(Math.min(0.3, (this.penaltyFlashMs / ATTACK_SWING_MS) * 0.3));
    } else if (this.flashRect.alpha !== 0) {
      this.flashRect.setAlpha(0);
    }

    this.updateWeather(dt);
    this.updateFx(dt);
    this.updatePhase(dt);
    if (this.ended) return;
    this.updatePlayers(dt);
    if (this.ended) return;
    this.updateMushroomSpawns(dt);
    if (this.phase === 'collect') this.updateCollect(dt);
    if (this.ended) return;
    this.updateVisuals(dt);
    this.pushHud();
  }

  // ---------------------------------------------------------------- debug API (dev only)

  debugSnapshot(): MushroomHuntSnapshot {
    const hp = this.hpMap();
    const hud = buildHud(this.phase, this.phaseTimeLeftMs, this.score, this.roster);
    const collectingByHero = new Map<PlayerId, number>();
    for (const m of this.mushrooms) {
      if (m.state === 'collecting' && m.collectorId) collectingByHero.set(m.collectorId, m.id);
    }
    return {
      phase: this.phase,
      round: this.round,
      totalRounds: TOTAL_ROUNDS,
      phaseTimeLeftMs: this.phaseTimeLeftMs,
      resolvedSeason: this.cfg.season,
      leftHero: this.cfg.leftHero,
      rightHero: this.cfg.rightHero,
      sides: getSides(this.roster),
      scores: { ...this.score },
      hp,
      maxHp: hud.maxHp,
      houses: HOUSES.map((h) => {
        const rt = this.houseByNumber.get(h.number);
        return {
          number: h.number,
          col: h.col,
          row: h.row,
          x: h.x,
          y: h.y,
          doorX: h.doorX,
          doorY: h.doorY,
          opened: rt?.opened ?? false,
          knockedBy: rt?.knockedBy ?? null,
          mushrooms: this.mushrooms.filter((m) => m.house === h.number).map((m) => ({ id: m.id, color: m.color })),
        };
      }),
      mushrooms: this.mushrooms.map((m) => ({
        id: m.id,
        house: m.house,
        color: m.color,
        points: m.points,
        x: m.x,
        y: m.y,
        state: m.state,
        progressMs: m.progressMs,
        collectorId: m.collectorId,
      })),
      players: (['left', 'right'] as const).map((side) => {
        const p = this.players[side];
        return {
          id: p.id,
          side: p.side,
          tag: p.tag,
          x: p.x,
          y: p.y,
          score: this.score[p.id] ?? 0,
          knockedHouse: p.knockedHouse,
          knockCount: p.knockCount,
          attackPenalties: p.attackPenalties,
          whiffs: p.whiffs,
          collectingId: collectingByHero.get(p.id) ?? null,
        };
      }),
      lastPenalty: this.lastPenalty ? { ...this.lastPenalty, hitIds: [...this.lastPenalty.hitIds] } : null,
      lastWhiff: this.lastWhiff ? { ...this.lastWhiff } : null,
      lastReason: this.lastReason,
      input: { held: [...this.held], left: sideInput(this.held, 'left'), right: sideInput(this.held, 'right') },
      constants: {
        KNOCK_MS,
        COLLECT_MS,
        MUSHROOM_WAIT_MS,
        INTRO_MS,
        NO_KNOCK_MS,
        ROUND_END_MS,
        TOTAL_ROUNDS,
        GREEN_POINTS,
        RED_POINTS,
        ATTACK_RADIUS,
        MAX_HP,
      },
    };
  }

  private activeSide(hero: PlayerId): ControlSide | null {
    if (hero === this.cfg.leftHero) return 'left';
    if (hero === this.cfg.rightHero) return 'right';
    return null;
  }

  debugPlacePlayer(hero: PlayerId, x: number, y: number): boolean {
    if (this.ended) return false;
    const side = this.activeSide(hero);
    if (!side) return false;
    const p = this.players[side];
    const pos = nudgeToWalkable(x, y, PLAYER_RADIUS);
    p.x = pos.x;
    p.y = pos.y;
    p.moving = false;
    return true;
  }

  /** Records a knock through the real knock path (position-independent; knock phase only). */
  debugKnockHouse(houseNumber: number, byHero?: PlayerId): boolean {
    if (this.ended || this.phase !== 'knock') return false;
    let side: ControlSide | null;
    if (byHero === undefined) side = 'left';
    else side = this.activeSide(byHero);
    if (!side) return false;
    if (!canKnockHouse(this.phase, this.knocks, side, houseNumber, this.openedSet())) return false;
    return this.registerKnock(side, houseNumber);
  }

  /**
   * Real action-key swing for an active hero (same path as pressing F / Num 0): `knock` at a valid closed
   * door, `attack` (penalty) only when an active mushroom is within ATTACK_RADIUS, else a harmless `whiff`.
   * Returns null for an inactive/ended/destroyed hero. Use `placePlayer` first to position the hero.
   */
  debugAttack(hero: PlayerId): MushroomHuntSwingResult | null {
    if (this.ended) return null;
    const side = this.activeSide(hero);
    if (!side) return null;
    return this.performAction(side);
  }

  debugSetPhaseTimeLeft(ms: number): boolean {
    if (this.ended) return false;
    const value = Number.isFinite(ms) ? ms : 0;
    this.phaseTimeLeftMs = Math.min(PHASE_MS[this.phase], Math.max(0, value));
    this.lastTickSec = -1;
    return true;
  }

  /** Collects a spawned mushroom through the real collect path; hero defaults to the collector or the nearest hero. */
  debugCollectMushroom(id: number, hero?: PlayerId): boolean {
    if (this.ended) return false;
    const m = this.mushroomById(id);
    if (!m || (m.state !== 'ready' && m.state !== 'collecting')) return false;
    let side: ControlSide | null = null;
    if (hero !== undefined) {
      side = this.activeSide(hero);
      if (!side) return false;
    } else {
      const collector = m.collectorId;
      if (collector) side = this.activeSide(collector);
      if (!side) side = this.nearestSide(m.x, m.y);
    }
    if (!side) return false;
    this.completeCollect(m, side);
    if (this.phase === 'collect') {
      const reason = collectEndReason(this.mushrooms, this.phaseTimeLeftMs);
      if (reason) this.endCollect(reason);
    }
    return true;
  }

  /** QA helper: sets a ready/collecting mushroom's wait progress (0..1000 ms); 1000 completes the collect. */
  debugSetMushroomProgress(id: number, ms: number): boolean {
    if (this.ended) return false;
    const m = this.mushroomById(id);
    if (!m || m.state === 'spawning' || m.state === 'collected' || m.state === 'gone') return false;
    let side: ControlSide | null = m.collectorId ? this.activeSide(m.collectorId) : null;
    if (!side) side = this.nearestSide(m.x, m.y);
    if (!side) return false;
    const p = this.players[side];
    const value = Math.min(MUSHROOM_WAIT_MS, Math.max(0, Number.isFinite(ms) ? ms : 0));
    m.state = 'collecting';
    m.collectorId = p.id;
    m.progressMs = value;
    if (value >= MUSHROOM_WAIT_MS) {
      this.completeCollect(m, side);
      if (this.phase === 'collect') {
        const reason = collectEndReason(this.mushrooms, this.phaseTimeLeftMs);
        if (reason) this.endCollect(reason);
      }
    }
    return true;
  }

  /**
   * QA helper to skip ahead: knock with no knocks -> NO KNOCKS! beat; knock with knocks or collect -> remaining
   * mushrooms vanish (0 pts) and the round-result beat starts; other phases return false.
   */
  debugForceRoundEnd(): boolean {
    if (this.ended) return false;
    if (this.phase === 'collect') {
      this.endCollect('timeout');
      return true;
    }
    if (this.phase === 'knock') {
      if (knockTimeoutTransition(this.knocks) === 'noKnock') {
        this.enterNoKnock();
        return true;
      }
      let vanished = 0;
      for (const m of this.mushrooms) {
        if (m.state === 'spawning' || m.state === 'ready' || m.state === 'collecting') {
          m.state = 'gone';
          m.progressMs = 0;
          m.collectorId = null;
          vanished += 1;
        }
      }
      if (vanished > 0) this.flashBanner("TIME'S UP!", `${vanished} MUSHROOM${vanished === 1 ? '' : 'S'} GONE · 0 PTS`, 0xff8a4a, ROUND_END_MS + 120);
      this.enterRoundEnd('timeout');
      return true;
    }
    return false;
  }

  private nearestSide(x: number, y: number): ControlSide {
    const dl = Math.hypot(this.players.left.x - x, this.players.left.y - y);
    const dr = Math.hypot(this.players.right.x - x, this.players.right.y - y);
    return dl <= dr ? 'left' : 'right';
  }

  debugGetConfig(): { season: SeasonId; activeHeroes: [PlayerId, PlayerId] } {
    return { season: this.cfg.season, activeHeroes: getActiveHeroes(this.roster) };
  }

  shutdownScene(): void {
    this.detachInput();
    this.held.clear();
    this.pendingActions = [];
    for (const m of this.mushrooms) {
      m.sprite.destroy();
      m.shadow.destroy();
      m.spark.destroy();
      m.label.destroy();
    }
    this.mushrooms = [];
    for (const item of this.fxs) item.obj.destroy();
    this.fxs = [];
    this.weather = [];
    this.butterflies = [];
    this.houseByNumber.clear();
  }
}

/** Blocky rectangle with cut corners, used by chips, banners and slots. */
function blockyRect(g: Phaser.GameObjects.Graphics, x: number, y: number, w: number, h: number, cut: number): void {
  g.fillRect(x + cut, y, w - cut * 2, h);
  g.fillRect(x, y + cut, w, h - cut * 2);
}
