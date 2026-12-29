import type { ControlSide, Difficulty, HudState, PlayerId } from '../../engine/types';
import { PLAYER_IDS } from '../../engine/config';
import type { HeroRoster } from '../../engine/config';

export type Facing = 1 | -1;
export type Side = ControlSide;
export const SIDES: readonly Side[] = ['left', 'right'];

// ---------------------------------------------------------------- view & match constants

export const VIEW_W = 1280;
export const VIEW_H = 720;

/** Summit road top line (mountain surface); sky is 0..SURFACE_Y. */
export const SURFACE_Y = 116;
/** Rock starts under the surface band. */
export const ROCK_TOP_Y = 132;

export const ROUNDS_TO_WIN = 2;
export const MAX_ROUNDS = 3;

/** Difficulty sets the round escape time limit ONLY (lobby hints are derived from these). */
export const TIME_LIMITS_MS: Record<Difficulty, number> = {
  easy: 100000,
  normal: 80000,
  hard: 60000,
};

export function timeLimitFor(difficulty: Difficulty): number {
  return TIME_LIMITS_MS[difficulty];
}

export function difficultyHintFor(difficulty: Difficulty): string {
  return `${Math.round(TIME_LIMITS_MS[difficulty] / 1000)}s to escape`;
}

export const DIFFICULTY_HINTS: Record<Difficulty, string> = {
  easy: difficultyHintFor('easy'),
  normal: difficultyHintFor('normal'),
  hard: difficultyHintFor('hard'),
};

/** Beat timings (ms of simulated, delta-driven time). */
export const INTRO_MS = 1500;
export const ROUND_END_MS = 1800;
export const MATCH_END_MS = 1400;

export const MAX_HP = 5;
export const PICKUP_POINTS = 10;

/** Contact windup X and turtle wait Y (ms). */
export const TURTLE_CONTACT_X_MS = 1200;
export const TURTLE_WAIT_Y_MS = 3000;
/** Short player hurt i-frames after losing a heart (prevents same-instant double hits). */
export const PLAYER_IFRAMES_MS = 900;
export const TURTLE_DAMAGE = 1;

export type Phase = 'intro' | 'race' | 'roundEnd' | 'matchEnd';

// ---------------------------------------------------------------- movement constants

/** Player lane speed: a horizontal cell (144 px) takes ~0.76 s, a vertical cell (94 px) ~0.5 s. */
export const CAR_SPEED = 190;
/** Turtles are slightly slower than heroes (150–165 px/s) so a clean driver can outrun them. */
export const TURTLE_SPEED = 156;
/** A tapped direction stays "wanted" this long so turns pressed just before an intersection register. */
export const TURN_BUFFER_MS = 160;
/** Pressing a perpendicular direction within this many px after leaving a centre still snaps back and turns. */
export const CORNER_SNAP_PX = 24;
/** Centre-to-centre distance (px) under which a turtle touches a hero car. */
export const CONTACT_DIST = 30;
/** Centre-to-centre distance (px) under which an exit pipe warps a hero car. */
export const EXIT_RADIUS = 34;
/** Centre-to-centre distance (px) under which a shiitake is collected. */
export const PICKUP_RADIUS = 26;
/** Decaying visual knock-back offset when a turtle hit lands (px and decay time). */
export const PLAYER_RECOIL_PX = 20;
export const TURTLE_RECOIL_PX = 12;
export const RECOIL_DECAY_MS = 280;

export type Dir = 'left' | 'right' | 'up' | 'down';
export const DIRS: readonly Dir[] = ['up', 'left', 'down', 'right'];
export type ViewKind = 'side' | 'rear' | 'front';

/** Bit flags for open directions of a maze cell. */
export const DIR_BIT: Record<Dir, number> = { up: 1, right: 2, down: 4, left: 8 };

const OPPOSITE: Record<Dir, Dir> = { up: 'down', down: 'up', left: 'right', right: 'left' };

export function oppositeDir(dir: Dir): Dir {
  return OPPOSITE[dir];
}

/** Movement direction -> sprite view: left/right = side, up (away from camera) = rear, down = front. */
export function viewForDir(dir: Dir): ViewKind {
  if (dir === 'up') return 'rear';
  if (dir === 'down') return 'front';
  return 'side';
}

/** Side-view facing: right = 1, left = -1 (rear/front views are symmetric and ignore it). */
export function facingForDir(dir: Dir): Facing {
  return dir === 'left' ? -1 : 1;
}

// ---------------------------------------------------------------- the 8 x 6 maze (fixed layout)

export const COLS = 8;
export const ROWS = 6;
export const CELL_W = 144;
export const CELL_H = 94;
export const GRID_X = 64;
export const GRID_Y = 136;
/** Half height of a horizontal tunnel lane (px). */
export const LANE_HALF = 29;
/** Half width of a vertical tunnel lane (px). */
export const V_LANE_HALF = 31;

/**
 * MAZE_H[r][c] === '1' opens the passage between (c, r) and (c + 1, r) (c = 0..COLS-2, r = 0..ROWS-1).
 * 6 rows x 7 chars.
 */
export const MAZE_H: readonly string[] = [
  '0110111', // row 0
  '1011011', // row 1
  '1111111', // row 2
  '1111101', // row 3
  '1110100', // row 4
  '0111011', // row 5
];

/**
 * MAZE_V[r][c] === '1' opens the passage between (c, r) and (c, r + 1) (r = 0..ROWS-2, c = 0..COLS-1).
 * 5 rows x 8 chars. Perfect-maze backtracker seed 2831 plus 4 loop openings: 48 cells, 51 passages
 * (4 loops), 8 dead ends.
 */
export const MAZE_V: readonly string[] = [
  '10101100', // row 0 -> 1
  '01000001', // row 1 -> 2
  '10001001', // row 2 -> 3
  '10101010', // row 3 -> 4
  '11010111', // row 4 -> 5
];

/** True when a cell coordinate is inside the 8 x 6 grid. */
export function inGrid(col: number, row: number): boolean {
  return Number.isInteger(col) && Number.isInteger(row) && col >= 0 && col < COLS && row >= 0 && row < ROWS;
}

/** Lane centre x of a column. */
export function laneX(col: number): number {
  return GRID_X + col * CELL_W + CELL_W / 2;
}

/** Lane centre y of a row. */
export function laneY(row: number): number {
  return GRID_Y + row * CELL_H + CELL_H / 2;
}

export function cellCenter(col: number, row: number): { x: number; y: number } {
  return { x: laneX(col), y: laneY(row) };
}

