import type { SeasonId } from '../../engine/types';
import { BOBOMB, GROUND_TOP, VIEW_H, VIEW_W, type LayoutId, type LayoutSpec } from './rules';
import { HERO_TEX_H, HERO_TEX_W, drawHeroArt } from './hero-art';

/** Texture keys created at runtime; nothing here is loaded from disk. */
export const TEX = {
  bg: (season: SeasonId, layout: LayoutId) => `brawl-bg-${season}-${layout}`,
  platform: (season: SeasonId, layout: LayoutId, index: number) => `brawl-platform-${season}-${layout}-${index}`,
  turtle: 'brawl-turtle',
  mushroom: 'brawl-mushroom',
  boo: 'brawl-boo',
  booShy: 'brawl-boo-shy',
  bobomb: 'brawl-bobomb',
  bobombKey: 'brawl-bobomb-key',
  bombGlow: 'brawl-bomb-glow',
  boom: 'brawl-boom',
  boomRing: 'brawl-boom-ring',
  scorch: 'brawl-scorch',
  px: 'brawl-px',
  soft: 'brawl-soft',
  sword: 'brawl-sword',
  slash: 'brawl-slash',
  glove: 'brawl-glove',
  shock: 'brawl-shock',
  peach: 'brawl-hero-peach',
  daisy: 'brawl-hero-daisy',
  bowser: 'brawl-hero-bowser',
  waluigi: 'brawl-hero-waluigi',
  wand: 'brawl-wand',
  heart: 'brawl-heart',
  hammer: 'brawl-hammer',
  flowerShock: 'brawl-flower-shock',
  flower: 'brawl-fire-flower',
  fireball: 'brawl-fireball',
  racket: 'brawl-racket',
  racketArc: 'brawl-racket-arc',
  cue: 'brawl-facing-cue',
  zzz: 'brawl-zzz',
  weather: {
    petal: 'brawl-w-petal',
    rain: 'brawl-w-rain',
    spark: 'brawl-w-spark',
    butterfly: 'brawl-w-butterfly',
    leaf: 'brawl-w-leaf',
    snow: 'brawl-w-snow',
    flake: 'brawl-w-flake',
  },
} as const;

export type WeatherTexKey = (typeof TEX.weather)[keyof typeof TEX.weather];

type Ctx = CanvasRenderingContext2D;

const INK = '#1b140d';

function canvasTexture(scene: Phaser.Scene, key: string, w: number, h: number, draw: (g: Ctx) => void): void {
  if (scene.textures.exists(key)) return;
  const tex = scene.textures.createCanvas(key, w, h);
  if (!tex) return;
  const g = tex.getContext();
  g.imageSmoothingEnabled = false;
  g.clearRect(0, 0, w, h);
  draw(g);
  tex.refresh();
}

function px(g: Ctx, x: number, y: number, w: number, h: number, color: string): void {
  g.fillStyle = color;
  g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

/** Blocky octagon: a rectangle with its four corners cut off. */
function oct(g: Ctx, x: number, y: number, w: number, h: number, cut: number, color: string): void {
  g.fillStyle = color;
  g.fillRect(x + cut, y, w - cut * 2, h);
  g.fillRect(x, y + cut, w, h - cut * 2);
}

function drawMatrix(g: Ctx, rows: readonly string[], palette: Record<string, string>, cell: number, ox = 0, oy = 0): void {
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x += 1) {
      const color = palette[row[x]!];
      if (!color) continue;
      g.fillStyle = color;
      g.fillRect(ox + x * cell, oy + y * cell, cell, cell);
    }
  });
}

// ---------------------------------------------------------------- enemies

/** Koopa-style turtle: heavy green shell with brick courses, pale rim, orange head/feet, heavy brow. */
function drawTurtle(g: Ctx): void {
  const K = '#14241a';
  const G = '#2f9a3c';
  const Gd = '#1f7530';
  const L = '#5cc94b';
  const l = '#9be873';
  const R = '#f3e2b0';
  const r = '#cdb684';
  const B = '#17552a';
  const B2 = '#3fb54a';
  const Y = '#ffd23f';
  const Yh = '#fff08a';
  const Ys = '#e09a1e';
  const F = '#3fae4a';
  const Fl = '#7fe06c';
  const Fd = '#237a33';
  const c = 4;
  const R4 = (x: number, y: number, w: number, h: number, col: string) => px(g, x * c, y * c, w * c, h * c, col);

  // green shoes (yellow leg cuff + chunky green shoe)
  for (const fx of [2, 10]) {
    R4(fx - 1, 12, 7, 4, K);
    R4(fx, 13, 5, 1, Fl);
    R4(fx, 14, 5, 1, F);
    R4(fx + 3, 13, 2, 2, Fd);
  }
  // yellow belly / plastron with segment lines
  R4(3, 11, 12, 3, K);
  R4(4, 11, 10, 2, Y);
  R4(4, 11, 10, 1, Yh);
  R4(4, 12, 10, 1, Ys);
  R4(7, 11, 1, 2, '#c9871a');
  R4(10, 11, 1, 2, '#c9871a');
  // shell silhouette
  R4(5, 0, 8, 1, K);
  R4(3, 1, 12, 1, K);
  R4(2, 2, 14, 1, K);
  R4(1, 3, 16, 1, K);
  R4(1, 4, 17, 7, K);
  R4(2, 11, 15, 1, K);
  // shell fills
  R4(4, 1, 10, 1, l);
  R4(3, 2, 2, 1, L);
  R4(5, 2, 8, 1, G);
  R4(13, 2, 2, 1, L);
  R4(2, 3, 2, 1, L);
  R4(4, 3, 10, 1, G);
  R4(14, 3, 2, 1, Gd);
  for (let y = 4; y < 9; y += 1) {
    R4(2, y, 2, 1, L);
    R4(4, y, 11, 1, G);
    R4(15, y, 2, 1, y >= 6 ? R : Gd);
  }
  R4(2, 9, 16, 1, R);
  R4(3, 10, 14, 1, r);
  // shine
  R4(4, 1, 4, 1, '#c8f79c');
  R4(2, 3, 2, 1, '#c8f79c');
  R4(2, 4, 2, 2, '#c8f79c');
  // brick courses (pixel brick/hex pattern)
  for (const y of [5, 7]) R4(4, y, 11, 1, B);
  for (const x of [6, 10]) R4(x, 3, 1, 2, B);
  for (const x of [8, 12, 14]) R4(x, 6, 1, 1, B);
  for (const x of [6, 10, 14]) R4(x, 8, 1, 1, B);
  const bricks: [number, number][] = [
    [4, 4], [7, 4], [11, 4], [4, 6], [9, 6], [13, 6], [4, 8], [7, 8], [11, 8],
  ];
  for (const [x, y] of bricks) R4(x, y, 2, 2 - 1, B2);
  // yellow blocky head (cols 12..19, rows 5..11), interior 6 wide
  R4(13, 5, 6, 1, K);
  R4(12, 6, 8, 5, K);
  R4(12, 11, 7, 1, K);
  R4(13, 6, 6, 5, Y);
  R4(13, 6, 3, 1, Yh);
  R4(16, 6, 2, 1, Yh);
  R4(13, 10, 6, 1, Ys);
  // big tall white square eyes with dark pupils
  R4(13, 7, 2, 3, '#ffffff');
  R4(17, 7, 2, 3, '#ffffff');
  R4(14, 8, 1, 2, K);
  R4(17, 8, 1, 2, K);
  R4(13, 7, 2, 1, '#ffffff');
  // goofy snout + small mouth
  R4(15, 8, 1, 1, Yh);
  R4(16, 8, 1, 1, Yh);
  R4(15, 10, 2, 1, '#7a4a10');
  // blocky arm/hand poking out in front
  R4(12, 9, 2, 2, K);
  R4(12, 9, 1, 1, Y);
  // tail nub
  R4(0, 9, 2, 2, K);
  R4(0, 10, 1, 1, Y);
}

/** Goomba-style shiitake: chunky warm-brown cap with cream block spots, tan underside, angry eyes, tan stem, dark feet. */
function drawMushroom(g: Ctx): void {
  const Mk = '#1c120c';
  const C = '#c05a2a';
  const Cd = '#8c3b19';
  const Ch = '#ec8a4c';
  const W = '#f8ead0';
  const Wd = '#dcc49c';
  const T = '#f2d8a6';
  const Td = '#cfa76d';
  const D = '#5a3a22';
  const Dd = '#3d2514';
  const c = 4;
  const R4 = (x: number, y: number, w: number, h: number, col: string) => px(g, x * c, y * c, w * c, h * c, col);

  // dark feet
  for (const fx of [0, 10]) {
    R4(fx, 12, 5, 4, Mk);
    R4(fx + 1, 13, 3, 2, D);
    R4(fx + 1, 14, 3, 1, Dd);
    R4(fx + 1, 13, 1, 1, '#7a5232');
  }
  // stem
  R4(3, 9, 9, 6, Mk);
  R4(4, 10, 7, 4, T);
  R4(10, 11, 1, 3, Td);
  R4(4, 13, 7, 1, Td);
  // angry brows + eyes
  R4(4, 10, 2, 1, Mk);
  R4(9, 10, 2, 1, Mk);
  R4(4, 11, 2, 2, '#ffffff');
  R4(9, 11, 2, 2, '#ffffff');
  R4(5, 11, 1, 2, Mk);
  R4(9, 11, 1, 2, Mk);
  // mouth
  R4(6, 13, 3, 1, Mk);
  // cap silhouette
  R4(4, 0, 7, 1, Mk);
  R4(2, 1, 11, 1, Mk);
  R4(1, 2, 13, 1, Mk);
  R4(0, 3, 15, 6, Mk);
  R4(1, 9, 13, 1, Mk);
  // cap fills
  R4(5, 0, 5, 1, Ch);
  R4(3, 1, 9, 1, C);
  R4(5, 1, 4, 1, Ch);
  R4(2, 2, 11, 1, C);
  R4(3, 2, 3, 1, Ch);
  for (let y = 3; y < 9; y += 1) R4(1, y, 13, 1, C);
  R4(1, 3, 2, 1, Ch);
  R4(1, 4, 1, 2, Ch);
  R4(12, 5, 2, 4, Cd);
  R4(11, 8, 3, 1, Cd);
  // tan underside rim
  R4(1, 8, 13, 1, T);
  R4(4, 8, 1, 1, Td);
  R4(10, 8, 1, 1, Td);
  // cream block spots
  R4(7, 1, 2, 2, W);
  R4(7, 1, 2, 1, '#fff8e6');
  R4(8, 3, 1, 1, Wd);
  R4(3, 3, 2, 2, W);
  R4(4, 4, 1, 1, Wd);
  R4(10, 3, 2, 2, W);
  R4(10, 4, 1, 1, Wd);
  R4(7, 5, 2, 1, W);
  R4(6, 6, 2, 1, Wd);
  R4(3, 6, 2, 1, W);
  R4(10, 6, 2, 1, W);
  // dark brown pixel blocks
  R4(5, 5, 1, 1, Cd);
  R4(9, 4, 1, 1, Cd);
  R4(12, 3, 1, 1, Cd);
  R4(5, 7, 2, 1, Cd);
  R4(9, 7, 1, 1, Cd);
}

/**
 * Boo Phantom (Minecraft Boo Phantom inspired): chunky voxel ghost on an 18x17 cell grid.
 * Stepped white dome, pale blue-grey right/bottom shade, big dark square eyes with blue glints,
 * open dark mouth with two white fangs and a pink tongue, stubby side arms, three bottom lobes,
 * and a faint ghostly glow + tail wisp baked around the body.
 * `shy` variant: paler/bluer body with both stubby hands slapped over its face and pink blush.
 */
