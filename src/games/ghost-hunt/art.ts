import type { PlayerId } from '../../engine/types';
import { HERO_TEX_H, HERO_TEX_W, drawHeroArt, type HeroArtId } from '../platformer/hero-art';
import {
  BEAM_RANGE,
  GHOST_BOUNDS,
  GHOST_COLORS,
  OBSTACLES,
  PLAYER_SPRITE_H,
  PLAY_BOUNDS,
  SKY_H,
  SPAWNS,
  VIEW_H,
  VIEW_W,
  type GhostColor,
} from './rules';

/**
 * Texture keys for Ghost Hunt. Everything is procedural canvas art; Mario/Luigi reuse the shared
 * `/sprites/{mario,luigi}.png` photo sprites (loaded in the scene preload) and Peach/Daisy/Bowser/Waluigi
 * reuse the platformer's `drawHeroArt` voxels.
 */
export const TEX = {
  bg: 'gh-bg',
  glow: 'gh-glow',
  cone: (angleDeg: number) => `gh-beam-${angleDeg}`,
  fog: 'gh-fog',
  hero: (id: PlayerId) => `gh-hero-${id}`,
  ghost: (color: GhostColor, scared: boolean) => `gh-ghost-${color}${scared ? '-scared' : ''}`,
  net: 'gh-net',
  flashlight: 'gh-flashlight',
  chevron: 'gh-chevron',
  shadow: 'gh-shadow',
  firefly: 'gh-firefly',
  leaf: 'gh-leaf',
  bat: 'gh-bat',
  puff: 'gh-puff',
  spark: 'gh-spark',
  tomb: (variant: number) => `gh-tomb-${variant % 3}`,
  tree: 'gh-tree',
} as const;

type Ctx = CanvasRenderingContext2D;

export const HERO_DRAW_H = PLAYER_SPRITE_H;
export const GHOST_DRAW_W = 64;
export const GHOST_DRAW_H = 76;
export const NET_TEX_W = 108;
export const NET_TEX_H = 76;
/** Beam cone texture: origin sits at (BEAM_TEX_OX, BEAM_TEX_H / 2); the cone extends right. */
export const BEAM_TEX_OX = 20;
export const BEAM_TEX_W = BEAM_RANGE + 44;
export const BEAM_TEX_H = 2 * Math.ceil(BEAM_RANGE * Math.tan(Math.PI / 4)) + 40;

/** Glow radius (px) of the 256x256 radial glow texture at scale 1. */
export const GLOW_TEX_HALF = 128;

export const VOXEL_HEROES: readonly HeroArtId[] = ['peach', 'daisy', 'bowser', 'waluigi'];

export const HERO_TEX: Record<PlayerId, string> = {
  mario: 'mario',
  luigi: 'luigi',
  peach: TEX.hero('peach'),
  daisy: TEX.hero('daisy'),
  bowser: TEX.hero('bowser'),
  waluigi: TEX.hero('waluigi'),
};

/** World-space ambient glows baked into the night scene (moon, lit windows, porch + corner pumpkins). */
export interface AmbientGlow {
  x: number;
  y: number;
  radius: number;
  tint: number;
  alpha: number;
}

export const AMBIENT_GLOWS: readonly AmbientGlow[] = [
  { x: 1060, y: 54, radius: 98, tint: 0xa9c2ff, alpha: 0.34 },
  { x: 640, y: 56, radius: 60, tint: 0xffcf70, alpha: 0.3 },
  { x: 506, y: 70, radius: 48, tint: 0xffb44a, alpha: 0.32 },
  { x: 774, y: 70, radius: 48, tint: 0xffb44a, alpha: 0.32 },
  { x: 414, y: 54, radius: 40, tint: 0xffb44a, alpha: 0.28 },
  { x: 866, y: 54, radius: 40, tint: 0xffb44a, alpha: 0.28 },
  { x: 640, y: 102, radius: 44, tint: 0xffa63c, alpha: 0.36 },
  { x: 554, y: 112, radius: 52, tint: 0xff9a2e, alpha: 0.42 },
  { x: 726, y: 112, radius: 52, tint: 0xff9a2e, alpha: 0.42 },
  { x: 40, y: 690, radius: 56, tint: 0xff9a2e, alpha: 0.4 },
  { x: 1240, y: 690, radius: 56, tint: 0xff9a2e, alpha: 0.4 },
];

export const PROP_LABELS = { tomb: 3 } as const;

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
    const k = Math.sqrt(Math.max(0, 1 - (y * y) / (ry * ry)));
    const half = Math.round(rx * k);
    if (half <= 0) continue;
    g.fillRect(Math.round(cx - half), Math.round(cy + y), half * 2, step);
  }
}

function ring(g: Ctx, cx: number, cy: number, outer: number, inner: number, color: string): void {
  g.fillStyle = color;
  for (let y = -outer; y <= outer; y += 1) {
    const k = Math.sqrt(Math.max(0, 1 - (y * y) / (outer * outer)));
    const half = Math.round(outer * k);
    if (half <= 0) continue;
    const ky = Math.abs(y) < inner ? Math.sqrt(1 - (y * y) / (inner * inner)) : 0;
    const innerHalf = Math.round(inner * ky);
    if (innerHalf <= 0) {
      g.fillRect(Math.round(cx - half), Math.round(cy + y), half * 2, 1);
    } else {
      g.fillRect(Math.round(cx - half), Math.round(cy + y), half - innerHalf, 1);
      g.fillRect(Math.round(cx + innerHalf), Math.round(cy + y), half - innerHalf, 1);
    }
  }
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

/** Tiny 3x5 pixel font for RIP engravings. */
const PIXEL_LETTERS: Record<string, readonly string[]> = {
  R: ['XX.', 'X.X', 'XX.', 'X.X', 'X.X'],
  I: ['XXX', '.X.', '.X.', '.X.', 'XXX'],
  P: ['XX.', 'X.X', 'XX.', 'X..', 'X..'],
};

function pixelText(g: Ctx, text: string, x: number, y: number, scale: number, color: string): void {
  let cx = x;
  for (const ch of text) {
    const glyph = PIXEL_LETTERS[ch];
    if (glyph) {
      glyph.forEach((row, ry) => {
        for (let rx = 0; rx < row.length; rx += 1) {
          if (row[rx] === 'X') px(g, cx + rx * scale, y + ry * scale, scale, scale, color);
        }
      });
    }
    cx += 4 * scale;
  }
}

// ---------------------------------------------------------------- glow, cone, fog

function drawGlow(g: Ctx, size: number): void {
  const r = size / 2;
  const grad = g.createRadialGradient(r, r, 0, r, r, r);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.35, 'rgba(255,255,255,0.72)');
  grad.addColorStop(0.68, 'rgba(255,255,255,0.28)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
}

/** Soft-edged flashlight cone, origin at (BEAM_TEX_OX, BEAM_TEX_H/2), pointing right. */
function drawCone(g: Ctx, angleDeg: number, w: number, h: number): void {
  const img = g.createImageData(w, h);
  const data = img.data;
  const ox = BEAM_TEX_OX;
  const oy = Math.round(h / 2);
  const half = ((angleDeg / 2) * Math.PI) / 180;
  const softAng = (4.5 * Math.PI) / 180;
  const range = BEAM_RANGE;
  const len = range + 6;
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const dx = x - ox;
      const dy = y - oy;
      const dist = Math.hypot(dx, dy);
      if (dist > len) continue;
      const da = Math.abs(Math.atan2(dy, dx));
      if (da > half + softAng) continue;
      // Smooth angular edge: 1 inside the true half-angle, fading to 0 over the soft rim.
      const t = Math.min(1, Math.max(0, (half + softAng - da) / (2 * softAng)));
      const angular = t * t * (3 - 2 * t);
      // Radial falloff: bright at the torch, long smooth fade to the end of the beam.
      const rf = Math.min(1, Math.max(0, (range - dist) / (range * 0.52)));
      const radial = dist <= 10 ? 1 : Math.min(1, rf * 0.55 + 0.45) * (1 - Math.pow(dist / len, 6));
      const alpha = Math.max(0, Math.min(1, angular * radial));
      if (alpha <= 0.004) continue;
      const warm = Math.min(1, da / Math.max(0.001, half));
      const i = (y * w + x) * 4;
      data[i] = 255;
      data[i + 1] = Math.round(250 - warm * 26);
      data[i + 2] = Math.round(214 - warm * 70);
      data[i + 3] = Math.round(alpha * 255);
    }
  }
  g.putImageData(img, 0, 0);
}

