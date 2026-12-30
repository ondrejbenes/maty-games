import type { SeasonId } from '../../engine/types';
import { drawHeroArt } from '../platformer/hero-art';
import { CELL_H, CELL_W, COLS, GRID_ORIGIN_X, GRID_ORIGIN_Y, LOTS, LOT_H, LOT_W, PLAZA_CENTER, ROWS, VIEW_H, VIEW_W, type LotSpec } from './rules';

/** Texture keys created at runtime; nothing here is loaded from disk (except the two hero photos). */
export const TEX = {
  bg: (season: SeasonId) => `lh-bg-${season}`,
  house: (season: SeasonId, variant: number) => `lh-house-${season}-${variant % 6}`,
  cleared: 'lh-cleared',
  doorOpen: 'lh-door-open',
  doorGlow: 'lh-door-glow',
  fountain: 'lh-fountain',
  px: 'lh-px',
  shadow: 'lh-shadow',
  cue: 'lh-cue',
  peach: 'lh-hero-peach',
  daisy: 'lh-hero-daisy',
  bowser: 'lh-hero-bowser',
  waluigi: 'lh-hero-waluigi',
  sword: 'lh-sword',
  glove: 'lh-glove',
  wand: 'lh-wand',
  hammer: 'lh-hammer',
  flame: 'lh-flame',
  racket: 'lh-racket',
  slash: 'lh-slash',
  shock: 'lh-shock',
  heartPulse: 'lh-heart-pulse',
  flowerShock: 'lh-flower-shock',
  fireBurst: 'lh-fire-burst',
  fireJet: 'lh-fire-jet',
  racketWhirl: 'lh-racket-whirl',
  shiitake: 'lh-shiitake',
  red: 'lh-red',
  redRing: 'lh-red-ring',
  star: 'lh-star',
  puff: 'lh-puff',
  hit: 'lh-hit',
  weather: {
    petal: 'lh-w-petal',
    rain: 'lh-w-rain',
    spark: 'lh-w-spark',
    butterfly: 'lh-w-butterfly',
    leaf: 'lh-w-leaf',
    snow: 'lh-w-snow',
    flake: 'lh-w-flake',
  },
} as const;

type Ctx = CanvasRenderingContext2D;

const INK = '#1b140d';
export const HOUSE_TEX_W = 160;
export const HOUSE_TEX_H = 112;
export const HOUSE_VARIANTS = 6;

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

/** Deterministic PRNG so the fixed town looks the same on every load for a given season. */
function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

// ---------------------------------------------------------------- seasonal town theme

interface TownTheme {
  grass: string;
  grassDark: string;
  grassLight: string;
  lawn: string;
  lawnAlt: string;
  lawnEdge: string;
  lawnLight: string;
  road: string;
  roadDark: string;
  roadLight: string;
  roadLine: string;
  curb: string;
  hedge: string;
  hedgeDark: string;
  hedgeLight: string;
  fence: string;
  fenceDark: string;
  trunk: string;
  leaf: readonly [string, string, string];
  /** Blossom / flower colours scattered in gardens. */
  flower: readonly string[];
  plazaA: string;
  plazaB: string;
  plazaEdge: string;
  snow: boolean;
}

const THEMES: Record<SeasonId, TownTheme> = {
  spring: {
    grass: '#7fd35a', grassDark: '#6cc04c', grassLight: '#9be573',
    lawn: '#8fe06a', lawnAlt: '#82d860', lawnEdge: '#4f9a3c', lawnLight: '#b9f292',
    road: '#c9c3b6', roadDark: '#bdb6a8', roadLight: '#d6d0c2', roadLine: '#fff6dc', curb: '#8f8879',
    hedge: '#3f9a3e', hedgeDark: '#2c7a33', hedgeLight: '#73ca5c',
    fence: '#fbf3e0', fenceDark: '#b8a888', trunk: '#7a4a24', leaf: ['#2f8a34', '#49b244', '#8fe06c'],
    flower: ['#ff8fbd', '#ffffff', '#ffd6e8', '#ffb0d4'], plazaA: '#ece0c6', plazaB: '#e0d2b4', plazaEdge: '#a89a7e', snow: false,
  },
  summer: {
    grass: '#58bf46', grassDark: '#49ab3b', grassLight: '#7edb62',
    lawn: '#6fd052', lawnAlt: '#65c84a', lawnEdge: '#3a8a2e', lawnLight: '#9be874',
    road: '#cbc2ad', roadDark: '#bfb59f', roadLight: '#d9d0bc', roadLine: '#fff2c8', curb: '#938a76',
    hedge: '#2f8a3a', hedgeDark: '#226b30', hedgeLight: '#63c758',
    fence: '#fdf8ea', fenceDark: '#bdb092', trunk: '#7a4a24', leaf: ['#237a30', '#36a03c', '#6ed35c'],
    flower: ['#ffd23f', '#ff6b6b', '#ffffff', '#ff9a2e'], plazaA: '#f0e4c8', plazaB: '#e4d6b6', plazaEdge: '#ab9d80', snow: false,
  },
  autumn: {
    grass: '#c99a45', grassDark: '#b98a3a', grassLight: '#e0b75e',
    lawn: '#d6a44b', lawnAlt: '#cc9a43', lawnEdge: '#8f6a28', lawnLight: '#f0cc78',
    road: '#bfb09a', roadDark: '#b2a38c', roadLight: '#cdc0aa', roadLine: '#f7e6c4', curb: '#877763',
    hedge: '#9a7a2e', hedgeDark: '#72561f', hedgeLight: '#c7a044',
    fence: '#f4e6cc', fenceDark: '#a8906c', trunk: '#6f4522', leaf: ['#a8481c', '#d86a22', '#f2a03a'],
    flower: ['#f08a2e', '#ffd23f', '#d94a3a', '#ffb84d'], plazaA: '#e6d2b0', plazaB: '#d8c29e', plazaEdge: '#9c8564', snow: false,
  },
  winter: {
    grass: '#e8f1f8', grassDark: '#d6e4ef', grassLight: '#ffffff',
    lawn: '#f2f8fd', lawnAlt: '#e6f0f9', lawnEdge: '#b6cbdd', lawnLight: '#ffffff',
    road: '#b3bfcd', roadDark: '#a6b3c2', roadLight: '#c4d0dd', roadLine: '#f2f8ff', curb: '#8695a6',
    hedge: '#5f8a7a', hedgeDark: '#44695c', hedgeLight: '#e6f3f8',
    fence: '#ffffff', fenceDark: '#9fb6c9', trunk: '#5f4a3a', leaf: ['#3f6f6a', '#5f9288', '#e8f4fa'],
    flower: ['#ffffff', '#cfe8ff', '#e8f4fa', '#ffffff'], plazaA: '#e9eef4', plazaB: '#dbe4ee', plazaEdge: '#a6b8c9', snow: true,
  },
};

// ---------------------------------------------------------------- backdrop: roads, lawns, gardens, plaza

function drawRoad(g: Ctx, x: number, y: number, w: number, h: number, t: TownTheme): void {
  px(g, x, y, w, h, t.curb);
  px(g, x + 3, y + 3, w - 6, h - 6, t.road);
  const tile = 12;
  for (let ty = y + 4; ty < y + h - 5; ty += tile) {
    for (let tx = x + 4; tx < x + w - 5; tx += tile) {
      const tw = Math.min(tile - 2, x + w - 4 - tx);
      const th = Math.min(tile - 2, y + h - 4 - ty);
      if (tw < 2 || th < 2) continue;
      const k = Math.floor((tx - x) / tile) + Math.floor((ty - y) / tile);
      px(g, tx, ty, tw, th, k % 2 === 0 ? t.roadLight : t.roadDark);
    }
  }
}

function drawBackyard(g: Ctx, lot: LotSpec, t: TownTheme): void {
  const R = (x: number, y: number, w: number, h: number, c: string) => px(g, lot.x + x, lot.y + y, w, h, c);
  // picket fence across the top of the lot
  R(-88, -55, 176, 2, t.fenceDark);
  for (let x = -88; x <= 80; x += 10) {
    R(x, -59, 5, 8, t.fence);
    R(x + 4, -59, 1, 8, t.fenceDark);
    if (t.snow) R(x, -60, 5, 2, '#ffffff');
  }
  const veggie = (vx: number): void => {
    R(vx - 2, -58, 58, 20, '#6b4a2a');
    R(vx - 2, -58, 58, 2, '#8a6238');
    for (let i = 0; i < 4; i += 1) {
      for (let j = 0; j < 2; j += 1) {
        const cx = vx + 2 + i * 13 + (j % 2) * 2;
        const cy = -54 + j * 9;
        if (t.snow) {
          R(cx, cy, 10, 6, '#f4f9fd');
          R(cx + 1, cy + 3, 8, 2, '#c3d6e6');
        } else {
          R(cx, cy, 10, 6, '#8a5e34');
          R(cx + 2, cy - 2, 6, 5, t.leaf[1]);
          R(cx + 3, cy - 3, 3, 2, t.leaf[2]);
          if (i % 2 === 0) R(cx + 7, cy + 2, 3, 3, t.flower[(lot.number + i) % t.flower.length]!);
        }
      }
    }
  };
  const tree = (tx: number, ty: number): void => {
    R(tx - 5, ty + 4, 10, 16, t.trunk);
    R(tx - 5, ty + 4, 3, 16, '#9a6434');
    oct(g, lot.x + tx - 20, lot.y + ty - 16, 40, 30, 8, '#1f4a24');
    oct(g, lot.x + tx - 17, lot.y + ty - 13, 34, 24, 6, t.leaf[0]);
    oct(g, lot.x + tx - 14, lot.y + ty - 11, 22, 16, 5, t.leaf[1]);
    R(tx - 11, ty - 9, 8, 4, t.leaf[2]);
    R(tx + 4, ty - 6, 5, 4, t.leaf[2]);
    if (t.snow) {
      R(tx - 12, ty - 13, 24, 4, '#ffffff');
      R(tx - 6, ty - 15, 12, 3, '#ffffff');
    } else if (lot.number % 3 === 0) {
      R(tx - 8, ty - 4, 4, 4, t.flower[0]);
      R(tx + 3, ty + 1, 4, 4, t.flower[1]);
    }
  };
  const shed = (sx: number, sy: number, roof: string): void => {
    R(sx - 2, sy - 2, 38, 24, '#2a1c12');
    R(sx, sy, 34, 20, '#c9995a');
    R(sx, sy + 5, 34, 2, '#a87a40');
    R(sx, sy + 11, 34, 2, '#a87a40');
    R(sx + 12, sy + 8, 10, 12, '#6b4a2a');
    R(sx + 15, sy + 12, 4, 4, '#ffd23f');
    R(sx - 4, sy - 8, 42, 8, '#2a1c12');
    R(sx - 2, sy - 6, 38, 4, roof);
    R(sx - 2, sy - 6, 38, 2, '#ffffff55');
    if (t.snow) {
      R(sx - 4, sy - 9, 42, 4, '#ffffff');
      R(sx, sy + 17, 34, 3, '#f4f9fd');
    }
  };
  if (lot.number % 2 === 0) {
    tree(-74, -46);
    veggie(-16);
    // little bush on the right
    oct(g, lot.x + 60, lot.y - 56, 26, 18, 5, '#1f4a24');
    oct(g, lot.x + 62, lot.y - 54, 22, 14, 4, t.leaf[1]);
    R(66, -50, 7, 4, t.leaf[2]);
    if (t.snow) R(62, -56, 22, 4, '#ffffff');
  } else {
    shed(-86, -52, ['#c0392b', '#2f6fb5', '#8a5cc9'][lot.number % 3]!);
    veggie(-26);
    tree(72, -46);
  }
}

