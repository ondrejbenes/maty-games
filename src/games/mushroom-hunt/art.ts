import type { PlayerId, SeasonId } from '../../engine/types';
import {
  BOULEVARD,
  COL_X,
  HOUSE_BODY,
  HOUSES,
  PLANTERS,
  PLAZA_CENTER,
  PLAZA_RECT,
  ROW_Y,
  VIEW_H,
  VIEW_W,
  type HouseSpec,
} from './rules';

/** Texture keys created at runtime; everything in Mushroom Hunt is procedural (no image files loaded). */
export const TEX = {
  bg: (season: SeasonId) => `mh-bg-${season}`,
  house: (season: SeasonId, variant: number) => `mh-house-${season}-${variant % 8}`,
  doorOpen: 'mh-door-open',
  doorGlow: 'mh-door-glow',
  px: 'mh-px',
  shadow: 'mh-shadow',
  cue: 'mh-cue',
  hero: (id: PlayerId) => `mh-hero-${id}`,
  mushroom: (color: 'green' | 'red') => `mh-mush-${color}`,
  star: 'mh-star',
  puff: 'mh-puff',
  swat: 'mh-swat',
  spark: 'mh-spark',
  weather: {
    petal: 'mh-w-petal',
    rain: 'mh-w-rain',
    spark: 'mh-w-spark',
    butterfly: 'mh-w-butterfly',
    leaf: 'mh-w-leaf',
    snow: 'mh-w-snow',
    flake: 'mh-w-flake',
  },
} as const;

type Ctx = CanvasRenderingContext2D;

const INK = '#24121c';
export const HOUSE_TEX_W = 184;
export const HOUSE_TEX_H = 150;
export const HOUSE_VARIANTS = 8;
/** Displayed hero heights (px): 82 for the five human-sized heroes, 86 for bulky Bowser. */
export const HERO_DRAW_H: Record<PlayerId, number> = {
  mario: 82,
  luigi: 82,
  peach: 82,
  daisy: 82,
  bowser: 86,
  waluigi: 82,
};
export const MUSHROOM_DRAW_SIZE = 46;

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
  g.fillRect(x, y, w, h);
}

/** Blocky rounded rectangle (cut corners), the house style used by chips and buildings. */
function oct(g: Ctx, x: number, y: number, w: number, h: number, cut: number, color: string): void {
  const c = Math.max(0, Math.min(cut, Math.floor(w / 2), Math.floor(h / 2)));
  g.fillStyle = color;
  g.fillRect(x + c, y, w - c * 2, h);
  g.fillRect(x, y + c, w, h - c * 2);
}

function drawMatrix(g: Ctx, rows: readonly string[], palette: Record<string, string>, cell: number, ox = 0, oy = 0): void {
  g.imageSmoothingEnabled = false;
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x += 1) {
      const color = palette[row[x]!];
      if (!color) continue;
      g.fillStyle = color;
      g.fillRect(ox + x * cell, oy + y * cell, cell, cell);
    }
  });
}

function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a += 0x6d2b79f5;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------- blocky hero sprites (20x32 grid, 4 px cells)

const HERO_CELL = 4;

const MARIO_PALETTE: Record<string, string> = {
  K: '#24121c',
  C: '#29c4e8',
  c: '#1587ad',
  W: '#ffffff',
  w: '#eafcff',
  S: '#ffd0a8',
  D: '#3a2416',
  P: '#5b3aa8',
  p: '#3d2680',
  B: '#7a4a24',
  E: '#1b140d',
};

const LUIGI_PALETTE: Record<string, string> = {
  K: '#24121c',
  C: '#f28a2a',
  c: '#c26a16',
  W: '#ffffff',
  w: '#fff3e0',
  S: '#ffd6b0',
  D: '#3a2416',
  P: '#2f6df0',
  p: '#1f4bb0',
  B: '#7a4a24',
  E: '#1b140d',
};

const PEACH_PALETTE: Record<string, string> = {
  K: '#24121c',
  Y: '#ffd23f',
  y: '#d9951e',
  J: '#4fb7ff',
  H: '#ffd76a',
  h: '#ffeaa6',
  S: '#ffd9bd',
  P: '#ff9db8',
  L: '#e24a78',
  E: '#2f7de0',
  w: '#ffffff',
  g: '#d5ddf0',
  D: '#ff7fbe',
  l: '#ffa8d4',
  m: '#d95b98',
  B: '#e84a86',
};

const DAISY_PALETTE: Record<string, string> = {
  K: '#24121c',
  Y: '#ffd23f',
  y: '#d9951e',
  W: '#ffffff',
  t: '#19a6a6',
  R: '#7a4a24',
  r: '#a86a34',
  S: '#ffd9bd',
  P: '#ff9db8',
  L: '#e24a78',
  E: '#2f7de0',
  w: '#ffffff',
  g: '#d5ddf0',
  O: '#ff9a2e',
  o: '#ffb84d',
  F: '#ff8a1e',
  T: '#fff8ec',
};

const WALUIGI_PALETTE: Record<string, string> = {
  K: '#24121c',
  C: '#7a3fc0',
  c: '#55288e',
  W: '#ffe066',
  S: '#f4c79c',
  s: '#d9a678',
  P: '#3a2a6a',
  p: '#281c4c',
  N: '#ff9aa8',
  D: '#2a1a12',
  B: '#6a4326',
  E: '#1b140d',
};

const BOWSER_PALETTE: Record<string, string> = {
  K: '#24121c',
  H: '#fff0c8',
  h: '#d9c08a',
  R: '#e0442a',
  r: '#a82a1c',
  O: '#ff9a2e',
  o: '#d9741a',
  S: '#ffd9a0',
  G: '#3ea44a',
  g: '#2a7a34',
  W: '#ffffff',
  Y: '#ffd23f',
  y: '#d9a020',
  B: '#2a1a12',
  E: '#1b140d',
  T: '#fff8ec',
};

const MARIO_ROWS: readonly string[] = [
  '....KKKKKKKKKKKK....',
  '...KCCCCCCCCCCCCK...',
  '..KCCWWCCCCCCWWCCK..',
  '..KCCCWWCCCCWWCCCK..',
  '..KCCCCWWCCWWCCCCK..',
  '..KccccccccccccccK..',
  '..KKSSSKKKKKKSSSKK..',
  '..KSSSSSSSSSSSSSSK..',
  '..KSWWESSSSSSWWESK..',
  '..KSWeESSSSSSWeESK..',
  '..KSSSSSSSSSSSSSSK..',
  '..KSSSDDDDDDDDSSSK..',
  '..KSSDDDDDDDDDDSSK..',
  '...KSSSSDDDDSSSSK...',
  '...KSSSSSSSSSSSSK...',
  '....KKSSSSSSSSKK....',
  '....KKCCCCCCCCKK....',
  '..KKCCCCCCCCCCCCKK..',
  '.KCCCCPCCCCCCPCCCCK.',
  '.KCCCCPCCCCCCPCCCCK.',
  '.KCCCCPPPPPPPPCCCCK.',
  'KwwKCPPPPPPPPPPCKwwK',
  'KwwKCPPPWWPPPPPCKwwK',
  '.KKKCPPPPPPPPPPCKKK.',
  '....KPPPPPPPPPPK....',
  '....KPPPPPPPPPPK....',
  '...KPPPPK..KPPPPK...',
  '...KPPPPK..KPPPPK...',
  '...KPPPPK..KPPPPK...',
  '...KppppK..KppppK...',
  '..KBBBBBK..KBBBBBK..',
  '..KKKKKKK..KKKKKKK..',
];