function drawFog(g: Ctx, w: number, h: number): void {
  const rnd = seeded(9917);
  for (let i = 0; i < 9; i += 1) {
    const cx = 30 + rnd() * (w - 60);
    const cy = h / 2 + (rnd() - 0.5) * h * 0.35;
    const rx = 30 + rnd() * 34;
    const ry = 14 + rnd() * 16;
    g.globalAlpha = 0.12 + rnd() * 0.1;
    disc(g, cx, cy, rx, ry, '#cfd8ff', 2);
  }
  g.globalAlpha = 1;
}

// ---------------------------------------------------------------- graveyard backdrop

function drawTombInBackdrop(g: Ctx, x: number, y: number, s: number, tint = '#3b4560'): void {
  oct(g, x - 9 * s, y - 22 * s, 18 * s, 26 * s, 5 * s, '#141a2b');
  oct(g, x - 7 * s, y - 20 * s, 14 * s, 22 * s, 4 * s, tint);
  px(g, x - 4 * s, y - 15 * s, 8 * s, 2 * s, '#2a3147');
  px(g, x - 4 * s, y - 11 * s, 6 * s, 2 * s, '#2a3147');
}

function drawPumpkin(g: Ctx, cx: number, cy: number, s: number): void {
  // dark outline, orange body, blocky segments, stem, carved glowing face
  oct(g, cx - 18 * s, cy - 14 * s, 36 * s, 30 * s, 7 * s, '#2a1206');
  oct(g, cx - 16 * s, cy - 12 * s, 32 * s, 26 * s, 6 * s, '#e8781e');
  px(g, cx - 10 * s, cy - 10 * s, 6 * s, 22 * s, '#f79a34');
  px(g, cx + 2 * s, cy - 11 * s, 12 * s, 24 * s, '#c75c12');
  px(g, cx + 10 * s, cy - 6 * s, 4 * s, 16 * s, '#a94a0e');
  px(g, cx - 3 * s, cy - 19 * s, 6 * s, 6 * s, '#3f6a33');
  // face
  px(g, cx - 10 * s, cy - 4 * s, 6 * s, 6 * s, '#fff0a0');
  px(g, cx + 4 * s, cy - 4 * s, 6 * s, 6 * s, '#fff0a0');
  px(g, cx - 3 * s, cy + 3 * s, 6 * s, 3 * s, '#fff0a0');
  px(g, cx - 8 * s, cy + 6 * s, 4 * s, 3 * s, '#fff0a0');
  px(g, cx + 4 * s, cy + 6 * s, 4 * s, 3 * s, '#fff0a0');
  px(g, cx - 4 * s, cy + 9 * s, 8 * s, 2 * s, '#ffd86b');
}

function drawFenceRun(g: Ctx, x1: number, y1: number, x2: number, y2: number): void {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  const ux = dx / len;
  // stone base
  g.strokeStyle = '#101724';
  g.lineWidth = 10;
  g.beginPath();
  g.moveTo(x1, y1 + 8);
  g.lineTo(x2, y2 + 8);
  g.stroke();
  g.strokeStyle = '#2b3550';
  g.lineWidth = 6;
  g.beginPath();
  g.moveTo(x1, y1 + 8);
  g.lineTo(x2, y2 + 8);
  g.stroke();
  // iron rails
  for (const off of [-12, 2]) {
    g.strokeStyle = '#0c111d';
    g.lineWidth = 5;
    g.beginPath();
    g.moveTo(x1 + ux * 0, y1 + off);
    g.lineTo(x2, y2 + off);
    g.stroke();
    g.strokeStyle = '#3d4a6b';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(x1, y1 + off - 1);
    g.lineTo(x2, y2 + off - 1);
    g.stroke();
  }
  // posts / bars
  const step = 34;
  const count = Math.max(1, Math.round(len / step));
  for (let i = 0; i <= count; i += 1) {
    const t = i / count;
    const x = x1 + dx * t;
    const y = y1 + dy * t;
    px(g, x - 3, y - 24, 6, 38, '#0b101b');
    px(g, x - 1, y - 22, 2, 32, '#3d4a6b');
    // spear tip
    px(g, x - 5, y - 27, 10, 4, '#0b101b');
    px(g, x - 2, y - 31, 4, 5, '#0b101b');
    px(g, x - 1, y - 30, 2, 3, '#4a5880');
    if (i % 5 === 2) {
      // stone pillar with cap
      px(g, x - 10, y - 30, 20, 44, '#101724');
      px(g, x - 8, y - 28, 16, 40, '#39435f');
      px(g, x - 8, y - 30, 16, 5, '#4c5878');
      px(g, x - 8, y - 28, 4, 40, '#48546f');
      px(g, x + 3, y - 28, 5, 40, '#252d44');
    }
  }
}