function drawFrontGarden(g: Ctx, lot: LotSpec, t: TownTheme, rnd: () => number): void {
  const R = (x: number, y: number, w: number, h: number, c: string) => px(g, lot.x + x, lot.y + y, w, h, c);
  // stepping-stone path from the door to the lane
  R(-14, 40, 28, 21, '#8a7a5e');
  R(-12, 41, 24, 20, '#d9cdb2');
  for (let i = 0; i < 4; i += 1) {
    R(-10, 42 + i * 5, 20, 4, i % 2 === 0 ? '#e9dfc8' : '#c9bb9c');
  }
  // low fence stubs at the lot's bottom corners
  for (const side of [-1, 1]) {
    const fx = side < 0 ? -88 : 62;
    R(fx, 56, 26, 2, t.fenceDark);
    for (let i = 0; i < 3; i += 1) R(fx + i * 10, 53, 5, 8, t.fence);
    if (t.snow) R(fx, 52, 26, 2, '#ffffff');
  }
  // flower beds either side of the path
  for (const side of [-1, 1]) {
    const bx = side < 0 ? -64 : 20;
    R(bx, 45, 44, 14, t.snow ? '#dbe8f3' : '#5a8a3a');
    R(bx, 45, 44, 2, t.snow ? '#ffffff' : '#7ab04c');
    for (let i = 0; i < 5; i += 1) {
      const fx = bx + 5 + i * 8 + Math.floor(rnd() * 3);
      const fy = 47 + Math.floor(rnd() * 6);
      if (t.snow) {
        R(bx + 3 + i * 8, 44 + (i % 2) * 2, 6, 4, '#ffffff');
        R(bx + 4 + i * 8, 49 + (i % 3) * 2, 4, 3, '#e6f0f9');
      } else {
        R(fx, fy + 3, 2, 4, '#3f8a3a');
        R(fx - 1, fy, 4, 4, t.flower[(i + lot.number + (side > 0 ? 2 : 0)) % t.flower.length]!);
      }
    }
  }
  // mailbox with a flag
  R(34, 46, 4, 11, '#7a5a38');
  R(30, 40, 13, 8, '#2a1c12');
  R(31, 41, 11, 6, '#e04a3a');
  R(31, 41, 11, 2, '#ff7a6a');
  R(43, 42, 3, 5, '#ffd23f');
  if (t.snow) R(30, 39, 13, 2, '#ffffff');
}

function drawPlazaGround(g: Ctx, t: TownTheme): void {
  const cx = PLAZA_CENTER.x;
  const cy = PLAZA_CENTER.y;
  oct(g, cx - 98, cy - 65, 196, 130, 12, t.plazaEdge);
  oct(g, cx - 94, cy - 61, 188, 122, 9, t.plazaA);
  const tile = 12;
  for (let ty = cy - 54; ty < cy + 56; ty += tile) {
    for (let tx = cx - 86; tx < cx + 86; tx += tile) {
      if (Math.abs(tx + 5 - cx) > 84 - Math.abs(ty + 5 - cy) * 0.14) continue;
      const k = Math.floor((tx - (cx - 86)) / tile) + Math.floor((ty - (cy - 54)) / tile);
      px(g, tx, ty, tile - 2, tile - 2, k % 2 === 0 ? t.plazaA : t.plazaB);
    }
  }
  // flower ring around the fountain base
  for (let i = 0; i < 10; i += 1) {
    const fx = cx - 54 + i * 12;
    const fy = cy - 6 + (i % 2) * 3;
    px(g, fx, fy, 5, 4, t.snow ? '#ffffff' : t.flower[i % t.flower.length]!);
  }
  // benches left and right
  for (const side of [-1, 1]) {
    const bx = cx + side * 70;
    px(g, bx - 18, cy + 4, 36, 8, '#2a1c12');
    px(g, bx - 16, cy + 5, 32, 5, '#c98a4a');
    px(g, bx - 16, cy + 5, 32, 2, '#e6aa68');
    px(g, bx - 15, cy + 12, 4, 6, '#5a3a22');
    px(g, bx + 11, cy + 12, 4, 6, '#5a3a22');
    if (t.snow) px(g, bx - 16, cy + 4, 32, 2, '#ffffff');
    // potted round bush
    const px0 = cx + side * 78;
    const py0 = cy - 34;
    px(g, px0 - 8, py0 + 10, 16, 12, '#2a1c12');
    px(g, px0 - 6, py0 + 11, 12, 9, '#b5653f');
    oct(g, px0 - 13, py0 - 8, 26, 22, 6, '#1f4a24');
    oct(g, px0 - 11, py0 - 6, 22, 18, 5, t.leaf[0]);
    px(g, px0 - 8, py0 - 4, 8, 4, t.leaf[2]);
    if (t.snow) px(g, px0 - 9, py0 - 9, 18, 4, '#ffffff');
  }
}

function drawFountain(g: Ctx): void {
  oct(g, 10, 46, 84, 24, 8, 'rgba(20, 24, 14, 0.25)');
  // lower basin
  oct(g, 4, 24, 96, 42, 12, '#3f3a33');
  oct(g, 6, 26, 92, 38, 11, '#d9d2c2');
  oct(g, 8, 27, 88, 32, 9, '#c4baa8');
  oct(g, 14, 31, 76, 26, 8, '#2f8fc4');
  oct(g, 16, 33, 72, 22, 7, '#5fc7f0');
  px(g, 26, 40, 14, 3, '#bfeaff');
  px(g, 60, 47, 12, 3, '#bfeaff');
  px(g, 46, 35, 8, 2, '#ffffff');
  px(g, 36, 50, 6, 2, '#bfeaff');
  // pedestal + upper bowl
  px(g, 44, 15, 16, 24, '#3f3a33');
  px(g, 46, 15, 12, 22, '#d9d2c2');
  px(g, 46, 15, 4, 22, '#fff3d6');
  oct(g, 28, 8, 48, 13, 5, '#3f3a33');
  oct(g, 30, 9, 44, 11, 4, '#e9e2d2');
  px(g, 34, 11, 14, 3, '#5fc7f0');
  px(g, 54, 12, 12, 3, '#5fc7f0');
  // spout + falling streams
  px(g, 46, 2, 12, 8, '#3f3a33');
  px(g, 48, 2, 8, 6, '#bfeaff');
  px(g, 50, 0, 4, 4, '#ffffff');
  px(g, 24, 18, 4, 18, 'rgba(191, 234, 255, 0.85)');
  px(g, 76, 18, 4, 18, 'rgba(191, 234, 255, 0.85)');
  px(g, 50, 22, 4, 12, 'rgba(191, 234, 255, 0.85)');
}

function drawBorderHedge(g: Ctx, t: TownTheme): void {
  px(g, 0, 0, VIEW_W, 10, t.hedgeDark);
  px(g, 0, VIEW_H - 10, VIEW_W, 10, t.hedgeDark);
  px(g, 0, 0, 10, VIEW_H, t.hedgeDark);
  px(g, VIEW_W - 10, 0, 10, VIEW_H, t.hedgeDark);
  const bump = (x: number, y: number, horizontal: boolean): void => {
    if (horizontal) {
      px(g, x, y, 12, 7, t.hedge);
      px(g, x + 2, y, 7, 3, t.hedgeLight);
    } else {
      px(g, x, y, 7, 12, t.hedge);
      px(g, x, y + 2, 3, 7, t.hedgeLight);
    }
  };
  for (let x = 2; x < VIEW_W - 12; x += 18) {
    bump(x, 1, true);
    bump(x + 4, VIEW_H - 9, true);
  }
  for (let y = 12; y < VIEW_H - 14; y += 18) {
    bump(1, y, false);
    bump(VIEW_W - 9, y + 3, false);
  }
}

function drawSeasonRoadDressing(g: Ctx, season: SeasonId, rnd: () => number): void {
  const W = VIEW_W;
  if (season === 'winter') {
    for (let i = 0; i < 90; i += 1) {
      const x = 16 + Math.floor(rnd() * (W - 40));
      const y = 16 + Math.floor(rnd() * (VIEW_H - 40));
      px(g, x, y, 10 + Math.floor(rnd() * 8), 4, 'rgba(255,255,255,0.55)');
    }
  } else if (season === 'autumn') {
    for (let i = 0; i < 80; i += 1) {
      const x = 16 + Math.floor(rnd() * (W - 40));
      const y = 16 + Math.floor(rnd() * (VIEW_H - 40));
      px(g, x, y, 8, 4, ['#e07a2a', '#c95a22', '#f0a83a', '#a8481c'][i % 4]!);
      px(g, x + 2, y - 2, 4, 3, ['#f2b04a', '#e08a3a'][i % 2]!);
    }
  } else if (season === 'spring') {
    for (let i = 0; i < 110; i += 1) {
      const x = 16 + Math.floor(rnd() * (W - 30));
      const y = 16 + Math.floor(rnd() * (VIEW_H - 30));
      px(g, x, y, 4 + Math.floor(rnd() * 3) * 2, 3, i % 3 === 0 ? '#ffffff' : '#ffb6d3');
    }
  } else {
    for (let i = 0; i < 60; i += 1) {
      const x = 16 + Math.floor(rnd() * (W - 30));
      const y = 16 + Math.floor(rnd() * (VIEW_H - 30));
      px(g, x, y, 10, 3, 'rgba(255, 250, 200, 0.28)');
    }
  }
}