function booGrid(shy: boolean): string[] {
  const W = 18;
  const H = 17;
  const m: string[][] = Array.from({ length: H }, () => Array<string>(W).fill('.'));
  const span = (y: number, x0: number, x1: number, ch: string): void => {
    for (let x = x0; x <= x1; x += 1) m[y]![x] = ch;
  };

  // ---- silhouette in ink
  span(0, 6, 11, 'K');
  span(1, 4, 13, 'K');
  span(2, 3, 14, 'K');
  span(3, 2, 15, 'K');
  for (let y = 4; y <= 13; y += 1) span(y, 1, 16, 'K');
  // bottom lobes (left, middle, right) with gaps for the ghost skirt
  span(14, 1, 5, 'K');
  span(14, 7, 10, 'K');
  span(14, 12, 16, 'K');
  span(15, 1, 4, 'K');
  span(15, 8, 9, 'K');
  span(15, 13, 16, 'K');
  span(16, 2, 3, 'K');
  span(16, 14, 15, 'K');

  // ---- body fill: bright top dome, white body, pale blue-grey shade on the right + bottom
  span(1, 5, 12, 'H');
  span(2, 4, 13, 'H');
  span(3, 3, 14, 'H');
  for (let y = 4; y <= 13; y += 1) {
    span(y, 2, 15, y <= 7 ? 'H' : 'W');
    span(y, 14, 15, 'S');
  }
  for (const y of [12, 13]) {
    span(y, 2, 13, 'S');
    span(y, 12, 15, 'D');
  }
  // bottom lobes shading
  span(14, 2, 4, 'D');
  span(14, 8, 9, 'D');
  span(14, 13, 15, 'D');
  // soften the dome shoulder seams
  span(4, 2, 2, 'H');
  span(4, 15, 15, 'S');

  // ---- stubby arms: one cell bulge on each side, rows 7-9
  for (const y of [7, 8, 9]) {
    if (y === 9) {
      span(y, 0, 0, '.');
      span(y, 17, 17, '.');
      span(y, 1, 1, 'K');
      span(y, 16, 16, 'K');
      continue;
    }
    span(y, 0, 0, 'K');
    span(y, 17, 17, 'K');
    span(y, 1, 1, y === 8 ? 'W' : 'H');
    span(y, 16, 16, 'S');
  }
  // arm bottom outline at row 9 stays connected to the body outline
  m[9]![0] = 'K';
  m[9]![17] = 'K';
  m[10]![0] = '.';
  m[10]![17] = '.';

  if (!shy) {
    // ---- big dark square eyes (3x4 cells each) with icy glints
    for (const y of [6, 7, 8, 9]) {
      span(y, 4, 6, 'E');
      span(y, 10, 12, 'E');
    }
    m[6]![4] = 'e';
    m[6]![11] = 'e';
    m[8]![6] = 'q';
    m[8]![10] = 'q';
    // cute blush under the eyes
    m[10]![3] = 'B';
    m[10]![14] = 'B';
  } else {
    // ---- hands slapped over the face, with a tiny closed-eye peek underneath
    for (const [x0, x1] of [[2, 6], [11, 15]] as const) {
      for (let y = 4; y <= 8; y += 1) span(y, x0, x1, 'K');
      for (let y = 5; y <= 7; y += 1) span(y, x0 + 1, x1 - 1, 'H');
      // finger notches
      span(6, x0 + 2, x0 + 2, 'K');
      span(7, x0 + 2, x0 + 2, 'K');
      span(5, x0 + 1, x0 + 1, 'W');
      span(7, x1 - 1, x1 - 1, 'S');
    }
    // closed eyes peeking out just below the hands
    span(9, 4, 6, 'K');
    span(9, 10, 12, 'K');
    span(10, 6, 6, 'K');
    span(10, 10, 10, 'K');
    // blush on both cheeks
    span(10, 2, 3, 'B');
    span(10, 14, 15, 'B');
  }

  // ---- open mouth: dark opening with upper lip, two white fangs and a pink tongue
  span(10, 6, 11, 'K');
  for (const x of [6, 11]) {
    span(11, x, x, 'K');
    span(12, x, x, 'K');
  }
  span(11, 7, 10, 'M');
  span(12, 7, 10, 'M');
  m[11]![7] = 'T';
  m[11]![10] = 'T';
  m[12]![8] = 'P';
  m[12]![9] = 'p';
  span(13, 6, 11, 'K');

  return m.map((row) => row.join(''));
}

const BOO_PALETTE: Record<string, string> = {
  K: '#101a30',
  H: '#ffffff',
  W: '#f1f7ff',
  S: '#cfdff0',
  D: '#b1c8e1',
  E: '#0c1526',
  e: '#7fc4ff',
  q: '#26406b',
  M: '#35162b',
  P: '#ff7fa8',
  p: '#ffb1c9',
  T: '#ffffff',
  B: '#ffd0dd',
};

const BOO_SHY_PALETTE: Record<string, string> = {
  ...BOO_PALETTE,
  H: '#f3f9ff',
  W: '#dde9fa',
  S: '#bdd3ec',
  D: '#a3bfdc',
  B: '#f6a6c4',
  p: '#ffc0d4',
};

/** Draws Boo on a 100x90 canvas (18x17 cells at 5 px after the 1.25x upscale), centred at (50, 45). */
function drawBoo(g: Ctx, shy: boolean): void {
  g.save();
  g.scale(1.25, 1.25);
  g.translate(4, 2);
  // ghostly glow halo + trailing wisp behind the body
  oct(g, -3, 0, 78, 70, 12, 'rgba(150, 205, 255, 0.20)');
  oct(g, -1, 3, 74, 62, 9, 'rgba(190, 228, 255, 0.24)');
  px(g, 1, 64, 6, 4, 'rgba(196, 232, 255, 0.55)');
  px(g, 0, 59, 3, 3, 'rgba(196, 232, 255, 0.38)');
  px(g, 66, 65, 4, 3, 'rgba(196, 232, 255, 0.45)');
  drawMatrix(g, booGrid(shy), shy ? BOO_SHY_PALETTE : BOO_PALETTE, 4);
  g.restore();
}

/**
 * Bob-omb (blocky Minecraft-style wind-up bomb, inspired by the Bob-omb OptiFine texture pack):
 * dark navy/charcoal voxel cube with stepped edges, top-left bevel light, two tall white rectangular eyes
 * with dark pupils, two chunky yellow-orange blocky feet and a short fuse rope curling out the top.
 * The cyan wind-up key is a separate texture (`TEX.bobombKey`) so the scene can spin and glow it.
 * Anchors below are pixel offsets from the sprite's bottom-centre (origin 0.5, 1; canvas 120x110 = 96x88 * 1.25).
 */
export const BOBOMB_ART = {
  w: 120,
  h: 110,
  /** Fuse spark tip (top-left of the rope) and key shaft anchor (top-right/back of the cube). */
  fuseTip: { x: 3, y: -106 },
  keyAnchor: { x: 33, y: -78 },
} as const;

function bobombGrid(): string[] {
  const W = 24;
  const H = 22;
  const m: string[][] = Array.from({ length: H }, () => Array<string>(W).fill('.'));
  const set = (x: number, y: number, ch: string): void => {
    if (y >= 0 && y < H && x >= 0 && x < W) m[y]![x] = ch;
  };
  const span = (y: number, x0: number, x1: number, ch: string): void => {
    for (let x = x0; x <= x1; x += 1) set(x, y, ch);
  };
  const rect = (x0: number, y0: number, x1: number, y1: number, ch: string): void => {
    for (let y = y0; y <= y1; y += 1) span(y, x0, x1, ch);
  };

  // fuse rope curling up-left from the top of the bomb, ending in a blocky spark
  span(4, 13, 14, 'g');
  span(3, 13, 14, 'G');
  set(13, 3, 'g');
  span(2, 12, 13, 'G');
  set(12, 2, 'g');
  span(1, 11, 12, 'g');
  set(12, 1, 'S');
  set(11, 0, 's');
  set(12, 0, 'S');
  set(10, 1, 's');
  set(13, 0, 's');

  // stepped voxel cube silhouette
  span(5, 6, 17, 'K');
  span(6, 5, 18, 'K');
  for (let y = 7; y <= 16; y += 1) span(y, 4, 19, 'K');
  span(17, 5, 18, 'K');
  span(18, 6, 17, 'K');

  // lit top face + bevel
  span(5, 7, 16, 'H');
  span(5, 7, 9, 'h');
  span(6, 6, 17, 'H');
  span(6, 6, 10, 'h');
  set(11, 6, 'H');
  span(6, 12, 17, 'H');

  // front face: lighter left edge, dark navy main, shaded right side
  for (let y = 7; y <= 15; y += 1) {
    span(y, 5, 6, 'n');
    span(y, 7, 16, 'N');
    span(y, 17, 18, 'D');
  }
  span(16, 5, 18, 'd');
  span(17, 6, 17, 'd');
  // blocky voxel seams / wear on the lower cube
  set(5, 13, 'D');
  set(6, 14, 'D');
  set(17, 9, 'd');
  set(18, 14, 'd');
  set(7, 15, 'd');
  set(15, 15, 'N');

  // two tall white rectangular eyes with dark pupils and a cool shade column
  rect(7, 8, 9, 12, 'E');
  rect(14, 8, 16, 12, 'E');
  rect(9, 8, 9, 12, 'e');
  rect(16, 8, 16, 12, 'e');
  rect(8, 10, 8, 11, 'P');
  rect(15, 10, 15, 11, 'P');
  set(8, 10, 'Q');
  set(15, 10, 'Q');

  // chunky yellow-orange blocky feet
  span(19, 4, 9, 'K');
  span(19, 14, 19, 'K');
  set(3, 20, 'K');
  span(20, 4, 8, 'Y');
  set(4, 20, 'y');
  set(5, 20, 'y');
  set(8, 20, 'O');
  set(9, 20, 'K');
  set(3, 21, 'K');
  span(21, 4, 8, 'O');
  set(9, 21, 'K');
  set(14, 20, 'K');
  span(20, 15, 19, 'Y');
  set(15, 20, 'y');
  set(16, 20, 'y');
  set(19, 20, 'O');
  set(20, 20, 'K');
  set(14, 21, 'K');
  span(21, 15, 19, 'O');
  set(20, 21, 'K');

  return m.map((row) => row.join(''));
}

const BOBOMB_PALETTE: Record<string, string> = {
  K: '#0b1020',
  H: '#42578a',
  h: '#7391cf',
  n: '#33446c',
  N: '#263250',
  D: '#1a2338',
  d: '#111827',
  E: '#f6fbff',
  e: '#c6d9f0',
  P: '#080d18',
  Q: '#5fb8ff',
  Y: '#ffb52e',
  y: '#ffe066',
  O: '#d97a16',
  G: '#c79a52',
  g: '#7a5a2e',
  S: '#fff3a0',
  s: '#ff9a2e',
};

/** Draws Bob-omb on a 96x88 grid at 4 px cells (scaled 1.25x to 120x110 in `buildTextures`). */
function drawBobomb(g: Ctx): void {
  drawMatrix(g, bobombGrid(), BOBOMB_PALETTE, 4);
}

/** Cyan/teal wind-up key (44x40, shaft on the left, anchored at its base so it spins around the shaft). */
function drawBobombKey(g: Ctx): void {
  const c = '#39d7e6';
  const h = '#a8f7ff';
  const d = '#158a9c';
  const dd = '#0c5a6a';
  // shaft pointing into the bomb
  px(g, 0, 15, 20, 10, INK);
  px(g, 2, 17, 17, 6, c);
  px(g, 2, 17, 17, 2, h);
  px(g, 2, 22, 17, 1, d);
  px(g, 14, 17, 2, 6, dd);
  // blocky key bow with stepped corners
  oct(g, 12, 3, 30, 34, 6, INK);
  oct(g, 15, 6, 24, 28, 5, c);
  px(g, 19, 7, 12, 3, h);
  px(g, 17, 10, 3, 8, h);
  px(g, 21, 31, 12, 2, d);
  px(g, 36, 13, 2, 14, d);
  px(g, 16, 8, 3, 3, h);
  // square cut-outs make it read as a wind-up key bow
  for (const [hx, hy] of [[18, 12], [27, 12], [18, 23], [27, 23]] as const) {
    oct(g, hx - 1, hy - 1, 9, 9, 2, INK);
    oct(g, hx + 1, hy + 1, 5, 5, 1, '#0e1628');
  }
}

/** Additive glow mask matching Bob-omb's cube body (80x70, drawn white so the scene can tint it red/white). */
function drawBombGlow(g: Ctx): void {
  oct(g, 0, 0, 80, 70, 12, 'rgba(255, 255, 255, 0.85)');
  oct(g, 8, 6, 64, 58, 8, '#ffffff');
  px(g, 14, 10, 20, 6, '#ffffff');
}