function drawBackdrop(g: Ctx): void {
  const rnd = seeded(20261031);
  const W = VIEW_W;
  const H = VIEW_H;

  // --- sky gradient (deep indigo -> violet)
  const sky = g.createLinearGradient(0, 0, 0, SKY_H + 18);
  sky.addColorStop(0, '#0c0a24');
  sky.addColorStop(0.55, '#1d1546');
  sky.addColorStop(1, '#3a2160');
  g.fillStyle = sky;
  g.fillRect(0, 0, W, SKY_H + 18);

  // stars
  for (let i = 0; i < 90; i += 1) {
    const x = rnd() * W;
    const y = 4 + rnd() * 78;
    const s = rnd() < 0.25 ? 2 : 1;
    g.globalAlpha = 0.35 + rnd() * 0.6;
    px(g, x, y, s, s, rnd() < 0.2 ? '#ffe9a8' : '#dfe6ff');
  }
  g.globalAlpha = 1;

  // moon + halo
  disc(g, 1060, 54, 54, 54, 'rgba(170,190,255,0.16)');
  disc(g, 1060, 54, 46, 46, 'rgba(200,214,255,0.22)');
  disc(g, 1060, 54, 38, 38, '#fff3b8');
  disc(g, 1060, 54, 34, 34, '#fff8d6');
  // blocky craters
  oct(g, 1046, 40, 12, 10, 3, '#e8d792');
  oct(g, 1068, 58, 14, 12, 4, '#e2cf88');
  oct(g, 1052, 66, 8, 7, 2, '#eadb9c');
  oct(g, 1072, 38, 7, 6, 2, '#eadb9c');

  // distant crooked hills
  g.fillStyle = '#181338';
  for (let x = 0; x < W; x += 38) {
    const h = 18 + Math.sin(x * 0.013) * 8 + rnd() * 10;
    g.fillRect(x, SKY_H - h, 40, h + 6);
  }

  // small distant trees + mausoleum silhouettes in the sky strip
  px(g, 248, 46, 8, 56, '#14102c');
  px(g, 236, 38, 32, 5, '#14102c');
  px(g, 230, 28, 10, 12, '#14102c');
  px(g, 252, 20, 10, 16, '#14102c');
  px(g, 266, 30, 10, 10, '#14102c');
  px(g, 1028, 52, 8, 52, '#14102c');
  px(g, 1016, 44, 32, 5, '#14102c');
  px(g, 1018, 30, 8, 14, '#14102c');
  px(g, 1034, 22, 8, 22, '#14102c');
  px(g, 74, 76, 118, 40, '#1c1838');
  px(g, 66, 68, 134, 10, '#241f46');
  px(g, 104, 50, 58, 20, '#1c1838');
  px(g, 96, 58, 74, 12, '#241f46');
  px(g, 122, 86, 22, 30, '#0e0c20');
  px(g, 1104, 80, 110, 36, '#1c1838');
  px(g, 1096, 72, 126, 10, '#241f46');
  px(g, 1130, 56, 58, 18, '#1c1838');
  px(g, 1158, 88, 20, 28, '#0e0c20');

  // --- haunted house facade along the top (base y = 116)
  const baseY = 116;
  // side wings
  px(g, 344, 64, 120, baseY - 64, '#241d3c');
  px(g, 816, 64, 120, baseY - 64, '#241d3c');
  px(g, 336, 58, 136, 10, '#15112a');
  px(g, 808, 58, 136, 10, '#15112a');
  // main body
  px(g, 452, 44, 376, baseY - 44, '#2e2549');
  px(g, 452, 44, 376, 8, '#3d315f');
  for (let x = 460; x < 828; x += 28) px(g, x, 54, 3, baseY - 56, '#241d3c');
  for (let y = 64; y < baseY; y += 18) px(g, 452, y, 376, 2, '#241d3c');
  // main gable roof (stepped blocky)
  for (let i = 0; i < 12; i += 1) {
    const w = 420 - i * 30;
    px(g, 640 - w / 2, 42 - i * 3.4, w, 5, i % 2 === 0 ? '#171230' : '#1d1738');
  }
  px(g, 640, 2, 6, 12, '#171230');
  // steps
  px(g, 560, 104, 160, 12, '#3a3355');
  px(g, 548, 112, 184, 6, '#262040');
  // wing roofs (crooked)
  for (let i = 0; i < 7; i += 1) {
    px(g, 344 + i * 8, 62 - i * 5, 120 - i * 16, 6, i % 2 === 0 ? '#171230' : '#1d1738');
    px(g, 816 + i * 8, 62 - i * 5, 120 - i * 16, 6, i % 2 === 0 ? '#171230' : '#1d1738');
  }
  // tilted tower left of centre
  px(g, 478, 10, 58, 54, '#352b54');
  px(g, 472, 6, 70, 10, '#171230');
  px(g, 484, 2, 46, 6, '#1d1738');
  px(g, 498, -4, 24, 8, '#241d3c');
  px(g, 500, 22, 16, 20, '#1a1530');
  px(g, 503, 25, 10, 14, '#ffd66b');
  px(g, 503, 30, 10, 2, '#a8611e');
  px(g, 507, 25, 2, 14, '#a8611e');
  px(g, 508, 22, 1, 26, '#171230');
  // crooked chimney right
  px(g, 760, 6, 22, 42, '#2a2144');
  px(g, 754, 2, 34, 8, '#171230');
  px(g, 760, 10, 22, 3, '#171230');
  // creepers hanging from roof
  for (let i = 0; i < 14; i += 1) {
    const x = 372 + rnd() * 540;
    const h = 8 + rnd() * 18;
    px(g, x, 46 + rnd() * 10, 3, h, '#2f6a4a');
    px(g, x - 2, 46 + rnd() * 6, 2, h * 0.5, '#3f8a5c');
  }
  // glowing windows (frames + warm panes + mullions)
  const wins: [number, number, number, number][] = [
    [494, 58, 28, 34],
    [752, 58, 28, 34],
    [402, 42, 22, 26],
    [852, 42, 22, 26],
    [620, 40, 32, 32],
    [562, 72, 22, 24],
    [696, 72, 22, 24],
  ];
  for (const [wx, wy, ww, wh] of wins) {
    px(g, wx - 4, wy - 4, ww + 8, wh + 8, '#171230');
    px(g, wx, wy, ww, wh, '#ffd66b');
    px(g, wx, wy + wh * 0.55, ww, wh * 0.45, '#f2a43a');
    px(g, wx + ww / 2 - 1, wy, 3, wh, '#171230');
    px(g, wx, wy + wh / 2 - 1, ww, 3, '#171230');
    px(g, wx + 3, wy + 3, Math.max(4, ww * 0.28), 4, '#fff2b0');
    // shutters
    px(g, wx - 9, wy - 2, 5, wh + 4, '#231a3d');
    px(g, wx + ww + 4, wy - 2, 5, wh + 4, '#231a3d');
  }
  // big arched front door
  px(g, 616, 82, 48, 34, '#171230');
  px(g, 620, 86, 40, 30, '#4a2f22');
  px(g, 624, 82, 32, 6, '#5c3a28');
  px(g, 633, 98, 14, 18, '#2b1a12');
  px(g, 640, 104, 4, 4, '#ffd66b');
  px(g, 630, 90, 20, 4, '#ffcf6b');
  // brackets + porch lantern
  px(g, 610, 76, 60, 5, '#171230');
  px(g, 632, 70, 16, 6, '#241d3c');
  px(g, 636, 74, 8, 8, '#ffe28a');

  // --- graveyard ground
  const ground = g.createLinearGradient(0, SKY_H, 0, H);
  ground.addColorStop(0, '#1d3c40');
  ground.addColorStop(0.5, '#173136');
  ground.addColorStop(1, '#11262f');
  g.fillStyle = ground;
  g.fillRect(0, SKY_H, W, H - SKY_H);

  // blocky grass tiles / patches
  for (let y = SKY_H + 10; y < H; y += 24) {
    for (let x = 0; x < W; x += 24) {
      const r = rnd();
      if (r < 0.16) px(g, x, y, 24, 24, '#1a383c');
      else if (r < 0.3) px(g, x, y, 24, 24, '#153036');
      else if (r < 0.36) px(g, x, y, 24, 24, '#1f4244');
    }
  }
  // dirt/moss speckles + grass tufts
  for (let i = 0; i < 320; i += 1) {
    const x = rnd() * W;
    const y = SKY_H + 14 + rnd() * (H - SKY_H - 14);
    const r = rnd();
    if (r < 0.5) {
      px(g, x, y, 2, 4, '#2a5a4f');
      px(g, x + 3, y + 1, 2, 3, '#2a5a4f');
      px(g, x - 3, y + 1, 2, 3, '#234c46');
    } else if (r < 0.8) {
      px(g, x, y, 4, 2, '#243f4a');
    } else {
      px(g, x, y, 2, 2, '#4b6a6a');
    }
  }
  // dirt patches
  const patches: [number, number, number, number][] = [
    [250, 300, 90, 46],
    [940, 340, 100, 50],
    [330, 560, 110, 44],
    [860, 560, 120, 46],
    [520, 250, 70, 30],
  ];
  for (const [x, y, w, h] of patches) {
    oct(g, x, y, w, h, 12, '#21363c');
    oct(g, x + 6, y + 5, w - 12, h - 12, 10, '#2a4144');
    for (let i = 0; i < 8; i += 1) px(g, x + 10 + rnd() * (w - 24), y + 8 + rnd() * (h - 20), 5, 4, '#1b2f35');
  }

  // cobblestone cross paths + central plaza
  const cobble = (x: number, y: number, w: number, h: number, tone = 0): void => {
    px(g, x, y, w, h, '#141c2c');
    const cw = 22;
    const ch = 16;
    for (let cy = y + 2; cy < y + h - 2; cy += ch) {
      const rowIdx = Math.floor((cy - y) / ch);
      const offset = rowIdx % 2 === 0 ? 0 : 11;
      for (let cx = x + 2 - offset; cx < x + w - 2; cx += cw) {
        const x0 = Math.max(x + 2, cx);
        const x1 = Math.min(x + w - 2, cx + cw - 3);
        if (x1 - x0 < 4) continue;
        const v = rnd();
        const base = v < 0.28 ? '#3b4760' : v < 0.52 ? '#333e56' : v < 0.72 ? '#414e6a' : v < 0.88 ? '#2e384e' : '#4a5875';
        px(g, x0, cy, x1 - x0, ch - 3, base);
        px(g, x0, cy, x1 - x0, 2, '#566583');
        px(g, x0, cy + ch - 5, x1 - x0, 2, '#232c42');
        if (v > 0.8) px(g, x0 + 3, cy + 4, 4, 2, '#3f6a55');
        if (tone > 0 && v < 0.2) px(g, x0 + 6, cy + 5, 6, 3, '#586885');
      }
    }
  };
  // horizontal avenue
  cobble(44, 384, W - 88, 92, 1);
  // vertical lane from the house steps to the plaza and on to the bottom fence
  cobble(596, 116, 88, 270, 1);
  cobble(596, 474, 88, 222, 1);
  // central plaza disc
  px(g, 640 - 122, 430 - 122, 244, 244, '#141c2c');
  // carve corners off the square to fake a blocky octagon
  for (const [dx, dy] of [
    [-122, -122],
    [122 - 30, -122],
    [-122, 122 - 30],
    [122 - 30, 122 - 30],
  ]) {
    // (corner blocks already covered by grass? repaint small grass corners)
    px(g, 640 + dx, 430 + dy, 30, 30, '#173136');
  }
  px(g, 640 - 116, 430 - 122, 232, 244, '#141c2c');
  px(g, 640 - 122, 430 - 116, 244, 232, '#141c2c');
  px(g, 640 - 116, 430 - 116, 232, 232, '#182033');
  // cobbles inside octagon
  for (let cy = 430 - 114; cy < 430 + 114; cy += 17) {
    for (let cx = 640 - 114; cx < 640 + 114; cx += 24) {
      const dx = cx + 10 - 640;
      const dy = cy + 6 - 430;
      if (Math.abs(dx) + Math.abs(dy) > 148) continue;
      const v = rnd();
      const base = v < 0.3 ? '#3c4862' : v < 0.55 ? '#344058' : v < 0.8 ? '#44516c' : '#2f3a50';
      px(g, cx, cy, 21, 14, base);
      px(g, cx, cy, 21, 2, '#5a6a8a');
      px(g, cx, cy + 12, 21, 2, '#222b41');
    }
  }
  // glowing rune circle in the plaza centre (subtle)
  ring(g, 640, 430, 78, 72, '#2c3a58');
  ring(g, 640, 430, 50, 46, '#2c3a58');
  for (let i = 0; i < 8; i += 1) {
    const a = (i / 8) * Math.PI * 2;
    px(g, 640 + Math.cos(a) * 64 - 3, 430 + Math.sin(a) * 64 - 3, 6, 6, '#3e5378');
  }

  // --- boundary walls + fences (playable region edges)
  drawFenceRun(g, 16, 128, 16, 688);
  drawFenceRun(g, W - 16, 128, W - 16, 688);
  drawFenceRun(g, 16, 704, W - 16, 704);
  // top edge: low stone wall between yard and graveyard, with gate gap at the lane
  for (let x = 20; x < W - 20; x += 44) {
    if (x > 584 && x < 660) continue;
    px(g, x, 112, 44, 14, '#101724');
    px(g, x + 2, 114, 40, 9, '#333d58');
    px(g, x + 2, 114, 40, 2, '#4a5777');
    px(g, x + 2, 121, 40, 2, '#232b42');
  }
  // gate posts
  for (const gx of [586, 694]) {
    px(g, gx - 10, 100, 20, 26, '#101724');
    px(g, gx - 8, 102, 16, 22, '#3d4866');
    px(g, gx - 8, 102, 16, 3, '#55648a');
    px(g, gx - 5, 96, 10, 6, '#101724');
  }

  // --- non-solid graveyard dressing inside the field (kept low contrast so gameplay reads)
  const graveSpots: [number, number, number][] = [
    [236, 178, 0.9],
    [338, 236, 0.8],
    [936, 182, 0.85],
    [1024, 262, 0.8],
    [250, 636, 0.9],
    [572, 664, 0.85],
    [700, 664, 0.85],
    [1000, 604, 0.9],
    [248, 500, 0.75],
    [1078, 420, 0.8],
    [196, 350, 0.8],
    [1092, 590, 0.7],
  ];
  for (const [x, y, s] of graveSpots) {
    px(g, x - 13 * s, y + 1, 26 * s, 5, 'rgba(6,10,18,0.55)');
    drawTombInBackdrop(g, x, y, s);
  }
  // tiny crosses
  for (const [x, y] of [
    [286, 214],
    [984, 216],
    [306, 600],
    [972, 646],
  ]) {
    px(g, x - 2, y - 20, 4, 24, '#3c4662');
    px(g, x - 7, y - 14, 14, 4, '#3c4662');
    px(g, x - 2, y - 19, 2, 22, '#57648a');
    px(g, x - 8, y + 2, 16, 3, 'rgba(6,10,18,0.5)');
  }
  // grass tufts + small glowing mushrooms + bones/pebbles near edges
  for (let i = 0; i < 26; i += 1) {
    const x = 40 + rnd() * (W - 80);
    const y = 136 + rnd() * 548;
    // keep the chase lanes readable
    if (Math.abs(x - 640) < 110 && (y < 390 || y > 470)) continue;
    if (y > 390 && y < 470) continue;
    if (rnd() < 0.55) {
      px(g, x, y, 2, 5, '#3b7a68');
      px(g, x + 3, y - 2, 2, 7, '#3b7a68');
      px(g, x - 3, y + 1, 2, 4, '#2e6158');
    } else {
      px(g, x, y, 6, 3, '#c9d2e8');
      px(g, x + 5, y, 3, 3, '#c9d2e8');
      px(g, x - 3, y + 1, 3, 3, '#c9d2e8');
    }
  }
  // leaf drifts
  const leafDrift: [number, number, string][] = [
    [176, 448, '#d97a2e'],
    [172, 462, '#b85a22'],
    [1084, 452, '#c9642a'],
    [1096, 466, '#e0903a'],
    [516, 596, '#b8602a'],
    [766, 258, '#cc7a34'],
    [350, 320, '#a3562a'],
    [924, 540, '#d07a30'],
  ];
  for (const [x, y, col] of leafDrift) {
    px(g, x, y, 10, 6, col);
    px(g, x + 3, y + 5, 7, 3, '#8a4a20');
  }

  // corner pumpkins + porch pumpkins (decorative, glowing faces)
  drawPumpkin(g, 554, 112, 0.72);
  drawPumpkin(g, 726, 112, 0.72);
  drawPumpkin(g, 40, 690, 0.95);
  drawPumpkin(g, 1240, 690, 0.95);
  drawPumpkin(g, 116, 682, 0.6);
  drawPumpkin(g, 1166, 682, 0.6);

  // cobwebs on house corners
  const web = (cx: number, cy: number, size: number): void => {
    for (let i = 0; i < 5; i += 1) {
      const a = ((90 - i * 22.5) * Math.PI) / 180;
      px(g, cx, cy, 1, 1, '#cfd8ee');
      g.strokeStyle = 'rgba(200,212,235,0.45)';
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(cx, cy);
      g.lineTo(cx + Math.cos(a) * size, cy - Math.sin(a) * size);
      g.stroke();
    }
    g.strokeStyle = 'rgba(200,212,235,0.32)';
    for (const r of [size * 0.4, size * 0.7, size * 0.95]) {
      g.beginPath();
      g.arc(cx, cy, r, Math.PI / 2 - (65 * Math.PI) / 180, Math.PI / 2 + 0.02);
      g.stroke();
    }
  };
  web(338, 50, 34);
  web(940, 50, 34);
  // static bats in the sky
  const bat = (cx: number, cy: number, s: number): void => {
    px(g, cx - 2 * s, cy - 2 * s, 4 * s, 4 * s, '#0e0a20');
    px(g, cx - 9 * s, cy - 4 * s, 7 * s, 3 * s, '#0e0a20');
    px(g, cx + 2 * s, cy - 4 * s, 7 * s, 3 * s, '#0e0a20');
    px(g, cx - 12 * s, cy - 2 * s, 3 * s, 2 * s, '#0e0a20');
    px(g, cx + 9 * s, cy - 2 * s, 3 * s, 2 * s, '#0e0a20');
    px(g, cx - 3 * s, cy - 5 * s, 2 * s, 2 * s, '#0e0a20');
    px(g, cx + 1 * s, cy - 5 * s, 2 * s, 2 * s, '#0e0a20');
  };
  bat(170, 28, 1);
  bat(318, 18, 0.8);
  bat(964, 26, 1);
  bat(1166, 36, 0.9);
  bat(760, 20, 0.7);
}