function drawBackdrop(g: Ctx, season: SeasonId): void {
  const t = THEMES[season];
  const rnd = seeded(0x51a7 + ['spring', 'summer', 'autumn', 'winter'].indexOf(season) * 977);
  px(g, 0, 0, VIEW_W, VIEW_H, t.grass);
  // blocky grass tufts / patches
  for (let i = 0; i < 380; i += 1) {
    const x = Math.floor(rnd() * VIEW_W);
    const y = Math.floor(rnd() * VIEW_H);
    const w = 8 + Math.floor(rnd() * 4) * 4;
    const h = 4 + Math.floor(rnd() * 2) * 4;
    px(g, x, y, w, h, rnd() < 0.5 ? t.grassDark : t.grassLight);
  }
  // ring road + connecting lanes
  const ring = 28;
  drawRoad(g, 12, 12, VIEW_W - 24, ring, t);
  drawRoad(g, 12, VIEW_H - 12 - ring, VIEW_W - 24, ring, t);
  drawRoad(g, 12, 12, ring, VIEW_H - 24, t);
  drawRoad(g, VIEW_W - 12 - ring, 12, ring, VIEW_H - 24, t);
  for (let c = 1; c < COLS; c += 1) drawRoad(g, GRID_ORIGIN_X + c * CELL_W - 24, 12, 48, VIEW_H - 24, t);
  for (let r = 1; r < ROWS; r += 1) drawRoad(g, 12, GRID_ORIGIN_Y + r * CELL_H - 18, VIEW_W - 24, 36, t);
  // dashed centre lines
  for (let c = 1; c < COLS; c += 1) {
    const x = GRID_ORIGIN_X + c * CELL_W - 2;
    for (let y = 50; y < VIEW_H - 58; y += 24) px(g, x, y, 4, 12, t.roadLine);
  }
  for (let r = 1; r < ROWS; r += 1) {
    const y = GRID_ORIGIN_Y + r * CELL_H - 2;
    for (let x = 50; x < VIEW_W - 58; x += 24) px(g, x, y, 12, 4, t.roadLine);
  }
  // lots: lawns, backyards, front gardens, plaza paving
  for (const lot of LOTS) {
    if (lot.kind === 'plaza') {
      drawPlazaGround(g, t);
      continue;
    }
    const x = lot.x - LOT_W / 2;
    const y = lot.y - LOT_H / 2;
    oct(g, x - 3, y - 3, LOT_W + 6, LOT_H + 6, 10, t.lawnEdge);
    oct(g, x, y, LOT_W, LOT_H, 8, t.lawn);
    for (let i = 0; i < 5; i += 1) px(g, x + 7, y + 9 + i * 22, LOT_W - 14, 10, i % 2 === 0 ? t.lawnAlt : t.lawn);
    px(g, x + 10, y + 3, LOT_W - 20, 2, t.lawnLight);
    drawBackyard(g, lot, t);
    drawFrontGarden(g, lot, t, rnd);
  }
  drawSeasonRoadDressing(g, season, rnd);
  drawBorderHedge(g, t);
}

// ---------------------------------------------------------------- houses

interface HousePalette {
  roof: string;
  roofDark: string;
  roofLight: string;
  wall: string;
  wallDark: string;
  wallLight: string;
  door: string;
  doorDark: string;
  doorLight: string;
  chimney: string;
  chimneyDark: string;
}

export const HOUSE_PALETTES: readonly HousePalette[] = [
  { roof: '#c0392b', roofDark: '#8e2a20', roofLight: '#e26a55', wall: '#f2e0b8', wallDark: '#d6bf8e', wallLight: '#fff3d6', door: '#2f6fb5', doorDark: '#1f4f8a', doorLight: '#5b9be0', chimney: '#a85a3a', chimneyDark: '#7d3f28' },
  { roof: '#2f6fb5', roofDark: '#1f4f8a', roofLight: '#5b9be0', wall: '#f4e8d0', wallDark: '#d9c7a4', wallLight: '#fff8ea', door: '#c0392b', doorDark: '#8e2a20', doorLight: '#e26a55', chimney: '#8a8a94', chimneyDark: '#63636c' },
  { roof: '#3f9a4a', roofDark: '#2a7536', roofLight: '#6cc456', wall: '#f6d9b0', wallDark: '#dbb888', wallLight: '#fff0d6', door: '#e0a020', doorDark: '#a87010', doorLight: '#ffd23f', chimney: '#a85a3a', chimneyDark: '#7d3f28' },
  { roof: '#8a5cc9', roofDark: '#64409c', roofLight: '#ac86e6', wall: '#d9e9f4', wallDark: '#b5cbdc', wallLight: '#f2faff', door: '#e08a2e', doorDark: '#a85f18', doorLight: '#f5ae56', chimney: '#7a7a8a', chimneyDark: '#565666' },
  { roof: '#e08a2e', roofDark: '#b2651c', roofLight: '#f5ae56', wall: '#e9dcc6', wallDark: '#cbbba0', wallLight: '#fbf3e4', door: '#2f8a5a', doorDark: '#1f6440', doorLight: '#5fbf8a', chimney: '#9a5a3a', chimneyDark: '#713f28' },
  { roof: '#3d4f66', roofDark: '#2a3848', roofLight: '#5f7591', wall: '#f0c9a0', wallDark: '#d2a67c', wallLight: '#ffe2c0', door: '#b03a48', doorDark: '#7d2632', doorLight: '#e06a78', chimney: '#a85a3a', chimneyDark: '#7d3f28' },
];

/** Roof bands from ridge to eaves: [top y, half width] relative to the lot centre. */
const ROOF_BANDS: readonly [number, number][] = [
  [-44, 40],
  [-38, 46],
  [-32, 52],
  [-26, 56],
  [-20, 60],
  [-14, 64],
  [-8, 68],
];

