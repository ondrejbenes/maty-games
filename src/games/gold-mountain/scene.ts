import Phaser from 'phaser';
import type { Difficulty, HudState, PlayerId, Winner } from '../../engine/types';
import { PLAYERS, PLAYER_IDS } from '../../engine/config';
import { makeResult } from '../../engine/result';
import {
  CAR_DRAW_H,
  CAR_SRC,
  CAR_SPRITE_OFFSET_Y,
  CAR_TEX,
  DRIVER_ANCHORS,
  DRIVER_SIZE,
  DRIVER_TOP_LIMIT,
  GOLD_TWINKLES,
  TEX,
  TURTLE_TEX_H,
  TURTLE_TEX_W,
  buildTextures,
  carDisplayWidth,
} from './art';
import type { Sfx } from './sfx';
import {
  CAR,
  CAR_BOUNDS,
  EXITS,
  GAMEPLAY_KEY_CODES,
  INTRO_MS,
  MATCH_END_MS,
  MAX_HP,
  MAX_ROUNDS,
  PICKUPS,
  PLAYER_IFRAMES_MS,
  PLAYER_RECOIL_VX,
  PLAYER_RECOIL_VY,
  ROUNDS_TO_WIN,
  ROUND_END_MS,
  SIDE_KEY_CODES,
  SIDES,
  SOLIDS,
  STARTS,
  SURFACE_Y,
  TIME_LIMITS_MS,
  TURTLE_CONTACT_X_MS,
  TURTLE_DAMAGE,
  TURTLE_REPLAN_MS,
  TURTLE_STARTS,
  TURTLE_WAIT_Y_MS,
  TURTLE_SPEED,
  VIEW_H,
  VIEW_W,
  advanceContactWindup,
  applyRoundOutcome,
  buildHud,
  buildWaypointGraph,
  carBox,
  carTouchesPickup,
  contactProgress,
  decideMatchWinner,
  exitTouched,
  getWaypoint,
  heroMap,
  heroSide,
  initialMatchState,
  INTRO_HINTS,
  isMatchDecided,
  makeCarState,
  matchFinishReason,
  nearestWaypointId,
  rectsOverlap,
  resolveRaceEnd,
  resolveRound,
  roomBoundsAt,
  stepToward,
  roundChipText,
  shortestWaypointPath,
  sideAxis,
  sideHero,
  stepCar,
  waitProgress,
  winPips,
  type CarState,
  type ExitSpec,
  type Facing,
  type MatchState,
  type Phase,
  type PickupSpec,
  type RoundKind,
  type RoundOutcome,
  type ScorePair,
  type Side,
  type TurtleStart,
  type WaypointStep,
} from './rules';

export const SCENE_KEY = 'gold-mountain';

const FONT = '"Press Start 2P", monospace';
/** Longest frame step the simulation takes; longer hitches are dropped instead of teleporting anything. */
const MAX_FRAME_MS = 100;

/** Depth bands: bg 0, twinkles 4, exit glow 9, pipes 10, pickups 12, turtles 19, cars 20, FG rock 40, surface car 46, nameplates 60, telegraphs 72, floaters 80, FX 84, chips 100, banners 120+. */
const D_BG = 0;
const D_TWINKLE = 4;
const D_GLOW = 9;
const D_PIPE = 10;
const D_PICKUP = 12;
const D_TURTLE = 14; // + y * 0.01 for y-sorting (never exceeds the FG/car/UI bands)
const D_CAR = 22;
const D_FG = 40;
const D_SURFACE = 46;
const D_NAME = 60;
const D_TELEGRAPH = 72;
const D_FLOAT = 80;
const D_FX = 84;
const D_CHIP = 100;
const D_BANNER_DIM = 118;
const D_BANNER = 120;

const HERO_TEXT_COLOR: Record<PlayerId, string> = { mario: '#ff8f8f', luigi: '#9be59a', peach: '#ffb0dc', daisy: '#ffd27a' };
const HERO_NUM: Record<PlayerId, number> = { mario: 0xe53935, luigi: 0x2e9e3e, peach: 0xff86c2, daisy: 0xffb52e };
const CONFETTI_COLORS = [0xff86c2, 0xffd23f, 0x7fe0ff, 0x9be07a, 0xffffff, 0xff9a4a];
const SURFACE_SCALE = 0.78;

export interface GoldMountainConfig {
  difficulty: Difficulty;
  leftHero: PlayerId;
  rightHero: PlayerId;
}

export interface GoldMountainHooks {
  updateHud(state: HudState): void;
  finish(result: import('../../engine/types').MatchResult): void;
  isExternallyPaused(): boolean;
  onReady(scene: GoldMountainScene): void;
}

export interface RoundRecord {
  round: number;
  kind: RoundKind;
  winner: Winner;
  escaped: PlayerId | null;
  leftPoints: number;
  rightPoints: number;
  reason: string;
}

export interface PlayerSnapshot {
  id: PlayerId;
  side: Side;
  tag: 'P1' | 'P2';
  x: number;
  y: number;
  vx: number;
  vy: number;
  grounded: boolean;
  alive: boolean;
  out: boolean;
  escaped: boolean;
  facing: Facing;
  hp: number;
  iframesMs: number;
  contactMs: number;
  touchingExit: boolean;
  driverVisible: boolean;
}

export interface TurtleSnapshot {
  id: string;
  name: string;
  x: number;
  y: number;
  node: string;
  next: string | null;
  waitMs: number;
  chasing: boolean;
  targetId: PlayerId | null;
  contactWith: Side[];
  contactMs: { left: number; right: number };
  path: string[];
  pursuing: boolean;
}

export interface GoldMountainSnapshot {
  phase: Phase;
  round: number;
  phaseTimeLeftMs: number;
  timeLeftMs: number;
  timeLimitMs: number;
  difficulty: Difficulty;
  leftHero: PlayerId;
  rightHero: PlayerId;
  sides: { left: PlayerId; right: PlayerId };
  heroControls: Record<string, { move: string; jump: string; attack: string }>;
  wins: Record<PlayerId, number>;
  roundWins: { left: number; right: number };
  totalPoints: Record<PlayerId, number>;
  totals: { left: number; right: number };
  roundPoints: Record<PlayerId, number>;
  hp: Record<PlayerId, number>;
  maxHp: Record<PlayerId, number>;
  players: PlayerSnapshot[];
  turtles: TurtleSnapshot[];
  pickups: { id: string; x: number; y: number; value: number; collected: boolean; collectedBy: PlayerId | null }[];
  exits: { id: string; label: string; x: number; y: number; level: string; room: string; rect: { x: number; y: number; w: number; h: number } }[];
  matchWinner: Winner | null;
  lastRoundReason: string;
  roundHistory: RoundRecord[];
  paused: boolean;
  ended: boolean;
  matchOver: boolean;
  constants: {
    contactXMs: number;
    waitYMs: number;
    iframesMs: number;
    pickupPoints: number;
    roundsToWin: number;
    maxRounds: number;
    maxHp: number;
  };
}

interface PlayerChip {
  side: Side;
  root: Phaser.GameObjects.Container;
  bg: Phaser.GameObjects.Graphics;
  name: Phaser.GameObjects.Text;
  pips: Phaser.GameObjects.Image[];
  info: Phaser.GameObjects.Text;
}

interface PlayerRuntime {
  side: Side;
  hero: PlayerId;
  tag: 'P1' | 'P2';
  car: CarState;
  hp: number;
  out: boolean;
  escaped: boolean;
  iframesMs: number;
  jumpQueued: boolean;
  inContact: boolean;
  escapedAtX: number | null;
  // visuals
  ribbon: Phaser.GameObjects.Container;
  sprite: Phaser.GameObjects.Image;
  driver: Phaser.GameObjects.Image;
  surfaceRibbon: Phaser.GameObjects.Container;
  surfaceSprite: Phaser.GameObjects.Image;
  surfaceDriver: Phaser.GameObjects.Image;
  nameText: Phaser.GameObjects.Text;
  outChip: Phaser.GameObjects.Text;
  tele: Phaser.GameObjects.Graphics;
  tilt: number;
  smokeMs: number;
  popMs: number;
}

interface TurtleRuntime {
  idx: number;
  spec: TurtleStart;
  node: string;
  x: number;
  y: number;
  facing: Facing;
  path: string[];
  segmentTarget: string | null;
  segKind: 'drive' | 'hop' | null;
  segT: number;
  segDur: number;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  waitMs: number;
  contact: Record<Side, number>;
  targetSide: Side | null;
  targetHero: PlayerId | null;
  replanMs: number;
  chasing: boolean;
  /** Final direct approach along the room floor toward the target hero (null when not on the target node's floor). */
  pursuit: { x: number; y: number } | null;
  // visuals
  kart: Phaser.GameObjects.Image;
  bubble: Phaser.GameObjects.Text;
  bars: Phaser.GameObjects.Graphics;
  stars: Phaser.GameObjects.Image[];
}

interface PickupRuntime {
  spec: PickupSpec;
  img: Phaser.GameObjects.Image;
  collected: boolean;
  collectedBy: PlayerId | null;
  phase: number;
}

interface ExitRuntime {
  spec: ExitSpec;
  pipe: Phaser.GameObjects.Image;
  glow: Phaser.GameObjects.Image;
  label: Phaser.GameObjects.Text;
}

interface FxItem {
  obj: Phaser.GameObjects.Image | Phaser.GameObjects.Text;
  vx: number;
  vy: number;
  gravity: number;
  ageMs: number;
  lifeMs: number;
  spin: number;
  fade: boolean;
  baseAlpha: number;
}

export class GoldMountainScene extends Phaser.Scene {
  private readonly cfg: GoldMountainConfig;
  private readonly hooks: GoldMountainHooks;
  private readonly sfx: Sfx;
  private readonly roster: { leftHero: PlayerId; rightHero: PlayerId };
  private readonly graph: Map<string, WaypointStep[]>;

  // input
  private held = new Set<string>();
  private inputAttached = false;