/** True when there is an open passage between two grid-adjacent cells. */
export function isOpenBetween(c1: number, r1: number, c2: number, r2: number): boolean {
  if (!inGrid(c1, r1) || !inGrid(c2, r2)) return false;
  const dc = c2 - c1;
  const dr = r2 - r1;
  if (dr === 0 && Math.abs(dc) === 1) {
    const c = Math.min(c1, c2);
    return MAZE_H[r1]![c] === '1';
  }
  if (dc === 0 && Math.abs(dr) === 1) {
    const r = Math.min(r1, r2);
    return MAZE_V[r]![c1] === '1';
  }
  return false;
}

/** Bit mask (DIR_BIT) of open passages leaving a cell. */
export function openMask(col: number, row: number): number {
  if (!inGrid(col, row)) return 0;
  let mask = 0;
  if (row > 0 && isOpenBetween(col, row, col, row - 1)) mask |= DIR_BIT.up;
  if (col < COLS - 1 && isOpenBetween(col, row, col + 1, row)) mask |= DIR_BIT.right;
  if (row < ROWS - 1 && isOpenBetween(col, row, col, row + 1)) mask |= DIR_BIT.down;
  if (col > 0 && isOpenBetween(col, row, col - 1, row)) mask |= DIR_BIT.left;
  return mask;
}

export function canMove(mask: number, dir: Dir): boolean {
  return (mask & DIR_BIT[dir]) !== 0;
}

/** Neighbour cell in a direction (whether or not that passage is open). */
export function cellInDir(col: number, row: number, dir: Dir): { col: number; row: number } {
  if (dir === 'up') return { col, row: row - 1 };
  if (dir === 'down') return { col, row: row + 1 };
  if (dir === 'left') return { col: col - 1, row };
  return { col: col + 1, row };
}

/** Grid distance of one lane in a direction (px): horizontal cells are wider than vertical ones. */
export function laneLen(dir: Dir): number {
  return dir === 'left' || dir === 'right' ? CELL_W : CELL_H;
}

/** Every open undirected passage as [col, row, 'R' | 'D'] (R = to (col+1,row), D = to (col,row+1)). */
export function mazeEdges(): { col: number; row: number; dir: 'R' | 'D' }[] {
  const out: { col: number; row: number; dir: 'R' | 'D' }[] = [];
  for (let r = 0; r < ROWS; r += 1) {
    for (let c = 0; c < COLS; c += 1) {
      if (c < COLS - 1 && MAZE_H[r]![c] === '1') out.push({ col: c, row: r, dir: 'R' });
      if (r < ROWS - 1 && MAZE_V[r]![c] === '1') out.push({ col: c, row: r, dir: 'D' });
    }
  }
  return out;
}

export function openEdgeCount(): number {
  return mazeEdges().length;
}

/** Cells with exactly one open passage (not counting the two start cells / exits specially). */
export function deadEndCells(): { col: number; row: number }[] {
  const out: { col: number; row: number }[] = [];
  for (let r = 0; r < ROWS; r += 1) {
    for (let c = 0; c < COLS; c += 1) {
      if (popcount(openMask(c, r)) === 1) out.push({ col: c, row: r });
    }
  }
  return out;
}

function popcount(n: number): number {
  let x = n;
  let count = 0;
  while (x > 0) {
    count += x & 1;
    x >>>= 1;
  }
  return count;
}

/** BFS hop distances (in cells) from a source cell to every cell; unreachable cells keep Infinity. */
export function bfsDistances(fromCol: number, fromRow: number): number[][] {
  const dist: number[][] = Array.from({ length: ROWS }, () => new Array<number>(COLS).fill(Infinity));
  if (!inGrid(fromCol, fromRow)) return dist;
  dist[fromRow]![fromCol] = 0;
  const queue: [number, number][] = [[fromCol, fromRow]];
  while (queue.length > 0) {
    const [c, r] = queue.shift()!;
    for (const d of DIRS) {
      if (!canMove(openMask(c, r), d)) continue;
      const n = cellInDir(c, r, d);
      if (dist[n.row]![n.col]! > dist[r]![c]! + 1) {
        dist[n.row]![n.col] = dist[r]![c]! + 1;
        queue.push([n.col, n.row]);
      }
    }
  }
  return dist;
}

/** BFS edges from a source cell: previous cell and the direction taken to reach each cell. */
function bfsTree(fromCol: number, fromRow: number): { prev: ({ col: number; row: number } | null)[][]; dist: number[][] } {
  const dist: number[][] = Array.from({ length: ROWS }, () => new Array<number>(COLS).fill(Infinity));
  const prev: ({ col: number; row: number } | null)[][] = Array.from({ length: ROWS }, () => new Array(COLS).fill(null));
  if (!inGrid(fromCol, fromRow)) return { prev, dist };
  dist[fromRow]![fromCol] = 0;
  const queue: [number, number][] = [[fromCol, fromRow]];
  while (queue.length > 0) {
    const [c, r] = queue.shift()!;
    for (const d of DIRS) {
      if (!canMove(openMask(c, r), d)) continue;
      const n = cellInDir(c, r, d);
      if (dist[n.row]![n.col]! > dist[r]![c]! + 1) {
        dist[n.row]![n.col] = dist[r]![c]! + 1;
        prev[n.row]![n.col] = { col: c, row: r };
        queue.push([n.col, n.row]);
      }
    }
  }
  return { prev, dist };
}

/** Directions of a shortest path from one cell to another (empty when the same cell, null if unreachable). */
export function shortestDirPath(fromCol: number, fromRow: number, toCol: number, toRow: number): Dir[] | null {
  if (!inGrid(fromCol, fromRow) || !inGrid(toCol, toRow)) return null;
  if (fromCol === toCol && fromRow === toRow) return [];
  const { prev, dist } = bfsTree(fromCol, fromRow);
  if (!Number.isFinite(dist[toRow]![toCol]!)) return null;
  const dirs: Dir[] = [];
  let c = toCol;
  let r = toRow;
  while (!(c === fromCol && r === fromRow)) {
    const p = prev[r]![c]!;
    if (p.row === r && p.col === c - 1) dirs.push('right');
    else if (p.row === r && p.col === c + 1) dirs.push('left');
    else if (p.col === c && p.row === r - 1) dirs.push('down');
    else dirs.push('up');
    c = p.col;
    r = p.row;
  }
  return dirs.reverse();
}