function drawHouse(g: Ctx, season: SeasonId, variant: number): void {
  const pal = HOUSE_PALETTES[((variant % HOUSE_PALETTES.length) + HOUSE_PALETTES.length) % HOUSE_PALETTES.length]!;
  const ox = HOUSE_TEX_W / 2;
  const oy = HOUSE_TEX_H / 2;
  const R = (x: number, y: number, w: number, h: number, c: string) => px(g, ox + x, oy + y, w, h, c);

  // ground shadow
  R(-68, 32, 140, 12, 'rgba(18, 22, 12, 0.26)');
  R(-62, 40, 126, 8, 'rgba(18, 22, 12, 0.18)');

  // ---- walls (rel y -6..38)
  R(-60, -6, 120, 46, INK);
  R(-57, -3, 114, 40, pal.wall);
  for (let y = 5; y < 34; y += 8) R(-56, y, 112, 2, pal.wallDark);
  R(-57, -3, 6, 40, pal.wallLight);
  R(51, -3, 6, 40, pal.wallDark);
  R(-57, -3, 114, 4, pal.wallLight);
  R(-57, 33, 114, 4, pal.wallDark);
  // brick joints
  for (let y = 8; y < 34; y += 8) {
    for (let x = -50 + ((y / 8) % 2) * 8; x < 48; x += 16) R(x, y, 2, 6, 'rgba(0,0,0,0.10)');
  }

  // ---- door (rel x -11..11, y 12..36) with small porch roof
  R(-15, 10, 30, 30, INK);
  R(-12, 12, 24, 26, pal.door);
  R(-10, 14, 20, 2, pal.doorLight);
  R(-10, 20, 20, 2, pal.doorDark);
  R(-10, 30, 20, 2, pal.doorDark);
  R(5, 24, 4, 4, '#ffd23f');
  R(-18, 6, 36, 7, INK);
  R(-16, 7, 32, 4, pal.roofLight);
  // step
  R(-17, 38, 34, 5, '#d9d2c2');
  R(-17, 41, 34, 2, '#a39a86');

  // ---- roof (stepped trapezoid, ink between bands reads as shingle rows)
  ROOF_BANDS.forEach(([y, half], i) => {
    R(-half - 3, y, half * 2 + 6, 7, INK);
    R(-half, y + 2, half * 2, 4, i % 2 === 0 ? pal.roof : pal.roofDark);
    R(-half + 2, y + 2, Math.round(half * 0.7), 2, pal.roofLight);
    // shingle notches
    for (let nx = -half + 12 + (i % 2) * 8; nx < half - 8; nx += 18) R(nx, y + 2, 3, 4, pal.roofDark);
  });
  // ridge cap
  R(-44, -49, 88, 9, INK);
  R(-42, -47, 84, 4, pal.roofLight);
  R(-42, -43, 84, 2, pal.roofDark);
  // eaves shadow line
  R(-72, -3, 144, 3, '#00000066');

  // ---- chimney
  R(24, -47, 20, 30, INK);
  R(26, -45, 16, 26, pal.chimney);
  for (let y = -41; y < -22; y += 7) R(26, y, 16, 2, pal.chimneyDark);
  R(22, -50, 24, 7, INK);
  R(24, -48, 20, 4, pal.chimneyDark);
  R(24, -48, 20, 1, 'rgba(255,255,255,0.35)');

  // ---- windows
  for (const wx of [-48, 24]) {
    R(wx, 4, 24, 22, INK);
    R(wx + 2, 6, 20, 18, '#fff3d6');
    const glass = season === 'winter' ? '#ffd76a' : '#8fd4ff';
    R(wx + 4, 8, 16, 14, glass);
    R(wx + 5, 9, 5, 4, season === 'winter' ? '#fff3b0' : '#d6f1ff');
    R(wx + 11, 8, 2, 14, '#fff3d6');
    R(wx + 4, 14, 16, 2, '#fff3d6');
    // window box in spring/summer
    if (season === 'spring' || season === 'summer') {
      R(wx + 1, 27, 22, 5, INK);
      R(wx + 2, 27, 20, 3, '#4a9a3a');
      const fx = season === 'spring' ? ['#ff8fbd', '#ffffff', '#ffb0d4', '#ff8fbd'] : ['#ffd23f', '#ff6b6b', '#ffd23f', '#ffffff'];
      for (let i = 0; i < 4; i += 1) R(wx + 3 + i * 5, 25, 4, 4, fx[i]!);
    }
  }
  if (season === 'winter') {
    // icicles under the eaves
    for (let i = 0; i < 12; i += 1) {
      const ix = -66 + i * 12 + (i % 2) * 3;
      R(ix, -1, 4, 5, '#e6f4ff');
      R(ix + 1, 4, 2, 3, '#c3e0f5');
    }
  }
  if (season === 'winter') {
    // snow blanket on roof bands + ridge + chimney
    R(-42, -48, 84, 4, '#ffffff');
    R(-38, -49, 34, 2, '#e6f2fb');
    // Solid blocky snow cap over the whole upper half of the roof, with a broken snow line on band 3.
    R(-44, -46, 88, 4, '#ffffff');
    R(-38, -48, 40, 2, '#e6f2fb');
    ROOF_BANDS.forEach(([y, half], i) => {
      if (i <= 2) {
        R(-half - 3, y, half * 2 + 6, 8, '#ffffff');
        R(-half + 2, y + 4, Math.round(half * 1.5), 2, '#d6e8f6');
        R(half - 10, y + 1, 10, 2, '#eef7fe');
      }
    });
    R(-59, -26, 26, 6, '#ffffff');
    R(-59, -21, 18, 2, '#d6e8f6');
    R(-14, -26, 14, 4, '#eef7fe');
    R(34, -26, 25, 6, '#ffffff');
    R(40, -21, 17, 2, '#d6e8f6');
    R(21, -51, 26, 4, '#ffffff');
    R(30, 33, 12, 4, '#ffffff');
    // snow on window sills
    R(-49, 3, 26, 2, '#ffffff');
    R(23, 3, 26, 2, '#ffffff');
  } else if (season === 'spring') {
    // vines + blossoms climbing the corners and roof edges
    const blossoms = ['#ff8fbd', '#ffffff', '#ffb6d3', '#ff6fae'];
    for (let i = 0; i < 9; i += 1) {
      const by = 8 + i * 5;
      R(-70 + (i % 2) * 5, by, 5, 5, blossoms[i % blossoms.length]!);
      R(64 - (i % 2) * 5, by, 5, 5, blossoms[(i + 2) % blossoms.length]!);
      if (i % 3 === 0) R(-67 + (i % 2) * 6, by + 3, 3, 4, '#4a9a3a');
    }
    for (let i = 0; i < 6; i += 1) {
      R(-50 + i * 18, -14 - (i % 2) * 6, 6, 5, blossoms[(i + 1) % blossoms.length]!);
      R(-49 + i * 18, -10 - (i % 2) * 6, 4, 2, '#4a9a3a');
    }
    R(-12, 12, 5, 5, '#ff8fbd');
    R(7, 12, 5, 5, '#ffffff');
  } else if (season === 'summer') {
    // leafy ivy at the corners + a bright sun patch on the ridge
    R(-70, 26, 12, 12, '#2f8a34');
    R(-68, 24, 8, 6, '#6cc456');
    R(58, 26, 12, 12, '#2f8a34');
    R(60, 24, 8, 6, '#6cc456');
    R(-38, -47, 20, 2, '#fff3b0');
  } else {
    // autumn: fallen leaves on the roof and by the step
    const leaves = ['#f08a2e', '#d94a3a', '#ffd23f', '#f2a03a'];
    const spots: [number, number][] = [[-52, -18], [-20, -30], [12, -22], [40, -14], [-34, -6], [52, -34], [-60, 30], [20, 34], [58, 32], [-46, 38]];
    spots.forEach(([x, y], i) => {
      R(x, y, 6, 5, leaves[i % leaves.length]!);
      R(x + 2, y - 2, 4, 3, leaves[(i + 1) % leaves.length]!);
    });
    // pumpkin by the door
    R(17, 29, 10, 9, '#2a1608');
    R(18, 30, 8, 7, '#f08a2e');
    R(20, 31, 4, 2, '#ffb84d');
    R(21, 28, 2, 3, '#3f8a3a');
  }
}

function drawClearedOverlay(g: Ctx): void {
  const ox = HOUSE_TEX_W / 2;
  const oy = HOUSE_TEX_H / 2;
  const R = (x: number, y: number, w: number, h: number, c: string) => px(g, ox + x, oy + y, w, h, c);
  // darken the whole house
  R(-74, -50, 148, 96, 'rgba(16, 14, 24, 0.46)');
  // boarded door
  R(-14, 15, 28, 7, '#2a1c12');
  R(-12, 16, 24, 5, '#b07a3a');
  R(-14, 26, 28, 7, '#2a1c12');
  R(-12, 27, 24, 5, '#c98f4a');
  R(-11, 18, 3, 3, '#5a3a22');
  R(8, 29, 3, 3, '#5a3a22');
  // crossed planks over the windows
  for (const wx of [-48, 24]) {
    R(wx - 1, 10, 26, 7, '#2a1c12');
    R(wx + 1, 11, 22, 5, '#b07a3a');
    R(wx - 1, 23, 26, 6, '#2a1c12');
    R(wx + 1, 24, 22, 4, '#c98f4a');
  }
  // cobwebs in the roof corners
  R(-66, -6, 10, 2, 'rgba(240, 248, 255, 0.75)');
  R(56, -6, 10, 2, 'rgba(240, 248, 255, 0.75)');
  R(-62, -4, 2, 8, 'rgba(240, 248, 255, 0.75)');
  R(60, -4, 2, 8, 'rgba(240, 248, 255, 0.75)');
  R(-60, 0, 8, 1, 'rgba(240, 248, 255, 0.6)');
  R(52, 0, 8, 1, 'rgba(240, 248, 255, 0.6)');
}

/** Open doorway shown during the doors-open beat (warm light spilling out). */
function drawDoorOpen(g: Ctx): void {
  px(g, 0, 0, 26, 30, INK);
  px(g, 2, 2, 22, 26, '#2a1a10');
  px(g, 4, 4, 18, 22, '#4a2c14');
  px(g, 6, 6, 14, 18, '#6b3f1c');
  px(g, 8, 8, 10, 14, '#ffd76a');
  px(g, 10, 10, 6, 10, '#fff3b6');
  px(g, 2, 24, 22, 4, '#ffe066');
}

function drawDoorGlow(g: Ctx): void {
  oct(g, 0, 0, 72, 56, 14, 'rgba(255, 224, 102, 0.16)');
  oct(g, 8, 6, 56, 44, 10, 'rgba(255, 224, 102, 0.28)');
  oct(g, 18, 14, 36, 28, 8, 'rgba(255, 240, 150, 0.42)');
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
  for (let a = -1.3; a <= 1.3; a += 0.085) {
    px(g, cx + Math.cos(a) * 54 - 7, cy + Math.sin(a) * 54 - 7, 14, 14, 'rgba(120, 224, 255, 0.92)');
  }
  for (let a = -1.15; a <= 1.15; a += 0.08) {
    px(g, cx + Math.cos(a) * 46 - 5, cy + Math.sin(a) * 46 - 5, 11, 11, 'rgba(255, 255, 255, 0.95)');
  }
  for (let a = -0.9; a <= 0.9; a += 0.22) {
    px(g, cx + Math.cos(a) * 34 - 4, cy + Math.sin(a) * 34 - 4, 8, 8, 'rgba(190, 244, 255, 0.85)');
  }
}

function drawGlove(g: Ctx): void {
  const K = '#0c1a45';
  const B = '#3474ee';
  const L = '#5b9bff';
  const H = '#a9d2ff';
  const D = '#2456c4';
  const Dd = '#1c3f9e';
  const Y = '#ffd23f';
  px(g, 8, 4, 12, 22, K);
  px(g, 21, 2, 12, 24, K);
  px(g, 34, 4, 12, 22, K);
  px(g, 47, 8, 11, 20, K);
  px(g, 8, 16, 50, 30, K);
  px(g, 3, 20, 10, 18, K);
  px(g, 9, 42, 52, 10, K);
  px(g, 12, 44, 44, 24, K);
  px(g, 11, 7, 6, 18, L);
  px(g, 24, 5, 6, 20, B);
  px(g, 37, 7, 6, 18, B);
  px(g, 50, 11, 5, 16, D);
  px(g, 11, 19, 41, 14, B);
  px(g, 11, 19, 20, 5, L);
  px(g, 46, 19, 6, 24, D);
  px(g, 11, 33, 41, 9, D);
  px(g, 11, 39, 38, 4, Dd);
  px(g, 6, 23, 5, 12, L);
  px(g, 6, 31, 5, 4, D);
  px(g, 13, 8, 3, 3, H);
  px(g, 26, 6, 3, 3, H);
  px(g, 39, 8, 3, 3, H);
  px(g, 52, 12, 3, 3, H);
  px(g, 31, 19, 12, 20, '#8a5a00');
  px(g, 25, 25, 24, 8, '#8a5a00');
  px(g, 33, 21, 8, 16, Y);
  px(g, 27, 27, 20, 4, Y);
  px(g, 34, 21, 3, 3, '#fff3b0');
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
    px(g, cx + Math.cos(a) * 58 - 8, cy + Math.sin(a) * 58 - 8, 16, 16, 'rgba(96, 186, 255, 0.95)');
    px(g, cx + Math.cos(a + 0.075) * 44 - 8, cy + Math.sin(a + 0.075) * 44 - 8, 16, 16, 'rgba(255, 255, 255, 0.95)');
    if (Math.floor(a / 0.15) % 2 === 0) {
      px(g, cx + Math.cos(a + 0.04) * 68 - 5, cy + Math.sin(a + 0.04) * 68 - 5, 10, 10, 'rgba(180, 232, 255, 0.85)');
    }
  }
}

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

