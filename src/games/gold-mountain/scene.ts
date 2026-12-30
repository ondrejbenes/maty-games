import Phaser from 'phaser';
import type { Difficulty, HudState, PlayerId, Winner } from '../../engine/types';
import { PLAYERS } from '../../engine/config';
import { makeResult } from '../../engine/result';
import {
  CAR_SIDE_H,
  GOLD_TWINKLES,
  PICKUP_SCALE,
  TEX,
  buildTextures,
} from './art';
import type { Sfx } from './sfx';
import {
  CAR_SPEED,
  CONTACT_DIST,
  MATCH_END_MS,
  CELL_H,
  CELL_W,
  COLS,
  EXITS,
  EXIT_RADIUS,
  GAMEPLAY_KEY_CODES,
  GRID_X,
  GRID_Y,
  INTRO_HINTS,
  INTRO_MS,
  MAX_HP,
  MAX_ROUNDS,
  PICKUPS,
  PICKUP_POINTS,
  PICKUP_RADIUS,
  PLAYER_IFRAMES_MS,
  PLAYER_RECOIL_PX,
  RECOIL_DECAY_MS,
  ROUNDS_TO_WIN,
  ROUND_END_MS,
  ROWS,
  SIDES,
  STARTS,
  SURFACE_Y,
  TIME_LIMITS_MS,
  TURTLE_CONTACT_X_MS,
  TURTLE_DAMAGE,
  TURTLE_RECOIL_PX,
  TURTLE_SPEED,
  TURTLE_STARTS,
  TURTLE_WAIT_Y_MS,
  VIEW_H,
  VIEW_W,
  advanceContactWindup,
  advanceTurtleWait,
  applyRoundOutcome,
  bufferTap,
  buildHud,
  clearTapBuffer,
  collectPickupScore,
  contactProgress,
  createTapBuffer,
  createWalker,
  decideMatchWinner,
  distBetween,
  firstStepTowards,
  heroMap,
  heroSide,
  initialMatchState,
  isMatchDecided,
  isTurtleWaiting,
  keyToSideDir,
  matchFinishReason,
  nearestCell,
  pickDirFromHeld,
  resolveRaceEnd,
  roundChipText,
  sideHero,
  stepBufferedWalker,
  stepWalker,
  waitProgress,
  walkerFacing,
  walkerMoving,
  walkerView,
  walkersInContact,
  winPips,
  type Dir,
  type ExitSpec,
  type Facing,
  type MatchState,
  type Phase,
  type PickupSpec,
  type RoundKind,
  type RoundOutcome,
  type ScorePair,
  type TapBuffer,
  type Side,
  type ViewKind,
  type WalkerState,
} from './rules';

export const SCENE_KEY = 'gold-mountain';

const FONT = '"Press Start 2P", monospace';
/** Longest frame step the simulation takes; longer hitches are dropped instead of teleporting anything. */
const MAX_FRAME_MS = 100;

/** Depth bands: bg 0, twinkles 4, exit glow 9, pipes 10, pickups 12, turtles 14, cars 22, fg 40, surface 46, nameplates 60, telegraphs 72, floaters 80, FX 84, chips 100, banners 118+. */
const D_BG = 0;
const D_TWINKLE = 4;
const D_GLOW = 9;
const D_PIPE = 10;
const D_PICKUP = 12;
const D_TURTLE = 14;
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

const HERO_TEXT_COLOR: Record<PlayerId, string> = {
  mario: '#ff8f8f',
  luigi: '#9be59a',
  peach: '#ffb0dc',
  daisy: '#ffd27a',
  bowser: '#ffb36b',
  waluigi: '#c9a8ff',
};
const HERO_NUM: Record<PlayerId, number> = {
  mario: 0xe53935,
  luigi: 0x2e9e3e,
  peach: 0xff86c2,
  daisy: 0xffb52e,
  bowser: 0xe8812c,
  waluigi: 0x9d6bff,
};
const CONFETTI_COLORS = [0xff86c2, 0xffd23f, 0x7fe0ff, 0x9be07a, 0xffffff, 0xff9a4a, 0x9d6bff, 0xe8812c];
const SURFACE_SCALE = 0.9;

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
  col: number;
  row: number;
  x: number;
  y: number;
  dir: Dir | null;
  viewDir: Dir;
  view: ViewKind;
  moving: boolean;
  facing: Facing;
  alive: boolean;
  out: boolean;
  escaped: boolean;
  hp: number;
  score: number;
  iframesMs: number;
  contactMs: number;
  touchingExit: boolean;
  driverVisible: boolean;
}

export interface TurtleSnapshot {
  id: string;
  name: string;
  color: number;
  col: number;
  row: number;
  x: number;
  y: number;
  dir: Dir | null;
  viewDir: Dir;
  view: ViewKind;
  moving: boolean;
  facing: Facing;
  state: 'chase' | 'wait' | 'idle';
  waitMs: number;
  chasing: boolean;
  targetId: PlayerId | null;
  targetSide: Side | null;
  contactWith: Side[];
  contact: Side[];
  contactMs: { left: number; right: number };
  nextCol: number;
  nextRow: number;
  progress: number;
}