export function shortestCellPath(fromCol: number, fromRow: number, toCol: number, toRow: number): { col: number; row: number }[] | null {
  const dirs = shortestDirPath(fromCol, fromRow, toCol, toRow);
  if (!dirs) return null;
  const cells = [{ col: fromCol, row: fromRow }];
  let c = fromCol;
  let r = fromRow;
  for (const d of dirs) {
    const n = cellInDir(c, r, d);
    c = n.col;
    r = n.row;
    cells.push({ col: c, row: r });
  }
  return cells;
}

/** First step of a shortest path from a cell to the nearest of several target cells (null if none reachable). */
export function firstStepTowards(
  fromCol: number,
  fromRow: number,
  targets: readonly { col: number; row: number }[],
): { dir: Dir | null; targetIndex: number; dist: number } | null {
  if (targets.length === 0) return null;
  const { prev, dist } = bfsTree(fromCol, fromRow);
  let best = -1;
  let bestDist = Infinity;
  targets.forEach((t, i) => {
    if (!inGrid(t.col, t.row)) return;
    const d = dist[t.row]![t.col]!;
    if (d < bestDist) {
      bestDist = d;
      best = i;
    }
  });
  if (best < 0 || !Number.isFinite(bestDist)) return null;
  if (bestDist === 0) return { dir: null, targetIndex: best, dist: 0 };
  // walk back to the cell next to the source
  let c = targets[best]!.col;
  let r = targets[best]!.row;
  while (true) {
    const p = prev[r]![c]!;
    if (p.col === fromCol && p.row === fromRow) break;
    c = p.col;
    r = p.row;
  }
  let dir: Dir;
  if (c === fromCol + 1) dir = 'right';
  else if (c === fromCol - 1) dir = 'left';
  else if (r === fromRow + 1) dir = 'down';
  else dir = 'up';
  return { dir, targetIndex: best, dist: bestDist };
}

/** Nearest grid cell to a free pixel position (used by debug teleports). */
export function nearestCell(x: number, y: number): { col: number; row: number } {
  const col = PhaserClamp(Math.round((x - GRID_X - CELL_W / 2) / CELL_W), 0, COLS - 1);
  const row = PhaserClamp(Math.round((y - GRID_Y - CELL_H / 2) / CELL_H), 0, ROWS - 1);
  return { col, row };
}

function PhaserClamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

// ---------------------------------------------------------------- exits, pickups, starts, turtles

export interface ExitSpec {
  id: string;
  label: string;
  col: number;
  row: number;
  x: number;
  y: number;
}

/** EXACTLY three green warp pipes, all on the top underground row (row 0) at distinct columns. */
export const EXITS: readonly ExitSpec[] = [
  { id: 'pipe-left', label: 'EXIT 1', col: 0, row: 0, x: laneX(0), y: laneY(0) },
  { id: 'pipe-mid', label: 'EXIT 2', col: 3, row: 0, x: laneX(3), y: laneY(0) },
  { id: 'pipe-right', label: 'EXIT 3', col: 7, row: 0, x: laneX(7), y: laneY(0) },
];

export interface PickupSpec {
  id: string;
  col: number;
  row: number;
  x: number;
  y: number;
  value: number;
}

/** Cell coordinates of the 22 stationary shiitake (never on exit or start cells). */
export const PICKUP_CELLS: readonly [number, number][] = [
  [1, 0], [4, 0], [6, 0],
  [0, 1], [2, 1], [5, 1], [7, 1],
  [1, 2], [3, 2], [4, 2], [6, 2],
  [0, 3], [2, 3], [5, 3], [7, 3],
  [0, 4], [3, 4], [6, 4], [7, 4],
  [0, 5], [2, 5], [7, 5],
];

export const PICKUPS: readonly PickupSpec[] = PICKUP_CELLS.map(([col, row], i) => ({
  id: `p${i + 1}`,
  col,
  row,
  x: laneX(col),
  y: laneY(row),
  value: PICKUP_POINTS,
}));

export interface StartSpec {
  col: number;
  row: number;
  x: number;
  y: number;
  /** Default view direction (P1 side facing right, P2 side facing left). */
  dir: Dir;
}

export const STARTS: Record<Side, StartSpec> = {
  left: { col: 3, row: 5, x: laneX(3), y: laneY(5), dir: 'right' },
  right: { col: 4, row: 5, x: laneX(4), y: laneY(5), dir: 'left' },
};

export interface TurtleStart {
  id: string;
  name: string;
  color: number;
  col: number;
  row: number;
  x: number;
  y: number;
}

/** Three evil turtle karts, spawned 7+ cell moves away from the heroes' bottom-centre start. */
export const TURTLE_STARTS: readonly TurtleStart[] = [
  { id: 't1', name: 'SPIKE', color: 0xe23b3b, col: 1, row: 1, x: laneX(1), y: laneY(1) },
  { id: 't2', name: 'SHELLBY', color: 0x8a52d9, col: 7, row: 2, x: laneX(7), y: laneY(2) },
  { id: 't3', name: 'SNAP', color: 0x2e9e5e, col: 3, row: 1, x: laneX(3), y: laneY(1) },
];

/** Minimum number of cell moves from the nearest start to the nearest / second / farthest exit. */
export const EXIT_MIN_DISTANCES = { nearest: 10, second: 14, farthest: 18 } as const;

export function exitDistanceStats(): { sorted: number[]; byId: Record<string, number> } {
  const fromLeft = bfsDistances(STARTS.left.col, STARTS.left.row);
  const fromRight = bfsDistances(STARTS.right.col, STARTS.right.row);
  const byId: Record<string, number> = {};
  for (const e of EXITS) byId[e.id] = Math.min(fromLeft[e.row]![e.col]!, fromRight[e.row]![e.col]!);
  return { sorted: Object.values(byId).sort((a, b) => a - b), byId };
}