function drawHammer(g: Ctx): void {
  const DK = '#2a1608';
  const GOLD = '#ffb52e';
  const GOLD_HI = '#ffe08a';
  const GOLD_LO = '#d98a1e';
  const GOLD_DK = '#a86412';
  px(g, 38, 26, 20, 54, DK);
  px(g, 41, 28, 14, 50, '#3fae4a');
  px(g, 43, 28, 5, 50, '#7fe06c');
  px(g, 51, 28, 4, 50, '#237a33');
  for (const y of [44, 58, 70]) px(g, 41, y, 14, 3, '#237a33');
  px(g, 12, 2, 72, 44, DK);
  px(g, 8, 6, 80, 36, DK);
  px(g, 13, 5, 70, 38, GOLD_DK);
  px(g, 11, 9, 74, 30, GOLD_DK);
  px(g, 14, 6, 68, 10, GOLD_HI);
  px(g, 14, 16, 68, 18, GOLD);
  px(g, 14, 34, 68, 8, GOLD_LO);
  px(g, 14, 40, 68, 3, GOLD_DK);
  px(g, 16, 7, 30, 4, '#fff3b0');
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
  px(g, 42, 16, 16, 16, '#8a5208');
  px(g, 44, 18, 12, 12, '#ffd23f');
  px(g, 46, 19, 5, 4, '#fff3b0');
  px(g, 44, 26, 12, 3, '#d98a1e');
  px(g, 56, 50, 14, 8, DK);
  px(g, 58, 52, 10, 4, '#5cc94b');
  px(g, 30, 58, 10, 7, DK);
  px(g, 32, 60, 6, 3, '#3fae4a');
}

/** Bowser's held Fire Flower (40x48): green stem, orange petals, yellow-white flame core. */
function drawFlame(g: Ctx): void {
  const R = (x: number, y: number, w: number, h: number, c: string) => px(g, x * 4, y * 4, w * 4, h * 4, c);
  const K = '#2a1608';
  const G1 = '#2f9a3a';
  const G2 = '#66d45a';
  const O1 = '#ff7a1e';
  const O2 = '#ffb52e';
  const Yl = '#ffe066';
  const Wh = '#fff7c8';
  const Rd = '#d9341e';
  R(4, 7, 2, 5, K);
  R(4, 7, 2, 5, G1);
  R(4, 7, 1, 4, G2);
  R(2, 8, 2, 2, K);
  R(2, 8, 2, 1, G2);
  R(6, 9, 2, 2, K);
  R(6, 9, 2, 1, G1);
  R(1, 2, 8, 6, K);
  R(2, 1, 6, 1, O2);
  R(1, 2, 8, 5, O1);
  R(1, 2, 3, 2, O2);
  R(6, 2, 3, 2, O2);
  R(2, 2, 2, 1, Rd);
  R(6, 2, 2, 1, O1);
  R(3, 3, 4, 4, K);
  R(4, 3, 3, 4, Yl);
  R(4, 3, 2, 1, Wh);
  R(5, 4, 1, 2, Wh);
  R(4, 6, 2, 1, O2);
  R(4, 9, 2, 2, K);
  R(4, 9, 2, 1, O2);
}

/** Waluigi's held racket (64x64): purple frame, yellow strings, handle bottom-left, head top-right. */
function drawRacket(g: Ctx): void {
  const R = (x: number, y: number, w: number, h: number, c: string) => px(g, x * 4, y * 4, w * 4, h * 4, c);
  const K = '#1b140d';
  const P = '#6b3fb5';
  const Pl = '#9a6fe0';
  const Pd = '#4a2a86';
  const Yl = '#ffd23f';
  const Yw = '#fff3a8';
  R(1, 12, 2, 4, K);
  R(1, 12, 2, 3, P);
  R(1, 12, 1, 3, Pl);
  R(2, 10, 3, 3, K);
  R(2, 10, 3, 2, P);
  R(2, 10, 2, 1, Pl);
  R(4, 8, 3, 3, K);
  R(4, 8, 3, 2, P);
  R(4, 8, 2, 1, Pl);
  R(6, 7, 3, 2, K);
  R(6, 7, 2, 2, P);
  R(0, 14, 3, 2, K);
  R(1, 14, 2, 1, Yl);
  R(7, 0, 6, 1, K);
  R(5, 1, 10, 1, K);
  R(4, 2, 12, 1, K);
  R(3, 3, 14, 4, K);
  R(4, 7, 12, 1, K);
  R(5, 8, 10, 1, K);
  R(7, 9, 6, 1, K);
  R(7, 1, 6, 1, P);
  R(5, 2, 10, 1, P);
  R(4, 3, 12, 4, P);
  R(5, 7, 10, 1, P);
  R(7, 8, 6, 1, P);
  R(6, 2, 6, 1, Pl);
  R(4, 3, 2, 4, Pl);
  R(12, 3, 2, 4, Pd);
  R(6, 8, 6, 1, Pd);
  R(6, 3, 8, 4, K);
  R(7, 4, 6, 3, '#2a1c3a');
  for (const sx of [8, 10, 12]) R(sx, 4, 1, 3, Yl);
  R(7, 5, 6, 1, Yl);
  R(9, 4, 1, 1, Yw);
}

/** Bowser's Fire Burst: radial flame pulse ring (200x200, outer radius ~98 px). */
function drawFireBurst(g: Ctx): void {
  const R = (x: number, y: number, w: number, h: number, c: string) => px(g, x * 4, y * 4, w * 4, h * 4, c);
  const cx = 25;
  const cy = 25;
  const Rd = '#d9341e';
  const Fr = '#ff5a26';
  const O = '#ff8a2a';
  const Yl = '#ffd23f';
  const Wh = '#fff7c8';
  for (let i = 0; i < 28; i += 1) {
    const a = (i / 28) * Math.PI * 2;
    const blocks: [number, number, string][] = [
      [22.5, 2, Fr],
      [20.5, 2, O],
      [18.5, 1, Yl],
    ];
    for (const [rad, sz, c] of blocks) {
      if (i % 2 === 1 && rad < 22) continue;
      R(Math.round(cx + Math.cos(a) * rad - sz / 2), Math.round(cy + Math.sin(a) * rad - sz / 2), sz, sz, c);
    }
  }
  for (let i = 0; i < 8; i += 1) {
    const a = (i / 8) * Math.PI * 2 + 0.2;
    const tongue: [number, number, string][] = [
      [23.5, 3, Rd],
      [23.5, 2, Fr],
      [24.5, 2, O],
    ];
    for (const [rad, sz, c] of tongue) {
      R(Math.round(cx + Math.cos(a) * rad - sz / 2), Math.round(cy + Math.sin(a) * rad - sz / 2), sz, sz, c);
    }
    R(Math.round(cx + Math.cos(a) * 24 - 1), Math.round(cy + Math.sin(a) * 24 - 1), 2, 2, Yl);
  }
  for (let i = 0; i < 16; i += 1) {
    const a = (i / 16) * Math.PI * 2;
    R(Math.round(cx + Math.cos(a) * 13 - 1), Math.round(cy + Math.sin(a) * 13 - 1), 2, 2, i % 2 === 0 ? Yl : O);
  }
  for (let i = 0; i < 10; i += 1) {
    const a = (i / 10) * Math.PI * 2 + 0.35;
    R(Math.round(cx + Math.cos(a) * 11 - 1), Math.round(cy + Math.sin(a) * 11 - 1), 1, 1, Wh);
  }
}

/** Bowser's forward flame jet (112x56, shoots right): red/orange/yellow blocky cone with white-hot core. */
function drawFireJet(g: Ctx): void {
  const R = (x: number, y: number, w: number, h: number, c: string) => px(g, x * 4, y * 4, w * 4, h * 4, c);
  const Rd = '#d9341e';
  const Fr = '#ff5a26';
  const O = '#ff8a2a';
  const Yl = '#ffd23f';
  const Wh = '#fff7c8';
  const rects: [number, number, number, number, string][] = [
    [0, 6, 4, 2, Fr], [2, 5, 4, 4, Fr], [4, 4, 5, 6, Fr], [7, 3, 5, 8, Fr], [10, 2, 5, 10, Rd], [13, 1, 5, 12, Fr], [16, 2, 5, 10, Rd], [19, 3, 4, 8, Fr], [22, 5, 4, 4, O], [25, 6, 3, 2, O],
    [1, 6, 4, 2, O], [3, 5, 5, 4, O], [6, 4, 5, 6, O], [9, 3, 5, 8, O], [12, 2, 6, 10, Fr], [15, 3, 5, 8, O], [18, 4, 5, 6, O], [21, 5, 4, 4, Yl], [24, 6, 3, 2, Yl],
    [3, 6, 4, 2, Yl], [6, 5, 5, 4, Yl], [9, 4, 5, 6, Yl], [12, 4, 6, 6, O], [15, 4, 5, 6, Yl], [18, 5, 4, 4, Yl], [21, 6, 3, 2, Wh],
    [6, 6, 4, 2, Wh], [9, 6, 5, 2, Yl], [13, 6, 4, 2, Wh],
  ];
  for (const [x, y, w, h, c] of rects) R(x, y, w, h, c);
}

/** Waluigi's Racket Whirl: two opposite purple/yellow racket arcs + flying yellow balls (200x200). */
function drawRacketWhirl(g: Ctx): void {
  const R = (x: number, y: number, w: number, h: number, c: string) => px(g, x * 4, y * 4, w * 4, h * 4, c);
  const cx = 25;
  const cy = 25;
  const K = '#1b140d';
  const P = '#6b3fb5';
  const Pl = '#9a6fe0';
  const Yl = '#ffd23f';
  const Yw = '#fff3a8';
  const Wh = '#ffffff';
  for (const baseA of [0.3, Math.PI + 0.3]) {
    for (let i = 0; i < 16; i += 1) {
      const a = baseA + i * 0.09;
      const rad = 20.5 + i * 0.12;
      const x = Math.round(cx + Math.cos(a) * rad - 1.5);
      const y = Math.round(cy + Math.sin(a) * rad - 1.5);
      R(x, y, 3, 3, K);
      R(x + 0.5, y + 0.5, 2, 2, i % 3 ? P : Pl);
    }
    for (const i of [4, 8, 12]) {
      const a = baseA + i * 0.09;
      const rad = 20.5 + i * 0.12;
      R(Math.round(cx + Math.cos(a) * rad - 1), Math.round(cy + Math.sin(a) * rad - 1), 2, 2, Yl);
    }
  }
  for (const baseA of [0.7, Math.PI + 0.7]) {
    for (let i = 0; i < 10; i += 1) {
      const a = baseA + i * 0.09;
      const rad = 15.5 + i * 0.1;
      R(Math.round(cx + Math.cos(a) * rad - 1), Math.round(cy + Math.sin(a) * rad - 1), 2, 2, i % 2 ? Yw : Yl);
    }
  }
  for (const a of [0.3 + 15 * 0.09, Math.PI + 0.3 + 15 * 0.09]) {
    const x = Math.round(cx + Math.cos(a) * 23.5 - 2);
    const y = Math.round(cy + Math.sin(a) * 23.5 - 2);
    R(x, y, 4, 4, K);
    R(x + 0.5, y + 0.5, 3, 3, Yl);
    R(x + 1, y + 1, 1, 1, Wh);
  }
  for (let i = 0; i < 8; i += 1) {
    const a = (i / 8) * Math.PI * 2 + 0.5;
    R(Math.round(cx + Math.cos(a) * 10), Math.round(cy + Math.sin(a) * 10), 1, 1, i % 2 ? Yl : Pl);
  }
}