const LUIGI_ROWS: readonly string[] = [
  '....KKKKKKKKKKKK....',
  '...KCCCCCCCCCCCCK...',
  '..KCCCCWWCCCCCCCCK..',
  '..KCCCCWWCCCCCCCCK..',
  '..KCCCCWWWWWCCCCCK..',
  '..KccccccccccccccK..',
  '..KKSSSKKKKKKSSSKK..',
  '..KSSSSSSSSSSSSSSK..',
  '..KSWWESSSSSSWWESK..',
  '..KSWeESSSSSSWeESK..',
  '..KSSSSSSSSSSSSSSK..',
  '..KSSSDDDDDDDDSSSK..',
  '..KSSDDDDDDDDDDSSK..',
  '...KSSSSDDDDSSSSK...',
  '...KSSSSSSSSSSSSK...',
  '....KKSSSSSSSSKK....',
  '....KKCCCCCCCCKK....',
  '..KKCCCCCCCCCCCCKK..',
  '.KCCCCPCCCCCCPCCCCK.',
  '.KCCCCPCCCCCCPCCCCK.',
  '.KCCCCPPPPPPPPCCCCK.',
  'KwwKCPPPPPPPPPPCKwwK',
  'KwwKCPPPWWPPPPPCKwwK',
  '.KKKCPPPPPPPPPPCKKK.',
  '....KPPPPPPPPPPK....',
  '....KPPPPPPPPPPK....',
  '...KPPPPK..KPPPPK...',
  '...KPPPPK..KPPPPK...',
  '...KPPPPK..KPPPPK...',
  '...KppppK..KppppK...',
  '..KBBBBBK..KBBBBBK..',
  '..KKKKKKK..KKKKKKK..',
];

const PEACH_ROWS: readonly string[] = [
  '.....K.KKK.K........',
  '....KYKYKYKYK.......',
  '....KYYYJYYYK.......',
  '....KyyyyyyyK.......',
  '....KKHHHHHHKK......',
  '..KHHHHHHHHHHHHHHK..',
  '..KHHhhHHHHHHhhHHK..',
  '..KHHhHHHHHHHHhHHK..',
  '..KHHHHHHHHHHHHHHK..',
  '..KHHSWESSSSWESHHK..',
  '..KHHSWeSSSSWeSHHK..',
  '..KHHSPSSSSSSPSHHK..',
  '..KHHSSSSLLSSSSHHK..',
  '..KHHSSSSSSSSSSHHK..',
  '..KHHSSSSSSSSSSHHK..',
  '...KHHHSSSSSSHHHK...',
  '....KKHHHSSHHHKK....',
  '...KDDDDDDDDDDDDK...',
  '..KDDDlDDYYDDlDDDK..',
  '.KDDDDlDDJJDDlDDDDK.',
  'KwwKDDDDDDDDDDDDKwwK',
  'KwgKDDDDDDDDDDDDKgwK',
  '.KKKDDDDDDDDDDDDKKK.',
  '....KDDDDDDDDDDK....',
  '...KDDDDDDDDDDDDK...',
  '...KDDlDDDDDDlDDK...',
  '..KDDDlDDDDDDlDDDK..',
  '..KDDDDlDDDDlDDDDK..',
  '.KDDDDDlDDDDlDDDDDK.',
  '.KllllllllllllllllK.',
  '..KDDDDDDDDDDDmmDK..',
  '...KBBBK....KBBBK...',
];

const DAISY_ROWS: readonly string[] = [
  '.....K.KKK.K........',
  '....KYKYKYKYK.......',
  '....KYYWtWYYK.......',
  '....KyyyyyyyK.......',
  '....KKRRRRRRKK......',
  '..KRRRRRRRRRRRRRRK..',
  '..KRRRrRRRRRRrRRRK..',
  '..KRRrRRRRRRRRrRRK..',
  '..KRRRRRRRRRRRRRRK..',
  '..KRRSWESSSSWESRRK..',
  '..KRRSWeSSSSWeSRRK..',
  '..KRRSPSSSSSSPSRRK..',
  '..KRRSSSSLLSSSSRRK..',
  '..KRRSSSSSSSSSSRRK..',
  '...KRRRSSSSSSRRRK...',
  '....KKRRRSSRRRKK....',
  '...KOOOOOOOOOOOK....',
  '..KOOOoOOOOOOoOOOK..',
  '.KOOOOoOOOOOOoOOOOK.',
  'KwwKOOOOOOOOOOOOwwK.',
  'KwgKOOOOOOOOOOOOgwK.',
  '.KKKOOOOOTOOOOOOKKK.',
  '....KOOOOTTTTOOOK...',
  '...KOOOOTTYTTOOOOK..',
  '...KOOOOTTTTOOOOOK..',
  '..KOOOOOOTOOOOOOOOK.',
  '..KOOOOOOOOOOOOOOOK.',
  '.KOOOOOOOOOOOOOOOOOK',
  '.KTTTTTTTTTTTTTTTTTK',
  '...KSSSK....KSSSK...',
  '...KFFFK....KFFFK...',
  '...KfffK....KfffK...',
];

const WALUIGI_ROWS: readonly string[] = [
  '....KKKKKKKKKKKK....',
  '...KCCCCCCCCCCCCK...',
  '..KCCCCWWWWWWCCCCK..',
  '..KCCCCWWCCCCCCCCK..',
  '..KCCCCWWCCCCCCCCK..',
  '..KccccccccccccccK..',
  '..KKSSSKKKKKKSSSKK..',
  '..KSSSSSSSSSSSSSSK..',
  '..KSWWESSSSSSWWESK..',
  '..KSWeESSSSSSWeESK..',
  '..KSSSSSSSPPSSSSSK..',
  '..KSSSSSSSPPSSSSSK..',
  '..KSSDDSSSSSSDDSSK..',
  '...KSSSDDDDDDSSSK...',
  '....KSSSSSSSSSSK....',
  '.....KKSSSSSSKK.....',
  '....KKCCCCCCCCKK....',
  '...KCCCCCCCCCCCCK...',
  '..KCCPCCCCCCCCPCCK..',
  '..KCCPCCCCCCCCPCCK..',
  'KCCCCPPPPPPPPPPCCCCK',
  'KwwKCPPPPPPPPPPCKwwK',
  'KwwKCPPPWWPPPPPCKwwK',
  '.KKKCPPPPPPPPPPCKKK.',
  '....KPPPPPPPPPPK....',
  '....KPPPPPPPPPPK....',
  '...KPPPPK..KPPPPK...',
  '...KPPPPK..KPPPPK...',
  '...KPPPPK..KPPPPK...',
  '...KppppK..KppppK...',
  '..KBBBBBK..KBBBBBK..',
  '..KKKKKKK..KKKKKKK..',
];

const BOWSER_ROWS: readonly string[] = [
  '..KHHK...KKKKKK...KHHK..',
  '..KHHK..KRRRRRRK..KHHK..',
  '..KhHK..KRRRRRRK..KHHK..',
  '..KhHKKKRRrRRrRRKKKHhK..',
  '..KhHKRRRRRRRRRRRRKHHK..',
  '..KKKKORRRRRRRRRROKKKK..',
  '...KOOOOKKRRRRKKOOOOK...',
  '..KOOOOOODDDDDDOOOOOOK..',
  '..KOOOWWEOOOOOOWWEOOOK..',
  '..KOOOWEEOOOOOOWEEOOOK..',
  '..KOOOOKKKKKKKKKKOOOOK..',
  '..KooSSSSSSSSSSSSSSooK..',
  '..KooSSSTTTTTTTTTSSooK..',
  '...KoSSSSSSSSSSSSSSoK...',
  '....KKSSSSSSSSSSSSKK....',
  '..KKKKGGGGGGGGGGGGKKKK..',
  '.KGGGGGGWWGGGGWWGGGGGGK.',
  'KGGgGGGGWWGGGGWWGGGGgGGK',
  'KGGgGGGGGGGGGGGGGGGGgGGK',
  'KGGgGOOOOOOOOOOOOOOGgGGK',
  'KGGgOOWKOOOOOOOOWKOOgGGK',
  'KGGgOOOKOYYYYYYOKOOOgGGK',
  'KGGgOOOOKYYYYYYKOOOOgGGK',
  '.KGgOOOOOKYYYYKOOOOOgGK.',
  '..KooOOOOOYYYYOOOOOooK..',
  '..KooOOOOOYYYYOOOOOooK..',
  '...KKooOOOKYYKOOOooKK...',
  '....KKKKKOKYYKOKKKKK....',
  '...KOOOOOKYYYYKOOOOOK...',
  '...KoooKKKYYYYKKKoooK...',
  '..KBBBBK.KKKKKK.KBBBBK..',
  '..KWWWWK........KWWWWK..',
];

interface HeroArtSpec {
  rows: readonly string[];
  palette: Record<string, string>;
  widthPx: number;
}