/** Human-readable maze problems; empty array means the fixed 8 x 6 maze is valid. */
export function validateMaze(): string[] {
  const issues: string[] = [];
  if (MAZE_H.length !== ROWS) issues.push(`MAZE_H must have ${ROWS} rows`);
  if (MAZE_V.length !== ROWS - 1) issues.push(`MAZE_V must have ${ROWS - 1} rows`);
  for (let r = 0; r < ROWS; r += 1) {
    if ((MAZE_H[r] ?? '').length !== COLS - 1) issues.push(`MAZE_H[${r}] must have ${COLS - 1} chars`);
    if ((MAZE_H[r] ?? '').replace(/[01]/g, '').length > 0) issues.push(`MAZE_H[${r}] has non-binary chars`);
  }
  for (let r = 0; r < ROWS - 1; r += 1) {
    if ((MAZE_V[r] ?? '').length !== COLS) issues.push(`MAZE_V[${r}] must have ${COLS} chars`);
    if ((MAZE_V[r] ?? '').replace(/[01]/g, '').length > 0) issues.push(`MAZE_V[${r}] has non-binary chars`);
  }
  if (issues.length > 0) return issues;

  // connectivity: every cell reachable
  const dist = bfsDistances(0, 0);
  for (let r = 0; r < ROWS; r += 1) {
    for (let c = 0; c < COLS; c += 1) {
      if (!Number.isFinite(dist[r]![c]!)) issues.push(`cell (${c},${r}) is isolated`);
    }
  }
  // edges / loops / dead ends
  const edges = openEdgeCount();
  const loops = edges - (COLS * ROWS - 1);
  if (loops < 3 || loops > 6) issues.push(`expected 3..6 loops, got ${loops} (${edges} edges)`);
  const deadEnds = deadEndCells();
  if (deadEnds.length < 8) issues.push(`expected at least 8 dead ends, got ${deadEnds.length}`);

  // starts: bottom row, near centre, distinct, connected to the maze
  for (const side of SIDES) {
    const s = STARTS[side];
    if (s.row !== ROWS - 1) issues.push(`start ${side} is not on the bottom row`);
    if (Math.abs(s.col - (COLS - 1) / 2) > 1.5) issues.push(`start ${side} is not near the centre`);
    if (!inGrid(s.col, s.row)) issues.push(`start ${side} is outside the grid`);
    if (s.x !== laneX(s.col) || s.y !== laneY(s.row)) issues.push(`start ${side} is not at its lane centre`);
    if (openMask(s.col, s.row) === 0) issues.push(`start ${side} has no open passage`);
  }
  if (STARTS.left.col === STARTS.right.col && STARTS.left.row === STARTS.right.row) issues.push('starts share a cell');

  // exits: exactly 3, all row 0, distinct columns, dead ends, reachable, long journeys from the starts
  if (EXITS.length !== 3) issues.push(`expected exactly 3 exits, got ${EXITS.length}`);
  const exitCols = new Set<number>();
  const exitCells = new Set<string>();
  for (const e of EXITS) {
    if (e.row !== 0) issues.push(`exit ${e.id} is not on the top row (row 0)`);
    if (exitCols.has(e.col)) issues.push(`exit ${e.id} shares column ${e.col}`);
    exitCols.add(e.col);
    exitCells.add(`${e.col},${e.row}`);
    if (e.x !== laneX(e.col) || e.y !== laneY(e.row)) issues.push(`exit ${e.id} is not at its lane centre`);
    if (popcount(openMask(e.col, e.row)) !== 1) issues.push(`exit ${e.id} is not a dead-end top cell`);
    if (e.col === STARTS.left.col && e.row === STARTS.left.row) issues.push(`exit ${e.id} sits on a start`);
    if (e.col === STARTS.right.col && e.row === STARTS.right.row) issues.push(`exit ${e.id} sits on a start`);
    for (const side of SIDES) {
      const s = STARTS[side];
      if (!shortestDirPath(s.col, s.row, e.col, e.row)) issues.push(`exit ${e.id} is unreachable from start ${side}`);
    }
  }
  const stats = exitDistanceStats().sorted;
  if (stats.length === 3) {
    if (stats[0]! < EXIT_MIN_DISTANCES.nearest) issues.push(`nearest exit is only ${stats[0]} moves away`);
    if (stats[1]! < EXIT_MIN_DISTANCES.second) issues.push(`second exit is only ${stats[1]} moves away`);
    if (stats[2]! < EXIT_MIN_DISTANCES.farthest) issues.push(`farthest exit is only ${stats[2]} moves away`);
  }

  // pickups: 20..24, in-grid, unique, not on exit/start cells, reachable
  if (PICKUPS.length < 20 || PICKUPS.length > 24) issues.push(`expected 20..24 pickups, got ${PICKUPS.length}`);
  const pCells = new Set<string>();
  for (const p of PICKUPS) {
    const key = `${p.col},${p.row}`;
    if (!inGrid(p.col, p.row)) issues.push(`pickup ${p.id} is outside the grid`);
    if (pCells.has(key)) issues.push(`pickup ${p.id} shares cell ${key}`);
    pCells.add(key);
    if (exitCells.has(key)) issues.push(`pickup ${p.id} sits on an exit cell`);
    for (const side of SIDES) {
      const s = STARTS[side];
      if (p.col === s.col && p.row === s.row) issues.push(`pickup ${p.id} sits on start ${side}`);
    }
    if (p.x !== laneX(p.col) || p.y !== laneY(p.row)) issues.push(`pickup ${p.id} is not at its lane centre`);
    if (p.value !== PICKUP_POINTS) issues.push(`pickup ${p.id} has value ${p.value}`);
    if (!Number.isFinite(dist[p.row]![p.col]!)) issues.push(`pickup ${p.id} is not reachable`);
  }

  // turtles: valid, distinct, away from the starts, not on exit/start/pickup cells
  const tCells = new Set<string>();
  const fromLeft = bfsDistances(STARTS.left.col, STARTS.left.row);
  const fromRight = bfsDistances(STARTS.right.col, STARTS.right.row);
  for (const t of TURTLE_STARTS) {
    const key = `${t.col},${t.row}`;
    if (!inGrid(t.col, t.row)) issues.push(`turtle ${t.id} is outside the grid`);
    if (tCells.has(key)) issues.push(`turtle ${t.id} shares spawn cell ${key}`);
    tCells.add(key);
    if (exitCells.has(key)) issues.push(`turtle ${t.id} spawns on an exit cell`);
    if (pCells.has(key)) issues.push(`turtle ${t.id} spawns on a pickup cell`);
    for (const side of SIDES) {
      const s = STARTS[side];
      if (t.col === s.col && t.row === s.row) issues.push(`turtle ${t.id} spawns on start ${side}`);
    }
    if (t.x !== laneX(t.col) || t.y !== laneY(t.row)) issues.push(`turtle ${t.id} is not at its lane centre`);
    const d = Math.min(fromLeft[t.row]![t.col]!, fromRight[t.row]![t.col]!);
    if (!Number.isFinite(d) || d < 6) issues.push(`turtle ${t.id} spawns too close to the start (${d} moves)`);
  }
  if (TURTLE_STARTS.length < 2 || TURTLE_STARTS.length > 3) issues.push(`expected 2..3 turtles, got ${TURTLE_STARTS.length}`);

  // corridor geometry stays inside the view
  if (laneX(0) - V_LANE_HALF < 0 || laneX(COLS - 1) + V_LANE_HALF > VIEW_W) issues.push('maze lanes leave the view horizontally');
  if (laneY(0) - LANE_HALF < ROCK_TOP_Y - 4) issues.push('top lanes collide with the surface band');
  if (laneY(ROWS - 1) + LANE_HALF > VIEW_H) issues.push('bottom lanes leave the view vertically');
  return issues;
}