  // world
  private players!: Record<Side, PlayerRuntime>;
  private turtles: TurtleRuntime[] = [];
  private pickups: PickupRuntime[] = [];
  private exits: ExitRuntime[] = [];
  private fx: FxItem[] = [];
  private twinkles: Phaser.GameObjects.Image[] = [];

  // ui
  private chips!: Record<Side, PlayerChip>;
  private roundChip!: Phaser.GameObjects.Text;
  private introBanner!: Phaser.GameObjects.Container;
  private introSub!: Phaser.GameObjects.Text;
  private introHintP1!: Phaser.GameObjects.Text;
  private introHintP2!: Phaser.GameObjects.Text;
  private roundOverlay!: Phaser.GameObjects.Container;
  private overlayDim!: Phaser.GameObjects.Image;
  private overlayTitle!: Phaser.GameObjects.Text;
  private overlayReason!: Phaser.GameObjects.Text;
  private overlayTally!: Phaser.GameObjects.Text;
  private overlayTotals!: Phaser.GameObjects.Text;
  private overlayFooter!: Phaser.GameObjects.Text;
  private matchBanner!: Phaser.GameObjects.Container;
  private matchTitle!: Phaser.GameObjects.Text;
  private matchSub!: Phaser.GameObjects.Text;

  // state
  private phase: Phase = 'intro';
  private phaseTimeLeftMs = INTRO_MS;
  private round = 1;
  private timeLimitMs: number;
  private timeLeftMs: number;
  private match: MatchState = initialMatchState();
  private roundPoints: Record<Side, number> = { left: 0, right: 0 };
  private lastOutcome: RoundOutcome | null = null;
  private lastRoundReason = '';
  private roundHistory: RoundRecord[] = [];
  private matchWinnerSide: Side | 'draw' | null = null;
  private matchWinnerHero: Winner | null = null;
  private ended = false;
  private elapsedMs = 0;
  private lastTickSec = -1;

  constructor(cfg: GoldMountainConfig, hooks: GoldMountainHooks, sfx: Sfx) {
    super(SCENE_KEY);
    this.cfg = cfg;
    this.hooks = hooks;
    this.sfx = sfx;
    this.roster = { leftHero: cfg.leftHero, rightHero: cfg.rightHero };
    this.timeLimitMs = TIME_LIMITS_MS[cfg.difficulty];
    this.timeLeftMs = this.timeLimitMs;
    this.graph = buildWaypointGraph();
  }

  // ---------------------------------------------------------------- setup

  preload(): void {
    for (const hero of PLAYER_IDS) this.load.image(CAR_TEX[hero], CAR_SRC[hero]);
  }

  create(): void {
    buildTextures(this);
    this.cameras.main.setBackgroundColor('#1b1420');
    this.add.image(0, 0, TEX.bg).setOrigin(0, 0).setDepth(D_BG);
    for (const tw of GOLD_TWINKLES) {
      const img = this.add.image(tw.x, tw.y, TEX.sparkle).setDepth(D_TWINKLE).setTint(0xffe27a).setAlpha(0.5).setScale(0.7);
      img.setData('phase', tw.phase);
      this.twinkles.push(img);
    }
    this.add.image(0, 0, TEX.fg).setOrigin(0, 0).setDepth(D_FG);
    this.add
      .text(210, 85, 'GOLD MOUNTAIN', { fontFamily: FONT, fontSize: '15px', color: '#3a2008' })
      .setOrigin(0.5)
      .setDepth(D_FG + 1)
      .setResolution(2);

    this.buildExits();
    this.buildPickups();
    this.buildPlayers();
    this.buildTurtles();
    this.buildUi();
    this.buildInput();

    this.match = initialMatchState();
    this.round = 1;
    this.roundHistory = [];
    this.lastRoundReason = '';
    this.matchWinnerSide = null;
    this.matchWinnerHero = null;
    this.ended = false;
    this.resetRound();
    this.pushHud();
    this.hooks.onReady(this);
  }

  private buildExits(): void {
    EXITS.forEach((spec, i) => {
      const glow = this.add
        .image(spec.x, spec.y - 34, TEX.pipeGlow)
        .setDepth(D_GLOW)
        .setAlpha(0.55)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setScale(0.95);
      const pipe = this.add.image(spec.x, spec.y + 1, TEX.pipe).setOrigin(0.5, 1).setDepth(D_PIPE);
      const label = this.add
        .text(spec.x, spec.y - 95, spec.label, {
          fontFamily: FONT,
          fontSize: '9px',
          color: '#1d2a10',
          backgroundColor: '#ffe066',
          padding: { x: 5, y: 4 },
        })
        .setOrigin(0.5, 0.5)
        .setDepth(D_PIPE + 1);
      label.setData('phase', i * 0.9);
      this.exits.push({ spec, pipe, glow, label });
    });
  }

  private buildPickups(): void {
    PICKUPS.forEach((spec, i) => {
      const img = this.add.image(spec.x, spec.y, TEX.shiitake).setDepth(D_PICKUP);
      this.pickups.push({ spec, img, collected: false, collectedBy: null, phase: i * 0.7 });
    });
  }

  private buildCarRibbon(hero: PlayerId, depth: number, scale: number): { ribbon: Phaser.GameObjects.Container; sprite: Phaser.GameObjects.Image; driver: Phaser.GameObjects.Image } {
    const ribbon = this.add.container(0, 0).setDepth(depth);
    const sprite = this.add.image(0, 0, CAR_TEX[hero]).setOrigin(0.5, 0.5);
    sprite.setDisplaySize(carDisplayWidth(hero) * scale, CAR_DRAW_H * scale);
    const driver = this.add.image(0, 0, TEX.driver(hero)).setOrigin(0.5, 0.95);
    driver.setDisplaySize(DRIVER_SIZE * scale, DRIVER_SIZE * scale);
    ribbon.add([sprite, driver]);
    return { ribbon, sprite, driver };
  }

  private buildPlayers(): void {
    const make = (side: Side): PlayerRuntime => {
      const hero = sideHero(this.roster, side);
      const start = STARTS[side];
      const car = makeCarState(start.x, start.y, start.facing);
      car.grounded = true;
      const { ribbon, sprite, driver } = this.buildCarRibbon(hero, D_CAR, 1);
      const surface = this.buildCarRibbon(hero, D_SURFACE, SURFACE_SCALE);
      surface.ribbon.setVisible(false);
      const tag = side === 'left' ? 'P1' : 'P2';
      const nameText = this.add
        .text(start.x, start.y - 108, `${tag} ${PLAYERS[hero].name.toUpperCase()}`, {
          fontFamily: FONT,
          fontSize: '10px',
          color: HERO_TEXT_COLOR[hero],
          backgroundColor: 'rgba(16,11,20,0.82)',
          padding: { x: 5, y: 4 },
        })
        .setOrigin(0.5, 1)
        .setDepth(D_NAME);
      const outChip = this.add
        .text(start.x, start.y - 132, 'OUT OF THE RACE!', {
          fontFamily: FONT,
          fontSize: '9px',
          color: '#ffffff',
          backgroundColor: '#b3261e',
          padding: { x: 5, y: 4 },
        })
        .setOrigin(0.5, 1)
        .setDepth(D_TELEGRAPH)
        .setVisible(false);
      const tele = this.add.graphics().setDepth(D_TELEGRAPH);
      return {
        side,
        hero,
        tag,
        car,
        hp: MAX_HP,
        out: false,
        escaped: false,
        iframesMs: 0,
        jumpQueued: false,
        inContact: false,
        escapedAtX: null,
        ribbon,
        sprite,
        driver,
        surfaceRibbon: surface.ribbon,
        surfaceSprite: surface.sprite,
        surfaceDriver: surface.driver,
        nameText,
        outChip,
        tele,
        tilt: 0,
        smokeMs: 0,
        popMs: 0,
      };
    };
    this.players = { left: make('left'), right: make('right') };
  }

  private buildTurtles(): void {
    TURTLE_STARTS.forEach((spec, i) => {
      const kart = this.add.image(spec.x, spec.y, TEX.turtle(i)).setDepth(D_TURTLE).setOrigin(0.5, 0.55);
      kart.setDisplaySize(TURTLE_TEX_W * 0.92, TURTLE_TEX_H * 0.92);
      const bubble = this.add
        .text(spec.x, spec.y - 66, '!', {
          fontFamily: FONT,
          fontSize: '13px',
          color: '#2a0a0a',
          backgroundColor: '#ff5a4a',
          padding: { x: 6, y: 5 },
        })
        .setOrigin(0.5, 1)
        .setDepth(D_TELEGRAPH)
        .setVisible(false);
      const bars = this.add.graphics().setDepth(D_TELEGRAPH);
      const stars = [0, 1, 2].map(() => this.add.image(spec.x, spec.y - 52, TEX.star).setDepth(D_TELEGRAPH).setVisible(false).setScale(0.85));
      this.turtles.push({
        idx: i,
        spec,
        node: spec.node,
        x: spec.x,
        y: spec.y,
        facing: -1,
        path: [],
        segmentTarget: null,
        segKind: null,
        segT: 0,
        segDur: 1,
        fromX: spec.x,
        fromY: spec.y,
        toX: spec.x,
        toY: spec.y,
        waitMs: 0,
        contact: { left: 0, right: 0 },
        targetSide: null,
        targetHero: null,
        replanMs: 0,
        chasing: false,
        pursuit: null,
        kart,
        bubble,
        bars,
        stars,
      });
    });
  }

  /** Blocky top-corner chip: `P1 NAME` + two round-win pip slots, and a `ROUND +n` line under it. */
  private buildChip(side: Side): PlayerChip {
    const root = this.add.container(side === 'left' ? 12 : VIEW_W - 12, 8).setDepth(D_CHIP);
    const bg = this.add.graphics();
    const name = this.add.text(0, 0, '', { fontFamily: FONT, fontSize: '11px' });
    const info = this.add.text(0, 0, '', { fontFamily: FONT, fontSize: '10px', color: '#d8f0ff' });
    const pips = Array.from({ length: ROUNDS_TO_WIN }, () => this.add.image(0, 0, TEX.pipOff).setOrigin(0, 0));
    root.add([bg, name, info, ...pips]);
    return { side, root, bg, name, pips, info };
  }