const HERO_ART: Record<PlayerId, HeroArtSpec> = {
  mario: { rows: MARIO_ROWS, palette: MARIO_PALETTE, widthPx: 20 * HERO_CELL },
  luigi: { rows: LUIGI_ROWS, palette: LUIGI_PALETTE, widthPx: 20 * HERO_CELL },
  peach: { rows: PEACH_ROWS, palette: PEACH_PALETTE, widthPx: 20 * HERO_CELL },
  daisy: { rows: DAISY_ROWS, palette: DAISY_PALETTE, widthPx: 20 * HERO_CELL },
  waluigi: { rows: WALUIGI_ROWS, palette: WALUIGI_PALETTE, widthPx: 20 * HERO_CELL },
  bowser: { rows: BOWSER_ROWS, palette: BOWSER_PALETTE, widthPx: 24 * HERO_CELL },
};

/** Canvas width of a hero texture (80 px for the 20-wide grids, 96 px for Bowser's 24-wide grid). */
export function heroTexWidth(id: PlayerId): number {
  return HERO_ART[id].widthPx;
}

export function heroTexHeight(): number {
  return 32 * HERO_CELL;
}

// ---------------------------------------------------------------- seasonal town backdrop

interface TownTheme {
  grass: string;
  grassAlt: string;
  tuft: string;
  lawn: string;
  lawnAlt: string;
  lawnEdge: string;
  road: string;
  roadAlt: string;
  roadEdge: string;
  roadLine: string;
  path: string;
  pathAlt: string;
  pathEdge: string;
  plazaA: string;
  plazaB: string;
  plazaEdge: string;
  emblem: string;
  treeTrunk: string;
  treeLeaf: string;
  treeLeafAlt: string;
  flowers: readonly string[];
  accent: string;
  snow: boolean;
}

const THEMES: Record<SeasonId, TownTheme> = {
  spring: {
    grass: '#7fd35a',
    grassAlt: '#78cb53',
    tuft: '#5fb447',
    lawn: '#92e270',
    lawnAlt: '#88d965',
    lawnEdge: '#5fb447',
    road: '#9aa0a8',
    roadAlt: '#9298a1',
    roadEdge: '#747a84',
    roadLine: '#f4e9b8',
    path: '#e8d5aa',
    pathAlt: '#dcc596',
    pathEdge: '#bba37a',
    plazaA: '#f2e5c4',
    plazaB: '#e1cfa4',
    plazaEdge: '#b99c6b',
    emblem: '#c9ad7c',
    treeTrunk: '#8a5a2b',
    treeLeaf: '#5fc15a',
    treeLeafAlt: '#ffb8d4',
    flowers: ['#ff8fbd', '#ffd23f', '#ffffff', '#ff6a8a'],
    accent: '#ff8fbd',
    snow: false,
  },
  summer: {
    grass: '#58bf46',
    grassAlt: '#51b540',
    tuft: '#3d9a33',
    lawn: '#74d65c',
    lawnAlt: '#69ca51',
    lawnEdge: '#3d9a33',
    road: '#a4aab2',
    roadAlt: '#9ba1aa',
    roadEdge: '#7c828c',
    roadLine: '#ffe066',
    path: '#f2dea8',
    pathAlt: '#e5cd92',
    pathEdge: '#c4ab72',
    plazaA: '#f8e9c0',
    plazaB: '#e7d4a2',
    plazaEdge: '#c2a163',
    emblem: '#d2b274',
    treeTrunk: '#8a5a2b',
    treeLeaf: '#3fae3c',
    treeLeafAlt: '#7fe06a',
    flowers: ['#ffd23f', '#ff8a2a', '#ff5a6a', '#ffffff'],
    accent: '#ffd23f',
    snow: false,
  },
  autumn: {
    grass: '#c9953f',
    grassAlt: '#c08b38',
    tuft: '#a8782c',
    lawn: '#dcac4e',
    lawnAlt: '#d09e42',
    lawnEdge: '#a8782c',
    road: '#9a948c',
    roadAlt: '#928c84',
    roadEdge: '#736d66',
    roadLine: '#ffe0a0',
    path: '#eccb8c',
    pathAlt: '#dfba78',
    pathEdge: '#bf9c60',
    plazaA: '#f1ddb0',
    plazaB: '#dec48c',
    plazaEdge: '#b6965e',
    emblem: '#c8a870',
    treeTrunk: '#7a4a24',
    treeLeaf: '#e07a2a',
    treeLeafAlt: '#f7b84a',
    flowers: ['#ff8a2e', '#ffd23f', '#e0483a', '#ffe8a0'],
    accent: '#f08a2e',
    snow: false,
  },
  winter: {
    grass: '#e8f1f8',
    grassAlt: '#dfeaf4',
    tuft: '#c5d8ea',
    lawn: '#f6faff',
    lawnAlt: '#eaf3fb',
    lawnEdge: '#bcd2e6',
    road: '#8c98a8',
    roadAlt: '#8490a0',
    roadEdge: '#68748a',
    roadLine: '#dbe6f2',
    path: '#d2dfec',
    pathAlt: '#c2d2e2',
    pathEdge: '#a2b8ce',
    plazaA: '#e9f1f9',
    plazaB: '#d6e4f0',
    plazaEdge: '#9fb6cc',
    emblem: '#b4c8dc',
    treeTrunk: '#6a4a32',
    treeLeaf: '#4a7a68',
    treeLeafAlt: '#f4faff',
    flowers: ['#ffffff', '#bfe4ff', '#ff8fbd', '#d8ecff'],
    accent: '#9fd4ff',
    snow: true,
  },
};

/** Lot rectangles per house (used by the backdrop and exported for QA docs). */
export function lotRect(house: HouseSpec): { x: number; y: number; w: number; h: number } {
  const top = house.row === 0;
  return { x: house.x - 118, y: top ? 34 : 444, w: 236, h: top ? 222 : 240 };
}

function drawGrass(g: Ctx, t: TownTheme, rnd: () => number): void {
  px(g, 0, 0, VIEW_W, VIEW_H, t.grass);
  for (let ty = 0; ty < VIEW_H; ty += 40) {
    for (let tx = 0; tx < VIEW_W; tx += 40) {
      if (((tx / 40 + ty / 40) | 0) % 2 === 0) px(g, tx, ty, 40, 40, t.grassAlt);
    }
  }
  for (let i = 0; i < 170; i += 1) {
    const x = Math.floor(rnd() * VIEW_W);
    const y = Math.floor(rnd() * VIEW_H);
    const col = rnd() < 0.5 ? t.tuft : t.grassAlt;
    px(g, x, y + 3, 4, 4, col);
    px(g, x + 4, y, 4, 7, col);
    px(g, x - 3, y + 1, 3, 5, col);
    if (rnd() < 0.18) {
      const f = t.flowers[Math.floor(rnd() * t.flowers.length)]!;
      px(g, x + 12, y + 6, 6, 6, f);
      px(g, x + 14, y + 8, 2, 2, '#fff3b0');
    }
  }
}

function drawRoadStrip(g: Ctx, t: TownTheme, x: number, y: number, w: number, h: number, rnd: () => number): void {
  px(g, x, y, w, h, t.road);
  const count = Math.floor((w * h) / 1400);
  for (let i = 0; i < count; i += 1) {
    const sx = x + Math.floor(rnd() * Math.max(1, w - 8));
    const sy = y + Math.floor(rnd() * Math.max(1, h - 6));
    px(g, sx, sy, 6, 4, t.roadAlt);
  }
}

