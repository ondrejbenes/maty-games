import type { PlayerId } from '../../engine/types';
import {
  CELL,
  FLOOR_A,
  FLOOR_B,
  FLOOR_C,
  FLOOR_D,
  HATCHES,
  ROCK_TOP_Y,
  SLAB_H,
  SURFACE_Y,
  TURTLE_STARTS,
  VIEW_H,
  VIEW_W,
  WALL_L,
  WALL_R,
  buildOccupancyGrid,
} from './rules';

type Ctx = CanvasRenderingContext2D;

export const TEX = {
  bg: 'gm-bg',
  fg: 'gm-fg',
  pipe: 'gm-pipe',
  pipeGlow: 'gm-pipe-glow',
  shiitake: 'gm-shiitake',
  sparkle: 'gm-sparkle',
  turtle: (i: number) => `gm-turtle-${i}`,
  driver: (hero: PlayerId) => `gm-driver-${hero}`,
  smoke: 'gm-smoke',
  star: 'gm-star',
  glow: 'gm-glow',
  ring: 'gm-ring',
  pipOn: 'gm-pip-on',
  pipOff: 'gm-pip-off',
  confetti: 'gm-confetti',
  flame: 'gm-flame',
  px: 'gm-px',
} as const;

export const CAR_TEX: Record<PlayerId, string> = {
  mario: 'car-mario',
  luigi: 'car-luigi',
  peach: 'car-peach',
  daisy: 'car-daisy',
};

export const CAR_SRC: Record<PlayerId, string> = {
  mario: '/sprites/cars/mario.png',
  luigi: '/sprites/cars/luigi.png',
  peach: '/sprites/cars/peach.png',
  daisy: '/sprites/cars/daisy.png',
};

/** Native canvas sizes of the four car PNGs (content height is 340 of 356 for all). */
export const CAR_CANVAS: Record<PlayerId, { w: number; h: number }> = {
  mario: { w: 429, h: 356 },
  luigi: { w: 439, h: 356 },
  peach: { w: 446, h: 356 },
  daisy: { w: 405, h: 356 },
};

/** Display height of every car sprite (widths follow each PNG aspect: 134–148 px; wheels sit on the floor). */
export const CAR_DRAW_H = 118;
/** Distance from a car's collision-box centre up to its sprite centre (keeps the wheels on the floor line). */
export const CAR_SPRITE_OFFSET_Y = -34;
export const DRIVER_SIZE = 42;

/** Per-hero driver overlay anchor as a fraction of the car sprite canvas (canonical right-facing). */
export const DRIVER_ANCHORS: Record<PlayerId, { fx: number; fy: number }> = {
  mario: { fx: 0.615, fy: 0.52 },
  luigi: { fx: 0.515, fy: 0.43 },
  peach: { fx: 0.49, fy: 0.43 },
  daisy: { fx: 0.525, fy: 0.42 },
};

/** Highest a driver anchor may sit above the floor: keeps the head below the slab clip band. */
export const DRIVER_TOP_LIMIT = 63;

export function carDisplayWidth(hero: PlayerId): number {
  const c = CAR_CANVAS[hero];
  return (CAR_DRAW_H * c.w) / c.h;
}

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

function hash(a: number, b: number): number {
  let h = (a * 374761393 + b * 668265263) | 0;
  h = (h ^ (h >>> 13)) * 1274126177;
  return (h ^ (h >>> 16)) >>> 0;
}

// ---------------------------------------------------------------- drivers (blocky hero heads in the cars)