/** Peach's radial heart pulse: ring of little pink hearts + white sparkle ring (170x170, radius ~78). */
function drawHeartPulse(g: Ctx): void {
  const cx = 85;
  const cy = 85;
  for (let a = 0; a < Math.PI * 2; a += 0.16) {
    px(g, cx + Math.cos(a) * 76 - 6, cy + Math.sin(a) * 76 - 6, 12, 12, 'rgba(255, 150, 205, 0.95)');
    px(g, cx + Math.cos(a + 0.08) * 64 - 5, cy + Math.sin(a + 0.08) * 64 - 5, 10, 10, 'rgba(255, 255, 255, 0.95)');
    if (Math.floor(a / 0.16) % 2 === 0) {
      const hx = cx + Math.cos(a) * 84;
      const hy = cy + Math.sin(a) * 84;
      px(g, hx - 6, hy - 5, 5, 5, '#ff6fb5');
      px(g, hx + 2, hy - 5, 5, 5, '#ff6fb5');
      px(g, hx - 4, hy, 8, 5, '#ff6fb5');
      px(g, hx - 2, hy + 4, 4, 3, '#ff6fb5');
      px(g, hx - 4, hy - 3, 3, 2, '#ffd6eb');
    }
  }
}

/** Daisy's radial flower shockwave: white petals, golden core ring, green leaf ticks (170x170). */
function drawFlowerShock(g: Ctx): void {
  const cx = 85;
  const cy = 85;
  for (let a = 0; a < Math.PI * 2; a += 0.2) {
    const c = Math.floor(a / 0.2) % 2 === 0 ? 'rgba(255, 250, 240, 0.96)' : 'rgba(255, 228, 240, 0.94)';
    const ox = cx + Math.cos(a) * 64;
    const oy = cy + Math.sin(a) * 64;
    px(g, ox - 10, oy - 10, 20, 20, 'rgba(122, 74, 16, 0.55)');
    px(g, ox - 8, oy - 8, 16, 16, c);
    px(g, cx + Math.cos(a + 0.1) * 44 - 5, cy + Math.sin(a + 0.1) * 44 - 5, 10, 10, 'rgba(255, 210, 63, 0.95)');
    if (Math.floor(a / 0.2) % 3 === 0) {
      px(g, cx + Math.cos(a + 0.4) * 80 - 5, cy + Math.sin(a + 0.4) * 80 - 5, 10, 10, 'rgba(92, 201, 75, 0.92)');
    }
  }
}

type BlockRect = readonly [x: number, y: number, w: number, h: number, color: string];

/** Draws 4 px voxel blocks (Minecraft-style, same cell size as the Peach/Daisy hero grids). */
function drawBlocks(g: Ctx, rects: readonly BlockRect[]): void {
  for (const [x, y, w, h, color] of rects) px(g, x * 4, y * 4, w * 4, h * 4, color);
}

/**
 * Bowser (96x128, 24x32 grid, right-facing/canonical like the other heroes): hulking blocky frame,
 * orange body, dark-green shell with cream rim/spikes, red mane/brows, cream horns, big snout, tan
 * belly plates, black spiked cuffs, clawed feet.
 */
function drawBowserHero(g: Ctx): void {
  const K = '#1b140d';
  const O = '#e8812c';
  const Ol = '#f6a53e';
  const Od = '#b85f1c';
  const Y = '#ffc552';
  const R = '#c0392b';
  const Rd = '#8e2a20';
  const Rh = '#e35a3a';
  const G = '#2f7a3a';
  const Gd = '#1f5228';
  const Gl = '#5fb04a';
  const C = '#fff0c8';
  const Cd = '#d4b483';
  const T = '#f2cf8f';
  const Td = '#c99a5c';
  const B = '#2a221c';
  const Bl = '#4a3f34';
  const W = '#ffffff';
  const E = '#e5392a';
  const M = '#3a1a10';
  drawBlocks(g, [
    // shell behind body (green with cream rim + spikes)
    [2, 9, 20, 18, K],
    [3, 10, 18, 16, G],
    [3, 10, 18, 2, C],
    [3, 24, 18, 2, C],
    [3, 10, 2, 16, Cd],
    [19, 10, 2, 16, C],
    [4, 11, 16, 14, G],
    [4, 11, 16, 2, Gd],
    [5, 13, 3, 4, Gl],
    [16, 13, 2, 4, Gl],
    [2, 7, 2, 2, K],
    [2, 8, 2, 2, C],
    [2, 8, 1, 1, W],
    [20, 7, 2, 2, K],
    [20, 8, 2, 2, C],
    [20, 8, 1, 1, W],
    [0, 12, 3, 3, K],
    [1, 13, 2, 2, C],
    [1, 13, 1, 1, W],
    [21, 12, 3, 3, K],
    [21, 13, 2, 2, C],
    [22, 13, 1, 1, W],
    [0, 18, 3, 3, K],
    [1, 19, 2, 2, C],
    [1, 19, 1, 1, W],
    [21, 18, 3, 3, K],
    [21, 19, 2, 2, C],
    [22, 19, 1, 1, W],
    [5, 6, 2, 2, K],
    [5, 6, 2, 1, C],
    [17, 6, 2, 2, K],
    [17, 6, 2, 1, C],
    // legs & clawed feet
    [4, 24, 7, 8, K],
    [5, 25, 5, 6, O],
    [5, 25, 5, 1, Ol],
    [9, 27, 1, 4, Od],
    [13, 24, 7, 8, K],
    [14, 25, 5, 6, O],
    [14, 25, 5, 1, Ol],
    [14, 27, 1, 4, Od],
    [3, 30, 18, 2, K],
    [4, 29, 16, 2, C],
    [4, 29, 1, 2, Cd],
    [8, 29, 1, 2, Cd],
    [12, 29, 1, 2, Cd],
    [16, 29, 1, 2, Cd],
    [5, 29, 2, 2, W],
    [13, 29, 2, 2, W],
    [5, 28, 14, 1, O],
    // torso + tan belly plates
    [6, 13, 12, 13, K],
    [7, 14, 10, 11, O],
    [7, 14, 10, 1, Ol],
    [13, 20, 4, 5, Od],
    [16, 16, 1, 8, Od],
    [8, 16, 8, 9, T],
    [8, 16, 8, 1, '#ffe2b0'],
    [8, 18, 8, 1, Td],
    [8, 20, 8, 1, Td],
    [8, 22, 8, 1, Td],
    [15, 16, 1, 9, Td],
    [7, 15, 1, 10, K],
    [16, 15, 1, 10, K],
    // arms + black spiked cuffs + clawed fists
    [1, 15, 6, 9, K],
    [2, 16, 4, 7, O],
    [2, 16, 4, 1, Ol],
    [5, 18, 1, 5, Od],
    [1, 21, 6, 4, K],
    [2, 22, 4, 2, B],
    [2, 22, 4, 1, Bl],
    [0, 22, 1, 1, C],
    [6, 22, 1, 1, C],
    [2, 25, 5, 4, K],
    [3, 25, 3, 3, O],
    [3, 27, 1, 1, C],
    [5, 27, 1, 1, C],
    [17, 15, 6, 9, K],
    [18, 16, 4, 7, O],
    [18, 16, 4, 1, Ol],
    [18, 18, 1, 5, Od],
    [17, 21, 6, 4, K],
    [18, 22, 4, 2, B],
    [18, 22, 4, 1, Bl],
    [17, 22, 1, 1, C],
    [22, 22, 1, 1, C],
    [17, 25, 5, 4, K],
    [18, 25, 3, 3, O],
    [18, 27, 1, 1, C],
    [20, 27, 1, 1, C],
    // head: red mane tuft, cream horns, orange face, snout, teeth
    [8, 0, 8, 2, K],
    [9, 1, 6, 1, R],
    [10, 0, 4, 1, R],
    [12, 0, 2, 1, Rh],
    [7, 2, 10, 1, Rd],
    [8, 2, 8, 2, R],
    [3, 1, 3, 3, K],
    [4, 2, 2, 2, C],
    [4, 2, 1, 1, W],
    [2, 3, 2, 3, K],
    [2, 4, 2, 2, C],
    [2, 4, 1, 1, Cd],
    [18, 1, 3, 3, K],
    [18, 2, 2, 2, C],
    [19, 2, 1, 1, W],
    [20, 3, 2, 3, K],
    [20, 4, 2, 2, C],
    [21, 4, 1, 1, Cd],
    [5, 3, 14, 3, K],
    [4, 4, 16, 9, K],
    [5, 4, 14, 2, O],
    [6, 4, 12, 1, Ol],
    [5, 6, 14, 7, O],
    [4, 5, 2, 6, R],
    [4, 5, 1, 4, Rh],
    [18, 5, 2, 6, R],
    [19, 5, 1, 4, Rd],
    [6, 5, 4, 2, R],
    [7, 4, 3, 1, R],
    [6, 5, 3, 1, Rh],
    [14, 5, 4, 2, R],
    [14, 4, 3, 1, R],
    [15, 5, 3, 1, Rd],
    [7, 7, 2, 3, K],
    [15, 7, 2, 3, K],
    [7, 7, 2, 2, W],
    [15, 7, 2, 2, W],
    [8, 8, 1, 2, E],
    [15, 8, 1, 2, E],
    [8, 8, 1, 1, K],
    [15, 8, 1, 1, K],
    [7, 9, 1, 1, E],
    [16, 9, 1, 1, E],
    [7, 9, 10, 1, K],
    [8, 10, 8, 4, Y],
    [8, 10, 8, 1, '#ffe08a'],
    [9, 10, 6, 1, Y],
    [8, 13, 8, 1, Od],
    [10, 11, 1, 1, M],
    [13, 11, 1, 1, M],
    [8, 12, 8, 1, M],
    [9, 12, 1, 1, W],
    [12, 12, 1, 1, W],
    [15, 12, 1, 1, W],
    [7, 11, 1, 3, Od],
    [16, 11, 1, 3, Od],
    [5, 13, 2, 1, Rd],
    [17, 13, 2, 1, Rd],
    [6, 14, 4, 1, K],
    [14, 14, 4, 1, K],
  ]);
}