function drawRingAndBoulevard(g: Ctx, t: TownTheme, rnd: () => number): void {
  const R = 22;
  // outer ring road
  drawRoadStrip(g, t, 0, 0, VIEW_W, R, rnd);
  drawRoadStrip(g, t, 0, VIEW_H - R, VIEW_W, R, rnd);
  drawRoadStrip(g, t, 0, 0, R, VIEW_H, rnd);
  drawRoadStrip(g, t, VIEW_W - R, 0, R, VIEW_H, rnd);
  // curbs + edge shading
  px(g, R - 3, R - 3, VIEW_W - (R - 3) * 2, 3, t.roadLine);
  px(g, R - 3, VIEW_H - R, VIEW_W - (R - 3) * 2, 3, t.roadLine);
  px(g, R - 3, R - 3, 3, VIEW_H - (R - 3) * 2, t.roadLine);
  px(g, VIEW_W - R, R - 3, 3, VIEW_H - (R - 3) * 2, t.roadLine);
  for (let x = 8; x < VIEW_W - 12; x += 44) {
    px(g, x, 9, 22, 4, t.roadLine);
    px(g, x, VIEW_H - 13, 22, 4, t.roadLine);
  }
  for (let y = 34; y < VIEW_H - 34; y += 44) {
    px(g, 9, y, 4, 22, t.roadLine);
    px(g, VIEW_W - 13, y, 4, 22, t.roadLine);
  }
  // central boulevard
  const b = BOULEVARD;
  drawRoadStrip(g, t, b.x, b.y, b.w, b.h, rnd);
  px(g, b.x, b.y, b.w, 5, t.roadEdge);
  px(g, b.x, b.y + b.h - 5, b.w, 5, t.roadEdge);
  px(g, b.x, b.y + 5, b.w, 3, t.roadLine);
  px(g, b.x, b.y + b.h - 8, b.w, 3, t.roadLine);
  for (let x = 30; x < VIEW_W - 20; x += 52) {
    px(g, x, b.y + b.h / 2 - 3, 26, 6, t.roadLine);
  }
}

function drawCobbleLane(g: Ctx, t: TownTheme, cx: number, y0: number, y1: number, rnd: () => number): void {
  px(g, cx - 24, y0, 48, y1 - y0, t.pathEdge);
  px(g, cx - 21, y0, 42, y1 - y0, t.path);
  for (let y = y0 + 2; y < y1 - 6; y += 14) {
    const off = ((y / 14) | 0) % 2 === 0 ? 0 : 10;
    for (let x = cx - 19 + off; x < cx + 19; x += 20) {
      const w = Math.min(18, cx + 19 - x);
      if (w <= 2) continue;
      const tone = rnd() < 0.5 ? t.pathAlt : t.path;
      px(g, x, y, w, 12, tone);
      px(g, x, y, w, 2, t.plazaA);
    }
  }
  px(g, cx - 24, y0, 3, y1 - y0, t.pathEdge);
  px(g, cx + 21, y0, 3, y1 - y0, t.pathEdge);
}

function drawPicketFence(g: Ctx, x0: number, x1: number, y: number, t: TownTheme): void {
  const rail = t.snow ? '#dbe7f2' : '#fdf6e6';
  const post = t.snow ? '#c3d3e3' : '#e3d5b8';
  px(g, x0, y + 5, x1 - x0, 3, post);
  for (let x = x0; x < x1 - 3; x += 12) {
    px(g, x, y, 6, 14, rail);
    px(g, x, y - 2, 6, 3, '#ffffff');
    px(g, x + 4, y + 2, 2, 10, post);
  }
}

function drawFlowerBed(g: Ctx, t: TownTheme, x: number, y: number, w: number, rnd: () => number): void {
  if (t.snow) {
    oct(g, x, y, w, 12, 4, '#ffffff');
    oct(g, x + 4, y - 3, w - 8, 9, 4, '#eaf3fb');
    return;
  }
  px(g, x, y + 6, w, 6, t.tuft);
  const count = Math.max(2, Math.floor(w / 18));
  for (let i = 0; i < count; i += 1) {
    const fx = x + 4 + Math.floor((i * (w - 14)) / Math.max(1, count - 1));
    const col = t.flowers[Math.floor(rnd() * t.flowers.length)]!;
    px(g, fx + 2, y + 4, 3, 8, t.tuft);
    px(g, fx, y, 7, 6, col);
    px(g, fx + 2, y + 2, 3, 2, '#fff3b0');
  }
}

function drawLot(g: Ctx, house: HouseSpec, season: SeasonId, t: TownTheme, rnd: () => number): void {
  const rect = lotRect(house);
  const { x, y, w, h } = rect;
  oct(g, x - 4, y - 4, w + 8, h + 8, 10, t.lawnEdge);
  oct(g, x, y, w, h, 8, t.lawn);
  const innerX = x + 6;
  const innerW = w - 12;
  for (let band = 0; band < Math.floor((h - 12) / 16); band += 1) {
    if (band % 2 === 1) px(g, innerX, y + 6 + band * 16, innerW, 16, t.lawnAlt);
  }
  const bodyBottom = house.y + HOUSE_BODY.bottom;

  // backyard strip behind the roof
  if (house.row === 0) {
    drawPicketFence(g, x + 10, x + w - 10, y + 8, t);
    for (let bx = x + 16; bx < x + w - 20; bx += 34) {
      if (Math.abs(bx + 8 - house.x) > 54) oct(g, bx, y + 1, 16, 10, 3, t.snow ? '#eaf3fb' : t.treeLeaf);
    }
  } else {
    // bottom row: backyard strip on the north side of the house (peeks above the roof)
    drawPicketFence(g, x + 10, x + w - 10, y + 10, t);
    for (const side of [-1, 1] as const) {
      const bx = house.x + side * 86;
      px(g, bx - 3, y + 4, 6, 20, t.treeTrunk);
      oct(g, bx - 16, y - 16, 32, 24, 8, t.treeLeaf);
      oct(g, bx - 11, y - 22, 22, 14, 6, t.snow ? '#ffffff' : t.treeLeafAlt);
      if (season === 'spring') px(g, bx - 4, y - 12, 5, 5, '#ffb8d4');
      if (season === 'autumn') px(g, bx + 3, y - 8, 6, 6, '#ffd23f');
    }
  }

  // front garden: stepping stones from the door down
  const stones = Math.max(3, Math.floor((y + h - bodyBottom - 12) / 18));
  for (let i = 0; i < stones; i += 1) {
    const sy = bodyBottom + 10 + i * 18;
    if (sy + 9 > y + h - 12) break;
    const sw = 30 - (i % 2) * 8;
    oct(g, house.x - sw / 2, sy + 2, sw, 9, 3, t.pathEdge);
    oct(g, house.x - sw / 2 + 2, sy, sw - 4, 8, 3, t.path);
  }

  // flower beds either side of the path
  const bedY = bodyBottom + 14;
  const bedW = 58;
  drawFlowerBed(g, t, house.x - 94, bedY, bedW, rnd);
  drawFlowerBed(g, t, house.x + 36, bedY, bedW, rnd);
  if (season === 'autumn' && !t.snow) {
    for (let i = 0; i < 5; i += 1) {
      const lx = house.x - 100 + Math.floor(rnd() * 200);
      const ly = bodyBottom + 50 + Math.floor(rnd() * 28);
      px(g, lx, ly, 7, 5, ['#ff9a3a', '#e0483a', '#ffd23f'][i % 3]!);
    }
  }

  // picket fence along the garden front with a gate gap at the path
  const fenceY = y + h - 16;
  drawPicketFence(g, x + 10, house.x - 22, fenceY, t);
  drawPicketFence(g, house.x + 22, x + w - 16, fenceY, t);
  // gate posts
  px(g, house.x - 24, fenceY - 4, 7, 20, '#8a5a2b');
  px(g, house.x + 17, fenceY - 4, 7, 20, '#8a5a2b');

  // mailbox beside the path
  const mbx = house.x + 44;
  const mby = bodyBottom + 34;
  px(g, mbx + 4, mby + 8, 5, 16, '#7a4a24');
  oct(g, mbx, mby, 18, 11, 3, '#e04a3a');
  px(g, mbx + 2, mby + 2, 14, 3, '#ff8a7a');

  // side hedges along the lot edges
  for (const side of [-1, 1] as const) {
    for (let hy = bodyBottom + 6; hy < fenceY - 16; hy += 24) {
      const col = t.snow ? '#eaf3fb' : t.treeLeaf;
      oct(g, house.x + side * 108 - 8, hy, 16, 18, 5, col);
      if (!t.snow) px(g, house.x + side * 108 - 4, hy + 3, 6, 5, t.treeLeafAlt);
    }
  }
}