  /** Lays a chip out from its live texts: left chips grow right, right chips grow left. */
  private layoutChip(chip: PlayerChip, hero: PlayerId, wins: number, roundPts: number, out: boolean): void {
    const left = chip.side === 'left';
    const PAD_X = 7;
    const PAD_Y = 5;
    const PIP_GAP = 4;
    const NAME_GAP = 8;
    const ROW_GAP = 5;
    chip.name.setText(`${left ? 'P1' : 'P2'} ${PLAYERS[hero].name.toUpperCase()}`);
    chip.name.setColor(HERO_TEXT_COLOR[hero]);
    chip.info.setText(`ROUND +${roundPts}${out ? '  OUT' : ''}`);
    chip.info.setColor(out ? '#ff9c94' : '#d8f0ff');
    const state = winPips(wins, chip.pips.length);
    const nameW = chip.name.width;
    const nameH = chip.name.height;
    const pipSize = chip.pips[0]?.width ?? 11;
    const row1W = nameW + NAME_GAP + state.length * pipSize + Math.max(0, state.length - 1) * PIP_GAP;
    const W = Math.ceil(Math.max(row1W, chip.info.width)) + PAD_X * 2;
    const H = Math.ceil(PAD_Y * 2 + nameH + ROW_GAP + chip.info.height);
    const ox = left ? 0 : -W;
    chip.bg.clear();
    chip.bg.fillStyle(0x0e0a14, 0.86);
    chip.bg.fillRect(ox, 0, W, H);
    chip.bg.fillStyle(HERO_NUM[hero], 1);
    chip.bg.fillRect(ox, 0, W, 2);
    chip.name.setPosition(ox + PAD_X, PAD_Y);
    chip.info.setPosition(ox + PAD_X, PAD_Y + nameH + ROW_GAP);
    const pipY = PAD_Y + Math.round((nameH - pipSize) / 2);
    chip.pips.forEach((img, i) => {
      img.setVisible(i < state.length);
      img.setTexture(state[i] ? TEX.pipOn : TEX.pipOff);
      img.setPosition(ox + PAD_X + nameW + NAME_GAP + i * (pipSize + PIP_GAP), pipY);
    });
  }

  private buildUi(): void {
    this.chips = { left: this.buildChip('left'), right: this.buildChip('right') };
    this.roundChip = this.add
      .text(VIEW_W / 2, 8, '', {
        fontFamily: FONT,
        fontSize: '11px',
        color: '#ffe9a8',
        backgroundColor: 'rgba(14,10,20,0.84)',
        padding: { x: 8, y: 6 },
      })
      .setOrigin(0.5, 0)
      .setDepth(D_CHIP);

    // intro banner
    this.introBanner = this.add.container(VIEW_W / 2, 300).setDepth(D_BANNER);
    const panel = this.add.graphics();
    panel.fillStyle(0x140d18, 0.88);
    panel.fillRect(-380, -100, 760, 206);
    panel.fillStyle(0xffd23f, 1);
    panel.fillRect(-380, -100, 760, 5);
    panel.fillRect(-380, 101, 760, 5);
    panel.fillRect(-380, -100, 5, 206);
    panel.fillRect(375, -100, 5, 206);
    const title = this.add
      .text(0, -50, 'GOLD MOUNTAIN', { fontFamily: FONT, fontSize: '42px', color: '#ffd23f', stroke: '#3a1e06', strokeThickness: 8 })
      .setOrigin(0.5)
      .setResolution(2);
    this.introSub = this.add
      .text(0, 6, '', { fontFamily: FONT, fontSize: '16px', color: '#ffffff', stroke: '#1b140d', strokeThickness: 4 })
      .setOrigin(0.5);
    // Two bright, plain-ASCII key lines (thin arrow glyphs vanish at this size in the pixel font).
    this.introHintP1 = this.add
      .text(0, 42, INTRO_HINTS.left, { fontFamily: FONT, fontSize: '13px', color: '#ffe2a0', stroke: '#140d18', strokeThickness: 3 })
      .setOrigin(0.5, 0.5);
    this.introHintP2 = this.add
      .text(0, 74, INTRO_HINTS.right, { fontFamily: FONT, fontSize: '13px', color: '#a6e6ff', stroke: '#140d18', strokeThickness: 3 })
      .setOrigin(0.5, 0.5);
    this.introBanner.add([panel, title, this.introSub, this.introHintP1, this.introHintP2]);
    this.introBanner.setVisible(false);

    // round-end overlay
    this.roundOverlay = this.add.container(0, 0).setDepth(D_BANNER_DIM).setVisible(false);
    this.overlayDim = this.add.image(0, 0, TEX.px).setOrigin(0, 0).setDisplaySize(VIEW_W, VIEW_H).setTint(0x05030a).setAlpha(0.5);
    const overlayPanel = this.add.graphics();
    overlayPanel.fillStyle(0x140d18, 0.93);
    overlayPanel.fillRect(190, 250, 900, 250);
    overlayPanel.fillStyle(0xffd23f, 1);
    overlayPanel.fillRect(190, 250, 900, 5);
    overlayPanel.fillRect(190, 495, 900, 5);
    overlayPanel.fillRect(190, 250, 5, 250);
    overlayPanel.fillRect(1085, 250, 5, 250);
    this.overlayTitle = this.add
      .text(640, 288, '', { fontFamily: FONT, fontSize: '20px', color: '#ffd23f', stroke: '#3a1e06', strokeThickness: 6 })
      .setOrigin(0.5)
      .setResolution(2);
    this.overlayReason = this.add
      .text(640, 338, '', { fontFamily: FONT, fontSize: '12px', color: '#ffffff', align: 'center', wordWrap: { width: 800 }, lineSpacing: 8 })
      .setOrigin(0.5);
    this.overlayTally = this.add
      .text(640, 400, '', { fontFamily: FONT, fontSize: '16px', color: '#ffd23f' })
      .setOrigin(0.5)
      .setResolution(2);
    this.overlayTotals = this.add.text(640, 438, '', { fontFamily: FONT, fontSize: '11px', color: '#d8f0ff' }).setOrigin(0.5);
    this.overlayFooter = this.add.text(640, 472, '', { fontFamily: FONT, fontSize: '9px', color: '#b9a8c9' }).setOrigin(0.5);
    this.roundOverlay.add([this.overlayDim, overlayPanel, this.overlayTitle, this.overlayReason, this.overlayTally, this.overlayTotals, this.overlayFooter]);

    // match-end banner
    this.matchBanner = this.add.container(VIEW_W / 2, 340).setDepth(D_BANNER + 4).setVisible(false);
    const mPanel = this.add.graphics();
    mPanel.fillStyle(0x140d18, 0.94);
    mPanel.fillRect(-430, -110, 860, 220);
    mPanel.fillStyle(0xffd23f, 1);
    mPanel.fillRect(-430, -110, 860, 6);
    mPanel.fillRect(-430, 104, 860, 6);
    mPanel.fillRect(-430, -110, 6, 220);
    mPanel.fillRect(424, -110, 6, 220);
    this.matchTitle = this.add
      .text(0, -42, '', { fontFamily: FONT, fontSize: '30px', color: '#ffd23f', stroke: '#3a1e06', strokeThickness: 8 })
      .setOrigin(0.5)
      .setResolution(2);
    this.matchSub = this.add
      .text(0, 36, '', { fontFamily: FONT, fontSize: '12px', color: '#ffffff', align: 'center', wordWrap: { width: 780 }, lineSpacing: 8 })
      .setOrigin(0.5);
    this.matchBanner.add([mPanel, this.matchTitle, this.matchSub]);
  }

  // ---------------------------------------------------------------- input