/** Blocky pixel explosion core (96x96): white/yellow core, orange/red stepped body, dark-red ragged edge. */
function drawBoom(g: Ctx): void {
  const R = (x: number, y: number, w: number, h: number, col: string): void => px(g, x, y, w, h, col);
  // ragged dark-red / red edge blocks
  R(8, 8, 24, 12, '#c9301c');
  R(64, 8, 24, 12, '#c9301c');
  R(8, 76, 24, 12, '#c9301c');
  R(64, 76, 24, 12, '#c9301c');
  R(0, 40, 12, 16, '#c9301c');
  R(84, 40, 12, 16, '#c9301c');
  R(40, 0, 16, 12, '#c9301c');
  R(40, 84, 16, 12, '#c9301c');
  R(4, 24, 8, 8, '#f0512a');
  R(84, 24, 8, 8, '#f0512a');
  R(4, 64, 8, 8, '#f0512a');
  R(84, 64, 8, 8, '#f0512a');
  R(24, 4, 8, 8, '#f0512a');
  R(64, 4, 8, 8, '#f0512a');
  R(24, 84, 8, 8, '#f0512a');
  R(64, 84, 8, 8, '#f0512a');
  // stepped hot body
  oct(g, 12, 12, 72, 72, 20, '#f0512a');
  oct(g, 18, 18, 60, 60, 16, '#ff8a1e');
  oct(g, 26, 26, 44, 44, 12, '#ffd93f');
  oct(g, 34, 34, 28, 28, 8, '#fff6c8');
  oct(g, 42, 42, 12, 12, 4, '#ffffff');
  // stray bright pixel debris inside the body
  R(16, 34, 4, 4, '#ffd93f');
  R(76, 34, 4, 4, '#ffd93f');
  R(16, 58, 4, 4, '#ffd93f');
  R(76, 58, 4, 4, '#ffd93f');
  R(34, 16, 4, 4, '#ffd93f');
  R(58, 16, 4, 4, '#ffd93f');
  R(34, 76, 4, 4, '#ffd93f');
  R(58, 76, 4, 4, '#ffd93f');
}

/** Ring of blocky dashes at exactly `BOBOMB.blastRadius` (368x368, centred at 184,184; radius 170 at scale 1). */
function drawBoomRing(g: Ctx): void {
  const c = 184;
  const r = BOBOMB.blastRadius;
  const dashes = 52;
  for (let layer = 0; layer < 2; layer += 1) {
    for (let i = 0; i < dashes; i += 1) {
      if (layer === 1 && i % 3 === 0) continue;
      const a = (i / dashes) * Math.PI * 2;
      const x = Math.round(c + Math.cos(a) * r);
      const y = Math.round(c + Math.sin(a) * r);
      const size = layer === 0 ? 16 : 8;
      g.fillStyle = layer === 0 ? '#1b140d' : i % 2 === 0 ? '#fff6c8' : '#ffb02e';
      g.fillRect(x - size / 2, y - size / 2, size, size);
    }
  }
}

/** Blocky floor scorch decal left behind by the blast (56x18), fades out in the scene. */
function drawScorch(g: Ctx): void {
  oct(g, 0, 3, 56, 12, 4, 'rgba(20, 14, 10, 0.35)');
  oct(g, 6, 1, 44, 16, 5, 'rgba(20, 14, 10, 0.5)');
  oct(g, 14, 4, 28, 10, 3, 'rgba(8, 6, 4, 0.72)');
  px(g, 20, 2, 6, 4, 'rgba(8, 6, 4, 0.6)');
  px(g, 34, 12, 5, 4, 'rgba(8, 6, 4, 0.55)');
}

// ---------------------------------------------------------------- weapons & fx

function drawSword(g: Ctx): void {
  drawMatrix(
    g,
    [
      '.....KKKKKKKKKKKKKK.',
      '.KHHHGKBBBBBBBBBBBK.',
      '.KHHHGKSSSSSSSSSSSSK',
      '.KHHHgKTTTTTTTTTTTK.',
      '.....KKKKKKKKKKKKK..',
    ],
    { K: INK, H: '#a8662f', G: '#ffd23f', g: '#d9a420', B: '#f5fbff', S: '#b9cadb', T: '#8fa3b8' },
    4,
  );
}

function drawSlash(g: Ctx): void {
  const cx = 70;
  const cy = 70;
  g.save();
  // wide cyan outer wedge
  for (let a = -1.3; a <= 1.3; a += 0.085) {
    const r = 54;
    g.fillStyle = 'rgba(120, 224, 255, 0.92)';
    const s = 14;
    g.fillRect(Math.round(cx + Math.cos(a) * r - s / 2), Math.round(cy + Math.sin(a) * r - s / 2), s, s);
  }
  // bright white core streak
  for (let a = -1.15; a <= 1.15; a += 0.08) {
    const r = 46;
    g.fillStyle = 'rgba(255, 255, 255, 1)';
    const s = 11;
    g.fillRect(Math.round(cx + Math.cos(a) * r - s / 2), Math.round(cy + Math.sin(a) * r - s / 2), s, s);
  }
  // trailing inner sparkle blocks
  for (let a = -0.9; a <= 0.9; a += 0.22) {
    const r = 34;
    g.fillStyle = 'rgba(190, 244, 255, 0.85)';
    g.fillRect(Math.round(cx + Math.cos(a) * r - 4), Math.round(cy + Math.sin(a) * r - 4), 8, 8);
  }
  g.restore();
}

function drawGlove(g: Ctx): void {
  const K = '#0c1a45';
  const B = '#3474ee';
  const L = '#5b9bff';
  const H = '#a9d2ff';
  const D = '#2456c4';
  const Dd = '#1c3f9e';
  const Y = '#ffd23f';
  // outline silhouette
  px(g, 8, 4, 12, 22, K);
  px(g, 21, 2, 12, 24, K);
  px(g, 34, 4, 12, 22, K);
  px(g, 47, 8, 11, 20, K);
  px(g, 8, 16, 50, 30, K);
  px(g, 3, 20, 10, 18, K);
  px(g, 9, 42, 52, 10, K);
  px(g, 12, 44, 44, 24, K);
  // finger fills
  px(g, 11, 7, 6, 18, L);
  px(g, 24, 5, 6, 20, B);
  px(g, 37, 7, 6, 18, B);
  px(g, 50, 11, 5, 16, D);
  // palm
  px(g, 11, 19, 41, 14, B);
  px(g, 11, 19, 20, 5, L);
  px(g, 46, 19, 6, 24, D);
  px(g, 11, 33, 41, 9, D);
  px(g, 11, 39, 38, 4, Dd);
  // thumb
  px(g, 6, 23, 5, 12, L);
  px(g, 6, 31, 5, 4, D);
  // knuckle highlights
  px(g, 13, 8, 3, 3, H);
  px(g, 26, 6, 3, 3, H);
  px(g, 39, 8, 3, 3, H);
  px(g, 52, 12, 3, 3, H);
  // yellow emblem (blocky four-point star) on the back of the hand
  px(g, 31, 19, 12, 20, '#8a5a00');
  px(g, 25, 25, 24, 8, '#8a5a00');
  px(g, 33, 21, 8, 16, Y);
  px(g, 27, 27, 20, 4, Y);
  px(g, 34, 21, 3, 3, '#fff3b0');
  // cuff
  px(g, 11, 44, 46, 4, L);
  px(g, 11, 44, 46, 1, H);
  px(g, 15, 48, 38, 17, Dd);
  px(g, 15, 48, 38, 4, B);
  px(g, 19, 56, 5, 5, H);
  px(g, 44, 56, 5, 5, H);
  px(g, 15, 63, 38, 2, K);
}

function drawShock(g: Ctx): void {
  const cx = 70;
  const cy = 70;
  for (let a = 0; a < Math.PI * 2; a += 0.15) {
    const r1 = 58;
    px(g, Math.round(cx + Math.cos(a) * r1 - 8), Math.round(cy + Math.sin(a) * r1 - 8), 16, 16, 'rgba(96, 186, 255, 0.95)');
    const r2 = 44;
    px(g, Math.round(cx + Math.cos(a + 0.075) * r2 - 8), Math.round(cy + Math.sin(a + 0.075) * r2 - 8), 16, 16, 'rgba(255, 255, 255, 0.95)');
    if (Math.floor(a / 0.15) % 2 === 0) {
      const r3 = 68;
      px(g, Math.round(cx + Math.cos(a + 0.04) * r3 - 5), Math.round(cy + Math.sin(a + 0.04) * r3 - 5), 10, 10, 'rgba(180, 232, 255, 0.85)');
    }
  }
}

// ---------------------------------------------------------------- Peach & Daisy weapons / fx

function drawWand(g: Ctx): void {
  drawMatrix(
    g,
    [
      '..KK.KK..',
      '.KPPKPPK.',
      'KPHPPPPPK',
      'KPPPPPPPK',
      '.KPPPPPK.',
      '..KPPPK..',
      '...KPK...',
      '..KGGGK..',
      '...KWK...',
      '...KWK...',
      '...KKK...',
    ],
    { K: '#3a1428', P: '#ff6fb5', H: '#ffd6eb', G: '#ffd23f', W: '#fff4fa' },
    4,
  );
}

function drawHeart(g: Ctx): void {
  drawMatrix(
    g,
    [
      '.KK...KK.',
      'KPPK.KPPK',
      'KPWPKPPPK',
      'KPPPPPPPK',
      'KPPPPPmPK',
      '.KPPPmPK.',
      '..KPPmK..',
      '...KKK...',
    ],
    { K: '#3a1428', P: '#ff7fc0', W: '#fff0f8', m: '#d94f99' },
    4,
  );
}

/** Daisy's Flower Hammer: chunky golden mallet head with a white daisy on a green stem handle. */
function drawHammer(g: Ctx): void {
  const DK = '#2a1608';
  const GOLD = '#ffb52e';
  const GOLD_HI = '#ffe08a';
  const GOLD_LO = '#d98a1e';
  const GOLD_DK = '#a86412';
  // green stem handle (from the mallet head down to the grip)
  px(g, 38, 26, 20, 54, DK);
  px(g, 41, 28, 14, 50, '#3fae4a');
  px(g, 43, 28, 5, 50, '#7fe06c');
  px(g, 51, 28, 4, 50, '#237a33');
  for (const y of [44, 58, 70]) px(g, 41, y, 14, 3, '#237a33');
  // mallet head silhouette
  px(g, 12, 2, 72, 44, DK);
  px(g, 8, 6, 80, 36, DK);
  // mallet head fill
  px(g, 13, 5, 70, 38, GOLD_DK);
  px(g, 11, 9, 74, 30, GOLD_DK);
  px(g, 14, 6, 68, 10, GOLD_HI);
  px(g, 14, 16, 68, 18, GOLD);
  px(g, 14, 34, 68, 8, GOLD_LO);
  px(g, 14, 40, 68, 3, GOLD_DK);
  px(g, 16, 7, 30, 4, '#fff3b0');
  // white daisy petals around a golden centre (blocky 8-petal flower)
  const petal = (x: number, y: number, w: number, h: number, col: string) => {
    px(g, x - 2, y - 2, w + 4, h + 4, '#7a4a10');
    px(g, x, y, w, h, col);
  };
  petal(41, 7, 14, 9, '#fffaf0');
  petal(41, 33, 14, 9, '#fffaf0');
  petal(33, 17, 10, 14, '#fff4e2');
  petal(54, 17, 10, 14, '#fff4e2');
  petal(34, 10, 7, 8, '#ffffff');
  petal(56, 10, 7, 8, '#ffffff');
  petal(34, 28, 7, 8, '#fff4e2');
  petal(56, 28, 7, 8, '#fff4e2');
  // golden flower centre with highlight
  px(g, 42, 16, 16, 16, '#8a5208');
  px(g, 44, 18, 12, 12, '#ffd23f');
  px(g, 46, 19, 5, 4, '#fff3b0');
  px(g, 44, 26, 12, 3, '#d98a1e');
  // little leaf by the stem
  px(g, 56, 50, 14, 8, DK);
  px(g, 58, 52, 10, 4, '#5cc94b');
  px(g, 30, 58, 10, 7, DK);
  px(g, 32, 60, 6, 3, '#3fae4a');
}

