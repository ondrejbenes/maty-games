import Phaser from 'phaser';
import type { ControlSide, HudState, MatchResult, PlayerId, Scores, Winner } from '../../engine/types';
import { PLAYERS, getSides } from '../../engine/config';
import { makeResult } from '../../engine/result';
import {
  HERO_DRAW_H,
  HERO_TEX,
  ROD_TEX_H,
  ROD_TEX_W,
  ROD_TIP_X,
  ROD_TIP_Y,
  STAND_ORIGIN_Y,
  STAND_SOCKET_DX,
  STAND_SOCKET_DY,
  TEX,
  buildTextures,
} from './art';
import type { Sfx } from './sfx';
import {
  AUTO_PICK_MS,
  BITE_MAX_MS,
  BITE_MIN_MS,
  ENDING_MS,
  EVIL_LEAP_MS,
  EVIL_RODS,
  FISHING_LABEL,
  FLOATER_AUTO,
  FLOATER_EVIL,
  FLOATER_GOOD,
  FLOATER_SPLASH,
  GOOD_FISH_POINTS,
  GOOD_RODS,
  HINT_CHIP_TEXT,
  INTRO_BANNER,
  INTRO_MS,
  MAX_HP,
  PIER,
  PICK_PROMPTS,
  PICK_RADIUS,
  PICK_STATUS,
  PLAYER_RADIUS,
  PLAYER_SPEED,
  ROD_COUNT,
  ROD_DEFS,
  SIDE_KEY_CODES,
  SPAWNS,
  SPLASH_AT_MS,
  THROW_ARC_HEIGHT,
  THROW_ARC_MS,
  THROW_START_MS,
  WAITING_CATCH_LABEL,
  acrossPierLanding,
  advanceBite,
  applyGoodCatch,
  bothPicked,
  buildHud,
  canPickRod,
  clamp,
  clampToPier,
  createRodSet,
  decideWinner,
  endingCopy,
  evilCatchStage,
  facingForMove,
  finishReason,
  heroMap,
  heroTag,
  hpForRoster,
  initialScores,
  inWater,
  moveOnPier,
  moveVector,
  nearestAvailableRod,
  pickAutoRod,
  pickTimerText,
  resolveBites,
  rodsLeftText,
  rollBiteMs,
  sideInput,
  sideOfHero,
  throwArcPoint,
  tickPickTimer,
  waitingLabel,
  type CopyInput,
  type DebugRodState,
  type Facing,
  type Phase,
  type PlayerState,
  type RodContent,
  type RodDef,
  type RodSide,
  type RodState,
  type SideInput,
  type WinnerDecision,
} from './rules';

export const SCENE_KEY = 'fishing-rods';

const FONT = '"Press Start 2P", monospace';
/** Longest frame step simulated; larger hitches are dropped instead of teleporting timers. */
const MAX_FRAME_MS = 100;
const TAU = Math.PI * 2;
const WORLD_BASE = 100;
const SHADOW_DEPTH = 4;
const SPARKLE_DEPTH = 6;
const WAVE_DEPTH = 7;
const STAND_GLOW_DEPTH = 96;
const RIPPLE_DEPTH = 1252;
const LINE_DEPTH = 1256;
const BOBBER_DEPTH = 1260;
const THROWN_DEPTH = 1280;
const THROWN_SHADOW_DEPTH = 90;
const FX_DEPTH = 1600;
const NAME_DEPTH = 1800;
const STATUS_DEPTH = 1815;
const FLOAT_DEPTH = 1860;
const PROMPT_DEPTH = 1880;
const CHIP_DEPTH = 2100;
const INTRO_DEPTH = 2300;
const ENDING_DEPTH = 2320;

const ROD_DISPLAY_SCALE = 0.78;
const ROD_PIVOT_X = ROD_TEX_W / 2;
const ROD_PIVOT_Y = 0.9 * ROD_TEX_H;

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

const GAME_CODES = new Set<string>([
  ...SIDE_KEY_CODES.left.up,
  ...SIDE_KEY_CODES.left.down,
  ...SIDE_KEY_CODES.left.left,
  ...SIDE_KEY_CODES.left.right,
  ...SIDE_KEY_CODES.left.action,
  ...SIDE_KEY_CODES.right.up,
  ...SIDE_KEY_CODES.right.down,
  ...SIDE_KEY_CODES.right.left,
  ...SIDE_KEY_CODES.right.right,
  ...SIDE_KEY_CODES.right.action,
]);

export interface FishingRodsConfig {
  leftHero: PlayerId;
  rightHero: PlayerId;
}

export interface FishingRodsHooks {
  updateHud(state: HudState): void;
  finish(result: MatchResult): void;
  isExternallyPaused(): boolean;
  onReady(scene: FishingRodsScene): void;
}

export interface FishingPlayerSnapshot {
  id: PlayerId;
  side: ControlSide;
  tag: 'P1' | 'P2';
  x: number;
  y: number;
  facing: Facing;
  score: number;
  state: PlayerState;
  heldRod: number | null;
  /** Bite countdown while `fishing`; null in every other state. */
  biteLeftMs: number | null;
}

export interface FishingRodSnapshot {
  id: number;
  number: number;
  color: string;
  x: number;
  y: number;
  standX: number;
  standY: number;
  state: DebugRodState;
  content: RodContent;
  claimedBy: PlayerId | null;
}

export interface FishingCatchRecord {
  side: ControlSide;
  hero: PlayerId;
  rodNumber: number;
  content: RodContent;
  points: number;
  atMs: number;
}

export interface FishingOutcomeRecord {
  reasonKind: 'evil' | 'exhausted';
  winner: Winner;
  threwSides: ControlSide[];
  points: { left: number; right: number };
  reason: string;
  atMs: number;
}

export interface FishingRodsSnapshot {
  phase: Phase;
  /** Shared 15 s selection-window countdown while in `pick`; null in every other phase. */
  pickLeftMs: number | null;
  /** 1-based selection round (increments each time both anglers go back to picking). */
  pickRound: number;
  leftHero: PlayerId;
  rightHero: PlayerId;
  sides: Record<ControlSide, PlayerId>;
  heroControls: Record<ControlSide, { move: string; jump: string; attack: string }>;
  scores: Scores;
  hp: Record<PlayerId, number>;
  maxHp: Record<PlayerId, number>;
  players: FishingPlayerSnapshot[];
  rods: FishingRodSnapshot[];
  rodsLeft: number;
  lastCatch: FishingCatchRecord | null;
  lastOutcome: FishingOutcomeRecord | null;
  /** Milliseconds into the current ending beat while `phase === 'ending'` (throw animation clock); else null. */
  endingElapsedMs: number | null;
  winner: Winner | null;
  constants: {
    ROD_COUNT: number;
    EVIL_RODS: number;
    GOOD_RODS: number;
    BITE_MIN_MS: number;
    BITE_MAX_MS: number;
    AUTO_PICK_MS: number;
    GOOD_FISH_POINTS: number;
    PICK_RADIUS: number;
    PLAYER_SPEED: number;
    INTRO_MS: number;
    ENDING_MS: number;
    MAX_HP: number;
  };
  input: { held: string[]; left: SideInput; right: SideInput };
  paused: boolean;
  ended: boolean;
}

// ---------------------------------------------------------------- runtime types

interface ChipRuntime {
  container: Phaser.GameObjects.Container;
  text: Phaser.GameObjects.Text;
  g: Phaser.GameObjects.Graphics;
  accent: number;
  inner: number;
  align: 'left' | 'center' | 'right';
  anchorX: number;
  anchorY: number;
  value: string;
}

interface PlayerRuntime {
  id: PlayerId;
  side: ControlSide;
  tag: 'P1' | 'P2';
  x: number;
  y: number;
  facing: Facing;
  moving: boolean;
  walkPhase: number;
  score: number;
  state: PlayerState;
  heldRod: number | null;
  biteLeftMs: number | null;
  biteCued: boolean;
  throwFromX: number;
  throwFromY: number;
  throwToX: number;
  throwToY: number;
  throwMs: number;
  throwDir: number;
  splashDone: boolean;
  grabCueShown: boolean;
  shadow: Phaser.GameObjects.Image;
  sprite: Phaser.GameObjects.Image;
  rodImg: Phaser.GameObjects.Image;
  plate: Phaser.GameObjects.Container;
}

interface RodRuntime {
  number: number;
  def: RodDef;
  x: number;
  y: number;
  standX: number;
  standY: number;
  state: RodState;
  content: RodContent;
  claimedBy: PlayerId | null;
  standImg: Phaser.GameObjects.Image;
  rodImg: Phaser.GameObjects.Image;
  bobber: Phaser.GameObjects.Image;
  ripple: Phaser.GameObjects.Image;
}

interface Sparkle {
  img: Phaser.GameObjects.Image;
  x: number;
  y: number;
  phase: number;
  speed: number;
  amp: number;
}

interface WaveDash {
  img: Phaser.GameObjects.Image;
  x: number;
  y: number;
  phase: number;
  amp: number;
  drift: number;
}

interface FishShadow {
  img: Phaser.GameObjects.Image;
  x: number;
  baseY: number;
  vx: number;
  minX: number;
  maxX: number;
  phase: number;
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
  stroke?: number;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function blockyRect(g: Phaser.GameObjects.Graphics, x: number, y: number, w: number, h: number, cut: number): void {
  g.fillRect(x + cut, y, w - cut * 2, h);
  g.fillRect(x, y + cut, w, h - cut * 2);
}

function rodTipAt(baseX: number, baseY: number, rotation: number, scale: number): { x: number; y: number } {
  const dx = (ROD_TIP_X - ROD_PIVOT_X) * scale;
  const dy = (ROD_TIP_Y - ROD_PIVOT_Y) * scale;
  const cos = Math.cos(rotation);
  const sin = Math.sin(rotation);
  return { x: baseX + dx * cos - dy * sin, y: baseY + dx * sin + dy * cos };
}

export class FishingRodsScene extends Phaser.Scene {
  private readonly cfg: FishingRodsConfig;
  private readonly hooks: FishingRodsHooks;
  private readonly sfx: Sfx;
  private readonly roster: { leftHero: PlayerId; rightHero: PlayerId };