// ---------------------------------------------------------------- grid walker (lane-locked, no jumping)

export interface WalkerState {
  /** Cell the car is currently leaving (or standing in when idle). */
  col: number;
  row: number;
  /** Pixel position at the lane centre line. */
  x: number;
  y: number;
  /** Current movement direction; null while stopped at a cell centre. */
  dir: Dir | null;
  /** Last direction driven (view/facing when idle). */
  viewDir: Dir;
  /** Cell being driven into while moving (equals col/row when idle). */
  nextCol: number;
  nextRow: number;
  /** 0..1 progress from (col,row) centre to (nextCol,nextRow) centre. */
  progress: number;
  /** Buffered / held desired direction. */
  want: Dir | null;
  /** Remaining lifetime of `want` (ms); refreshed by `pressWalkerDir`. */
  wantTtlMs: number;
}

export interface WalkerStepInfo {
  arrived: boolean;
  started: boolean;
  turned: boolean;
  reversed: boolean;
  stopped: boolean;
}

/** Chooses the next direction at a cell centre (turtles). `null` stops the walker at the centre. */
export type WalkerChooser = (state: WalkerState, col: number, row: number) => Dir | null;

export const WALKER_IDLE_INFO: WalkerStepInfo = { arrived: false, started: false, turned: false, reversed: false, stopped: false };

export function createWalker(col: number, row: number, viewDir: Dir = 'right'): WalkerState {
  const c = cellCenter(col, row);
  return { col, row, x: c.x, y: c.y, dir: null, viewDir, nextCol: col, nextRow: row, progress: 0, want: null, wantTtlMs: 0 };
}

/** Queues a desired direction (held keys call this every frame; a tap stays buffered for TURN_BUFFER_MS). */
export function pressWalkerDir(state: WalkerState, dir: Dir | null): void {
  if (!dir) return;
  state.want = dir;
  state.wantTtlMs = TURN_BUFFER_MS;
}

function startSegment(state: WalkerState, dir: Dir): void {
  const n = cellInDir(state.col, state.row, dir);
  state.dir = dir;
  state.viewDir = dir;
  state.nextCol = n.col;
  state.nextRow = n.row;
  state.progress = 0;
}

/** Instant reversal in the middle of a lane (players only): swaps the segment endpoints, position unchanged. */
export function reverseWalker(state: WalkerState): boolean {
  if (!state.dir || state.progress <= 0) return false;
  const oc = state.col;
  const or = state.row;
  state.col = state.nextCol;
  state.row = state.nextRow;
  state.nextCol = oc;
  state.nextRow = or;
  state.progress = 1 - state.progress;
  state.dir = oppositeDir(state.dir);
  state.viewDir = state.dir;
  return true;
}

function syncWalkerXY(state: WalkerState): void {
  const from = cellCenter(state.col, state.row);
  if (!state.dir) {
    state.nextCol = state.col;
    state.nextRow = state.row;
    state.progress = 0;
    state.x = from.x;
    state.y = from.y;
    return;
  }
  const to = cellCenter(state.nextCol, state.nextRow);
  state.x = from.x + (to.x - from.x) * state.progress;
  state.y = from.y + (to.y - from.y) * state.progress;
}

function pickNextDir(state: WalkerState, mask: number, choose?: WalkerChooser): Dir | null {
  if (choose) {
    const wanted = choose(state, state.col, state.row);
    return wanted && canMove(mask, wanted) ? wanted : null;
  }
  if (state.want && canMove(mask, state.want)) return state.want;
  if (state.dir && canMove(mask, state.dir)) return state.dir;
  return null;
}

/**
 * Advances a lane-locked car by `speed * dtMs / 1000` px along maze lanes. Pure and shared by heroes
 * and turtles. Rules:
 * - movement is always centre-to-centre along an open passage (no diagonals, no off-lane drift);
 * - at each cell centre a held/buffered direction (`want`) is taken when that passage is open,
 *   otherwise the current direction continues, otherwise the car stops exactly at the centre;
 * - a player can reverse instantly in the middle of a lane when `want` is the opposite direction;
 * - a perpendicular direction pressed within CORNER_SNAP_PX after leaving a centre snaps back and
 *   turns there (forgiving late cornering); `choose` (turtles) decides the direction at every centre
 *   and stops the car when it returns null.
 */
export function stepWalker(state: WalkerState, speed: number, dtMs: number, choose?: WalkerChooser): WalkerStepInfo {
  const info: WalkerStepInfo = { arrived: false, started: false, turned: false, reversed: false, stopped: false };
  const dt = Math.max(0, Math.min(dtMs, 250));
  if (state.wantTtlMs > 0) {
    state.wantTtlMs = Math.max(0, state.wantTtlMs - dt);
    if (state.wantTtlMs === 0) state.want = null;
  }
  let budget = (Math.max(0, speed) * dt) / 1000;
  if (budget <= 0) {
    syncWalkerXY(state);
    return info;
  }
  if (!choose && state.dir && state.progress > 0 && state.want === oppositeDir(state.dir)) {
    reverseWalker(state);
    info.reversed = true;
  }
  // Late corner: a perpendicular direction pressed just after leaving a centre snaps back to that
  // centre and takes the open side passage (Pac-Man-style forgiveness for turns pressed a bit late).
  if (
    !choose &&
    state.dir &&
    state.want &&
    state.want !== state.dir &&
    state.want !== oppositeDir(state.dir) &&
    state.progress > 0 &&
    state.progress * laneLen(state.dir) <= CORNER_SNAP_PX &&
    canMove(openMask(state.col, state.row), state.want)
  ) {
    state.progress = 0;
    startSegment(state, state.want);
    info.turned = true;
  }
  for (let guard = 0; guard < 4; guard += 1) {
    if (!state.dir) {
      const mask = openMask(state.col, state.row);
      const nd = pickNextDir(state, mask, choose);
      if (!nd) {
        info.stopped = true;
        break;
      }
      startSegment(state, nd);
      info.started = true;
    }
    const dir = state.dir!;
    const len = laneLen(dir);
    const cur = state.progress * len;
    const nextPos = cur + budget;
    if (nextPos < len) {
      state.progress = nextPos / len;
      budget = 0;
      break;
    }
    budget = nextPos - len;
    state.col = state.nextCol;
    state.row = state.nextRow;
    state.nextCol = state.col;
    state.nextRow = state.row;
    state.progress = 0;
    info.arrived = true;
    const mask = openMask(state.col, state.row);
    const nd = pickNextDir(state, mask, choose);
    if (!nd) {
      state.dir = null;
      info.stopped = true;
      budget = 0;
      break;
    }
    if (nd !== dir) info.turned = true;
    startSegment(state, nd);
    if (budget <= 0) break;
  }
  syncWalkerXY(state);
  return info;
}