/** Expanding flower-shaped shockwave for Daisy's smash: white petals, golden core, green leaf ticks. */
function drawFlowerShock(g: Ctx): void {
  const cx = 70;
  const cy = 70;
  for (let a = 0; a < Math.PI * 2; a += 0.2) {
    const outer = 50;
    const petal = 20;
    const c = Math.floor(a / 0.2) % 2 === 0 ? 'rgba(255, 250, 240, 0.96)' : 'rgba(255, 228, 240, 0.94)';
    px(g, cx + Math.cos(a) * outer - petal / 2, cy + Math.sin(a) * outer - petal / 2, petal, petal, 'rgba(122, 74, 16, 0.55)');
    px(g, cx + Math.cos(a) * outer - petal / 2 + 2, cy + Math.sin(a) * outer - petal / 2 + 2, petal - 4, petal - 4, c);
    const inner = 30;
    px(g, cx + Math.cos(a + 0.1) * inner - 5, cy + Math.sin(a + 0.1) * inner - 5, 10, 10, 'rgba(255, 210, 63, 0.95)');
    if (Math.floor(a / 0.2) % 3 === 0) {
      const leaf = 64;
      px(g, cx + Math.cos(a + 0.4) * leaf - 5, cy + Math.sin(a + 0.4) * leaf - 5, 10, 10, 'rgba(92, 201, 75, 0.92)');
    }
  }
}


// ---------------------------------------------------------------- Bowser & Waluigi weapons / fx

/** Bowser's always-held Fire Flower: blocky orange/yellow flame petals on a green stem. */
function drawFireFlower(g: Ctx): void {
  drawMatrix(
    g,
    [
      '....K..K....',
      '...KYKKYK...',
      '..KYYKKYYK..',
      '.KYYOYYOYYK.',
      '.KYOOYYOOYK.',
      'KYYOROOYOYYK',
      'KYYORRRROYYK',
      'KYYORRRROYYK',
      '.KKYOOOOYKK.',
      '..KKGGGGKK..',
      '...KGGGGK...',
      '..KGgGGgGK..',
      '.KLKGGGGKLK.',
      '..KGgGGgGK..',
      '...KGGGGK...',
      '...KKKKKK...',
    ],
    { K: '#2a1a08', Y: '#ffe066', O: '#ff9a2e', R: '#f0512a', G: '#3fae4a', g: '#237a33', L: '#7fe06c' },
    4,
  );
}

/** Bowser's Fire Flower projectile: compact blocky orange/yellow fireball with a red-hot core. */
function drawFireball(g: Ctx): void {
  drawMatrix(
    g,
    [
      '...KKK...',
      '..KYYYK..',
      '.KYYOYYK.',
      'KYYOROYYK',
      'KYORRRROK',
      '.KYORROK.',
      '..KYYYK..',
      '...KKK...',
    ],
    { K: '#2a1608', Y: '#ffe066', O: '#ff9a2e', R: '#f0512a' },
    4,
  );
}

/** Waluigi's always-held Racket: purple/yellow blocky tennis racket with a visible string grid. */
function drawRacket(g: Ctx): void {
  drawMatrix(
    g,
    [
      '....KKKKKK....',
      '..KKPPPPPPKK..',
      '.KPPPPPPPPPPK.',
      'KPPYYYYYYYYPPK',
      'KPPYJYJJYJYPPK',
      'KPPYYYYYYYYPPK',
      'KPPYJYJJYJYPPK',
      'KPPYJYJJYJYPPK',
      'KPPYYYYYYYYPPK',
      'KPPYJYJJYJYPPK',
      'KPPYYYYYYYYPPK',
      '.KPPPPPPPPPPK.',
      '..KKPPPPPPKK..',
      '...KPPYYPPK...',
      '....KYYYYK....',
      '....KPPPPK....',
      '....KYYYYK....',
      '....KPPPPK....',
      '....KPPPPK....',
      '....KYYYYK....',
      '....KKKKKK....',
    ],
    { K: '#1c1026', P: '#7b3fc4', Y: '#ffd23f', J: '#2a1838' },
    4,
  );
}

/** Waluigi's racket swing: long whipping purple/yellow arc with a white-hot leading edge. */
function drawRacketArc(g: Ctx): void {
  const cx = 80;
  const cy = 84;
  // wide purple outer wedge
  for (let a = -1.35; a <= 1.35; a += 0.075) {
    const r = 66;
    const s = 16;
    px(g, cx + Math.cos(a) * r - s / 2, cy + Math.sin(a) * r - s / 2, s, s, 'rgba(157, 107, 255, 0.92)');
  }
  // yellow inner arc
  for (let a = -1.25; a <= 1.25; a += 0.07) {
    const r = 55;
    const s = 12;
    px(g, cx + Math.cos(a) * r - s / 2, cy + Math.sin(a) * r - s / 2, s, s, 'rgba(255, 210, 63, 0.96)');
  }
  // bright white leading streak
  for (let a = -1.1; a <= 1.1; a += 0.075) {
    const r = 44;
    const s = 9;
    px(g, cx + Math.cos(a) * r - s / 2, cy + Math.sin(a) * r - s / 2, s, s, 'rgba(255, 255, 255, 1)');
  }
  // trailing spin streak blocks behind the swing
  for (let a = -0.9; a <= 0.9; a += 0.26) {
    const r = 28;
    px(g, cx + Math.cos(a) * r - 4, cy + Math.sin(a) * r - 4, 8, 8, 'rgba(201, 168, 255, 0.85)');
  }
  // whip tail streaks near the top/bottom of the arc
  px(g, cx + 30, cy - 62, 26, 6, 'rgba(255, 234, 140, 0.9)');
  px(g, cx + 30, cy + 56, 26, 6, 'rgba(255, 234, 140, 0.9)');
}

/** Blocky right-pointing chevron at the hero's feet, tinted per hero in the scene (mirrored for left). */
function drawFacingCue(g: Ctx): void {
  drawMatrix(g, ['.KKK..', 'KWWWK.', 'KWWWWK', 'KWWWK.', '.KKK..'], { K: INK, W: '#ffffff' }, 3);
}

/** Small blocky "Z" for sleepy particles. */
function drawZzz(g: Ctx): void {
  px(g, 3, 3, 10, 10, '#1b140d');
  px(g, 4, 4, 8, 8, '#f4f6fb');
  px(g, 5, 5, 6, 2, '#ffffff');
  px(g, 8, 7, 2, 2, '#c9d2e4');
  px(g, 6, 9, 2, 2, '#c9d2e4');
  px(g, 5, 11, 6, 2, '#ffffff');
}

// ---------------------------------------------------------------- weather sprites

function drawPetal(g: Ctx): void {
  px(g, 3, 0, 4, 2, '#ffe1ee');
  px(g, 1, 2, 8, 3, '#ffb6d3');
  px(g, 0, 3, 3, 2, '#ff9cc2');
  px(g, 2, 5, 4, 2, '#ffd0e2');
  px(g, 6, 2, 3, 2, '#ffeaf3');
  px(g, 4, 4, 1, 2, '#f07fae');
}

function drawRainStreak(g: Ctx): void {
  px(g, 1, 0, 2, 8, 'rgba(255, 214, 232, 0.95)');
  px(g, 1, 0, 2, 3, 'rgba(255, 255, 255, 0.95)');
  px(g, 0, 6, 2, 4, 'rgba(255, 190, 216, 0.7)');
}

function drawSpark(g: Ctx): void {
  px(g, 4, 0, 2, 10, '#ffe36b');
  px(g, 0, 4, 10, 2, '#ffe36b');
  px(g, 2, 2, 6, 6, '#fff3a8');
  px(g, 3, 3, 4, 4, '#ffffff');
  px(g, 4, 1, 2, 2, '#ffffff');
}

function drawButterfly(g: Ctx): void {
  // white wings (tinted per butterfly in the scene), dark body
  px(g, 0, 1, 6, 5, '#ffffff');
  px(g, 10, 1, 6, 5, '#ffffff');
  px(g, 1, 6, 4, 4, '#fff3c4');
  px(g, 11, 6, 4, 4, '#fff3c4');
  px(g, 1, 1, 2, 2, '#ffd6e6');
  px(g, 13, 1, 2, 2, '#ffd6e6');
  px(g, 6, 2, 4, 8, '#2a1c12');
  px(g, 7, 0, 1, 3, '#2a1c12');
  px(g, 8, 0, 1, 3, '#2a1c12');
  px(g, 3, 2, 2, 3, '#e8c46a');
  px(g, 11, 2, 2, 3, '#e8c46a');
}

function drawLeaf(g: Ctx): void {
  px(g, 3, 0, 6, 2, '#ffe9b0');
  px(g, 1, 2, 10, 4, '#ffffff');
  px(g, 0, 4, 12, 3, '#ffe2a0');
  px(g, 2, 7, 8, 2, '#e8b45a');
  px(g, 11, 0, 1, 3, '#b8883a');
  px(g, 5, 2, 1, 6, '#d9a84a');
  px(g, 8, 3, 3, 1, '#d9a84a');
  px(g, 3, 5, 3, 1, '#d9a84a');
}

function drawSnow(g: Ctx): void {
  px(g, 2, 0, 4, 8, '#ffffff');
  px(g, 0, 2, 8, 4, '#ffffff');
  px(g, 1, 1, 6, 6, '#f4fbff');
  px(g, 3, 3, 2, 2, '#cfe6fb');
}

function drawFlake(g: Ctx): void {
  px(g, 6, 0, 2, 14, '#ffffff');
  px(g, 0, 6, 14, 2, '#ffffff');
  px(g, 2, 2, 3, 3, '#ffffff');
  px(g, 9, 2, 3, 3, '#ffffff');
  px(g, 2, 9, 3, 3, '#ffffff');
  px(g, 9, 9, 3, 3, '#ffffff');
  px(g, 4, 4, 6, 6, '#f2faff');
  px(g, 5, 5, 4, 4, '#cfe6fb');
  px(g, 6, 6, 2, 2, '#ffffff');
}

// ---------------------------------------------------------------- platforms

function platformBase(
  g: Ctx,
  w: number,
  h: number,
  frame: string,
  body: string,
  rim: string,
  rimHi: string,
  edge: string,
  shades: readonly string[],
  brickW: number,
  brickH: number,
  topInset: number,
  bottom: string,
): void {
  oct(g, 0, 0, w, h, 4, frame);
  oct(g, 3, 3, w - 6, h - 6, 3, body);
  px(g, 6, 3, w - 12, 7, rim);
  px(g, 6, 3, w - 12, 2, rimHi);
  px(g, 6, 12, w - 12, 3, edge);
  let row = 0;
  for (let y = topInset; y < h - 5; y += brickH) {
    const offset = row % 2 === 0 ? 0 : -brickW / 2;
    for (let x = 6, i = 0; x < w - 6; x += brickW, i += 1) {
      const bx = Math.max(6, x + offset);
      const bw = Math.min(brickW - 2, w - 6 - bx);
      if (bw <= 0) continue;
      px(g, bx + 1, y, bw, brickH - 2, shades[(i + row * 3) % shades.length]!);
      px(g, bx + 1, y, Math.min(14, bw), 2, 'rgba(255,255,255,0.28)');
      px(g, bx + 1, y + brickH - 4, bw, 2, 'rgba(0,0,0,0.16)');
    }
    row += 1;
  }
  px(g, 6, h - 7, w - 12, 4, bottom);
}