// ---------------------------------------------------------------- solid props

function drawTombstone(g: Ctx, variant: number): void {
  const W = 76;
  const H = 104;
  const palettes = [
    { main: '#8b96b0', light: '#aeb9d2', shade: '#5c6884', dark: '#1a2033', moss: '#4f8a5e' },
    { main: '#9aa0b4', light: '#bcc3d6', shade: '#6a7088', dark: '#1c2130', moss: '#5f8f5a' },
    { main: '#7f93ac', light: '#a2b6cd', shade: '#52657f', dark: '#151d2e', moss: '#4a7f6b' },
  ];
  const p = palettes[variant % 3]!;
  // dirt mound
  oct(g, 4, H - 16, W - 8, 14, 6, p.dark);
  oct(g, 7, H - 15, W - 14, 11, 5, '#3a3348');
  px(g, 12, H - 15, 18, 4, p.moss);
  px(g, 46, H - 15, 16, 3, p.moss);
  // silhouette
  if (variant % 3 === 1) {
    // rounded slab with shoulders
    oct(g, 12, 22, 52, 70, 8, p.dark);
    px(g, 18, 14, 40, 12, p.dark);
    px(g, 26, 8, 24, 8, p.dark);
    oct(g, 16, 26, 44, 62, 6, p.main);
    px(g, 22, 18, 32, 10, p.main);
    px(g, 28, 12, 20, 7, p.main);
  } else if (variant % 3 === 2) {
    // tall slab with peaked top
    oct(g, 14, 16, 48, 76, 6, p.dark);
    px(g, 22, 10, 32, 8, p.dark);
    px(g, 34, 4, 8, 8, p.dark);
    oct(g, 18, 20, 40, 68, 4, p.main);
    px(g, 25, 13, 26, 8, p.main);
    px(g, 36, 7, 4, 7, p.main);
  } else {
    // classic rounded headstone
    oct(g, 10, 20, 56, 72, 12, p.dark);
    oct(g, 17, 10, 42, 14, 8, p.dark);
    oct(g, 14, 24, 48, 64, 10, p.main);
    oct(g, 20, 14, 36, 12, 7, p.main);
  }
  // blocky lighting
  if (variant % 3 === 1) {
    px(g, 17, 26, 5, 56, p.light);
    px(g, 22, 20, 24, 4, p.light);
    px(g, 54, 30, 5, 52, p.shade);
    px(g, 24, 84, 32, 4, p.shade);
  } else if (variant % 3 === 2) {
    px(g, 19, 22, 5, 60, p.light);
    px(g, 26, 15, 18, 3, p.light);
    px(g, 52, 26, 5, 56, p.shade);
    px(g, 40, 84, 16, 4, p.shade);
  } else {
    px(g, 15, 28, 5, 54, p.light);
    px(g, 22, 15, 28, 4, p.light);
    px(g, 56, 32, 5, 50, p.shade);
    px(g, 26, 84, 28, 4, p.shade);
  }
  // cracks
  px(g, 24 + (variant % 3) * 10, 70, 3, 12, p.shade);
  px(g, 27 + (variant % 3) * 10, 78, 4, 3, p.shade);
  // moss base
  px(g, 14, 82, 10, 5, p.moss);
  px(g, 50, 84, 8, 4, p.moss);
  // engraving RIP (with chiselled shadow)
  const ripX = variant % 3 === 1 ? 24 : variant % 3 === 2 ? 27 : 25;
  const ripY = variant % 3 === 1 ? 36 : variant % 3 === 2 ? 34 : 38;
  pixelText(g, 'RIP', ripX + 1, ripY + 2, 3, p.light);
  pixelText(g, 'RIP', ripX, ripY, 3, p.dark);
  // little engraved line under
  px(g, ripX + 2, ripY + 22, 34, 3, p.shade);
  px(g, ripX + 2, ripY + 22, 34, 1, p.dark);
}