// ---------------------------------------------------------------- buffered fresh-press taps (scene input)

/**
 * Per-side pending-tap state for `stepBufferedWalker`: a fresh key press (not a key repeat) gets
 * priority over still-held keys for TURN_BUFFER_MS, survives keyup, and is replaced by the next fresh
 * press. After a tap executes, the still-held fallback is locked out until the next cell centre/stop
 * so an old held key cannot snap the car back mid-lane (it takes over at the next intersection).
 */
export interface TapBuffer {
  /** Pending tapped direction, or null when nothing is buffered. */
  dir: Dir | null;
  /** Remaining priority lifetime in ms (0 = inactive). */
  ttlMs: number;
  /** When true, the held-key fallback is suppressed until the next cell centre or stop. */
  heldLocked: boolean;
}

export function createTapBuffer(): TapBuffer {
  return { dir: null, ttlMs: 0, heldLocked: false };
}

/** Records a fresh key press: replaces any pending tap and re-arms the 160 ms priority window. Keyup never cancels it. */
export function bufferTap(tap: TapBuffer, dir: Dir, ttlMs: number = TURN_BUFFER_MS): void {
  tap.dir = dir;
  tap.ttlMs = Math.max(0, ttlMs);
  tap.heldLocked = false;
}

/** Clears all pending/locked input state (pause, blur, round reset, shutdown). */
export function clearTapBuffer(tap: TapBuffer): void {
  tap.dir = null;
  tap.ttlMs = 0;
  tap.heldLocked = false;
}

/** True when a step is about to reach/stop at the walker's next cell centre (clamped dt like stepWalker). */
function willReachCentre(state: WalkerState, speed: number, dtMs: number): boolean {
  if (!state.dir) return true;
  const dt = Math.max(0, Math.min(dtMs, 250));
  const travel = (Math.max(0, speed) * dt) / 1000;
  return (1 - state.progress) * laneLen(state.dir) <= travel + 1e-6;
}

/**
 * Scene-side player step: wraps `stepWalker` with the pending-tap priority buffer.
 * - While a fresh tap is pending (ttl > 0) its direction drives `want`, even while another key is
 *   still held and even after the tapped key was released.
 * - Otherwise the held-key fallback (`heldDir`, from `pickDirFromHeld`) drives `want`; after a tap
 *   executes it stays locked out mid-lane and is re-armed on the frame that reaches the next centre
 *   (or when stopped), so the car finishes the tapped segment before held fallback takes over.
 * - The tap clears as soon as the walker starts/turns/reverses into it or is already driving in it;
 *   otherwise it expires after its TTL. Keyup does not call anything here.
 */
export function stepBufferedWalker(
  state: WalkerState,
  tap: TapBuffer,
  heldDir: Dir | null,
  speed: number,
  dtMs: number,
): WalkerStepInfo {
  const dt = Math.max(0, Math.min(dtMs, 250));
  const pending = tap.dir !== null && tap.ttlMs > 0;
  let want: Dir | null = null;
  if (pending) {
    want = tap.dir;
  } else {
    if (tap.ttlMs <= 0) tap.dir = null;
    if (!tap.heldLocked || willReachCentre(state, speed, dtMs)) want = heldDir;
  }
  if (want) pressWalkerDir(state, want);
  const info = stepWalker(state, speed, dtMs);
  if (pending && tap.dir !== null) {
    const tapped = tap.dir;
    const executed = info.started || info.turned || info.reversed || (state.dir !== null && state.dir === tapped);
    if (executed) {
      tap.dir = null;
      tap.ttlMs = 0;
      tap.heldLocked = true;
      return info;
    }
    tap.ttlMs = Math.max(0, tap.ttlMs - dt);
    if (tap.ttlMs === 0) tap.dir = null;
  }
  if (!pending && (info.arrived || info.stopped || state.dir === null)) {
    tap.heldLocked = false;
  }
  return info;
}

/** View kind for the car's current/last movement direction ('side' | 'rear' | 'front'). */
export function walkerView(state: Pick<WalkerState, 'viewDir'>): ViewKind {
  return viewForDir(state.viewDir);
}

/** Side-view facing for the car's current/last movement direction (rear/front views are symmetric). */
export function walkerFacing(state: Pick<WalkerState, 'viewDir'>): Facing {
  return facingForDir(state.viewDir);
}

export function walkerMoving(state: Pick<WalkerState, 'dir'>): boolean {
  return state.dir !== null;
}

export function distBetween(ax: number, ay: number, bx: number, by: number): number {
  return Math.hypot(ax - bx, ay - by);
}

/** Contact check: centre distance under CONTACT_DIST px. */
export function walkersInContact(a: Pick<WalkerState, 'x' | 'y'>, b: Pick<WalkerState, 'x' | 'y'>): boolean {
  return distBetween(a.x, a.y, b.x, b.y) <= CONTACT_DIST;
}

// ---------------------------------------------------------------- pure helpers: contact, wait, pickups

export interface ContactStep {
  ms: number;
  triggered: boolean;
}

/**
 * Advances one turtle/hero contact windup. Any break resets to 0; reaching `thresholdMs` clamps and
 * reports `triggered` once (the caller then starts the turtle's wait timer and resets the windup).
 */
export function advanceContactWindup(
  currentMs: number,
  overlapping: boolean,
  dtMs: number,
  thresholdMs: number = TURTLE_CONTACT_X_MS,
): ContactStep {
  if (!overlapping) return { ms: 0, triggered: false };
  const next = Math.max(0, currentMs) + Math.max(0, dtMs);
  if (next >= thresholdMs) return { ms: thresholdMs, triggered: true };
  return { ms: next, triggered: false };
}

export function contactProgress(ms: number, thresholdMs: number = TURTLE_CONTACT_X_MS): number {
  return Math.min(1, Math.max(0, ms / thresholdMs));
}

export function advanceTurtleWait(waitMs: number, dtMs: number): number {
  return Math.max(0, waitMs - Math.max(0, dtMs));
}

export function waitProgress(waitMs: number, totalMs: number = TURTLE_WAIT_Y_MS): number {
  return Math.min(1, Math.max(0, waitMs / totalMs));
}