  /**
   * Capture-phase window listeners on physical `event.code`: the engine's document-level scroll guard runs
   * later in the bubble phase and would make Phaser's own keyboard plugin ignore Arrow keys.
   * Six gameplay codes only; P and Escape are never mapped or prevented here (engine pause).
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
    this.clearInput();
  }

  private clearInput(): void {
    this.held.clear();
    if (this.players) {
      this.players.left.jumpQueued = false;
      this.players.right.jumpQueued = false;
    }
  }

  private readonly onScenePause = (): void => {
    this.clearInput();
  };

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const code = event.code;
    if (!GAMEPLAY_KEY_CODES.includes(code)) return;
    if (!this.scene.isActive()) return;
    event.preventDefault();
    this.held.add(code);
    if (!event.repeat) {
      for (const side of SIDES) {
        const p = this.players[side];
        const jk = SIDE_KEY_CODES[side].jump;
        if (code === jk && this.phase === 'race' && !p.out && !p.escaped) p.jumpQueued = true;
      }
    }
  };

  private readonly onKeyUp = (event: KeyboardEvent): void => {
    this.held.delete(event.code);
  };

  private readonly onWindowBlur = (): void => {
    this.clearInput();
  };

  // ---------------------------------------------------------------- round / match flow

  private cumulative(): Record<Side, number> {
    return {
      left: this.match.totalPoints.left + this.roundPoints.left,
      right: this.match.totalPoints.right + this.roundPoints.right,
    };
  }

  private currentHp(): Record<Side, number> {
    return { left: this.players.left.hp, right: this.players.right.hp };
  }

  private heroPoints(sidePoints: Record<Side, number>): Record<PlayerId, number> {
    const out = heroMap(0);
    for (const side of SIDES) out[sideHero(this.roster, side)] = sidePoints[side];
    return out;
  }

  private pushHud(): void {
    if (this.ended) return;
    const state = buildHud(this.roster, {
      phase: this.phase,
      timeLeftMs: this.timeLeftMs,
      timeLimitMs: this.timeLimitMs,
      totalPoints: this.cumulative(),
      hp: this.currentHp(),
    });
    this.hooks.updateHud(state);
  }

  private resetRound(): void {
    this.roundPoints = { left: 0, right: 0 };
    this.lastOutcome = null;
    this.timeLeftMs = this.timeLimitMs;
    for (const side of SIDES) {
      const p = this.players[side];
      const start = STARTS[side];
      p.car = makeCarState(start.x, start.y, start.facing);
      p.car.grounded = true;
      p.hp = MAX_HP;
      p.out = false;
      p.escaped = false;
      p.iframesMs = 0;
      p.jumpQueued = false;
      p.inContact = false;
      p.escapedAtX = null;
      p.tilt = 0;
      p.smokeMs = 0;
      p.popMs = 0;
      p.sprite.clearTint();
      p.driver.clearTint();
      p.sprite.setAlpha(1);
      p.driver.setAlpha(1);
      p.driver.setRotation(0);
      p.outChip.setVisible(false);
      p.surfaceRibbon.setVisible(false);
      p.tele.clear();
    }
    for (const pk of this.pickups) {
      pk.collected = false;
      pk.collectedBy = null;
      pk.img.setVisible(true).setScale(1).setAlpha(1);
    }
    for (const t of this.turtles) {
      t.node = t.spec.node;
      t.x = t.spec.x;
      t.y = t.spec.y;
      t.facing = -1;
      t.path = [];
      t.segmentTarget = null;
      t.segKind = null;
      t.segT = 0;
      t.waitMs = 0;
      t.contact = { left: 0, right: 0 };
      t.targetSide = null;
      t.targetHero = null;
      t.replanMs = 0;
      t.chasing = false;
      t.pursuit = null;
      t.kart.clearTint();
      t.kart.setPosition(t.x, t.y);
      t.kart.setRotation(0);
      t.bars.clear();
      t.bubble.setVisible(false);
      t.stars.forEach((s) => s.setVisible(false));
    }
    this.clearInput();
    this.enterPhase('intro', INTRO_MS);
  }

  private enterPhase(phase: Phase, ms: number): void {
    this.phase = phase;
    this.phaseTimeLeftMs = Math.max(0, ms);
    this.lastTickSec = -1;
    this.introBanner.setVisible(phase === 'intro');
    this.roundOverlay.setVisible(phase === 'roundEnd');
    this.matchBanner.setVisible(phase === 'matchEnd');
    if (phase === 'intro') {
      this.introSub.setText(`ROUND ${this.round} / ${MAX_ROUNDS} · ESCAPE GOLD MOUNTAIN!`);
    }
    if (phase === 'roundEnd' && this.lastOutcome) this.fillRoundOverlay(this.lastOutcome);
    if (phase === 'matchEnd') this.fillMatchBanner();
  }

  private fillRoundOverlay(outcome: RoundOutcome): void {
    const lName = PLAYERS[this.roster.leftHero].name.toUpperCase();
    const rName = PLAYERS[this.roster.rightHero].name.toUpperCase();
    const winnerName = outcome.winner === 'draw' ? null : PLAYERS[sideHero(this.roster, outcome.winner)].name.toUpperCase();
    let title: string;
    if (outcome.kind === 'escape' && winnerName) title = `ROUND ${this.round}: ${winnerName} ESCAPED!`;
    else if (outcome.kind === 'time') title = "TIME'S UP!";
    else title = 'BOTH CARS WRECKED!';
    if (outcome.kind !== 'escape' && winnerName) title += ` ${winnerName} WINS THE ROUND!`;
    if (outcome.kind !== 'escape' && !winnerName) title += ' DRAW ROUND!';
    this.overlayTitle.setText(title);
    this.overlayReason.setText(outcome.reason);
    const wl = this.match.roundWins.left;
    const wr = this.match.roundWins.right;
    this.overlayTally.setText(`${lName}  ${wl} – ${wr}  ${rName}`);
    this.overlayTotals.setText(
      `TOTAL SHIITAKE  ${lName} ${this.match.totalPoints.left}  ·  ${rName} ${this.match.totalPoints.right}`,
    );
    const decided = isMatchDecided(this.match);
    this.overlayFooter.setText(decided ? 'FINAL RESULT COMING UP…' : `GET READY FOR ROUND ${this.round + 1}…`);
  }

  private fillMatchBanner(): void {
    const lName = PLAYERS[this.roster.leftHero].name;
    const rName = PLAYERS[this.roster.rightHero].name;
    if (this.matchWinnerSide === 'left') this.matchTitle.setText(`${lName.toUpperCase()} WINS THE MATCH!`);
    else if (this.matchWinnerSide === 'right') this.matchTitle.setText(`${rName.toUpperCase()} WINS THE MATCH!`);
    else this.matchTitle.setText("IT'S A DRAW!");
    const reason = matchFinishReason(this.match, lName, rName, this.matchWinnerSide ?? decideMatchWinner(this.match));
    this.matchSub.setText(reason);
  }

  private startSurfaceCelebration(side: Side, surfaceX: number | null): void {
    const p = this.players[side];
    p.escapedAtX = Phaser.Math.Clamp(surfaceX ?? 640, 120, VIEW_W - 120);
    p.popMs = 0;
    p.surfaceRibbon.setVisible(true);
    this.burstConfetti(p.escapedAtX, SURFACE_Y - 70, 42);
  }

  private finishRound(outcome: RoundOutcome, exit: ExitSpec | null): void {
    const prevRound = this.round;
    this.match = applyRoundOutcome(this.match, outcome);
    this.roundPoints = { left: 0, right: 0 };
    this.lastOutcome = outcome;
    this.lastRoundReason = outcome.reason;
    const heroOf = (side: Side | null): PlayerId | null => (side ? sideHero(this.roster, side) : null);
    this.roundHistory.push({
      round: prevRound,
      kind: outcome.kind,
      winner: outcome.winner === 'draw' ? 'draw' : sideHero(this.roster, outcome.winner),
      escaped: heroOf(outcome.escaped),
      leftPoints: outcome.leftPoints,
      rightPoints: outcome.rightPoints,
      reason: outcome.reason,
    });
    const decided = isMatchDecided(this.match);
    this.matchWinnerSide = decided ? decideMatchWinner(this.match) : null;
    this.matchWinnerHero =
      this.matchWinnerSide === null ? null : this.matchWinnerSide === 'draw' ? 'draw' : sideHero(this.roster, this.matchWinnerSide);
    if (outcome.escaped) {
      this.startSurfaceCelebration(outcome.escaped, exit ? exit.surfaceX : null);
      this.sfx.warp();
    } else if (outcome.kind === 'time') {
      this.sfx.timeUp();
    } else {
      this.sfx.out();
    }
    if (outcome.winner !== 'draw') this.sfx.roundWin();
    else if (outcome.kind !== 'time') this.sfx.neutral();
    this.enterPhase('roundEnd', ROUND_END_MS);
    this.pushHud();
  }

  private escapeWith(side: Side, exit: ExitSpec): boolean {
    const p = this.players[side];
    if (p.out || p.escaped || this.phase !== 'race') return false;
    p.escaped = true;
    p.car.vx = 0;
    p.car.vy = 0;
    const outcome = resolveRound({
      escaped: side,
      timeUp: false,
      leftOut: this.players.left.out,
      rightOut: this.players.right.out,
      leftPoints: this.roundPoints.left,
      rightPoints: this.roundPoints.right,
      leftName: PLAYERS[this.roster.leftHero].name,
      rightName: PLAYERS[this.roster.rightHero].name,
    });
    if (!outcome) return false;
    this.finishRound(outcome, exit);
    return true;
  }

  /** Shared damage path (turtles use amount 1; the debug hook calls it directly). */
  private damagePlayer(side: Side, amount: number, source: 'turtle' | 'debug'): boolean {
    const p = this.players[side];
    if (p.out || p.escaped || this.ended) return false;
    p.hp = Math.max(0, p.hp - Math.max(0, Math.floor(amount)));
    if (p.hp === 0) {
      p.out = true;
      p.iframesMs = 0;
      p.car.vx = 0;
      p.car.vy = 0;
      p.outChip.setVisible(true);
      this.sfx.out();
      this.burstSmoke(p.car.x, p.car.y - 20, 10);
      // out cars can no longer be contact targets
      for (const t of this.turtles) t.contact[side] = 0;
    } else if (source === 'turtle') {
      p.iframesMs = PLAYER_IFRAMES_MS;
    }
    this.spawnFloat(p.car.x, p.car.y - 70, `-${Math.max(1, Math.floor(amount))} ♥`, '#ff6b6b');
    this.pushHud();
    return true;
  }

  private nextRoundOrFinish(): void {
    if (this.matchWinnerSide !== null) {
      this.enterPhase('matchEnd', MATCH_END_MS);
      if (this.matchWinnerSide === 'draw') this.sfx.neutral();
      else this.sfx.matchWin();
      this.pushHud();
      return;
    }
    if (this.round >= MAX_ROUNDS) {
      // defensive: never play a 4th round
      this.matchWinnerSide = decideMatchWinner(this.match);
      this.matchWinnerHero = this.matchWinnerSide === 'draw' ? 'draw' : sideHero(this.roster, this.matchWinnerSide);
      this.enterPhase('matchEnd', MATCH_END_MS);
      return;
    }
    this.round += 1;
    this.resetRound();
    this.pushHud();
  }

  private finishMatch(): void {
    if (this.ended) return;
    this.ended = true;
    const winner: Winner = this.matchWinnerHero ?? 'draw';
    const reason = matchFinishReason(this.match, PLAYERS[this.roster.leftHero].name, PLAYERS[this.roster.rightHero].name, this.matchWinnerSide ?? 'draw');
    const score = heroMap(0);
    const hp = heroMap(0);
    const maxHp = heroMap(0);
    for (const side of SIDES) {
      const hero = sideHero(this.roster, side);
      score[hero] = this.match.totalPoints[side];
      hp[hero] = this.players[side].hp;
      maxHp[hero] = MAX_HP;
    }
    this.hooks.finish(makeResult(score, hp, maxHp, this.roster, reason, winner));
  }