  // input
  private held = new Set<string>();
  private pendingActions: ControlSide[] = [];
  private inputAttached = false;

  // world
  private players!: Record<ControlSide, PlayerRuntime>;
  private rods: RodRuntime[] = [];
  private sparkles: Sparkle[] = [];
  private waves: WaveDash[] = [];
  private fishShadows: FishShadow[] = [];
  private fxs: FxItem[] = [];

  // graphics objects
  private lineGfx!: Phaser.GameObjects.Graphics;
  private pillGfx!: Phaser.GameObjects.Graphics;
  private promptGfx!: Phaser.GameObjects.Graphics;
  private statusTexts!: Record<ControlSide, Phaser.GameObjects.Text>;
  private promptTexts!: Record<ControlSide, Phaser.GameObjects.Text>;
  private standGlows!: Record<ControlSide, Phaser.GameObjects.Image>;
  private rodsChip!: ChipRuntime;
  private pickChip!: ChipRuntime;
  private scoreChips!: Record<ControlSide, ChipRuntime>;
  private introBanner!: Phaser.GameObjects.Container;
  private endingBanner!: Phaser.GameObjects.Container;
  private endingTitle!: Phaser.GameObjects.Text;
  private endingSub!: Phaser.GameObjects.Text;
  private endingG!: Phaser.GameObjects.Graphics;
  private endingTip!: Phaser.GameObjects.Text;
  private evilFishImgs!: Record<ControlSide, Phaser.GameObjects.Image>;
  private endingBannerDelayMs = 0;
  private endingWinSfxPending = false;

  // state
  private phase: Phase = 'intro';
  private phaseTimeLeftMs = INTRO_MS;
  private phaseElapsedMs = 0;
  private pickLeftMs: number | null = null;
  private pickRound = 0;
  private lastPickSec = -1;
  private pickChipUrgent = false;
  private score: Scores = heroMap(0);
  private lastCatch: FishingCatchRecord | null = null;
  private lastOutcome: FishingOutcomeRecord | null = null;
  private winner: Winner | null = null;
  private finishText = '';
  private endingCopyState: { title: string; sub: string; accent: number } | null = null;
  private elapsedMs = 0;
  private lastFrameDt = 0;
  private introShownMs = 0;
  private ended = false;
  private rodsLeftCached = ROD_COUNT;
  private scoreCached: Record<ControlSide, number> = { left: 0, right: 0 };

  constructor(cfg: FishingRodsConfig, hooks: FishingRodsHooks, sfx: Sfx) {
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
    buildTextures(this);
    this.cameras.main.setBackgroundColor('#1d6ea6');
    this.add.image(0, 0, TEX.bg).setOrigin(0, 0).setDepth(0);

    this.score = initialScores();
    this.lastCatch = null;
    this.lastOutcome = null;
    this.winner = null;
    this.finishText = '';
    this.endingCopyState = null;
    this.ended = false;
    this.elapsedMs = 0;
    this.rodsLeftCached = ROD_COUNT;
    this.scoreCached = { left: 0, right: 0 };
    this.pickLeftMs = null;
    this.pickRound = 0;
    this.lastPickSec = -1;
    this.pickChipUrgent = false;

    this.buildWaterFx();
    this.buildRods();
    this.players = { left: this.makePlayer('left'), right: this.makePlayer('right') };
    this.buildUi();
    this.buildInput();

    this.enterPhase('intro', INTRO_MS);
    this.updateAmbient(0);
    this.updateVisuals();
    this.pushHud();
    this.hooks.onReady(this);
  }

  private buildWaterFx(): void {
    // sparkles twinkling on open water
    let guard = 0;
    while (this.sparkles.length < 34 && guard < 800) {
      guard += 1;
      const x = 24 + Math.random() * (1280 - 48);
      const y = 20 + Math.random() * 676;
      if (!inWater(x, y, 26)) continue;
      const img = this.add.image(x, y, TEX.sparkle).setDepth(SPARKLE_DEPTH).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0);
      this.sparkles.push({
        img,
        x,
        y,
        phase: Math.random() * TAU,
        speed: 0.0024 + Math.random() * 0.0028,
        amp: 0.55 + Math.random() * 0.6,
      });
    }
    // gentle wave dashes drifting back and forth
    guard = 0;
    while (this.waves.length < 20 && guard < 600) {
      guard += 1;
      const x = 30 + Math.random() * (1280 - 60);
      const y = 20 + Math.random() * 684;
      if (!inWater(x, y, 34)) continue;
      const img = this.add.image(x, y, TEX.wave).setDepth(WAVE_DEPTH).setTint(0xcdf6ff).setAlpha(0.24).setScale(0.7 + Math.random() * 0.5);
      this.waves.push({
        img,
        x,
        y,
        phase: Math.random() * TAU,
        amp: 8 + Math.random() * 10,
        drift: 0.7 + Math.random() * 0.8,
      });
    }
    // fish shadows gliding under the surface in the lake strips
    const lanes: { minX: number; maxX: number; y: number; vx: number }[] = [
      { minX: 44, maxX: 270, y: 360, vx: 24 },
      { minX: 56, maxX: 256, y: 652, vx: -19 },
      { minX: 1004, maxX: 1236, y: 354, vx: -22 },
      { minX: 1016, maxX: 1224, y: 650, vx: 21 },
      { minX: 240, maxX: 1040, y: 64, vx: 28 },
    ];
    lanes.forEach((lane, i) => {
      const x = lerp(lane.minX, lane.maxX, (i * 0.37 + 0.2) % 1);
      const img = this.add.image(x, lane.y, TEX.fishShadow).setDepth(SHADOW_DEPTH).setAlpha(0.34).setFlipX(lane.vx < 0);
      this.fishShadows.push({ img, x, baseY: lane.y, vx: lane.vx, minX: lane.minX, maxX: lane.maxX, phase: i * 1.7 });
    });
  }

  private buildRods(): void {
    const set = createRodSet(Math.random);
    this.rods = ROD_DEFS.map((def) => {
      const content = set[def.number - 1]?.content ?? 'good';
      const standImg = this.add
        .image(def.standX, def.standY, TEX.stand(def.number))
        .setOrigin(0.5, STAND_ORIGIN_Y)
        .setDepth(WORLD_BASE + def.standY);
      const rodImg = this.add
        .image(def.standX + STAND_SOCKET_DX, def.standY + STAND_SOCKET_DY, TEX.rod(def.number))
        .setOrigin(0.5, 1)
        .setDepth(WORLD_BASE + def.standY + 0.4);
      const bobber = this.add.image(def.bobberX, def.bobberY, TEX.bobber).setDepth(BOBBER_DEPTH).setVisible(false);
      const ripple = this.add
        .image(def.bobberX, def.bobberY + 4, TEX.ripple)
        .setDepth(RIPPLE_DEPTH)
        .setTint(0xbff4ff)
        .setVisible(false);
      return {
        number: def.number,
        def,
        x: def.standX,
        y: def.standY,
        standX: def.standX,
        standY: def.standY,
        state: 'stand' as RodState,
        content,
        claimedBy: null,
        standImg,
        rodImg,
        bobber,
        ripple,
      };
    });
  }

  private heroTexture(id: PlayerId): string {
    return HERO_TEX[id];
  }