function drawDeadTree(g: Ctx): void {
  const W = 124;
  const H = 164;
  const bark = '#2a2238';
  const barkLight = '#4a3c5e';
  const barkShade = '#191426';
  // ground shadow + roots
  disc(g, W / 2, H - 8, 42, 9, 'rgba(4,6,14,0.55)', 2);
  // trunk (stepped, leaning slightly)
  const seg = (x: number, y: number, w: number, h: number): void => {
    px(g, x, y, w, h, barkShade);
  };
  seg(44, H - 30, 38, 30);
  px(g, 48, H - 30, 30, 26, bark);
  px(g, 52, H - 30, 8, 24, barkLight);
  px(g, 70, H - 26, 8, 22, '#221b30');
  // roots
  px(g, 24, H - 16, 24, 8, bark);
  px(g, 78, H - 18, 24, 8, bark);
  px(g, 30, H - 12, 16, 5, barkShade);
  px(g, 84, H - 13, 14, 5, barkShade);
  // upper trunk
  px(g, 50, 68, 28, 66, barkShade);
  px(g, 53, 68, 22, 64, bark);
  px(g, 57, 68, 6, 60, barkLight);
  px(g, 69, 72, 5, 54, '#221b30');
  // branches (left low, right mid, left high, right high, top)
  // left big branch
  px(g, 8, 60, 46, 12, barkShade);
  px(g, 11, 62, 40, 8, bark);
  px(g, 12, 44, 12, 20, bark);
  px(g, 14, 30, 8, 18, bark);
  px(g, 28, 42, 10, 20, bark);
  px(g, 38, 36, 8, 16, bark);
  // right big branch
  px(g, 74, 46, 44, 12, barkShade);
  px(g, 76, 48, 38, 8, bark);
  px(g, 102, 34, 10, 20, bark);
  px(g, 106, 20, 8, 18, bark);
  px(g, 86, 28, 10, 20, bark);
  px(g, 80, 18, 8, 16, bark);
  // middle twigs
  px(g, 42, 30, 12, 8, bark);
  px(g, 36, 22, 6, 14, bark);
  px(g, 70, 26, 12, 8, bark);
  px(g, 78, 14, 6, 16, bark);
  px(g, 60, 14, 8, 22, bark);
  px(g, 58, 4, 6, 14, bark);
  px(g, 64, 2, 10, 6, bark);
  // bark texture
  px(g, 56, 86, 4, 18, '#3a2f4e');
  px(g, 60, 110, 4, 16, '#3a2f4e');
  px(g, 54, 130, 4, 10, '#3a2f4e');
  // spooky carved face in the trunk
  px(g, 56, 92, 7, 8, '#120e1e');
  px(g, 66, 92, 7, 8, '#120e1e');
  px(g, 58, 96, 4, 3, '#ffb347');
  px(g, 68, 96, 4, 3, '#ffb347');
  px(g, 60, 106, 10, 6, '#120e1e');
  px(g, 62, 108, 2, 4, '#ffb347');
  px(g, 66, 108, 2, 4, '#ffb347');
  // hanging leaf + cobweb strand
  px(g, 26, 56, 5, 5, '#c9762e');
  px(g, 98, 46, 5, 5, '#b8602a');
  px(g, 94, 30, 4, 4, '#d98a3a');
}