const DRIVER_ART: Record<PlayerId, { palette: Record<string, string>; rows: string[] }> = {
  mario: {
    palette: { C: '#2bb5d6', c: '#1a7fa3', W: '#ffffff', M: '#c62828', H: '#5b3418', S: '#ffcf9e', E: '#1b140d', R: '#d32f2f', r: '#9c1f1f', K: '#1b140d' },
    rows: [
      '....CCCCCC....',
      '...CCCCCCCC...',
      '..CCCCCCCCCC..',
      '..CCWWWWWWCC..',
      '..CCWMMMMWCC..',
      '..CcWMMMMWcC..',
      '..HHSSSSSSHH..',
      '..HSSESSSESH..',
      '..HSSSSSSSSH..',
      '....SSSSSS....',
      '...KKKKKKKK...',
      '..RRRSSSSRRR..',
      '.RRRRRrrRRRRR.',
      '.RRRRRRRRRRRR.',
    ],
  },
  luigi: {
    palette: { O: '#f28a2a', o: '#b85f12', W: '#ffffff', L: '#1b7a3a', H: '#5b3418', S: '#ffcf9e', E: '#1b140d', K: '#1b140d', G: '#2e9e3e', g: '#1d6b29' },
    rows: [
      '....OOOOOO....',
      '...OOOOOOOO...',
      '..OOOOOOOOOO..',
      '..OOWWWWWWOO..',
      '..OOWLLLLWOO..',
      '..OoWLLLLWoO..',
      '..HHSSSSSSHH..',
      '..HSSESSSESH..',
      '..HSSSSSSSSH..',
      '....SSSSSS....',
      '....KKKKKK....',
      '...SSSSSSSS...',
      '..GGGGGGGGGG..',
      '.GGGGGggGGGGG.',
    ],
  },
  peach: {
    palette: { Y: '#ffd23f', y: '#c9961a', B: '#4fb7ff', H: '#ffd76a', h: '#e0a93c', S: '#ffd9bd', E: '#2f7de0', P: '#ff9db8', D: '#ff86c2', d: '#e24a78', K: '#1b140d' },
    rows: [
      '.Y.Y..YY..Y.Y.',
      '.YYYYYYYYYYYY.',
      '.YYBYYBBYYBYY.',
      '..HHHHHHHHHH..',
      '.HHHHHHHHHHHH.',
      '.HHhSSSSSShHH.',
      '.HhSESSSSEShH.',
      '.HhSESSSSEShH.',
      '.HhSSSSSSSShH.',
      '.HHSSSPPSSSHH.',
      '..HHSSSSSSHH..',
      '...DDDDDDDD...',
      '..DDDDDDDDDD..',
      '.DDDDDdDDDDDD.',
    ],
  },
  daisy: {
    palette: { Y: '#ffd23f', y: '#c9961a', O: '#ff9a2e', o: '#c96a12', b: '#8a5a2b', B: '#a86a34', S: '#ffd9bd', E: '#2f7de0', P: '#ff7aa8', K: '#1b140d' },
    rows: [
      '.O.O..YY..O.O.',
      '.YYYYYYYYYYYY.',
      '.YYOYYOOYYOYY.',
      '.bbbbbbbbbbbb.',
      'bbbbbbbbbbbbbb',
      'bbBSSSSSSSSBbb',
      'bbSSESSSSESSbb',
      'bbSSESSSSESSbb',
      'bbSSSSSSSSSSbb',
      '.bbSSSPPSSSbb.',
      '..bbSSSSSSbb..',
      '...OOOOOOOO...',
      '..OOOooooOOO..',
      '.OOOOOOOOOOOO.',
    ],
  },
};

function drawDriver(g: Ctx, hero: PlayerId): void {
  const art = DRIVER_ART[hero];
  const cell = DRIVER_SIZE / 14;
  art.rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x += 1) {
      const color = art.palette[row[x]!];
      if (!color) continue;
      px(g, Math.round(x * cell), Math.round(y * cell), Math.ceil(cell), Math.ceil(cell), color);
    }
  });
  // ink outline round the silhouette for readability on the photo cars
  const img = g.getImageData(0, 0, DRIVER_SIZE, DRIVER_SIZE);
  const a = (x: number, y: number): number => (x < 0 || y < 0 || x >= DRIVER_SIZE || y >= DRIVER_SIZE ? 0 : img.data[(y * DRIVER_SIZE + x) * 4 + 3]!);
  g.fillStyle = '#1b140d';
  for (let y = 0; y < DRIVER_SIZE; y += 1) {
    for (let x = 0; x < DRIVER_SIZE; x += 1) {
      if (a(x, y) > 0) continue;
      if (a(x - 1, y) > 0 || a(x + 1, y) > 0 || a(x, y - 1) > 0 || a(x, y + 1) > 0) g.fillRect(x, y, 1, 1);
    }
  }
}

// ---------------------------------------------------------------- turtle kart (Koops-style driver in a little kart)

export const TURTLE_TEX_W = 112;
export const TURTLE_TEX_H = 82;