/**
 * Waluigi (80x128, 20x32 grid): tall lanky purple hero — purple cap with yellow inverted-L (Γ) emblem,
 * dark shirt, purple overalls + yellow buttons, white gloves, long pale face, pink nose, pointy ears,
 * jagged black mustache, long limbs, pointy purple/yellow shoes.
 */
function drawWaluigiHero(g: Ctx): void {
  const K = '#1b140d';
  const P = '#6b3fb5';
  const Pl = '#8a5fd6';
  const Pd = '#4a2a86';
  const D = '#241a2e';
  const Dl = '#3b2c4a';
  const S = '#f0c8a8';
  const Sd = '#c99a7a';
  const W = '#ffffff';
  const Wg = '#d9ddf0';
  const Yl = '#ffd23f';
  const Yd = '#c9941e';
  const M = '#1b1010';
  const N = '#ff8fa8';
  const Nd = '#d95f7a';
  drawBlocks(g, [
    // cap crown + brim
    [5, 0, 10, 2, K],
    [6, 0, 8, 1, P],
    [7, 0, 3, 1, Pl],
    [4, 1, 12, 3, K],
    [5, 1, 10, 3, P],
    [5, 1, 10, 1, Pl],
    [3, 4, 14, 2, K],
    [4, 4, 12, 1, P],
    [4, 4, 12, 1, Pd],
    [13, 4, 4, 2, K],
    [13, 4, 3, 1, Pl],
    // inverted-L (Γ) cap emblem
    [8, 2, 1, 2, Yl],
    [8, 2, 3, 1, Yl],
    [9, 2, 1, 1, Yd],
    // pointy ears
    [2, 7, 2, 2, K],
    [3, 7, 2, 2, S],
    [4, 6, 1, 2, Sd],
    [16, 7, 2, 2, K],
    [15, 7, 2, 2, S],
    [15, 6, 1, 2, Sd],
    [1, 7, 1, 1, S],
    [18, 7, 1, 1, S],
    // long pale face + angry eyes + pink nose
    [5, 5, 10, 8, K],
    [6, 5, 8, 8, S],
    [6, 5, 8, 1, Sd],
    [6, 6, 1, 6, Sd],
    [13, 12, 1, 1, Sd],
    [6, 6, 3, 1, M],
    [11, 6, 3, 1, M],
    [7, 7, 2, 1, M],
    [11, 7, 2, 1, M],
    [7, 8, 1, 2, W],
    [12, 8, 1, 2, W],
    [8, 8, 1, 2, M],
    [11, 8, 1, 2, M],
    [9, 8, 2, 4, N],
    [9, 8, 1, 3, '#ffb8c8'],
    [9, 11, 2, 1, Nd],
    // jagged black mustache
    [5, 11, 5, 1, M],
    [10, 11, 5, 1, M],
    [4, 12, 2, 1, M],
    [6, 12, 2, 1, M],
    [12, 12, 2, 1, M],
    [14, 12, 2, 1, M],
    [3, 13, 2, 1, M],
    [15, 13, 2, 1, M],
    [7, 13, 6, 1, Sd],
    [6, 13, 1, 1, K],
    [13, 13, 1, 1, K],
    [7, 14, 6, 1, K],
    // neck, dark shirt, overalls bib + straps + yellow buttons
    [8, 14, 4, 2, Sd],
    [4, 15, 12, 1, K],
    [3, 15, 14, 5, K],
    [4, 16, 12, 4, D],
    [4, 16, 12, 1, Dl],
    [6, 17, 8, 6, K],
    [7, 17, 6, 5, P],
    [7, 17, 6, 1, Pl],
    [5, 15, 2, 3, K],
    [5, 15, 1, 3, P],
    [13, 15, 2, 3, K],
    [14, 15, 1, 3, P],
    [7, 17, 2, 2, K],
    [7, 17, 1, 1, Yl],
    [11, 17, 2, 2, K],
    [12, 17, 1, 1, Yl],
    // long lanky arms + white gloves
    [1, 16, 4, 5, K],
    [2, 16, 2, 4, D],
    [2, 16, 2, 1, Dl],
    [0, 20, 4, 5, K],
    [1, 20, 2, 3, D],
    [0, 23, 5, 5, K],
    [0, 24, 4, 3, W],
    [0, 24, 4, 1, '#f2f4ff'],
    [1, 26, 3, 1, Wg],
    [0, 26, 1, 1, Wg],
    [15, 16, 4, 5, K],
    [16, 16, 2, 4, D],
    [16, 16, 2, 1, Dl],
    [16, 20, 4, 5, K],
    [17, 20, 2, 3, D],
    [15, 23, 5, 5, K],
    [16, 24, 4, 3, W],
    [16, 24, 4, 1, '#f2f4ff'],
    [16, 26, 3, 1, Wg],
    [18, 26, 1, 1, Wg],
    // long thin purple legs + cuffs
    [4, 22, 12, 2, K],
    [5, 22, 10, 1, P],
    [5, 22, 10, 1, Pl],
    [5, 23, 4, 6, K],
    [6, 23, 2, 5, P],
    [6, 23, 1, 5, Pl],
    [11, 23, 4, 6, K],
    [12, 23, 2, 5, P],
    [13, 23, 1, 5, Pd],
    [5, 27, 4, 2, K],
    [6, 27, 2, 1, Pd],
    [11, 27, 4, 2, K],
    [12, 27, 2, 1, Pd],
    // pointy purple/yellow shoes
    [1, 28, 7, 3, K],
    [2, 28, 5, 2, P],
    [2, 28, 4, 1, Pl],
    [0, 29, 3, 2, K],
    [0, 29, 2, 1, Yl],
    [1, 30, 1, 1, K],
    [7, 29, 1, 2, K],
    [12, 28, 7, 3, K],
    [13, 28, 5, 2, P],
    [13, 28, 4, 1, Pl],
    [17, 29, 3, 2, K],
    [18, 29, 2, 1, Yl],
    [18, 30, 1, 1, K],
    [12, 29, 1, 2, K],
  ]);
}

function drawFacingCue(g: Ctx): void {
  drawMatrix(g, ['.KKK..', 'KWWWK.', 'KWWWWK', 'KWWWK.', '.KKK..'], { K: INK, W: '#ffffff' }, 3);
}

function drawShadow(g: Ctx): void {
  oct(g, 4, 2, 52, 18, 7, 'rgba(12, 16, 10, 0.30)');
  oct(g, 12, 0, 36, 22, 8, 'rgba(12, 16, 10, 0.22)');
}

function drawPx(g: Ctx, w: number, h: number): void {
  px(g, 0, 0, w, h, '#ffffff');
}

// ---------------------------------------------------------------- mushrooms

/** Blocky Goomba-style shiitake: warm-brown spotted cap, tan stem, angry brows/eyes, dark feet (64x60). */
function drawShiitake(g: Ctx): void {
  const Mk = '#1c120c';
  const C = '#b5651d';
  const Cd = '#7f4314';
  const Ch = '#dd8f3e';
  const W = '#ffe2a8';
  const Wd = '#d9b273';
  const T = '#f2d8a6';
  const Td = '#cfa76d';
  const D = '#5a3a22';
  const Dd = '#3a2412';
  const c = 4;
  const R4 = (x: number, y: number, w: number, h: number, col: string) => px(g, x * c, y * c, w * c, h * c, col);

  // dark feet
  for (const fx of [1, 10]) {
    R4(fx, 12, 5, 3, Mk);
    R4(fx + 1, 13, 3, 2, D);
    R4(fx + 1, 14, 3, 1, Dd);
    R4(fx + 1, 13, 1, 1, '#7a5232');
  }
  // stem
  R4(3, 8, 10, 8, Mk);
  R4(4, 9, 8, 6, T);
  R4(10, 10, 2, 4, Td);
  R4(4, 14, 8, 1, Td);
  // angry brows + eyes
  R4(4, 9, 3, 1, Mk);
  R4(9, 9, 3, 1, Mk);
  R4(5, 10, 2, 3, '#ffffff');
  R4(9, 10, 2, 3, '#ffffff');
  R4(6, 10, 1, 3, Mk);
  R4(9, 10, 1, 3, Mk);
  // little frowning mouth
  R4(6, 13, 4, 1, Mk);
  R4(5, 12, 1, 1, Mk);
  R4(10, 12, 1, 1, Mk);
  // cap silhouette (wider dome)
  R4(5, 0, 6, 1, Mk);
  R4(3, 1, 10, 1, Mk);
  R4(1, 2, 14, 1, Mk);
  R4(0, 3, 16, 5, Mk);
  R4(1, 8, 14, 1, Mk);
  // cap fills
  R4(6, 0, 4, 1, Ch);
  R4(4, 1, 8, 1, C);
  R4(5, 1, 4, 1, Ch);
  R4(2, 2, 12, 1, C);
  R4(3, 2, 4, 1, Ch);
  for (let y = 3; y < 8; y += 1) R4(1, y, 14, 1, C);
  R4(1, 3, 3, 1, Ch);
  R4(1, 4, 1, 2, Ch);
  R4(12, 4, 3, 4, Cd);
  R4(7, 2, 1, 6, '#00000018');
  // tan underside rim
  R4(1, 7, 14, 1, T);
  R4(4, 7, 1, 1, Td);
  R4(11, 7, 1, 1, Td);
  // cream block spots
  R4(7, 0, 2, 2, W);
  R4(8, 2, 1, 1, Wd);
  R4(3, 3, 2, 2, W);
  R4(4, 4, 1, 1, Wd);
  R4(11, 3, 2, 2, W);
  R4(11, 4, 1, 1, Wd);
  R4(7, 4, 2, 2, W);
  R4(4, 5, 1, 1, W);
  R4(12, 6, 1, 1, W);
  // dark brown pixel blocks
  R4(6, 3, 1, 1, Cd);
  R4(10, 5, 1, 1, Cd);
  R4(13, 2, 1, 1, Cd);
  R4(8, 6, 1, 1, Cd);
}