function drawPlaza(g: Ctx, t: TownTheme, rnd: () => number): void {
  const p = PLAZA_RECT;
  oct(g, p.x + 5, p.y + 6, p.w, p.h, 16, 'rgba(20,14,10,0.25)');
  oct(g, p.x - 4, p.y - 4, p.w + 8, p.h + 8, 16, t.plazaEdge);
  oct(g, p.x, p.y, p.w, p.h, 13, t.plazaB);
  const tx0 = p.x + 8;
  const ty0 = p.y + 8;
  const tile = 32;
  for (let ty = ty0; ty < p.y + p.h - 8; ty += tile) {
    for (let tx = tx0; tx < p.x + p.w - 8; tx += tile) {
      const w = Math.min(tile, p.x + p.w - 8 - tx);
      const h = Math.min(tile, p.y + p.h - 8 - ty);
      const checker = (((tx - tx0) / tile + (ty - ty0) / tile) | 0) % 2 === 0;
      px(g, tx, ty, w, h, checker ? t.plazaA : t.plazaB);
      if (rnd() < 0.22) px(g, tx + 4, ty + 4, 8, 6, t.plazaB);
    }
  }
  // trim line
  g.strokeStyle = t.plazaEdge;
  g.lineWidth = 3;
  g.strokeRect(p.x + 6.5, p.y + 6.5, p.w - 13, p.h - 13);

  // blocky mushroom mosaic in the middle of the plaza
  const cx = PLAZA_CENTER.x;
  const cy = PLAZA_CENTER.y - 2;
  const e = t.emblem;
  const blk = 8;
  const stamp = (bx: number, by: number, bw: number, bh: number): void => px(g, cx + bx * blk, cy + by * blk, bw * blk, bh * blk, e);
  stamp(-5, -5, 10, 1);
  stamp(-7, -4, 14, 1);
  stamp(-8, -3, 16, 2);
  stamp(-7, -1, 14, 1);
  stamp(-5, 0, 3, 1);
  stamp(2, 0, 3, 1);
  stamp(-2, 0, 4, 1);
  stamp(-2, 1, 4, 2);
  stamp(-1, 1, 2, 3);
  // spots on the mosaic cap (plaza tile colour cut-outs)
  px(g, cx - 4 * blk, cy - 3 * blk, blk, blk, t.plazaA);
  px(g, cx + 3 * blk, cy - 3 * blk, blk, blk, t.plazaA);
  // subtle corner tiles
  for (const sx of [-1, 1] as const) {
    for (const sy of [-1, 1] as const) {
      oct(g, cx + sx * 150 - 12, cy + sy * 52 - 12, 24, 24, 5, t.plazaEdge);
      oct(g, cx + sx * 150 - 8, cy + sy * 52 - 8, 16, 16, 4, t.accent);
    }
  }

  // solid planters at the plaza's left/right ends
  for (const pl of PLANTERS) {
    px(g, pl.x - 2, pl.y + pl.h - 2, pl.w + 4, 6, 'rgba(20,14,10,0.25)');
    oct(g, pl.x - 2, pl.y - 2, pl.w + 4, pl.h + 4, 5, '#3a2416');
    oct(g, pl.x, pl.y, pl.w, pl.h, 4, '#8a5a2b');
    px(g, pl.x, pl.y, pl.w, 5, '#c98f4a');
    px(g, pl.x + 3, pl.y + 6, pl.w - 6, pl.h - 10, '#4a3220');
    if (t.snow) {
      oct(g, pl.x + 2, pl.y - 6, pl.w - 4, 14, 5, '#ffffff');
      oct(g, pl.x + 6, pl.y - 10, pl.w - 12, 10, 4, '#eaf3fb');
    } else {
      for (let i = 0; i < 3; i += 1) {
        const fx = pl.x + 5 + i * 8;
        const col = t.flowers[(i + 1) % t.flowers.length]!;
        px(g, fx + 2, pl.y + 6, 3, 12, t.treeLeaf);
        px(g, fx, pl.y - 2, 8, 8, col);
        px(g, fx + 2, pl.y, 4, 4, '#fff3b0');
        px(g, fx - 1, pl.y + 12, 10, 6, t.treeLeaf);
      }
    }
  }
}

function drawTree(g: Ctx, x: number, y: number, t: TownTheme, rnd: () => number): void {
  oct(g, x - 20, y - 6, 40, 12, 5, 'rgba(20,14,10,0.22)');
  px(g, x - 5, y - 26, 10, 28, t.treeTrunk);
  px(g, x - 5, y - 26, 3, 28, '#b07a44');
  px(g, x - 5, y - 26, 10, 4, '#5c3a1a');
  oct(g, x - 26, y - 50, 52, 28, 9, t.treeLeaf);
  oct(g, x - 20, y - 62, 40, 22, 8, t.treeLeaf);
  oct(g, x - 12, y - 70, 24, 14, 6, t.treeLeaf);
  // highlights / seasonal accents
  px(g, x - 18, y - 58, 12, 6, t.treeLeafAlt);
  px(g, x - 22, y - 46, 8, 6, t.treeLeafAlt);
  px(g, x - 14, y - 34, 6, 6, 'rgba(0,0,0,0.14)');
  px(g, x + 6, y - 24, 12, 6, 'rgba(0,0,0,0.16)');
  if (t.snow) {
    oct(g, x - 22, y - 66, 40, 10, 5, '#ffffff');
    oct(g, x - 14, y - 74, 26, 10, 5, '#ffffff');
  } else {
    for (let i = 0; i < 5; i += 1) {
      const dx = x - 22 + Math.floor(rnd() * 40);
      const dy = y - 62 + Math.floor(rnd() * 26);
      px(g, dx, dy, 5, 5, t.treeLeafAlt);
    }
  }
}

function drawSeasonDressing(g: Ctx, season: SeasonId, t: TownTheme, rnd: () => number): void {
  if (season === 'winter') {
    // snow drifts along the curbs and on lot corners
    for (let x = 26; x < VIEW_W - 40; x += 46) {
      const w = 26 + Math.floor(rnd() * 22);
      oct(g, x, BOULEVARD.y - 6, w, 10, 4, '#ffffff');
      oct(g, x + 8, BOULEVARD.y + BOULEVARD.h - 4, w, 10, 4, '#f4faff');
    }
    for (const house of HOUSES) {
      const rect = lotRect(house);
      oct(g, rect.x - 6, rect.y - 8, 40, 10, 4, '#ffffff');
      oct(g, rect.x + rect.w - 36, rect.y + rect.h - 2, 44, 10, 4, '#ffffff');
    }
    for (let i = 0; i < 26; i += 1) px(g, Math.floor(rnd() * VIEW_W), Math.floor(rnd() * VIEW_H), 4, 4, '#ffffff');
    // snow caps along the ring road edges
    for (let x = 22; x < VIEW_W - 30; x += 40) {
      if (rnd() < 0.6) oct(g, x, 22, 26, 6, 3, '#ffffff');
      if (rnd() < 0.6) oct(g, x, VIEW_H - 28, 26, 6, 3, '#ffffff');
    }
  } else if (season === 'autumn') {
    for (let i = 0; i < 90; i += 1) {
      const x = Math.floor(rnd() * VIEW_W);
      const y = Math.floor(rnd() * VIEW_H);
      const col = ['#ff9a3a', '#e0483a', '#ffd23f', '#c85a22'][i % 4]!;
      px(g, x, y, 7, 4, col);
      if (i % 3 === 0) px(g, x + 3, y + 3, 4, 3, col);
    }
    // leaf piles at road edges
    for (let x = 60; x < VIEW_W - 60; x += 150) {
      const y = BOULEVARD.y + (rnd() < 0.5 ? 8 : BOULEVARD.h - 16);
      oct(g, x, y, 34, 10, 4, '#e07a2a');
      oct(g, x + 8, y - 5, 20, 8, 3, '#ffb84a');
    }
  } else if (season === 'spring') {
    // fallen blossoms + grass flower clumps
    for (let i = 0; i < 110; i += 1) {
      const x = Math.floor(rnd() * VIEW_W);
      const y = Math.floor(rnd() * VIEW_H);
      px(g, x, y, 6, 4, ['#ffd0e2', '#ffe3ef', '#ffb8d4'][i % 3]!);
    }
    for (const house of HOUSES) {
      const rect = lotRect(house);
      drawFlowerBed(g, t, rect.x + 4, rect.y + rect.h - 10, 26, rnd);
      drawFlowerBed(g, t, rect.x + rect.w - 32, rect.y + rect.h - 12, 26, rnd);
    }
  } else {
    // summer: bright daisies + sun-bleached tufts along the boulevard
    for (let i = 0; i < 70; i += 1) {
      const x = Math.floor(rnd() * VIEW_W);
      const y = Math.floor(rnd() * VIEW_H);
      px(g, x, y, 9, 5, '#ffd23f');
      px(g, x + 3, y + 1, 3, 3, '#fff8d0');
      if (i % 4 === 0) px(g, x + 2, y + 5, 3, 5, t.tuft);
    }
  }
}