function drawTurtleKart(g: Ctx, body: string, bodyDark: string, bodyLight: string, shell: string, shellDark: string, shellLight: string): void {
  const K = '#141018';
  const b = 2; // 2px art blocks
  const R = (x: number, y: number, w: number, h: number, c: string) => px(g, x * b, y * b, w * b, h * b, c);
  // wide shadow
  R(4, 38, 48, 3, 'rgba(0,0,0,0.35)');
  // rear spoiler post + wing
  R(8, 18, 3, 12, K);
  R(4, 15, 16, 4, K);
  R(5, 16, 14, 2, bodyLight);
  // kart chassis
  R(5, 24, 46, 13, K);
  R(6, 25, 44, 11, body);
  R(6, 32, 44, 4, bodyDark);
  R(7, 26, 42, 2, bodyLight);
  R(48, 28, 5, 8, K); // front bumper
  R(49, 29, 3, 6, '#d9dde6');
  R(6, 25, 3, 10, bodyDark);
  // rear exhaust
  R(2, 29, 4, 3, K);
  R(2, 30, 3, 1, '#8d96a3');
  // steering wheel
  R(38, 19, 2, 8, K);
  R(35, 17, 9, 3, K);
  R(36, 18, 7, 1, '#d9dde6');
  // shell (behind the head)
  R(12, 8, 22, 17, K);
  R(13, 7, 20, 3, K);
  R(14, 8, 18, 14, shell);
  R(14, 20, 18, 3, shellLight);
  R(16, 10, 5, 5, shellDark);
  R(23, 10, 6, 5, shellDark);
  R(19, 15, 5, 5, shellDark);
  R(26, 16, 4, 4, shellDark);
  R(15, 12, 2, 3, shellLight);
  R(13, 21, 20, 2, '#ffe08a');
  // neck + head
  R(30, 13, 7, 9, K);
  R(31, 14, 5, 7, shell);
  R(33, 5, 16, 14, K);
  R(34, 6, 14, 3, K);
  R(35, 7, 12, 10, shell);
  R(35, 16, 12, 2, shellLight);
  R(35, 7, 12, 2, shellLight);
  // snout / jaw
  R(44, 11, 8, 6, K);
  R(45, 12, 7, 4, '#ffe08a');
  R(46, 15, 6, 1, shellDark);
  R(49, 12, 2, 1, K);
  // angry eyes + brows
  R(38, 8, 4, 1, K);
  R(43, 8, 4, 1, K);
  R(37, 9, 5, 2, K);
  R(43, 9, 4, 2, K);
  R(38, 10, 3, 3, '#ffffff');
  R(43, 10, 3, 3, '#ffffff');
  R(39, 11, 2, 2, K);
  R(43, 11, 2, 2, K);
  // arm to wheel
  R(34, 20, 7, 3, K);
  R(35, 20, 5, 2, shell);
  // wheels
  for (const wx of [9, 33]) {
    R(wx, 31, 12, 9, K);
    R(wx + 1, 32, 10, 7, '#2a2a33');
    R(wx + 3, 33, 6, 5, '#565666');
    R(wx + 4, 34, 4, 3, '#9aa0ad');
    R(wx + 5, 35, 2, 1, K);
  }
}

// ---------------------------------------------------------------- round-win pips (clearly separate 11x11 tiles)

export const PIP_SIZE = 11;

/** Filled gold pip: a round win. 11x11 blocky gem with dark ink frame and bright highlight. */
function drawPipOn(g: Ctx): void {
  const K = '#120c12';
  px(g, 1, 0, 9, 1, K);
  px(g, 1, 10, 9, 1, K);
  px(g, 0, 1, 1, 9, K);
  px(g, 10, 1, 1, 9, K);
  px(g, 1, 1, 9, 9, '#ffd23f');
  px(g, 1, 7, 9, 3, '#d99a1c');
  px(g, 1, 1, 9, 2, '#ffe27a');
  px(g, 2, 2, 3, 3, '#fff6c2');
  px(g, 7, 7, 2, 2, '#b97c12');
}

/** Empty pip slot: a dark recessed square with a muted rim, so `○ ○` can never read as an infinity sign. */
function drawPipOff(g: Ctx): void {
  const K = '#0a0710';
  px(g, 1, 0, 9, 1, K);
  px(g, 1, 10, 9, 1, K);
  px(g, 0, 1, 1, 9, K);
  px(g, 10, 1, 1, 9, K);
  px(g, 1, 1, 9, 9, '#8d83a0');
  px(g, 2, 2, 7, 7, '#2d2538');
  px(g, 3, 3, 5, 5, '#1a1424');
  px(g, 2, 2, 7, 1, '#3a3048');
}

// ---------------------------------------------------------------- pickups & fx

function drawShiitake(g: Ctx): void {
  const K = '#1c120c';
  const b = 2;
  const R = (x: number, y: number, w: number, h: number, c: string) => px(g, x * b, y * b, w * b, h * b, c);
  // feet
  R(3, 15, 4, 2, K);
  R(11, 15, 4, 2, K);
  // stem
  R(5, 10, 8, 7, K);
  R(6, 10, 6, 6, '#f6e3bf');
  R(10, 11, 2, 4, '#d9b98a');
  // face
  R(7, 11, 1, 2, K);
  R(10, 11, 1, 2, K);
  R(8, 13, 1, 1, '#e07a8a');
  R(10, 13, 1, 1, '#e07a8a');
  // cap
  R(4, 1, 8, 1, K);
  R(2, 2, 12, 1, K);
  R(1, 3, 14, 4, K);
  R(2, 7, 12, 2, K);
  R(5, 2, 6, 1, '#c97a2e');
  R(3, 3, 10, 4, '#b5651d');
  R(2, 7, 12, 1, '#7f4314');
  R(5, 2, 4, 1, '#e09a4a');
  // spots
  R(5, 4, 2, 2, '#fff3d6');
  R(10, 3, 2, 2, '#fff3d6');
  R(9, 6, 2, 1, '#fff3d6');
  R(4, 6, 1, 1, '#fff3d6');
}

function drawSparkle(g: Ctx): void {
  px(g, 7, 0, 2, 16, '#fff6c2');
  px(g, 0, 7, 16, 2, '#fff6c2');
  px(g, 3, 3, 10, 10, '#ffd23f');
  px(g, 5, 5, 6, 6, '#ffffff');
  px(g, 7, 2, 2, 12, '#ffffff');
  px(g, 2, 7, 12, 2, '#ffffff');
}

