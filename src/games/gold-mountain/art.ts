import type { PlayerId } from '../../engine/types';
import {
  CELL_H,
  CELL_W,
  COLS,
  GRID_X,
  GRID_Y,
  LANE_HALF,
  ROCK_TOP_Y,
  ROWS,
  STARTS,
  SURFACE_Y,
  TURTLE_STARTS,
  VIEW_H,
  VIEW_W,
  V_LANE_HALF,
  canMove,
  laneX,
  laneY,
  openMask,
  type ViewKind,
} from './rules';

type Ctx = CanvasRenderingContext2D;

export const TEX = {
  bg: 'gm-bg',
  fg: 'gm-fg',
  pipe: 'gm-pipe',
  pipeGlow: 'gm-pipe-glow',
  shiitake: 'gm-shiitake',
  sparkle: 'gm-sparkle',
  car: (hero: PlayerId, view: ViewKind) => `gm-car-${hero}-${view}`,
  turtle: (i: number, view: ViewKind) => `gm-turtle-${i}-${view}`,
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

/** Gameplay car sizes per view (px): side ~80x38, rear/front ~48x46. */
export const CAR_SIDE_W = 80;
export const CAR_SIDE_H = 38;
export const CAR_TALL_W = 48;
export const CAR_TALL_H = 46;
/** Pickups are drawn from a 40x38 texture scaled to 0.78 (~31x30). */
export const PICKUP_SCALE = 0.78;
export const PIPE_TEX_W = 56;
export const PIPE_TEX_H = 48;
export const PIP_SIZE = 11;

/** Every hero with a procedural 3-view car (6 heroes). */
export const CAR_HEROES: readonly PlayerId[] = ['mario', 'luigi', 'peach', 'daisy', 'bowser', 'waluigi'];
export const CAR_VIEWS: readonly ViewKind[] = ['side', 'rear', 'front'];
/** Handy for tests/debug: every gameplay texture key is listed here (6 heroes × 3 views = 18). */
export const CAR_VIEW_KEYS: string[] = CAR_HEROES.flatMap((hero) => CAR_VIEWS.map((view) => TEX.car(hero, view)));
/** Car texture dimensions per view (side 80×38, rear/front 48×46). */
export const CAR_VIEW_DIMS: Record<ViewKind, { w: number; h: number }> = {
  side: { w: CAR_SIDE_W, h: CAR_SIDE_H },
  rear: { w: CAR_TALL_W, h: CAR_TALL_H },
  front: { w: CAR_TALL_W, h: CAR_TALL_H },
};

const K = '#141018';
const WHEEL_TIRE = '#1c1a22';
const WHEEL_RIM = '#3b3846';
const WHEEL_HUB = '#a7adb9';
const CHROME = '#d7dde6';
const CHROME_DARK = '#8b919c';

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

function box(g: Ctx, x: number, y: number, w: number, h: number, fill: string, outline = K, t = 1): void {
  px(g, x - t, y - t, w + t * 2, h + t * 2, outline);
  px(g, x, y, w, h, fill);
}

function circle(g: Ctx, cx: number, cy: number, r: number, color: string): void {
  g.fillStyle = color;
  g.beginPath();
  g.arc(cx, cy, r, 0, Math.PI * 2);
  g.fill();
}

function outlinedCircle(g: Ctx, cx: number, cy: number, r: number, color: string, outline = K, t = 1.2): void {
  circle(g, cx, cy, r + t, outline);
  circle(g, cx, cy, r, color);
}

function hash(a: number, b: number): number {
  let h = (a * 374761393 + b * 668265263) | 0;
  h = (h ^ (h >>> 13)) * 1274126177;
  return (h ^ (h >>> 16)) >>> 0;
}

function shade(color: number, amount: number): string {
  const r = (color >> 16) & 0xff;
  const g = (color >> 8) & 0xff;
  const b = color & 0xff;
  const f = (v: number) => Math.max(0, Math.min(255, Math.round(amount < 0 ? v * (1 + amount) : v + (255 - v) * amount)));
  return `#${((1 << 24) | (f(r) << 16) | (f(g) << 8) | f(b)).toString(16).slice(1)}`;
}

function wheel(g: Ctx, cx: number, cy: number, r: number, hub = WHEEL_HUB, rim = WHEEL_RIM): void {
  outlinedCircle(g, cx, cy, r, WHEEL_TIRE, K, 1.4);
  circle(g, cx, cy, r * 0.62, rim);
  circle(g, cx, cy, r * 0.36, hub);
  px(g, cx - 1, cy - 1, 2, 2, K);
}

/** Stepped pixel spike pointing up from `baseY` (top of the shell), outlined. */
function spike(g: Ctx, cx: number, baseY: number, w: number, h: number, color: string, outline = K): void {
  for (let i = 0; i < h; i += 1) {
    const half = Math.max(0.5, (w / 2) * (1 - i / h));
    const x = Math.round(cx - half);
    const ww = Math.max(1, Math.round(half * 2));
    const y = baseY - i - 1;
    px(g, x - 1, y, ww + 2, 1, outline);
    px(g, x, y, ww, 1, color);
  }
}

// ---------------------------------------------------------------- blocky driver busts (14x14, 2 px cells)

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
    palette: { Y: '#ffd23f', B: '#4fb7ff', H: '#ffd76a', h: '#e0a93c', S: '#ffd9bd', E: '#2f7de0', P: '#ff9db8', D: '#ff86c2', d: '#e24a78', K: '#1b140d' },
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
    palette: { Y: '#ffd23f', O: '#ff9a2e', o: '#c96a12', b: '#8a5a2b', B: '#a86a34', S: '#ffd9bd', E: '#2f7de0', P: '#ff7aa8', K: '#1b140d', W: '#ffffff' },
    rows: [
      '.O.O..YY..O.O.',
      '.YYYYYYYYYYYY.',
      '.YYOYYWWYYOYY.',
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
  bowser: {
    palette: { H: '#e8812c', h: '#a84f16', Y: '#ffe6a8', y: '#d9b56a', R: '#d32f2f', r: '#8f1d1d', W: '#ffffff', E: '#141018', K: '#141018', G: '#3fa34a', g: '#246b2e' },
    rows: [
      '..YY.RRRR.YY..',
      '.YYY.RRRR.YYY.',
      '.YYHHHHHHHHYY.',
      '..HHHHHHHHHH..',
      '..HRRHHHHRRH..',
      '..HWWHHHHWWH..',
      '..HEEHHHHEEH..',
      '..HHHHHHHHHH..',
      '..HYYYYYYYYH..',
      '.HYYYYYYYYYYH.',
      '.YYYKYYYYKYYY.',
      '..YYWWWWWWYY..',
      '..GGGGGGGGGG..',
      '.GGGGGggGGGGG.',
    ],
  },
  waluigi: {
    palette: { P: '#6a3fc2', p: '#3f2484', L: '#9d6bff', Y: '#ffd23f', S: '#f0dacb', s: '#cfae9c', N: '#ff8fa3', E: '#141018', K: '#141018' },
    rows: [
      '....PPPPPP....',
      '...PPLPPPPp...',
      '..PPPPPPPPPP..',
      '..PPYYYYPPPP..',
      '..PPYPPPPPPP..',
      '..pppppppppp..',
      '.sSSSSSSSSSSs.',
      '.SSKKSSSSKKSS.',
      '.SSESSSSSSESS.',
      '.SSSSSNNSSSSS.',
      '..SKKKKKKKKS..',
      '...SSSSSSSS...',
      '..PPPPPPPPPP..',
      '.PPPPPppPPPPP.',
    ],
  },
};

function drawDriverGrid(g: Ctx, hero: PlayerId, x: number, y: number, cell = 2): void {
  const art = DRIVER_ART[hero];
  art.rows.forEach((row, ry) => {
    for (let rx = 0; rx < row.length; rx += 1) {
      const color = art.palette[row[rx]!];
      if (!color) continue;
      px(g, x + rx * cell, y + ry * cell, cell, cell, color);
    }
  });
}

/** Back of the driver's head/hat/crown/shell + shoulders (rear view, 20 px wide, top at y). */
function drawRearDriver(g: Ctx, hero: PlayerId, cx: number, top: number): void {
  const shirt =
    hero === 'mario' ? '#d32f2f' : hero === 'luigi' ? '#2e9e3e' : hero === 'peach' ? '#ff86c2' : hero === 'daisy' ? '#ff9a2e' : hero === 'bowser' ? '#3fa34a' : '#6a3fc2';
  const shirtDark =
    hero === 'mario' ? '#8f1d1d' : hero === 'luigi' ? '#1d6b29' : hero === 'peach' ? '#c94c84' : hero === 'daisy' ? '#c96a12' : hero === 'bowser' ? '#246b2e' : '#3f2484';
  // shoulders / torso
  box(g, cx - 10, top + 19, 20, 9, shirt);
  px(g, cx - 10, top + 26, 20, 2, shirtDark);
  if (hero === 'bowser') {
    // green spiked shell collar: cream rim + studs over green shoulders
    px(g, cx - 10, top + 21, 20, 2, '#ffe6a8');
    px(g, cx - 8, top + 24, 3, 3, '#ffe6a8');
    px(g, cx + 5, top + 24, 3, 3, '#ffe6a8');
    px(g, cx - 1, top + 23, 2, 2, '#246b2e');
  } else if (hero === 'waluigi') {
    // yellow collar trim + dark shirt centre
    px(g, cx - 10, top + 20, 20, 2, '#ffd23f');
    px(g, cx - 2, top + 22, 4, 6, '#3f2484');
  } else {
    px(g, cx - 3, top + 19, 6, 3, '#ffcf9e');
  }
  // hair / neck
  if (hero === 'mario' || hero === 'luigi') {
    px(g, cx - 7, top + 13, 14, 4, K);
    px(g, cx - 6, top + 13, 12, 3, '#5b3418');
    px(g, cx - 2, top + 16, 4, 4, '#ffcf9e');
  } else if (hero === 'peach') {
    box(g, cx - 9, top + 8, 18, 10, '#ffd76a');
    px(g, cx - 9, top + 16, 18, 3, '#e0a93c');
    px(g, cx - 1, top + 16, 2, 4, '#ffd9bd');
    box(g, cx - 7, top + 1, 14, 6, '#ffd23f');
    px(g, cx - 5, top + 2, 2, 3, '#4fb7ff');
    px(g, cx - 1, top + 2, 2, 3, '#ff5a8a');
    px(g, cx + 3, top + 2, 2, 3, '#4fb7ff');
    px(g, cx - 7, top + 0, 2, 2, '#ffd23f');
    px(g, cx + 5, top + 0, 2, 2, '#ffd23f');
    px(g, cx - 1, top - 1, 2, 2, '#ffd23f');
  } else if (hero === 'daisy') {
    box(g, cx - 9, top + 8, 18, 9, '#8a5a2b');
    px(g, cx - 9, top + 14, 18, 3, '#633f1c');
    px(g, cx - 1, top + 15, 2, 4, '#ffd9bd');
    box(g, cx - 7, top + 1, 14, 6, '#ffd23f');
    px(g, cx - 5, top + 2, 2, 3, '#ff9a2e');
    px(g, cx - 1, top + 2, 2, 3, '#ffffff');
    px(g, cx + 3, top + 2, 2, 3, '#ff9a2e');
    px(g, cx - 7, top + 0, 2, 2, '#ffd23f');
    px(g, cx + 5, top + 0, 2, 2, '#ffd23f');
    px(g, cx - 1, top - 1, 2, 2, '#ffd23f');
  } else if (hero === 'bowser') {
    // back of orange head: cream horns, red mane ridge, orange ears
    box(g, cx - 9, top + 3, 18, 14, '#e8812c');
    px(g, cx - 9, top + 3, 18, 2, '#ffb05a');
    px(g, cx - 11, top + 1, 4, 7, K);
    px(g, cx - 10, top + 2, 2, 5, '#ffe6a8');
    px(g, cx + 7, top + 1, 4, 7, K);
    px(g, cx + 8, top + 2, 2, 5, '#ffe6a8');
    // red mane crest running down the back of the head
    px(g, cx - 2, top + 0, 4, 3, '#8f1d1d');
    px(g, cx - 2, top + 1, 4, 12, '#d32f2f');
    px(g, cx - 1, top + 2, 2, 8, '#ff6a4a');
    px(g, cx - 3, top + 5, 1, 3, '#8f1d1d');
    px(g, cx + 2, top + 5, 1, 3, '#8f1d1d');
    px(g, cx - 7, top + 12, 5, 5, '#a84f16');
    px(g, cx + 2, top + 12, 5, 5, '#a84f16');
    px(g, cx - 1, top + 16, 2, 4, '#ffe6a8');
  } else {
    // Waluigi: purple cap back with yellow Γ, pointy pale ears, pale neck
    box(g, cx - 9, top + 6, 18, 11, '#f0dacb');
    px(g, cx - 9, top + 13, 18, 3, '#cfae9c');
    px(g, cx - 1, top + 16, 2, 4, '#f0dacb');
    // pointy ears sticking out either side
    box(g, cx - 12, top + 7, 3, 6, '#f0dacb');
    px(g, cx - 12, top + 6, 2, 2, '#f0dacb');
    box(g, cx + 9, top + 7, 3, 6, '#f0dacb');
    px(g, cx + 10, top + 6, 2, 2, '#f0dacb');
    // cap dome + dark band
    box(g, cx - 8, top + 1, 16, 7, '#6a3fc2');
    px(g, cx - 6, top + 1, 12, 2, '#9d6bff');
    px(g, cx - 8, top + 7, 16, 2, '#3f2484');
    // yellow Γ (inverted L) emblem on the back of the cap
    px(g, cx - 3, top + 3, 6, 2, '#ffd23f');
    px(g, cx - 3, top + 3, 2, 5, '#ffd23f');
    // black sideburn wisps
    px(g, cx - 7, top + 12, 2, 4, K);
    px(g, cx + 5, top + 12, 2, 4, K);
  }
  if (hero === 'mario') {
    // cyan cap dome with dark band, seen from behind
    box(g, cx - 8, top + 3, 16, 8, '#2bb5d6');
    px(g, cx - 6, top + 3, 10, 2, '#63d9f2');
    px(g, cx - 8, top + 10, 16, 2, '#1a7fa3');
    px(g, cx - 2, top + 4, 4, 4, '#ffffff');
    px(g, cx - 1, top + 5, 2, 2, '#2bb5d6');
    px(g, cx - 9, top + 13, 2, 3, '#ffcf9e');
    px(g, cx + 7, top + 13, 2, 3, '#ffcf9e');
  } else if (hero === 'luigi') {
    box(g, cx - 8, top + 3, 16, 8, '#f28a2a');
    px(g, cx - 6, top + 3, 10, 2, '#ffb35c');
    px(g, cx - 8, top + 10, 16, 2, '#b85f12');
    px(g, cx - 2, top + 4, 4, 4, '#ffffff');
    px(g, cx - 1, top + 5, 2, 2, '#f28a2a');
    px(g, cx - 9, top + 13, 2, 3, '#ffcf9e');
    px(g, cx + 7, top + 13, 2, 3, '#ffcf9e');
  }
}

// ---------------------------------------------------------------- hero cars: side view (80x38, faces right)

function sideWheels(g: Ctx, hub: string): void {
  wheel(g, 16, 30, 7, hub);
  wheel(g, 63, 30, 7, hub);
}

function drawMarioSide(g: Ctx): void {
  // rear wing + strut
  box(g, 3, 9, 15, 3, '#2f6fd0');
  px(g, 2, 8, 3, 8, '#e53935');
  px(g, 2, 15, 3, 1, K);
  px(g, 10, 12, 4, 12, '#264f92');
  // exhaust
  px(g, 1, 28, 8, 3, CHROME_DARK);
  px(g, 0, 29, 3, 2, K);
  // body
  box(g, 8, 23, 64, 11, '#1f6fd0');
  px(g, 10, 23, 48, 2, '#63b0ff');
  px(g, 9, 31, 62, 3, '#123f7a');
  px(g, 8, 26, 48, 2, '#e53935');
  // red nose
  box(g, 57, 20, 14, 13, '#e53935');
  px(g, 61, 20, 8, 2, '#ff8a7a');
  px(g, 57, 31, 14, 2, '#8f1d1d');
  // bumper
  px(g, 73, 27, 7, 4, K);
  px(g, 73, 28, 6, 2, CHROME);
  // cockpit hole
  px(g, 25, 9, 31, 16, K);
  px(g, 27, 11, 27, 14, '#2a1b22');
  px(g, 22, 11, 4, 15, K);
  px(g, 23, 12, 2, 13, '#ffd23f');
  // driver visible in cockpit
  drawDriverGrid(g, 'mario', 26, 0, 2);
  // yellow windshield + cockpit rim
  box(g, 53, 8, 5, 17, '#ffe066');
  px(g, 54, 10, 2, 12, '#fff6c2');
  px(g, 25, 24, 29, 3, K);
  px(g, 26, 24, 27, 2, '#123f7a');
  px(g, 29, 24, 18, 1, '#ffd23f');
  // wheels
  sideWheels(g, '#e53935');
}

function drawLuigiSide(g: Ctx): void {
  // big rear wing
  box(g, 1, 4, 23, 7, '#22222c');
  px(g, 3, 5, 19, 2, '#4b4b60');
  px(g, 2, 4, 21, 1, CHROME_DARK);
  px(g, 1, 3, 3, 9, '#c7ccd6');
  px(g, 8, 11, 3, 12, '#15151c');
  px(g, 17, 11, 3, 12, '#15151c');
  // body
  box(g, 6, 23, 68, 11, '#23232c');
  px(g, 8, 23, 52, 2, '#55556a');
  px(g, 7, 31, 64, 3, '#101015');
  px(g, 30, 27, 34, 1, CHROME_DARK);
  px(g, 6, 25, 4, 3, '#e23b3b');
  // wedge nose + splitter
  box(g, 61, 19, 13, 5, '#2c2c36');
  px(g, 63, 20, 9, 1, '#6b6b84');
  px(g, 71, 29, 9, 3, K);
  px(g, 72, 30, 7, 1, CHROME);
  // yellow canopy
  box(g, 23, 9, 33, 16, '#ffe066');
  px(g, 26, 11, 27, 13, K);
  px(g, 28, 13, 23, 10, '#241c16');
  px(g, 21, 11, 4, 15, K);
  px(g, 22, 12, 2, 13, '#3a3a48');
  // driver
  drawDriverGrid(g, 'luigi', 26, 0, 2);
  // yellow pillars/frame over cockpit
  px(g, 25, 10, 29, 2, '#ffe066');
  px(g, 25, 23, 29, 2, '#ffe066');
  box(g, 53, 9, 5, 16, '#ffe066');
  px(g, 54, 11, 2, 11, '#fff6c2');
  // wheels with copper hubs
  sideWheels(g, '#c47a3a');
}

function drawPeachSide(g: Ctx): void {
  // rounded beetle body outline + fills
  box(g, 20, 11, 32, 9, '#2f84e0');
  box(g, 10, 19, 58, 16, '#2f84e0');
  box(g, 4, 23, 70, 12, '#2f84e0');
  px(g, 22, 11, 26, 2, '#7cc4ff');
  px(g, 12, 19, 42, 2, '#63b0ff');
  px(g, 6, 32, 66, 3, '#1a5aa8');
  // front hood curve
  box(g, 61, 21, 12, 11, '#2f84e0');
  px(g, 63, 21, 8, 2, '#7cc4ff');
  // rear fender
  px(g, 4, 25, 4, 7, '#1a5aa8');
  // wood side panel (large door panel below the window, visible between the wheels)
  box(g, 20, 23, 42, 11, '#b97a3a');
  px(g, 22, 26, 38, 1, '#8a5626');
  px(g, 22, 29, 38, 1, '#8a5626');
  px(g, 22, 32, 38, 1, '#8a5626');
  px(g, 24, 24, 4, 1, '#e0a460');
  px(g, 44, 27, 5, 1, '#e0a460');
  px(g, 36, 30, 6, 1, '#8a5626');
  px(g, 26, 30, 3, 1, '#e0a460');
  // chrome bumpers
  box(g, 72, 30, 8, 4, CHROME);
  box(g, 0, 30, 8, 4, CHROME);
  // headlight
  outlinedCircle(g, 66, 23, 2.4, '#ffe9a0');
  // cockpit window
  px(g, 25, 10, 30, 16, K);
  px(g, 27, 12, 26, 13, '#2a1b22');
  px(g, 21, 12, 4, 14, K);
  px(g, 22, 13, 2, 12, '#1a5aa8');
  // driver
  drawDriverGrid(g, 'peach', 26, 0, 2);
  // window frame / windshield
  px(g, 25, 11, 28, 2, '#2f84e0');
  px(g, 25, 24, 30, 2, '#1a5aa8');
  box(g, 52, 9, 6, 17, '#8fd0ff');
  px(g, 54, 11, 2, 12, '#d8f1ff');
  // wheels (steel hubs)
  wheel(g, 16, 31, 6.5, CHROME);
  wheel(g, 64, 31, 6.5, CHROME);
}

function drawDaisySide(g: Ctx): void {
  // silver rear wing
  box(g, 1, 8, 17, 4, '#c7ccd6');
  px(g, 2, 8, 15, 1, '#ffffff');
  px(g, 8, 12, 3, 11, '#8b919c');
  px(g, 1, 8, 3, 8, '#8b919c');
  // grey body
  box(g, 6, 23, 68, 11, '#b9bec7');
  px(g, 8, 23, 50, 2, '#eef2f7');
  px(g, 7, 31, 64, 3, '#6d7480');
  // red stripes (visible below the cockpit between the wheels)
  px(g, 14, 29, 50, 2, '#e53935');
  px(g, 20, 32, 36, 2, '#e53935');
  // hood / nose
  box(g, 59, 20, 15, 14, '#c9ced6');
  px(g, 61, 20, 11, 2, '#f5f7fa');
  // chrome grille
  box(g, 72, 25, 6, 8, '#9aa1ac');
  px(g, 74, 27, 1, 5, K);
  px(g, 76, 27, 1, 5, K);
  px(g, 75, 32, 4, 3, CHROME);
  // wide checker roof/cabin (visible on both sides of the driver)
  box(g, 17, 9, 46, 15, '#f2f4f8');
  for (let row = 0; row < 3; row += 1) {
    for (let col = 0; col < 11; col += 1) {
      if ((row + col) % 2 === 0) px(g, 18 + col * 4, 10 + row * 4, 4, 4, '#1c1f25');
    }
  }
  px(g, 18, 22, 44, 2, K);
  // red interior window
  px(g, 24, 17, 32, 9, K);
  px(g, 26, 18, 28, 8, '#7a1f24');
  px(g, 22, 12, 4, 14, K);
  px(g, 23, 13, 2, 12, '#ffd23f');
  // driver
  drawDriverGrid(g, 'daisy', 26, 0, 2);
  // checker/roof lip + windshield
  px(g, 25, 24, 29, 2, '#6d7480');
  box(g, 53, 10, 6, 16, '#bfe6ff');
  px(g, 55, 12, 2, 11, '#eaf7ff');
  // race number 106 on a dark door plate between the wheels
  box(g, 28, 27, 19, 8, '#1c1f25');
  drawDigits(g, '106', 32, 29, '#ffffff');
  // wheels red hubs
  sideWheels(g, '#e53935');
}

function drawBowserSide(g: Ctx): void {
  const GREEN = '#3fa34a';
  const GDARK = '#246b2e';
  const GLIGHT = '#7bd66b';
  const CREAM = '#ffe6a8';
  const CREAM_D = '#d9b56a';
  const ORANGE = '#e8812c';
  const ODARK = '#a84f16';
  const OLIGHT = '#ffb05a';
  const RED = '#d32f2f';
  const RDARK = '#8f1d1d';
  // rear exhaust flame + stub
  px(g, 0, 29, 4, 4, K);
  px(g, 1, 30, 4, 3, '#ff8a2a');
  px(g, 2, 31, 3, 2, '#ffe066');
  px(g, 4, 32, 4, 3, CHROME_DARK);
  // green wing stub behind the shell
  box(g, 2, 12, 8, 14, GDARK);
  px(g, 3, 13, 5, 4, RED);
  px(g, 3, 18, 5, 4, RDARK);
  box(g, 2, 9, 4, 4, CREAM);
  box(g, 6, 8, 4, 4, CREAM);
  // hulking orange/red muscle body
  box(g, 4, 23, 71, 12, ORANGE);
  px(g, 6, 23, 50, 2, OLIGHT);
  px(g, 5, 32, 68, 3, ODARK);
  // red flame stripes along the rocker panel
  px(g, 20, 29, 10, 3, RED);
  px(g, 24, 27, 5, 2, RED);
  px(g, 30, 29, 8, 3, RDARK);
  px(g, 56, 28, 8, 3, RED);
  px(g, 60, 26, 4, 2, RED);
  // green shell roof over the rear half
  box(g, 4, 12, 24, 15, GREEN);
  px(g, 5, 18, 21, 8, GDARK);
  box(g, 8, 6, 18, 9, GREEN);
  px(g, 10, 7, 12, 2, GLIGHT);
  // shell cream rim + plate pattern
  px(g, 4, 24, 24, 3, CREAM);
  px(g, 5, 27, 22, 1, CREAM_D);
  for (const [x, y] of [
    [9, 13],
    [17, 11],
    [22, 16],
    [13, 19],
  ] as const) {
    px(g, x, y, 5, 4, GDARK);
    px(g, x + 1, y, 2, 1, GLIGHT);
  }
  // big cream shell spikes
  spike(g, 9, 8, 7, 7, CREAM);
  spike(g, 16, 6, 8, 6, CREAM);
  spike(g, 24, 7, 7, 7, CREAM);
  // orange hood / nose block
  box(g, 54, 20, 22, 15, ORANGE);
  px(g, 56, 20, 17, 2, OLIGHT);
  px(g, 55, 33, 20, 2, ODARK);
  // red flame badge on the nose
  px(g, 58, 27, 4, 5, RED);
  px(g, 62, 25, 4, 7, '#ff6a2a');
  px(g, 66, 27, 4, 5, RED);
  // cream horns on the hood (two stacked curved horns pointing forward)
  box(g, 61, 12, 9, 4, CREAM);
  px(g, 64, 11, 8, 3, CREAM);
  px(g, 70, 10, 6, 3, CREAM);
  px(g, 75, 9, 4, 3, CREAM);
  px(g, 66, 15, 8, 1, CREAM_D);
  box(g, 63, 17, 11, 4, CREAM);
  px(g, 68, 16, 8, 3, CREAM);
  px(g, 74, 15, 5, 3, CREAM);
  px(g, 77, 14, 2, 2, CREAM);
  px(g, 68, 20, 8, 1, CREAM_D);
  // menacing headlight (angry red-brow slit)
  box(g, 68, 23, 10, 6, '#1b1418');
  px(g, 69, 23, 8, 2, RED);
  px(g, 70, 25, 6, 2, '#ffe066');
  px(g, 71, 25, 2, 2, '#fff6c2');
  px(g, 75, 26, 3, 1, '#ff8a2a');
  // gold/black bumper + skid bar
  box(g, 74, 29, 6, 5, '#ffd23f');
  px(g, 76, 31, 4, 1, K);
  px(g, 2, 34, 6, 2, CHROME_DARK);
  // cockpit hole (driver sits in the shell)
  px(g, 26, 7, 30, 20, K);
  px(g, 28, 9, 26, 17, '#261a22');
  px(g, 24, 9, 3, 17, K);
  px(g, 25, 10, 1, 15, CREAM_D);
  // driver: Bowser
  drawDriverGrid(g, 'bowser', 27, 0, 2);
  // cream/gold windshield + green rim lip
  box(g, 54, 7, 5, 20, '#ffd76a');
  px(g, 56, 9, 2, 14, '#fff3c4');
  px(g, 26, 26, 30, 2, K);
  px(g, 27, 26, 28, 1, CREAM);
  // gold/black wheels
  wheel(g, 15, 30, 8, '#ffd23f', '#ffd23f');
  wheel(g, 66, 30, 8, '#ffd23f', '#ffd23f');
}

function drawWaluigiSide(g: Ctx): void {
  const PUR = '#6a3fc2';
  const PUR_D = '#3f2484';
  const PUR_L = '#9d6bff';
  const GOLD = '#ffd23f';
  const GOLD_D = '#c98f1a';
  const BALL = '#dff04a';
  // tennis racket rear wing: gold hoop + strings + handle
  outlinedCircle(g, 10, 9, 7, PUR_D, K, 1.4);
  circle(g, 10, 9, 5.4, '#3a2a6a');
  for (const i of [-3, -1, 1, 3]) {
    px(g, 10 + i, 4, 1, 10, GOLD);
    px(g, 5, 9 + i, 10, 1, GOLD);
  }
  g.strokeStyle = GOLD;
  g.lineWidth = 2;
  g.beginPath();
  g.arc(10, 9, 7, 0, Math.PI * 2);
  g.stroke();
  px(g, 8, 16, 4, 11, K);
  px(g, 9, 16, 2, 10, PUR);
  px(g, 9, 19, 2, 2, GOLD);
  // pointed swept-up tail with gold tip
  box(g, 2, 27, 8, 7, PUR);
  px(g, 1, 29, 3, 4, PUR_L);
  box(g, 3, 25, 5, 3, PUR);
  box(g, 4, 22, 4, 3, PUR);
  px(g, 5, 20, 3, 3, GOLD);
  px(g, 0, 31, 2, 2, K);
  // long low purple body
  box(g, 6, 25, 67, 11, PUR);
  px(g, 8, 25, 52, 2, PUR_L);
  px(g, 7, 33, 64, 3, PUR_D);
  // gold side stripe
  px(g, 14, 31, 46, 2, GOLD);
  px(g, 60, 31, 10, 2, GOLD_D);
  // pointed wedge nose with rake teeth
  box(g, 66, 22, 10, 13, PUR);
  px(g, 68, 22, 7, 2, PUR_L);
  box(g, 72, 26, 6, 5, PUR);
  px(g, 73, 27, 5, 2, PUR_L);
  px(g, 78, 28, 2, 2, GOLD);
  box(g, 69, 33, 8, 3, GOLD_D);
  px(g, 71, 35, 1, 3, K);
  px(g, 74, 35, 1, 3, K);
  px(g, 77, 35, 1, 2, K);
  // yellow Γ (inverted L) decal on the door
  px(g, 34, 26, 11, 3, K);
  px(g, 34, 26, 3, 8, K);
  px(g, 35, 27, 8, 1, GOLD);
  px(g, 35, 27, 1, 5, GOLD);
  // tennis-ball yellow hood ornament
  outlinedCircle(g, 68, 23, 2.6, BALL);
  px(g, 67, 22, 1, 2, '#ffffff');
  px(g, 69, 24, 1, 1, '#ffffff');
  // cockpit hole (long low cabin)
  px(g, 24, 9, 32, 18, K);
  px(g, 26, 11, 28, 15, '#241a38');
  px(g, 22, 11, 4, 15, K);
  px(g, 23, 12, 2, 13, PUR_L);
  // driver: Waluigi (1 px lower for the sleek silhouette)
  drawDriverGrid(g, 'waluigi', 26, 1, 2);
  // gold windshield frame + purple rim
  box(g, 53, 9, 5, 17, GOLD);
  px(g, 55, 11, 2, 12, '#fff3c4');
  px(g, 24, 25, 32, 2, K);
  px(g, 25, 25, 30, 1, PUR_D);
  px(g, 30, 25, 16, 1, GOLD);
  // black/gold wheels
  wheel(g, 16, 30, 6.5, '#141018', GOLD);
  wheel(g, 64, 30, 6.5, '#141018', GOLD);
}
const DIGITS: Record<string, string[]> = {
  '1': ['.#.', '##.', '.#.', '.#.', '###'],
  '0': ['###', '#.#', '#.#', '#.#', '###'],
  '6': ['.##', '#..', '###', '#.#', '###'],
};

function drawDigits(g: Ctx, text: string, x: number, y: number, color: string): void {
  let cx = x;
  for (const ch of text) {
    const rows = DIGITS[ch];
    if (rows) {
      rows.forEach((row, ry) => {
        for (let rx = 0; rx < row.length; rx += 1) if (row[rx] === '#') px(g, cx + rx, y + ry, 1, 1, color);
      });
    }
    cx += 4;
  }
}

const SIDE_DRAW: Record<PlayerId, (g: Ctx) => void> = {
  mario: drawMarioSide,
  luigi: drawLuigiSide,
  peach: drawPeachSide,
  daisy: drawDaisySide,
  bowser: drawBowserSide,
  waluigi: drawWaluigiSide,
};

// ---------------------------------------------------------------- hero cars: rear view (48x46)

function tallWheels(g: Ctx, hub: string): void {
  wheel(g, 7, 37, 7, hub);
  wheel(g, 41, 37, 7, hub);
}

function drawMarioRear(g: Ctx): void {
  tallWheels(g, '#e53935');
  box(g, 9, 15, 30, 4, '#2f6fd0');
  px(g, 10, 16, 28, 1, '#63b0ff');
  px(g, 7, 12, 4, 10, '#e53935');
  px(g, 37, 12, 4, 10, '#e53935');
  px(g, 16, 19, 3, 9, '#264f92');
  px(g, 29, 19, 3, 9, '#264f92');
  // rear body
  box(g, 8, 25, 32, 14, '#1f6fd0');
  px(g, 10, 25, 28, 2, '#63b0ff');
  px(g, 9, 36, 30, 3, '#123f7a');
  px(g, 9, 38, 30, 3, '#e53935');
  // tail lights + yellow plate
  box(g, 9, 28, 5, 5, '#ff5a4a');
  box(g, 34, 28, 5, 5, '#ff5a4a');
  box(g, 19, 29, 10, 6, '#ffd23f');
  px(g, 21, 31, 6, 1, '#3a2208');
  px(g, 18, 40, 4, 4, CHROME_DARK);
  px(g, 26, 40, 4, 4, CHROME_DARK);
  // driver back of head over rear deck
  drawRearDriver(g, 'mario', 24, 2);
}

function drawLuigiRear(g: Ctx): void {
  tallWheels(g, '#c47a3a');
  // big black wing
  box(g, 3, 7, 42, 6, '#22222c');
  px(g, 4, 8, 40, 1, '#6b6b84');
  px(g, 2, 5, 4, 11, '#c7ccd6');
  px(g, 42, 5, 4, 11, '#c7ccd6');
  px(g, 10, 13, 3, 14, '#15151c');
  px(g, 35, 13, 3, 14, '#15151c');
  // rear body
  box(g, 8, 25, 32, 14, '#23232c');
  px(g, 10, 25, 28, 2, '#55556a');
  px(g, 9, 36, 30, 3, '#101015');
  // yellow tail lights
  box(g, 9, 28, 5, 5, '#ffe066');
  box(g, 34, 28, 5, 5, '#ffe066');
  px(g, 12, 29, 3, 1, '#fff6c2');
  px(g, 33, 29, 3, 1, '#fff6c2');
  // diffuser
  px(g, 11, 37, 26, 4, CHROME_DARK);
  px(g, 14, 37, 2, 4, K);
  px(g, 20, 37, 2, 4, K);
  px(g, 26, 37, 2, 4, K);
  px(g, 32, 37, 2, 4, K);
  // driver
  drawRearDriver(g, 'luigi', 24, 2);
}

function drawPeachRear(g: Ctx): void {
  tallWheels(g, CHROME);
  // rounded beetle rear
  box(g, 10, 26, 28, 14, '#2f84e0');
  box(g, 5, 29, 38, 10, '#2f84e0');
  px(g, 12, 26, 24, 2, '#7cc4ff');
  px(g, 7, 36, 34, 3, '#1a5aa8');
  // rear wood engine lid
  box(g, 15, 29, 18, 8, '#b97a3a');
  px(g, 16, 32, 16, 1, '#8a5626');
  px(g, 16, 35, 16, 1, '#8a5626');
  // round tail lights
  outlinedCircle(g, 8, 31, 2.6, '#ff5a4a');
  outlinedCircle(g, 40, 31, 2.6, '#ff5a4a');
  // chrome bumper
  box(g, 4, 38, 40, 4, CHROME);
  // driver
  drawRearDriver(g, 'peach', 24, 2);
}

function drawDaisyRear(g: Ctx): void {
  tallWheels(g, '#e53935');
  // silver wing
  box(g, 4, 8, 40, 4, '#c7ccd6');
  px(g, 5, 8, 38, 1, '#ffffff');
  px(g, 2, 8, 3, 8, '#8b919c');
  px(g, 43, 8, 3, 8, '#8b919c');
  px(g, 10, 12, 3, 14, CHROME_DARK);
  px(g, 35, 12, 3, 14, CHROME_DARK);
  // grey body
  box(g, 8, 25, 32, 14, '#b9bec7');
  px(g, 10, 25, 28, 2, '#eef2f7');
  px(g, 9, 37, 30, 3, '#6d7480');
  // checker band + red stripe
  for (let col = 0; col < 8; col += 1) {
    px(g, 9 + col * 4, 29, 4, 4, col % 2 === 0 ? '#1c1f25' : '#f2f4f8');
  }
  px(g, 9, 35, 30, 2, '#e53935');
  // tail lights
  box(g, 9, 26, 5, 4, '#ff5a4a');
  box(g, 34, 26, 5, 4, '#ff5a4a');
  // red seat behind driver
  box(g, 14, 21, 20, 8, '#7a1f24');
  // driver
  drawRearDriver(g, 'daisy', 24, 2);
  // bumper
  box(g, 6, 39, 36, 4, CHROME);
}

// ---------------------------------------------------------------- hero cars: front view (48x46)

function drawMarioFront(g: Ctx): void {
  tallWheels(g, '#e53935');
  // wing tips
  box(g, 1, 12, 7, 6, '#2f6fd0');
  px(g, 1, 12, 3, 6, '#e53935');
  box(g, 40, 12, 7, 6, '#2f6fd0');
  px(g, 44, 12, 3, 6, '#e53935');
  // body
  box(g, 7, 25, 34, 15, '#1f6fd0');
  px(g, 9, 25, 30, 2, '#63b0ff');
  px(g, 8, 36, 32, 4, '#123f7a');
  // red nose stripe
  px(g, 21, 26, 6, 12, '#e53935');
  px(g, 20, 26, 8, 1, '#ff8a7a');
  // yellow headlights
  box(g, 8, 28, 6, 5, '#ffe066');
  box(g, 34, 28, 6, 5, '#ffe066');
  px(g, 11, 29, 2, 2, '#fff6c2');
  px(g, 33, 29, 2, 2, '#fff6c2');
  // bumper
  box(g, 5, 38, 38, 4, CHROME);
  // windshield pillars
  box(g, 7, 15, 4, 12, '#ffe066');
  box(g, 37, 15, 4, 12, '#ffe066');
  // driver
  drawDriverGrid(g, 'mario', 10, 0, 2);
  // dash lip
  px(g, 11, 25, 26, 2, K);
  px(g, 12, 25, 24, 1, '#ffd23f');
}

function drawLuigiFront(g: Ctx): void {
  tallWheels(g, '#c47a3a');
  // black wing tips
  box(g, 1, 9, 8, 7, '#22222c');
  px(g, 2, 9, 6, 1, CHROME_DARK);
  box(g, 39, 9, 8, 7, '#22222c');
  px(g, 40, 9, 6, 1, CHROME_DARK);
  // body
  box(g, 7, 25, 34, 15, '#23232c');
  px(g, 9, 25, 30, 2, '#55556a');
  px(g, 8, 36, 32, 4, '#101015');
  // yellow stripe + headlights
  px(g, 22, 26, 4, 10, '#ffe066');
  box(g, 9, 28, 5, 5, '#ffe066');
  box(g, 34, 28, 5, 5, '#ffe066');
  px(g, 11, 29, 3, 2, '#fff6c2');
  px(g, 32, 29, 3, 2, '#fff6c2');
  // splitter
  box(g, 4, 38, 40, 4, CHROME_DARK);
  // windshield yellow pillars
  box(g, 7, 16, 4, 11, '#ffe066');
  box(g, 37, 16, 4, 11, '#ffe066');
  // driver
  drawDriverGrid(g, 'luigi', 10, 0, 2);
  px(g, 11, 25, 26, 2, K);
  px(g, 12, 25, 24, 1, '#ffe066');
}

function drawPeachFront(g: Ctx): void {
  tallWheels(g, CHROME);
  // rounded beetle front
  box(g, 10, 24, 28, 16, '#2f84e0');
  box(g, 6, 27, 36, 13, '#2f84e0');
  px(g, 12, 24, 24, 2, '#7cc4ff');
  px(g, 8, 36, 32, 4, '#1a5aa8');
  // hood wood strip
  box(g, 17, 29, 14, 6, '#b97a3a');
  px(g, 19, 31, 10, 1, '#8a5626');
  px(g, 19, 33, 10, 1, '#8a5626');
  // round headlights + chrome bumper
  outlinedCircle(g, 9, 29, 3, '#ffe9a0');
  outlinedCircle(g, 39, 29, 3, '#ffe9a0');
  box(g, 4, 39, 40, 4, CHROME);
  // windshield light blue pillars
  box(g, 7, 15, 4, 12, '#8fd0ff');
  box(g, 37, 15, 4, 12, '#8fd0ff');
  // driver
  drawDriverGrid(g, 'peach', 10, 0, 2);
  px(g, 11, 25, 26, 2, K);
  px(g, 12, 25, 24, 1, '#2f84e0');
}

function drawDaisyFront(g: Ctx): void {
  tallWheels(g, '#e53935');
  // silver wing tips
  box(g, 1, 10, 7, 6, '#c7ccd6');
  px(g, 2, 10, 5, 1, '#ffffff');
  box(g, 40, 10, 7, 6, '#c7ccd6');
  px(g, 41, 10, 5, 1, '#ffffff');
  // grey body
  box(g, 7, 25, 34, 15, '#b9bec7');
  px(g, 9, 25, 30, 2, '#eef2f7');
  px(g, 8, 37, 32, 3, '#6d7480');
  // checker hood band
  for (let col = 0; col < 8; col += 1) {
    px(g, 10 + col * 4, 27, 4, 4, col % 2 === 0 ? '#1c1f25' : '#f2f4f8');
  }
  // red stripe + grille
  px(g, 10, 32, 28, 2, '#e53935');
  box(g, 19, 32, 10, 8, '#9aa1ac');
  px(g, 21, 33, 1, 6, K);
  px(g, 24, 33, 1, 6, K);
  px(g, 27, 33, 1, 6, K);
  px(g, 18, 37, 4, 2, '#ffe9a0');
  px(g, 26, 37, 4, 2, '#ffe9a0');
  // red interior pillars
  box(g, 7, 16, 4, 11, '#7a1f24');
  box(g, 37, 16, 4, 11, '#7a1f24');
  // driver
  drawDriverGrid(g, 'daisy', 10, 0, 2);
  px(g, 11, 25, 26, 2, K);
  px(g, 12, 25, 24, 1, '#b9bec7');
  // bumper
  box(g, 6, 40, 36, 4, CHROME);
}

function drawBowserRear(g: Ctx): void {
  const GREEN = '#3fa34a';
  const GDARK = '#246b2e';
  const GLIGHT = '#7bd66b';
  const CREAM = '#ffe6a8';
  const CREAM_D = '#d9b56a';
  const ORANGE = '#e8812c';
  const ODARK = '#a84f16';
  const OLIGHT = '#ffb05a';
  const GOLD = '#ffd23f';
  // gold/black wheels
  wheel(g, 7, 37, 7, GOLD, GOLD);
  wheel(g, 41, 37, 7, GOLD, GOLD);
  // spread wings behind the shell
  box(g, 1, 9, 10, 15, GDARK);
  box(g, 37, 9, 10, 15, GDARK);
  px(g, 2, 10, 5, 3, ORANGE);
  px(g, 2, 15, 5, 3, '#d32f2f');
  px(g, 41, 10, 5, 3, ORANGE);
  px(g, 41, 15, 5, 3, '#d32f2f');
  px(g, 2, 20, 4, 2, OLIGHT);
  px(g, 42, 20, 4, 2, OLIGHT);
  box(g, 1, 6, 4, 5, CREAM);
  box(g, 43, 6, 4, 5, CREAM);
  // chunky rear chassis
  box(g, 8, 27, 32, 12, ORANGE);
  px(g, 10, 27, 28, 2, OLIGHT);
  px(g, 9, 36, 30, 3, ODARK);
  px(g, 10, 31, 28, 2, '#d32f2f');
  // big green shell with cream rim + plates
  outlinedCircle(g, 24, 27, 13, GREEN, K, 1.6);
  px(g, 13, 33, 22, 4, CREAM);
  px(g, 15, 37, 18, 2, CREAM_D);
  for (const [dx, dy] of [
    [-9, -4],
    [-2, -8],
    [5, -4],
    [-11, 3],
    [-4, 0],
    [4, 0],
    [10, 3],
    [-7, 8],
    [0, 5],
    [7, 8],
  ] as const) {
    px(g, 24 + dx, 27 + dy, 5, 4, GDARK);
    px(g, 25 + dx, 27 + dy, 2, 1, GLIGHT);
  }
  // bigger cream shell spikes radiating around the shell
  spike(g, 24, 16, 10, 11, CREAM);
  spike(g, 13, 21, 8, 8, CREAM);
  spike(g, 35, 21, 8, 8, CREAM);
  spike(g, 9, 30, 8, 8, CREAM);
  spike(g, 39, 30, 8, 8, CREAM);
  // driver seen from behind: orange head, red mane, cream horns, green spiked collar
  drawRearDriver(g, 'bowser', 24, 1);
  // gold bumper
  box(g, 10, 40, 28, 3, GOLD);
  px(g, 14, 41, 4, 1, K);
  px(g, 22, 41, 4, 1, K);
  px(g, 30, 41, 4, 1, K);
}

function drawWaluigiRear(g: Ctx): void {
  const PUR = '#6a3fc2';
  const PUR_D = '#3f2484';
  const PUR_L = '#9d6bff';
  const GOLD = '#ffd23f';
  const GOLD_D = '#c98f1a';
  const BALL = '#dff04a';
  // black/gold wheels
  wheel(g, 7, 37, 7, '#141018', GOLD);
  wheel(g, 41, 37, 7, '#141018', GOLD);
  // pointed swept tail fins with gold tips
  box(g, 3, 21, 8, 13, PUR);
  px(g, 1, 18, 4, 7, PUR);
  px(g, 0, 16, 4, 4, GOLD);
  px(g, 4, 23, 3, 8, PUR_L);
  box(g, 37, 21, 8, 13, PUR);
  px(g, 43, 18, 4, 7, PUR);
  px(g, 44, 16, 4, 4, GOLD);
  px(g, 41, 23, 3, 8, PUR_L);
  // low sleek rear chassis
  box(g, 8, 25, 32, 13, PUR);
  px(g, 10, 25, 28, 2, PUR_L);
  px(g, 9, 35, 30, 3, PUR_D);
  // yellow stripe + Γ emblem tabs
  px(g, 9, 32, 30, 2, GOLD);
  px(g, 11, 29, 4, 2, GOLD);
  px(g, 11, 29, 1, 3, GOLD);
  px(g, 33, 29, 4, 2, GOLD);
  px(g, 36, 29, 1, 3, GOLD);
  // tennis-ball yellow round tail lights
  outlinedCircle(g, 11, 27, 2.6, BALL);
  outlinedCircle(g, 37, 27, 2.6, BALL);
  px(g, 10, 26, 1, 2, '#ffffff');
  px(g, 38, 28, 1, 1, '#ffffff');
  // racket-shaped rear vent below the driver
  outlinedCircle(g, 24, 34, 4.6, '#2a1f4a', GOLD, 1.4);
  for (const i of [-2, 0, 2]) {
    px(g, 24 + i, 30, 1, 8, GOLD);
    px(g, 20, 34 + i, 9, 1, GOLD);
  }
  // driver from behind: purple cap with Γ, pointed pale ears, purple shirt
  drawRearDriver(g, 'waluigi', 24, 1);
  // gold bumper with black inlays
  box(g, 7, 40, 34, 3, GOLD);
  px(g, 12, 41, 4, 1, K);
  px(g, 22, 41, 4, 1, K);
  px(g, 32, 41, 4, 1, K);
  px(g, 14, 42, 20, 1, GOLD_D);
}

const REAR_DRAW: Record<PlayerId, (g: Ctx) => void> = {
  mario: drawMarioRear,
  luigi: drawLuigiRear,
  peach: drawPeachRear,
  daisy: drawDaisyRear,
  bowser: drawBowserRear,
  waluigi: drawWaluigiRear,
};

function drawBowserFront(g: Ctx): void {
  const GREEN = '#3fa34a';
  const GDARK = '#246b2e';
  const GLIGHT = '#7bd66b';
  const CREAM = '#ffe6a8';
  const CREAM_D = '#d9b56a';
  const ORANGE = '#e8812c';
  const ODARK = '#a84f16';
  const OLIGHT = '#ffb05a';
  const RED = '#d32f2f';
  const GOLD = '#ffd23f';
  // gold/black wheels
  wheel(g, 7, 37, 7, GOLD, GOLD);
  wheel(g, 41, 37, 7, GOLD, GOLD);
  // green shell fender shoulders with cream spikes
  box(g, 1, 14, 8, 16, GREEN);
  box(g, 39, 14, 8, 16, GREEN);
  px(g, 2, 16, 4, 10, GDARK);
  px(g, 42, 16, 4, 10, GDARK);
  px(g, 2, 17, 2, 4, GLIGHT);
  px(g, 44, 17, 2, 4, GLIGHT);
  px(g, 8, 17, 2, 12, CREAM);
  px(g, 38, 17, 2, 12, CREAM);
  spike(g, 5, 15, 8, 8, CREAM);
  spike(g, 43, 15, 8, 8, CREAM);
  // chunky orange body
  box(g, 7, 25, 34, 15, ORANGE);
  px(g, 9, 25, 30, 2, OLIGHT);
  px(g, 8, 37, 32, 4, ODARK);
  // red flame hood accents
  px(g, 10, 28, 7, 2, RED);
  px(g, 31, 28, 7, 2, RED);
  px(g, 12, 32, 5, 2, '#ff6a2a');
  px(g, 31, 32, 5, 2, '#ff6a2a');
  // cream horns flanking the front
  box(g, 6, 16, 4, 5, CREAM);
  box(g, 3, 13, 5, 4, CREAM);
  box(g, 1, 10, 4, 4, CREAM);
  box(g, 1, 8, 3, 3, CREAM);
  box(g, 38, 16, 4, 5, CREAM);
  box(g, 40, 13, 5, 4, CREAM);
  box(g, 43, 10, 4, 4, CREAM);
  box(g, 44, 8, 3, 3, CREAM);
  px(g, 3, 17, 4, 1, CREAM_D);
  px(g, 41, 17, 4, 1, CREAM_D);
  // menacing headlights (angry red-brow slits)
  box(g, 8, 29, 9, 5, '#1b1418');
  px(g, 9, 29, 7, 2, RED);
  px(g, 10, 31, 5, 2, '#ffe066');
  px(g, 11, 31, 2, 2, '#fff6c2');
  px(g, 14, 32, 2, 1, '#ff8a2a');
  box(g, 31, 29, 9, 5, '#1b1418');
  px(g, 32, 29, 7, 2, RED);
  px(g, 33, 31, 5, 2, '#ffe066');
  px(g, 33, 31, 2, 2, '#fff6c2');
  px(g, 36, 32, 2, 1, '#ff8a2a');
  // toothy grille
  box(g, 20, 29, 8, 7, '#2a1a1c');
  px(g, 21, 29, 2, 2, CREAM);
  px(g, 25, 29, 2, 2, CREAM);
  px(g, 21, 34, 2, 1, CREAM);
  px(g, 25, 34, 2, 1, CREAM);
  // gold bumper with dark slots
  box(g, 4, 39, 40, 4, GOLD);
  px(g, 10, 40, 4, 2, K);
  px(g, 22, 40, 4, 2, K);
  px(g, 34, 40, 4, 2, K);
  // windshield cream/gold pillars
  box(g, 7, 15, 4, 12, '#ffd76a');
  box(g, 37, 15, 4, 12, '#ffd76a');
  // driver: Bowser face above the hood
  drawDriverGrid(g, 'bowser', 10, 0, 2);
  px(g, 11, 26, 26, 2, K);
  px(g, 12, 26, 24, 1, OLIGHT);
}

function drawWaluigiFront(g: Ctx): void {
  const PUR = '#6a3fc2';
  const PUR_D = '#3f2484';
  const PUR_L = '#9d6bff';
  const GOLD = '#ffd23f';
  const GOLD_D = '#c98f1a';
  const BALL = '#dff04a';
  // black/gold wheels
  wheel(g, 7, 37, 7, '#141018', GOLD);
  wheel(g, 41, 37, 7, '#141018', GOLD);
  // gold-framed racket wing tips on struts
  box(g, 1, 12, 7, 9, GOLD);
  px(g, 2, 14, 5, 5, PUR);
  px(g, 4, 21, 2, 7, GOLD_D);
  box(g, 40, 12, 7, 9, GOLD);
  px(g, 41, 14, 5, 5, PUR);
  px(g, 42, 21, 2, 7, GOLD_D);
  // low wide purple body
  box(g, 6, 26, 36, 13, PUR);
  px(g, 8, 26, 32, 2, PUR_L);
  px(g, 7, 37, 34, 3, PUR_D);
  // raised pointed nose ridge down the centre
  box(g, 21, 21, 6, 8, PUR);
  px(g, 23, 21, 2, 7, PUR_L);
  // yellow Γ hood marks
  px(g, 11, 29, 4, 2, GOLD);
  px(g, 11, 29, 1, 4, GOLD);
  px(g, 33, 29, 4, 2, GOLD);
  px(g, 33, 29, 1, 4, GOLD);
  // racket grille on the nose (gold rim + criss-cross strings)
  outlinedCircle(g, 24, 34, 6, '#2a1f4a', GOLD, 1.6);
  for (const i of [-3, -1, 1, 3]) {
    px(g, 24 + i, 30, 1, 8, GOLD);
    px(g, 20, 34 + i, 9, 1, GOLD);
  }
  // tennis-ball yellow round headlights
  outlinedCircle(g, 10, 31, 3.4, BALL);
  outlinedCircle(g, 38, 31, 3.4, BALL);
  px(g, 9, 29, 1, 3, '#ffffff');
  px(g, 11, 33, 1, 2, '#ffffff');
  px(g, 37, 29, 1, 3, '#ffffff');
  px(g, 39, 33, 1, 2, '#ffffff');
  // gold rake bumper with dark tine gaps
  box(g, 4, 39, 40, 4, GOLD);
  px(g, 9, 40, 3, 2, K);
  px(g, 17, 40, 3, 2, K);
  px(g, 28, 40, 3, 2, K);
  px(g, 36, 40, 3, 2, K);
  // purple/gold windshield pillars
  box(g, 7, 15, 4, 12, '#ffd23f');
  box(g, 37, 15, 4, 12, '#ffd23f');
  px(g, 8, 16, 2, 10, PUR_D);
  px(g, 38, 16, 2, 10, PUR_D);
  // driver: Waluigi face above the hood
  drawDriverGrid(g, 'waluigi', 10, 0, 2);
  px(g, 11, 26, 26, 2, K);
  px(g, 12, 26, 24, 1, PUR_D);
}

const FRONT_DRAW: Record<PlayerId, (g: Ctx) => void> = {
  mario: drawMarioFront,
  luigi: drawLuigiFront,
  peach: drawPeachFront,
  daisy: drawDaisyFront,
  bowser: drawBowserFront,
  waluigi: drawWaluigiFront,
};

// ---------------------------------------------------------------- turtle karts (3 drivers x 3 views)

interface TurtlePalette {
  body: string;
  dark: string;
  light: string;
  shell: string;
  shellDark: string;
  shellLight: string;
  flag: string;
}

function turtlePalette(i: number): TurtlePalette {
  const spec = TURTLE_STARTS[i]!;
  const base = `#${spec.color.toString(16).padStart(6, '0')}`;
  const shell = i === 0 ? '#3fae4c' : i === 1 ? '#3fa0c8' : '#4fbf5a';
  return {
    body: base,
    dark: shade(spec.color, -0.45),
    light: shade(spec.color, 0.38),
    shell,
    shellDark: i === 0 ? '#247a33' : i === 1 ? '#2a6f96' : '#2c8a3c',
    shellLight: i === 0 ? '#9be07a' : i === 1 ? '#9be0ef' : '#a8ef8a',
    flag: i === 0 ? '#ffe066' : i === 1 ? '#9be0ef' : '#ffb3d9',
  };
}

function turtleHeadSide(g: Ctx, cx: number, cy: number, p: TurtlePalette): void {
  // shell dome behind head
  g.fillStyle = K;
  g.beginPath();
  g.arc(cx - 10, cy - 2, 15, Math.PI, 0);
  g.fill();
  g.fillStyle = p.shell;
  g.beginPath();
  g.arc(cx - 10, cy - 1, 13, Math.PI, 0);
  g.fill();
  px(g, cx - 23, cy - 1, 26, 5, K);
  px(g, cx - 22, cy, 24, 3, '#ffe08a');
  for (const [dx, dy] of [
    [-16, -8],
    [-10, -11],
    [-4, -8],
    [-8, -3],
  ] as const) {
    px(g, cx + dx, cy + dy, 5, 4, p.shellDark);
    px(g, cx + dx + 1, cy + dy, 2, 1, p.shellLight);
  }
  // neck
  box(g, cx + 1, cy - 6, 8, 10, p.shell);
  // head
  box(g, cx + 5, cy - 15, 20, 15, p.shell);
  px(g, cx + 7, cy - 15, 14, 2, p.shellLight);
  px(g, cx + 6, cy - 2, 18, 3, p.shellLight);
  // snout / jaw
  box(g, cx + 22, cy - 9, 11, 8, '#ffe08a');
  px(g, cx + 24, cy - 6, 8, 4, '#ffe9a8');
  px(g, cx + 25, cy - 4, 2, 2, K);
  px(g, cx + 30, cy - 4, 2, 2, K);
  px(g, cx + 23, cy - 1, 9, 1, p.shellDark);
  // angry eyes + brows
  px(g, cx + 9, cy - 11, 6, 2, K);
  px(g, cx + 17, cy - 11, 6, 2, K);
  px(g, cx + 8, cy - 9, 7, 2, K);
  px(g, cx + 16, cy - 9, 7, 2, K);
  px(g, cx + 9, cy - 8, 5, 4, '#ffffff');
  px(g, cx + 16, cy - 8, 5, 4, '#ffffff');
  px(g, cx + 11, cy - 7, 3, 3, K);
  px(g, cx + 16, cy - 7, 3, 3, K);
  // arm to wheel
  px(g, cx + 2, cy + 4, 12, 4, K);
  px(g, cx + 3, cy + 4, 10, 2, p.shell);
}

function drawTurtleSide(g: Ctx, p: TurtlePalette): void {
  // rear spoiler + flag
  box(g, 4, 8, 18, 4, p.body);
  px(g, 5, 8, 16, 1, p.light);
  px(g, 10, 11, 3, 12, p.dark);
  box(g, 16, 4, 9, 7, p.flag);
  px(g, 21, 5, 2, 5, p.dark);
  // exhaust
  px(g, 1, 28, 8, 3, CHROME_DARK);
  // kart chassis
  box(g, 8, 23, 62, 11, p.body);
  px(g, 10, 23, 52, 2, p.light);
  px(g, 9, 31, 58, 3, p.dark);
  px(g, 67, 27, 8, 4, K);
  px(g, 68, 28, 6, 2, CHROME);
  // steering wheel
  px(g, 53, 17, 3, 8, K);
  px(g, 49, 15, 10, 3, K);
  px(g, 50, 16, 8, 1, CHROME);
  // turtle shell + evil head
  turtleHeadSide(g, 42, 21, p);
  // arm/hand over wheel
  px(g, 50, 20, 8, 3, K);
  px(g, 51, 20, 6, 2, p.shell);
  // wheels
  wheel(g, 16, 30, 7, '#e23b3b');
  wheel(g, 64, 30, 7, '#e23b3b');
}

function turtleShellCircle(g: Ctx, cx: number, cy: number, r: number, p: TurtlePalette): void {
  outlinedCircle(g, cx, cy, r, p.shell, K, 1.6);
  px(g, cx - r + 2, cy + r - 5, r * 2 - 4, 4, '#ffe08a');
  // hex plates
  for (const [dx, dy] of [
    [-6, -6],
    [2, -7],
    [-9, 1],
    [-1, 1],
    [7, 1],
    [-5, 8],
    [3, 8],
  ] as const) {
    px(g, cx + dx, cy + dy, 5, 4, p.shellDark);
    px(g, cx + dx + 1, cy + dy, 2, 1, p.shellLight);
  }
}

function drawTurtleRear(g: Ctx, p: TurtlePalette): void {
  tallWheels(g, '#e23b3b');
  // wing + flag
  box(g, 3, 7, 42, 6, p.body);
  px(g, 4, 8, 40, 1, p.light);
  px(g, 2, 5, 4, 11, p.dark);
  px(g, 42, 5, 4, 11, p.dark);
  box(g, 19, 1, 10, 8, p.flag);
  px(g, 25, 2, 2, 6, p.dark);
  // rear chassis
  box(g, 8, 25, 32, 14, p.body);
  px(g, 10, 25, 28, 2, p.light);
  px(g, 9, 36, 30, 3, p.dark);
  px(g, 10, 29, 6, 4, p.light);
  px(g, 32, 29, 6, 4, p.light);
  px(g, 10, 39, 28, 3, CHROME_DARK);
  // turtle shell seen from behind + head bump over the top
  turtleShellCircle(g, 24, 28, 12, p);
  box(g, 18, 3, 12, 11, p.shell);
  px(g, 20, 3, 8, 2, p.shellLight);
  px(g, 20, 10, 8, 3, p.shellDark);
  px(g, 21, 5, 2, 2, K);
  px(g, 25, 5, 2, 2, K);
  // angry rear spikes
  px(g, 12, 12, 4, 4, p.shellLight);
  px(g, 32, 12, 4, 4, p.shellLight);
}

function drawTurtleFront(g: Ctx, p: TurtlePalette): void {
  tallWheels(g, '#e23b3b');
  // wing tips
  box(g, 1, 10, 8, 6, p.body);
  px(g, 2, 10, 6, 1, p.light);
  box(g, 39, 10, 8, 6, p.body);
  px(g, 40, 10, 6, 1, p.light);
  // front chassis
  box(g, 7, 25, 34, 15, p.body);
  px(g, 9, 25, 30, 2, p.light);
  px(g, 8, 36, 32, 4, p.dark);
  px(g, 10, 29, 6, 4, p.light);
  px(g, 32, 29, 6, 4, p.light);
  box(g, 5, 39, 38, 4, CHROME_DARK);
  // shell shoulders
  outlinedCircle(g, 9, 27, 7, p.shell, K, 1.4);
  outlinedCircle(g, 39, 27, 7, p.shell, K, 1.4);
  // evil turtle head
  box(g, 13, 5, 22, 20, p.shell);
  px(g, 15, 5, 18, 3, p.shellLight);
  // brows + eyes
  px(g, 14, 10, 9, 2, K);
  px(g, 25, 10, 9, 2, K);
  px(g, 13, 12, 10, 2, K);
  px(g, 25, 12, 10, 2, K);
  px(g, 15, 13, 7, 5, '#ffffff');
  px(g, 26, 13, 7, 5, '#ffffff');
  px(g, 18, 14, 3, 4, K);
  px(g, 27, 14, 3, 4, K);
  // snout / jaw
  box(g, 16, 20, 16, 7, '#ffe08a');
  px(g, 17, 21, 14, 2, '#ffe9a8');
  px(g, 19, 24, 10, 1, K);
  px(g, 20, 26, 2, 2, K);
  px(g, 26, 26, 2, 2, K);
  // steering wheel
  px(g, 15, 29, 18, 4, K);
  px(g, 17, 30, 14, 2, CHROME_DARK);
  // hands
  box(g, 8, 29, 7, 5, p.shell);
  box(g, 33, 29, 7, 5, p.shell);
}

// ---------------------------------------------------------------- pickups, pips & FX

function drawPipe(g: Ctx): void {
  const G = '#33b24a';
  const Gl = '#8fef7a';
  const Gd = '#1d7a36';
  const Gw = '#e6ffd9';
  // body
  px(g, 10, 18, 36, 28, K);
  px(g, 12, 18, 32, 27, G);
  px(g, 16, 18, 7, 27, Gl);
  px(g, 18, 18, 3, 27, Gw);
  px(g, 38, 18, 6, 27, Gd);
  px(g, 35, 18, 3, 27, '#279544');
  for (const y of [24, 32, 40]) {
    px(g, 14, y, 3, 2, Gd);
    px(g, 42, y, 3, 2, '#155c29');
  }
  // lip
  px(g, 2, 4, 52, 16, K);
  px(g, 4, 6, 48, 12, G);
  px(g, 4, 6, 48, 3, '#5fdc63');
  px(g, 7, 6, 18, 3, Gl);
  px(g, 9, 7, 7, 2, Gw);
  px(g, 4, 15, 48, 3, Gd);
  px(g, 24, 6, 3, 12, Gd);
  px(g, 40, 9, 3, 8, '#279544');
  px(g, 4, 19, 48, 2, K);
  px(g, 6, 11, 3, 3, Gd);
  px(g, 46, 10, 3, 3, '#155c29');
  px(g, 10, 8, 3, 3, '#ffffff');
}

function drawShiitake(g: Ctx): void {
  const b = 2;
  const R = (x: number, y: number, w: number, h: number, c: string) => px(g, x * b, y * b, w * b, h * b, c);
  R(3, 15, 4, 2, K);
  R(11, 15, 4, 2, K);
  R(5, 10, 8, 7, K);
  R(6, 10, 6, 6, '#f6e3bf');
  R(10, 11, 2, 4, '#d9b98a');
  R(7, 11, 1, 2, K);
  R(10, 11, 1, 2, K);
  R(8, 13, 1, 1, '#e07a8a');
  R(10, 13, 1, 1, '#e07a8a');
  R(4, 1, 8, 1, K);
  R(2, 2, 12, 1, K);
  R(1, 3, 14, 4, K);
  R(2, 7, 12, 2, K);
  R(5, 2, 6, 1, '#c97a2e');
  R(3, 3, 10, 4, '#b5651d');
  R(2, 7, 12, 1, '#7f4314');
  R(5, 2, 4, 1, '#e09a4a');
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
  const Y = '#ffd23f';
  px(g, 6, 0, 2, 14, Y);
  px(g, 0, 6, 14, 2, Y);
  px(g, 3, 3, 8, 8, Y);
  px(g, 5, 5, 4, 4, '#fff6c2');
  px(g, 6, 12, 2, 2, '#3a2408');
  px(g, 0, 6, 1, 2, '#3a2408');
  px(g, 13, 6, 1, 2, '#3a2408');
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

function drawPipOn(g: Ctx): void {
  const ink = '#120c12';
  px(g, 1, 0, 9, 1, ink);
  px(g, 1, 10, 9, 1, ink);
  px(g, 0, 1, 1, 9, ink);
  px(g, 10, 1, 1, 9, ink);
  px(g, 1, 1, 9, 9, '#ffd23f');
  px(g, 1, 7, 9, 3, '#d99a1c');
  px(g, 1, 1, 9, 2, '#ffe27a');
  px(g, 2, 2, 3, 3, '#fff6c2');
  px(g, 7, 7, 2, 2, '#b97c12');
}

function drawPipOff(g: Ctx): void {
  const ink = '#0a0710';
  px(g, 1, 0, 9, 1, ink);
  px(g, 1, 10, 9, 1, ink);
  px(g, 0, 1, 1, 9, ink);
  px(g, 10, 1, 1, 9, ink);
  px(g, 1, 1, 9, 9, '#8d83a0');
  px(g, 2, 2, 7, 7, '#2d2538');
  px(g, 3, 3, 5, 5, '#1a1424');
  px(g, 2, 2, 7, 1, '#3a3048');
}

// ---------------------------------------------------------------- 8x6 maze background + foreground

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Corridor rectangles in world coords: cell junction + arms toward each open neighbor. */
function corridorRects(): Rect[] {
  const rects: Rect[] = [];
  for (let r = 0; r < ROWS; r += 1) {
    for (let c = 0; c < COLS; c += 1) {
      const cx = laneX(c);
      const cy = laneY(r);
      const x0 = GRID_X + c * CELL_W;
      const y0 = GRID_Y + r * CELL_H;
      const mask = openMask(c, r);
      // junction chamber (always carved)
      rects.push({ x: cx - V_LANE_HALF, y: cy - LANE_HALF, w: V_LANE_HALF * 2, h: LANE_HALF * 2 });
      if (canMove(mask, 'left')) rects.push({ x: x0, y: cy - LANE_HALF, w: cx - V_LANE_HALF - x0, h: LANE_HALF * 2 });
      if (canMove(mask, 'right')) rects.push({ x: cx + V_LANE_HALF, y: cy - LANE_HALF, w: x0 + CELL_W - (cx + V_LANE_HALF), h: LANE_HALF * 2 });
      if (canMove(mask, 'up')) rects.push({ x: cx - V_LANE_HALF, y: y0, w: V_LANE_HALF * 2, h: cy - LANE_HALF - y0 });
      if (canMove(mask, 'down')) rects.push({ x: cx - V_LANE_HALF, y: cy + LANE_HALF, w: V_LANE_HALF * 2, h: y0 + CELL_H - (cy + LANE_HALF) });
    }
  }
  return rects;
}

function inRects(x: number, y: number, rects: readonly Rect[], pad = 0): boolean {
  for (const r of rects) {
    if (x >= r.x - pad && x <= r.x + r.w + pad && y >= r.y - pad && y <= r.y + r.h + pad) return true;
  }
  return false;
}

function drawSkyAndMountain(g: Ctx): void {
  // sky gradient
  const sky = g.createLinearGradient(0, 0, 0, SURFACE_Y);
  sky.addColorStop(0, '#4fa8f0');
  sky.addColorStop(0.65, '#9ad4ff');
  sky.addColorStop(1, '#dff2ff');
  g.fillStyle = sky;
  g.fillRect(0, 0, VIEW_W, SURFACE_Y + 2);
  // sun
  circle(g, 1090, 46, 34, 'rgba(255,236,150,0.35)');
  circle(g, 1090, 46, 24, '#ffe566');
  circle(g, 1090, 46, 17, '#fff3b0');
  // clouds
  const cloud = (x: number, y: number, s: number): void => {
    px(g, x, y, 44 * s, 9 * s, '#ffffff');
    px(g, x + 8 * s, y - 6 * s, 22 * s, 8 * s, '#ffffff');
    px(g, x + 28 * s, y - 3 * s, 18 * s, 6 * s, '#f1f9ff');
    px(g, x + 4 * s, y + 7 * s, 40 * s, 3 * s, '#cfeaff');
  };
  cloud(120, 36, 1.2);
  cloud(430, 24, 0.9);
  cloud(590, 64, 0.7);
  cloud(1170, 22, 0.8);
  // far hills
  g.fillStyle = '#6f9ec0';
  g.beginPath();
  g.moveTo(0, SURFACE_Y);
  g.lineTo(0, 92);
  g.lineTo(110, 70);
  g.lineTo(230, 96);
  g.lineTo(320, 82);
  g.lineTo(420, SURFACE_Y);
  g.closePath();
  g.fill();
  g.fillStyle = '#5b86ab';
  g.beginPath();
  g.moveTo(1080, SURFACE_Y);
  g.lineTo(1180, 78);
  g.lineTo(1280, 92);
  g.lineTo(1280, SURFACE_Y);
  g.closePath();
  g.fill();
  // Gold Mountain silhouette (rocky, snow cap, gold veins)
  const peak = (x0: number, base: number, top: number, w: number, fill: string, snow: string): void => {
    const steps = 12;
    for (let i = 0; i < steps; i += 1) {
      const t = i / (steps - 1);
      const halfW = (w / 2) * (1 - t * 0.92);
      const y = base - (base - top) * t;
      const stepH = (base - top) / steps + 1;
      px(g, Math.round(x0 - halfW), Math.round(y), Math.round(halfW * 2), Math.ceil(stepH), fill);
      if (t < 0.28) px(g, Math.round(x0 - halfW * 0.72), Math.round(y), Math.round(halfW * 1.44), Math.ceil(stepH), snow);
    }
  };
  peak(690, 112, 34, 250, '#4d6a7a', '#e8f4fb');
  peak(900, SURFACE_Y, 8, 340, '#7a5c3e', '#f4fbff');
  // snow highlight + gold veins on the main peak
  px(g, 872, 22, 56, 8, '#ffffff');
  px(g, 848, 30, 104, 8, '#e8f4fb');
  for (const [x, y, w, h] of [
    [820, 76, 14, 4],
    [860, 90, 20, 4],
    [922, 68, 16, 4],
    [982, 92, 18, 4],
    [892, 54, 10, 3],
  ] as const) {
    px(g, x, y, w, h, '#ffd23f');
    px(g, x + 2, y, Math.max(2, w - 6), 2, '#fff2a8');
  }
  // signboard on the mountain face
  px(g, 752, 66, 256, 42, K);
  px(g, 756, 70, 248, 34, '#5a3418');
  px(g, 760, 74, 240, 26, '#8a5a28');
  px(g, 760, 74, 240, 3, '#c98a3a');
  px(g, 786, 100, 8, 16, '#3a2412');
  px(g, 966, 100, 8, 16, '#3a2412');
  // road strip (surface at SURFACE_Y, rock cap starts below)
  px(g, 0, SURFACE_Y, VIEW_W, ROCK_TOP_Y - SURFACE_Y, '#5a4030');
  px(g, 0, SURFACE_Y, VIEW_W, 2, '#e2b567');
  px(g, 0, SURFACE_Y + 2, VIEW_W, 3, '#7c5a3e');
  for (let x = 0; x < VIEW_W; x += 28) {
    px(g, x + 4, SURFACE_Y + 7, 14, 4, '#3d2a1d');
    if ((x / 28) % 3 === 0) px(g, x + 22, SURFACE_Y + 5, 3, 3, '#ffd23f');
  }
  px(g, 0, ROCK_TOP_Y - 2, VIEW_W, 2, K);
}

function drawRockAndTunnels(g: Ctx): void {
  // solid rock fill
  px(g, 0, ROCK_TOP_Y, VIEW_W, VIEW_H - ROCK_TOP_Y, '#46332a');
  // strata bands + texture
  for (let y = ROCK_TOP_Y; y < VIEW_H; y += 12) {
    const band = (Math.floor(y / 12) + Math.floor(hash(3, Math.floor(y / 12)) % 3)) % 2;
    px(g, 0, y, VIEW_W, 1, band === 0 ? '#523c31' : '#3c2c25');
    if (hash(7, Math.floor(y / 12)) % 4 === 0) px(g, 0, y + 4, VIEW_W, 2, '#3f2e27');
  }
  // rock blocks in the grid cells (subtle brick/rock patches)
  for (let r = 0; r < ROWS; r += 1) {
    for (let c = 0; c < COLS; c += 1) {
      const x0 = GRID_X + c * CELL_W;
      const y0 = GRID_Y + r * CELL_H;
      for (let k = 0; k < 5; k += 1) {
        const hx = x0 + (hash(c * 31 + k, r * 17 + 3) % (CELL_W - 24));
        const hy = y0 + (hash(c * 13 + 5, r * 29 + k) % (CELL_H - 16));
        const hh = hash(c + k, r * 7 + 1) % 4;
        if (hh === 0) px(g, hx, hy, 18, 9, '#503a2f');
        else if (hh === 1) px(g, hx, hy, 10, 6, '#3b2a23');
        else if (hh === 2) px(g, hx, hy, 14, 3, '#5c4436');
      }
    }
  }
  // ore flecks in the rock
  for (let i = 0; i < 180; i += 1) {
    const ox = hash(i, 11) % VIEW_W;
    const oy = ROCK_TOP_Y + 6 + (hash(i, 23) % (VIEW_H - ROCK_TOP_Y - 12));
    const kind = i % 5;
    const col = kind === 0 ? '#ffd23f' : kind === 1 ? '#ffbf3f' : kind === 2 ? '#b996ff' : kind === 3 ? '#6fe0d0' : '#ffe98a';
    px(g, ox, oy, 4, 3, col);
    px(g, ox + 1, oy, 2, 1, '#fff6c2');
  }

  const rects = corridorRects();
  // rim highlight around the tunnel system (slightly expanded union)
  g.fillStyle = '#8a6a4c';
  for (const r of rects) g.fillRect(r.x - 3, r.y - 3, r.w + 6, r.h + 6);
  g.fillStyle = '#241b1e';
  for (const r of rects) g.fillRect(r.x, r.y, r.w, r.h);

  // clip to tunnel network and paint depth shading, floor strips, start/checker marks
  g.save();
  g.beginPath();
  for (const r of rects) g.rect(r.x, r.y, r.w, r.h);
  g.clip();
  // horizontal gradient/tint by row
  for (let r = 0; r < ROWS; r += 1) {
    const cy = laneY(r);
    px(g, 0, cy - LANE_HALF - 2, VIEW_W, LANE_HALF * 2 + 4, r % 2 === 0 ? '#251b1f' : '#2a1f22');
    // ceiling shadow and floor line for horizontal corridors
    px(g, 0, cy - LANE_HALF, VIEW_W, 4, '#181215');
    px(g, 0, cy + LANE_HALF - 4, VIEW_W, 4, '#1a1316');
    px(g, 0, cy + LANE_HALF - 1, VIEW_W, 2, '#3c2c2a');
  }
  for (let c = 0; c < COLS; c += 1) {
    const cx = laneX(c);
    px(g, cx - V_LANE_HALF, 0, 3, VIEW_H, '#181215');
    px(g, cx + V_LANE_HALF - 3, 0, 3, VIEW_H, '#181215');
    px(g, cx - V_LANE_HALF, 0, V_LANE_HALF * 2, VIEW_H, 'rgba(20,14,18,0.16)');
  }
  // faint lane guide dashes along horizontal lanes (offset from cell centres/pickups)
  for (let r = 0; r < ROWS; r += 1) {
    const cy = laneY(r);
    for (let c = 0; c < COLS; c += 1) {
      const x0 = GRID_X + c * CELL_W;
      px(g, x0 + 8, cy + 20, 10, 2, '#3a2b2c');
      px(g, x0 + CELL_W - 18, cy + 20, 10, 2, '#3a2b2c');
    }
  }
  // start markings: checkered line between the two bottom-row start cells
  const startY = laneY(5);
  const startX = GRID_X + 4 * CELL_W;
  for (let row = 0; row < 10; row += 1) {
    for (let col = 0; col < 2; col += 1) {
      px(g, startX - 4 + col * 4, startY - LANE_HALF + 2 + row * 6, 4, 5, (row + col) % 2 === 0 ? '#f2f4f8' : '#141018');
    }
  }
  // start pads under P1/P2
  for (const side of ['left', 'right'] as const) {
    const s = STARTS[side];
    const col = side === 'left' ? '#ff5a5a' : '#6fe08a';
    px(g, s.x - 24, laneY(5) + LANE_HALF - 7, 48, 3, col);
    px(g, s.x - 16, laneY(5) + LANE_HALF - 11, 32, 3, col);
  }
  g.restore();

  // timber supports at cell-junction corners (drawn on rock outside tunnels)
  for (let r = 0; r < ROWS; r += 1) {
    for (let c = 0; c < COLS; c += 1) {
      const cx = laneX(c);
      const cy = laneY(r);
      for (const sx of [-1, 1]) {
        for (const sy of [-1, 1]) {
          const px0 = cx + sx * (V_LANE_HALF + 7);
          const py0 = cy + sy * (LANE_HALF + 7);
          if (!inRects(px0, py0, rects, 4)) {
            px(g, px0 - 4, py0 - 10, 8, 20, K);
            px(g, px0 - 3, py0 - 9, 6, 18, '#8a5a30');
            px(g, px0 - 3, py0 - 9, 2, 18, '#b97a3a');
            px(g, px0 - 5, py0 - 12, 10, 4, K);
            px(g, px0 - 4, py0 - 11, 8, 2, '#c98a3a');
          }
        }
      }
    }
  }
  // rock cap top lip highlight
  px(g, 0, ROCK_TOP_Y, VIEW_W, 3, '#6b4d38');
  px(g, 0, ROCK_TOP_Y + 3, VIEW_W, 1, '#3a2a22');
  // side frames
  px(g, 0, ROCK_TOP_Y, 4, VIEW_H - ROCK_TOP_Y, '#2a1c16');
  px(g, VIEW_W - 4, ROCK_TOP_Y, 4, VIEW_H - ROCK_TOP_Y, '#2a1c16');
  // bottom bedrock lip
  px(g, 0, VIEW_H - 4, VIEW_W, 4, '#1a1214');
  px(g, 0, VIEW_H - 10, VIEW_W, 2, '#5c4436');
}

function drawLanternsAndOre(g: Ctx): void {
  // side frame lanterns (warm glow + blocky lamp)
  const lamp = (x: number, y: number): void => {
    circle(g, x, y, 16, 'rgba(255,190,80,0.10)');
    circle(g, x, y, 9, 'rgba(255,200,100,0.16)');
    px(g, x - 4, y - 5, 8, 10, K);
    px(g, x - 3, y - 4, 6, 8, '#ffcf5a');
    px(g, x - 2, y - 3, 2, 4, '#fff6c2');
    px(g, x - 5, y - 7, 10, 2, '#3a2a22');
  };
  for (let r = 0; r < ROWS; r += 1) {
    const y = laneY(r);
    lamp(30, y - 26);
    lamp(VIEW_W - 30, y - 26);
  }
  // gold/teal ore clusters in the rock frame strips
  for (let r = 0; r < ROWS; r += 1) {
    const y = laneY(r) + 22;
    for (const x of [44, VIEW_W - 44]) {
      px(g, x, y, 10, 6, '#3a2a22');
      px(g, x + 2, y + 1, 6, 4, '#ffd23f');
      px(g, x + 3, y + 1, 2, 2, '#fff6c2');
    }
  }
}

// ---------------------------------------------------------------- decorative twinkles (static spec positions)

/** Gold twinkles placed at fixed rock-air spots (scene animates their alpha/scale). */
export const GOLD_TWINKLES: readonly { x: number; y: number; phase: number }[] = [
  { x: 30, y: 250, phase: 0.2 },
  { x: 1250, y: 330, phase: 1.1 },
  { x: 30, y: 450, phase: 2.3 },
  { x: 1250, y: 540, phase: 0.7 },
  { x: 30, y: 640, phase: 1.9 },
  { x: 640, y: 143, phase: 2.8 },
  { x: 350, y: 143, phase: 0.4 },
  { x: 1000, y: 143, phase: 1.5 },
  { x: 1250, y: 190, phase: 2.0 },
  { x: 44, y: 360, phase: 3.1 },
  { x: 1228, y: 250, phase: 2.6 },
  { x: 44, y: 560, phase: 1.3 },
  { x: 1228, y: 620, phase: 0.9 },
  { x: 900, y: 143, phase: 0.5 },
  { x: 540, y: 143, phase: 1.8 },
  { x: 200, y: 700, phase: 2.4 },
];

function drawForeground(g: Ctx): void {
  // transparent overlay drawn above cars: only outer frame trim + road curb lip (never over lane cars)
  px(g, 0, SURFACE_Y, VIEW_W, 2, '#ffe09a');
  px(g, 0, ROCK_TOP_Y - 2, VIEW_W, 2, K);
  px(g, 0, ROCK_TOP_Y, 4, VIEW_H - ROCK_TOP_Y, '#1a1214');
  px(g, VIEW_W - 4, ROCK_TOP_Y, 4, VIEW_H - ROCK_TOP_Y, '#1a1214');
  px(g, 0, VIEW_H - 4, VIEW_W, 4, '#120d10');
}

// ---------------------------------------------------------------- build

export function buildTextures(scene: Phaser.Scene): void {
  canvasTexture(scene, TEX.bg, VIEW_W, VIEW_H, (g) => {
    drawSkyAndMountain(g);
    drawRockAndTunnels(g);
    drawLanternsAndOre(g);
  });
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
  for (const hero of CAR_HEROES) {
    canvasTexture(scene, TEX.car(hero, 'side'), CAR_VIEW_DIMS.side.w, CAR_VIEW_DIMS.side.h, SIDE_DRAW[hero]);
    canvasTexture(scene, TEX.car(hero, 'rear'), CAR_VIEW_DIMS.rear.w, CAR_VIEW_DIMS.rear.h, REAR_DRAW[hero]);
    canvasTexture(scene, TEX.car(hero, 'front'), CAR_VIEW_DIMS.front.w, CAR_VIEW_DIMS.front.h, FRONT_DRAW[hero]);
  }
  TURTLE_STARTS.forEach((_, i) => {
    const p = turtlePalette(i);
    canvasTexture(scene, TEX.turtle(i, 'side'), CAR_SIDE_W, CAR_SIDE_H, (g) => drawTurtleSide(g, p));
    canvasTexture(scene, TEX.turtle(i, 'rear'), CAR_TALL_W, CAR_TALL_H, (g) => drawTurtleRear(g, p));
    canvasTexture(scene, TEX.turtle(i, 'front'), CAR_TALL_W, CAR_TALL_H, (g) => drawTurtleFront(g, p));
  });
}
