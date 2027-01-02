import type { PlayerId } from '../../engine/types';
import { HERO_TEX_H, HERO_TEX_W, drawHeroArt, type HeroArtId } from '../platformer/hero-art';
import {
  DECK_FRONT_Y,
  PIER,
  ROD_COUNT,
  ROD_DEFS,
  VIEW_H,
  VIEW_W,
  pierHalfWidth,
  type RodDef,
} from './rules';

/**
 * Texture keys for Fishing Rods. Everything is procedural canvas art; Mario/Luigi reuse the shared
 * `/sprites/{mario,luigi}.png` photo sprites (loaded in the scene preload) and Peach/Daisy/Bowser/Waluigi
 * reuse the platformer's `drawHeroArt` voxels.
 */
export const TEX = {
  bg: 'fr-bg',
  glow: 'fr-glow',
  shadow: 'fr-shadow',
  puff: 'fr-puff',
  sparkle: 'fr-sparkle',
  wave: 'fr-wave',
  fishShadow: 'fr-fishshadow',
  lily: 'fr-lily',
  ripple: 'fr-ripple',
  splash: 'fr-splash',
  drop: 'fr-drop',
  stand: (n: number) => `fr-stand-${n}`,
  rod: (n: number) => `fr-rod-${n}`,
  bobber: 'fr-bobber',
  goodFish: (variant: number) => `fr-good-${variant % 3}`,
  evilFish: 'fr-evil',
  hero: (id: PlayerId) => `fr-hero-${id}`,
} as const;

type Ctx = CanvasRenderingContext2D;

export const HERO_DRAW_H = 90;
export const VOXEL_HEROES: readonly HeroArtId[] = ['peach', 'daisy', 'bowser', 'waluigi'];

export const HERO_TEX: Record<PlayerId, string> = {
  mario: 'mario',
  luigi: 'luigi',
  peach: TEX.hero('peach'),
  daisy: TEX.hero('daisy'),
  bowser: TEX.hero('bowser'),
  waluigi: TEX.hero('waluigi'),
};

export const STAND_TEX_W = 72;
export const STAND_TEX_H = 100;
export const ROD_TEX_W = 40;
export const ROD_TEX_H = 118;
/** Stand image origin (fraction of width/height): base-bottom sits at standY + 10. */
export const STAND_ORIGIN_Y = 0.9;
/** Socket offset from the stand's screen anchor to where the upright rod's bottom sits. */
export const STAND_SOCKET_DX = -12;
export const STAND_SOCKET_DY = -12;
/** Rod tip in rod-texture pixels (from top-left); pivot is bottom-centre (ROD_TEX_W / 2, ROD_TEX_H). */
export const ROD_TIP_X = 27;
export const ROD_TIP_Y = 8;
export const GOOD_FISH_TEX = { w: 60, h: 44 };
export const EVIL_FISH_TEX = { w: 72, h: 58 };
export const GLOW_TEX_HALF = 128;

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