function drawStar(g: Ctx): void {
  const K = '#3a2408';
  const Y = '#ffd23f';
  px(g, 6, 0, 2, 14, Y);
  px(g, 0, 6, 14, 2, Y);
  px(g, 3, 3, 8, 8, Y);
  px(g, 5, 5, 4, 4, '#fff6c2');
  px(g, 6, 12, 2, 2, K);
  px(g, 0, 6, 1, 2, K);
  px(g, 13, 6, 1, 2, K);
}

function drawSmoke(g: Ctx): void {
  px(g, 5, 1, 10, 2, 'rgba(220,220,230,0.85)');
  px(g, 2, 4, 16, 10, 'rgba(200,200,214,0.85)');
  px(g, 4, 14, 6, 4, 'rgba(170,170,190,0.8)');
  px(g, 10, 14, 5, 3, 'rgba(170,170,190,0.7)');
  px(g, 4, 4, 6, 4, 'rgba(245,245,252,0.85)');
}

function drawFlame(g: Ctx): void {
  px(g, 4, 0, 4, 4, '#ff8a2a');
  px(g, 2, 4, 8, 6, '#ffb02e');
  px(g, 1, 8, 10, 6, '#ff6a2a');
  px(g, 4, 5, 4, 6, '#ffe066');
  px(g, 3, 11, 6, 3, '#fff3b0');
}

function drawGlow(g: Ctx, size: number, rgb: string, maxAlpha: number): void {
  const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, `rgba(${rgb},${maxAlpha})`);
  grad.addColorStop(0.5, `rgba(${rgb},${maxAlpha * 0.45})`);
  grad.addColorStop(1, `rgba(${rgb},0)`);
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
}

function drawRing(g: Ctx): void {
  g.strokeStyle = '#ffffff';
  g.lineWidth = 4;
  g.beginPath();
  g.arc(24, 24, 19, 0, Math.PI * 2);
  g.stroke();
  g.strokeStyle = 'rgba(255,255,255,0.5)';
  g.lineWidth = 2;
  g.beginPath();
  g.arc(24, 24, 13, 0, Math.PI * 2);
  g.stroke();
}

// ---------------------------------------------------------------- exits (classic green warp pipes)

export const PIPE_TEX_W = 64;
export const PIPE_TEX_H = 84;

function drawPipe(g: Ctx): void {
  const K = '#0e1a12';
  const G = '#33b24a';
  const Gl = '#8fef7a';
  const Gd = '#1d7a36';
  const Gw = '#e6ffd9';
  // body
  px(g, 9, 24, 46, 60, K);
  px(g, 11, 24, 42, 60, G);
  px(g, 15, 24, 8, 60, Gl);
  px(g, 17, 24, 3, 60, Gw);
  px(g, 45, 24, 8, 60, Gd);
  px(g, 41, 24, 4, 60, '#279544');
  // rivets
  for (const y of [36, 52, 68]) {
    px(g, 13, y, 3, 3, Gd);
    px(g, 49, y, 3, 3, '#155c29');
  }
  // lip
  px(g, 1, 6, 62, 20, K);
  px(g, 3, 8, 58, 16, G);
  px(g, 3, 8, 58, 4, '#5fdc63');
  px(g, 6, 8, 22, 4, Gl);
  px(g, 8, 9, 8, 2, Gw);
  px(g, 3, 20, 58, 4, Gd);
  px(g, 27, 8, 3, 16, Gd);
  px(g, 46, 12, 3, 10, '#279544');
  // lip top highlight line + bottom ink
  px(g, 3, 24, 58, 2, K);
  // bolts on lip
  px(g, 5, 14, 4, 4, Gd);
  px(g, 56, 14, 3, 4, '#155c29');
  // shine sparkle
  px(g, 12, 10, 3, 3, '#ffffff');
}

// ---------------------------------------------------------------- background (static 1280x720)

function isSolidCell(grid: boolean[][], c: number, r: number): boolean {
  if (r < 0 || r >= grid.length || c < 0 || c >= grid[0]!.length) return true;
  return grid[r]![c]!;
}