  private makePlayer(side: ControlSide): PlayerRuntime {
    const id = side === 'left' ? this.cfg.leftHero : this.cfg.rightHero;
    const tag = heroTag(side);
    const spawn = { ...SPAWNS[side] };
    const facing: Facing = side === 'left' ? 1 : -1;
    const heroColor = Phaser.Display.Color.HexStringToColor(PLAYERS[id].color).color;

    const shadow = this.add.image(spawn.x, spawn.y + 4, TEX.shadow).setScale(0.82, 0.68).setDepth(WORLD_BASE + spawn.y - 6);
    const sprite = this.add.image(spawn.x, spawn.y, this.heroTexture(id)).setOrigin(0.5, 1);
    sprite.setScale(HERO_DRAW_H / sprite.height);
    sprite.setFlipX(facing < 0);
    sprite.setDepth(WORLD_BASE + spawn.y + 2);

    const rodImg = this.add
      .image(spawn.x, spawn.y - 34, TEX.rod(1))
      .setOrigin(0.5, 0.9)
      .setScale(ROD_DISPLAY_SCALE)
      .setDepth(WORLD_BASE + spawn.y + 4)
      .setVisible(false);

    const plate = this.add.container(spawn.x, spawn.y - HERO_DRAW_H - 12).setDepth(NAME_DEPTH);
    const pg = this.add.graphics();
    const tagText = this.add
      .text(0, 0, tag, { fontFamily: FONT, fontSize: '8px', color: side === 'left' ? '#ffe066' : '#bfe6ff' })
      .setOrigin(0.5);
    const nameText = this.add
      .text(0, 0, PLAYERS[id].name.toUpperCase(), { fontFamily: FONT, fontSize: '8px', color: HERO_TEXT[id] })
      .setOrigin(0.5);
    const tagW = Math.ceil(tagText.width) + 8;
    const nameW = Math.ceil(nameText.width);
    const total = tagW + 4 + nameW + 10;
    const h = 18;
    pg.fillStyle(0x0b1a26, 0.9);
    blockyRect(pg, -total / 2 - 2, -h / 2 - 2, total + 4, h + 4, 5);
    pg.fillStyle(0x123044, 0.95);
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
      facing,
      moving: false,
      walkPhase: 0,
      score: 0,
      state: 'free',
      heldRod: null,
      biteLeftMs: null,
      biteCued: false,
      throwFromX: spawn.x,
      throwFromY: spawn.y,
      throwToX: spawn.x,
      throwToY: spawn.y,
      throwMs: 0,
      throwDir: side === 'left' ? -1 : 1,
      splashDone: false,
      grabCueShown: false,
      shadow,
      sprite,
      rodImg,
      plate,
    };
  }

  private buildUi(): void {
    this.lineGfx = this.add.graphics().setDepth(LINE_DEPTH);
    this.pillGfx = this.add.graphics().setDepth(STATUS_DEPTH - 1);
    this.promptGfx = this.add.graphics().setDepth(PROMPT_DEPTH - 1);
    this.statusTexts = {
      left: this.add.text(0, 0, '', { fontFamily: FONT, fontSize: '8px', color: SIDE_TEXT.left }).setOrigin(0.5).setDepth(STATUS_DEPTH),
      right: this.add.text(0, 0, '', { fontFamily: FONT, fontSize: '8px', color: SIDE_TEXT.right }).setOrigin(0.5).setDepth(STATUS_DEPTH),
    };
    this.promptTexts = {
      left: this.add.text(0, 0, PICK_PROMPTS.left, { fontFamily: FONT, fontSize: '10px', color: '#fff6c8' }).setOrigin(0.5).setDepth(PROMPT_DEPTH),
      right: this.add.text(0, 0, PICK_PROMPTS.right, { fontFamily: FONT, fontSize: '10px', color: '#e8f6ff' }).setOrigin(0.5).setDepth(PROMPT_DEPTH),
    };
    for (const side of ['left', 'right'] as const) {
      this.promptTexts[side].setStroke('#0b1a26', 5).setShadow(2, 2, '#000000', 0, true, true).setVisible(false);
      this.statusTexts[side].setStroke('#0b1a26', 4).setShadow(1, 1, '#000000', 0, true, true).setVisible(false);
    }
    this.standGlows = {
      left: this.add.image(0, 0, TEX.glow).setDepth(STAND_GLOW_DEPTH).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0).setScale(0.5),
      right: this.add.image(0, 0, TEX.glow).setDepth(STAND_GLOW_DEPTH).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0).setScale(0.5),
    };
    // evil fish attackers that leap out of the water, latch on and hurl the angler across the pier
    this.evilFishImgs = {
      left: this.add.image(0, 0, TEX.evilFish).setOrigin(0.5, 1).setDepth(FX_DEPTH + 8).setVisible(false),
      right: this.add.image(0, 0, TEX.evilFish).setOrigin(0.5, 1).setDepth(FX_DEPTH + 8).setVisible(false),
    };

    // top chips: rods left (updates) + rule reminder
    this.rodsChip = this.createChip(rodsLeftText(ROD_COUNT), 20, 26, 0xffa63c, 0x1c130c, '#fff1d6', 'left');
    this.createChip(HINT_CHIP_TEXT, 1280 - 20, 26, 0x35b5d8, 0x0c1a26, '#e8f8ff', 'right');
    // centre chip: shared selection countdown while picking, then the fishing cue
    this.pickChip = this.createChip(pickTimerText(AUTO_PICK_MS), 1280 / 2, 26, 0xffd23f, 0x1c130c, '#fff6c8', 'center');
    this.pickChip.container.setPosition(1280 / 2, 26).setVisible(false);
    // bottom-corner in-canvas scores
    const leftHero = this.players.left.id;
    const rightHero = this.players.right.id;
    this.scoreChips = {
      left: this.createChip(
        this.scoreChipText('left'),
        20,
        694,
        Phaser.Display.Color.HexStringToColor(PLAYERS[leftHero].color).color,
        0x101820,
        HERO_TEXT[leftHero],
        'left',
      ),
      right: this.createChip(
        this.scoreChipText('right'),
        1280 - 20,
        694,
        Phaser.Display.Color.HexStringToColor(PLAYERS[rightHero].color).color,
        0x101820,
        HERO_TEXT[rightHero],
        'right',
      ),
    };

    this.buildIntroBanner();
    this.buildEndingBanner();
  }

  private scoreChipText(side: ControlSide): string {
    const p = this.players[side];
    return `P${side === 'left' ? '1' : '2'} ${PLAYERS[p.id].name.toUpperCase()} · ${p.score} FISH`;
  }

  private createChip(
    text: string,
    x: number,
    y: number,
    accent: number,
    inner: number,
    textColor: string,
    align: 'left' | 'center' | 'right',
  ): ChipRuntime {
    const t = this.add.text(0, 0, text, { fontFamily: FONT, fontSize: '9px', color: textColor }).setOrigin(0.5);
    const g = this.add.graphics();
    const c = this.add.container(x, y, [g, t]).setDepth(CHIP_DEPTH);
    const chip: ChipRuntime = { container: c, text: t, g, accent, inner, align, anchorX: x, anchorY: y, value: text };
    this.layoutChip(chip);
    return chip;
  }

  private layoutChip(chip: ChipRuntime): void {
    const w = Math.ceil(chip.text.width) + 28;
    const h = 28;
    const g = chip.g;
    g.clear();
    g.fillStyle(0x0b1a26, 0.9);
    blockyRect(g, -w / 2 - 3, -h / 2 - 3, w + 6, h + 6, 6);
    g.fillStyle(chip.inner, 0.96);
    blockyRect(g, -w / 2, -h / 2, w, h, 4);
    g.fillStyle(chip.accent, 1);
    blockyRect(g, -w / 2, -h / 2, w, 4, 2);
    blockyRect(g, -w / 2, h / 2 - 4, w, 4, 2);
    g.fillStyle(0xffffff, 0.1);
    blockyRect(g, -w / 2 + 4, -h / 2 + 3, 4, h - 6, 1);
    blockyRect(g, w / 2 - 8, -h / 2 + 3, 4, h - 6, 1);
    const cx = chip.align === 'left' ? chip.anchorX + w / 2 : chip.align === 'right' ? chip.anchorX - w / 2 : chip.anchorX;
    chip.container.setPosition(cx, chip.anchorY);
  }

  private setChip(chip: ChipRuntime, text: string): void {
    if (chip.value === text) return;
    chip.value = text;
    chip.text.setText(text);
    this.layoutChip(chip);
  }

  private buildIntroBanner(): void {
    const accent = 0xff9a3c;
    const banner = this.add.container(1280 / 2, 270).setDepth(INTRO_DEPTH).setAlpha(0);
    const title = this.add.text(0, -120, INTRO_BANNER.title, { fontFamily: FONT, fontSize: '26px', color: '#ffe066' }).setOrigin(0.5);
    title.setShadow(4, 4, '#0b1a26', 0, true, true);
    const rule1 = this.add.text(0, -78, INTRO_BANNER.rule1, { fontFamily: FONT, fontSize: '10px', color: '#fff4d6' }).setOrigin(0.5);
    const rule2 = this.add.text(0, -54, INTRO_BANNER.rule2, { fontFamily: FONT, fontSize: '10px', color: '#8ff0ff' }).setOrigin(0.5);
    const rule3 = this.add.text(0, -26, INTRO_BANNER.rule3, { fontFamily: FONT, fontSize: '11px', color: '#ffe9a0' }).setOrigin(0.5);
    const rule4 = this.add.text(0, 0, INTRO_BANNER.rule4, { fontFamily: FONT, fontSize: '10px', color: '#ffb3a8' }).setOrigin(0.5);
    const rule5 = this.add.text(0, 24, INTRO_BANNER.rule5, { fontFamily: FONT, fontSize: '10px', color: '#c8f7a8' }).setOrigin(0.5);
    const p1 = this.add.text(0, 54, INTRO_BANNER.p1, { fontFamily: FONT, fontSize: '9px', color: '#ffe066' }).setOrigin(0.5);
    const p2 = this.add.text(0, 72, INTRO_BANNER.p2, { fontFamily: FONT, fontSize: '9px', color: '#bfe6ff' }).setOrigin(0.5);
    for (const t of [rule1, rule2, rule3, rule4, rule5, p1, p2]) t.setShadow(2, 2, '#0b1a26', 0, true, true);
    const w = Math.max(680, title.width + 120, rule1.width + 100, rule2.width + 100, rule4.width + 100, p2.width + 100);
    const g = this.add.graphics();
    g.fillStyle(0x061420, 0.42);
    blockyRect(g, -w / 2 + 7, -150, w, 248, 14);
    g.fillStyle(0x0c2030, 0.96);
    blockyRect(g, -w / 2 - 4, -160, w + 8, 266, 14);
    g.fillStyle(accent, 1);
    blockyRect(g, -w / 2, -156, w, 258, 12);
    g.fillStyle(0x123044, 0.97);
    blockyRect(g, -w / 2 + 5, -151, w - 10, 248, 9);
    g.fillStyle(0xffffff, 0.1);
    g.fillRect(-w / 2 + 18, -146, w - 36, 4);
    g.fillStyle(0xffe066, 0.85);
    g.fillRect(-w / 2 + 26, 40, w - 52, 3);
    banner.add([g, title, rule1, rule2, rule3, rule4, rule5, p1, p2]);
    this.introBanner = banner;
  }

  private buildEndingBanner(): void {
    const banner = this.add.container(1280 / 2, 318).setDepth(ENDING_DEPTH).setAlpha(0).setScale(0.9);
    const g = this.add.graphics();
    const title = this.add.text(0, -30, '', { fontFamily: FONT, fontSize: '30px', color: '#ffe066' }).setOrigin(0.5);
    title.setShadow(5, 5, '#0b1a26', 0, true, true);
    const sub = this.add.text(0, 20, '', { fontFamily: FONT, fontSize: '11px', color: '#fff4d6' }).setOrigin(0.5);
    sub.setShadow(2, 2, '#0b1a26', 0, true, true);
    const tip = this.add.text(0, 46, '', { fontFamily: FONT, fontSize: '8px', color: '#bfe6ff' }).setOrigin(0.5);
    tip.setShadow(2, 2, '#0b1a26', 0, true, true);
    banner.add([g, title, sub, tip]);
    this.endingBanner = banner;
    this.endingTitle = title;
    this.endingSub = sub;
    this.endingG = g;
    this.endingTip = tip;
  }

  // ---------------------------------------------------------------- input

  /**
   * Capture-phase window listeners on physical `event.code`: the engine's document-level scroll guard runs
   * later in the bubble phase and would make Phaser's own keyboard plugin ignore Arrow keys.
   * P and Escape are never mapped or prevented here — they stay with the engine's pause toggle.
   * Movement keys are level-held; action keys (F / Num 0) are edge-triggered (keydown, no auto-repeat) and
   * queued in arrival order (left-before-right on a same-frame tie).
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
    if (SIDE_KEY_CODES.left.action.includes(code)) this.pendingActions.push('left');
    else if (SIDE_KEY_CODES.right.action.includes(code)) this.pendingActions.push('right');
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
    this.phaseElapsedMs = 0;
  }

  private hpMap(): Record<PlayerId, number> {
    return hpForRoster(this.roster);
  }

  private pushHud(): void {
    if (this.ended) return;
    this.hooks.updateHud(buildHud(this.score, this.roster));
  }

  private standsRemaining(): number {
    let n = 0;
    for (const rod of this.rods) if (rod.state === 'stand') n += 1;
    return n;
  }

  private availableRods(): number[] {
    const list: number[] = [];
    for (const rod of this.rods) if (rod.state === 'stand') list.push(rod.number);
    return list;
  }

  /** Starts a synchronized selection round: both anglers free, one shared 15 s pick window. */
  private startPick(first: boolean): void {
    this.enterPhase('pick', 0);
    this.pickRound += 1;
    this.pickLeftMs = AUTO_PICK_MS;
    this.lastPickSec = -1;
    this.pendingActions = [];
    for (const side of ['left', 'right'] as const) {
      const p = this.players[side];
      p.state = 'free';
      p.heldRod = null;
      p.biteLeftMs = null;
      p.biteCued = false;
      p.moving = false;
      p.rodImg.setVisible(false);
    }
    if (first) this.sfx.start();
    else this.sfx.pickRound();
  }

  /** Both anglers hold a rod: the pick window closes and both bite timers start together. */
  private startFishing(): void {
    this.enterPhase('fishing', 0);
    this.pickLeftMs = null;
    this.pendingActions = [];
    for (const side of ['left', 'right'] as const) {
      const p = this.players[side];
      if (p.state !== 'picked') continue;
      p.state = 'fishing';
      p.biteLeftMs = rollBiteMs(Math.random);
      p.biteCued = false;
    }
    this.sfx.fishingStart();
  }

  // ---------------------------------------------------------------- rods

  /**
   * Real claim path for a rod during the pick phase: validates (pick phase, free angler, rod still on its
   * stand, within PICK_RADIUS unless `ignoreRange` for debug/auto-pick), snaps the hero to the fishing spot,
   * raises the rod and casts the bobber. No bite timer yet — the angler waits until both have picked.
   */
  private claimRod(side: ControlSide, rodNumber: number, ignoreRange = false): boolean {
    if (this.ended || this.phase !== 'pick') return false;
    const p = this.players[side];
    const rod = this.rods[rodNumber - 1];
    if (!rod) return false;
    const radius = ignoreRange ? Number.POSITIVE_INFINITY : PICK_RADIUS;
    if (!canPickRod(this.phase, p, rod, radius)) return false;

    rod.state = 'held';
    rod.claimedBy = p.id;
    rod.x = rod.def.spotX;
    rod.y = rod.def.spotY;
    p.state = 'picked';
    p.heldRod = rod.number;
    p.biteLeftMs = null;
    p.biteCued = false;
    p.x = rod.def.spotX;
    p.y = rod.def.spotY;
    p.facing = rod.def.side === 'left' ? -1 : 1;
    p.moving = false;

    rod.rodImg.setVisible(false);
    rod.bobber.setPosition(rod.def.bobberX, rod.def.bobberY).setVisible(true).setScale(1);
    rod.ripple.setVisible(true);
    p.rodImg.setTexture(TEX.rod(rod.number)).setVisible(true);

    this.sfx.cast();
    this.fxRipple(rod.def.bobberX, rod.def.bobberY, 0.7, 520, 1.5);
    this.fxText(rod.def.bobberX, rod.def.bobberY - 26, 'PLOP!', '#dff8ff', { size: 8, lifeMs: 520, rise: 16 });
    return true;
  }

  private handleAction(side: ControlSide): boolean {
    if (this.ended || this.phase !== 'pick') return false;
    const p = this.players[side];
    if (p.state !== 'free') return false;
    const rodNumber = nearestAvailableRod(p, this.rods, PICK_RADIUS);
    if (rodNumber === null) return false;
    return this.claimRod(side, rodNumber);
  }

  private rodForPlayer(p: PlayerRuntime): RodRuntime | null {
    if (p.heldRod === null) return null;
    return this.rods[p.heldRod - 1] ?? null;
  }

  private playersPicked(): boolean {
    return bothPicked({ left: this.players.left.state, right: this.players.right.state });
  }

  // ---------------------------------------------------------------- pick phase

  private updatePick(dt: number): void {
    // 1. Shared 15 s selection clock (never resets when the first angler picks).
    const tick = tickPickTimer(this.pickLeftMs, dt);
    this.pickLeftMs = tick.leftMs;
    const left = this.pickLeftMs ?? 0;
    const sec = Math.ceil(left / 1000);
    if (left > 0 && sec !== this.lastPickSec) {
      if (this.lastPickSec >= 0 && sec <= 5) this.sfx.autoPick(sec === 1);
      this.lastPickSec = sec;
    }

    // 2. Free anglers walk on the pier; anglers who already picked stand at their stand and wait.
    for (const side of ['left', 'right'] as const) {
      const p = this.players[side];
      if (p.state !== 'free') {
        p.moving = false;
        continue;
      }
      const input = sideInput(this.held, side);
      const vec = moveVector(input, PLAYER_SPEED);
      if (vec.vx !== 0 || vec.vy !== 0) {
        const step = dt / 1000;
        const pos = moveOnPier(p.x, p.y, vec.vx * step, vec.vy * step, PLAYER_RADIUS);
        p.x = pos.x;
        p.y = pos.y;
        p.facing = facingForMove(p.facing, vec.vx);
        p.moving = true;
        p.walkPhase += dt * 0.02;
      } else {
        p.moving = false;
      }
    }

    // 3. Manual picks (edge-triggered, arrival order; left-before-right on a same-frame tie).
    while (this.pendingActions.length > 0) {
      const side = this.pendingActions.shift()!;
      this.handleAction(side);
    }

    // 4. Timeout: every angler who still has not picked auto-claims a random remaining rod (P1 then P2,
    // so two due auto-picks always land on distinct rods).
    if ((this.pickLeftMs ?? 0) <= 0) {
      for (const side of ['left', 'right'] as const) {
        const p = this.players[side];
        if (p.state !== 'free') continue;
        const pick = pickAutoRod(this.availableRods(), Math.random);
        if (pick === null) continue;
        const beforeX = p.x;
        const beforeY = p.y;
        if (this.claimRod(side, pick, true)) {
          this.fxText(beforeX, beforeY - HERO_DRAW_H - 36, FLOATER_AUTO, SIDE_TEXT[side], { size: 9, lifeMs: 900, rise: 30 });
          this.sfx.autoPick(true);
        }
      }
    }

    // 5. Both anglers hold a rod -> fishing phase with both bite timers starting now.
    if (this.playersPicked()) this.startFishing();
  }

  // ---------------------------------------------------------------- fishing phase

  private updateFishing(dt: number): void {
    for (const side of ['left', 'right'] as const) {
      const p = this.players[side];
      if (p.state !== 'fishing' || p.biteLeftMs === null) continue;
      p.biteLeftMs = advanceBite(p.biteLeftMs, dt);
      if (!p.biteCued && p.biteLeftMs <= 280) {
        p.biteCued = true;
        this.sfx.bite();
        const rod = this.rodForPlayer(p);
        if (rod) this.fxText(rod.def.bobberX, rod.def.bobberY - 34, '!', '#fff3a0', { size: 16, lifeMs: 460, rise: 14 });
      }
    }
    this.resolveDueBites();
  }

  private resolveDueBites(): void {
    if (this.ended || this.phase !== 'fishing') return;
    const due: { side: ControlSide; rod: RodRuntime; content: RodContent }[] = [];
    for (const side of ['left', 'right'] as const) {
      const p = this.players[side];
      if (p.state !== 'fishing' || p.biteLeftMs === null || p.biteLeftMs > 0) continue;
      const rod = this.rodForPlayer(p);
      if (rod && rod.state === 'held') due.push({ side, rod, content: rod.content });
    }
    if (due.length === 0) return;
    const res = resolveBites(due.map((d) => ({ side: d.side, rodNumber: d.rod.number, content: d.content })));

    // Good fish always pay out first (+1 each), even alongside an evil fish in the same batch.
    for (const good of res.good) {
      const p = this.players[good.side];
      const rod = this.rods[good.rodNumber - 1];
      if (!rod) continue;
      this.score = applyGoodCatch(this.score, p.id, good.points);
      p.score = this.score[p.id] ?? 0;
      rod.state = 'good';
      rod.x = p.x;
      rod.y = p.y;
      p.state = 'waiting';
      p.heldRod = null;
      p.biteLeftMs = null;
      p.biteCued = false;
      p.rodImg.setVisible(false);
      rod.bobber.setVisible(false);
      rod.ripple.setVisible(false);
      this.lastCatch = {
        side: good.side,
        hero: p.id,
        rodNumber: rod.number,
        content: 'good',
        points: good.points,
        atMs: this.elapsedMs,
      };
      this.fxGoodCatch(rod, p);
    }

    if (res.evil.length > 0) {
      for (const evil of res.evil) {
        const rod = this.rods[evil.rodNumber - 1];
        if (!rod) continue;
        rod.state = 'evil';
        rod.x = rod.def.bobberX;
        rod.y = rod.def.bobberY;
      }
      // every evil catcher gets their own spiky fish leaping out of the water (both anglers in a draw)
      this.enterEnding(res.evil.map((e) => e.side), false);
      return;
    }

    // No evil fish in this batch. If the other angler's bite is still running, the caught angler waits.
    const anyFishing = this.players.left.state === 'fishing' || this.players.right.state === 'fishing';
    if (anyFishing) return;
    // Both anglers resolved good (or nobody is fishing): all rods used -> points fallback, else pick again.
    if (this.standsRemaining() === 0) {
      this.enterEnding([], true);
      return;
    }
    this.startPick(false);
  }

  private copyInput(): CopyInput {
    return {
      leftName: PLAYERS[this.players.left.id].name,
      rightName: PLAYERS[this.players.right.id].name,
      points: { left: this.players.left.score, right: this.players.right.score },
      leftHero: this.roster.leftHero,
      rightHero: this.roster.rightHero,
    };
  }

  private enterEnding(evilSides: ControlSide[], exhausted: boolean): void {
    if (this.ended) return;
    const points = { left: this.players.left.score, right: this.players.right.score };
    const decision: WinnerDecision = decideWinner({
      evilSides,
      exhausted,
      points,
      leftHero: this.roster.leftHero,
      rightHero: this.roster.rightHero,
    });
    if (!decision.over) return;

    this.enterPhase('ending', ENDING_MS);
    this.winner = decision.winner;
    const copy = this.copyInput();
    this.finishText = finishReason(decision, copy);
    const banner = endingCopy(decision, copy);
    const evil = decision.reasonKind === 'evil';
    this.endingCopyState = {
      title: banner.title,
      sub: banner.sub,
      accent: evil ? 0xff5a4a : 0xffb23c,
    };
    this.paintEndingBanner();
    this.endingBanner.setAlpha(0).setScale(0.9);
    // Evil endings show their banner when the anglers hit the water; exhaustion shows it right away.
    this.endingBannerDelayMs = evil ? SPLASH_AT_MS : 0;
    this.endingWinSfxPending = evil;
    this.lastOutcome = {
      reasonKind: decision.reasonKind === 'exhausted' ? 'exhausted' : 'evil',
      winner: decision.winner ?? 'draw',
      threwSides: [...decision.threwSides],
      points: { ...points },
      reason: this.finishText,
      atMs: this.elapsedMs,
    };

    // Evil catchers get hurled ACROSS the pier into the far-side water; rods still out are retired; the
    // rest are safe. Both evil anglers are thrown at once in opposite directions.
    const throws: { side: ControlSide; rod: RodRuntime | null }[] = [];
    this.pickLeftMs = null;
    this.pendingActions = [];
    for (const side of ['left', 'right'] as const) {
      const p = this.players[side];
      const rod = this.rodForPlayer(p);
      const thrown = decision.threwSides.includes(side);
      p.moving = false;
      if (thrown) {
        p.state = 'thrown';
        p.splashDone = false;
        p.grabCueShown = false;
        p.throwMs = 0;
        p.throwFromX = p.x;
        p.throwFromY = p.y;
        const fromSide: RodSide = rod ? rod.def.side : p.x < PIER.cx ? 'left' : 'right';
        const landing = acrossPierLanding(fromSide, p.y);
        p.throwToX = landing.x;
        p.throwToY = landing.y;
        p.throwDir = landing.x < p.x ? -1 : 1;
        p.heldRod = null;
        p.biteLeftMs = null;
        // the held rod stays visible and tumbles with the hero until the splash
        if (rod) {
          rod.x = rod.def.bobberX;
          rod.y = rod.def.bobberY;
          rod.bobber.setVisible(false);
          rod.ripple.setVisible(false);
        }
        throws.push({ side, rod });
      } else {
        // Survivor, or an angler whose line was still out: the match is over, no more fishing.
        if (rod && rod.state === 'held') {
          rod.state = 'caught';
          rod.x = rod.def.standX;
          rod.y = rod.def.standY;
          rod.bobber.setVisible(false);
          rod.ripple.setVisible(false);
        }
        p.state = 'safe';
        p.heldRod = null;
        p.biteLeftMs = null;
        p.rodImg.setVisible(false);
        this.evilFishImgs[side].setVisible(false);
      }
    }

    if (evil) {
      this.sfx.evil();
      for (const entry of throws) this.startEvilCatch(entry.side, entry.rod);
    } else {
      this.sfx.ending(decision.winner !== 'draw');
    }
  }

  private paintEndingBanner(): void {
    const state = this.endingCopyState;
    if (!state) return;
    const title = this.endingTitle;
    const sub = this.endingSub;
    title.setText(state.title).setColor(state.accent === 0xff5a4a ? '#ffd0c4' : '#ffe066');
    sub.setText(state.sub);
    this.endingTip.setText(state.accent === 0xff5a4a ? 'EVIL FISH! SPLASH! GAME OVER!' : 'ALL RODS USED — POINTS DECIDE!');
    const w = Math.max(560, title.width + 120, sub.width + 110, this.endingTip.width + 110);
    const g = this.endingG;
    g.clear();
    g.fillStyle(0x061420, 0.45);
    blockyRect(g, -w / 2 + 7, -78, w, 150, 14);
    g.fillStyle(0x0c2030, 0.96);
    blockyRect(g, -w / 2 - 4, -86, w + 8, 166, 14);
    g.fillStyle(state.accent, 1);
    blockyRect(g, -w / 2, -82, w, 158, 12);
    g.fillStyle(0x16283a, 0.97);
    blockyRect(g, -w / 2 + 5, -77, w - 10, 148, 9);
    g.fillStyle(0xffffff, 0.12);
    g.fillRect(-w / 2 + 18, -72, w - 36, 4);
    g.fillStyle(state.accent, 0.8);
    g.fillRect(-w / 2 + 26, 38, w - 52, 2);
  }

  private updateEnding(_dt: number): void {
    const e = this.phaseElapsedMs;
    if (this.endingWinSfxPending && e >= SPLASH_AT_MS) {
      this.endingWinSfxPending = false;
      this.sfx.ending(this.winner !== 'draw');
    }
    for (const side of ['left', 'right'] as const) {
      const p = this.players[side];
      if (p.state !== 'thrown') {
        this.evilFishImgs[side].setVisible(false);
        continue;
      }
      if (!p.grabCueShown && e >= EVIL_LEAP_MS) {
        p.grabCueShown = true;
        this.sfx.chomp();
        this.fxText(p.throwFromX, p.throwFromY - HERO_DRAW_H - 42, 'GOTCHA!', '#ffb3a8', { size: 11, lifeMs: 420, rise: 14, stroke: 5 });
      }
      if (e >= THROW_START_MS) {
        const k = clamp((e - THROW_START_MS) / THROW_ARC_MS, 0, 1);
        const pt = throwArcPoint(p.throwFromX, p.throwFromY, p.throwToX, p.throwToY, k, THROW_ARC_HEIGHT);
        p.x = pt.x;
        p.y = pt.y;
        if (!p.splashDone && e >= SPLASH_AT_MS) {
          p.splashDone = true;
          p.x = p.throwToX;
          p.y = p.throwToY;
          this.fxSplash(p.throwToX, p.throwToY, true);
          this.sfx.splash();
        }
      }
      this.updateEvilFish(side, p, e);
    }
  }

  private finishMatch(): void {
    if (this.ended) return;
    this.ended = true;
    this.phase = 'finished';
    const hp = this.hpMap();
    const maxHp = { ...hp };
    this.hooks.finish(makeResult(this.score, hp, maxHp, this.roster, this.finishText || undefined, this.winner ?? undefined));
  }

  private updatePhase(dt: number): void {
    if (this.phase !== 'intro' && this.phase !== 'ending') return;
    this.phaseTimeLeftMs = Math.max(0, this.phaseTimeLeftMs - dt);
    this.phaseElapsedMs += dt;
    if (this.phaseTimeLeftMs > 0) return;
    if (this.phase === 'intro') this.startPick(true);
    else if (this.phase === 'ending') this.finishMatch();
  }

  // ---------------------------------------------------------------- fx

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
      .setStroke('#0b1a26', opts.stroke ?? Math.max(4, Math.round(size / 3)))
      .setShadow(2, 2, '#000000', 0, true, true);
    this.addFx(t, lifeMs, (item, k) => {
      item.obj.setPosition(x, y - rise * k);
      item.obj.setAlpha(k < 0.68 ? 1 : Math.max(0, 1 - (k - 0.68) / 0.32));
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
        .setBlendMode(tex === TEX.sparkle ? Phaser.BlendModes.ADD : Phaser.BlendModes.NORMAL);
      const life = lifeMs * (0.75 + Math.random() * 0.4);
      this.addFx(img, life, (item, k, step) => {
        item.obj.x += vx * (step / 1000);
        item.obj.y += vy * (step / 1000);
        item.obj.setAlpha(Math.max(0, 1 - k));
        item.obj.setScale(size * (0.7 + 0.5 * k));
        item.obj.rotation += 0.004 * step;
      });
    }
  }

  private fxRipple(x: number, y: number, startScale: number, lifeMs: number, endScale: number, tint = 0xd6f6ff): void {
    const img = this.add
      .image(x, y + 4, TEX.ripple)
      .setDepth(RIPPLE_DEPTH - 1)
      .setTint(tint)
      .setScale(startScale)
      .setAlpha(0.85);
    this.addFx(img, lifeMs, (item, k) => {
      item.obj.setScale(lerp(startScale, endScale, k));
      item.obj.setAlpha(Math.max(0, 0.85 * (1 - k)));
    });
  }

  private fxSplash(x: number, y: number, big: boolean): void {
    // crown splash rises and settles
    const crown = this.add.image(x, y + 2, TEX.splash).setOrigin(0.5, 0.86).setDepth(FX_DEPTH + 3).setScale(big ? 0.35 : 0.25);
    this.addFx(crown, big ? 720 : 520, (item, k) => {
      const grow = k < 0.25 ? lerp(0.3, 1.12, k / 0.25) : lerp(1.12, 1.3, (k - 0.25) / 0.75);
      item.obj.setScale((big ? 1.05 : 0.7) * grow);
      item.obj.setAlpha(k < 0.55 ? 1 : Math.max(0, 1 - (k - 0.55) / 0.45));
    });
    this.fxRipple(x, y, 0.7, 820, 3.4);
    this.fxRipple(x, y, 0.5, 1000, 2.6, 0xbff4ff);
    const drops = big ? 10 : 5;
    for (let i = 0; i < drops; i += 1) {
      const ang = -Math.PI / 2 + (Math.random() - 0.5) * 2.2;
      const sp = (big ? 175 : 110) * (0.6 + Math.random() * 0.7);
      const vx = Math.cos(ang) * sp;
      const vy = Math.sin(ang) * sp;
      const img = this.add
        .image(x + (Math.random() - 0.5) * 24, y - 6, TEX.drop)
        .setDepth(FX_DEPTH + 4)
        .setScale(big ? 1.15 : 0.8)
        .setBlendMode(Phaser.BlendModes.ADD);
      this.addFx(img, 640 + Math.random() * 180, (item, k, step) => {
        const tSec = (item.ageMs / 1000) * 1;
        item.obj.x += (vx * step) / 1000;
        item.obj.y += ((vy + 520 * tSec) * step) / 1000;
        item.obj.setAlpha(Math.max(0, 1 - k));
      });
    }
    this.fxBurst(x, y - 10, TEX.sparkle, [0xdff8ff, 0xffffff, 0x9fe6fb], big ? 8 : 4, 120, 520, 0.6);
    if (big) this.fxText(x, y - 92, FLOATER_SPLASH, '#fff3a0', { size: 18, lifeMs: 1300, rise: 34, stroke: 6 });
  }

  /** Good fish leaps out of the water, flies to the angler and bursts into sparkles. */
  private fxGoodCatch(rod: RodRuntime, p: PlayerRuntime): void {
    const variant = rod.number % 3;
    const startX = rod.def.bobberX;
    const startY = rod.def.bobberY - 4;
    const endX = p.x + p.facing * 22;
    const endY = p.y - 70;
    const fish = this.add.image(startX, startY, TEX.goodFish(variant)).setDepth(FX_DEPTH + 5).setScale(0.35).setAlpha(0);
    this.addFx(fish, 760, (item, k) => {
      const arc = Math.sin(k * Math.PI) * 66;
      item.obj.setPosition(lerp(startX, endX, k), lerp(startY, endY, k) - arc + 40 * k);
      item.obj.setRotation(Math.sin(k * Math.PI * 2.2) * 0.35);
      item.obj.setScale(k < 0.2 ? lerp(0.35, 1.1, k / 0.2) : k > 0.82 ? lerp(1.1, 0.4, (k - 0.82) / 0.18) : 1.1);
      item.obj.setAlpha(k < 0.1 ? k / 0.1 : k > 0.86 ? Math.max(0, 1 - (k - 0.86) / 0.14) : 1);
      item.obj.setFlipX(p.facing < 0);
    });
    this.fxRipple(startX, startY, 0.5, 620, 1.9);
    this.fxBurst(startX, startY - 8, TEX.drop, [0xbff2ff, 0xffffff], 6, 110, 420, 0.8);
    this.fxBurst(endX, endY, TEX.sparkle, [0xfff3a0, 0x8ff0ff, 0xffffff], 9, 150, 520, 0.8);
    this.fxBurst(endX, endY, TEX.puff, [0xffffff, 0xffe9a0], 4, 70, 420, 0.55);
    // floater starts above the status pill so the two never overlap
    this.fxText(endX, p.y - HERO_DRAW_H - 78, FLOATER_GOOD, '#fff3a0', { size: 20, lifeMs: 1050, rise: 42, stroke: 6 });
    this.sfx.good();
  }

  /** Evil fish bursts out of the water at the bobber and starts its leap toward the angler. */
  private startEvilCatch(side: ControlSide, rod: RodRuntime | null): void {
    const p = this.players[side];
    const bx = rod ? rod.def.bobberX : p.throwFromX + (side === 'left' ? -92 : 92);
    const by = rod ? rod.def.bobberY : p.throwFromY + 44;
    const fish = this.evilFishImgs[side];
    fish.setVisible(true).setPosition(bx, by - 6).setScale(0.3).setRotation(0).setAlpha(1);
    // burst ring + droplets where it leaves the lake
    this.fxRipple(bx, by, 0.55, 640, 2.3);
    this.fxRipple(bx, by, 0.35, 900, 1.7, 0xbff4ff);
    this.fxBurst(bx, by - 8, TEX.drop, [0xbff2ff, 0xffffff, 0x9fe6fb], 8, 135, 480, 0.85);
    this.fxText(bx, by - 86, FLOATER_EVIL, '#ffb3a8', { size: 13, lifeMs: 820, rise: 18, stroke: 5 });
    this.sfx.leap();
  }

  /**
   * Drives the attacker fish through the ending beat: leap out of the water -> latch onto the angler ->
   * fling them across the pier -> return to the bobber -> gloat -> sink out of sight.
   */
  private updateEvilFish(side: ControlSide, p: PlayerRuntime, e: number): void {
    const fish = this.evilFishImgs[side];
    const rod = this.rods.find((r) => r.state === 'evil' && r.claimedBy === p.id) ?? null;
    const bx = rod ? rod.def.bobberX : p.throwFromX + (side === 'left' ? -92 : 92);
    const by = rod ? rod.def.bobberY : p.throwFromY + 44;
    const grabX = p.throwFromX;
    const grabY = p.throwFromY - 56;
    const { stage, k } = evilCatchStage(e);
    if (stage === 'leap') {
      // arc from the bobber to the angler's chest, spinning once with a splash trail
      const dir = grabX < bx ? -1 : 1;
      const x = lerp(bx, grabX, k);
      const y = lerp(by - 6, grabY, k) - Math.sin(k * Math.PI) * 78;
      const scale = k < 0.55 ? lerp(0.3, 1.32, k / 0.55) : lerp(1.32, 1.18, (k - 0.55) / 0.45);
      fish.setVisible(true).setAlpha(1).setPosition(x, y).setScale(scale).setRotation(Math.sin(k * Math.PI) * 1.5 * dir);
    } else if (stage === 'grab') {
      // latched on: shakes the angler while winding up for the throw
      fish.setVisible(true).setAlpha(1);
      fish.setPosition(grabX + Math.sin(e * 0.085) * 3.5, grabY + Math.sin(e * 0.07) * 2);
      fish.setScale(1.22 + 0.05 * Math.sin(e * 0.05)).setRotation(Math.sin(e * 0.06) * 0.28);
    } else if (stage === 'throw') {
      if (k < 0.3) {
        // wind-up spin at the angler while the hero is launched
        fish.setVisible(true).setAlpha(1);
        fish.setPosition(grabX + Math.sin(k * 60) * 2, grabY);
        fish.setScale(1.2).setRotation(Math.sin(k * 2.6 * TAU) * 0.38);
      } else {
        // lets go and springs back into the lake beside the stand
        const kk = (k - 0.3) / 0.7;
        const dir = bx < grabX ? -1 : 1;
        fish.setPosition(lerp(grabX, bx, kk), lerp(grabY, by - 6, kk) - Math.sin(kk * Math.PI) * 62);
        fish.setScale(lerp(1.2, 0.86, kk)).setRotation(Math.sin(kk * Math.PI) * 1.7 * dir).setAlpha(1);
      }
    } else {
      // gloat: bobs up at the bobber, then sinks out of sight
      const gt = e - SPLASH_AT_MS;
      if (gt < 430) {
        const gk = gt / 430;
        fish.setVisible(true);
        fish.setPosition(bx, by - 6 - Math.abs(Math.sin(gk * Math.PI * 2)) * 14);
        fish.setRotation(Math.sin(gk * 11) * 0.16 * (1 - gk));
        fish.setScale(0.9 - 0.22 * gk);
        fish.setAlpha(gk < 0.72 ? 1 : Math.max(0, 1 - (gk - 0.72) / 0.28));
      } else {
        fish.setVisible(false);
      }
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

  // ---------------------------------------------------------------- ambient & visuals

  private updateAmbient(dt: number): void {
    const t = this.elapsedMs;
    const sec = dt / 1000;
    for (const s of this.sparkles) {
      const wave = Math.sin(t * s.speed + s.phase);
      const a = Math.max(0, wave);
      s.img.setPosition(s.x + Math.sin(t * 0.0009 + s.phase) * 3, s.y + Math.cos(t * 0.0011 + s.phase) * 2);
      s.img.setAlpha(a * a * 0.85);
      s.img.setScale(s.amp * (0.7 + 0.5 * a));
      s.img.setRotation(t * 0.0004 + s.phase);
    }
    for (const w of this.waves) {
      w.img.setPosition(w.x + Math.sin(t * 0.0008 * w.drift + w.phase) * w.amp, w.y + Math.sin(t * 0.0013 + w.phase) * 2.5);
      w.img.setAlpha(0.16 + 0.14 * (0.5 + 0.5 * Math.sin(t * 0.0011 * w.drift + w.phase * 1.3)));
    }
    for (const f of this.fishShadows) {
      f.x += f.vx * sec;
      if (f.x > f.maxX) f.x = f.minX;
      if (f.x < f.minX) f.x = f.maxX;
      f.img.setPosition(f.x, f.baseY + Math.sin(t * 0.0016 + f.phase) * 3);
      f.img.setFlipX(f.vx < 0);
      f.img.setAlpha(0.28 + 0.08 * Math.sin(t * 0.002 + f.phase));
    }
  }

  private updateVisuals(): void {
    this.updateRodVisuals();
    this.updatePlayerVisuals();
    this.updateOverlays();
  }

  private updateRodVisuals(): void {
    const t = this.elapsedMs;
    for (const rod of this.rods) {
      rod.rodImg.setVisible(rod.state === 'stand');
      const held = rod.state === 'held' && (this.phase === 'pick' || this.phase === 'fishing');
      rod.bobber.setVisible(held);
      rod.ripple.setVisible(held);
      if (!held) continue;
      const holder = rod.claimedBy === this.players.left.id ? this.players.left : this.players.right;
      const fishing = holder.state === 'fishing' && holder.biteLeftMs !== null;
      const dipT = fishing && holder.biteLeftMs !== null ? 1 - clamp(holder.biteLeftMs / 280, 0, 1) : 0;
      const nibble = fishing && holder.biteLeftMs !== null && holder.biteLeftMs > 0 ? Math.sin(t * 0.012 + rod.number) * 1.6 : 0;
      const y =
        rod.def.bobberY +
        Math.sin(t * 0.0042 + rod.number * 1.1) * 2.6 +
        nibble -
        dipT * 5 +
        (holder.biteCued ? Math.sin(t * 0.05) * 1.8 * (1 - dipT * 0.4) : 0);
      rod.bobber.setPosition(rod.def.bobberX + Math.sin(t * 0.002 + rod.number) * 1.4, y);
      rod.bobber.setScale(1 - dipT * 0.12, 1 + dipT * 0.05);
      // pulsing ripple ring around the float
      const cyc = ((t + rod.number * 173) % 1150) / 1150;
      rod.ripple.setPosition(rod.def.bobberX, rod.def.bobberY + 7);
      rod.ripple.setScale(0.45 + cyc * 0.75, 0.45 + cyc * 0.75);
      rod.ripple.setAlpha((1 - cyc) * 0.55);
    }
  }

  private updatePlayerVisuals(): void {
    const t = this.elapsedMs;
    this.lineGfx.clear();
    for (const side of ['left', 'right'] as const) {
      const p = this.players[side];
      const depthY = WORLD_BASE + p.y;
      if (p.state === 'thrown') {
        p.plate.setVisible(false);
        const e = this.phaseElapsedMs;
        if (p.splashDone) {
          p.shadow.setVisible(false);
          p.rodImg.setVisible(false);
          p.sprite.setVisible(false);
          continue;
        }
        const baseScale = HERO_DRAW_H / p.sprite.height;
        if (e < THROW_START_MS) {
          // latched on: the angler shakes and strains at the stand while the fish winds up
          const shakeX = Math.sin(e * 0.1) * 3.6;
          const wob = Math.sin(e * 0.075) * 0.07;
          p.shadow.setVisible(true).setDepth(depthY - 6).setPosition(p.x, p.y + 4).setScale(0.82, 0.68).setAlpha(1);
          p.sprite
            .setVisible(true)
            .setOrigin(0.5, 1)
            .setPosition(p.x + shakeX, p.y)
            .setRotation(wob)
            .setScale(baseScale)
            .setFlipX(p.facing < 0)
            .setDepth(depthY + 2)
            .setAlpha(1);
          p.rodImg
            .setVisible(true)
            .setPosition(p.x + shakeX + p.facing * 9, p.y - 32)
            .setRotation(p.facing * 0.52 + wob)
            .setDepth(depthY + 4)
            .setScale(ROD_DISPLAY_SCALE);
          continue;
        }
        // hurled across the pier: long tumbling arc, shadow sweeping over the planks, rod flying along
        const k = clamp((e - THROW_START_MS) / THROW_ARC_MS, 0, 1);
        const pt = throwArcPoint(p.throwFromX, p.throwFromY, p.throwToX, p.throwToY, k, THROW_ARC_HEIGHT);
        const cx = pt.x;
        const cy = pt.y - pt.lift - 44;
        const rot = k * 5.6 * p.throwDir;
        const liftK = pt.lift / THROW_ARC_HEIGHT;
        p.shadow
          .setVisible(true)
          .setDepth(THROWN_SHADOW_DEPTH)
          .setPosition(pt.x, pt.y + 2)
          .setScale(0.9 * (1 - 0.35 * liftK), 0.72 * (1 - 0.35 * liftK))
          .setAlpha(0.55 * (1 - 0.4 * k));
        p.sprite
          .setVisible(true)
          .setOrigin(0.5, 0.5)
          .setPosition(cx, cy)
          .setRotation(rot)
          .setScale(baseScale)
          .setFlipX(p.facing < 0)
          .setDepth(THROWN_DEPTH)
          .setAlpha(1);
        const lx = p.facing * 10;
        const ly = 16;
        const rx = cx + lx * Math.cos(rot) - ly * Math.sin(rot);
        const ry = cy + lx * Math.sin(rot) + ly * Math.cos(rot);
        p.rodImg
          .setVisible(true)
          .setPosition(rx, ry)
          .setRotation(rot + p.facing * 0.52)
          .setDepth(THROWN_DEPTH + 1)
          .setScale(ROD_DISPLAY_SCALE);
        continue;
      }
      const bob = p.moving ? -Math.abs(Math.sin(p.walkPhase)) * 3.2 : -Math.sin(t * 0.004 + (side === 'left' ? 0 : 1.7)) * 1.2;
      p.shadow.setVisible(true).setPosition(p.x, p.y + 4).setDepth(depthY - 6);
      p.sprite.setVisible(true).setOrigin(0.5, 1).setPosition(p.x, p.y + bob).setFlipX(p.facing < 0).setRotation(0).setDepth(depthY + 2).setAlpha(1);
      p.sprite.setScale(HERO_DRAW_H / p.sprite.height);
      p.plate.setVisible(true).setPosition(p.x, p.y - HERO_DRAW_H - 12);

      const rod = this.rodForPlayer(p);
      const holding = (p.state === 'picked' || p.state === 'fishing') && rod !== null && rod.state === 'held' && (this.phase === 'pick' || this.phase === 'fishing');
      const fishing = holding;
      p.rodImg.setVisible(fishing);
      if (fishing && rod) {
        const sway = Math.sin(t * 0.006 + rod.number) * 1.2;
        const rx = p.x + p.facing * 9;
        const ry = p.y - 32 + bob;
        const rot = p.facing * 0.52 + sway * 0.02;
        p.rodImg.setPosition(rx, ry).setRotation(rot).setDepth(depthY + 4).setScale(ROD_DISPLAY_SCALE);
        const tip = rodTipAt(rx, ry, rot, ROD_DISPLAY_SCALE);
        const bx = rod.bobber.x;
        const by = rod.bobber.y;
        const mx = (tip.x + bx) / 2;
        const my = (tip.y + by) / 2 + 7;
        this.lineGfx.lineStyle(3, 0x0b1a26, 0.5);
        this.drawLine(tip.x, tip.y, mx, my, bx, by);
        this.lineGfx.lineStyle(2, 0xf6fbff, 0.95);
        this.drawLine(tip.x, tip.y, mx, my, bx, by);
        // tiny glint where the line meets the float
        this.lineGfx.fillStyle(0xffffff, 0.9);
        this.lineGfx.fillRect(Math.round(bx - 2), Math.round(by - 16), 4, 4);
      }
    }
  }

  private drawLine(ax: number, ay: number, cx: number, cy: number, bx: number, by: number): void {
    const g = this.lineGfx;
    g.beginPath();
    g.moveTo(ax, ay);
    const steps = 8;
    for (let i = 1; i <= steps; i += 1) {
      const t = i / steps;
      const x = (1 - t) * (1 - t) * ax + 2 * (1 - t) * t * cx + t * t * bx;
      const y = (1 - t) * (1 - t) * ay + 2 * (1 - t) * t * cy + t * t * by;
      g.lineTo(x, y);
    }
    g.strokePath();
  }

  private updatePickChip(): void {
    const chip = this.pickChip;
    if (this.phase === 'pick' && this.pickLeftMs !== null) {
      chip.container.setVisible(true);
      const urgent = this.pickLeftMs <= 5000;
      if (urgent !== this.pickChipUrgent) {
        this.pickChipUrgent = urgent;
        chip.accent = urgent ? 0xff5a4a : 0xffd23f;
        chip.text.setColor(urgent ? '#ffd9d0' : '#fff6c8');
        chip.value = '';
      }
      this.setChip(chip, pickTimerText(this.pickLeftMs));
    } else if (this.phase === 'fishing') {
      chip.container.setVisible(true);
      if (this.pickChipUrgent) {
        this.pickChipUrgent = false;
        chip.accent = 0x35b5d8;
        chip.text.setColor('#e8f8ff');
        chip.value = '';
      }
      this.setChip(chip, 'FISHING…');
    } else {
      chip.container.setVisible(false);
    }
  }

  private updateOverlays(): void {
    const t = this.elapsedMs;
    // ---- hero status pills + pick prompts + stand highlights
    this.pillGfx.clear();
    this.promptGfx.clear();
    const showStatus = this.phase === 'pick' || this.phase === 'fishing';
    const canPick = this.phase === 'pick';
    for (const side of ['left', 'right'] as const) {
      const p = this.players[side];
      const status = this.statusTexts[side];
      const prompt = this.promptTexts[side];
      const glow = this.standGlows[side];
      // status text: shared pick clock lives in the top-centre chip; each angler shows their own cue
      let label = '';
      if (showStatus && p.state === 'free') {
        label = PICK_STATUS;
      } else if (showStatus && p.state === 'picked') {
        label = waitingLabel(side);
      } else if (showStatus && p.state === 'fishing') {
        const dots = 1 + (Math.floor(t / 320) % 3);
        label = `${FISHING_LABEL}${'.'.repeat(dots)}`;
      } else if (showStatus && p.state === 'waiting') {
        label = WAITING_CATCH_LABEL;
      }
      if (label && status.text !== label) status.setText(label);
      status.setVisible(label !== '');
      if (label) {
        const px = Math.round(p.x);
        // pill sits just above the nameplate so it never collides with an angler at the next stand down
        const py = clamp(Math.round(p.y - HERO_DRAW_H - 34), 58, 700);
        status.setPosition(px, py);
        const w = Math.ceil(status.width) + 16;
        const h = 19;
        this.pillGfx.fillStyle(0x0b1a26, 0.86);
        blockyRect(this.pillGfx, px - w / 2 - 2, py - h / 2 - 2, w + 4, h + 4, 5);
        this.pillGfx.fillStyle(0x14344a, 0.96);
        blockyRect(this.pillGfx, px - w / 2, py - h / 2, w, h, 4);
        this.pillGfx.fillStyle(SIDE_HEX[side], 0.95);
        blockyRect(this.pillGfx, px - w / 2, py - h / 2, 4, h, 2);
        blockyRect(this.pillGfx, px + w / 2 - 4, py - h / 2, 4, h, 2);
      }

      // nearest available stand prompt (free anglers only, during the pick phase)
      let target: RodRuntime | null = null;
      if (canPick && p.state === 'free') {
        const num = nearestAvailableRod(p, this.rods, PICK_RADIUS);
        if (num !== null) target = this.rods[num - 1] ?? null;
      }
      prompt.setVisible(target !== null);
      if (target) {
        const pulse = 0.5 + 0.5 * Math.sin(t * 0.008);
        glow.setPosition(target.standX, target.standY - 10).setTint(SIDE_HEX[side]).setAlpha(0.34 + 0.22 * pulse).setScale(0.62 + 0.06 * pulse);
        const tx = target.standX;
        const ty = target.standY - 150 - pulse * 3;
        prompt.setPosition(tx, ty);
        const w = Math.ceil(prompt.width) + 22;
        const h = 26;
        this.promptGfx.fillStyle(0x0b1a26, 0.92);
        blockyRect(this.promptGfx, tx - w / 2 - 3, ty - h / 2 - 3, w + 6, h + 6, 7);
        this.promptGfx.fillStyle(0x14344a, 0.98);
        blockyRect(this.promptGfx, tx - w / 2, ty - h / 2, w, h, 5);
        this.promptGfx.fillStyle(SIDE_HEX[side], 1);
        blockyRect(this.promptGfx, tx - w / 2, ty - h / 2, w, 3, 1);
        blockyRect(this.promptGfx, tx - w / 2, ty + h / 2 - 3, w, 3, 1);
        blockyRect(this.promptGfx, tx - w / 2, ty - h / 2, 3, h, 1);
        blockyRect(this.promptGfx, tx + w / 2 - 3, ty - h / 2, 3, h, 1);
        // small pointer triangle under the pill
        this.promptGfx.fillStyle(SIDE_HEX[side], 0.95);
        this.promptGfx.fillRect(Math.round(tx - 4), Math.round(ty + h / 2 + 4), 8, 3);
        this.promptGfx.fillRect(Math.round(tx - 2), Math.round(ty + h / 2 + 7), 4, 3);
      } else {
        glow.setAlpha(0);
      }
    }

    // ---- chips
    this.updatePickChip();
    const leftN = this.standsRemaining();
    if (leftN !== this.rodsLeftCached) {
      this.rodsLeftCached = leftN;
      this.setChip(this.rodsChip, rodsLeftText(leftN));
    }
    for (const side of ['left', 'right'] as const) {
      const p = this.players[side];
      if (p.score !== this.scoreCached[side]) {
        this.scoreCached[side] = p.score;
        this.setChip(this.scoreChips[side], this.scoreChipText(side));
      }
    }

    // ---- intro banner in/out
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

    // ---- ending banner: pops in when the splash lands (evil) or right away (all rods used)
    if (this.phase === 'ending') {
      const local = this.phaseElapsedMs - this.endingBannerDelayMs;
      if (local >= 0) {
        const inT = Math.min(1, local / 160);
        const outT = Math.min(1, Math.max(0, this.phaseTimeLeftMs / 140));
        const x = inT - 1;
        const back = 1 + 2.70158 * x * x * x + 1.70158 * x * x;
        this.endingBanner.setAlpha(inT * outT).setScale(inT >= 1 ? 1 : 0.9 + 0.1 * back);
      } else {
        this.endingBanner.setAlpha(0);
      }
    } else if (this.endingBanner.alpha > 0) {
      this.endingBanner.setAlpha(0);
    }
  }

  // ---------------------------------------------------------------- main loop

  update(_time: number, delta: number): void {
    if (this.ended) return;
    // Safety net for pauses requested while the scene was still booting.
    if (this.hooks.isExternallyPaused()) return;
    // Clamp delta so a hitch or resume can never teleport timers or entities.
    const dt = Math.min(Math.max(Number.isFinite(delta) ? delta : 0, 0), MAX_FRAME_MS);
    this.lastFrameDt = dt;
    this.elapsedMs += dt;

    this.updateAmbient(dt);
    this.updateFx(dt);
    this.updatePhase(dt);
    if (this.ended) {
      this.updateVisuals();
      return;
    }
    if (this.phase === 'pick') {
      this.updatePick(dt);
      if (this.ended) return;
    } else if (this.phase === 'fishing') {
      this.updateFishing(dt);
      if (this.ended) return;
    } else if (this.phase === 'ending') {
      this.updateEnding(dt);
      if (this.ended) return;
    }
    this.updateVisuals();
    this.pushHud();
  }

  // ---------------------------------------------------------------- debug API (dev only)

  debugSnapshot(): FishingRodsSnapshot {
    const hp = this.hpMap();
    const sides = getSides(this.roster);
    return {
      phase: this.phase,
      pickLeftMs: this.pickLeftMs,
      pickRound: this.pickRound,
      leftHero: this.cfg.leftHero,
      rightHero: this.cfg.rightHero,
      sides,
      heroControls: {
        left: { move: 'W A S D', jump: '', attack: 'F' },
        right: { move: '← ↑ ↓ →', jump: '', attack: 'Num 0' },
      },
      scores: { ...this.score },
      hp,
      maxHp: { ...hp },
      players: (['left', 'right'] as const).map((side) => {
        const p = this.players[side];
        return {
          id: p.id,
          side: p.side,
          tag: p.tag,
          x: p.x,
          y: p.y,
          facing: p.facing,
          score: p.score,
          state: p.state,
          heldRod: p.heldRod,
          biteLeftMs: p.biteLeftMs,
        };
      }),
      rods: this.rods.map((rod) => ({
        id: rod.number,
        number: rod.number,
        color: rod.def.color,
        x: rod.x,
        y: rod.y,
        standX: rod.standX,
        standY: rod.standY,
        state: rod.state,
        content: rod.content,
        claimedBy: rod.claimedBy,
      })),
      rodsLeft: this.standsRemaining(),
      lastCatch: this.lastCatch ? { ...this.lastCatch } : null,
      lastOutcome: this.lastOutcome ? { ...this.lastOutcome, threwSides: [...this.lastOutcome.threwSides], points: { ...this.lastOutcome.points } } : null,
      endingElapsedMs: this.phase === 'ending' && !this.ended ? this.phaseElapsedMs : null,
      winner: this.winner,
      constants: {
        ROD_COUNT,
        EVIL_RODS,
        GOOD_RODS,
        BITE_MIN_MS,
        BITE_MAX_MS,
        AUTO_PICK_MS,
        GOOD_FISH_POINTS,
        PICK_RADIUS,
        PLAYER_SPEED,
        INTRO_MS,
        ENDING_MS,
        MAX_HP,
      },
      input: { held: [...this.held], left: sideInput(this.held, 'left'), right: sideInput(this.held, 'right') },
      paused: false,
      ended: this.ended,
    };
  }

  private activeSide(hero: PlayerId): ControlSide | null {
    return sideOfHero(hero, this.roster);
  }

  debugPlacePlayer(hero: PlayerId, x: number, y: number): boolean {
    if (this.ended) return false;
    const side = this.activeSide(hero);
    if (!side) return false;
    if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
    const p = this.players[side];
    // Only anglers still walking around (free in intro/pick) can be moved; rooted/done anglers cannot.
    if (p.state !== 'free') return false;
    const pos = clampToPier(x, y, PLAYER_RADIUS);
    p.x = pos.x;
    p.y = pos.y;
    p.moving = false;
    return true;
  }

  /**
   * Real claim through validation (pick phase + free angler + unclaimed rod); position-independent for QA.
   * Pick phase only. If this pick leaves both anglers holding a rod, the fishing phase starts right away.
   */
  debugPickRod(hero: PlayerId, rodNumber: number): boolean {
    if (this.ended || this.phase !== 'pick') return false;
    const side = this.activeSide(hero);
    if (!side) return false;
    if (!Number.isInteger(rodNumber) || rodNumber < 1 || rodNumber > ROD_COUNT) return false;
    const claimed = this.claimRod(side, rodNumber, true);
    if (!claimed) return false;
    if (this.playersPicked()) this.startFishing();
    return true;
  }

  /** Sets the current bite countdown (0..BITE_MAX_MS) of a fishing angler; 0 resolves on the next frame. */
  debugSetBiteLeft(hero: PlayerId, ms: number): boolean {
    if (this.ended || this.phase !== 'fishing') return false;
    const side = this.activeSide(hero);
    if (!side) return false;
    const p = this.players[side];
    if (p.state !== 'fishing' || p.biteLeftMs === null) return false;
    const value = Number.isFinite(ms) ? clamp(ms, 0, BITE_MAX_MS) : 0;
    p.biteLeftMs = value;
    p.biteCued = value <= 280;
    return true;
  }

  /** Sets the shared pick-window countdown (0..AUTO_PICK_MS) during the pick phase; 0 auto-picks next frame. */
  debugSetPickTimeLeft(ms: number): boolean {
    if (this.ended || this.phase !== 'pick') return false;
    const value = Number.isFinite(ms) ? clamp(ms, 0, AUTO_PICK_MS) : 0;
    this.pickLeftMs = value;
    this.lastPickSec = Math.ceil(value / 1000);
    return true;
  }

  /**
   * Compatibility alias for the shared pick clock: only while `hero` is still free/unpicked in the pick
   * phase, sets the one shared countdown (same as `debugSetPickTimeLeft`). There are no per-player timers.
   */
  debugSetAutoPickLeft(hero: PlayerId, ms: number): boolean {
    if (this.ended || this.phase !== 'pick') return false;
    const side = this.activeSide(hero);
    if (!side) return false;
    if (this.players[side].state !== 'free') return false;
    return this.debugSetPickTimeLeft(ms);
  }

  /** QA helper: overwrite an unclaimed rod's hidden content before it is picked. */
  debugSetRodContent(rodNumber: number, content: string): boolean {
    if (this.ended) return false;
    if (this.phase !== 'intro' && this.phase !== 'pick') return false;
    if (content !== 'good' && content !== 'evil') return false;
    if (!Number.isInteger(rodNumber) || rodNumber < 1 || rodNumber > ROD_COUNT) return false;
    const rod = this.rods[rodNumber - 1];
    if (!rod || rod.state !== 'stand') return false;
    rod.content = content;
    return true;
  }

  shutdownScene(): void {
    this.detachInput();
    this.held.clear();
    this.pendingActions = [];
    for (const item of this.fxs) item.obj.destroy();
    this.fxs = [];
    this.rods = [];
    this.sparkles = [];
    this.waves = [];
    this.fishShadows = [];
  }
}