/** Seasonal dressing drawn over the top rim of any platform. */
function seasonPlatformDressing(g: Ctx, w: number, h: number, season: SeasonId): void {
  if (season === 'winter') {
    // snow cap with lumps, overhang and little icicles
    px(g, 3, 2, w - 6, 9, '#ffffff');
    px(g, 3, 2, w - 6, 2, '#ffffff');
    px(g, 3, 10, w - 6, 3, '#cfe2f3');
    for (let x = 10, i = 0; x < w - 26; x += 34, i += 1) {
      const lx = x + (i % 2) * 8;
      px(g, lx, 11, 22, 5, '#ffffff');
      px(g, lx + 2, 15, 18, 3, '#bcd6ec');
    }
    for (let x = 16; x < w - 20; x += 44) {
      px(g, x, 13, 5, 9, '#e6f3ff');
      px(g, x + 3, 13, 2, 6, '#c3dbf1');
    }
    px(g, 4, 2, w - 8, 2, '#ffffff');
    return;
  }
  if (season === 'autumn') {
    // golden grass strip + fallen leaf confetti
    px(g, 4, 2, w - 8, 8, '#e8a63e');
    px(g, 4, 2, w - 8, 3, '#ffd77a');
    px(g, 4, 9, w - 8, 3, '#a86a28');
    for (let x = 14, i = 0; x < w - 22; x += 36, i += 1) {
      px(g, x, 3, 5, 5, '#c98a30');
      px(g, x + 2, 1, 3, 4, '#f6c35c');
      if (i % 3 === 0) {
        px(g, x + 16, 5, 8, 4, '#e0662e');
        px(g, x + 20, 8, 4, 3, '#d9482a');
      } else if (i % 3 === 1) {
        px(g, x + 18, 6, 7, 4, '#ffce5c');
      }
    }
    return;
  }
  if (season === 'spring') {
    // fresh green turf + tiny blossoms
    px(g, 4, 2, w - 8, 7, '#63c043');
    px(g, 4, 2, w - 8, 2, '#9be86c');
    px(g, 4, 8, w - 8, 2, '#4ea736');
    for (let x = 12, i = 0; x < w - 20; x += 28, i += 1) {
      const lx = x + (i % 2) * 6;
      px(g, lx, 1, 4, 5, '#7ed455');
      px(g, lx + 1, 0, 2, 2, '#c4f995');
      if (i % 3 === 0) {
        px(g, lx + 12, 1, 5, 5, '#ffd3e4');
        px(g, lx + 13, 2, 3, 3, '#ffe9a8');
      } else if (i % 3 === 2 && x + 20 < w - 12) {
        px(g, lx + 12, 2, 4, 4, '#ffffff');
        px(g, lx + 13, 3, 2, 2, '#ffe066');
      }
    }
    return;
  }
  // summer: bright hot highlight + lush sprouts and a vine
  px(g, 4, 2, w - 8, 7, '#5fbf3f');
  px(g, 4, 2, w - 8, 2, '#c9f79a');
  px(g, 4, 8, w - 8, 2, '#3f9a34');
  for (let x = 18, i = 0; x < w - 26; x += 52, i += 1) {
    px(g, x, 1, 5, 6, '#3f9a34');
    px(g, x + 3, 3, 7, 3, '#7fdd57');
    px(g, x + 1, 0, 3, 2, '#a9f07a');
    if (i % 2 === 1) {
      px(g, x + 20, 2, 5, 5, '#ff8a3c');
      px(g, x + 21, 3, 3, 3, '#ffe066');
    }
  }
  void h;
}

function drawStonePlatform(g: Ctx, w: number, h: number, season: SeasonId): void {
  const palettes: Record<SeasonId, { frame: string; body: string; rim: string; rimHi: string; edge: string; shades: string[]; bottom: string }> = {
    spring: { frame: '#20262e', body: '#99a6b4', rim: '#f4e6ea', rimHi: '#fff7f9', edge: '#73808f', shades: ['#a3afbd', '#96a3b2', '#adb9c6', '#929fad'], bottom: '#5f6b79' },
    summer: { frame: '#1f2a33', body: '#9fb2c4', rim: '#fff3c9', rimHi: '#fffbe6', edge: '#74889c', shades: ['#a9bccd', '#9bafc2', '#b4c7d7', '#97abbe'], bottom: '#63788c' },
    autumn: { frame: '#2b2119', body: '#a6968a', rim: '#f6d58e', rimHi: '#ffedc2', edge: '#84736a', shades: ['#b0a094', '#a39286', '#b9aa9d', '#9d8c81'], bottom: '#6f6058' },
    winter: { frame: '#16222f', body: '#9db4cb', rim: '#e8f1fa', rimHi: '#ffffff', edge: '#738ca6', shades: ['#a8bed4', '#9ab1c9', '#b2c7dc', '#95acc4'], bottom: '#647d97' },
  };
  const p = palettes[season];
  platformBase(g, w, h, p.frame, p.body, p.rim, p.rimHi, p.edge, p.shades, 46, 13, 15, p.bottom);
  seasonPlatformDressing(g, w, h, season);
}

function drawBrickPlatform(g: Ctx, w: number, h: number, season: SeasonId): void {
  const palettes: Record<SeasonId, { frame: string; body: string; rim: string; rimHi: string; edge: string; shades: string[]; bottom: string }> = {
    spring: { frame: '#2a1a10', body: '#c47c46', rim: '#ffe2ae', rimHi: '#fff3da', edge: '#96592b', shades: ['#d08a52', '#c37d47', '#d8935a', '#bd7742'], bottom: '#844c24' },
    summer: { frame: '#2b1c0c', body: '#cf8a3e', rim: '#ffe98a', rimHi: '#fff7c4', edge: '#a2631f', shades: ['#dc9a4c', '#cf8c41', '#e3a458', '#c9843b'], bottom: '#8e5518' },
    autumn: { frame: '#2a140c', body: '#b85a30', rim: '#ffc66b', rimHi: '#ffe6ad', edge: '#8a3e1e', shades: ['#c76a3c', '#b95c31', '#d17a48', '#b0552c'], bottom: '#7c3518' },
    winter: { frame: '#1a2532', body: '#b7704a', rim: '#dceaf8', rimHi: '#ffffff', edge: '#8a5a45', shades: ['#c27f5b', '#b4704d', '#c98a66', '#ad6a48'], bottom: '#7f5240' },
  };
  const p = palettes[season];
  platformBase(g, w, h, p.frame, p.body, p.rim, p.rimHi, p.edge, p.shades, 44, 11, 15, p.bottom);
  seasonPlatformDressing(g, w, h, season);
}

// ---------------------------------------------------------------- backdrop

function mix(a: number, b: number, t: number): string {
  const ar = (a >> 16) & 255;
  const ag = (a >> 8) & 255;
  const ab = a & 255;
  const br = (b >> 16) & 255;
  const bg = (b >> 8) & 255;
  const bb = b & 255;
  const r = Math.round(ar + (br - ar) * t);
  const gg = Math.round(ag + (bg - ag) * t);
  const bl = Math.round(ab + (bb - ab) * t);
  return `rgb(${r},${gg},${bl})`;
}

interface Theme {
  sky: [number, number][];
  band: string;
  sunX: number;
  sunY: number;
  sunCore: [string, string, string];
  rays: string;
  halos: string[];
  cloud: { body: string; shade: string; soft: string };
  farHill: [string, string, string];
  nearHill: [string, string, string];
  castle: { wall: string; wallDark: string; wallLight: string; mortar: string; roof: string; roofHi: string; windowDark: string; windowLit: string; snow: boolean };
  bush: [string, string, string, string];
  pipe: { K: string; body: string; light: string; hi: string; dark: string };
  qBlock: { qBody: string; qHi: string; qLo: string; brickBody: string; brickHi: string; brickLo: string };
  tree: 'blossom' | 'palm' | 'maple' | 'pine';
}

const THEMES: Record<SeasonId, Theme> = {
  spring: {
    sky: [[0, 0x3fa9ec], [220, 0x74cdf5], [420, 0xb6e8fa], [550, 0xe6f6f1], [GROUND_TOP, 0xfdeef2]],
    band: 'rgba(255,255,255,0.08)',
    sunX: 1092,
    sunY: 104,
    sunCore: ['#ffd95e', '#ffe98a', '#fff8d0'],
    rays: '#ffec9a',
    halos: ['rgba(255,246,200,0.20)', 'rgba(255,246,200,0.14)'],
    cloud: { body: '#ffffff', shade: '#f3dce8', soft: '#fff1f7' },
    farHill: ['#f2b3cb', '#e79fbb', '#fbd2e1'],
    nearHill: ['#77c56b', '#65b25f', '#a2e28e'],
    castle: { wall: '#d5dff1', wallDark: '#bcc9e2', wallLight: '#e9eff9', mortar: '#a0afce', roof: '#e8708f', roofHi: '#ff9db5', windowDark: '#7d8fb5', windowLit: '#ffe9a8', snow: false },
    bush: ['#2f7a44', '#4aa257', '#7ad374', '#b4ef9a'],
    pipe: { K: '#10301a', body: '#2f9e44', light: '#6fdc72', hi: '#b4f59a', dark: '#1d6b2f' },
    qBlock: { qBody: '#ffb627', qHi: '#ffd86b', qLo: '#c47a12', brickBody: '#c77b3e', brickHi: '#e8a45c', brickLo: '#8a4f24' },
    tree: 'blossom',
  },
  summer: {
    sky: [[0, 0x0f6fdc], [210, 0x2f97f0], [400, 0x62c0fa], [540, 0xaee6ff], [GROUND_TOP, 0xe4f8ff]],
    band: 'rgba(255,255,255,0.10)',
    sunX: 1082,
    sunY: 112,
    sunCore: ['#ffd23f', '#ffe36b', '#fff5b4'],
    rays: '#ffe36b',
    halos: ['rgba(255,240,150,0.26)', 'rgba(255,240,150,0.16)'],
    cloud: { body: '#ffffff', shade: '#cfe9fb', soft: '#eef9ff' },
    farHill: ['#5fb7a8', '#4fa89b', '#8ad6c3'],
    nearHill: ['#4fb356', '#3f9e4a', '#86dd78'],
    castle: { wall: '#93aed2', wallDark: '#7a95bd', wallLight: '#b3cae6', mortar: '#6882a8', roof: '#e2584c', roofHi: '#ff8a78', windowDark: '#4f6790', windowLit: '#ffe98a', snow: false },
    bush: ['#1f5a2c', '#3f9a4a', '#6fd468', '#aaf086'],
    pipe: { K: '#10301a', body: '#2f9e44', light: '#6fdc72', hi: '#b4f59a', dark: '#1d6b2f' },
    qBlock: { qBody: '#ffb627', qHi: '#ffe27a', qLo: '#c47a12', brickBody: '#cf8a3e', brickHi: '#efb264', brickLo: '#8a4f24' },
    tree: 'palm',
  },
  autumn: {
    sky: [[0, 0xb85f28], [190, 0xd8803a], [370, 0xeea955], [510, 0xf9cf88], [GROUND_TOP, 0xfff1cf]],
    band: 'rgba(255,236,190,0.10)',
    sunX: 1082,
    sunY: 148,
    sunCore: ['#ffb640', '#ffcf6b', '#ffe9ad'],
    rays: '#ffd27a',
    halos: ['rgba(255,206,120,0.24)', 'rgba(255,206,120,0.15)'],
    cloud: { body: '#fff4e2', shade: '#efc592', soft: '#ffe9c6' },
    farHill: ['#c86f3a', '#b25f31', '#e08d52'],
    nearHill: ['#d99a3c', '#c4852f', '#f0bb5c'],
    castle: { wall: '#d8b284', wallDark: '#bf9769', wallLight: '#eed2a6', mortar: '#9c7850', roof: '#a9442c', roofHi: '#d66f48', windowDark: '#7c5a40', windowLit: '#ffe08a', snow: false },
    bush: ['#7a4a1e', '#b8742a', '#e09a3a', '#f8c760'],
    pipe: { K: '#3a2410', body: '#b06a2c', light: '#e09a4a', hi: '#f8c878', dark: '#7c461c' },
    qBlock: { qBody: '#f2a63a', qHi: '#ffd47a', qLo: '#b06a1e', brickBody: '#b85a30', brickHi: '#e08552', brickLo: '#7c3518' },
    tree: 'maple',
  },
  winter: {
    sky: [[0, 0x5f95c8], [210, 0x8fbbe2], [390, 0xbcdaf0], [520, 0xddecf9], [GROUND_TOP, 0xf4f9ff]],
    band: 'rgba(255,255,255,0.09)',
    sunX: 1088,
    sunY: 106,
    sunCore: ['#dcecfb', '#eef7ff', '#ffffff'],
    rays: '#d6e9fb',
    halos: ['rgba(255,255,255,0.22)', 'rgba(255,255,255,0.14)'],
    cloud: { body: '#f6faff', shade: '#c5d9ec', soft: '#e6f0fa' },
    farHill: ['#b6d0e6', '#a3c0da', '#d8e8f5'],
    nearHill: ['#e6f1fa', '#cfe1f1', '#ffffff'],
    castle: { wall: '#aabfd9', wallDark: '#91a8c5', wallLight: '#c8daec', mortar: '#7b93b1', roof: '#5b7fb0', roofHi: '#86a9d6', windowDark: '#5b7699', windowLit: '#ffe9a8', snow: true },
    bush: ['#2f5a4c', '#3f7a62', '#6fb592', '#a6e0c2'],
    pipe: { K: '#14303a', body: '#3f8f96', light: '#7fd6d2', hi: '#c4f6f0', dark: '#2a6a72' },
    qBlock: { qBody: '#6fc4f2', qHi: '#a9e2ff', qLo: '#3a8cc4', brickBody: '#b7704a', brickHi: '#e0a37e', brickLo: '#7f5240' },
    tree: 'pine',
  },
};