function drawSky(g: Ctx): void {
  const grad = g.createLinearGradient(0, 0, 0, SURFACE_Y);
  grad.addColorStop(0, '#3f8fe0');
  grad.addColorStop(0.6, '#7cc4f2');
  grad.addColorStop(1, '#c9ecff');
  g.fillStyle = grad;
  g.fillRect(0, 0, VIEW_W, SURFACE_Y);
  // sun
  px(g, 1062, 30, 44, 44, '#ffe27a');
  px(g, 1058, 34, 52, 36, '#ffe27a');
  px(g, 1066, 26, 36, 52, '#ffe27a');
  px(g, 1070, 34, 28, 28, '#fff6c2');
  px(g, 1050, 16, 6, 10, '#ffe27a');
  px(g, 1112, 22, 6, 12, '#ffe27a');
  px(g, 1118, 46, 12, 6, '#ffe27a');
  px(g, 1040, 46, 10, 6, '#ffe27a');
  // blocky clouds
  const cloud = (x: number, y: number, s: number) => {
    px(g, x, y + 6 * s, 34 * s, 8 * s, '#ffffff');
    px(g, x + 6 * s, y + 2 * s, 12 * s, 6 * s, '#ffffff');
    px(g, x + 14 * s, y, 12 * s, 6 * s, '#ffffff');
    px(g, x + 4 * s, y + 14 * s, 30 * s, 4 * s, '#d5e9f7');
  };
  cloud(140, 26, 2);
  cloud(420, 40, 1.5);
  cloud(880, 24, 1.5);
  cloud(1160, 76, 1);
  // far mountains
  const far = (x: number, w: number, h: number, color: string) => {
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(x, SURFACE_Y);
    g.lineTo(x + w * 0.45, SURFACE_Y - h);
    g.lineTo(x + w * 0.55, SURFACE_Y - h);
    g.lineTo(x + w, SURFACE_Y);
    g.closePath();
    g.fill();
  };
  far(170, 220, 62, '#8fb4dc');
  far(760, 260, 70, '#86aad4');
  far(1100, 200, 54, '#9bbfe4');
  // main mountain silhouette (surface above the underground cross-section)
  g.fillStyle = '#6b4a33';
  g.beginPath();
  g.moveTo(40, SURFACE_Y);
  g.lineTo(300, 108);
  g.lineTo(470, 56);
  g.lineTo(560, 38);
  g.lineTo(660, 30);
  g.lineTo(760, 44);
  g.lineTo(900, 86);
  g.lineTo(1240, 124);
  g.lineTo(1240, SURFACE_Y);
  g.closePath();
  g.fill();
  // rock facets (gold-veined mountain face)
  const facet = (x: number, y: number, w: number, h: number, c: string) => px(g, x, y, w, h, c);
  facet(330, 100, 120, 10, '#7d5a3f');
  facet(480, 66, 90, 8, '#7d5a3f');
  facet(770, 58, 110, 9, '#5c3f2b');
  facet(920, 92, 130, 10, '#7d5a3f');
  facet(1110, 112, 100, 8, '#5c3f2b');
  facet(600, 44, 70, 7, '#7d5a3f');
  // snow cap
  g.fillStyle = '#f6fbff';
  g.beginPath();
  g.moveTo(560, 38);
  g.lineTo(660, 30);
  g.lineTo(760, 44);
  g.lineTo(790, 58);
  g.lineTo(756, 52);
  g.lineTo(736, 66);
  g.lineTo(700, 52);
  g.lineTo(668, 70);
  g.lineTo(636, 54);
  g.lineTo(600, 68);
  g.lineTo(580, 56);
  g.closePath();
  g.fill();
  px(g, 640, 40, 40, 6, '#d5e9fb');
  // gold glints on the mountain face
  for (const [gx, gy] of [
    [430, 92],
    [520, 86],
    [840, 80],
    [980, 106],
    [1180, 122],
    [360, 118],
    [880, 100],
    [700, 92],
  ] as const) {
    px(g, gx, gy, 8, 8, '#ffd23f');
    px(g, gx + 2, gy + 2, 4, 4, '#fff6c2');
  }
  // wooden sign posts + board for GOLD MOUNTAIN (text added by the scene)
  px(g, 118, 104, 10, 36, '#5a3a20');
  px(g, 292, 104, 10, 36, '#5a3a20');
  px(g, 102, 62, 216, 46, '#2a1a10');
  px(g, 106, 66, 208, 38, '#b07a3c');
  px(g, 106, 66, 208, 5, '#d9a55a');
  px(g, 106, 99, 208, 5, '#7a4d22');
  px(g, 112, 72, 6, 6, '#ffe066');
  px(g, 302, 72, 6, 6, '#ffe066');
  px(g, 112, 92, 6, 6, '#ffe066');
  px(g, 302, 92, 6, 6, '#ffe066');
  // summit road strip (grass + gravel) across the top of the cross-section
  px(g, WALL_L, SURFACE_Y - 14, WALL_R - WALL_L, 14, '#6b4a33');
  px(g, WALL_L, SURFACE_Y - 6, WALL_R - WALL_L, 6, '#8a6a3e');
  px(g, WALL_L, SURFACE_Y - 6, WALL_R - WALL_L, 2, '#c9a15a');
  for (let x = WALL_L + 14; x < WALL_R - 10; x += 46) {
    if (x > 112 && x < 318) continue;
    px(g, x, SURFACE_Y - 12, 18, 4, '#5fc04a');
    px(g, x + 4, SURFACE_Y - 15, 4, 4, '#7fe06a');
  }
  for (let x = WALL_L + 24; x < WALL_R - 10; x += 30) px(g, x, SURFACE_Y - 4, 12, 2, '#5a4224');
}