  /**
   * Resolves the current race round from the real facts: escape first, then timeout only when the race
   * clock has actually run out (`timeLeftMs <= 0`), otherwise both cars out. A timeout zeroes the clock
   * (`kind: 'time'`); a both-out round keeps the remaining clock and reports `kind: 'bothOut'`.
   */
  private resolveRoundNow(): boolean {
    const p = this.players;
    const outcome = resolveRaceEnd({
      escaped: null,
      timeLeftMs: this.timeLeftMs,
      leftOut: p.left.out,
      rightOut: p.right.out,
      leftPoints: this.roundPoints.left,
      rightPoints: this.roundPoints.right,
      leftName: PLAYERS[this.roster.leftHero].name,
      rightName: PLAYERS[this.roster.rightHero].name,
    });
    if (!outcome) return false;
    if (outcome.kind === 'time') this.timeLeftMs = 0;
    this.finishRound(outcome, null);
    return true;
  }

  // ---------------------------------------------------------------- update loop

  update(_time: number, delta: number): void {
    const raw = Number.isFinite(delta) ? delta : 0;
    const dt = Math.min(MAX_FRAME_MS, Math.max(0, raw));
    this.elapsedMs += dt;

    switch (this.phase) {
      case 'intro': {
        this.phaseTimeLeftMs = Math.max(0, this.phaseTimeLeftMs - dt);
        if (this.phaseTimeLeftMs <= 0) {
          this.enterPhase('race', this.timeLeftMs);
          this.sfx.engineStart();
        }
        break;
      }
      case 'race': {
        this.updateRace(dt);
        break;
      }
      case 'roundEnd': {
        this.phaseTimeLeftMs = Math.max(0, this.phaseTimeLeftMs - dt);
        if (this.phaseTimeLeftMs <= 0) this.nextRoundOrFinish();
        break;
      }
      case 'matchEnd': {
        this.phaseTimeLeftMs = Math.max(0, this.phaseTimeLeftMs - dt);
        if (this.phaseTimeLeftMs <= 0) this.finishMatch();
        break;
      }
    }

    this.updateFx(dt);
    this.updateVisuals(dt);
    this.pushHud();
  }

  private updateRace(dt: number): void {
    // 1) round clock
    this.timeLeftMs = Math.max(0, this.timeLeftMs - dt);
    const tickSec = Math.ceil(this.timeLeftMs / 1000);
    if (tickSec !== this.lastTickSec) {
      this.lastTickSec = tickSec;
      if (tickSec > 0 && tickSec <= 10) this.sfx.tick(tickSec <= 5);
    }

    // 2) player physics (input edges consumed here; out/escaped cars stay put)
    for (const side of SIDES) {
      const p = this.players[side];
      if (p.iframesMs > 0) p.iframesMs = Math.max(0, p.iframesMs - dt);
      if (p.out || p.escaped) {
        p.jumpQueued = false;
        continue;
      }
      const input = { move: sideAxis(this.held, side), jump: p.jumpQueued };
      p.jumpQueued = false;
      const info = stepCar(p.car, dt, input, SOLIDS);
      if (info.jumped) this.sfx.hop();
      if (info.landed && p.car.vy === 0 && Math.abs(p.car.vx) > 40) this.burstDust(p.car.x, p.car.y + CAR.halfH);
    }

    // 3) pickups (left first when both overlap the same shiitake)
    for (const pk of this.pickups) {
      if (pk.collected) continue;
      for (const side of SIDES) {
        const p = this.players[side];
        if (p.out || p.escaped) continue;
        if (!carTouchesPickup(p.car, pk.spec)) continue;
        this.collectPickup(pk, side);
        break;
      }
    }

    // 4) turtles: chase, move, contact windups
    this.updateTurtles(dt);

    // 5) end-of-round checks: exits first (P1 priority), then timeout, then both cars out
    for (const side of SIDES) {
      const p = this.players[side];
      if (p.out || p.escaped) continue;
      for (const ex of this.exits) {
        if (exitTouched(p.car, ex.spec)) {
          if (this.escapeWith(side, ex.spec)) return;
        }
      }
    }
    if (this.timeLeftMs <= 0) {
      this.resolveRoundNow();
      return;
    }
    if (this.players.left.out && this.players.right.out) {
      this.resolveRoundNow();
    }
  }

  private collectPickup(pk: PickupRuntime, side: Side): void {
    if (pk.collected) return;
    const hero = sideHero(this.roster, side);
    pk.collected = true;
    pk.collectedBy = hero;
    pk.img.setVisible(false);
    const value = pk.spec.value;
    const live: ScorePair = { round: this.roundPoints[side], total: this.match.totalPoints[side] + this.roundPoints[side] };
    const gained = Math.min(9999, Math.max(0, value));
    this.roundPoints[side] = live.round + gained;
    this.spawnFloat(pk.spec.x, pk.spec.y - 16, `+${gained}`, HERO_TEXT_COLOR[hero]);
    this.burstSparkle(pk.spec.x, pk.spec.y, HERO_NUM[hero], 7);
    this.sfx.pickup();
    this.pushHud();
  }

  // ---------------------------------------------------------------- turtles (kinematic waypoint chase)

  private activeHeroes(): { side: Side; hero: PlayerId; p: PlayerRuntime }[] {
    const list: { side: Side; hero: PlayerId; p: PlayerRuntime }[] = [];
    for (const side of SIDES) {
      const p = this.players[side];
      if (!p.out && !p.escaped) list.push({ side, hero: p.hero, p });
    }
    return list;
  }

  private replanTurtle(t: TurtleRuntime): void {
    const heroes = this.activeHeroes();
    t.pursuit = null;
    if (heroes.length === 0) {
      t.targetSide = null;
      t.targetHero = null;
      t.chasing = false;
      if (t.segmentTarget) t.path = [];
      else t.path = [];
      return;
    }
    const fromNode = t.segmentTarget ?? t.node;
    let bestSide: Side | null = null;
    let bestHero: PlayerId | null = null;
    let bestPath: string[] | null = null;
    for (const h of heroes) {
      const targetNode = nearestWaypointId(h.p.car.x, h.p.car.y);
      const found = shortestWaypointPath(this.graph, fromNode, targetNode);
      if (!found) continue;
      if (!bestPath || found.length < bestPath.length) {
        bestPath = found;
        bestSide = h.side;
        bestHero = h.hero;
      }
    }
    t.targetSide = bestSide;
    t.targetHero = bestHero;
    t.chasing = bestPath !== null;
    if (bestPath && bestPath.length > 0) {
      t.path = bestPath.slice(1);
      // Final approach: once the turtle is at (or heading to) the hero's nearest waypoint on the same
      // room floor, it drives straight at the hero's x clamped to that room (so it never walks off a hatch).
      if (bestPath.length === 1 && bestSide) {
        const wp = getWaypoint(bestPath[0]!);
        const p = this.players[bestSide];
        if (wp && Math.abs(p.car.y - wp.y) < 10) {
          const bounds = roomBoundsAt(wp.x, wp.y);
          if (bounds) t.pursuit = { x: Phaser.Math.Clamp(p.car.x, bounds.x0, bounds.x1), y: wp.y };
        }
      }
    } else {
      t.path = [];
    }
  }

  private startTurtleSegment(t: TurtleRuntime, nextId: string): void {
    const from = getWaypoint(t.node) ?? { id: t.node, x: t.x, y: t.y };
    const to = getWaypoint(nextId);
    if (!to) {
      t.segmentTarget = null;
      t.path = [];
      return;
    }
    const edge = (this.graph.get(t.node) ?? []).find((s) => s.to === nextId);
    const dist = Math.hypot(to.x - from.x, to.y - from.y);
    const kind: 'drive' | 'hop' = edge ? edge.kind : Math.abs(to.y - from.y) > 1 ? 'hop' : 'drive';
    t.segmentTarget = nextId;
    t.segKind = kind;
    t.segT = 0;
    t.fromX = from.x;
    t.fromY = from.y;
    t.toX = to.x;
    t.toY = to.y;
    if (Math.abs(to.x - from.x) > 0.5) t.facing = to.x > from.x ? 1 : -1;
    t.segDur = kind === 'drive' ? Math.max(1, (dist / TURTLE_SPEED) * 1000) : Phaser.Math.Clamp((dist / 225) * 1000, 430, 720);
  }

  private updateTurtles(dt: number): void {
    for (const t of this.turtles) {
      if (t.waitMs > 0) {
        const before = t.waitMs;
        t.waitMs = Math.max(0, t.waitMs - dt);
        t.contact.left = 0;
        t.contact.right = 0;
        t.targetSide = null;
        t.targetHero = null;
        t.chasing = false;
        if (before > 0 && t.waitMs === 0) {
          this.sfx.waitOver();
          t.replanMs = 0;
        }
        continue;
      }

      // (re)plan the path to the nearest active hero every TURTLE_REPLAN_MS or when the path runs out
      t.replanMs -= dt;
      if (t.replanMs <= 0 || (!t.segmentTarget && t.path.length === 0)) {
        this.replanTurtle(t);
        t.replanMs = TURTLE_REPLAN_MS;
      }

      // advance along the current segment (or drive straight at the hero in the final approach)
      if (!t.segmentTarget && t.path.length > 0) this.startTurtleSegment(t, t.path[0]!);
      if (t.segmentTarget) {
        t.segT += dt;
        const u = Math.min(1, t.segT / t.segDur);
        if (t.segKind === 'hop') {
          const bump = 16;
          t.x = Phaser.Math.Linear(t.fromX, t.toX, u);
          t.y = Phaser.Math.Linear(t.fromY, t.toY, u) - Math.sin(Math.PI * u) * bump;
        } else {
          t.x = Phaser.Math.Linear(t.fromX, t.toX, u);
          t.y = t.toY;
        }
        if (u >= 1) {
          t.node = t.segmentTarget;
          t.x = t.toX;
          t.y = t.toY;
          t.segmentTarget = null;
          t.segKind = null;
          if (t.path[0] === t.node) t.path.shift();
          if (t.path.length === 0) t.replanMs = 0;
        }
      } else if (t.pursuit) {
        const before = t.x;
        t.x = stepToward(t.x, t.pursuit.x, (TURTLE_SPEED * dt) / 1000);
        t.y = t.pursuit.y;
        if (Math.abs(t.x - before) > 0.001) t.facing = t.x > before ? 1 : -1;
        t.chasing = true;
      }

      // contact windups against each vulnerable hero
      for (const side of SIDES) {
        const p = this.players[side];
        const eligible = !p.out && !p.escaped && p.iframesMs <= 0;
        const overlapping = eligible && rectsOverlap(carBox(t.x, t.y), carBox(p.car.x, p.car.y));
        const prev = t.contact[side];
        const step = advanceContactWindup(prev, overlapping, dt, TURTLE_CONTACT_X_MS);
        t.contact[side] = step.ms;
        if (prev === 0 && step.ms > 0) this.sfx.alarm();
        if (step.triggered) {
          const dir = Math.sign(p.car.x - t.x) || -p.car.facing;
          const survived = this.damagePlayer(side, TURTLE_DAMAGE, 'turtle');
          if (survived && !p.out) {
            p.car.vx = dir * PLAYER_RECOIL_VX;
            p.car.vy = PLAYER_RECOIL_VY;
            p.car.grounded = false;
          }
          t.contact.left = 0;
          t.contact.right = 0;
          t.waitMs = TURTLE_WAIT_Y_MS;
          t.targetSide = null;
          t.targetHero = null;
          t.chasing = false;
          break;
        }
      }
    }
  }