function skyColorAt(theme: Theme, y: number): string {
  const stops = theme.sky;
  for (let i = 0; i < stops.length - 1; i += 1) {
    const [y0, c0] = stops[i]!;
    const [y1, c1] = stops[i + 1]!;
    if (y <= y1) return mix(c0, c1, Math.max(0, (y - y0) / (y1 - y0)));
  }
  return mix(stops[stops.length - 1]![1], stops[stops.length - 1]![1], 1);
}

function blockyCloud(g: Ctx, x: number, y: number, s: number, pal: Theme['cloud']): void {
  const u = 4 * s;
  const r = (cx: number, cy: number, cw: number, ch: number, col: string) => px(g, x + cx * u, y + cy * u, cw * u + 0.5, ch * u + 0.5, col);
  // shadow underlay
  r(-20, 5, 42, 4, pal.shade);
  r(-24, 3, 5, 4, pal.shade);
  r(20, 2, 6, 5, pal.shade);
  // body
  r(-18, 0, 36, 5, pal.body);
  r(-12, -4, 11, 5, pal.body);
  r(-1, -7, 14, 13, pal.body);
  r(8, -2, 10, 7, pal.body);
  r(-23, 1, 6, 4, pal.body);
  r(19, 2, 5, 3, pal.body);
  // highlights / cool shading accents
  r(-1, -7, 10, 2, '#ffffff');
  r(13, -2, 5, 2, pal.soft);
  r(-18, 3, 30, 2, pal.soft);
  r(1, -5, 3, 5, pal.body);
}

function blockyHill(g: Ctx, cx: number, baseY: number, halfW: number, height: number, colors: [string, string, string]): void {
  const levels = 9;
  const stepH = height / levels;
  for (let k = 0; k < levels; k += 1) {
    const t = (k + 1) / levels;
    const hw = Math.round((halfW * t) / 20) * 20;
    const yTop = baseY - height + k * stepH;
    px(g, cx - hw, yTop, hw * 2, stepH + 1, colors[0]);
    px(g, cx + hw * 0.25, yTop, hw * 0.75, stepH + 1, colors[1]);
    px(g, cx - hw, yTop, hw * 2, k < levels - 2 ? 5 : 6, colors[2]);
  }
}

function blockyBush(g: Ctx, x: number, baseY: number, w: number, h: number, colors: readonly [string, string, string, string]): void {
  const [dark, body, light, hi] = colors;
  px(g, x, baseY - h + 8, w, h - 8, dark);
  px(g, x + 8, baseY - h, w - 16, 8, dark);
  px(g, x + 16, baseY - h - 6, w - 48, 6, dark);
  px(g, x + 24, baseY - h - 12, 28, 6, dark);
  px(g, x + 4, baseY - h + 10, w - 8, h - 10, body);
  px(g, x + 12, baseY - h + 4, w - 24, 8, body);
  px(g, x + 28, baseY - h - 6, 30, 10, body);
  px(g, x + 12, baseY - h + 6, w - 30, 4, light);
  px(g, x + 30, baseY - h - 4, 22, 4, light);
  px(g, x + 34, baseY - h - 8, 10, 4, hi);
  px(g, x + 14, baseY - h + 24, 8, 8, light);
  px(g, x + w - 34, baseY - h + 34, 8, 8, dark);
  px(g, x + w - 60, baseY - h + 16, 8, 8, light);
  px(g, x + 4, baseY - 10, w - 8, 10, dark);
}

function blockyPipe(g: Ctx, x: number, topY: number, w: number, baseY: number, pal: Theme['pipe'], snowy: boolean): void {
  const rimW = w + 16;
  const rx = x - 8;
  oct(g, rx, topY, rimW, 24, 4, pal.K);
  oct(g, rx + 3, topY + 3, rimW - 6, 18, 3, pal.body);
  px(g, rx + 8, topY + 3, 12, 18, pal.light);
  px(g, rx + 10, topY + 3, 5, 18, pal.hi);
  px(g, rx + rimW - 16, topY + 3, 10, 18, pal.dark);
  px(g, x, topY + 24, w, baseY - topY - 24, pal.K);
  px(g, x + 3, topY + 22, w - 6, baseY - topY - 22, pal.body);
  px(g, x + 8, topY + 22, 9, baseY - topY - 22, pal.light);
  px(g, x + 10, topY + 22, 4, baseY - topY - 22, pal.hi);
  px(g, x + w - 14, topY + 22, 8, baseY - topY - 22, pal.dark);
  if (snowy) {
    px(g, rx + 2, topY - 3, rimW - 4, 8, '#ffffff');
    px(g, rx + 2, topY + 5, rimW - 4, 3, '#cfe2f3');
    for (const sx of [rx + 10, rx + rimW - 26]) px(g, sx, topY - 6, 16, 4, '#ffffff');
    px(g, x + 5, topY + 24, w - 10, 4, '#ffffff');
  }
}

/** Blocky tree props behind the action (flat colours like the hills, no ink frame). */
function blockyTree(g: Ctx, kind: Theme['tree'], x: number, baseY: number, scale = 1): void {
  const s = scale;
  if (kind === 'blossom' || kind === 'maple') {
    const pal =
      kind === 'blossom'
        ? { trunk: '#6e4530', trunkHi: '#8f5e44', trunkLo: '#52311f', base: '#f48fb5', light: '#ffb3cf', hi: '#ffe0ec', shade: '#d9749c', dot: '#fff3f8', dot2: '#e06b96' }
        : { trunk: '#5c3a22', trunkHi: '#80522f', trunkLo: '#422816', base: '#e5812f', light: '#f7aa3e', hi: '#ffd466', shade: '#b8532a', dot: '#c9432a', dot2: '#ffe08a' };
    // trunk
    px(g, x - 8 * s, baseY - 56 * s, 16 * s, 56 * s, pal.trunk);
    px(g, x - 8 * s, baseY - 56 * s, 5 * s, 56 * s, pal.trunkHi);
    px(g, x + 3 * s, baseY - 56 * s, 5 * s, 56 * s, pal.trunkLo);
    px(g, x - 22 * s, baseY - 74 * s, 14 * s, 8 * s, pal.trunk);
    px(g, x + 8 * s, baseY - 84 * s, 14 * s, 8 * s, pal.trunk);
    // canopy blocks (shadow first, then body, then lights)
    px(g, x - 46 * s, baseY - 92 * s, 92 * s, 34 * s, pal.shade);
    px(g, x - 34 * s, baseY - 112 * s, 68 * s, 22 * s, pal.base);
    px(g, x - 56 * s, baseY - 84 * s, 112 * s, 24 * s, pal.base);
    px(g, x - 46 * s, baseY - 100 * s, 92 * s, 18 * s, pal.light);
    px(g, x - 32 * s, baseY - 114 * s, 44 * s, 12 * s, pal.light);
    px(g, x - 28 * s, baseY - 110 * s, 22 * s, 8 * s, pal.hi);
    px(g, x - 48 * s, baseY - 92 * s, 16 * s, 8 * s, pal.hi);
    px(g, x + 24 * s, baseY - 86 * s, 24 * s, 10 * s, pal.shade);
    px(g, x + 12 * s, baseY - 70 * s, 30 * s, 8 * s, pal.shade);
    // blossom / leaf confetti
    for (const [dx, dy] of [[-36, -84], [-14, -62], [6, -90], [24, -98], [34, -76], [-24, -104], [14, -68]] as const) {
      px(g, x + dx * s, baseY + dy * s, 6 * s, 6 * s, dx % 2 === 0 ? pal.dot : pal.dot2);
    }
    return;
  }
  if (kind === 'palm') {
    const segs = 7;
    for (let i = 0; i < segs; i += 1) {
      const off = Math.round(Math.sin(i * 0.55) * 10);
      px(g, x - 7 * s + off, baseY - (i + 1) * 14 * s, 14 * s, 14 * s, i % 2 === 0 ? '#9a6338' : '#7c4d2a');
      px(g, x - 7 * s + off, baseY - (i + 1) * 14 * s, 4 * s, 14 * s, '#c08a54');
    }
    const tx = x + 10 * s;
    const ty = baseY - 98 * s;
    const fronds: [number, number, number, number, string][] = [
      [-64, 4, 64, 12, '#2f9e44'],
      [-6, 40, 12, 44, '#3fae4a'],
      [0, 44, 64, 14, '#57c85a'],
      [-44, -16, 40, 12, '#23913c'],
      [8, 26, 48, 12, '#2f9e44'],
    ];
    for (const [dx, dy, fw, fh, col] of fronds) px(g, tx + dx * s, ty + dy * s, fw * s, fh * s, col);
    px(g, tx - 56 * s, ty + 6 * s, 34 * s, 4 * s, '#8fe873');
    px(g, tx + 20 * s, ty + 48 * s, 30 * s, 4 * s, '#8fe873');
    px(g, tx - 30 * s, ty + 30 * s, 26 * s, 3 * s, '#8fe873');
    px(g, tx - 10 * s, ty + 82 * s, 12 * s, 12 * s, '#7c4d2a'); // coconut
    px(g, tx - 8 * s, ty + 84 * s, 4 * s, 4 * s, '#b07a48');
    return;
  }
  // pine with snow
  px(g, x - 6 * s, baseY - 26 * s, 12 * s, 26 * s, '#5b4030');
  px(g, x - 6 * s, baseY - 26 * s, 4 * s, 26 * s, '#78563f');
  for (let tier = 0; tier < 3; tier += 1) {
    const top = baseY - 128 * s + tier * 34 * s;
    const half = (16 + tier * 11) * s;
    for (let k = 0; k < 4; k += 1) {
      const hw = Math.round((((k + 1) / 4) * half) / 2) * 2;
      px(g, x - hw, top + k * 8 * s, hw * 2, 8 * s, k === 0 ? '#5aa887' : '#3f8a6e');
      px(g, x + hw * 0.3, top + k * 8 * s, hw * 0.7, 8 * s, '#2f6b56');
      px(g, x - hw, top + k * 8 * s, Math.max(4, hw * 0.4), 3 * s, '#7fc4a2');
    }
    // snow cap on each tier
    px(g, x - 14 * s - tier * 5 * s, top - 4 * s, 28 * s + tier * 10 * s, 7 * s, '#ffffff');
    px(g, x - 8 * s - tier * 4 * s, top - 7 * s, 16 * s + tier * 8 * s, 4 * s, '#ffffff');
    px(g, x - 10 * s - tier * 5 * s, top + 3 * s, 20 * s + tier * 10 * s, 3 * s, '#cfe2f3');
  }
}