// ---------------------------------------------------------------- heroes, ghosts, net, FX

function drawGhost(g: Ctx, color: GhostColor, scared: boolean): void {
  const pal =
    color === 'cyan'
      ? { outline: '#0e2a3d', main: '#9ff3ff', light: '#e2fdff', shade: '#5fc4e0', deep: '#3c9ec0' }
      : color === 'lilac'
        ? { outline: '#2a1a45', main: '#d9b8ff', light: '#f3e6ff', shade: '#a67fe0', deep: '#7d59b8' }
        : { outline: '#1d2440', main: '#f4f7ff', light: '#ffffff', shade: '#c7d3ee', deep: '#9aa9cc' };

  // soft tail wisps at the bottom (blocky, wavy)
  oct(g, 14, 54, 36, 20, 6, pal.outline);
  px(g, 18, 60, 8, 16, pal.outline);
  px(g, 28, 62, 8, 14, pal.outline);
  px(g, 38, 60, 8, 16, pal.outline);
  // arms (raised when scared)
  if (scared) {
    oct(g, 1, 26, 14, 12, 4, pal.outline);
    oct(g, 49, 26, 14, 12, 4, pal.outline);
    oct(g, 3, 28, 10, 8, 3, pal.main);
    oct(g, 51, 28, 10, 8, 3, pal.main);
  } else {
    oct(g, 2, 38, 13, 10, 4, pal.outline);
    oct(g, 49, 38, 13, 10, 4, pal.outline);
    oct(g, 4, 40, 9, 6, 3, pal.main);
    oct(g, 51, 40, 9, 6, 3, pal.main);
  }
  // body silhouette (outline) — blocky dome
  oct(g, 8, 10, 48, 52, 12, pal.outline);
  oct(g, 13, 5, 38, 10, 8, pal.outline);
  // body fill
  oct(g, 11, 12, 42, 46, 10, pal.main);
  oct(g, 16, 8, 32, 8, 6, pal.main);
  // blocky shading + highlights
  px(g, 14, 16, 10, 14, pal.light);
  px(g, 18, 12, 12, 4, pal.light);
  px(g, 45, 16, 7, 34, pal.shade);
  px(g, 38, 50, 12, 6, pal.shade);
  px(g, 14, 50, 12, 5, pal.shade);
  px(g, 38, 14, 5, 8, pal.shade);
  // wisps fill
  px(g, 20, 62, 5, 10, pal.main);
  px(g, 30, 64, 5, 9, pal.shade);
  px(g, 40, 62, 5, 10, pal.main);

  if (!scared) {
    // cute dark square eyes with sparkle
    oct(g, 20, 28, 9, 11, 2, '#141a2e');
    oct(g, 35, 28, 9, 11, 2, '#141a2e');
    px(g, 22, 30, 2, 2, '#ffffff');
    px(g, 37, 30, 2, 2, '#ffffff');
    // little 'o' mouth + tiny fangs
    oct(g, 28, 43, 8, 7, 2, '#141a2e');
    px(g, 29, 42, 2, 3, '#ffffff');
    px(g, 33, 42, 2, 3, '#ffffff');
    // blush
    px(g, 15, 40, 4, 3, 'rgba(255,150,180,0.6)');
    px(g, 45, 40, 4, 3, 'rgba(255,150,180,0.6)');
  } else {
    // scared: wide white eyes with small pupils, big open mouth, fangs, sweat drop
    oct(g, 19, 26, 11, 13, 2, '#141a2e');
    oct(g, 34, 26, 11, 13, 2, '#141a2e');
    px(g, 21, 28, 7, 9, '#ffffff');
    px(g, 36, 28, 7, 9, '#ffffff');
    px(g, 23, 31, 3, 4, '#141a2e');
    px(g, 38, 31, 3, 4, '#141a2e');
    // raised brows
    px(g, 19, 22, 10, 3, '#141a2e');
    px(g, 35, 22, 10, 3, '#141a2e');
    // big 'O' mouth with fangs
    oct(g, 26, 42, 12, 12, 3, '#141a2e');
    px(g, 29, 45, 6, 6, '#5a1e34');
    px(g, 28, 42, 2, 4, '#ffffff');
    px(g, 34, 42, 2, 4, '#ffffff');
    // sweat drop
    oct(g, 48, 18, 6, 9, 2, '#8fe0ff');
    px(g, 50, 15, 2, 4, '#8fe0ff');
    px(g, 49, 20, 2, 3, '#ffffff');
  }
}