/** A turtle counts down (never chases, winds up or damages) while waitMs > 0; it reattacks the moment it hits 0. */
export function isTurtleWaiting(waitMs: number): boolean {
  return waitMs > 0;
}

export interface ScorePair {
  round: number;
  total: number;
}

/** Adds a pickup's value (+10) to the collector's round and total shiitake points. */
export function collectPickupScore(score: ScorePair, value: number = PICKUP_POINTS): { round: number; total: number; gained: number } {
  const gained = Math.max(0, Math.floor(value));
  return { round: score.round + gained, total: score.total + gained, gained };
}

// ---------------------------------------------------------------- round & match rules (pure)

export type RoundKind = 'escape' | 'time' | 'bothOut';

export interface RoundInput {
  /** Side that escaped this round (first to touch an exit pipe), or null. */
  escaped: Side | null;
  timeUp: boolean;
  leftOut: boolean;
  rightOut: boolean;
  leftPoints: number;
  rightPoints: number;
  leftName: string;
  rightName: string;
}

export interface RoundOutcome {
  kind: RoundKind;
  winner: Side | 'draw';
  escaped: Side | null;
  leftPoints: number;
  rightPoints: number;
  /** One-line explanation, e.g. `Peach escaped Gold Mountain!` or `Time's up! Mario scored more shiitake (30–10).` */
  reason: string;
  /** Short banner title, e.g. `MARIO ESCAPED!` or `TIME'S UP!` or `BOTH CARS WRECKED!`. */
  banner: string;
}

export function firstEscape(touching: { left: boolean; right: boolean }): Side | null {
  // Same-frame ties go to P1 (left) deterministically.
  if (touching.left) return 'left';
  if (touching.right) return 'right';
  return null;
}

function pointsWinner(leftPoints: number, rightPoints: number): Side | 'draw' {
  if (leftPoints === rightPoints) return 'draw';
  return leftPoints > rightPoints ? 'left' : 'right';
}

/**
 * Resolves a round from its end-of-round facts. Returns null while the round is still running.
 * Priority: an escape always wins the round; otherwise a timeout resolves on this round's shiitake
 * points; otherwise both cars being out resolves on this round's shiitake points.
 */
export function resolveRound(input: RoundInput): RoundOutcome | null {
  const leftPoints = Math.max(0, Math.floor(input.leftPoints));
  const rightPoints = Math.max(0, Math.floor(input.rightPoints));
  const base = { escaped: input.escaped, leftPoints, rightPoints };
  if (input.escaped) {
    const name = input.escaped === 'left' ? input.leftName : input.rightName;
    return { ...base, kind: 'escape', winner: input.escaped, reason: `${name} escaped Gold Mountain!`, banner: `${name.toUpperCase()} ESCAPED!` };
  }
  if (!input.timeUp && !(input.leftOut && input.rightOut)) return null;
  const kind: RoundKind = input.timeUp ? 'time' : 'bothOut';
  const banner = kind === 'time' ? "TIME'S UP!" : 'BOTH CARS WRECKED!';
  const lead = kind === 'time' ? "Time's up!" : 'Both cars wrecked!';
  const winner = pointsWinner(leftPoints, rightPoints);
  if (winner === 'draw') {
    return {
      ...base,
      kind,
      winner: 'draw',
      banner,
      reason: `${lead} Shiitake points level at ${leftPoints}–${rightPoints} — draw round.`,
    };
  }
  const name = winner === 'left' ? input.leftName : input.rightName;
  const hi = Math.max(leftPoints, rightPoints);
  const lo = Math.min(leftPoints, rightPoints);
  return { ...base, kind, winner, banner, reason: `${lead} ${name} scored more shiitake (${hi}–${lo}).` };
}

export interface RaceEndInput {
  /** Side that escaped (wins immediately), or null. */
  escaped: Side | null;
  /** Remaining race clock in ms; `<= 0` is the real timeout path. */
  timeLeftMs: number;
  leftOut: boolean;
  rightOut: boolean;
  leftPoints: number;
  rightPoints: number;
  leftName: string;
  rightName: string;
}

/**
 * Scene-side round-end resolver: the outcome kind is derived from the actual facts, so a timeout is
 * `'time'` only when the race clock has run out (or an escape priority is absent), while both cars
 * being out with time still on the clock is `'bothOut'` (`BOTH CARS WRECKED!`, "Both cars wrecked! …").
 * If the clock is 0 and both cars are out in the same frame, the timeout wins (`'time'`).
 */
export function resolveRaceEnd(input: RaceEndInput): RoundOutcome | null {
  return resolveRound({
    escaped: input.escaped,
    timeUp: input.escaped === null && input.timeLeftMs <= 0,
    leftOut: input.leftOut,
    rightOut: input.rightOut,
    leftPoints: input.leftPoints,
    rightPoints: input.rightPoints,
    leftName: input.leftName,
    rightName: input.rightName,
  });
}

export interface MatchState {
  roundWins: Record<Side, number>;
  totalPoints: Record<Side, number>;
  roundsPlayed: number;
}

export function initialMatchState(): MatchState {
  return { roundWins: { left: 0, right: 0 }, totalPoints: { left: 0, right: 0 }, roundsPlayed: 0 };
}

/** Folds a finished round into the match: adds its shiitake points to the totals and a win unless drawn. */
export function applyRoundOutcome(state: MatchState, outcome: RoundOutcome): MatchState {
  return {
    roundWins: {
      left: state.roundWins.left + (outcome.winner === 'left' ? 1 : 0),
      right: state.roundWins.right + (outcome.winner === 'right' ? 1 : 0),
    },
    totalPoints: {
      left: state.totalPoints.left + outcome.leftPoints,
      right: state.totalPoints.right + outcome.rightPoints,
    },
    roundsPlayed: state.roundsPlayed + 1,
  };
}

/** Match ends at 2 round wins (early) or after 3 rounds; a 4th round is never played. */
export function isMatchDecided(state: MatchState): boolean {
  return (
    state.roundWins.left >= ROUNDS_TO_WIN ||
    state.roundWins.right >= ROUNDS_TO_WIN ||
    state.roundsPlayed >= MAX_ROUNDS
  );
}

/**
 * Overall winner: more round wins first; if tied, more total shiitake points; otherwise a draw.
 * Note the overall winner can have FEWER total points than the opponent (e.g. 2 escapes, 0 pickups).
 */