function drawCastle(g: Ctx, cx: number, baseY: number, pal: Theme['castle']): void {
  const { wall, wallDark, wallLight, mortar, roof, roofHi, windowDark, windowLit } = pal;
  const r = (x: number, y: number, w: number, h: number, c: string) => px(g, x, y, w, h, c);
  const merlons = (x: number, y: number, count: number, mw: number, gap: number, color: string) => {
    for (let i = 0; i < count; i += 1) r(x + i * (mw + gap), y, mw, 12, color);
  };
  // main keep
  r(cx - 52, baseY - 126, 104, 126, wall);
  r(cx + 12, baseY - 126, 40, 126, wallDark);
  r(cx - 52, baseY - 126, 104, 7, wallLight);
  for (let y = baseY - 112; y < baseY; y += 18) r(cx - 52, y, 104, 2, mortar);
  for (let y = baseY - 112, row = 0; y < baseY; y += 18, row += 1) {
    for (let x = cx - 52 + (row % 2 ? 16 : 0); x < cx + 52; x += 32) r(x, y, 2, 18, mortar);
  }
  merlons(cx - 52, baseY - 138, 6, 12, 8, wall);
  r(cx + 12, baseY - 138, 40, 12, wallDark);
  if (pal.snow) {
    r(cx - 54, baseY - 141, 108, 6, '#ffffff');
    r(cx - 54, baseY - 136, 108, 2, '#cfe2f3');
    r(cx - 52, baseY - 131, 104, 2, '#ffffff');
  }
  // tall center tower
  r(cx - 20, baseY - 176, 40, 50, wall);
  r(cx + 4, baseY - 176, 16, 50, wallDark);
  r(cx - 20, baseY - 176, 40, 5, wallLight);
  merlons(cx - 20, baseY - 188, 4, 7, 4, wall);
  r(cx - 4, baseY - 214, 4, 28, '#5a4a3a');
  r(cx, baseY - 214, 24, 6, roof);
  r(cx, baseY - 208, 20, 5, roofHi);
  r(cx, baseY - 203, 18, 5, roof);
  r(cx, baseY - 198, 14, 3, roofHi);
  if (pal.snow) {
    r(cx - 4, baseY - 192, 10, 5, '#ffffff');
    r(cx - 1, baseY - 217, 26, 5, '#ffffff');
    r(cx + 4, baseY - 213, 18, 4, '#e6f2fb');
    r(cx - 22, baseY - 191, 44, 6, '#ffffff');
    r(cx - 22, baseY - 186, 44, 2, '#cfe2f3');
  }
  // side turrets
  for (const side of [-1, 1]) {
    const tx = cx + side * 66 - 15;
    r(tx, baseY - 100, 30, 100, wall);
    r(tx + (side > 0 ? 12 : 0), baseY - 100, 18, 100, wallDark);
    r(tx, baseY - 100, 30, 5, wallLight);
    merlons(tx - 2, baseY - 112, 3, 8, 4, wall);
    if (pal.snow) {
      r(tx - 4, baseY - 115, 38, 6, '#ffffff');
      r(tx - 4, baseY - 110, 38, 2, '#cfe2f3');
    }
    r(tx + 10, baseY - 86, 10, 14, windowLit);
    r(tx + 10, baseY - 86, 10, 3, windowDark);
    r(tx + 10, baseY - 62, 10, 14, windowDark);
  }
  // keep windows
  r(cx - 34, baseY - 104, 12, 16, windowLit);
  r(cx - 34, baseY - 104, 12, 4, windowDark);
  r(cx + 26, baseY - 104, 12, 16, windowDark);
  r(cx - 6, baseY - 160, 12, 16, windowLit);
  r(cx - 6, baseY - 160, 12, 4, windowDark);
  r(cx - 34, baseY - 70, 12, 16, windowDark);
  r(cx + 26, baseY - 70, 12, 16, windowLit);
  // door
  r(cx - 14, baseY - 46, 28, 46, '#3f5375');
  r(cx - 10, baseY - 52, 20, 8, '#3f5375');
  r(cx - 2, baseY - 46, 3, 46, '#2c3c58');
  r(cx - 14, baseY - 46, 28, 3, '#5c7399');
}

function drawSun(g: Ctx, x: number, y: number, pal: Theme, big: boolean): void {
  // soft square halos
  for (let i = 0; i < pal.halos.length; i += 1) {
    const grow = 34 + i * 22 + (big ? 14 : 0);
    oct(g, x - 52 - grow, y - 52 - grow, 104 + grow * 2, 104 + grow * 2, 26, pal.halos[i]!);
  }
  const reach = (big ? 100 : 84) + (big ? 12 : 0);
  // rays (long axis-aligned + diagonal blocks)
  px(g, x - 6, y - reach, 12, 28, pal.rays);
  px(g, x - 6, y + reach - 28, 12, 28, pal.rays);
  px(g, x - reach, y - 6, 28, 12, pal.rays);
  px(g, x + reach - 28, y - 6, 28, 12, pal.rays);
  const d = Math.round(reach * 0.72);
  px(g, x + d - 10, y - d - 10, 20, 20, pal.rays);
  px(g, x + d - 10, y + d - 10, 20, 20, pal.rays);
  px(g, x - d - 10, y - d - 10, 20, 20, pal.rays);
  px(g, x - d - 10, y + d - 10, 20, 20, pal.rays);
  const size = big ? 116 : 100;
  const half = size / 2;
  oct(g, x - half, y - half, size, size, 16, pal.sunCore[0]);
  oct(g, x - half + 12, y - half + 12, size - 24, size - 24, 12, pal.sunCore[1]);
  oct(g, x - half + 24, y - half + 24, size - 48, size - 48, 8, pal.sunCore[2]);
}

function drawGround(g: Ctx, season: SeasonId, rand: () => number): void {
  const top = GROUND_TOP;
  if (season === 'winter') {
    // snow blanket
    px(g, 0, top, VIEW_W, 18, '#ffffff');
    px(g, 0, top, VIEW_W, 4, '#ffffff');
    px(g, 0, top + 14, VIEW_W, 4, '#bcd6ec');
    for (let x = 0; x < VIEW_W; x += 48) {
      px(g, x + 12, top + 15, 30, 5, '#ffffff');
      px(g, x + 8, top + 19, 38, 3, '#d3e5f5');
    }
    // grass peeking through + icy sparkles
    for (let x = 36; x < VIEW_W; x += 132) {
      px(g, x, top + 6, 4, 7, '#6fb59d');
      px(g, x + 8, top + 9, 4, 4, '#8fd0b8');
    }
    px(g, 0, top + 21, VIEW_W, 5, '#a9c6e0');
    const dirt = ['#6f7a92', '#67728a', '#77829b', '#636e86', '#6b7690'];
    const block = 40;
    for (let row = 0; row * block < VIEW_H - top - 26; row += 1) {
      const y = top + 26 + row * block;
      for (let col = 0; col * block < VIEW_W; col += 1) {
        const x = col * block;
        px(g, x, y, block, block, dirt[Math.floor(rand() * dirt.length)]!);
        px(g, x, y, block, 3, 'rgba(255,255,255,0.14)');
        px(g, x, y, 3, block, 'rgba(255,255,255,0.08)');
        px(g, x + block - 3, y, 3, block, '#4c586e');
        px(g, x, y + block - 3, block, 3, '#4c586e');
        for (let f = 0; f < 2; f += 1) {
          const fx = x + 5 + Math.floor(rand() * 7) * 4;
          const fy = y + 7 + Math.floor(rand() * 7) * 4;
          px(g, fx, fy, 6, 6, rand() > 0.5 ? '#59647c' : '#8ea4bd');
        }
        if (rand() > 0.78) px(g, x + 6, y + 6, 8, 8, '#9fb6cf');
      }
    }
    return;
  }

  const autumn = season === 'autumn';
  const spring = season === 'spring';
  const grass = autumn ? '#d9a33a' : spring ? '#63c043' : '#4dbb3e';
  const grassHi = autumn ? '#f2c55c' : spring ? '#8fe062' : '#7fdd57';
  const grassTop = autumn ? '#ffe08a' : spring ? '#bdf58a' : '#b3f584';
  const grassLo = autumn ? '#b9852c' : spring ? '#4ea736' : '#3a9e37';
  const fringe = autumn ? '#c89232' : spring ? '#55b03a' : '#43a83a';
  const fringeHi = autumn ? '#e8b655' : spring ? '#7cd356' : '#6fd455';
  const stud = autumn ? '#f0bd52' : spring ? '#9cf06a' : '#a6f56e';
  const studHi = autumn ? '#ffe08a' : spring ? '#c4f995' : '#d6ffa6';
  const studShade = autumn ? '#c08a2c' : spring ? '#58ad38' : '#46a336';
  const studSide = autumn ? '#9c6c20' : spring ? '#3d8a2b' : '#318a2c';

  // top strip
  px(g, 0, top, VIEW_W, 14, grass);
  px(g, 0, top, VIEW_W, 5, grassTop);
  px(g, 0, top + 2, VIEW_W, 2, grassHi);
  px(g, 0, top + 12, VIEW_W, 4, grassLo);
  if (autumn) {
    // golden tufts + fallen leaves resting on the grass
    for (let x = 0; x < VIEW_W; x += 40) {
      const drop = (Math.floor(x / 40) % 3) * 3;
      px(g, x + 8, top + 14, 24, 4 + drop, '#a86a28');
      px(g, x + 8, top + 14, 12, 3, '#ffd77a');
      px(g, x + 20, top + 14, 6, 3, '#e0662e');
    }
    for (let x = 6; x < VIEW_W; x += 58) {
      const lx = x + Math.floor(rand() * 18);
      const leafCols = ['#e0662e', '#d9482a', '#ffce5c', '#f08a2e'];
      const c = leafCols[Math.floor(rand() * leafCols.length)]!;
      px(g, lx, top + 4, 10, 4, c);
      px(g, lx + 5, top + 7, 7, 3, c);
      px(g, lx + 2, top + 4, 4, 2, 'rgba(255,255,255,0.35)');
    }
  } else {
    // blocky grass fringe
    for (let x = 0; x < VIEW_W; x += 40) {
      const drop = (Math.floor(x / 40) % 3) * 3;
      px(g, x + 8, top + 14, 24, 4 + drop, fringe);
      px(g, x + 8, top + 14, 12, 3, fringeHi);
    }
    // LEGO studs along the grass top
    for (let x = 20; x < VIEW_W; x += 40) {
      px(g, x - 10, top + 1, 20, 9, stud);
      px(g, x - 10, top + 1, 20, 3, studHi);
      px(g, x - 10, top + 8, 20, 2, studShade);
      px(g, x + 6, top + 1, 4, 9, studShade);
      px(g, x - 10, top + 1, 2, 9, studSide);
    }
    // seasonal flowers on the turf
    for (let x = 34; x < VIEW_W; x += 74) {
      const fx = x + (Math.floor(x / 74) % 2) * 12;
      if (spring) {
        const cols: [string, string][] = [['#ffd3e4', '#ffe066'], ['#ffffff', '#ffd23f'], ['#ffb3d1', '#fff3b0']];
        const [petal, core] = cols[Math.floor(x / 74) % cols.length]!;
        px(g, fx - 4, top + 8, 8, 6, petal);
        px(g, fx - 2, top + 6, 4, 8, petal);
        px(g, fx - 2, top + 8, 4, 4, core);
      } else {
        const cols: [string, string][] = [['#ff8a3c', '#ffe066'], ['#ffd23f', '#ff7a3c'], ['#ff5a7a', '#fff3b0']];
        const [petal, core] = cols[Math.floor(x / 74) % cols.length]!;
        px(g, fx - 4, top + 22, 8, 6, petal);
        px(g, fx - 2, top + 20, 4, 8, petal);
        px(g, fx - 1, top + 22, 2, 3, core);
      }
    }
  }
  // shadow under the turf
  px(g, 0, top + 20, VIEW_W, 6, autumn ? '#5a3820' : '#4a2c17');
  // dirt blocks
  const dirt = autumn
    ? ['#7a4a2c', '#704428', '#835230', '#754a2a', '#7e4e2c']
    : ['#8a5a34', '#80522e', '#92613a', '#855530', '#8e5d37'];
  const block = 40;
  for (let row = 0; row * block < VIEW_H - top - 24; row += 1) {
    const y = top + 26 + row * block;
    for (let col = 0; col * block < VIEW_W; col += 1) {
      const x = col * block;
      px(g, x, y, block, block, dirt[Math.floor(rand() * dirt.length)]!);
      px(g, x, y, block, 3, 'rgba(255,255,255,0.12)');
      px(g, x, y, 3, block, 'rgba(255,255,255,0.08)');
      px(g, x + block - 3, y, 3, block, '#5a3820');
      px(g, x, y + block - 3, block, 3, '#5a3820');
      for (let f = 0; f < 3; f += 1) {
        const fx = x + 5 + Math.floor(rand() * 7) * 4;
        const fy = y + 7 + Math.floor(rand() * 7) * 4;
        px(g, fx, fy, 6, 6, rand() > 0.5 ? '#6e4526' : '#a06c42');
      }
      if (rand() > 0.72) px(g, x + 6, y + 6, 8, 8, '#5d3a20');
    }
  }
}

interface LayoutDecor {
  /** Floating ?/brick blocks in the sky: [x, y, kind]. */
  qBlocks: [number, number, 'q' | 'brick'][];
  /** Decorative background pipes standing behind the ground line: [x, topY]. */
  pipes: [number, number][];
  /** Tree props along the ground: [x, scale]. */
  trees: [number, number][];
  /** Bushes along the ground line: [x, w, h]. */
  bushes: [number, number, number][];
}