/**
 * Blocky fish net pointing right: grip near (8, 38), wooden handle to x≈58, octagonal hoop centred at
 * (76, 38) with pale mesh. The scene sets origin (0.08, 0.5) and rotates it toward the hero's aim.
 */
function drawNet(g: Ctx): void {
  const cy = NET_TEX_H / 2;
  // handle (wood) with dark outline and grip wrap
  px(g, 4, cy - 4, 56, 8, '#2a1a10');
  px(g, 6, cy - 3, 52, 6, '#b0743a');
  px(g, 6, cy - 3, 52, 2, '#d99a55');
  px(g, 8, cy - 5, 6, 10, '#3b2516');
  px(g, 8, cy - 4, 6, 3, '#e84a4a');
  px(g, 16, cy - 5, 5, 10, '#3b2516');
  px(g, 16, cy - 4, 5, 3, '#f0c23a');
  // handle-to-hoop brace
  px(g, 54, cy - 7, 10, 14, '#2a1a10');
  px(g, 56, cy - 5, 8, 10, '#c98b46');
  px(g, 56, cy - 5, 8, 3, '#edb96f');
  // octagonal hoop centred at (77, cy) radius 22
  const cx = 77;
  const r = 21;
  const hoop = (thick: number, color: string): void => {
    // top/bottom/left/right bars + 4 diagonal cut bars
    px(g, cx - r + 8, cy - r - thick / 2, (r - 8) * 2, thick, color);
    px(g, cx - r + 8, cy + r - thick / 2, (r - 8) * 2, thick, color);
    px(g, cx - r - thick / 2, cy - r + 8, thick, (r - 8) * 2, color);
    px(g, cx + r - thick / 2, cy - r + 8, thick, (r - 8) * 2, color);
    // diagonal corners (blocky steps)
    for (let i = 0; i < 6; i += 1) {
      const d = 4 + i * 2.4;
      const t = thick;
      px(g, cx - r + d, cy - r + 6 - i * 1.0, t, t, color);
      px(g, cx + r - d - t, cy - r + 6 - i * 1.0, t, t, color);
      px(g, cx - r + d, cy + r - 6 + i * 1.0 - t, t, t, color);
      px(g, cx + r - d - t, cy + r - 6 + i * 1.0 - t, t, t, color);
    }
  };
  hoop(7, '#1b2336');
  hoop(4, '#9fb2d6');
  // highlight segments on hoop
  px(g, cx - 10, cy - r - 1, 20, 3, '#dbe6ff');
  px(g, cx - r - 1, cy - 9, 3, 18, '#cdd9f5');
  px(g, cx + 8, cy + r - 2, 12, 2, '#6b7da3');
  // mesh netting inside the hoop (pale grid, clipped roughly to the hoop interior)
  g.save();
  g.beginPath();
  g.arc(cx, cy, r - 2, 0, Math.PI * 2);
  g.clip();
  px(g, cx - r, cy - r, r * 2, r * 2, 'rgba(205,235,255,0.16)');
  g.strokeStyle = 'rgba(226,244,255,0.92)';
  g.lineWidth = 2;
  for (let d = -r; d <= r; d += 7) {
    g.beginPath();
    g.moveTo(cx + d, cy - r);
    g.lineTo(cx + d, cy + r);
    g.stroke();
    g.beginPath();
    g.moveTo(cx - r, cy + d);
    g.lineTo(cx + r, cy + d);
    g.stroke();
  }
  // knot dots at a few intersections
  g.fillStyle = '#ffffff';
  for (let dy = -14; dy <= 14; dy += 14) {
    for (let dx = -14; dx <= 14; dx += 14) {
      if (dx * dx + dy * dy > (r - 3) * (r - 3)) continue;
      g.fillRect(cx + dx - 1, cy + dy - 1, 2, 2);
    }
  }
  g.restore();
  // depth shading inside hoop edge
  g.strokeStyle = 'rgba(15,22,38,0.45)';
  g.lineWidth = 3;
  g.beginPath();
  g.arc(cx, cy, r - 3.5, -0.5, 1.3);
  g.stroke();
}

function drawFlashlight(g: Ctx): void {
  // handle below
  px(g, 10, 12, 8, 8, '#141926');
  px(g, 12, 12, 4, 7, '#3a4560');
  // body
  px(g, 2, 4, 24, 12, '#141926');
  px(g, 4, 6, 20, 8, '#5f6c8a');
  px(g, 4, 6, 20, 3, '#93a2c4');
  px(g, 8, 9, 8, 2, '#ffd23f');
  // head / lens
  px(g, 24, 2, 12, 16, '#141926');
  px(g, 26, 4, 8, 12, '#ffd23f');
  px(g, 28, 6, 5, 8, '#fff6c8');
  px(g, 34, 5, 2, 10, '#ffec99');
}