function drawBackdrop(g: Ctx, season: SeasonId): void {
  const t = THEMES[season];
  const rnd = seeded(0x5eed + season.length * 977);
  drawGrass(g, t, rnd);
  drawRingAndBoulevard(g, t, rnd);
  for (let c = 1; c <= 3; c += 1) {
    const cx = 40 + c * 300;
    drawCobbleLane(g, t, cx, 22, BOULEVARD.y + 4, rnd);
    drawCobbleLane(g, t, cx, BOULEVARD.y + BOULEVARD.h - 4, VIEW_H - 22, rnd);
  }
  for (const house of HOUSES) drawLot(g, house, season, t, rnd);
  drawPlaza(g, t, rnd);
  for (const y of [118, 540]) {
    drawTree(g, 46, y, t, rnd);
    drawTree(g, 1234, y, t, rnd);
  }
  drawSeasonDressing(g, season, t, rnd);
}

// ---------------------------------------------------------------- houses

interface HousePalette {
  roof: string;
  roofDark: string;
  roofLight: string;
  wall: string;
  wallShade: string;
  trim: string;
  door: string;
  doorDark: string;
  accent: string;
}

export const HOUSE_PALETTES: readonly HousePalette[] = [
  { roof: '#e04a3a', roofDark: '#b2342a', roofLight: '#f47a62', wall: '#f6e7c8', wallShade: '#dcc8a0', trim: '#fff7e4', door: '#8a3a2a', doorDark: '#5f2418', accent: '#ffd23f' },
  { roof: '#3f7fe0', roofDark: '#2b5cb0', roofLight: '#6aa4f4', wall: '#f4f1e6', wallShade: '#d8d2bf', trim: '#ffffff', door: '#264a8a', doorDark: '#17315f', accent: '#ffd23f' },
  { roof: '#3fa55a', roofDark: '#2b7a40', roofLight: '#6cc982', wall: '#efe0bd', wallShade: '#d4c094', trim: '#fff7e4', door: '#3a6b3a', doorDark: '#244624', accent: '#ffe066' },
  { roof: '#8a5ad8', roofDark: '#6238a8', roofLight: '#ad84f0', wall: '#efe6f7', wallShade: '#d2c4e4', trim: '#ffffff', door: '#5a2f8a', doorDark: '#3c1c60', accent: '#ffe066' },
  { roof: '#f08a2e', roofDark: '#c0641a', roofLight: '#ffb060', wall: '#f8e4c4', wallShade: '#dec298', trim: '#fff7e4', door: '#8a4a1a', doorDark: '#5e3010', accent: '#fff3a0' },
  { roof: '#2fa8b0', roofDark: '#1e7c84', roofLight: '#5ecbd2', wall: '#e8f0f0', wallShade: '#c8d8d8', trim: '#ffffff', door: '#1e6a70', doorDark: '#124448', accent: '#ffe066' },
  { roof: '#f06a9a', roofDark: '#c24672', roofLight: '#ff98ba', wall: '#fbeef0', wallShade: '#e6cdd2', trim: '#ffffff', door: '#a83e64', doorDark: '#742844', accent: '#ffe066' },
  { roof: '#e8b83a', roofDark: '#c0901e', roofLight: '#ffd86a', wall: '#f6ecd2', wallShade: '#e0d0a8', trim: '#fff7e4', door: '#7a5a1a', doorDark: '#523c0e', accent: '#ffffff' },
];

/** Roof step bands: [y, x0, x1] from ridge to eaves (canvas 184x150, bottom row = wall base). */
const ROOF_STEPS: readonly [number, number, number][] = [
  [32, 62, 122],
  [40, 52, 132],
  [48, 42, 142],
  [56, 32, 152],
  [64, 22, 162],
  [72, 12, 172],
  [80, 10, 174],
  [88, 10, 174],
];

function drawHouse(g: Ctx, season: SeasonId, variant: number): void {
  const pal = HOUSE_PALETTES[((variant % HOUSE_PALETTES.length) + HOUSE_PALETTES.length) % HOUSE_PALETTES.length]!;
  const snowy = season === 'winter';

  // ground shadow
  for (let i = 0; i < 4; i += 1) px(g, 16 + i * 6, 134 + i * 3, 152 - i * 12, 5, 'rgba(20,14,10,0.16)');

  // chimney
  px(g, 131, 26, 20, 34, INK);
  px(g, 134, 28, 14, 30, '#b0603a');
  px(g, 134, 28, 5, 30, '#d08050');
  px(g, 138, 34, 10, 3, '#8a4626');
  px(g, 138, 44, 10, 3, '#8a4626');
  px(g, 130, 21, 22, 7, INK);
  px(g, 133, 23, 16, 4, '#d08050');
  if (snowy) {
    oct(g, 130, 18, 22, 9, 3, '#ffffff');
    oct(g, 134, 14, 14, 7, 3, '#eaf3fb');
  }

  // roof silhouette: dark outline then stepped shingles
  for (const [y, x0, x1] of ROOF_STEPS) {
    px(g, x0 - 3, y - 3, x1 - x0 + 6, 11, INK);
    px(g, x0, y, x1 - x0, 8, pal.roof);
    px(g, x0, y, x1 - x0, 3, pal.roofLight);
    px(g, x1 - 10, y, 10, 8, pal.roofDark);
    px(g, x0, y + 6, x1 - x0, 2, pal.roofDark);
    if ((y / 8) % 2 === 0) {
      for (let sx = x0 + 10; sx < x1 - 14; sx += 20) px(g, sx, y + 2, 6, 3, pal.roofDark);
    }
  }
  // ridge cap
  px(g, 58, 28, 68, 6, INK);
  px(g, 61, 29, 62, 4, pal.roofLight);
  // eaves trim
  px(g, 8, 96, 168, 5, INK);
  px(g, 11, 97, 162, 2, pal.roofDark);

  // roof number sign board (the readable number chip is a Phaser text placed on top of it)
  px(g, 66, 42, 52, 34, INK);
  oct(g, 68, 44, 48, 30, 5, '#fff3d6');
  oct(g, 71, 47, 42, 24, 4, '#f0dfb8');
  px(g, 74, 68, 36, 2, '#d9c393');

  // walls
  px(g, 22, 92, 140, 56, INK);
  px(g, 26, 96, 132, 48, pal.wall);
  px(g, 26, 96, 7, 48, pal.trim);
  px(g, 150, 96, 8, 48, pal.wallShade);
  px(g, 26, 140, 132, 4, pal.wallShade);
  for (let by = 108; by < 140; by += 12) px(g, 34, by, 114, 2, pal.wallShade);
  px(g, 28, 96, 128, 3, pal.wallShade);

  // windows
  for (const wx of [40, 120] as const) {
    px(g, wx - 4, 106, 32, 28, INK);
    px(g, wx, 110, 24, 20, snowy ? '#ffe9a0' : '#a9e4ff');
    px(g, wx, 110, 24, 6, snowy ? '#fff3c8' : '#d4f3ff');
    px(g, wx + 10, 110, 4, 20, pal.trim);
    px(g, wx, 118, 24, 4, pal.trim);
    px(g, wx - 4, 132, 32, 4, pal.trim);
    // window box / sill dressing
    if (snowy) {
      oct(g, wx - 5, 130, 34, 7, 3, '#ffffff');
    } else if (season === 'spring' || season === 'summer') {
      px(g, wx - 2, 132, 28, 5, '#7a4a24');
      const cols = season === 'spring' ? ['#ff8fbd', '#ffd23f', '#ffffff'] : ['#ffd23f', '#ff8a2a', '#ff5a6a'];
      for (let i = 0; i < 3; i += 1) {
        px(g, wx + 1 + i * 9, 128, 6, 6, cols[i]!);
        px(g, wx + 2 + i * 9, 134, 4, 4, '#3fae3c');
      }
    } else {
      px(g, wx - 2, 132, 28, 5, '#7a4a24');
      px(g, wx + 3, 128, 6, 6, '#f08a2e');
      px(g, wx + 12, 129, 6, 5, '#e0483a');
    }
  }

  // door + step
  px(g, 74, 101, 38, 47, INK);
  px(g, 78, 105, 30, 41, pal.trim);
  px(g, 81, 108, 24, 38, pal.doorDark);
  px(g, 83, 110, 20, 34, pal.door);
  px(g, 86, 114, 14, 10, pal.doorDark);
  px(g, 86, 128, 14, 12, pal.doorDark);
  px(g, 86, 116, 14, 8, pal.door);
  px(g, 86, 130, 14, 10, pal.door);
  px(g, 97, 126, 5, 5, pal.accent);
  px(g, 70, 144, 46, 6, INK);
  px(g, 72, 142, 42, 5, pal.wallShade);
  px(g, 72, 142, 42, 2, pal.trim);
  // tiny porch canopy over the door
  px(g, 70, 100, 46, 6, INK);
  px(g, 72, 101, 42, 3, pal.roofDark);

  // seasonal dressing on the roof / walls
  if (snowy) {
    // snow cap over the upper roof steps
    for (const [y, x0, x1] of ROOF_STEPS) {
      if (y > 56) continue;
      px(g, x0 - 3, y - 5, x1 - x0 + 6, 10, INK);
      px(g, x0, y - 3, x1 - x0, 7, '#ffffff');
      px(g, x0 + 6, y - 5, x1 - x0 - 12, 4, '#eaf3fb');
      px(g, x0, y + 3, x1 - x0, 2, '#d4e4f2');
    }
    // snow on eaves + icicles
    px(g, 10, 93, 164, 6, '#ffffff');
    px(g, 10, 98, 164, 3, '#d4e4f2');
    for (const ix of [28, 48, 118, 146, 162]) {
      px(g, ix, 100, 4, 8, '#e6f4ff');
      px(g, ix + 1, 108, 2, 4, '#cfe8fa');
    }
    // snow on the sign top
    oct(g, 66, 39, 52, 8, 4, '#ffffff');
  } else if (season === 'spring') {
    // blossom clusters along the eaves + vines
    for (const bx of [24, 44, 126, 150]) {
      px(g, bx, 90, 8, 8, '#5fc15a');
      px(g, bx + 1, 88, 6, 6, '#ffb8d4');
      px(g, bx + 3, 86, 4, 4, '#ffe3ef');
    }
    px(g, 26, 100, 5, 30, '#4fae4a');
    px(g, 24, 112, 6, 5, '#ff8fbd');
    px(g, 26, 126, 5, 5, '#ffd23f');
  } else if (season === 'summer') {
    for (const bx of [22, 152]) {
      px(g, bx, 92, 9, 8, '#3fae3c');
      px(g, bx + 2, 90, 5, 5, '#ffd23f');
    }
    px(g, 60, 88, 10, 6, '#7fe06a');
    px(g, 112, 88, 12, 6, '#7fe06a');
  } else {
    // autumn: leaf clusters + pumpkin by the step
    for (const bx of [20, 140, 158]) {
      px(g, bx, 91, 9, 7, '#e07a2a');
      px(g, bx + 3, 89, 6, 5, '#ffd23f');
    }
    px(g, 54, 138, 14, 10, '#f08a2e');
    px(g, 57, 136, 8, 4, '#c0641a');
    px(g, 60, 134, 3, 4, '#3a6b3a');
    px(g, 56, 142, 3, 2, '#ffd23f');
    px(g, 64, 142, 3, 2, '#ffd23f');
  }
}