const DECOR: Record<LayoutId, LayoutDecor> = {
  'twin-towers': {
    qBlocks: [[126, 258, 'brick'], [170, 258, 'q'], [214, 258, 'brick'], [1010, 206, 'q']],
    pipes: [[14, 548], [1210, 560]],
    trees: [[74, 0.8], [1204, 0.8]],
    bushes: [[356, 128, 46], [428, 76, 34], [842, 110, 40], [906, 62, 28]],
  },
  stairway: {
    qBlocks: [[150, 250, 'q'], [194, 250, 'brick'], [560, 190, 'q'], [1046, 176, 'q']],
    pipes: [[1214, 520]],
    trees: [[60, 0.72], [392, 0.6], [1224, 0.7]],
    bushes: [[262, 96, 36], [760, 104, 38], [1120, 74, 30]],
  },
  'floating-isles': {
    qBlocks: [[318, 214, 'q'], [362, 214, 'brick'], [614, 196, 'q'], [878, 214, 'q'], [922, 214, 'brick']],
    pipes: [],
    trees: [[72, 0.74], [1206, 0.74]],
    bushes: [[210, 108, 38], [700, 120, 42], [1010, 86, 32]],
  },
  'bridge-ledge': {
    qBlocks: [[146, 244, 'q'], [1042, 244, 'q'], [618, 398, 'brick']],
    pipes: [[12, 556], [1212, 556]],
    trees: [[86, 0.86], [1194, 0.86]],
    bushes: [[470, 100, 36], [742, 96, 34], [1120, 70, 28]],
  },
  'sky-garden': {
    qBlocks: [[404, 206, 'q'], [448, 206, 'brick'], [834, 206, 'q'], [878, 206, 'brick'], [640, 212, 'q']],
    pipes: [[14, 560], [1210, 560]],
    trees: [[66, 0.66], [368, 0.56], [1214, 0.66]],
    bushes: [[176, 92, 34], [986, 92, 34], [560, 80, 30]],
  },
};

function drawDecorBlocks(g: Ctx, blocks: LayoutDecor['qBlocks'], pal: Theme['qBlock']): void {
  for (const [bx, by, kind] of blocks) {
    px(g, bx - 2, by - 2, 40, 40, 'rgba(27, 20, 13, 0.30)');
    px(g, bx, by, 36, 36, INK);
    px(g, bx + 3, by + 3, 30, 30, kind === 'q' ? pal.qBody : pal.brickBody);
    px(g, bx + 3, by + 3, 30, 5, kind === 'q' ? pal.qHi : pal.brickHi);
    px(g, bx + 3, by + 27, 30, 6, kind === 'q' ? pal.qLo : pal.brickLo);
    if (kind === 'q') {
      px(g, bx + 12, by + 8, 12, 5, '#ffffff');
      px(g, bx + 20, by + 11, 5, 7, '#ffffff');
      px(g, bx + 15, by + 16, 8, 5, '#ffffff');
      px(g, bx + 15, by + 24, 6, 6, '#ffffff');
      px(g, bx + 12, by + 7, 3, 20, 'rgba(120, 60, 0, 0.35)');
    } else {
      px(g, bx + 3, by + 14, 30, 3, pal.brickLo);
      px(g, bx + 16, by + 3, 3, 11, pal.brickLo);
      px(g, bx + 8, by + 17, 3, 13, pal.brickLo);
      px(g, bx + 24, by + 17, 3, 13, pal.brickLo);
    }
    for (const [cx, cy] of [[4, 4], [30, 4], [4, 30], [30, 30]] as const) px(g, bx + cx, by + cy, 2, 2, INK);
  }
}

function drawBackdrop(g: Ctx, season: SeasonId, layout: LayoutSpec): void {
  const theme = THEMES[season];
  let seed = 1337;
  const rand = (): number => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
  const decor = DECOR[layout.id];

  // sky bands
  for (let y = 0; y < GROUND_TOP; y += 16) px(g, 0, y, VIEW_W, 16, skyColorAt(theme, y + 8));
  for (let y = 0; y < GROUND_TOP; y += 64) px(g, 0, y, VIEW_W, 4, theme.band);

  // sun + rays (summer gets the big one)
  drawSun(g, theme.sunX, theme.sunY, theme, season === 'summer');

  // blocky clouds
  const cl = theme.cloud;
  if (season === 'summer') {
    blockyCloud(g, 148, 104, 1.05, cl);
    blockyCloud(g, 452, 66, 0.8, cl);
    blockyCloud(g, 690, 170, 0.95, cl);
    blockyCloud(g, 318, 238, 0.62, cl);
    blockyCloud(g, 860, 74, 0.66, cl);
    blockyCloud(g, 1010, 268, 0.56, cl);
  } else if (season === 'winter') {
    blockyCloud(g, 150, 98, 1.0, cl);
    blockyCloud(g, 456, 64, 0.74, cl);
    blockyCloud(g, 690, 160, 0.9, cl);
    blockyCloud(g, 318, 226, 0.6, cl);
    blockyCloud(g, 1004, 262, 0.62, cl);
    blockyCloud(g, 840, 68, 0.58, cl);
  } else {
    blockyCloud(g, 150, 96, 1, cl);
    blockyCloud(g, 460, 62, 0.75, cl);
    blockyCloud(g, 690, 158, 0.9, cl);
    blockyCloud(g, 318, 226, 0.6, cl);
    blockyCloud(g, 1004, 262, 0.62, cl);
    blockyCloud(g, 840, 64, 0.55, cl);
  }

  // far hills
  blockyHill(g, 150, GROUND_TOP, 330, 190, theme.farHill);
  blockyHill(g, 1080, GROUND_TOP, 360, 215, theme.farHill);
  blockyHill(g, 620, GROUND_TOP, 260, 130, theme.farHill);

  // distant castle
  drawCastle(g, 640, GROUND_TOP, theme.castle);

  // near hills
  blockyHill(g, 300, GROUND_TOP, 300, 128, theme.nearHill);
  blockyHill(g, 1010, GROUND_TOP, 290, 110, theme.nearHill);

  // trees (behind bushes / ground)
  for (const [tx, ts] of decor.trees) blockyTree(g, theme.tree, tx, GROUND_TOP, ts);

  // floating ? / brick blocks
  drawDecorBlocks(g, decor.qBlocks, theme.qBlock);

  // bushes on the ground line
  for (const [bx, bw, bh] of decor.bushes) {
    blockyBush(g, bx, GROUND_TOP, bw, bh, theme.bush);
    if (season === 'winter') {
      const snowTop = theme.bush[3];
      px(g, bx + 18, GROUND_TOP - bh - 12, 40, 6, '#ffffff');
      px(g, bx + 30, GROUND_TOP - bh - 6, 26, 4, '#ffffff');
      px(g, bx + 12, GROUND_TOP - bh + 4, bw - 30, 4, '#ffffff');
      px(g, bx + 30, GROUND_TOP - bh + 14, 14, 6, snowTop);
    } else if (season === 'spring') {
      for (const [dx, dy, c] of [[24, -4, '#ffd3e4'], [50, -8, '#ffffff'], [86, -2, '#ffb3d1']] as const) {
        px(g, bx + dx, GROUND_TOP - bh + dy, 6, 6, c);
        px(g, bx + dx + 2, GROUND_TOP - bh + dy + 2, 2, 2, '#ffe066');
      }
    } else if (season === 'summer') {
      for (const [dx, dy, c] of [[26, -4, '#ff8a3c'], [58, -10, '#ffe066'], [90, 0, '#ff5a7a']] as const) {
        px(g, bx + dx, GROUND_TOP - bh + dy, 7, 7, c);
        px(g, bx + dx + 2, GROUND_TOP - bh + dy + 2, 2, 2, '#fff3b0');
      }
    } else {
      for (const [dx, dy, c] of [[24, -2, '#e0662e'], [56, -8, '#d9482a']] as const) px(g, bx + dx, GROUND_TOP - bh + dy, 7, 5, c);
    }
  }

  // ground
  drawGround(g, season, rand);

  // decorative pipes at the far edges (background props, players run in front of them)
  for (const [px0, topY] of decor.pipes) blockyPipe(g, px0, topY, 56, GROUND_TOP, theme.pipe, season === 'winter');
}

// ---------------------------------------------------------------- public API

function buildWeatherTextures(scene: Phaser.Scene): void {
  canvasTexture(scene, TEX.weather.petal, 10, 8, drawPetal);
  canvasTexture(scene, TEX.weather.rain, 4, 10, drawRainStreak);
  canvasTexture(scene, TEX.weather.spark, 10, 10, drawSpark);
  canvasTexture(scene, TEX.weather.butterfly, 16, 10, drawButterfly);
  canvasTexture(scene, TEX.weather.leaf, 12, 10, drawLeaf);
  canvasTexture(scene, TEX.weather.snow, 8, 8, drawSnow);
  canvasTexture(scene, TEX.weather.flake, 14, 14, drawFlake);
}

export function buildTextures(scene: Phaser.Scene, season: SeasonId, layout: LayoutSpec): void {
  canvasTexture(scene, TEX.bg(season, layout.id), VIEW_W, VIEW_H, (g) => drawBackdrop(g, season, layout));
  // Ground enemies are drawn on a 4 px cell grid and rendered 1.25x bigger (crisp 5 px pixels).
  canvasTexture(scene, TEX.turtle, 100, 80, (g) => {
    g.save();
    g.scale(1.25, 1.25);
    drawTurtle(g);
    g.restore();
  });
  canvasTexture(scene, TEX.mushroom, 75, 80, (g) => {
    g.save();
    g.scale(1.25, 1.25);
    drawMushroom(g);
    g.restore();
  });
  canvasTexture(scene, TEX.boo, 100, 90, (g) => drawBoo(g, false));
  canvasTexture(scene, TEX.booShy, 100, 90, (g) => drawBoo(g, true));
  canvasTexture(scene, TEX.bobomb, BOBOMB_ART.w, BOBOMB_ART.h, (g) => {
    g.save();
    g.scale(1.25, 1.25);
    drawBobomb(g);
    g.restore();
  });
  canvasTexture(scene, TEX.bobombKey, 44, 40, drawBobombKey);
  canvasTexture(scene, TEX.bombGlow, 80, 70, drawBombGlow);
  canvasTexture(scene, TEX.boom, 96, 96, drawBoom);
  canvasTexture(scene, TEX.boomRing, 368, 368, drawBoomRing);
  canvasTexture(scene, TEX.scorch, 56, 18, drawScorch);
  canvasTexture(scene, TEX.px, 8, 8, (g) => px(g, 0, 0, 8, 8, '#ffffff'));
  // soft blocky puff used for Boo's ghost trail
  canvasTexture(scene, TEX.soft, 16, 16, (g) => {
    oct(g, 0, 0, 16, 16, 4, 'rgba(255, 255, 255, 0.35)');
    oct(g, 2, 2, 12, 12, 3, 'rgba(255, 255, 255, 0.6)');
    oct(g, 4, 4, 8, 8, 2, 'rgba(255, 255, 255, 0.95)');
  });
  canvasTexture(scene, TEX.sword, 80, 20, drawSword);
  canvasTexture(scene, TEX.slash, 140, 140, drawSlash);
  canvasTexture(scene, TEX.glove, 76, 72, drawGlove);
  canvasTexture(scene, TEX.shock, 140, 140, drawShock);
  canvasTexture(scene, TEX.peach, HERO_TEX_W, HERO_TEX_H, (g) => drawHeroArt(g, 'peach'));
  canvasTexture(scene, TEX.daisy, HERO_TEX_W, HERO_TEX_H, (g) => drawHeroArt(g, 'daisy'));
  canvasTexture(scene, TEX.bowser, HERO_TEX_W, HERO_TEX_H, (g) => drawHeroArt(g, 'bowser'));
  canvasTexture(scene, TEX.waluigi, HERO_TEX_W, HERO_TEX_H, (g) => drawHeroArt(g, 'waluigi'));
  canvasTexture(scene, TEX.wand, 36, 44, drawWand);
  canvasTexture(scene, TEX.heart, 36, 32, drawHeart);
  canvasTexture(scene, TEX.hammer, 96, 80, drawHammer);
  canvasTexture(scene, TEX.flowerShock, 140, 140, drawFlowerShock);
  canvasTexture(scene, TEX.flower, 48, 64, drawFireFlower);
  canvasTexture(scene, TEX.fireball, 36, 32, drawFireball);
  canvasTexture(scene, TEX.racket, 56, 84, drawRacket);
  canvasTexture(scene, TEX.racketArc, 160, 160, drawRacketArc);
  canvasTexture(scene, TEX.cue, 18, 15, drawFacingCue);
  canvasTexture(scene, TEX.zzz, 16, 16, drawZzz);
  buildWeatherTextures(scene);
  layout.platforms.forEach((p, i) => {
    canvasTexture(scene, TEX.platform(season, layout.id, i), p.w, p.h, (g) => {
      if (p.kind === 'stone') drawStonePlatform(g, p.w, p.h, season);
      else drawBrickPlatform(g, p.w, p.h, season);
    });
  });
}