function drawUnderground(g: Ctx): void {
  const grid = buildOccupancyGrid();
  const cols = VIEW_W / CELL;
  const rows = VIEW_H / CELL;
  // tunnel air palette by depth band
  const airBase = (r: number): string => {
    if (r <= 13) return '#2a1e22'; // A corridor
    if (r <= 19) return '#231b27'; // B
    if (r <= 25) return '#1d1829'; // C
    return '#181524'; // D
  };
  const rockBase = (r: number): string => {
    if (r <= 9) return '#6a4a30';
    if (r <= 15) return '#5c3f2e';
    if (r <= 21) return '#4f3930';
    if (r <= 27) return '#433231';
    return '#382b2e';
  };
  const AIR = '#0e0c14';
  g.fillStyle = AIR;
  g.fillRect(0, SURFACE_Y, VIEW_W, VIEW_H - SURFACE_Y);

  for (let r = 7; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const x = c * CELL;
      const y = r * CELL;
      const h = hash(c + 11, r + 7);
      if (isSolidCell(grid, c, r)) {
        // rock block
        const base = rockBase(r);
        px(g, x, y, CELL, CELL, base);
        px(g, x, y, CELL, 2, r <= 8 ? '#8a6a44' : '#7a5a48');
        px(g, x, y, 2, CELL, '#6b4f44');
        px(g, x + CELL - 2, y, 2, CELL, '#2a1f24');
        px(g, x, y + CELL - 2, CELL, 2, '#221920');
        // block seams
        px(g, x + CELL - 1, y + 2, 1, CELL - 4, 'rgba(0,0,0,0.25)');
        px(g, x + 2, y + CELL - 1, CELL - 4, 1, 'rgba(0,0,0,0.25)');
        if (h % 5 === 0) px(g, x + 4, y + 6, 8, 3, 'rgba(255,255,255,0.08)');
        if (h % 7 === 0) px(g, x + 10, y + 9, 3, 3, 'rgba(0,0,0,0.25)');
        // gold ore flecks
        if (r >= 10 && h % 9 === 0) {
          px(g, x + 4, y + 7, 5, 5, '#d9a521');
          px(g, x + 6, y + 5, 4, 4, '#ffd23f');
          px(g, x + 7, y + 8, 3, 3, '#fff6c2');
          px(g, x + 12, y + 12, 3, 3, '#ffd23f');
        } else if (r >= 10 && h % 11 === 0) {
          px(g, x + 9, y + 10, 4, 4, '#7c5cff');
          px(g, x + 11, y + 8, 3, 3, '#bda6ff');
          px(g, x + 12, y + 11, 2, 2, '#ffffff');
        } else if (r >= 10 && h % 13 === 0) {
          px(g, x + 5, y + 11, 3, 3, '#3fd0c9');
          px(g, x + 7, y + 9, 2, 2, '#b8fff6');
        }
        if (h % 17 === 0) {
          // crack
          px(g, x + 3, y + 4, 7, 1, 'rgba(0,0,0,0.35)');
          px(g, x + 9, y + 5, 1, 6, 'rgba(0,0,0,0.35)');
          px(g, x + 10, y + 10, 5, 1, 'rgba(0,0,0,0.3)');
        }
      } else {
        // tunnel air
        px(g, x, y, CELL, CELL, airBase(r));
        if (h % 4 === 0) px(g, x + 3, y + 4, 10, 8, 'rgba(255,255,255,0.025)');
        if (h % 6 === 0) px(g, x + 12, y + 12, 5, 3, 'rgba(0,0,0,0.18)');
        // ceiling shadow when rock is above
        if (isSolidCell(grid, c, r - 1) && r > 7) {
          px(g, x, y, CELL, 5, 'rgba(0,0,0,0.38)');
          px(g, x, y + 5, CELL, 3, 'rgba(0,0,0,0.16)');
          // hanging lantern every few ceiling cells
          if (c % 8 === 5 && y > ROCK_TOP_Y + 30) {
            px(g, x + 9, y, 2, 9, '#0c0a10');
            px(g, x + 6, y + 9, 8, 2, '#3a2a1c');
            px(g, x + 5, y + 11, 10, 10, '#ffd76a');
            px(g, x + 7, y + 13, 6, 6, '#fff6c2');
            px(g, x + 4, y + 21, 12, 2, '#3a2a1c');
            const grad = g.createRadialGradient(x + 10, y + 16, 2, x + 10, y + 16, 46);
            grad.addColorStop(0, 'rgba(255,214,106,0.28)');
            grad.addColorStop(1, 'rgba(255,214,106,0)');
            g.fillStyle = grad;
            g.fillRect(x + 10 - 46, y + 16 - 46, 92, 92);
          }
        }
        // floor-side wooden support posts on room edges near hatches (decoration)
      }
    }
  }

  // hatch ladders: subtle rungs on the hatch shaft walls
  for (const h of HATCHES) {
    for (let y = h.y + SLAB_H + 8; y < h.y + 104; y += 18) {
      px(g, h.x0 + 3, y, 9, 3, 'rgba(208,160,96,0.55)');
      px(g, h.x1 - 12, y, 9, 3, 'rgba(208,160,96,0.55)');
    }
  }
  // wooden support frames under the ceiling next to each hatch (visual wayfinding)
  for (const h of HATCHES) {
    for (const x of [h.x0 - 12, h.x1 + 4]) {
      px(g, x, h.y + SLAB_H, 8, 34, '#6b4423');
      px(g, x, h.y + SLAB_H, 3, 34, '#96622f');
      px(g, x - 6, h.y + SLAB_H, 20, 6, '#4a2f18');
    }
  }
  // start chamber dressing on D: two lamp posts + chamber sign board
  for (const lx of [452, 828]) {
    px(g, lx, FLOOR_D - 62, 6, 62, '#3a2a1c');
    px(g, lx - 6, FLOOR_D - 70, 18, 12, '#2a1c12');
    px(g, lx - 3, FLOOR_D - 67, 12, 8, '#ffd76a');
    const grad = g.createRadialGradient(lx + 3, FLOOR_D - 62, 2, lx + 3, FLOOR_D - 62, 84);
    grad.addColorStop(0, 'rgba(255,214,106,0.22)');
    grad.addColorStop(1, 'rgba(255,214,106,0)');
    g.fillStyle = grad;
    g.fillRect(lx + 3 - 84, FLOOR_D - 62 - 84, 168, 168);
  }
  // background mine pillars in the long D tunnel (between the start chamber and the hatches)
  for (const px0 of [120, 640, 1160]) {
    px(g, px0, FLOOR_D - 104, 14, 104, '#3b2a1f');
    px(g, px0 + 2, FLOOR_D - 104, 4, 104, '#5a4030');
    px(g, px0 - 8, FLOOR_D - 104, 30, 8, '#2a1c14');
  }
  // gold deposit clusters in the bedrock under D
  for (const [gx, gy] of [
    [90, 660],
    [340, 676],
    [700, 668],
    [980, 674],
    [1190, 660],
  ] as const) {
    px(g, gx, gy, 26, 14, '#1a1218');
    px(g, gx + 4, gy + 3, 8, 6, '#ffd23f');
    px(g, gx + 14, gy + 5, 7, 5, '#d9a521');
    px(g, gx + 9, gy + 2, 4, 3, '#fff6c2');
    px(g, gx + 20, gy + 8, 4, 3, '#ffd23f');
  }
}