function drawDoorOpen(g: Ctx): void {
  // 52 x 50 canvas, drawn with its bottom-centre on the wall base (doorway interior at x 11..41, y 6..46).
  px(g, 13, 10, 34, 40, '#2a1a12');
  px(g, 15, 12, 28, 36, '#ffe7a0');
  px(g, 18, 16, 22, 28, '#fff3c8');
  px(g, 21, 22, 14, 18, '#fffbe8');
  // open door leaf swung to the left
  px(g, 2, 10, 15, 40, INK);
  px(g, 4, 12, 11, 36, '#8a3a2a');
  px(g, 6, 16, 7, 12, '#5f2418');
  px(g, 6, 32, 7, 12, '#5f2418');
  px(g, 11, 30, 3, 3, '#ffd23f');
  // step shadow under the threshold
  px(g, 10, 46, 36, 4, 'rgba(20,14,10,0.35)');
}

function drawDoorGlow(g: Ctx): void {
  // additive soft blocky glow (white-yellow), tinted by the scene if needed
  const steps: [number, string][] = [
    [40, 'rgba(255,236,150,0.10)'],
    [32, 'rgba(255,236,150,0.14)'],
    [24, 'rgba(255,240,170,0.20)'],
    [16, 'rgba(255,246,200,0.28)'],
    [8, 'rgba(255,250,220,0.36)'],
  ];
  for (const [s, col] of steps) oct(g, 40 - s, 34 - s, s * 2, s * 2, Math.min(10, s / 2), col);
}

// ---------------------------------------------------------------- mushrooms & FX

interface MushroomPalette {
  cap: string;
  capDark: string;
  capLight: string;
  spot: string;
  stem: string;
  stemShade: string;
  foot: string;
  ink: string;
}

const MUSH_PALETTES: Record<'green' | 'red', MushroomPalette> = {
  green: {
    cap: '#3ecf5a',
    capDark: '#23913c',
    capLight: '#8af09a',
    spot: '#fff3c4',
    stem: '#f6dfb2',
    stemShade: '#d4b47e',
    foot: '#8a5a34',
    ink: '#24121c',
  },
  red: {
    cap: '#ff4a4a',
    capDark: '#c22a34',
    capLight: '#ff9484',
    spot: '#ffffff',
    stem: '#fbe6c0',
    stemShade: '#dcbd8c',
    foot: '#8a5a34',
    ink: '#24121c',
  },
};

/** 64x64 blocky cute mushroom (unit = 2 px on a 32x32 grid): spotted cap, big eyes, tan stem, little feet. */
function drawMushroom(g: Ctx, color: 'green' | 'red'): void {
  const p = MUSH_PALETTES[color];
  const r = (x: number, y: number, w: number, h: number, c: string): void => px(g, x * 2, y * 2, w * 2, h * 2, c);

  // ground shadow
  r(8, 28, 16, 2, 'rgba(20,14,10,0.25)');
  // feet
  r(9, 26, 5, 3, p.foot);
  r(18, 26, 5, 3, p.foot);
  r(9, 28, 5, 1, p.ink);
  r(18, 28, 5, 1, p.ink);
  // stem + outline
  r(9, 17, 14, 11, p.ink);
  r(10, 17, 12, 11, p.stem);
  r(10, 17, 3, 11, '#fff4dc');
  r(19, 18, 3, 10, p.stemShade);
  // eyes (big and cute)
  r(11, 19, 4, 5, p.ink);
  r(17, 19, 4, 5, p.ink);
  r(12, 20, 3, 4, '#ffffff');
  r(18, 20, 3, 4, '#ffffff');
  r(13, 22, 2, 2, p.ink);
  r(19, 22, 2, 2, p.ink);
  r(12, 20, 1, 1, '#ffffff');
  r(18, 20, 1, 1, '#ffffff');
  // blush
  r(10, 24, 2, 1, '#ff9aa8');
  r(20, 24, 2, 1, '#ff9aa8');
  // smile
  r(14, 25, 4, 1, p.ink);

  // cap silhouette (outline) + fill: dome rows
  const rows: [number, number, number][] = [
    [3, 12, 8],
    [4, 9, 14],
    [5, 7, 18],
    [6, 5, 22],
    [7, 4, 24],
    [8, 3, 26],
    [9, 2, 28],
    [10, 2, 28],
    [11, 2, 28],
    [12, 2, 28],
    [13, 2, 28],
    [14, 2, 28],
    [15, 1, 30],
    [16, 1, 30],
  ];
  for (const [y, x0, w] of rows) r(x0 - 1, y - 1, w + 2, 1, p.ink);
  r(1, 17, 30, 1, p.ink);
  for (const [y, x0, w] of rows) r(x0, y, w, 1, p.cap);
  // shading: left highlight rim + right dark edge + underside band
  r(3, 9, 2, 5, p.capLight);
  r(2, 12, 2, 3, p.capLight);
  r(25, 6, 3, 9, p.capDark);
  r(2, 16, 28, 1, p.capDark);
  r(2, 17, 28, 1, p.capDark);
  // spots (blocky, clipped inside the cap)
  r(8, 6, 4, 4, p.spot);
  r(18, 5, 4, 4, p.spot);
  r(5, 11, 3, 3, p.spot);
  r(14, 10, 4, 4, p.spot);
  r(23, 11, 3, 4, p.spot);
  r(10, 14, 2, 2, p.spot);
  r(20, 14, 2, 2, p.spot);
  // shine
  r(10, 6, 1, 1, '#ffffff');
}