export interface MazeSnapshot {
  cols: number;
  rows: number;
  cellW: number;
  cellH: number;
  gridX: number;
  gridY: number;
  starts: Record<Side, { col: number; row: number; x: number; y: number; dir: Dir }>;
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
  roster: { leftHero: PlayerId; rightHero: PlayerId };
  heroControls: Record<string, { move: string; jump: string; attack: string }>;
  wins: Record<PlayerId, number>;
  roundWins: { left: number; right: number };
  points: Record<PlayerId, number>;
  totalPoints: Record<PlayerId, number>;
  totals: { left: number; right: number };
  roundPoints: Record<PlayerId, number>;
  hp: Record<PlayerId, number>;
  maxHp: Record<PlayerId, number>;
  players: PlayerSnapshot[];
  turtles: TurtleSnapshot[];
  pickups: { id: string; col: number; row: number; x: number; y: number; value: number; collected: boolean; collectedBy: PlayerId | null }[];
  exits: { id: string; label: string; col: number; row: number; x: number; y: number }[];
  maze: MazeSnapshot;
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
    carSpeed: number;
    turtleSpeed: number;
    contactDist: number;
    exitRadius: number;
    pickupRadius: number;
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

interface Recoil {
  dx: number;
  dy: number;
  ms: number;
  total: number;
}

interface PlayerRuntime {
  side: Side;
  hero: PlayerId;
  tag: 'P1' | 'P2';
  walker: WalkerState;
  hp: number;
  out: boolean;
  escaped: boolean;
  iframesMs: number;
  inContact: boolean;
  escapedAtX: number | null;
  surfaceFacing: Facing;
  recoil: Recoil | null;
  // visuals
  img: Phaser.GameObjects.Image;
  surfaceImg: Phaser.GameObjects.Image;
  nameText: Phaser.GameObjects.Text;
  outChip: Phaser.GameObjects.Text;
  tele: Phaser.GameObjects.Graphics;
  smokeMs: number;
  popMs: number;
}

interface TurtleRuntime {
  idx: number;
  spec: (typeof TURTLE_STARTS)[number];
  walker: WalkerState;
  waitMs: number;
  contact: Record<Side, number>;
  targetSide: Side | null;
  targetHero: PlayerId | null;
  chasing: boolean;
  recoil: Recoil | null;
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

  // input
  private heldOrder: string[] = [];
  private readonly taps: Record<Side, TapBuffer> = { left: createTapBuffer(), right: createTapBuffer() };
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
  }