function pxa(g: Ctx, x: number, y: number, w: number, h: number, r: number, gr: number, b: number, a: number): void {
  g.fillStyle = `rgba(${r},${gr},${b},${a})`;
  g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

function mix(a: string, b: string, t: number): string {
  const [ar, ag, ab] = hexToRgb(a);
  const [br, bg, bb] = hexToRgb(b);
  const k = Math.max(0, Math.min(1, t));
  const c = (x: number, y: number) => Math.round(x + (y - x) * k);
  return `rgb(${c(ar, br)},${c(ag, bg)},${c(ab, bb)})`;
}

function poly(g: Ctx, pts: readonly [number, number][], color: string): void {
  if (pts.length === 0) return;
  g.fillStyle = color;
  g.beginPath();
  g.moveTo(pts[0]![0], pts[0]![1]);
  for (let i = 1; i < pts.length; i += 1) g.lineTo(pts[i]![0], pts[i]![1]);
  g.closePath();
  g.fill();
}

/** Blocky rounded rectangle with cut corners. */
function oct(g: Ctx, x: number, y: number, w: number, h: number, cut: number, color: string): void {
  const c = Math.max(0, Math.min(cut, Math.floor(w / 2), Math.floor(h / 2)));
  g.fillStyle = color;
  g.fillRect(x + c, y, w - c * 2, h);
  g.fillRect(x, y + c, w, h - c * 2);
}

/** Blocky circle/ellipse built from horizontal strips. */
function disc(g: Ctx, cx: number, cy: number, rx: number, ry: number, color: string, step = 2): void {
  g.fillStyle = color;
  for (let y = -ry; y <= ry; y += step) {
    const k = 1 - (y * y) / (ry * ry);
    if (k <= 0) continue;
    const half = Math.round(rx * Math.sqrt(k));
    g.fillRect(Math.round(cx - half), Math.round(cy + y), half * 2, step);
  }
}

function ring(g: Ctx, cx: number, cy: number, outer: number, inner: number, rx = 1, ry = 1, color = '#ffffff'): void {
  g.fillStyle = color;
  for (let y = -outer; y <= outer; y += 1) {
    for (let x = -outer; x <= outer; x += 1) {
      const d = Math.sqrt((x / rx) * (x / rx) + (y / ry) * (y / ry));
      if (d <= outer && d >= inner) g.fillRect(cx + x, cy + y, 1, 1);
    }
  }
}

function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const DIGITS: Record<string, readonly string[]> = {
  '1': ['010', '110', '010', '010', '111'],
  '2': ['111', '001', '111', '100', '111'],
  '3': ['111', '001', '111', '001', '111'],
  '4': ['101', '101', '111', '001', '001'],
  '5': ['111', '100', '111', '001', '111'],
  '6': ['111', '100', '111', '101', '111'],
  '7': ['111', '001', '010', '010', '010'],
  '8': ['111', '101', '111', '101', '111'],
};

function drawDigit(g: Ctx, digit: string, cx: number, cy: number, scale: number, color: string, outline?: string): void {
  const rows = DIGITS[digit];
  if (!rows) return;
  const w = 3 * scale;
  const h = 5 * scale;
  const x0 = Math.round(cx - w / 2);
  const y0 = Math.round(cy - h / 2);
  const paint = (ox: number, oy: number, c: string) => {
    g.fillStyle = c;
    rows.forEach((row, ry) => {
      for (let rx = 0; rx < 3; rx += 1) {
        if (row[rx] === '1') g.fillRect(x0 + rx * scale + ox, y0 + ry * scale + oy, scale, scale);
      }
    });
  };
  if (outline) {
    for (const [ox, oy] of [
      [-2, 0],
      [2, 0],
      [0, -2],
      [0, 2],
      [-2, -2],
      [2, 2],
      [-2, 2],
      [2, -2],
    ] as const) {
      paint(ox, oy, outline);
    }
  }
  paint(0, 0, color);
}

// ================================================================ background (baked 1280x720)

function drawReeds(g: Ctx, x: number, y: number, count: number, rand: () => number): void {
  // water shadow + ripples
  disc(g, x, y + 2, 26, 8, 'rgba(10,50,80,0.35)', 1);
  ring(g, x, y + 3, 26, 23, 1, 0.32, 'rgba(225,248,255,0.5)');
  for (let i = 0; i < count; i += 1) {
    const sx = x + Math.round((rand() - 0.5) * 26);
    const h = 34 + Math.round(rand() * 30);
    const lean = Math.round((rand() - 0.5) * 8);
    // stalk
    for (let k = 0; k < h; k += 4) {
      const t = k / h;
      px(g, sx + Math.round(lean * t), y - k, 4, 4, k % 8 === 0 ? '#2f7d3c' : '#3a9148');
      px(g, sx + Math.round(lean * t) + 3, y - k, 1, 4, '#5bb364');
    }
    if (rand() < 0.62) {
      const ty = y - h;
      px(g, sx + lean - 2, ty + 2, 8, 18, '#4a2a14');
      px(g, sx + lean - 1, ty + 4, 6, 14, '#7a4a24');
      px(g, sx + lean, ty + 5, 2, 10, '#a36a38');
      px(g, sx + lean + 1, ty - 2, 2, 5, '#d9b27a');
    }
    // blade leaf
    const dir = i % 2 === 0 ? -1 : 1;
    px(g, sx + dir * 6, y - 14, 6, 4, '#2c7438');
    px(g, sx + dir * 12, y - 20, 6, 4, '#3f9a4b');
  }
}

function drawLilyPad(g: Ctx, cx: number, cy: number, rx: number, ry: number, flower: boolean, water: string): void {
  disc(g, cx + 2, cy + 3, rx + 2, ry + 1, 'rgba(8,46,76,0.35)', 1);
  disc(g, cx, cy, rx, ry, '#1f6b3c', 1);
  disc(g, cx, cy - 1, rx - 2, ry - 2, '#3ea356', 1);
  disc(g, cx - 2, cy - 2, rx - 6, Math.max(1, ry - 5), '#5fc268', 2);
  // notch
  poly(
    g,
    [
      [cx, cy],
      [cx + rx, cy - 3],
      [cx + rx, cy + 3],
    ],
    water,
  );
  // veins
  for (const [dx, dy] of [
    [-rx * 0.7, -ry * 0.3],
    [-rx * 0.5, ry * 0.4],
    [-rx * 0.1, -ry * 0.6],
  ] as const) {
    px(g, cx + dx, cy + dy, 1, 1, '#2b8a45');
  }
  if (flower) {
    for (const [dx, dy] of [
      [0, -8],
      [8, 0],
      [0, 7],
      [-8, 0],
    ] as const) {
      px(g, cx + dx - 4, cy - 3 + dy, 8, 7, '#ff8fc0');
      px(g, cx + dx - 2, cy - 2 + dy, 4, 4, '#ffd0e6');
    }
    px(g, cx - 3, cy - 3, 6, 6, '#ffd23f');
    px(g, cx - 1, cy - 1, 2, 2, '#f08a1e');
  }
}

function drawRock(g: Ctx, cx: number, baseY: number, w: number, h: number): void {
  disc(g, cx, baseY + 2, w * 0.62, 8, 'rgba(10,48,78,0.4)', 1);
  ring(g, cx, baseY + 3, Math.round(w * 0.66), Math.round(w * 0.56), 1, 0.36, 'rgba(228,248,255,0.65)');
  px(g, cx - w / 2 + 2, baseY - h + 8, w - 4, h - 8, '#4a515a');
  px(g, cx - w / 2, baseY - h + 10, w, h - 10, '#6f7781');
  px(g, cx - w / 2 + 4, baseY - h + 6, w - 10, h * 0.5, '#98a1ab');
  px(g, cx - w / 2 + 8, baseY - h + 3, w * 0.5, 5, '#c2cad3');
  px(g, cx - w / 2 + 2, baseY - 4, w - 4, 4, '#3a4048');
  px(g, cx + w / 6, baseY - h + 10, 3, 5, '#4a515a');
  px(g, cx - w / 4, baseY - h + 16, 4, 4, '#c2cad3');
  // foam at the waterline
  for (let i = 0; i < 5; i += 1) {
    px(g, cx - w / 2 - 6 + i * 12, baseY - 1, 9, 3, 'rgba(235,250,255,0.85)');
    px(g, cx - w / 2 - 2 + i * 12, baseY + 2, 7, 2, 'rgba(200,238,250,0.6)');
  }
}

function drawMoorPost(g: Ctx, x: number, baseY: number, h: number): void {
  disc(g, x, baseY + 2, 20, 6, 'rgba(8,40,68,0.42)', 1);
  ring(g, x, baseY + 2, 24, 21, 1, 0.34, 'rgba(228,248,255,0.55)');
  ring(g, x, baseY + 3, 32, 30, 1, 0.36, 'rgba(228,248,255,0.28)');
  px(g, x - 7, baseY - h, 14, h, '#3b2614');
  px(g, x - 5, baseY - h + 2, 10, h - 4, '#8a5a30');
  px(g, x - 5, baseY - h + 2, 3, h - 4, '#b47c46');
  px(g, x + 1, baseY - h + 2, 4, h - 4, '#5e3c1e');
  px(g, x - 9, baseY - h - 3, 18, 7, '#5e3c1e');
  px(g, x - 7, baseY - h - 2, 14, 4, '#e0aa62');
  px(g, x - 5, baseY - h - 1, 8, 2, '#f4cf94');
  px(g, x - 6, baseY - 10, 12, 3, '#d9b27a');
  px(g, x - 6, baseY - 4, 12, 2, '#c9a068');
  // waterline foam
  px(g, x - 11, baseY - 2, 22, 3, 'rgba(235,250,255,0.78)');
  px(g, x - 8, baseY + 2, 16, 2, 'rgba(200,238,250,0.55)');
}

function drawRowboat(g: Ctx, cx: number, cy: number): void {
  // shadow on water
  disc(g, cx + 6, cy + 12, 96, 24, 'rgba(8,40,68,0.36)', 2);
  ring(g, cx + 4, cy + 16, 104, 100, 1.02, 0.3, 'rgba(228,248,255,0.35)');
  // hull silhouette
  poly(
    g,
    [
      [cx - 92, cy - 18],
      [cx + 62, cy - 24],
      [cx + 100, cy - 2],
      [cx + 62, cy + 22],
      [cx - 92, cy + 18],
      [cx - 84, cy],
    ],
    '#3b2210',
  );
  // outer hull
  poly(
    g,
    [
      [cx - 88, cy - 14],
      [cx + 60, cy - 20],
      [cx + 94, cy - 1],
      [cx + 60, cy + 18],
      [cx - 88, cy + 14],
      [cx - 80, cy],
    ],
    '#a8642c',
  );
  // light rim top
  poly(
    g,
    [
      [cx - 84, cy - 12],
      [cx + 58, cy - 17],
      [cx + 84, cy - 3],
      [cx + 58, cy + 4],
      [cx - 84, cy + 2],
    ],
    '#e0a45c',
  );
  // interior
  poly(
    g,
    [
      [cx - 74, cy - 9],
      [cx + 50, cy - 13],
      [cx + 70, cy - 2],
      [cx + 50, cy + 5],
      [cx - 74, cy + 2],
    ],
    '#5a3418',
  );
  // floor planks
  for (let i = 0; i < 4; i += 1) px(g, cx - 66 + i * 30, cy - 8, 4, 11, '#3f2410');
  // bench seats
  px(g, cx - 40, cy - 12, 12, 16, '#d9a05a');
  px(g, cx - 40, cy - 12, 12, 3, '#f4cf94');
  px(g, cx + 14, cy - 13, 12, 16, '#d9a05a');
  px(g, cx + 14, cy - 13, 12, 3, '#f4cf94');
  // oar
  px(g, cx - 20, cy - 20, 64, 5, '#8a5a30');
  px(g, cx - 20, cy - 20, 64, 2, '#e0aa62');
  px(g, cx - 44, cy - 26, 26, 14, '#d9a05a');
  px(g, cx - 42, cy - 24, 22, 4, '#f4cf94');
  // bow rope to the pier
  for (let i = 0; i < 9; i += 1) {
    const t = i / 8;
    px(g, cx + 92 + t * 70, cy - 2 - t * 18 + Math.sin(t * Math.PI) * 10, 5, 4, i % 2 === 0 ? '#d9b27a' : '#b48a52');
  }
  // foam
  for (let i = 0; i < 6; i += 1) {
    pxa(g, cx - 84 + i * 30, cy + 17 + (i % 2) * 2, 16, 3, 232, 250, 255, 0.55);
    pxa(g, cx - 70 + i * 30, cy - 23 - (i % 2) * 2, 14, 2, 232, 250, 255, 0.35);
  }
}

function drawWater(g: Ctx): void {
  const rand = seeded(20260102);
  // vertical colour wash: deep blue at the far end -> turquoise closer to the viewer
  for (let y = 0; y < VIEW_H; y += 4) {
    const t = y / VIEW_H;
    const base = t < 0.5 ? mix('#1d6ea6', '#2a93bd', t * 2) : mix('#2a93bd', '#42b3c6', (t - 0.5) * 2);
    px(g, 0, y, VIEW_W, 4, base);
  }
  // broad light / dark current bands
  for (let i = 0; i < 16; i += 1) {
    const y = Math.round(rand() * VIEW_H);
    const h = 6 + Math.round(rand() * 14);
    const light = i % 2 === 0;
    pxa(g, 0, y, VIEW_W, h, light ? 140 : 12, light ? 226 : 74, light ? 236 : 120, light ? 0.07 : 0.08);
  }
  // wave streaks
  for (let i = 0; i < 190; i += 1) {
    const x = Math.round(rand() * VIEW_W);
    const y = Math.round(rand() * VIEW_H);
    const w = 14 + Math.round(rand() * 54);
    const h = 2 + Math.round(rand() * 3);
    if (rand() < 0.58) pxa(g, x, y, w, h, 150, 232, 240, 0.16 + rand() * 0.22);
    else pxa(g, x, y, w, h, 10, 62, 104, 0.16 + rand() * 0.16);
    if (rand() < 0.3) px(g, x + 4, y + h, Math.max(6, w - 14), 2, 'rgba(150,232,240,0.18)');
  }
  // warm late-afternoon sun glints (top-right + a softer pool bottom-left)
  const sun = g.createRadialGradient(1110, 50, 10, 1110, 50, 430);
  sun.addColorStop(0, 'rgba(255,224,140,0.5)');
  sun.addColorStop(0.45, 'rgba(255,206,120,0.24)');
  sun.addColorStop(1, 'rgba(255,200,120,0)');
  g.fillStyle = sun;
  g.fillRect(0, 0, VIEW_W, VIEW_H);
  const warm = g.createRadialGradient(70, 700, 10, 70, 700, 340);
  warm.addColorStop(0, 'rgba(255,200,130,0.3)');
  warm.addColorStop(1, 'rgba(255,200,130,0)');
  g.fillStyle = warm;
  g.fillRect(0, 0, VIEW_W, VIEW_H);
  for (let i = 0; i < 34; i += 1) {
    const a = rand() * Math.PI * 2;
    const r = Math.sqrt(rand()) * 250;
    const x = 1110 + Math.cos(a) * r * 1.25;
    const y = 56 + Math.sin(a) * r * 0.42;
    if (y < 0 || y > 190) continue;
    const w = 12 + Math.round(rand() * 38);
    pxa(g, x, y, w, 3 + Math.round(rand() * 2), 255, 232, 150, 0.22 + rand() * 0.34);
  }
  for (let i = 0; i < 16; i += 1) {
    const x = 30 + rand() * 190;
    const y = 600 + rand() * 100;
    pxa(g, x, y, 12 + rand() * 30, 3, 255, 226, 150, 0.18 + rand() * 0.22);
  }
}

function drawDeck(g: Ctx): void {
  const rand = seeded(424242);
  const cx = PIER.cx;
  const top = PIER.topY;
  const bottom = DECK_FRONT_Y;
  const topL: [number, number] = [cx - PIER.topHalfW, top];
  const topR: [number, number] = [cx + PIER.topHalfW, top];
  const botL: [number, number] = [cx - PIER.bottomHalfW, bottom];
  const botR: [number, number] = [cx + PIER.bottomHalfW, bottom];
  const TH = 26;

  // cast shadow on the water (offset down-right)
  poly(
    g,
    [
      [topL[0] + 14, topL[1] + 20],
      [topR[0] + 14, topR[1] + 20],
      [botR[0] + 14, botR[1] + 20 + TH],
      [botL[0] + 14, botL[1] + 20 + TH],
    ],
    'rgba(6,36,64,0.4)',
  );

  // base trapezoid
  poly(g, [topL, topR, botR, botL], '#b97b3f');

  // plank rows (perspective: closer rows are taller)
  const PLANKS = 13;
  const bounds: number[] = [];
  for (let k = 0; k <= PLANKS; k += 1) bounds.push(top + (bottom - top) * Math.pow(k / PLANKS, 1.22));
  const tones = ['#cd914c', '#c48743', '#d19854', '#c88c47'];
  for (let k = 0; k < PLANKS; k += 1) {
    const y0 = bounds[k]!;
    const y1 = bounds[k + 1]!;
    const halfLo = pierHalfWidth(y1);
    const xl = cx - halfLo - 4;
    const xr = cx + halfLo + 4;
    px(g, xl, y0, xr - xl, y1 - y0, tones[k % tones.length]!);
    // subtle far-to-near warmth
    pxa(g, xl, y0, xr - xl, y1 - y0, 255, 214, 150, 0.05 * (k / PLANKS));
    // top highlight / bottom seam
    px(g, xl, y0, xr - xl, 1, 'rgba(245,208,150,0.4)');
    px(g, xl, y1 - 2, xr - xl, 3, '#73451f');
    px(g, xl, y1 + 1, xr - xl, 1, 'rgba(255,220,160,0.18)');
    // vertical plank joints + grain marks + nails
    const half0 = pierHalfWidth(y0);
    const joints = 2 + Math.floor(rand() * 2);
    for (let j = 0; j < joints; j += 1) {
      const ex = (rand() * 2 - 1) * (half0 - 24);
      const jx = Math.round(cx + ex);
      px(g, jx, y0 + 1, 2, y1 - y0 - 3, '#7a4a22');
      px(g, jx + 2, y0 + 1, 1, y1 - y0 - 3, 'rgba(245,208,150,0.28)');
      px(g, jx - 5, y0 + 4, 2, 2, '#5a3418');
      px(g, jx - 5, y1 - 8, 2, 2, '#5a3418');
    }
    const grains = 4 + Math.floor(rand() * 4);
    for (let m = 0; m < grains; m += 1) {
      const gx = cx + (rand() * 2 - 1) * (half0 - 30);
      const gy = y0 + 4 + rand() * Math.max(2, y1 - y0 - 9);
      const gw = 10 + rand() * 22;
      px(g, gx, gy, gw, 2, rand() < 0.5 ? 'rgba(120,70,30,0.3)' : 'rgba(250,220,170,0.24)');
    }
  }

  // side faces (thickness) — left lit slightly, right in shade
  poly(g, [topL, botL, [botL[0], botL[1] + TH], [topL[0], topL[1] + TH]], '#7a4a24');
  poly(g, [topR, botR, [botR[0], botR[1] + TH], [topR[0], topR[1] + TH]], '#5f3a1c');
  // side face segment lines + shading
  for (let k = 1; k < PLANKS; k += 1) {
    const y = bounds[k]!;
    const ex = pierHalfWidth(y);
    px(g, cx - ex, y, 3, TH + 4, '#4a2b12');
    px(g, cx + ex - 1, y, 3, TH + 4, '#35200e');
  }
  for (let k = 0; k < 7; k += 1) {
    const t = (k + 0.5) / 7;
    const y = top + (bottom - top) * t;
    const ex = pierHalfWidth(y);
    pxa(g, cx - ex, y + 3, 9, TH - 6, 60, 34, 14, 0.25);
    pxa(g, cx + ex - 9, y + 3, 9, TH - 6, 20, 12, 6, 0.3);
  }
  // front face
  px(g, botL[0], bottom, botR[0] - botL[0], TH, '#6b4020');
  for (let x = botL[0] + 18; x < botR[0]; x += 34) {
    px(g, x, bottom + 4, 2, TH - 6, '#4a2b12');
    px(g, x + 2, bottom + 4, 1, TH - 6, 'rgba(230,180,120,0.25)');
    px(g, x - 8, bottom + 5, 3, 3, '#3a2410');
    px(g, x - 8, bottom + TH - 9, 3, 3, '#3a2410');
  }
  for (let i = 0; i < 26; i += 1) {
    const x = botL[0] + 6 + rand() * (botR[0] - botL[0] - 30);
    pxa(g, x, bottom + 8 + rand() * 10, 10 + rand() * 20, 2, 40, 24, 10, 0.25);
  }
  px(g, botL[0], bottom, botL[0] > 0 ? botR[0] - botL[0] : 0, 4, '#e6b36c'); // top lip
  px(g, botL[0], bottom + 4, botR[0] - botL[0], 2, '#a36a38');
  px(g, botL[0], bottom + TH - 4, botR[0] - botL[0], 4, '#3a2110');
  px(g, botL[0] - 2, bottom, 4, TH, '#3a2110');
  px(g, botR[0] - 2, bottom, 4, TH, '#3a2110');

  // rail rims: light top edges + dark outer silhouette
  drawThickLine(g, topL, botL, 7, '#3a2110');
  drawThickLine(g, topR, botR, 7, '#3a2110');
  drawThickLine(g, [topL[0] + 4, topL[1] + 3], [botL[0] + 4, botL[1] - 4], 4, '#f0c680');
  drawThickLine(g, [topR[0] - 4, topR[1] + 3], [botR[0] - 4, botR[1] - 4], 4, '#d9a45c');
  px(g, topL[0] - 3, top, topR[0] - topL[0] + 6, 5, '#3a2110');
  px(g, topL[0] + 2, top + 1, topR[0] - topL[0] - 4, 3, '#f4cf94');

  // subtle inner edge shading along the rails
  g.save();
  g.beginPath();
  g.moveTo(topL[0], topL[1]);
  g.lineTo(topR[0], topR[1]);
  g.lineTo(botR[0], botR[1]);
  g.lineTo(botL[0], botL[1]);
  g.closePath();
  g.clip();
  for (let y = top + 10; y < bottom; y += 8) {
    const ex = pierHalfWidth(y);
    pxa(g, cx - ex, y, 18, 8, 70, 42, 18, 0.16);
    pxa(g, cx + ex - 18, y, 18, 8, 70, 42, 18, 0.22);
  }
  // warm light patch from the top-right
  const lit = g.createRadialGradient(840, 200, 20, 840, 200, 520);
  lit.addColorStop(0, 'rgba(255,230,170,0.22)');
  lit.addColorStop(1, 'rgba(255,230,170,0)');
  g.fillStyle = lit;
  g.fillRect(0, 0, VIEW_W, VIEW_H);
  g.restore();

  // worn patch + emblem in the middle of the deck
  disc(g, 640, 440, 78, 30, 'rgba(110,64,26,0.18)', 2);
  disc(g, 640, 440, 58, 22, 'rgba(245,208,150,0.16)', 2);
  // painted fish emblem (faded)
  disc(g, 636, 438, 28, 11, 'rgba(100,60,26,0.2)', 2);
  poly(g, [[610, 438], [590, 426], [594, 438], [590, 450]], 'rgba(100,60,26,0.2)');
  px(g, 648, 434, 4, 4, 'rgba(100,60,26,0.24)');

  // coloured station markers at each stand + worn angler spots
  for (const rod of ROD_DEFS) {
    disc(g, rod.spotX, rod.spotY + 2, 24, 9, 'rgba(90,52,22,0.22)', 2);
    disc(g, rod.spotX, rod.spotY + 2, 16, 6, 'rgba(255,224,160,0.14)', 2);
    const mx = rod.standX;
    const my = rod.standY + 22;
    oct(g, mx - 15, my - 4, 30, 8, 2, '#3a2110');
    oct(g, mx - 13, my - 3, 26, 6, 2, rod.color);
    px(g, mx - 9, my - 2, 12, 1, 'rgba(255,255,255,0.45)');
  }
}

function drawThickLine(g: Ctx, a: readonly [number, number], b: readonly [number, number], width: number, color: string): void {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len = Math.hypot(dx, dy) || 1;
  const nx = (-dy / len) * (width / 2);
  const ny = (dx / len) * (width / 2);
  poly(
    g,
    [
      [a[0] + nx, a[1] + ny],
      [b[0] + nx, b[1] + ny],
      [b[0] - nx, b[1] - ny],
      [a[0] - nx, a[1] - ny],
    ],
    color,
  );
}

function drawRailPost(g: Ctx, x: number, y: number): void {
  disc(g, x + 4, y + 2, 14, 5, 'rgba(50,28,10,0.35)', 1);
  // body
  px(g, x - 9, y - 34, 18, 36, '#3d2410');
  px(g, x - 7, y - 33, 14, 33, '#9a6432');
  px(g, x - 7, y - 33, 4, 33, '#c98f52');
  px(g, x + 3, y - 33, 4, 33, '#6f4624');
  px(g, x - 5, y - 20, 10, 2, '#7a4a22');
  // cap
  px(g, x - 12, y - 43, 24, 11, '#3d2410');
  px(g, x - 10, y - 41, 20, 8, '#e0aa62');
  px(g, x - 8, y - 40, 14, 3, '#f6d59c');
  px(g, x - 10, y - 35, 20, 2, '#a36a38');
}

function ropePoint(a: { x: number; y: number }, b: { x: number; y: number }, t: number, sag: number): { x: number; y: number } {
  const x = a.x + (b.x - a.x) * t;
  const y = a.y + (b.y - a.y) * t + Math.sin(t * Math.PI) * sag;
  return { x: Math.round(x), y: Math.round(y) };
}

function drawRope(g: Ctx, ax: number, ay: number, bx: number, by: number, sag: number): void {
  let prev = { x: ax, y: ay };
  for (let i = 1; i <= 24; i += 1) {
    const p = ropePoint({ x: ax, y: ay }, { x: bx, y: by }, i / 24, sag);
    const steps = Math.max(1, Math.round(Math.hypot(p.x - prev.x, p.y - prev.y) / 2));
    for (let k = 0; k < steps; k += 1) {
      const t = k / steps;
      const x = prev.x + (p.x - prev.x) * t;
      const y = prev.y + (p.y - prev.y) * t;
      px(g, x - 2, y, 5, 4, '#4a2f14');
      px(g, x - 1, y, 3, 2, i % 2 === 0 ? '#e8c088' : '#c49a5c');
    }
    prev = p;
  }
}

function drawRailing(g: Ctx): void {
  const postRows = [160, 336, 448, 560, 672];
  const posts: { left: { x: number; y: number }; right: { x: number; y: number } }[] = [];
  for (const y of postRows) {
    const ex = pierHalfWidth(y) - 16;
    posts.push({ left: { x: Math.round(PIER.cx - ex), y }, right: { x: Math.round(PIER.cx + ex), y } });
  }
  for (const side of ['left', 'right'] as const) {
    // ropes first (behind posts), attached near the top of each post
    for (let i = 0; i < posts.length - 1; i += 1) {
      const a = posts[i]![side];
      const b = posts[i + 1]![side];
      drawRope(g, a.x, a.y - 28, b.x, b.y - 28, 7);
    }
    for (const post of posts) drawRailPost(g, post[side].x, post[side].y);
  }
  // loose rope coil on the top-left post
  const c = posts[0]!.left;
  ring(g, c.x + 14, c.y - 4, 9, 6, 1, 0.75, '#e0b070');
  ring(g, c.x + 14, c.y - 4, 5, 2, 1, 0.75, '#8a5a30');
}

function drawBackground(g: Ctx): void {
  drawWater(g);
  const rand = seeded(555);
  // water plants & rocks (baked, outside the deck)
  drawRowboat(g, 148, 214);
  drawRock(g, 196, 552, 46, 26);
  drawRock(g, 1088, 568, 48, 26);
  drawRock(g, 1092, 184, 42, 22);
  drawRock(g, 212, 236, 38, 20);
  drawLilyPad(g, 112, 420, 27, 13, false, '#2a90b9');
  drawLilyPad(g, 166, 448, 21, 10, true, '#2a90b9');
  drawLilyPad(g, 84, 466, 18, 9, false, '#2a90b9');
  drawLilyPad(g, 202, 400, 15, 8, false, '#2a90b9');
  drawLilyPad(g, 74, 644, 25, 12, true, '#3ba7c2');
  drawLilyPad(g, 132, 670, 20, 10, false, '#3ba7c2');
  drawLilyPad(g, 100, 600, 15, 8, false, '#3ba7c2');
  drawLilyPad(g, 1148, 404, 27, 13, true, '#2a90b9');
  drawLilyPad(g, 1094, 430, 20, 10, false, '#2a90b9');
  drawLilyPad(g, 1204, 446, 18, 9, false, '#2a90b9');
  drawLilyPad(g, 1182, 634, 25, 12, false, '#3ba7c2');
  drawLilyPad(g, 1124, 664, 20, 10, true, '#3ba7c2');
  drawLilyPad(g, 1216, 594, 15, 8, false, '#3ba7c2');
  drawLilyPad(g, 112, 68, 23, 11, true, '#2279ad');
  drawLilyPad(g, 166, 88, 16, 8, false, '#2279ad');
  drawLilyPad(g, 1166, 62, 23, 11, false, '#2f87ae');
  drawLilyPad(g, 1118, 84, 16, 8, true, '#2f87ae');
  drawReeds(g, 46, 356, 7, rand);
  drawReeds(g, 70, 374, 5, rand);
  drawReeds(g, 1228, 352, 7, rand);
  drawReeds(g, 1204, 372, 5, rand);
  drawReeds(g, 62, 46, 6, rand);
  drawReeds(g, 1230, 688, 6, rand);
  // mooring posts standing in the water near the pier
  drawMoorPost(g, 236, 536, 44);
  drawMoorPost(g, 1044, 536, 44);
  drawMoorPost(g, 246, 306, 40);
  drawMoorPost(g, 1036, 302, 40);
  drawMoorPost(g, 376, 128, 40);
  drawMoorPost(g, 906, 128, 40);

  drawDeck(g);
  drawRailing(g);
}

// ================================================================ small textures

function drawGlow(g: Ctx, size: number): void {
  const r = size / 2;
  const grad = g.createRadialGradient(r, r, 0, r, r, r);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.35, 'rgba(255,255,255,0.55)');
  grad.addColorStop(0.7, 'rgba(255,255,255,0.16)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
}

function drawShadow(g: Ctx): void {
  disc(g, 32, 12, 28, 9, 'rgba(10,24,40,0.42)', 1);
  disc(g, 32, 12, 20, 6, 'rgba(10,24,40,0.3)', 1);
}

function drawSparkle(g: Ctx): void {
  px(g, 11, 2, 3, 20, '#ffffff');
  px(g, 2, 11, 20, 3, '#ffffff');
  px(g, 8, 8, 9, 9, '#ffffff');
  px(g, 9, 9, 7, 7, '#fff7cf');
  px(g, 10, 10, 5, 5, '#ffffff');
}

function drawWave(g: Ctx): void {
  px(g, 6, 5, 84, 5, 'rgba(255,255,255,0.9)');
  px(g, 20, 1, 40, 4, 'rgba(255,255,255,0.65)');
  px(g, 0, 8, 30, 3, 'rgba(255,255,255,0.5)');
  px(g, 62, 9, 32, 3, 'rgba(255,255,255,0.5)');
}

function drawFishShadow(g: Ctx): void {
  disc(g, 26, 12, 18, 8, 'rgba(6,34,58,0.85)', 1);
  poly(
    g,
    [
      [10, 12],
      [0, 3],
      [4, 12],
      [0, 21],
    ],
    'rgba(6,34,58,0.85)',
  );
  poly(
    g,
    [
      [24, 5],
      [32, 0],
      [32, 7],
    ],
    'rgba(6,34,58,0.8)',
  );
}

function drawRipple(g: Ctx): void {
  // blocky elliptical ring on water (white, tintable)
  ring(g, 36, 20, 32, 27, 1, 0.56, '#ffffff');
  ring(g, 36, 20, 22, 19, 1, 0.52, 'rgba(255,255,255,0.7)');
  ring(g, 36, 20, 12, 10, 1, 0.5, 'rgba(255,255,255,0.4)');
}

function drawDrop(g: Ctx): void {
  disc(g, 5, 9, 4, 4, '#bfeeff', 1);
  px(g, 4, 1, 3, 6, '#dff8ff');
  px(g, 3, 3, 2, 2, '#ffffff');
  px(g, 6, 7, 2, 2, 'rgba(255,255,255,0.85)');
}

function drawPuff(g: Ctx): void {
  disc(g, 20, 20, 16, 16, 'rgba(255,255,255,0.95)', 2);
  disc(g, 20, 20, 10, 10, 'rgba(255,255,255,0.5)', 2);
}

function drawSplash(g: Ctx): void {
  // 120 x 96 crown-shaped splash: central column + side sheets + droplets
  const cx = 60;
  const base = 84;
  // dark rim silhouette
  for (const [pts, color] of [
    [
      [
        [cx - 46, base],
        [cx - 40, 46],
        [cx - 30, 62],
        [cx - 24, 22],
        [cx - 12, 52],
        [cx - 4, 8],
        [cx + 6, 50],
        [cx + 16, 16],
        [cx + 24, 56],
        [cx + 34, 38],
        [cx + 44, base],
      ],
      '#1c6a96',
    ],
    [
      [
        [cx - 40, base],
        [cx - 35, 52],
        [cx - 27, 66],
        [cx - 20, 30],
        [cx - 10, 56],
        [cx - 3, 18],
        [cx + 5, 54],
        [cx + 14, 26],
        [cx + 21, 58],
        [cx + 30, 44],
        [cx + 38, base],
      ],
      '#9fe6fb',
    ],
    [
      [
        [cx - 30, base],
        [cx - 24, 62],
        [cx - 14, 70],
        [cx - 8, 42],
        [cx + 2, 64],
        [cx + 10, 38],
        [cx + 18, 66],
        [cx + 26, 58],
        [cx + 30, base],
      ],
      '#ffffff',
    ],
  ] as [readonly [number, number][], string][]) {
    poly(g, pts, color);
  }
  // foam base
  disc(g, cx, base, 50, 10, '#1c6a96', 2);
  disc(g, cx, base - 2, 46, 8, '#9fe6fb', 2);
  disc(g, cx, base - 4, 36, 5, '#ffffff', 2);
  // droplets
  for (const [dx, dy, big] of [
    [-52, 30, 0],
    [50, 26, 0],
    [-40, 10, 0],
    [38, 8, 1],
    [0, 2, 1],
    [-58, 58, 0],
    [58, 54, 0],
  ] as const) {
    disc(g, cx + dx, dy + 8, big ? 5 : 4, big ? 6 : 5, '#1c6a96', 1);
    disc(g, cx + dx, dy + 8, big ? 4 : 3, big ? 5 : 4, '#bff2ff', 1);
    px(g, cx + dx - 1, dy + 5, 2, 2, '#ffffff');
  }
}

// ================================================================ stands & rods

function drawStand(g: Ctx, rod: RodDef): void {
  const W = STAND_TEX_W;
  const H = STAND_TEX_H;
  // ground shadow
  disc(g, W / 2 + 2, H - 8, 30, 8, 'rgba(12,26,40,0.4)', 1);
  // back brace
  px(g, 22, 44, 6, 34, '#5a3418');
  px(g, 22, 44, 2, 34, '#8a5a30');
  // base crate: top face + front face (3D block)
  px(g, 6, 78, 54, 16, '#33200f');
  px(g, 8, 79, 50, 7, '#e0aa62');
  px(g, 8, 79, 50, 2, '#f6d59c');
  px(g, 8, 86, 50, 8, '#9a6230');
  px(g, 8, 86, 50, 2, '#6f441f');
  for (let i = 0; i < 4; i += 1) px(g, 14 + i * 12, 89, 2, 4, '#6f441f');
  // socket
  px(g, 19, 80, 12, 5, '#33200f');
  px(g, 21, 81, 8, 3, '#1c1108');
  // sign pole with gold ball
  px(g, 43, 20, 7, 62, '#33200f');
  px(g, 45, 21, 4, 60, '#c98f52');
  px(g, 45, 21, 1, 60, '#f0c680');
  px(g, 42, 14, 9, 8, '#33200f');
  px(g, 43, 15, 7, 6, '#ffd23f');
  px(g, 44, 16, 3, 2, '#fff3b0');
  // coloured number badge
  oct(g, 30, 22, 40, 32, 4, '#1c1108');
  oct(g, 32, 24, 36, 28, 3, rod.color);
  oct(g, 34, 24, 32, 6, 2, 'rgba(255,255,255,0.32)');
  px(g, 34, 48, 32, 4, 'rgba(0,0,0,0.2)');
  drawDigit(g, String(rod.number), 50, 39, 4, '#ffffff', '#231208');
  // little rope coil on the base
  ring(g, 14, 84, 6, 4, 1, 0.7, '#e0b070');
  ring(g, 14, 84, 3, 1, 1, 0.7, '#8a5a30');
}

function drawRod(g: Ctx, rod: RodDef): void {
  const W = ROD_TEX_W;
  const H = ROD_TEX_H;
  const pivotX = W / 2;
  // dark silhouette behind everything for contrast
  poly(
    g,
    [
      [pivotX - 9, H - 2],
      [pivotX - 9, H - 34],
      [pivotX + 8, 6],
      [pivotX + 3, 4],
      [pivotX - 14, H - 34],
      [pivotX - 14, H - 2],
    ],
    '#1c1108',
  );
  // grip handle (rod colour)
  px(g, pivotX - 8, H - 36, 16, 34, '#1c1108');
  px(g, pivotX - 6, H - 34, 12, 30, rod.color);
  px(g, pivotX - 6, H - 34, 4, 30, 'rgba(255,255,255,0.32)');
  px(g, pivotX + 3, H - 34, 3, 30, 'rgba(0,0,0,0.28)');
  // grip wraps
  for (let i = 0; i < 5; i += 1) px(g, pivotX - 6, H - 30 + i * 6, 12, 2, 'rgba(0,0,0,0.28)');
  // butt cap
  px(g, pivotX - 9, H - 6, 18, 6, '#1c1108');
  px(g, pivotX - 7, H - 5, 14, 4, '#d9b27a');
  // reel
  px(g, pivotX + 5, H - 44, 14, 16, '#1c1108');
  px(g, pivotX + 7, H - 42, 10, 12, '#9aa4b0');
  px(g, pivotX + 9, H - 40, 6, 4, '#e3e9f0');
  px(g, pivotX + 11, H - 34, 6, 5, '#5d6672');
  px(g, pivotX + 13, H - 37, 4, 4, '#ffd23f');
  // shaft
  poly(
    g,
    [
      [pivotX - 5, H - 34],
      [pivotX - 6, H - 34],
      [pivotX + 5, 12],
      [pivotX + 9, 12],
    ],
    '#3a2a1e',
  );
  poly(
    g,
    [
      [pivotX - 3, H - 34],
      [pivotX - 1, H - 34],
      [pivotX + 7, 12],
      [pivotX + 5, 12],
    ],
    '#8a7666',
  );
  // eyelets
  for (const [ex, ey] of [
    [pivotX + 1, H - 62],
    [pivotX + 4, 62],
    [pivotX + 6, 30],
  ] as const) {
    px(g, ex - 4, ey - 2, 8, 4, '#1c1108');
    px(g, ex - 2, ey - 1, 4, 2, '#ffe9a0');
  }
  // tip + dangling line curl
  px(g, pivotX + 4, 8, 6, 8, '#1c1108');
  px(g, pivotX + 5, 9, 4, 5, '#ff5a4a');
  px(g, ROD_TIP_X + 2, ROD_TIP_Y, 2, 14, '#f4f4f4');
  px(g, ROD_TIP_X, ROD_TIP_Y + 14, 4, 4, '#ffd23f');
  px(g, ROD_TIP_X + 1, ROD_TIP_Y + 18, 2, 6, '#e3e9f0');
  // small hanging lure near the grip for charm
  px(g, pivotX - 15, H - 26, 2, 12, '#f4f4f4');
  px(g, pivotX - 18, H - 14, 8, 8, '#1c1108');
  px(g, pivotX - 17, H - 13, 6, 6, '#ff5a4a');
  px(g, pivotX - 15, H - 11, 2, 2, '#ffffff');
}

// ================================================================ fish, bobber

function drawGoodFish(g: Ctx, variant: number): void {
  const palettes = [
    { body: '#3b82f6', belly: '#bfe3ff', fin: '#facc15', stripe: '#1d4ed8', outline: '#13224a' },
    { body: '#fbbf24', belly: '#fff3c4', fin: '#f97316', stripe: '#d97706', outline: '#4a2a08' },
    { body: '#fb923c', belly: '#ffe1b8', fin: '#f43f5e', stripe: '#c2410c', outline: '#4a1a08' },
  ];
  const p = palettes[variant % palettes.length]!;
  const cx = 30;
  const cy = 23;
  // tail fin (behind body)
  poly(g, [[15, 22], [2, 8], [7, 22], [2, 36]], p.outline);
  poly(g, [[16, 22], [5, 11], [9, 22], [5, 33]], p.fin);
  // top fin + bottom fin
  poly(g, [[24, 10], [33, 2], [40, 12]], p.outline);
  poly(g, [[26, 11], [33, 5], [38, 12]], p.fin);
  poly(g, [[26, 35], [32, 42], [37, 34]], p.outline);
  poly(g, [[27, 35], [32, 40], [35, 34]], p.fin);
  // body outline + body
  disc(g, cx, cy, 23, 16, p.outline, 2);
  disc(g, cx, cy, 21, 14, p.body, 2);
  disc(g, cx - 1, cy + 5, 17, 8, p.belly, 2);
  // stripes
  for (const sx of [22, 29, 36]) {
    px(g, sx, cy - 11, 4, 18, p.stripe);
    px(g, sx + 4, cy - 8, 2, 12, 'rgba(255,255,255,0.18)');
  }
  // highlight
  px(g, 20, cy - 12, 12, 3, 'rgba(255,255,255,0.45)');
  // gill + side fin
  px(g, 44, cy - 4, 2, 12, p.outline);
  poly(g, [[38, 24], [46, 30], [40, 32]], p.fin);
  // eye
  disc(g, 47, cy - 4, 6, 6, p.outline, 1);
  disc(g, 47, cy - 4, 4, 4, '#ffffff', 1);
  disc(g, 48, cy - 4, 2, 2, '#16213e', 1);
  px(g, 47, cy - 6, 1, 1, '#ffffff');
  // smile
  px(g, 48, 27, 6, 2, p.outline);
  px(g, 52, 25, 2, 2, p.outline);
  // bubbles
  disc(g, 56, 10, 2, 2, 'rgba(255,255,255,0.8)', 1);
  disc(g, 52, 4, 1, 1, 'rgba(255,255,255,0.7)', 1);
}

function drawEvilFish(g: Ctx): void {
  const cx = 34;
  const cy = 32;
  const outline = '#170a20';
  // spikes: dark outlines then bone fills
  const spikeTips: [number, number, number, number, number, number][] = [
    [16, 20, 6, 4, 20, 26],
    [24, 14, 16, 1, 28, 16],
    [34, 11, 33, 0, 40, 13],
    [45, 12, 50, 1, 54, 16],
    [54, 18, 66, 8, 60, 26],
    [18, 44, 8, 56, 24, 50],
    [28, 50, 26, 58, 36, 52],
    [40, 52, 44, 58, 48, 48],
    [50, 46, 64, 54, 56, 40],
  ];
  for (const [ax, ay, bx, by, dx, dy] of spikeTips) {
    poly(g, [[ax - 2, ay + 1], [bx, by], [dx + 2, dy + 1]], outline);
  }
  for (const [ax, ay, bx, by, dx, dy] of spikeTips) {
    poly(g, [[ax, ay], [bx + (bx < cx ? 3 : -3), by + 2], [dx, dy]], '#f6ead2');
  }
  // jagged tail
  poly(g, [[16, 30], [0, 10], [7, 28], [0, 50], [17, 38]], outline);
  poly(g, [[16, 32], [5, 16], [10, 30], [5, 45], [17, 36]], '#7a2550');
  px(g, 10, 24, 3, 14, '#a8325a');
  // body
  disc(g, cx, cy, 26, 21, outline, 2);
  disc(g, cx, cy, 24, 19, '#5b1d63', 2);
  disc(g, cx - 2, cy + 5, 20, 12, '#8e2a3a', 2);
  disc(g, cx - 4, cy + 9, 16, 7, '#b23a3e', 2);
  // dark scales / blotches
  for (const [sx, sy] of [
    [16, 20],
    [22, 36],
    [14, 32],
    [24, 24],
  ] as const) {
    px(g, sx, sy, 5, 3, '#3f1350');
    px(g, sx + 1, sy + 3, 3, 2, '#3f1350');
  }
  // glowing cheek cracks
  px(g, 14, 40, 8, 2, '#ff8a3c');
  px(g, 18, 42, 6, 2, '#ffd23f');
  // dorsal ridge spikes
  poly(g, [[26, 14], [30, 21], [34, 13]], '#d24a5a');
  poly(g, [[36, 13], [40, 21], [44, 14]], '#d24a5a');
  // angry eyes (slanted yellow with red slit pupils)
  poly(g, [[36, 21], [51, 26], [50, 33], [38, 29]], outline);
  poly(g, [[38, 23], [49, 27], [48, 31], [39, 28]], '#ffe14a');
  px(g, 42, 26, 4, 5, '#e02424');
  px(g, 43, 27, 2, 3, '#1a0610');
  poly(g, [[34, 17], [52, 24], [52, 20], [38, 14]], outline);
  poly(g, [[35, 17], [51, 23], [50, 20], [38, 15]], '#2a0f33');
  // second eye hint (nearer side)
  poly(g, [[54, 28], [60, 30], [58, 35], [53, 33]], '#ffe14a');
  px(g, 56, 30, 2, 4, '#1a0610');
  // mouth: dark maw with jagged teeth
  poly(g, [[36, 40], [60, 38], [58, 48], [40, 48]], outline);
  poly(g, [[39, 41], [57, 40], [55, 45], [42, 45]], '#2a0b1c');
  for (const tx of [40, 46, 52]) {
    poly(g, [[tx, 40], [tx + 4, 40], [tx + 2, 45]], '#fff8e8');
  }
  for (const tx of [43, 49, 55]) {
    poly(g, [[tx, 46], [tx + 3, 46], [tx + 1.5, 41.5]], '#fff8e8');
  }
  // tiny angry fin on the side
  poly(g, [[28, 38], [36, 46], [30, 48]], '#3f1350');
  poly(g, [[30, 40], [34, 44], [30, 45]], '#c73c58');
}

function drawBobber(g: Ctx): void {
  // 22 x 26, float bobbing on the water (top red cap / bottom white)
  px(g, 9, 0, 4, 6, '#3a1a10');
  px(g, 10, 0, 2, 5, '#ffd23f');
  disc(g, 11, 14, 9, 10, '#1c1108', 1);
  disc(g, 11, 14, 7, 8, '#ffffff', 1);
  // red top half
  g.save();
  g.beginPath();
  g.rect(2, 4, 18, 10);
  g.clip();
  disc(g, 11, 14, 7, 8, '#ef4444', 1);
  g.restore();
  px(g, 7, 9, 4, 3, 'rgba(255,255,255,0.65)');
  px(g, 5, 16, 12, 2, '#1c1108');
  px(g, 8, 21, 6, 2, 'rgba(0,0,0,0.25)');
}

// ================================================================ build all

export function buildTextures(scene: Phaser.Scene): void {
  canvasTexture(scene, TEX.bg, VIEW_W, VIEW_H, drawBackground);
  canvasTexture(scene, TEX.glow, 256, 256, (g) => drawGlow(g, 256));
  canvasTexture(scene, TEX.shadow, 64, 24, drawShadow);
  canvasTexture(scene, TEX.puff, 40, 40, drawPuff);
  canvasTexture(scene, TEX.sparkle, 24, 24, drawSparkle);
  canvasTexture(scene, TEX.wave, 96, 14, drawWave);
  canvasTexture(scene, TEX.fishShadow, 48, 24, drawFishShadow);
  canvasTexture(scene, TEX.ripple, 72, 40, drawRipple);
  canvasTexture(scene, TEX.splash, 120, 96, drawSplash);
  canvasTexture(scene, TEX.drop, 10, 14, drawDrop);
  canvasTexture(scene, TEX.bobber, 22, 26, drawBobber);
  canvasTexture(scene, TEX.evilFish, EVIL_FISH_TEX.w, EVIL_FISH_TEX.h, drawEvilFish);
  for (let v = 0; v < 3; v += 1) {
    canvasTexture(scene, TEX.goodFish(v), GOOD_FISH_TEX.w, GOOD_FISH_TEX.h, (g) => drawGoodFish(g, v));
  }
  // shared hero art: voxel canvases for Peach/Daisy/Bowser/Waluigi; Mario/Luigi are preloaded PNGs.
  for (const id of VOXEL_HEROES) {
    canvasTexture(scene, TEX.hero(id), HERO_TEX_W, HERO_TEX_H, (g) => drawHeroArt(g, id));
  }
  for (let n = 1; n <= ROD_COUNT; n += 1) {
    const rod = ROD_DEFS[n - 1]!;
    canvasTexture(scene, TEX.stand(n), STAND_TEX_W, STAND_TEX_H, (g) => drawStand(g, rod));
    canvasTexture(scene, TEX.rod(n), ROD_TEX_W, ROD_TEX_H, (g) => drawRod(g, rod));
  }
}

/** Extra helper re-exported for tests/tools that need a 3x5 digit without a Phaser texture. */
export const PIXEL_DIGIT_KEYS = Object.keys(DIGITS);