  // ---------------------------------------------------------------- debug hooks (dev only, called through index.ts)

  private hasLiveRound(): boolean {
    return !this.ended && (this.phase === 'intro' || this.phase === 'race' || this.phase === 'roundEnd');
  }

  debugSnapshot(paused: boolean): GoldMountainSnapshot {
    const cum = this.cumulative();
    const playersSnap: PlayerSnapshot[] = SIDES.map((side) => {
      const p = this.players[side];
      const contactMs = this.turtles.reduce((m, t) => Math.max(m, t.contact[side]), 0);
      return {
        id: p.hero,
        side,
        tag: p.tag,
        x: p.car.x,
        y: p.car.y,
        vx: p.car.vx,
        vy: p.car.vy,
        grounded: p.car.grounded,
        alive: !p.out,
        out: p.out,
        escaped: p.escaped,
        facing: p.car.facing,
        hp: p.hp,
        iframesMs: p.iframesMs,
        contactMs,
        touchingExit: !p.out && !p.escaped && this.exits.some((e) => exitTouched(p.car, e.spec)),
        driverVisible: p.driver.visible && p.driver.alpha > 0.2,
      };
    });
    return {
      phase: this.phase,
      round: this.round,
      phaseTimeLeftMs: this.phaseTimeLeftMs,
      timeLeftMs: this.timeLeftMs,
      timeLimitMs: this.timeLimitMs,
      difficulty: this.cfg.difficulty,
      leftHero: this.roster.leftHero,
      rightHero: this.roster.rightHero,
      sides: { left: this.roster.leftHero, right: this.roster.rightHero },
      heroControls: {
        [this.roster.leftHero]: { move: 'Drive', jump: 'Hop', attack: '' },
        [this.roster.rightHero]: { move: 'Drive', jump: 'Hop', attack: '' },
      },
      wins: this.heroPoints(this.match.roundWins),
      roundWins: { ...this.match.roundWins },
      totalPoints: this.heroPoints(cum),
      totals: cum,
      roundPoints: this.heroPoints(this.roundPoints),
      hp: this.heroPoints(this.currentHp()),
      maxHp: this.heroPoints({ left: MAX_HP, right: MAX_HP }),
      players: playersSnap,
      turtles: this.turtles.map((t) => ({
        id: t.spec.id,
        name: t.spec.name,
        x: t.x,
        y: t.y,
        node: t.node,
        next: t.segmentTarget,
        waitMs: t.waitMs,
        chasing: t.chasing && t.waitMs <= 0,
        targetId: t.targetHero,
        contactWith: SIDES.filter((s) => t.contact[s] > 0),
        contactMs: { ...t.contact },
        path: [...t.path],
        pursuing: t.pursuit !== null && t.waitMs <= 0,
      })),
      pickups: this.pickups.map((pk) => ({
        id: pk.spec.id,
        x: pk.spec.x,
        y: pk.spec.y,
        value: pk.spec.value,
        collected: pk.collected,
        collectedBy: pk.collectedBy,
      })),
      exits: this.exits.map((e) => ({
        id: e.spec.id,
        label: e.spec.label,
        x: e.spec.x,
        y: e.spec.y,
        level: e.spec.level,
        room: e.spec.room,
        rect: { ...e.spec.rect },
      })),
      matchWinner: this.matchWinnerHero,
      lastRoundReason: this.lastRoundReason,
      roundHistory: this.roundHistory.map((r) => ({ ...r })),
      paused,
      ended: this.ended,
      matchOver: this.matchWinnerSide !== null,
      constants: {
        contactXMs: TURTLE_CONTACT_X_MS,
        waitYMs: TURTLE_WAIT_Y_MS,
        iframesMs: PLAYER_IFRAMES_MS,
        pickupPoints: PICKUPS[0]!.value,
        roundsToWin: ROUNDS_TO_WIN,
        maxRounds: MAX_ROUNDS,
        maxHp: MAX_HP,
      },
    };
  }

  private sidePlayer(hero: PlayerId): PlayerRuntime | null {
    const side = heroSide(this.roster, hero);
    return side ? this.players[side] : null;
  }

  /** Debug teleport guard: inside the play bounds and clear of rock (other cars/karts may overlap on purpose). */
  private positionFree(x: number, y: number): boolean {
    if (x < CAR_BOUNDS.minX || x > CAR_BOUNDS.maxX || y < CAR_BOUNDS.minY || y > CAR_BOUNDS.maxY) return false;
    return !SOLIDS.some((s) => rectsOverlap(carBox(x, y), s));
  }

  debugPlacePlayer(hero: PlayerId, x: number, y: number): boolean {
    const p = this.sidePlayer(hero);
    if (!p || !this.hasLiveRound() || this.phase === 'matchEnd') return false;
    if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
    const nx = Phaser.Math.Clamp(x, CAR_BOUNDS.minX, CAR_BOUNDS.maxX);
    const ny = Phaser.Math.Clamp(y, CAR_BOUNDS.minY, CAR_BOUNDS.maxY);
    if (!this.positionFree(nx, ny)) return false;
    p.car.x = nx;
    p.car.y = ny;
    p.car.vx = 0;
    p.car.vy = 0;
    p.car.grounded = false;
    p.car.coyoteMs = 0;
    p.car.jumpBufferMs = 0;
    p.iframesMs = 0;
    for (const t of this.turtles) t.contact[p.side] = 0;
    return true;
  }

  debugEnterExit(hero: PlayerId, exitId?: string): boolean {
    const p = this.sidePlayer(hero);
    if (!p || this.phase !== 'race' || p.out || p.escaped) return false;
    let exit: ExitSpec | undefined;
    if (exitId !== undefined) {
      exit = EXITS.find((e) => e.id === exitId || e.label.toLowerCase() === exitId.toLowerCase());
    } else {
      let best = Infinity;
      for (const e of EXITS) {
        const d = Math.abs(e.x - p.car.x) + Math.abs(e.y - CAR.halfH - p.car.y);
        if (d < best) {
          best = d;
          exit = e;
        }
      }
    }
    if (!exit) return false;
    p.car.x = exit.x;
    p.car.y = exit.y - CAR.halfH;
    p.car.vx = 0;
    p.car.vy = 0;
    p.car.grounded = true;
    return this.escapeWith(p.side, exit);
  }

  debugCollectPickup(id: string, hero?: PlayerId): boolean {
    if (this.phase !== 'race') return false;
    const pk = this.pickups.find((x) => x.spec.id === id);
    if (!pk || pk.collected) return false;
    const side = hero !== undefined ? heroSide(this.roster, hero) : 'left';
    if (!side) return false;
    const p = this.players[side];
    if (p.out || p.escaped) return false;
    this.collectPickup(pk, side);
    return true;
  }

  debugDamagePlayer(hero: PlayerId, amount: number): boolean {
    const p = this.sidePlayer(hero);
    if (!p || this.phase !== 'race' || p.out || p.escaped) return false;
    if (!Number.isFinite(amount) || amount <= 0) return false;
    return this.damagePlayer(p.side, amount, 'debug');
  }

  private findTurtle(id: string): TurtleRuntime | null {
    const key = String(id).toLowerCase();
    return (
      this.turtles.find((t) => t.spec.id === key) ??
      this.turtles.find((t) => t.spec.name.toLowerCase() === key) ??
      (Number.isInteger(Number(id)) ? this.turtles[Number(id)] ?? null : null)
    );
  }

  debugPlaceTurtle(id: string, x: number, y: number): boolean {
    const t = this.findTurtle(id);
    if (!t || !this.hasLiveRound() || this.phase === 'matchEnd') return false;
    if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
    const nx = Phaser.Math.Clamp(x, CAR_BOUNDS.minX, CAR_BOUNDS.maxX);
    const ny = Phaser.Math.Clamp(y, CAR_BOUNDS.minY, CAR_BOUNDS.maxY);
    if (!this.positionFree(nx, ny)) return false;
    t.x = nx;
    t.y = ny;
    t.node = nearestWaypointId(nx, ny);
    t.path = [];
    t.segmentTarget = null;
    t.segKind = null;
    t.pursuit = null;
    t.replanMs = 0;
    t.contact = { left: 0, right: 0 };
    return true;
  }

  debugSetTurtleWait(id: string, ms: number): boolean {
    const t = this.findTurtle(id);
    if (!t || this.ended || !Number.isFinite(ms)) return false;
    t.waitMs = Phaser.Math.Clamp(ms, 0, TURTLE_WAIT_Y_MS);
    if (t.waitMs === 0) {
      t.replanMs = 0;
      t.contact = { left: 0, right: 0 };
    }
    return true;
  }