/** Big friendly red mushroom: vivid red cap with white block spots, big cute eyes, tan stem/feet (96x92). */
function drawRedMushroom(g: Ctx): void {
  const Mk = '#3a0c10';
  const R = '#e5252a';
  const Rd = '#b0141c';
  const Rh = '#ff6a5e';
  const W = '#fffaf2';
  const Ws = '#e6d6c2';
  const T = '#ffe2b8';
  const Td = '#d9b283';
  const D = '#8a3a20';
  const c = 4;
  const R4 = (x: number, y: number, w: number, h: number, col: string) => px(g, x * c, y * c, w * c, h * c, col);
  // feet
  for (const fx of [7, 15]) {
    R4(fx, 19, 5, 4, Mk);
    R4(fx + 1, 20, 3, 2, D);
    R4(fx + 1, 21, 3, 1, '#5a2414');
  }
  // stem body (w 14 cells, x 6..19, y 12..21)
  R4(6, 12, 14, 9, Mk);
  R4(7, 13, 12, 7, T);
  R4(17, 14, 2, 5, Td);
  R4(7, 19, 12, 1, Td);
  R4(8, 14, 2, 2, '#fff3d6');
  // little arms
  R4(3, 14, 4, 3, Mk);
  R4(4, 15, 2, 1, T);
  R4(19, 14, 4, 3, Mk);
  R4(20, 15, 2, 1, T);
  // big cute eyes
  R4(9, 13, 1, 1, Mk);
  R4(10, 14, 2, 1, Mk);
  R4(10, 15, 2, 2, '#1b140d');
  R4(10, 15, 1, 1, '#ffffff');
  R4(10, 13, 2, 1, Mk);
  R4(15, 13, 1, 1, Mk);
  R4(15, 14, 2, 1, Mk);
  R4(15, 15, 2, 2, '#1b140d');
  R4(15, 15, 1, 1, '#ffffff');
  // rosy cheeks + smile
  R4(8, 17, 2, 1, '#ff9db8');
  R4(17, 17, 2, 1, '#ff9db8');
  R4(12, 17, 3, 1, Mk);
  R4(11, 16, 1, 1, Mk);
  R4(15, 16, 1, 1, Mk);
  // cap silhouette (wider, taller)
  R4(10, 0, 4, 1, Mk);
  R4(7, 1, 10, 1, Mk);
  R4(4, 2, 16, 1, Mk);
  R4(2, 3, 20, 1, Mk);
  R4(1, 4, 22, 7, Mk);
  R4(2, 11, 20, 1, Mk);
  // cap fills
  R4(11, 0, 2, 1, Rh);
  R4(8, 1, 8, 1, R);
  R4(9, 1, 5, 1, Rh);
  R4(5, 2, 14, 1, R);
  R4(6, 2, 5, 1, Rh);
  R4(3, 3, 18, 1, R);
  R4(4, 3, 5, 1, Rh);
  for (let y = 4; y < 11; y += 1) R4(2, y, 20, 1, R);
  R4(2, 4, 6, 1, Rh);
  R4(2, 5, 2, 2, Rh);
  R4(3, 6, 2, 1, Rh);
  R4(17, 5, 5, 6, Rd);
  R4(15, 9, 7, 1, Rd);
  // pale underside rim
  R4(2, 10, 20, 1, '#ffd9b8');
  R4(6, 10, 1, 1, '#d9b283');
  R4(17, 10, 1, 1, '#d9b283');
  // white block spots
  R4(10, 1, 4, 3, W);
  R4(11, 3, 3, 1, Ws);
  R4(4, 3, 4, 4, W);
  R4(6, 5, 2, 1, W);
  R4(15, 3, 5, 4, W);
  R4(18, 6, 2, 1, Ws);
  R4(7, 6, 3, 2, W);
  R4(8, 7, 2, 1, Ws);
  R4(12, 6, 3, 3, W);
  R4(12, 8, 2, 1, Ws);
  R4(18, 8, 2, 2, Ws);
  R4(4, 8, 2, 2, W);
  // dark red pixel accents
  R4(9, 4, 1, 1, Rd);
  R4(15, 7, 1, 1, Rd);
  R4(14, 2, 1, 1, Rd);
  R4(5, 7, 1, 1, Rd);
}

/** Red mushroom ground marker ring (80x48): pulsing gold/white ring drawn under it. */
function drawRedRing(g: Ctx): void {
  const cx = 40;
  const cy = 24;
  for (let a = 0; a < Math.PI * 2; a += 0.14) {
    px(g, cx + Math.cos(a) * 32 - 4, cy + Math.sin(a) * 16 - 4, 8, 8, 'rgba(255, 224, 102, 0.95)');
    px(g, cx + Math.cos(a + 0.07) * 24 - 3, cy + Math.sin(a + 0.07) * 11 - 3, 6, 6, 'rgba(255, 255, 255, 0.95)');
  }
}

function drawStar(g: Ctx): void {
  px(g, 6, 0, 4, 16, '#ffe066');
  px(g, 0, 6, 16, 4, '#ffe066');
  px(g, 3, 3, 10, 10, '#fff3a8');
  px(g, 5, 5, 6, 6, '#ffffff');
}

function drawPuff(g: Ctx): void {
  oct(g, 2, 4, 28, 24, 8, 'rgba(255, 255, 255, 0.55)');
  oct(g, 6, 2, 20, 28, 8, 'rgba(255, 255, 255, 0.7)');
  oct(g, 9, 7, 14, 18, 6, 'rgba(255, 255, 255, 0.95)');
}

function drawHit(g: Ctx): void {
  px(g, 12, 0, 4, 28, '#ffffff');
  px(g, 0, 12, 28, 4, '#ffffff');
  px(g, 5, 5, 18, 18, '#fff3a8');
  px(g, 9, 9, 10, 10, '#ffffff');
  px(g, 12, 4, 4, 20, '#ffe066');
  px(g, 4, 12, 20, 4, '#ffe066');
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

// ---------------------------------------------------------------- public API

export function buildTextures(scene: Phaser.Scene, season: SeasonId): void {
  canvasTexture(scene, TEX.bg(season), VIEW_W, VIEW_H, (g) => drawBackdrop(g, season));
  for (let v = 0; v < HOUSE_VARIANTS; v += 1) {
    canvasTexture(scene, TEX.house(season, v), HOUSE_TEX_W, HOUSE_TEX_H, (g) => drawHouse(g, season, v));
  }
  canvasTexture(scene, TEX.cleared, HOUSE_TEX_W, HOUSE_TEX_H, drawClearedOverlay);
  canvasTexture(scene, TEX.doorOpen, 26, 30, drawDoorOpen);
  canvasTexture(scene, TEX.doorGlow, 72, 56, drawDoorGlow);
  canvasTexture(scene, TEX.fountain, 104, 76, drawFountain);
  canvasTexture(scene, TEX.px, 8, 8, (g) => drawPx(g, 8, 8));
  canvasTexture(scene, TEX.shadow, 60, 22, drawShadow);
  canvasTexture(scene, TEX.cue, 18, 15, drawFacingCue);
  canvasTexture(scene, TEX.peach, 80, 128, (g) => drawHeroArt(g, 'peach'));
  canvasTexture(scene, TEX.daisy, 80, 128, (g) => drawHeroArt(g, 'daisy'));
  canvasTexture(scene, TEX.bowser, 96, 128, drawBowserHero);
  canvasTexture(scene, TEX.waluigi, 80, 128, drawWaluigiHero);
  canvasTexture(scene, TEX.sword, 80, 20, drawSword);
  canvasTexture(scene, TEX.glove, 76, 72, drawGlove);
  canvasTexture(scene, TEX.wand, 36, 44, drawWand);
  canvasTexture(scene, TEX.hammer, 96, 80, drawHammer);
  canvasTexture(scene, TEX.flame, 40, 48, drawFlame);
  canvasTexture(scene, TEX.racket, 64, 64, drawRacket);
  canvasTexture(scene, TEX.slash, 140, 140, drawSlash);
  canvasTexture(scene, TEX.shock, 140, 140, drawShock);
  canvasTexture(scene, TEX.heartPulse, 170, 170, drawHeartPulse);
  canvasTexture(scene, TEX.flowerShock, 170, 170, drawFlowerShock);
  canvasTexture(scene, TEX.fireBurst, 200, 200, drawFireBurst);
  canvasTexture(scene, TEX.fireJet, 112, 56, drawFireJet);
  canvasTexture(scene, TEX.racketWhirl, 200, 200, drawRacketWhirl);
  canvasTexture(scene, TEX.shiitake, 64, 60, drawShiitake);
  canvasTexture(scene, TEX.red, 96, 92, drawRedMushroom);
  canvasTexture(scene, TEX.redRing, 80, 48, drawRedRing);
  canvasTexture(scene, TEX.star, 16, 16, drawStar);
  canvasTexture(scene, TEX.puff, 32, 32, drawPuff);
  canvasTexture(scene, TEX.hit, 28, 28, drawHit);
  canvasTexture(scene, TEX.weather.petal, 10, 8, drawPetal);
  canvasTexture(scene, TEX.weather.rain, 4, 10, drawRainStreak);
  canvasTexture(scene, TEX.weather.spark, 10, 10, drawSpark);
  canvasTexture(scene, TEX.weather.butterfly, 16, 10, drawButterfly);
  canvasTexture(scene, TEX.weather.leaf, 12, 10, drawLeaf);
  canvasTexture(scene, TEX.weather.snow, 8, 8, drawSnow);
  canvasTexture(scene, TEX.weather.flake, 14, 14, drawFlake);
}

/** Backdrop road/lot bounds exported for QA scripts and docs. */
export const TOWN_BACKDROP = { cols: COLS, rows: ROWS, cellW: CELL_W, cellH: CELL_H, originX: GRID_ORIGIN_X, originY: GRID_ORIGIN_Y };