function drawBackdrop(g: Ctx): void {
  drawUnderground(g);
  drawSky(g);
}

function drawForeground(g: Ctx): void {
  const K = '#120d12';
  const band = (x: number, y: number, w: number) => {
    if (w <= 0) return;
    // road strip (top of the slab, under the wheels of the tunnel above)
    px(g, x, y + 2, w, 6, '#3a2a1c');
    px(g, x, y + 2, w, 2, '#e2b567');
    px(g, x, y + 6, w, 2, '#271a10');
    for (let tx = x + 6; tx < x + w - 4; tx += 24) px(g, tx, y + 3, 8, 4, '#1d130c');
    // rock face + ink edges (10 px: keeps the slab clip shallow so cars show almost in full)
    px(g, x, y + 8, w, 10, '#4a372d');
    px(g, x, y + 8, w, 2, '#6f5440');
    px(g, x, y + 16, w, 2, K);
    // short blocky teeth along the bottom lip
    for (let tx = x; tx < x + w; tx += CELL) {
      const h = hash(Math.floor(tx / CELL) + 3, Math.floor(y / CELL) + 5) % 4;
      if (h === 0) px(g, tx + 4, y + 18, 10, 2, '#4a372d');
      else if (h === 1) px(g, tx + 8, y + 18, 6, 3, '#3f2e27');
    }
  };
  // slab road bands with hatch holes
  for (const level of ['A', 'B', 'C'] as const) {
    const y = level === 'A' ? FLOOR_A : level === 'B' ? FLOOR_B : FLOOR_C;
    let cursor = WALL_L;
    for (const h of HATCHES.filter((hh) => hh.level === level).sort((a, b) => a.x0 - b.x0)) {
      band(cursor, y, h.x0 - cursor);
      // hatch jamb edges
      px(g, h.x0 - 3, y + 2, 3, 16, '#6f5440');
      px(g, h.x1, y + 2, 3, 16, '#6f5440');
      cursor = h.x1;
    }
    band(cursor, y, WALL_R - cursor);
  }
  // lowest floor road (top of the bedrock)
  band(WALL_L, FLOOR_D, WALL_R - WALL_L);
  // top rock lip (ceiling of the top tunnel)
  px(g, WALL_L, ROCK_TOP_Y - 12, WALL_R - WALL_L, 12, '#5c3f2e');
  px(g, WALL_L, ROCK_TOP_Y - 12, WALL_R - WALL_L, 3, '#86633f');
  px(g, WALL_L, ROCK_TOP_Y - 2, WALL_R - WALL_L, 2, K);
  for (let tx = WALL_L; tx < WALL_R; tx += CELL) {
    const h = hash(Math.floor(tx / CELL) + 17, 9) % 4;
    if (h === 0) px(g, tx + 3, ROCK_TOP_Y, 10, 3, '#5c3f2e');
    else if (h === 1) px(g, tx + 9, ROCK_TOP_Y, 6, 2, '#4a3328');
  }
  // side wall inner faces
  px(g, WALL_L - 4, ROCK_TOP_Y, 4, FLOOR_D - ROCK_TOP_Y + 18, '#2a1c14');
  px(g, WALL_R, ROCK_TOP_Y, 4, FLOOR_D - ROCK_TOP_Y + 18, '#2a1c14');
}