function drawChevron(g: Ctx): void {
  px(g, 2, 9, 12, 4, '#141926');
  px(g, 10, 4, 5, 14, '#141926');
  px(g, 15, 7, 4, 8, '#141926');
  px(g, 19, 9, 4, 4, '#141926');
  px(g, 3, 10, 10, 2, '#ffe27a');
  px(g, 11, 5, 3, 12, '#ffe27a');
  px(g, 14, 8, 4, 6, '#ffe27a');
  px(g, 18, 10, 3, 2, '#ffe27a');
  px(g, 4, 10, 4, 1, '#fff8d0');
}

function drawShadow(g: Ctx): void {
  disc(g, 32, 12, 28, 10, 'rgba(4,6,14,0.5)', 2);
  disc(g, 32, 12, 20, 7, 'rgba(4,6,14,0.4)', 2);
}

function drawFirefly(g: Ctx, size: number): void {
  const r = size / 2;
  const grad = g.createRadialGradient(r, r, 0, r, r, r);
  grad.addColorStop(0, 'rgba(240,255,170,1)');
  grad.addColorStop(0.3, 'rgba(200,255,120,0.85)');
  grad.addColorStop(0.6, 'rgba(150,230,90,0.35)');
  grad.addColorStop(1, 'rgba(120,220,80,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  px(g, r - 1, r - 1, 3, 3, '#fbffd0');
}

function drawLeaf(g: Ctx): void {
  px(g, 2, 2, 8, 6, '#d97a2e');
  px(g, 4, 0, 5, 4, '#e8983e');
  px(g, 0, 5, 6, 3, '#b8602a');
  px(g, 8, 5, 4, 3, '#a3562a');
  px(g, 5, 4, 4, 2, '#8a4a20');
}

function drawBat(g: Ctx): void {
  px(g, 19, 9, 6, 7, '#0b0818');
  px(g, 20, 5, 2, 5, '#0b0818');
  px(g, 23, 5, 2, 5, '#0b0818');
  for (let i = 0; i < 12; i += 1) {
    const w = 16 - Math.abs(i - 5) * 1.2;
    px(g, 19 - i, 8 + Math.round(i * 0.45), Math.max(2, w * 0.9), 3, '#0b0818');
    px(g, 25 + i, 8 + Math.round(i * 0.45), Math.max(2, w * 0.9), 3, '#0b0818');
  }
  px(g, 7, 15, 3, 4, '#0b0818');
  px(g, 34, 15, 3, 4, '#0b0818');
  px(g, 20, 11, 1, 1, '#ffdf6b');
  px(g, 23, 11, 1, 1, '#ffdf6b');
}

function drawPuff(g: Ctx, size: number): void {
  const c = size / 2;
  disc(g, c, c, c * 0.78, c * 0.78, '#e8eeff', 3);
  disc(g, c - 4, c - 4, c * 0.56, c * 0.56, '#ffffff', 3);
  disc(g, c + 6, c + 4, c * 0.4, c * 0.4, '#c7d3ee', 3);
}

function drawSpark(g: Ctx): void {
  const c = 10;
  px(g, c - 1, 0, 2, 20, '#fff8c8');
  px(g, 0, c - 1, 20, 2, '#fff8c8');
  px(g, c - 2, c - 2, 4, 4, '#ffffff');
  px(g, c - 1, 4, 2, 12, '#ffe27a');
  px(g, 4, c - 1, 12, 2, '#ffe27a');
}

export function buildTextures(scene: Phaser.Scene, beamAngles: readonly number[]): void {
  canvasTexture(scene, TEX.bg, VIEW_W, VIEW_H, drawBackdrop);
  canvasTexture(scene, TEX.glow, 256, 256, (g) => drawGlow(g, 256));
  for (const angle of beamAngles) {
    canvasTexture(scene, TEX.cone(angle), BEAM_TEX_W, BEAM_TEX_H, (g) => drawCone(g, angle, BEAM_TEX_W, BEAM_TEX_H));
  }
  canvasTexture(scene, TEX.fog, 280, 130, (g) => drawFog(g, 280, 130));
  // shared hero art: voxel canvases for Peach/Daisy/Bowser/Waluigi; Mario/Luigi are preloaded PNGs.
  for (const id of VOXEL_HEROES) {
    canvasTexture(scene, TEX.hero(id), HERO_TEX_W, HERO_TEX_H, (g) => drawHeroArt(g, id));
  }
  for (const color of GHOST_COLORS) {
    canvasTexture(scene, TEX.ghost(color, false), GHOST_DRAW_W, GHOST_DRAW_H, (g) => drawGhost(g, color, false));
    canvasTexture(scene, TEX.ghost(color, true), GHOST_DRAW_W, GHOST_DRAW_H, (g) => drawGhost(g, color, true));
  }
  canvasTexture(scene, TEX.net, NET_TEX_W, NET_TEX_H, drawNet);
  canvasTexture(scene, TEX.flashlight, 38, 20, drawFlashlight);
  canvasTexture(scene, TEX.chevron, 26, 22, drawChevron);
  canvasTexture(scene, TEX.shadow, 64, 24, drawShadow);
  canvasTexture(scene, TEX.firefly, 24, 24, (g) => drawFirefly(g, 24));
  canvasTexture(scene, TEX.leaf, 14, 10, drawLeaf);
  canvasTexture(scene, TEX.bat, 44, 24, drawBat);
  canvasTexture(scene, TEX.puff, 48, 48, (g) => drawPuff(g, 48));
  canvasTexture(scene, TEX.spark, 20, 20, drawSpark);
  for (let v = 0; v < PROP_LABELS.tomb; v += 1) {
    canvasTexture(scene, TEX.tomb(v), 76, 104, (g) => drawTombstone(g, v));
  }
  canvasTexture(scene, TEX.tree, 124, 164, drawDeadTree);
}

/** Solid prop sprites for the graveyard obstacles (aligned bottom-centre to each obstacle's base). */
export function propSprites(): { tex: string; x: number; y: number; baseY: number; kind: 'tomb' | 'tree' }[] {
  return OBSTACLES.map((rect, i) => {
    const tree = rect.w <= 40;
    return {
      tex: tree ? TEX.tree : TEX.tomb(i % 3),
      x: rect.x + rect.w / 2,
      y: rect.y + rect.h,
      baseY: rect.y + rect.h,
      kind: tree ? ('tree' as const) : ('tomb' as const),
    };
  });
}

export const SPAWN_MARKERS = { left: SPAWNS.left, right: SPAWNS.right, ghostBounds: GHOST_BOUNDS, playBounds: PLAY_BOUNDS } as const;