  debugSetPhaseTimeLeft(ms: number): boolean {
    if (this.ended || !Number.isFinite(ms)) return false;
    let max = INTRO_MS;
    let value = ms;
    if (this.phase === 'race') {
      max = this.timeLimitMs;
      value = Math.max(0, ms);
      this.timeLeftMs = Math.min(max, value);
      this.lastTickSec = -1;
    } else if (this.phase === 'intro') {
      this.phaseTimeLeftMs = Math.min(max, Math.max(0, ms));
      return true;
    } else if (this.phase === 'roundEnd') {
      this.phaseTimeLeftMs = Math.min(ROUND_END_MS, Math.max(0, ms));
      return true;
    } else {
      this.phaseTimeLeftMs = Math.min(MATCH_END_MS, Math.max(0, ms));
      return true;
    }
    return true;
  }

  debugForceRoundWinner(heroOrDraw: PlayerId | 'draw'): boolean {
    if (this.phase !== 'race') return false;
    const lName = PLAYERS[this.roster.leftHero].name;
    const rName = PLAYERS[this.roster.rightHero].name;
    if (heroOrDraw === 'draw') {
      const outcome = resolveRound({
        escaped: null,
        timeUp: true,
        leftOut: false,
        rightOut: false,
        leftPoints: 0,
        rightPoints: 0,
        leftName: lName,
        rightName: rName,
      });
      if (!outcome) return false;
      outcome.kind = 'time';
      outcome.winner = 'draw';
      outcome.leftPoints = this.roundPoints.left;
      outcome.rightPoints = this.roundPoints.right;
      outcome.reason = `Draw round — shiitake points level at ${this.roundPoints.left}–${this.roundPoints.right}.`;
      outcome.banner = "TIME'S UP!";
      this.roundPoints = { left: 0, right: 0 };
      this.finishRound(outcome, null);
      return true;
    }
    const side = heroSide(this.roster, heroOrDraw);
    if (!side) return false;
    const outcome = resolveRound({
      escaped: side,
      timeUp: false,
      leftOut: this.players.left.out,
      rightOut: this.players.right.out,
      leftPoints: this.roundPoints.left,
      rightPoints: this.roundPoints.right,
      leftName: lName,
      rightName: rName,
    });
    if (!outcome) return false;
    this.players[side].escaped = true;
    this.players[side].car.vx = 0;
    this.players[side].car.vy = 0;
    this.finishRound(outcome, null);
    return true;
  }

  /**
   * Forces the real timeout path right now: zeroes the race clock, then resolves through the normal
   * timeout/points rules (`kind: 'time'`, overlay `TIME'S UP!`). A natural both-out round while time
   * remains resolves as `kind: 'bothOut'` without calling this hook.
   */
  debugResolveRoundNow(): boolean {
    if (this.phase !== 'race') return false;
    this.timeLeftMs = 0;
    this.lastTickSec = -1;
    return this.resolveRoundNow();
  }

  // ---------------------------------------------------------------- fx

  private addFx(
    obj: Phaser.GameObjects.Image | Phaser.GameObjects.Text,
    vx: number,
    vy: number,
    gravity: number,
    lifeMs: number,
    spin = 0,
    fade = true,
  ): void {
    this.fx.push({ obj, vx, vy, gravity, ageMs: 0, lifeMs, spin, fade, baseAlpha: obj.alpha });
  }

  private spawnFloat(x: number, y: number, text: string, color: string): void {
    const t = this.add
      .text(Phaser.Math.Clamp(x, 40, VIEW_W - 40), y, text, {
        fontFamily: FONT,
        fontSize: '12px',
        color,
        stroke: '#1b140d',
        strokeThickness: 4,
      })
      .setOrigin(0.5)
      .setDepth(D_FLOAT);
    this.addFx(t, 0, -62, 0, 780, 0, true);
  }

  private burstSparkle(x: number, y: number, tint: number, count: number): void {
    for (let i = 0; i < count; i += 1) {
      const a = (Math.PI * 2 * i) / count + 0.3;
      const sp = 60 + (i % 3) * 28;
      const img = this.add.image(x, y, TEX.sparkle).setDepth(D_FX).setTint(i % 2 === 0 ? 0xffe27a : tint).setScale(0.6);
      this.addFx(img, Math.cos(a) * sp, Math.sin(a) * sp - 30, 200, 420, 4, true);
    }
    const ring = this.add.image(x, y, TEX.ring).setDepth(D_FX).setTint(tint).setScale(0.4).setAlpha(0.9);
    this.fx.push({ obj: ring, vx: 0, vy: 0, gravity: 0, ageMs: 0, lifeMs: 320, spin: 0, fade: true, baseAlpha: 0.9 });
  }

  private burstDust(x: number, y: number): void {
    const img = this.add.image(x, y, TEX.smoke).setDepth(D_FX).setAlpha(0.45).setScale(0.7);
    this.addFx(img, 0, -20, 0, 240, 0, true);
  }

  private burstSmoke(x: number, y: number, count: number): void {
    for (let i = 0; i < count; i += 1) {
      const img = this.add.image(x + ((i * 13) % 30) - 15, y, TEX.smoke).setDepth(D_FX).setAlpha(0.7).setScale(0.7 + (i % 3) * 0.2);
      this.addFx(img, ((i % 5) - 2) * 22, -50 - (i % 4) * 16, -10, 620 + (i % 3) * 120, 0, true);
    }
  }

  private burstConfetti(x: number, y: number, count: number): void {
    for (let i = 0; i < count; i += 1) {
      const img = this.add
        .image(x, y, TEX.confetti)
        .setDepth(D_FX + 2)
        .setTint(CONFETTI_COLORS[i % CONFETTI_COLORS.length]!)
        .setScale(0.8 + (i % 3) * 0.25);
      const vx = ((i * 37) % 420) - 210;
      const vy = -160 - ((i * 53) % 330);
      this.addFx(img, vx, vy, 900, 1150 + ((i * 29) % 550), ((i % 5) - 2) * 4.5, true);
    }
  }

  private updateFx(dt: number): void {
    for (let i = this.fx.length - 1; i >= 0; i -= 1) {
      const f = this.fx[i]!;
      f.ageMs += dt;
      f.vy += f.gravity * (dt / 1000);
      f.obj.x += f.vx * (dt / 1000);
      f.obj.y += f.vy * (dt / 1000);
      f.obj.rotation += f.spin * (dt / 1000);
      const t = Math.min(1, f.ageMs / f.lifeMs);
      if (f.fade) f.obj.alpha = f.baseAlpha * (1 - t);
      if (f.obj instanceof Phaser.GameObjects.Image && f.obj.texture.key === TEX.ring) f.obj.setScale(0.4 + t * 0.7);
      if (f.ageMs >= f.lifeMs) {
        f.obj.destroy();
        this.fx.splice(i, 1);
      }
    }
  }

  // ---------------------------------------------------------------- visuals

  private updateVisuals(dt: number): void {
    const t = this.elapsedMs;
    // twinkles
    for (const tw of this.twinkles) {
      const ph = tw.getData('phase') as number;
      const s = 0.5 + 0.35 * Math.sin(t * 0.0035 + ph);
      tw.setAlpha(0.25 + 0.55 * Math.max(0, Math.sin(t * 0.0028 + ph)));
      tw.setScale(s);
      tw.rotation = Math.sin(t * 0.001 + ph) * 0.4;
    }
    // exits glow pulse
    for (const ex of this.exits) {
      const ph = ex.label.getData('phase') as number;
      ex.glow.setAlpha(0.45 + 0.25 * Math.sin(t * 0.004 + ph));
      ex.glow.setScale(0.9 + 0.06 * Math.sin(t * 0.004 + ph));
      ex.label.y = ex.spec.y - 95 + Math.sin(t * 0.004 + ph) * 1.5;
    }
    // pickups bob
    for (const pk of this.pickups) {
      if (pk.collected) continue;
      pk.img.y = pk.spec.y + Math.sin(t * 0.0042 + pk.phase) * 3;
      pk.img.rotation = Math.sin(t * 0.003 + pk.phase) * 0.07;
    }
    this.updatePlayerVisuals(dt);
    this.updateTurtleVisuals();
    this.updateUiVisuals();
  }