// ---------------------------------------------------------------- decorative twinkles (static spec positions)

/** Gold twinkles placed at fixed tunnel-air spots (scene animates their alpha/scale). */
export const GOLD_TWINKLES: readonly { x: number; y: number; phase: number }[] = [
  { x: 180, y: 586, phase: 0.2 },
  { x: 420, y: 470, phase: 1.1 },
  { x: 760, y: 592, phase: 2.3 },
  { x: 1120, y: 470, phase: 0.7 },
  { x: 300, y: 350, phase: 1.9 },
  { x: 700, y: 358, phase: 2.8 },
  { x: 980, y: 356, phase: 0.4 },
  { x: 120, y: 238, phase: 1.5 },
  { x: 620, y: 238, phase: 2.0 },
  { x: 1000, y: 238, phase: 3.1 },
  { x: 520, y: 598, phase: 2.6 },
  { x: 880, y: 600, phase: 1.3 },
  { x: 1130, y: 598, phase: 0.9 },
  { x: 640, y: 116, phase: 0.5 },
  { x: 860, y: 104, phase: 1.8 },
  { x: 380, y: 112, phase: 2.4 },
];

// ---------------------------------------------------------------- build

export function buildTextures(scene: Phaser.Scene): void {
  canvasTexture(scene, TEX.bg, VIEW_W, VIEW_H, drawBackdrop);
  canvasTexture(scene, TEX.fg, VIEW_W, VIEW_H, drawForeground);
  canvasTexture(scene, TEX.pipe, PIPE_TEX_W, PIPE_TEX_H, drawPipe);
  canvasTexture(scene, TEX.pipeGlow, 128, 128, (g) => drawGlow(g, 128, '150,255,120', 0.5));
  canvasTexture(scene, TEX.shiitake, 40, 38, drawShiitake);
  canvasTexture(scene, TEX.sparkle, 16, 16, drawSparkle);
  canvasTexture(scene, TEX.star, 14, 14, drawStar);
  canvasTexture(scene, TEX.smoke, 22, 18, drawSmoke);
  canvasTexture(scene, TEX.flame, 12, 16, drawFlame);
  canvasTexture(scene, TEX.ring, 48, 48, drawRing);
  canvasTexture(scene, TEX.pipOn, PIP_SIZE, PIP_SIZE, drawPipOn);
  canvasTexture(scene, TEX.pipOff, PIP_SIZE, PIP_SIZE, drawPipOff);
  canvasTexture(scene, TEX.glow, 96, 96, (g) => drawGlow(g, 96, '255,220,120', 0.55));
  canvasTexture(scene, TEX.confetti, 8, 6, (g) => px(g, 0, 0, 8, 6, '#ffffff'));
  canvasTexture(scene, TEX.px, 4, 4, (g) => px(g, 0, 0, 4, 4, '#ffffff'));
  for (const hero of ['mario', 'luigi', 'peach', 'daisy'] as const) {
    canvasTexture(scene, TEX.driver(hero), DRIVER_SIZE, DRIVER_SIZE, (g) => drawDriver(g, hero));
  }
  TURTLE_STARTS.forEach((t, i) => {
    const body = `#${t.color.toString(16).padStart(6, '0')}`;
    const dark = shade(t.color, -0.42);
    const light = shade(t.color, 0.35);
    const shell = i === 0 ? '#3fae4c' : i === 1 ? '#3fa0c8' : '#4fbf5a';
    const shellDark = i === 0 ? '#247a33' : i === 1 ? '#2a6f96' : '#2c8a3c';
    const shellLight = i === 0 ? '#9be07a' : i === 1 ? '#9be0ef' : '#a8ef8a';
    // tint each turtle's shell so the three karts read as distinct villains
    canvasTexture(scene, TEX.turtle(i), TURTLE_TEX_W, TURTLE_TEX_H, (g) => {
      drawTurtleKart(g, body, dark, light, shell, shellDark, shellLight);
      // per-turtle number flag on the spoiler
      const flag = i === 0 ? '#ffe066' : i === 1 ? '#9be0ef' : '#ffb3d9';
      px(g, 26, 30, 10, 8, '#141018');
      px(g, 28, 32, 6, 4, flag);
    });
  });
}

function shade(color: number, amount: number): string {
  const r = (color >> 16) & 0xff;
  const g = (color >> 8) & 0xff;
  const b = color & 0xff;
  const f = (v: number) => Math.max(0, Math.min(255, Math.round(amount < 0 ? v * (1 + amount) : v + (255 - v) * amount)));
  return `#${((1 << 24) | (f(r) << 16) | (f(g) << 8) | f(b)).toString(16).slice(1)}`;
}