function drawStar(g: Ctx): void {
  // 16x16 blocky 4-point sparkle (white, tinted in scene)
  const r = (x: number, y: number, w: number, h: number): void => px(g, x, y, w, h, '#ffffff');
  r(6, 0, 4, 16);
  r(0, 6, 16, 4);
  r(4, 4, 8, 8);
}

function drawPuff(g: Ctx): void {
  // 32x32 blocky cloud puff (white, tinted/faded in scene)
  oct(g, 4, 10, 24, 16, 6, '#ffffff');
  oct(g, 8, 5, 16, 10, 5, '#ffffff');
  oct(g, 0, 14, 8, 10, 4, '#ffffff');
  oct(g, 24, 14, 8, 10, 4, '#ffffff');
  px(g, 10, 22, 12, 4, '#d8d8e0');
}

function drawSwat(g: Ctx): void {
  // 96x64 angry swat arc (red + white blocks), drawn facing right; flipped for the left.
  const arc: [number, number, number, number][] = [
    [52, 6, 18, 8],
    [66, 12, 16, 8],
    [76, 22, 12, 8],
    [82, 32, 10, 8],
    [76, 42, 12, 8],
    [66, 50, 16, 8],
    [52, 56, 18, 8],
  ];
  for (const [x, y, w, h] of arc) px(g, x - 3, y - 3, w + 6, h + 6, '#24121c');
  for (const [x, y, w, h] of arc) px(g, x, y, w, h, '#ff5a4a');
  for (const [x, y, w, h] of arc) px(g, x + 2, y + Math.floor(h / 2) - 1, w - 6, 3, '#ffd9c8');
  // impact X block at the tip
  px(g, 30, 22, 8, 8, '#ffffff');
  px(g, 46, 22, 8, 8, '#ffffff');
  px(g, 38, 30, 8, 8, '#ffffff');
  px(g, 30, 38, 8, 8, '#ffffff');
  px(g, 46, 38, 8, 8, '#ffffff');
}

function drawSpark(g: Ctx): void {
  // tiny 8x8 diamond sparkle
  px(g, 3, 0, 2, 8, '#ffffff');
  px(g, 0, 3, 8, 2, '#ffffff');
  px(g, 2, 2, 4, 4, '#ffffff');
}

function drawShadow(g: Ctx): void {
  oct(g, 0, 0, 60, 22, 9, 'rgba(16,10,6,0.34)');
  oct(g, 8, 2, 44, 14, 6, 'rgba(16,10,6,0.28)');
}

function drawCue(g: Ctx): void {
  // 18x15 chevron pointing right (flipped for the left facing); white, tinted by the hero colour in scene.
  px(g, 1, 0, 5, 15, '#ffffff');
  px(g, 6, 2, 5, 11, '#ffffff');
  px(g, 11, 4, 4, 7, '#ffffff');
  px(g, 15, 6, 3, 3, '#ffffff');
}

// ---------------------------------------------------------------- weather sprites

function drawPetal(g: Ctx): void {
  px(g, 1, 0, 5, 5, '#ffffff');
  px(g, 3, 3, 5, 4, '#ffffff');
  px(g, 4, 1, 2, 2, '#ffe3ef');
}

function drawRainStreak(g: Ctx): void {
  px(g, 1, 0, 2, 10, '#ffffff');
  px(g, 2, 6, 2, 4, '#cfe8ff');
}

function drawLeaf(g: Ctx): void {
  px(g, 2, 0, 6, 3, '#ffffff');
  px(g, 0, 3, 10, 4, '#ffffff');
  px(g, 2, 7, 6, 3, '#ffffff');
  px(g, 1, 4, 8, 1, '#ffe6b0');
}

function drawSnow(g: Ctx): void {
  oct(g, 0, 0, 8, 8, 2, '#ffffff');
  px(g, 2, 2, 4, 4, '#eaf6ff');
}

function drawFlake(g: Ctx): void {
  px(g, 6, 0, 2, 14, '#ffffff');
  px(g, 0, 6, 14, 2, '#ffffff');
  px(g, 2, 2, 3, 3, '#ffffff');
  px(g, 9, 2, 3, 3, '#ffffff');
  px(g, 2, 9, 3, 3, '#ffffff');
  px(g, 9, 9, 3, 3, '#ffffff');
  px(g, 6, 6, 2, 2, '#cfe8fa');
}

function drawButterfly(g: Ctx): void {
  px(g, 6, 3, 4, 5, '#ffffff');
  px(g, 0, 1, 6, 8, '#ffffff');
  px(g, 10, 1, 6, 8, '#ffffff');
  px(g, 1, 2, 3, 3, '#fff3c8');
  px(g, 12, 2, 3, 3, '#fff3c8');
  px(g, 6, 1, 1, 6, '#fff3c8');
  px(g, 8, 1, 1, 6, '#fff3c8');
}

// ---------------------------------------------------------------- build all textures

export function buildTextures(scene: Phaser.Scene, season: SeasonId): void {
  canvasTexture(scene, TEX.bg(season), VIEW_W, VIEW_H, (g) => drawBackdrop(g, season));
  for (let v = 0; v < HOUSE_VARIANTS; v += 1) {
    canvasTexture(scene, TEX.house(season, v), HOUSE_TEX_W, HOUSE_TEX_H, (g) => drawHouse(g, season, v));
  }
  canvasTexture(scene, TEX.doorOpen, 52, 50, drawDoorOpen);
  canvasTexture(scene, TEX.doorGlow, 80, 68, drawDoorGlow);
  canvasTexture(scene, TEX.px, 8, 8, (g) => px(g, 0, 0, 8, 8, '#ffffff'));
  canvasTexture(scene, TEX.shadow, 60, 22, drawShadow);
  canvasTexture(scene, TEX.cue, 18, 15, drawCue);
  for (const id of Object.keys(HERO_ART) as PlayerId[]) {
    const spec = HERO_ART[id];
    canvasTexture(scene, TEX.hero(id), spec.widthPx, heroTexHeight(), (g) => drawMatrix(g, spec.rows, spec.palette, HERO_CELL));
  }
  canvasTexture(scene, TEX.mushroom('green'), 64, 64, (g) => drawMushroom(g, 'green'));
  canvasTexture(scene, TEX.mushroom('red'), 64, 64, (g) => drawMushroom(g, 'red'));
  canvasTexture(scene, TEX.star, 16, 16, drawStar);
  canvasTexture(scene, TEX.puff, 32, 32, drawPuff);
  canvasTexture(scene, TEX.swat, 96, 64, drawSwat);
  canvasTexture(scene, TEX.spark, 8, 8, drawSpark);
  canvasTexture(scene, TEX.weather.petal, 10, 8, drawPetal);
  canvasTexture(scene, TEX.weather.rain, 4, 10, drawRainStreak);
  canvasTexture(scene, TEX.weather.spark, 10, 10, drawStar);
  canvasTexture(scene, TEX.weather.butterfly, 16, 10, drawButterfly);
  canvasTexture(scene, TEX.weather.leaf, 12, 10, drawLeaf);
  canvasTexture(scene, TEX.weather.snow, 8, 8, drawSnow);
  canvasTexture(scene, TEX.weather.flake, 14, 14, drawFlake);
}

/** Backdrop landmarks exported for QA scripts and docs. */
export const TOWN_BACKDROP = {
  cols: 4,
  rows: 2,
  colX: COL_X,
  rowY: ROW_Y,
  plaza: PLAZA_RECT,
  boulevard: BOULEVARD,
  houseTexW: HOUSE_TEX_W,
  houseTexH: HOUSE_TEX_H,
  heroHeights: HERO_DRAW_H,
} as const;