  // ---------------------------------------------------------------- setup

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
      .text(880, 90, 'GOLD MOUNTAIN', { fontFamily: FONT, fontSize: '13px', color: '#ffe9a8', stroke: '#2a1406', strokeThickness: 4 })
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
        .image(spec.x, spec.y, TEX.pipeGlow)
        .setDepth(D_GLOW)
        .setAlpha(0.55)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setScale(0.82);
      const pipe = this.add.image(spec.x, spec.y, TEX.pipe).setOrigin(0.5, 0.5).setDepth(D_PIPE);
      const label = this.add
        .text(spec.x, 143, spec.label, {
          fontFamily: FONT,
          fontSize: '8px',
          color: '#1d2a10',
          backgroundColor: '#ffe066',
          padding: { x: 4, y: 2 },
        })
        .setOrigin(0.5, 0.5)
        .setDepth(D_PIPE + 1);
      label.setData('phase', i * 0.9);
      this.exits.push({ spec, pipe, glow, label });
    });
  }

  private buildPickups(): void {
    PICKUPS.forEach((spec, i) => {
      const img = this.add.image(spec.x, spec.y, TEX.shiitake).setDepth(D_PICKUP).setScale(PICKUP_SCALE);
      this.pickups.push({ spec, img, collected: false, collectedBy: null, phase: i * 0.7 });
    });
  }

  private buildPlayers(): void {
    const make = (side: Side): PlayerRuntime => {
      const hero = sideHero(this.roster, side);
      const start = STARTS[side];
      const walker = createWalker(start.col, start.row, start.dir);
      const img = this.add.image(start.x, start.y, TEX.car(hero, 'side')).setDepth(D_CAR).setOrigin(0.5, 0.5);
      const surfaceImg = this.add
        .image(640, SURFACE_Y - CAR_SIDE_H / 2, TEX.car(hero, 'side'))
        .setDepth(D_SURFACE)
        .setOrigin(0.5, 0.5)
        .setVisible(false);
      const tag = side === 'left' ? 'P1' : 'P2';
      const nameText = this.add
        .text(start.x, start.y - 50, `${tag} ${PLAYERS[hero].name.toUpperCase()}`, {
          fontFamily: FONT,
          fontSize: '9px',
          color: HERO_TEXT_COLOR[hero],
          backgroundColor: 'rgba(16,11,20,0.82)',
          padding: { x: 5, y: 4 },
        })
        .setOrigin(0.5, 1)
        .setDepth(D_NAME);
      const outChip = this.add
        .text(start.x, start.y - 72, 'OUT OF THE RACE!', {
          fontFamily: FONT,
          fontSize: '8px',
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
        walker,
        hp: MAX_HP,
        out: false,
        escaped: false,
        iframesMs: 0,
        inContact: false,
        escapedAtX: null,
        surfaceFacing: 1,
        recoil: null,
        img,
        surfaceImg,
        nameText,
        outChip,
        tele,
        smokeMs: 0,
        popMs: 0,
      };
    };
    this.players = { left: make('left'), right: make('right') };
  }

  private buildTurtles(): void {
    TURTLE_STARTS.forEach((spec, i) => {
      const kart = this.add.image(spec.x, spec.y, TEX.turtle(i, 'front')).setDepth(D_TURTLE).setOrigin(0.5, 0.5);
      const bubble = this.add
        .text(spec.x, spec.y - 30, '!', {
          fontFamily: FONT,
          fontSize: '10px',
          color: '#2a0a0a',
          backgroundColor: '#ff5a4a',
          padding: { x: 5, y: 4 },
        })
        .setOrigin(0.5, 1)
        .setDepth(D_TELEGRAPH)
        .setVisible(false);
      const bars = this.add.graphics().setDepth(D_TELEGRAPH);
      const stars = [0, 1, 2].map(() => this.add.image(spec.x, spec.y - 30, TEX.star).setDepth(D_TELEGRAPH).setVisible(false).setScale(0.85));
      this.turtles.push({
        idx: i,
        spec,
        walker: createWalker(spec.col, spec.row, 'down'),
        waitMs: 0,
        contact: { left: 0, right: 0 },
        targetSide: null,
        targetHero: null,
        chasing: false,
        recoil: null,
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
    this.introBanner = this.add.container(VIEW_W / 2, 330).setDepth(D_BANNER);
    const panel = this.add.graphics();
    panel.fillStyle(0x140d18, 0.9);
    panel.fillRect(-380, -100, 760, 206);
    panel.fillStyle(0xffd23f, 1);
    panel.fillRect(-380, -100, 760, 5);
    panel.fillRect(-380, 101, 760, 5);
    panel.fillRect(-380, -100, 5, 206);
    panel.fillRect(375, -100, 5, 206);
    const title = this.add
      .text(0, -48, 'GOLD MOUNTAIN', { fontFamily: FONT, fontSize: '40px', color: '#ffd23f', stroke: '#3a1e06', strokeThickness: 8 })
      .setOrigin(0.5)
      .setResolution(2);
    this.introSub = this.add
      .text(0, 6, '', { fontFamily: FONT, fontSize: '15px', color: '#ffffff', stroke: '#1b140d', strokeThickness: 4 })
      .setOrigin(0.5);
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
    overlayPanel.fillRect(170, 244, 940, 262);
    overlayPanel.fillStyle(0xffd23f, 1);
    overlayPanel.fillRect(170, 244, 940, 5);
    overlayPanel.fillRect(170, 501, 940, 5);
    overlayPanel.fillRect(170, 244, 5, 262);
    overlayPanel.fillRect(1105, 244, 5, 262);
    this.overlayTitle = this.add
      .text(640, 284, '', { fontFamily: FONT, fontSize: '19px', color: '#ffd23f', stroke: '#3a1e06', strokeThickness: 6, align: 'center', wordWrap: { width: 880 }, lineSpacing: 6 })
      .setOrigin(0.5)
      .setResolution(2);
    this.overlayReason = this.add
      .text(640, 342, '', { fontFamily: FONT, fontSize: '12px', color: '#ffffff', align: 'center', wordWrap: { width: 840 }, lineSpacing: 8 })
      .setOrigin(0.5);
    this.overlayTally = this.add
      .text(640, 404, '', { fontFamily: FONT, fontSize: '16px', color: '#ffd23f' })
      .setOrigin(0.5)
      .setResolution(2);
    this.overlayTotals = this.add.text(640, 442, '', { fontFamily: FONT, fontSize: '11px', color: '#d8f0ff' }).setOrigin(0.5);
    this.overlayFooter = this.add.text(640, 478, '', { fontFamily: FONT, fontSize: '9px', color: '#b9a8c9' }).setOrigin(0.5);
    this.roundOverlay.add([this.overlayDim, overlayPanel, this.overlayTitle, this.overlayReason, this.overlayTally, this.overlayTotals, this.overlayFooter]);

    // match-end banner
    this.matchBanner = this.add.container(VIEW_W / 2, 350).setDepth(D_BANNER + 4).setVisible(false);
    const mPanel = this.add.graphics();
    mPanel.fillStyle(0x140d18, 0.94);
    mPanel.fillRect(-440, -112, 880, 224);
    mPanel.fillStyle(0xffd23f, 1);
    mPanel.fillRect(-440, -112, 880, 6);
    mPanel.fillRect(-440, 106, 880, 6);
    mPanel.fillRect(-440, -112, 6, 224);
    mPanel.fillRect(434, -112, 6, 224);
    this.matchTitle = this.add
      .text(0, -44, '', { fontFamily: FONT, fontSize: '28px', color: '#ffd23f', stroke: '#3a1e06', strokeThickness: 8 })
      .setOrigin(0.5)
      .setResolution(2);
    this.matchSub = this.add
      .text(0, 34, '', { fontFamily: FONT, fontSize: '12px', color: '#ffffff', align: 'center', wordWrap: { width: 800 }, lineSpacing: 8 })
      .setOrigin(0.5);
    this.matchBanner.add([mPanel, this.matchTitle, this.matchSub]);
  }

  // ---------------------------------------------------------------- input

  /**
   * Capture-phase window listeners on physical `event.code`: the engine's document-level scroll guard runs
   * later in the bubble phase and would make Phaser's own keyboard plugin ignore Arrow keys.
   * Eight gameplay codes only; P and Escape are never mapped or prevented here (engine pause).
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
    this.heldOrder = [];
    for (const side of SIDES) clearTapBuffer(this.taps[side]);
    if (this.players) {
      for (const side of SIDES) {
        const w = this.players[side].walker;
        w.want = null;
        w.wantTtlMs = 0;
      }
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
    if (event.repeat) return;
    const idx = this.heldOrder.indexOf(code);
    if (idx >= 0) return; // already held: not a fresh press, no new tap
    this.heldOrder.unshift(code);
    const mapped = keyToSideDir(code);
    if (mapped) bufferTap(this.taps[mapped.side], mapped.dir);
  };

  private readonly onKeyUp = (event: KeyboardEvent): void => {
    const idx = this.heldOrder.indexOf(event.code);
    if (idx >= 0) this.heldOrder.splice(idx, 1);
    // keyup deliberately leaves the pending tap buffer alive; it expires or executes on its own.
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
    this.lastTickSec = -1;
    for (const side of SIDES) {
      const p = this.players[side];
      const start = STARTS[side];
      p.walker = createWalker(start.col, start.row, start.dir);
      p.hp = MAX_HP;
      p.out = false;
      p.escaped = false;
      p.iframesMs = 0;
      p.inContact = false;
      p.escapedAtX = null;
      p.surfaceFacing = 1;
      p.recoil = null;
      p.smokeMs = 0;
      p.popMs = 0;
      p.img.setVisible(true);
      p.img.clearTint();
      p.img.setAlpha(1);
      p.img.setRotation(0);
      p.img.setTexture(TEX.car(p.hero, 'side'));
      p.img.setFlipX(start.dir === 'left');
      p.img.setPosition(start.x, start.y);
      p.surfaceImg.setVisible(false);
      p.nameText.setVisible(true).setPosition(start.x, start.y - 50).setAlpha(1);
      p.outChip.setVisible(false);
      p.tele.clear();
    }
    for (const pk of this.pickups) {
      pk.collected = false;
      pk.collectedBy = null;
      pk.img.setVisible(true).setScale(PICKUP_SCALE).setAlpha(1).setRotation(0).setPosition(pk.spec.x, pk.spec.y);
    }
    for (const t of this.turtles) {
      t.walker = createWalker(t.spec.col, t.spec.row, 'down');
      t.waitMs = 0;
      t.contact = { left: 0, right: 0 };
      t.targetSide = null;
      t.targetHero = null;
      t.chasing = false;
      t.recoil = null;
      t.kart.setTexture(TEX.turtle(t.idx, 'front'));
      t.kart.setFlipX(false);
      t.kart.clearTint();
      t.kart.setPosition(t.spec.x, t.spec.y);
      t.kart.setRotation(0);
      t.bubble.setVisible(false);
      t.bars.clear();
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

  private startSurfaceCelebration(side: Side, surfaceX: number): void {
    const p = this.players[side];
    p.escapedAtX = Phaser.Math.Clamp(surfaceX, 84, VIEW_W - 84);
    p.popMs = 0;
    p.surfaceImg.setTexture(TEX.car(p.hero, 'side')).setVisible(true).setAlpha(1).clearTint();
    p.surfaceImg.setFlipX(p.surfaceFacing < 0);
    p.surfaceImg.setPosition(p.escapedAtX, SURFACE_Y - (CAR_SIDE_H * SURFACE_SCALE) / 2);
    this.burstConfetti(p.escapedAtX, SURFACE_Y - 80, 42);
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
      this.startSurfaceCelebration(outcome.escaped, exit ? exit.x : this.players[outcome.escaped].walker.x);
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
    p.walker.dir = null;
    p.walker.want = null;
    p.recoil = null;
    p.surfaceFacing = exit.col >= COLS / 2 ? -1 : 1;
    const outcome = resolveRaceEnd({
      escaped: side,
      timeLeftMs: this.timeLeftMs,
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
    const dmg = Math.max(0, Math.floor(amount));
    if (dmg <= 0) return false;
    p.hp = Math.max(0, p.hp - dmg);
    if (p.hp === 0) {
      p.out = true;
      p.iframesMs = 0;
      p.walker.dir = null;
      p.walker.want = null;
      p.recoil = null;
      p.outChip.setVisible(true);
      this.sfx.out();
      this.burstSmoke(p.walker.x, p.walker.y - 18, 10);
      for (const t of this.turtles) t.contact[side] = 0;
    } else if (source === 'turtle') {
      p.iframesMs = PLAYER_IFRAMES_MS;
    }
    this.spawnFloat(p.walker.x, p.walker.y - 34, `-${dmg} ♥`, '#ff6b6b');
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
    const reason = matchFinishReason(
      this.match,
      PLAYERS[this.roster.leftHero].name,
      PLAYERS[this.roster.rightHero].name,
      this.matchWinnerSide ?? 'draw',
    );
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

    // 2) lane-locked driving (held direction buffered, walls stop at the cell centre)
    for (const side of SIDES) {
      const p = this.players[side];
      if (p.iframesMs > 0) p.iframesMs = Math.max(0, p.iframesMs - dt);
      if (p.recoil) {
        p.recoil.ms = Math.max(0, p.recoil.ms - dt);
        if (p.recoil.ms === 0) p.recoil = null;
      }
      if (p.out || p.escaped) continue;
      const heldDir = pickDirFromHeld(this.heldOrder, side);
      const info = stepBufferedWalker(p.walker, this.taps[side], heldDir, CAR_SPEED, dt);
      if (info.turned || info.reversed) this.sfx.turn();
    }

    // 3) pickups (left/P1 priority when both overlap the same shiitake)
    for (const pk of this.pickups) {
      if (pk.collected) continue;
      for (const side of SIDES) {
        const p = this.players[side];
        if (p.out || p.escaped) continue;
        if (distBetween(p.walker.x, p.walker.y, pk.spec.x, pk.spec.y) > PICKUP_RADIUS) continue;
        this.collectPickup(pk, side);
        break;
      }
    }

    // 4) turtles: chase, move, contact windups
    this.updateTurtles(dt);

    // 5) exits first (P1 priority), then timeout, then both cars out
    for (const side of SIDES) {
      const p = this.players[side];
      if (p.out || p.escaped) continue;
      for (const ex of this.exits) {
        if (distBetween(p.walker.x, p.walker.y, ex.spec.x, ex.spec.y) <= EXIT_RADIUS) {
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
    const live: ScorePair = {
      round: this.roundPoints[side],
      total: this.match.totalPoints[side] + this.roundPoints[side],
    };
    const gained = collectPickupScore(live, pk.spec.value).gained;
    this.roundPoints[side] += gained;
    this.spawnFloat(pk.spec.x, pk.spec.y - 14, `+${gained}`, HERO_TEXT_COLOR[hero]);
    this.burstSparkle(pk.spec.x, pk.spec.y, HERO_NUM[hero], 7);
    this.sfx.pickup();
    this.pushHud();
  }

  // ---------------------------------------------------------------- turtles (BFS grid chase)

  private activeHeroes(): { side: Side; hero: PlayerId; p: PlayerRuntime }[] {
    const list: { side: Side; hero: PlayerId; p: PlayerRuntime }[] = [];
    for (const side of SIDES) {
      const p = this.players[side];
      if (!p.out && !p.escaped) list.push({ side, hero: p.hero, p });
    }
    return list;
  }

  private updateTurtles(dt: number): void {
    for (const tr of this.turtles) {
      if (tr.recoil) {
        tr.recoil.ms = Math.max(0, tr.recoil.ms - dt);
        if (tr.recoil.ms === 0) tr.recoil = null;
      }
      if (isTurtleWaiting(tr.waitMs)) {
        const before = tr.waitMs;
        tr.waitMs = advanceTurtleWait(tr.waitMs, dt);
        tr.contact = { left: 0, right: 0 };
        tr.targetSide = null;
        tr.targetHero = null;
        tr.chasing = false;
        if (before > 0 && tr.waitMs === 0) this.sfx.waitOver();
        continue;
      }

      const heroes = this.activeHeroes();
      if (heroes.length === 0) {
        tr.targetSide = null;
        tr.targetHero = null;
        tr.chasing = false;
        continue;
      }
      const targets = heroes.map((h) => ({ col: h.p.walker.col, row: h.p.walker.row }));
      const probe = firstStepTowards(tr.walker.col, tr.walker.row, targets);
      if (probe) {
        const h = heroes[probe.targetIndex];
        if (h) {
          tr.targetSide = h.side;
          tr.targetHero = h.hero;
        }
      }
      tr.chasing = true;
      const chooser = (_s: WalkerState, col: number, row: number): Dir | null => {
        const step = firstStepTowards(col, row, targets);
        if (!step) return null;
        const h = step.targetIndex >= 0 ? heroes[step.targetIndex] : undefined;
        if (h) {
          tr.targetSide = h.side;
          tr.targetHero = h.hero;
        }
        return step.dir;
      };
      stepWalker(tr.walker, TURTLE_SPEED, dt, chooser);

      // contact windups against each vulnerable hero
      for (const side of SIDES) {
        const p = this.players[side];
        const eligible = !p.out && !p.escaped && p.iframesMs <= 0;
        const overlapping = eligible && walkersInContact(tr.walker, p.walker);
        const prev = tr.contact[side];
        const step = advanceContactWindup(prev, overlapping, dt, TURTLE_CONTACT_X_MS);
        tr.contact[side] = step.ms;
        if (prev === 0 && step.ms > 0) this.sfx.alarm();
        if (step.triggered) {
          let nx = p.walker.x - tr.walker.x;
          let ny = p.walker.y - tr.walker.y;
          if (Math.hypot(nx, ny) < 0.01) {
            const d = p.walker.viewDir;
            nx = d === 'left' ? -1 : d === 'right' ? 1 : 0;
            ny = d === 'up' ? -1 : d === 'down' ? 1 : 0;
            if (nx === 0 && ny === 0) nx = 1;
          }
          const len = Math.hypot(nx, ny) || 1;
          nx /= len;
          ny /= len;
          this.damagePlayer(side, TURTLE_DAMAGE, 'turtle');
          if (!p.out) p.recoil = { dx: nx * PLAYER_RECOIL_PX, dy: ny * PLAYER_RECOIL_PX, ms: RECOIL_DECAY_MS, total: RECOIL_DECAY_MS };
          tr.recoil = { dx: -nx * TURTLE_RECOIL_PX, dy: -ny * TURTLE_RECOIL_PX, ms: RECOIL_DECAY_MS, total: RECOIL_DECAY_MS };
          tr.contact.left = 0;
          tr.contact.right = 0;
          tr.waitMs = TURTLE_WAIT_Y_MS;
          tr.targetSide = null;
          tr.targetHero = null;
          tr.chasing = false;
          tr.walker.want = null;
          tr.walker.wantTtlMs = 0;
          break;
        }
      }
    }
  }

  // ---------------------------------------------------------------- debug hooks (dev only, called through index.ts)

  private hasLiveRound(): boolean {
    return !this.ended && (this.phase === 'intro' || this.phase === 'race' || this.phase === 'roundEnd');
  }

  private buildMazeSnapshot(): MazeSnapshot {
    const starts = {} as MazeSnapshot['starts'];
    for (const side of SIDES) {
      const s = STARTS[side];
      starts[side] = { col: s.col, row: s.row, x: s.x, y: s.y, dir: s.dir };
    }
    return { cols: COLS, rows: ROWS, cellW: CELL_W, cellH: CELL_H, gridX: GRID_X, gridY: GRID_Y, starts };
  }

  debugSnapshot(paused: boolean): GoldMountainSnapshot {
    const cum = this.cumulative();
    const playersSnap: PlayerSnapshot[] = SIDES.map((side) => {
      const p = this.players[side];
      const contactMs = this.turtles.reduce((m, t) => Math.max(m, t.contact[side]), 0);
      const view = walkerView(p.walker);
      const surfaceVisible = p.surfaceImg.visible && p.surfaceImg.alpha > 0.2;
      return {
        id: p.hero,
        side,
        tag: p.tag,
        col: p.walker.col,
        row: p.walker.row,
        x: p.walker.x,
        y: p.walker.y,
        dir: p.walker.dir,
        viewDir: p.walker.viewDir,
        view,
        moving: walkerMoving(p.walker),
        facing: walkerFacing(p.walker),
        alive: !p.out,
        out: p.out,
        escaped: p.escaped,
        hp: p.hp,
        score: this.match.totalPoints[side] + this.roundPoints[side],
        iframesMs: p.iframesMs,
        contactMs,
        touchingExit:
          !p.out &&
          !p.escaped &&
          this.exits.some((e) => distBetween(p.walker.x, p.walker.y, e.spec.x, e.spec.y) <= EXIT_RADIUS),
        driverVisible: (p.escaped ? surfaceVisible : p.img.visible && p.img.alpha > 0.2),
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
      roster: { leftHero: this.roster.leftHero, rightHero: this.roster.rightHero },
      heroControls: {
        [this.roster.leftHero]: { move: 'Drive', jump: '', attack: '' },
        [this.roster.rightHero]: { move: 'Drive', jump: '', attack: '' },
      },
      wins: this.heroPoints(this.match.roundWins),
      roundWins: { ...this.match.roundWins },
      points: this.heroPoints(cum),
      totalPoints: this.heroPoints(cum),
      totals: cum,
      roundPoints: this.heroPoints(this.roundPoints),
      hp: this.heroPoints(this.currentHp()),
      maxHp: this.heroPoints({ left: MAX_HP, right: MAX_HP }),
      players: playersSnap,
      turtles: this.turtles.map((t) => {
        const view = walkerView(t.walker);
        const waiting = t.waitMs > 0;
        return {
          id: t.spec.id,
          name: t.spec.name,
          color: t.spec.color,
          col: t.walker.col,
          row: t.walker.row,
          x: t.walker.x,
          y: t.walker.y,
          dir: t.walker.dir,
          viewDir: t.walker.viewDir,
          view,
          moving: walkerMoving(t.walker),
          facing: walkerFacing(t.walker),
          state: waiting ? 'wait' : t.chasing ? 'chase' : 'idle',
          waitMs: t.waitMs,
          chasing: t.chasing && !waiting,
          targetId: t.targetHero,
          targetSide: t.targetSide,
          contactWith: SIDES.filter((s) => t.contact[s] > 0),
          contact: SIDES.filter((s) => t.contact[s] > 0),
          contactMs: { ...t.contact },
          nextCol: t.walker.nextCol,
          nextRow: t.walker.nextRow,
          progress: t.walker.progress,
        };
      }),
      pickups: this.pickups.map((pk) => ({
        id: pk.spec.id,
        col: pk.spec.col,
        row: pk.spec.row,
        x: pk.spec.x,
        y: pk.spec.y,
        value: pk.spec.value,
        collected: pk.collected,
        collectedBy: pk.collectedBy,
      })),
      exits: this.exits.map((e) => ({
        id: e.spec.id,
        label: e.spec.label,
        col: e.spec.col,
        row: e.spec.row,
        x: e.spec.x,
        y: e.spec.y,
      })),
      maze: this.buildMazeSnapshot(),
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
        pickupPoints: PICKUP_POINTS,
        roundsToWin: ROUNDS_TO_WIN,
        maxRounds: MAX_ROUNDS,
        maxHp: MAX_HP,
        carSpeed: CAR_SPEED,
        turtleSpeed: TURTLE_SPEED,
        contactDist: CONTACT_DIST,
        exitRadius: EXIT_RADIUS,
        pickupRadius: PICKUP_RADIUS,
      },
    };
  }

  private sidePlayer(hero: PlayerId): PlayerRuntime | null {
    const side = heroSide(this.roster, hero);
    return side ? this.players[side] : null;
  }

  private resetPlayerAtCell(p: PlayerRuntime, col: number, row: number): void {
    const viewDir = p.walker.viewDir;
    const w = createWalker(col, row, viewDir);
    p.walker = w;
    p.iframesMs = 0;
    p.recoil = null;
    clearTapBuffer(this.taps[p.side]);
    for (const t of this.turtles) t.contact[p.side] = 0;
  }

  /** Debug teleport by pixels: snaps to the nearest grid cell (lane centre). */
  debugPlacePlayer(hero: PlayerId, x: number, y: number): boolean {
    const p = this.sidePlayer(hero);
    if (!p || !this.hasLiveRound() || p.out || p.escaped) return false;
    if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
    const cell = nearestCell(x, y);
    this.resetPlayerAtCell(p, cell.col, cell.row);
    return true;
  }

  debugSetPlayerCell(hero: PlayerId, col: number, row: number): boolean {
    const p = this.sidePlayer(hero);
    if (!p || !this.hasLiveRound() || p.out || p.escaped) return false;
    if (!Number.isInteger(col) || !Number.isInteger(row) || col < 0 || col >= COLS || row < 0 || row >= ROWS) return false;
    this.resetPlayerAtCell(p, col, row);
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
        const d = distBetween(e.x, e.y, p.walker.x, p.walker.y);
        if (d < best) {
          best = d;
          exit = e;
        }
      }
    }
    if (!exit) return false;
    this.resetPlayerAtCell(p, exit.col, exit.row);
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
    if (!Number.isInteger(amount) || amount <= 0) return false;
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

  private resetTurtleAtCell(t: TurtleRuntime, col: number, row: number): void {
    const viewDir = t.walker.viewDir;
    t.walker = createWalker(col, row, viewDir);
    t.contact = { left: 0, right: 0 };
    t.targetSide = null;
    t.targetHero = null;
    t.recoil = null;
  }

  debugPlaceTurtle(id: string, x: number, y: number): boolean {
    const t = this.findTurtle(id);
    if (!t || !this.hasLiveRound() || this.phase === 'matchEnd') return false;
    if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
    const cell = nearestCell(x, y);
    this.resetTurtleAtCell(t, cell.col, cell.row);
    return true;
  }

  debugSetTurtleCell(id: string, col: number, row: number): boolean {
    const t = this.findTurtle(id);
    if (!t || !this.hasLiveRound() || this.phase === 'matchEnd') return false;
    if (!Number.isInteger(col) || !Number.isInteger(row) || col < 0 || col >= COLS || row < 0 || row >= ROWS) return false;
    this.resetTurtleAtCell(t, col, row);
    return true;
  }

  debugSetTurtleWait(id: string, ms: number): boolean {
    const t = this.findTurtle(id);
    if (!t || this.ended || !Number.isFinite(ms)) return false;
    t.waitMs = Phaser.Math.Clamp(ms, 0, TURTLE_WAIT_Y_MS);
    if (t.waitMs === 0) {
      t.contact = { left: 0, right: 0 };
      t.chasing = false;
    }
    return true;
  }

  debugSetPhaseTimeLeft(ms: number): boolean {
    if (this.ended || !Number.isFinite(ms)) return false;
    if (this.phase === 'race') {
      this.timeLeftMs = Math.min(this.timeLimitMs, Math.max(0, ms));
      this.lastTickSec = -1;
    } else if (this.phase === 'intro') {
      this.phaseTimeLeftMs = Math.min(INTRO_MS, Math.max(0, ms));
    } else if (this.phase === 'roundEnd') {
      this.phaseTimeLeftMs = Math.min(ROUND_END_MS, Math.max(0, ms));
    } else {
      this.phaseTimeLeftMs = Math.min(MATCH_END_MS, Math.max(0, ms));
    }
    return true;
  }

  debugForceRoundWinner(heroOrDraw: PlayerId | 'draw'): boolean {
    if (this.phase !== 'race') return false;
    const lName = PLAYERS[this.roster.leftHero].name;
    const rName = PLAYERS[this.roster.rightHero].name;
    if (heroOrDraw === 'draw') {
      const outcome: RoundOutcome = {
        kind: 'time',
        winner: 'draw',
        escaped: null,
        leftPoints: this.roundPoints.left,
        rightPoints: this.roundPoints.right,
        reason: `Draw round — shiitake points level at ${this.roundPoints.left}–${this.roundPoints.right}.`,
        banner: "TIME'S UP!",
      };
      this.finishRound(outcome, null);
      return true;
    }
    const side = heroSide(this.roster, heroOrDraw);
    if (!side) return false;
    const p = this.players[side];
    if (p.out || p.escaped) return false;
    p.escaped = true;
    p.walker.dir = null;
    p.walker.want = null;
    p.surfaceFacing = side === 'left' ? 1 : -1;
    const outcome = resolveRaceEnd({
      escaped: side,
      timeLeftMs: this.timeLeftMs,
      leftOut: this.players.left.out,
      rightOut: this.players.right.out,
      leftPoints: this.roundPoints.left,
      rightPoints: this.roundPoints.right,
      leftName: lName,
      rightName: rName,
    });
    if (!outcome) return false;
    this.finishRound(outcome, null);
    return true;
  }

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
        fontSize: '11px',
        color,
        stroke: '#1b140d',
        strokeThickness: 4,
      })
      .setOrigin(0.5)
      .setDepth(D_FLOAT);
    this.addFx(t, 0, -58, 0, 780, 0, true);
  }

  private burstSparkle(x: number, y: number, tint: number, count: number): void {
    for (let i = 0; i < count; i += 1) {
      const a = (Math.PI * 2 * i) / count + 0.3;
      const sp = 60 + (i % 3) * 28;
      const img = this.add.image(x, y, TEX.sparkle).setDepth(D_FX).setTint(i % 2 === 0 ? 0xffe27a : tint).setScale(0.6);
      this.addFx(img, Math.cos(a) * sp, Math.sin(a) * sp - 30, 200, 420, 4, true);
    }
    const ring = this.add.image(x, y, TEX.ring).setDepth(D_FX).setTint(tint).setScale(0.35).setAlpha(0.9);
    this.fx.push({ obj: ring, vx: 0, vy: 0, gravity: 0, ageMs: 0, lifeMs: 320, spin: 0, fade: true, baseAlpha: 0.9 });
  }

  private burstSmoke(x: number, y: number, count: number): void {
    for (let i = 0; i < count; i += 1) {
      const img = this.add
        .image(x + ((i * 13) % 26) - 13, y, TEX.smoke)
        .setDepth(D_FX)
        .setAlpha(0.7)
        .setScale(0.7 + (i % 3) * 0.2);
      this.addFx(img, ((i % 5) - 2) * 22, -46 - (i % 4) * 14, -10, 560 + (i % 3) * 100, 0, true);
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
      if (f.obj instanceof Phaser.GameObjects.Image && f.obj.texture.key === TEX.ring) f.obj.setScale(0.35 + t * 0.7);
      if (f.ageMs >= f.lifeMs) {
        f.obj.destroy();
        this.fx.splice(i, 1);
      }
    }
  }

  // ---------------------------------------------------------------- visuals

  private updateVisuals(dt: number): void {
    const t = this.elapsedMs;
    for (const tw of this.twinkles) {
      const ph = tw.getData('phase') as number;
      const s = 0.5 + 0.35 * Math.sin(t * 0.0035 + ph);
      tw.setAlpha(0.25 + 0.55 * Math.max(0, Math.sin(t * 0.0028 + ph)));
      tw.setScale(s);
      tw.rotation = Math.sin(t * 0.001 + ph) * 0.4;
    }
    for (const ex of this.exits) {
      const ph = ex.label.getData('phase') as number;
      ex.glow.setAlpha(0.42 + 0.24 * Math.sin(t * 0.004 + ph));
      ex.glow.setScale(0.8 + 0.06 * Math.sin(t * 0.004 + ph));
    }
    for (const pk of this.pickups) {
      if (pk.collected) continue;
      pk.img.y = pk.spec.y + Math.sin(t * 0.0042 + pk.phase) * 2.6;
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
      let worst = 0;
      for (const tr of this.turtles) worst = Math.max(worst, tr.contact[side]);
      p.inContact = worst > 0 && !p.out && !p.escaped;

      if (p.escaped) {
        p.img.setVisible(false);
        p.tele.clear();
        p.nameText.setVisible(false);
        p.outChip.setVisible(false);
        p.popMs += dt;
        const x = p.escapedAtX ?? 640;
        const bounce = Math.abs(Math.sin(p.popMs * 0.009)) * 26 * Math.max(0, 1 - p.popMs / 2600);
        const sx = x + Math.sin(p.popMs * 0.004) * 26 * Math.max(0, 1 - p.popMs / 2200);
        const pop = Math.min(1, p.popMs / 260);
        p.surfaceImg.setVisible(true);
        p.surfaceImg.setPosition(sx, SURFACE_Y - (CAR_SIDE_H * SURFACE_SCALE) / 2 - bounce);
        p.surfaceImg.setScale(SURFACE_SCALE * (0.55 + 0.45 * pop));
        p.surfaceImg.setRotation(Math.sin(p.popMs * 0.012) * 0.12);
        p.surfaceImg.setFlipX(p.surfaceFacing < 0);
        continue;
      }

      p.surfaceImg.setVisible(false);
      p.img.setVisible(true);
      const view = walkerView(p.walker);
      const facing = walkerFacing(p.walker);
      const texKey = TEX.car(p.hero, view);
      if (p.img.texture.key !== texKey) p.img.setTexture(texKey);
      p.img.setFlipX(view === 'side' && facing < 0);
      let rx = 0;
      let ry = 0;
      if (p.recoil && p.recoil.ms > 0) {
        const k = p.recoil.ms / p.recoil.total;
        rx = p.recoil.dx * k;
        ry = p.recoil.dy * k;
      }
      const wiggle = p.inContact ? Math.sin(t * 0.06) * 1.8 : 0;
      const bob = p.out ? 0 : Math.sin(t * 0.012 + (side === 'left' ? 0 : 1.7)) * 0.9;
      p.img.setPosition(p.walker.x + rx + wiggle, p.walker.y + ry + bob);
      p.img.setRotation(p.out ? 0.12 : 0);

      if (p.out) {
        p.img.setTint(0x6d6875);
        p.img.setAlpha(1);
        p.smokeMs -= dt;
        if (p.smokeMs <= 0) {
          p.smokeMs = 170;
          const sm = this.add
            .image(p.walker.x + ((Math.floor(t / 170) % 3) - 1) * 9, p.walker.y - 18, TEX.smoke)
            .setDepth(D_FX)
            .setAlpha(0.72)
            .setScale(0.8);
          this.addFx(sm, 12, -42, -8, 720, 0, true);
          const fl = this.add
            .image(p.walker.x + ((Math.floor(t / 110) % 2) ? 10 : -10), p.walker.y - 10, TEX.flame)
            .setDepth(D_FX + 1)
            .setScale(0.85);
          this.addFx(fl, 0, -32, 0, 300, 0, true);
        }
      } else {
        if (p.inContact) {
          const flash = Math.floor(t / 90) % 2 === 0;
          p.img.setTint(flash ? 0xff9d9d : 0xffffff);
        } else {
          p.img.clearTint();
        }
        if (p.iframesMs > 0) {
          const blink = Math.floor(t / 70) % 2 === 0;
          p.img.setAlpha(blink ? 0.4 : 1);
        } else {
          p.img.setAlpha(1);
        }
      }

      const nx = Phaser.Math.Clamp(p.walker.x, 72, VIEW_W - 72);
      const nameY = Math.max(76, p.walker.y - 50);
      p.nameText.setVisible(true).setPosition(nx, nameY);
      p.nameText.setAlpha(p.iframesMs > 0 ? 0.72 : 1);
      if (p.out) {
        p.outChip.setVisible(true).setPosition(nx, nameY - p.nameText.height - 4);
        p.outChip.setAlpha(0.82 + 0.18 * Math.sin(t * 0.012));
      } else {
        p.outChip.setVisible(false);
      }

      p.tele.clear();
      if (p.inContact) {
        const prog = contactProgress(worst, TURTLE_CONTACT_X_MS);
        const bx = nx - 30;
        const by = Math.max(6, nameY - p.nameText.height - 24);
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
      let rx = 0;
      let ry = 0;
      if (tr.recoil && tr.recoil.ms > 0) {
        const k = tr.recoil.ms / tr.recoil.total;
        rx = tr.recoil.dx * k;
        ry = tr.recoil.dy * k;
      }
      const view = walkerView(tr.walker);
      const facing = walkerFacing(tr.walker);
      const texKey = TEX.turtle(tr.idx, view);
      if (tr.kart.texture.key !== texKey) tr.kart.setTexture(texKey);
      tr.kart.setFlipX(view === 'side' && facing < 0);
      tr.kart.setPosition(tr.walker.x + rx, tr.walker.y + ry);
      if (waiting) {
        tr.kart.setRotation(Math.sin(t * 0.02 + tr.idx) * 0.16);
      } else {
        tr.kart.setRotation(0);
      }
      tr.kart.setDepth(D_TURTLE + tr.walker.y * 0.01);
      tr.bars.clear();
      const cx = tr.walker.x + rx;
      const cy = tr.walker.y + ry;
      if (waiting) {
        tr.kart.setTint(0xfff0b0);
        tr.bubble.setVisible(true).setText('WAIT').setBackgroundColor('#ffd23f').setColor('#3a2208');
        tr.bubble.setPosition(cx, cy - 25);
        const remain = waitProgress(tr.waitMs, TURTLE_WAIT_Y_MS);
        tr.stars.forEach((s, i) => {
          const a = t * 0.006 + (i * Math.PI * 2) / 3;
          s.setVisible(true).setPosition(cx + Math.cos(a) * 22, cy - 21 + Math.sin(a) * 5);
          s.rotation = t * 0.006;
        });
        tr.bars.fillStyle(0x140d14, 0.9);
        tr.bars.fillRect(cx - 28, cy - 52, 56, 9);
        tr.bars.fillStyle(0xffd23f, 1);
        tr.bars.fillRect(cx - 26, cy - 50, Math.round(52 * remain), 5);
      } else {
        tr.kart.clearTint();
        tr.stars.forEach((s) => s.setVisible(false));
        let anyContact = false;
        let prog = 0;
        for (const side of SIDES) {
          const ms = tr.contact[side];
          if (ms > 0) {
            anyContact = true;
            prog = Math.max(prog, contactProgress(ms, TURTLE_CONTACT_X_MS));
          }
        }
        if (anyContact) {
          tr.kart.setTint(Math.floor(t / 90) % 2 === 0 ? 0xffb0b0 : 0xffffff);
          tr.bubble.setVisible(true).setText('!').setBackgroundColor('#ff5a4a').setColor('#2a0a0a');
          tr.bubble.setPosition(cx, cy - 25);
          tr.bubble.setScale(1 + 0.12 * Math.sin(t * 0.03));
          tr.kart.x += Math.sin(t * 0.07) * 1.6;
          tr.bars.fillStyle(0x140d14, 0.9);
          tr.bars.fillRect(cx - 30, cy - 53, 60, 13);
          tr.bars.fillStyle(0x3a1f22, 1);
          tr.bars.fillRect(cx - 28, cy - 51, 56, 9);
          tr.bars.fillStyle(0xff4a3a, 1);
          tr.bars.fillRect(cx - 28, cy - 51, Math.round(56 * prog), 9);
          tr.bars.fillStyle(0xffd0c0, 1);
          tr.bars.fillRect(cx - 28, cy - 51, Math.round(56 * prog), 3);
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
      this.introBanner.y = 330 - 10 * Math.max(0, (p - 0.82) / 0.18);
    }
    if (this.phase === 'matchEnd') {
      const q = 1 - this.phaseTimeLeftMs / MATCH_END_MS;
      this.matchBanner.setAlpha(Math.min(1, q / 0.15));
      this.matchBanner.setScale(0.85 + 0.15 * Math.min(1, q / 0.15));
    }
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