export function decideMatchWinner(state: MatchState): Side | 'draw' {
  if (state.roundWins.left !== state.roundWins.right) return state.roundWins.left > state.roundWins.right ? 'left' : 'right';
  if (state.totalPoints.left !== state.totalPoints.right) return state.totalPoints.left > state.totalPoints.right ? 'left' : 'right';
  return 'draw';
}

export function matchFinishReason(state: MatchState, leftName: string, rightName: string, winner: Side | 'draw' = decideMatchWinner(state)): string {
  const wl = state.roundWins.left;
  const wr = state.roundWins.right;
  const pl = state.totalPoints.left;
  const pr = state.totalPoints.right;
  if (winner !== 'draw' && wl !== wr) {
    const name = winner === 'left' ? leftName : rightName;
    const hi = Math.max(wl, wr);
    const lo = Math.min(wl, wr);
    const hiPts = winner === 'left' ? pl : pr;
    const loPts = winner === 'left' ? pr : pl;
    return `Best of 3: ${name} wins ${hi}–${lo} (${hiPts}–${loPts} pts)`;
  }
  if (winner !== 'draw') {
    const name = winner === 'left' ? leftName : rightName;
    const hiPts = winner === 'left' ? pl : pr;
    const loPts = winner === 'left' ? pr : pl;
    return `Best of 3 tied ${wl}–${wr} — ${name} wins on points ${hiPts}–${loPts}`;
  }
  return 'Draw — levels on rounds and points';
}

// ---------------------------------------------------------------- roster / HUD / input helpers

export function heroMap(value = 0): Record<PlayerId, number> {
  const out = {} as Record<PlayerId, number>;
  for (const id of PLAYER_IDS) out[id] = value;
  return out;
}

export function heroTag(side: Side): 'P1' | 'P2' {
  return side === 'left' ? 'P1' : 'P2';
}

export function sideHero(roster: HeroRoster, side: Side): PlayerId {
  return side === 'left' ? roster.leftHero : roster.rightHero;
}

export function heroSide(roster: HeroRoster, hero: PlayerId): Side | null {
  if (hero === roster.leftHero) return 'left';
  if (hero === roster.rightHero) return 'right';
  return null;
}

export interface HudInput {
  phase: Phase;
  timeLeftMs: number;
  timeLimitMs: number;
  totalPoints: Record<Side, number>;
  hp: Record<Side, number>;
}

/** HUD: round clock (full during intro, race countdown while racing, 0 after), cumulative total points, current-round HP. */
export function buildHud(roster: HeroRoster, input: HudInput): HudState {
  const score = heroMap(0);
  const hp = heroMap(0);
  const maxHp = heroMap(0);
  for (const side of SIDES) {
    const hero = sideHero(roster, side);
    score[hero] = Math.max(0, Math.floor(input.totalPoints[side]));
    maxHp[hero] = MAX_HP;
    hp[hero] = Math.min(MAX_HP, Math.max(0, Math.floor(input.hp[side])));
  }
  const timeLeftMs = input.phase === 'intro' ? input.timeLimitMs : input.phase === 'race' ? Math.max(0, input.timeLeftMs) : 0;
  return { timeLeftMs, score, hp, maxHp };
}

/** Synchronous pre-boot HUD (full clock, zero points, full hearts). */
export function initialHud(roster: HeroRoster, difficulty: Difficulty): HudState {
  return buildHud(roster, {
    phase: 'intro',
    timeLeftMs: TIME_LIMITS_MS[difficulty],
    timeLimitMs: TIME_LIMITS_MS[difficulty],
    totalPoints: { left: 0, right: 0 },
    hp: { left: MAX_HP, right: MAX_HP },
  });
}

/** Four-way physical key codes per side: P1 W A S D, P2 arrow keys. No jump/attack keys exist. */
export const SIDE_KEY_CODES: Record<Side, Record<Dir, string>> = {
  left: { up: 'KeyW', left: 'KeyA', down: 'KeyS', right: 'KeyD' },
  right: { up: 'ArrowUp', left: 'ArrowLeft', down: 'ArrowDown', right: 'ArrowRight' },
};

/** Eight physical codes; P/Esc and any jump/attack keys are never mapped. */
export const GAMEPLAY_KEY_CODES: readonly string[] = [
  SIDE_KEY_CODES.left.up,
  SIDE_KEY_CODES.left.left,
  SIDE_KEY_CODES.left.down,
  SIDE_KEY_CODES.left.right,
  SIDE_KEY_CODES.right.up,
  SIDE_KEY_CODES.right.left,
  SIDE_KEY_CODES.right.down,
  SIDE_KEY_CODES.right.right,
];

/** Maps a physical key code to its side + direction, or null when it is not a Gold Mountain key. */
export function keyToSideDir(code: string): { side: Side; dir: Dir } | null {
  for (const side of SIDES) {
    for (const d of DIRS) {
      if (SIDE_KEY_CODES[side][d] === code) return { side, dir: d };
    }
  }
  return null;
}

/**
 * Direction to drive from an ordered list of currently held physical codes for one side (most recently
 * pressed first). Only codes belonging to `side` are considered; the newest held direction wins.
 */
export function pickDirFromHeld(heldOrder: readonly string[], side: Side): Dir | null {
  for (const code of heldOrder) {
    const mapped = keyToSideDir(code);
    if (mapped && mapped.side === side) return mapped.dir;
  }
  return null;
}

/**
 * Intro-banner key reminder, one bright line per side. Plain ASCII wording (no thin arrow glyphs that
 * vanish at 12 px in the pixel font): 4-way driving only, no jump/hop/attack.
 */
export const INTRO_HINTS: Record<Side, string> = {
  left: 'P1   W A S D  DRIVE',
  right: 'P2   ARROW KEYS  DRIVE',
};

/** Round-win pips: `ROUNDS_TO_WIN` booleans, true = won pip (filled), false = empty pip. */
export function winPips(wins: number, total: number = ROUNDS_TO_WIN): boolean[] {
  const w = Math.max(0, Math.min(total, Math.floor(Number.isFinite(wins) ? wins : 0)));
  return Array.from({ length: Math.max(0, total) }, (_, i) => i < w);
}

export function roundChipText(round: number, phase: Phase): string {
  switch (phase) {
    case 'intro':
      return `ROUND ${round} / ${MAX_ROUNDS} · GET READY!`;
    case 'race':
      return `ROUND ${round} / ${MAX_ROUNDS} · ESCAPE GOLD MOUNTAIN!`;
    case 'roundEnd':
      return `ROUND ${round} / ${MAX_ROUNDS} · ROUND OVER`;
    case 'matchEnd':
      return `ROUND ${round} / ${MAX_ROUNDS} · MATCH OVER`;
  }
}