  private updatePlayerVisuals(dt: number): void {
    const t = this.elapsedMs;
    for (const side of SIDES) {
      const p = this.players[side];
      // contact state (max windup across turtles against this hero)
      let worst = 0;
      for (const tr of this.turtles) worst = Math.max(worst, tr.contact[side]);
      p.inContact = worst > 0 && !p.out && !p.escaped;

      if (p.escaped) {
        p.ribbon.setVisible(false);
        p.tele.clear();
        p.nameText.setVisible(false);
        p.outChip.setVisible(false);
        // surface celebration (bounce on the summit road)
        p.popMs += dt;
        const x = p.escapedAtX ?? 640;
        const bounce = Math.abs(Math.sin(p.popMs * 0.009)) * 26 * Math.max(0, 1 - p.popMs / 2600);
        const sx = x + Math.sin(p.popMs * 0.004) * 26 * Math.max(0, 1 - p.popMs / 2200);
        p.surfaceRibbon.setVisible(true);
        p.surfaceRibbon.setPosition(sx, SURFACE_Y - CAR.halfH + CAR_SPRITE_OFFSET_Y * SURFACE_SCALE - bounce + 4);
        const pop = Math.min(1, p.popMs / 260);
        p.surfaceRibbon.setScale(SURFACE_SCALE * 0.55 + 0.45 * pop);
        p.surfaceRibbon.rotation = Math.sin(p.popMs * 0.012) * 0.12;
        p.surfaceRibbon.scaleX = Math.abs(p.surfaceRibbon.scaleX) * p.car.facing;
        const sa = DRIVER_ANCHORS[p.hero];
        p.surfaceDriver.setPosition((sa.fx - 0.5) * carDisplayWidth(p.hero), (sa.fy - 0.5) * CAR_DRAW_H);
        continue;
      }

      p.surfaceRibbon.setVisible(false);
      p.ribbon.setVisible(true);
      const floorY = p.car.y + CAR.halfH;
      const ribbonY = p.car.y + CAR_SPRITE_OFFSET_Y;
      // tilt: nose up while rising, nose down while falling, slight lean with speed on the ground
      let targetTilt: number;
      if (p.out) targetTilt = 0;
      else if (!p.car.grounded) targetTilt = Phaser.Math.Clamp(p.car.vy / 900, -1, 1) * 0.2;
      else targetTilt = -Phaser.Math.Clamp(p.car.vx / CAR.maxSpeed, -1, 1) * 0.045;
      p.tilt += (targetTilt - p.tilt) * Math.min(1, dt / 80);
      const wiggle = p.inContact ? Math.sin(t * 0.06) * 2.4 : 0;
      p.ribbon.setPosition(p.car.x + wiggle, ribbonY);
      p.ribbon.rotation = p.tilt;
      p.ribbon.scaleX = p.car.facing;
      p.ribbon.scaleY = 1;
      // driver overlay at the cockpit anchor, never above the slab clip line
      const a = DRIVER_ANCHORS[p.hero];
      const dispW = carDisplayWidth(p.hero);
      const dx = (a.fx - 0.5) * dispW;
      const desired = (a.fy - 0.5) * CAR_DRAW_H;
      const capped = Math.max(desired, floorY - DRIVER_TOP_LIMIT - ribbonY);
      p.driver.setPosition(dx, capped);
      p.driver.setDisplaySize(DRIVER_SIZE, DRIVER_SIZE);
      if (p.out) {
        p.driver.setPosition(dx - 4, capped + 6);
        p.driver.setRotation(-0.32);
      } else {
        p.driver.setRotation(0);
      }

      // tints / blink / out smoke
      if (p.out) {
        p.sprite.setTint(0x5d5966);
        p.driver.setTint(0x8a8792);
        p.sprite.setAlpha(1);
        p.driver.setAlpha(1);
        p.smokeMs -= dt;
        if (p.smokeMs <= 0) {
          p.smokeMs = 170;
          const sm = this.add.image(p.car.x + ((Math.floor(t / 170) % 3) - 1) * 10, p.car.y - 44, TEX.smoke).setDepth(D_FX).setAlpha(0.75).setScale(0.85);
          this.addFx(sm, 12, -46, -8, 760, 0, true);
          const fl = this.add.image(p.car.x + ((Math.floor(t / 110) % 2) ? 12 : -12), p.car.y - 26, TEX.flame).setDepth(D_FX + 1).setScale(0.9);
          this.addFx(fl, 0, -34, 0, 300, 0, true);
        }
      } else {
        p.driver.clearTint();
        if (p.inContact) {
          const flash = Math.floor(t / 90) % 2 === 0;
          p.sprite.setTint(flash ? 0xff9d9d : 0xffffff);
          p.driver.setTint(flash ? 0xff9d9d : 0xffffff);
        } else {
          p.sprite.setTint(0xffffff);
        }
        if (p.iframesMs > 0) {
          const blink = Math.floor(t / 70) % 2 === 0;
          p.sprite.setAlpha(blink ? 0.4 : 1);
          p.driver.setAlpha(blink ? 0.4 : 1);
        } else {
          p.sprite.setAlpha(1);
          p.driver.setAlpha(1);
        }
      }

      // nameplate + out tag
      const nx = Phaser.Math.Clamp(p.car.x, 70, VIEW_W - 70);
      const nameY = Math.max(78, p.car.y - 106);
      p.nameText.setVisible(true).setPosition(nx, nameY);
      p.nameText.setAlpha(p.iframesMs > 0 ? 0.75 : 1);
      if (p.out) {
        p.outChip.setVisible(true).setPosition(nx, nameY - 4);
        p.outChip.setAlpha(0.82 + 0.18 * Math.sin(t * 0.012));
      } else {
        p.outChip.setVisible(false);
      }

      // contact telegraph above the hero: red bar filling while a turtle holds contact
      p.tele.clear();
      if (p.inContact) {
        const prog = contactProgress(worst, TURTLE_CONTACT_X_MS);
        const bx = nx - 30;
        const by = nameY - 28;
        p.tele.fillStyle(0x140d14, 0.9);
        p.tele.fillRect(bx - 2, by - 2, 64, 14);
        p.tele.fillStyle(0x3a1f22, 1);
        p.tele.fillRect(bx, by, 60, 10);
        p.tele.fillStyle(0xff4a3a, 1);
        p.tele.fillRect(bx, by, Math.round(60 * prog), 10);
        p.tele.fillStyle(0xffd0c0, 1);
        p.tele.fillRect(bx, by, Math.round(60 * prog), 3);
        p.tele.lineStyle(1, 0xffffff, 0.8);
        p.tele.strokeRect(bx - 1, by - 1, 62, 12);
      }
    }
  }

  private updateTurtleVisuals(): void {
    const t = this.elapsedMs;
    for (const tr of this.turtles) {
      const waiting = tr.waitMs > 0;
      tr.kart.setPosition(tr.x, tr.y - 6);
      tr.kart.scaleX = tr.facing * 0.92;
      tr.kart.scaleY = 0.92;
      if (tr.segKind === 'hop' && tr.segmentTarget) {
        const u = Math.min(1, tr.segT / tr.segDur);
        tr.kart.rotation = Math.cos(Math.PI * u) * 0.3 * tr.facing;
      } else if (waiting) {
        tr.kart.rotation = Math.sin(t * 0.02 + tr.idx) * 0.16;
      } else {
        tr.kart.rotation = 0;
      }
      tr.kart.setDepth(D_TURTLE + tr.y * 0.01);
      tr.bars.clear();
      // dizzy stars + WAIT bubble while waiting
      if (waiting) {
        tr.kart.setTint(0xfff0b0);
        tr.bubble.setVisible(true).setText('WAIT').setBackgroundColor('#ffd23f').setColor('#3a2208');
        tr.bubble.setPosition(tr.x, tr.y - 62);
        const remain = waitProgress(tr.waitMs, TURTLE_WAIT_Y_MS);
        tr.stars.forEach((s, i) => {
          const a = t * 0.006 + (i * Math.PI * 2) / 3;
          s.setVisible(true).setPosition(tr.x + Math.cos(a) * 24, tr.y - 50 + Math.sin(a) * 7);
          s.rotation = t * 0.006;
        });
        tr.bars.fillStyle(0x140d14, 0.9);
        tr.bars.fillRect(tr.x - 28, tr.y - 58 - 12, 56, 9);
        tr.bars.fillStyle(0xffd23f, 1);
        tr.bars.fillRect(tr.x - 26, tr.y - 58 - 10, Math.round(52 * remain), 5);
      } else {
        tr.kart.clearTint();
        tr.stars.forEach((s) => s.setVisible(false));
        let anyContact = false;
        let prog = 0;
        SIDES.forEach((side) => {
          const ms = tr.contact[side];
          if (ms > 0) {
            anyContact = true;
            prog = Math.max(prog, contactProgress(ms, TURTLE_CONTACT_X_MS));
          }
        });
        if (anyContact) {
          tr.bubble.setVisible(true).setText('!').setBackgroundColor('#ff5a4a').setColor('#2a0a0a');
          tr.bubble.setPosition(tr.x, tr.y - 62);
          tr.bubble.setScale(1 + 0.12 * Math.sin(t * 0.03));
          const shake = Math.sin(t * 0.07) * 1.6;
          tr.kart.x += shake;
          tr.bars.fillStyle(0x140d14, 0.9);
          tr.bars.fillRect(tr.x - 30, tr.y - 76, 60, 13);
          tr.bars.fillStyle(0x3a1f22, 1);
          tr.bars.fillRect(tr.x - 28, tr.y - 74, 56, 9);
          tr.bars.fillStyle(0xff4a3a, 1);
          tr.bars.fillRect(tr.x - 28, tr.y - 74, Math.round(56 * prog), 9);
          tr.bars.fillStyle(0xffd0c0, 1);
          tr.bars.fillRect(tr.x - 28, tr.y - 74, Math.round(56 * prog), 3);
        } else {
          tr.bubble.setVisible(false);
          tr.bubble.setScale(1);
        }
      }
    }
  }

  private updateUiVisuals(): void {
    const p = 1 - this.phaseTimeLeftMs / INTRO_MS;
    if (this.phase === 'intro') {
      const inA = Math.min(1, p / 0.16);
      const outA = p > 0.82 ? Math.max(0, 1 - (p - 0.82) / 0.18) : 1;
      this.introBanner.setAlpha(Math.min(1, inA) * outA);
      this.introBanner.setScale(0.86 + 0.14 * Math.min(1, p / 0.16));
      this.introBanner.y = 300 - 10 * Math.max(0, (p - 0.82) / 0.18);
    }
    if (this.phase === 'matchEnd') {
      const q = 1 - this.phaseTimeLeftMs / MATCH_END_MS;
      this.matchBanner.setAlpha(Math.min(1, q / 0.15));
      this.matchBanner.setScale(0.85 + 0.15 * Math.min(1, q / 0.15));
    }
    // chips (blocky round-win pips: filled = round won, hollow = still to win)
    const l = this.players.left;
    const r = this.players.right;
    this.layoutChip(this.chips.left, l.hero, this.match.roundWins.left, this.roundPoints.left, l.out);
    this.layoutChip(this.chips.right, r.hero, this.match.roundWins.right, this.roundPoints.right, r.out);
    this.roundChip.setText(roundChipText(this.round, this.phase));
  }

  // ---------------------------------------------------------------- shutdown

  shutdownScene(): void {
    this.detachInput();
    for (const f of this.fx) f.obj.destroy();
    this.fx = [];
    this.turtles = [];
    this.pickups = [];
    this.exits = [];
    this.twinkles = [];
  }
}
