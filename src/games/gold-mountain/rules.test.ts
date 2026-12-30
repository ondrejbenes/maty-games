import { describe, expect, it } from 'vitest';
import { PLAYER_IDS } from '../../engine/config';
import type { PlayerId } from '../../engine/types';
import {
  CAR_HEROES,
  CAR_SIDE_H,
  CAR_SIDE_W,
  CAR_TALL_H,
  CAR_TALL_W,
  CAR_VIEWS,
  CAR_VIEW_DIMS,
  CAR_VIEW_KEYS,
  TEX,
} from './art';
import { goldMountainGame } from './index';
import {
  CAR_SPEED,
  CELL_H,
  CELL_W,
  COLS,
  CONTACT_DIST,
  DIRS,
  DIFFICULTY_HINTS,
  EXITS,
  EXIT_MIN_DISTANCES,
  EXIT_RADIUS,
  GAMEPLAY_KEY_CODES,
  GRID_X,
  GRID_Y,
  INTRO_HINTS,
  INTRO_MS,
  LANE_HALF,
  MATCH_END_MS,
  MAX_HP,
  MAX_ROUNDS,
  PICKUPS,
  PICKUP_POINTS,
  PICKUP_RADIUS,
  PICKUP_CELLS,
  PLAYER_IFRAMES_MS,
  ROCK_TOP_Y,
  ROUNDS_TO_WIN,
  ROUND_END_MS,
  ROWS,
  SIDE_KEY_CODES,
  STARTS,
  SURFACE_Y,
  TIME_LIMITS_MS,
  TURTLE_CONTACT_X_MS,
  TURTLE_SPEED,
  TURTLE_STARTS,
  TURTLE_WAIT_Y_MS,
  TURN_BUFFER_MS,
  VIEW_H,
  VIEW_W,
  V_LANE_HALF,
  advanceContactWindup,
  bufferTap,
  advanceTurtleWait,
  applyRoundOutcome,
  bfsDistances,
  buildHud,
  canMove,
  cellCenter,
  clearTapBuffer,
  cellInDir,
  collectPickupScore,
  contactProgress,
  deadEndCells,
  decideMatchWinner,
  difficultyHintFor,
  exitDistanceStats,
  facingForDir,
  firstEscape,
  firstStepTowards,
  heroMap,
  heroSide,
  initialHud,
  initialMatchState,
  inGrid,
  isMatchDecided,
  isOpenBetween,
  isTurtleWaiting,
  keyToSideDir,
  laneLen,
  laneX,
  laneY,
  matchFinishReason,
  mazeEdges,
  nearestCell,
  openEdgeCount,
  openMask,
  oppositeDir,
  pickDirFromHeld,
  pressWalkerDir,
  resolveRaceEnd,
  resolveRound,
  shortestCellPath,
  shortestDirPath,
  sideHero,
  timeLimitFor,
  validateMaze,
  viewForDir,
  waitProgress,
  walkerFacing,
  walkerMoving,
  walkerView,
  walkersInContact,
  winPips,
  createTapBuffer,
  createWalker,
  stepBufferedWalker,
  stepWalker,
  type Dir,
  type MatchState,
  type RoundInput,
  type Side,
  type WalkerState,
} from './rules';

const NAMES = { leftName: 'Peach', rightName: 'Daisy' } as const;
const STEP_MS = 1000 / 60;

function round(partial: Partial<RoundInput> = {}): RoundInput {
  return { escaped: null, timeUp: false, leftOut: false, rightOut: false, leftPoints: 0, rightPoints: 0, ...NAMES, ...partial };
}

/** Drives a walker with a scripted direction (or function of time) for `ms`, calling press each frame while held. */
function drive(
  state: WalkerState,
  held: Dir | null | ((elapsedMs: number) => Dir | null),
  ms: number,
  speed: number = CAR_SPEED,
  onFrame?: (s: WalkerState, elapsedMs: number) => void,
): { arrived: number; turned: number; reversed: number; stopped: number; started: number } {
  const out = { arrived: 0, turned: 0, reversed: 0, stopped: 0, started: 0 };
  let t = 0;
  while (t < ms) {
    const dt = Math.min(STEP_MS, ms - t);
    const dir = typeof held === 'function' ? held(t) : held;
    if (dir) pressWalkerDir(state, dir);
    const info = stepWalker(state, speed, dt);
    out.arrived += info.arrived ? 1 : 0;
    out.turned += info.turned ? 1 : 0;
    out.reversed += info.reversed ? 1 : 0;
    out.stopped += info.stopped ? 1 : 0;
    out.started += info.started ? 1 : 0;
    t += dt;
    onFrame?.(state, t);
  }
  return out;
}

/** Turtle chooser: BFS one step toward the nearest of the given cells. */
function chaseChooser(targets: { col: number; row: number }[]) {
  return (_s: WalkerState, col: number, row: number): Dir | null => {
    const step = firstStepTowards(col, row, targets);
    return step ? step.dir : null;
  };
}

describe('Gold Mountain v2 — difficulty time limits', () => {
  it('uses exact escape time limits per difficulty', () => {
    expect(TIME_LIMITS_MS).toEqual({ easy: 100000, normal: 80000, hard: 60000 });
    expect(timeLimitFor('easy')).toBe(100000);
    expect(timeLimitFor('normal')).toBe(80000);
    expect(timeLimitFor('hard')).toBe(60000);
  });

  it('orders limits easy > normal > hard', () => {
    expect(timeLimitFor('easy')).toBeGreaterThan(timeLimitFor('normal'));
    expect(timeLimitFor('normal')).toBeGreaterThan(timeLimitFor('hard'));
  });

  it('derives lobby hints from the limits (100s / 80s / 60s to escape)', () => {
    expect(DIFFICULTY_HINTS).toEqual({ easy: '100s to escape', normal: '80s to escape', hard: '60s to escape' });
    for (const d of ['easy', 'normal', 'hard'] as const) expect(difficultyHintFor(d)).toBe(`${timeLimitFor(d) / 1000}s to escape`);
  });

  it('keeps the beat timings, hearts, points and contact constants documented', () => {
    expect(INTRO_MS).toBe(1500);
    expect(ROUND_END_MS).toBe(1800);
    expect(MATCH_END_MS).toBe(1400);
    expect(ROUNDS_TO_WIN).toBe(2);
    expect(MAX_ROUNDS).toBe(3);
    expect(MAX_HP).toBe(5);
    expect(PICKUP_POINTS).toBe(10);
    expect(TURTLE_CONTACT_X_MS).toBe(1200);
    expect(TURTLE_WAIT_Y_MS).toBe(3000);
    expect(PLAYER_IFRAMES_MS).toBe(900);
    expect(TURN_BUFFER_MS).toBe(160);
  });

  it('has no jump/gravity constants: cars are lane-locked and the player is faster than the turtles', () => {
    expect(CAR_SPEED).toBeGreaterThanOrEqual(180);
    expect(CAR_SPEED).toBeLessThanOrEqual(200);
    expect(TURTLE_SPEED).toBeGreaterThanOrEqual(150);
    expect(TURTLE_SPEED).toBeLessThanOrEqual(165);
    expect(CAR_SPEED).toBeGreaterThan(TURTLE_SPEED);
    // horizontal lane 144 px at 190 px/s is ~0.76 s; vertical lane 94 px ~0.5 s
    expect(CELL_W / CAR_SPEED).toBeGreaterThan(0.7);
    expect(CELL_W / CAR_SPEED).toBeLessThan(0.8);
    expect(CELL_H / CAR_SPEED).toBeGreaterThan(0.45);
    expect(CELL_H / CAR_SPEED).toBeLessThan(0.55);
  });
});

describe('Gold Mountain v2 — 8x6 maze structure', () => {
  it('is an 8 x 6 grid: 48 cells, lanes and corridors inside the 1280x720 view below the summit band', () => {
    expect(COLS).toBe(8);
    expect(ROWS).toBe(6);
    expect(COLS * ROWS).toBe(48);
    expect(GRID_X).toBeGreaterThan(0);
    expect(GRID_X + COLS * CELL_W).toBeLessThan(VIEW_W);
    expect(GRID_Y).toBeGreaterThan(SURFACE_Y);
    expect(GRID_Y).toBeGreaterThanOrEqual(ROCK_TOP_Y);
    expect(GRID_Y + ROWS * CELL_H).toBeLessThanOrEqual(VIEW_H);
    for (let c = 0; c < COLS; c += 1) {
      expect(laneX(c) - V_LANE_HALF).toBeGreaterThanOrEqual(0);
      expect(laneX(c) + V_LANE_HALF).toBeLessThanOrEqual(VIEW_W);
      expect(laneLen('right')).toBe(CELL_W);
      expect(laneLen('left')).toBe(CELL_W);
    }
    for (let r = 0; r < ROWS; r += 1) {
      expect(laneY(r) - LANE_HALF).toBeGreaterThanOrEqual(ROCK_TOP_Y - 4);
      expect(laneY(r) + LANE_HALF).toBeLessThanOrEqual(VIEW_H);
      expect(laneLen('up')).toBe(CELL_H);
      expect(laneLen('down')).toBe(CELL_H);
    }
    expect(cellCenter(0, 0)).toEqual({ x: laneX(0), y: laneY(0) });
    expect(inGrid(7, 5)).toBe(true);
    expect(inGrid(8, 5)).toBe(false);
    expect(inGrid(-1, 0)).toBe(false);
    expect(inGrid(1.5, 2)).toBe(false);
  });

  it('validateMaze() reports no problems for the fixed maze', () => {
    expect(validateMaze()).toEqual([]);
  });

  it('is fully connected with loops and plenty of dead ends (not a tiny 12-room box)', () => {
    const dist = bfsDistances(0, 0);
    for (let r = 0; r < ROWS; r += 1) for (let c = 0; c < COLS; c += 1) expect(Number.isFinite(dist[r]![c]!), `cell ${c},${r}`).toBe(true);
    const edges = openEdgeCount();
    expect(edges).toBe(51); // 47 tree edges + 4 loop openings
    expect(mazeEdges().length).toBe(edges);
    expect(edges - (COLS * ROWS - 1)).toBe(4);
    const dead = deadEndCells();
    expect(dead.length).toBeGreaterThanOrEqual(8);
    expect(dead.length).toBe(8);
    // every closed direction and open direction agree both ways
    for (let r = 0; r < ROWS; r += 1) {
      for (let c = 0; c < COLS; c += 1) {
        for (const d of DIRS) {
          const n = cellInDir(c, r, d);
          const open = canMove(openMask(c, r), d);
          if (!inGrid(n.col, n.row)) expect(open).toBe(false);
          else {
            expect(open).toBe(isOpenBetween(c, r, n.col, n.row));
            expect(open).toBe(canMove(openMask(n.col, n.row), oppositeDir(d)));
          }
        }
      }
    }
  });

  it('places EXACTLY 3 exits, all on the top underground row (row 0) at distinct columns, all dead ends', () => {
    expect(EXITS.length).toBe(3);
    expect(EXITS.map((e) => e.label)).toEqual(['EXIT 1', 'EXIT 2', 'EXIT 3']);
    expect(EXITS.every((e) => e.row === 0)).toBe(true);
    expect(new Set(EXITS.map((e) => e.col)).size).toBe(3);
    expect(EXITS.map((e) => e.col)).toEqual([0, 3, 7]);
    for (const e of EXITS) {
      expect(e.x).toBe(laneX(e.col));
      expect(e.y).toBe(laneY(e.row));
      expect(openMask(e.col, e.row)).not.toBe(0);
      // dead-end top cell: exactly one passage
      expect([1, 2, 4, 8].filter((bit) => (openMask(e.col, e.row) & bit) !== 0).length).toBe(1);
      for (const side of ['left', 'right'] as const) expect(e.col !== STARTS[side].col || e.row !== STARTS[side].row).toBe(true);
    }
    // no exit anywhere below the top row
    expect(EXITS.some((e) => e.row > 0)).toBe(false);
    // exit pipe centres are at least 1 cell apart
    for (let i = 0; i < EXITS.length; i += 1) for (let j = i + 1; j < EXITS.length; j += 1) expect(Math.abs(EXITS[i]!.x - EXITS[j]!.x)).toBeGreaterThan(CELL_W);
  });

  it('puts the starts on the bottom row near the centre (P1 col 3, P2 col 4) at lane centres', () => {
    expect(STARTS.left).toMatchObject({ col: 3, row: 5, dir: 'right' });
    expect(STARTS.right).toMatchObject({ col: 4, row: 5, dir: 'left' });
    for (const side of ['left', 'right'] as const) {
      expect(STARTS[side].row).toBe(ROWS - 1);
      expect(STARTS[side].x).toBe(laneX(STARTS[side].col));
      expect(STARTS[side].y).toBe(laneY(STARTS[side].row));
      expect(openMask(STARTS[side].col, STARTS[side].row)).not.toBe(0);
    }
    expect(STARTS.left.col).toBeLessThan(COLS / 2);
    expect(STARTS.right.col).toBeGreaterThanOrEqual(COLS / 2);
    expect(isOpenBetween(STARTS.left.col, STARTS.left.row, STARTS.right.col, STARTS.right.row)).toBe(true);
    // no exit is near the starts
    for (const e of EXITS) expect(bfsDistances(e.col, e.row)[STARTS.left.row]![STARTS.left.col]!).toBeGreaterThanOrEqual(EXIT_MIN_DISTANCES.nearest);
  });

  it('makes every exit a real journey from the starts: nearest >= 10 moves, far exits >= 14 and >= 18', () => {
    const stats = exitDistanceStats();
    expect(stats.sorted).toEqual([10, 15, 19]);
    expect(stats.sorted[0]!).toBeGreaterThanOrEqual(EXIT_MIN_DISTANCES.nearest);
    expect(stats.sorted[1]!).toBeGreaterThanOrEqual(EXIT_MIN_DISTANCES.second);
    expect(stats.sorted[2]!).toBeGreaterThanOrEqual(EXIT_MIN_DISTANCES.farthest);
    expect(stats.byId).toEqual({ 'pipe-left': 10, 'pipe-mid': 19, 'pipe-right': 15 });
    // from P1's start all three exits need 10 / 19 / 15 moves; from P2's 11 / 20 / 16
    const fromLeft = bfsDistances(STARTS.left.col, STARTS.left.row);
    const fromRight = bfsDistances(STARTS.right.col, STARTS.right.row);
    expect(EXITS.map((e) => fromLeft[e.row]![e.col])).toEqual([10, 19, 15]);
    expect(EXITS.map((e) => fromRight[e.row]![e.col])).toEqual([11, 20, 16]);
  });

  it('BFS shortest direction paths from both starts to every exit are valid walks on open passages', () => {
    for (const side of ['left', 'right'] as const) {
      const s = STARTS[side];
      for (const e of EXITS) {
        const dirs = shortestDirPath(s.col, s.row, e.col, e.row)!;
        expect(dirs).not.toBeNull();
        const cells = shortestCellPath(s.col, s.row, e.col, e.row)!;
        expect(cells.length).toBe(dirs.length + 1);
        expect(cells[0]).toEqual({ col: s.col, row: s.row });
        expect(cells[cells.length - 1]).toEqual({ col: e.col, row: e.row });
        for (let i = 0; i < dirs.length; i += 1) {
          const a = cells[i]!;
          const b = cells[i + 1]!;
          expect(isOpenBetween(a.col, a.row, b.col, b.row), `${side}->${e.id} step ${i}`).toBe(true);
          expect(cellInDir(a.col, a.row, dirs[i]!)).toEqual(b);
        }
        expect(shortestDirPath(s.col, s.row, s.col, s.row)).toEqual([]);
      }
    }
    expect(shortestDirPath(-1, 0, 0, 0)).toBeNull();
  });

  it('has multiple routes: loop openings give at least one alternative path to an exit', () => {
    // Count simple-path diversity cheaply: removing a non-bridge edge keeps every exit reachable,
    // and at least 3 loop edges exist whose removal keeps all exits reachable from both starts.
    let loopEdges = 0;
    for (const e of mazeEdges()) {
      const b = e.dir === 'R' ? { col: e.col + 1, row: e.row } : { col: e.col, row: e.row + 1 };
      // temporarily close the edge by checking reachability in a patched BFS
      const dist = patchedDistances(e.col, e.row, `${e.col},${e.row}`, `${b.col},${b.row}`);
      if (EXITS.every((ex) => Number.isFinite(dist[ex.row]![ex.col]!))) loopEdges += 1;
    }
    expect(loopEdges).toBeGreaterThanOrEqual(3);
    // and the far exits share their trunk then split (a real branch choice near the top)
    const p1 = shortestCellPath(STARTS.left.col, STARTS.left.row, EXITS[2]!.col, EXITS[2]!.row)!;
    const p2 = shortestCellPath(STARTS.left.col, STARTS.left.row, EXITS[1]!.col, EXITS[1]!.row)!;
    expect(Math.abs(p1.length - p2.length)).toBe(4);
    const shared = p1.filter((c) => p2.some((d) => d.col === c.col && d.row === c.row)).length;
    expect(shared).toBeGreaterThanOrEqual(10);
    expect(shared).toBeLessThan(p1.length);
  });

  it('places 22 stationary pickups on walkable cells away from exits/starts, including dead ends and upper rows', () => {
    expect(PICKUPS.length).toBe(22);
    expect(PICKUP_CELLS.length).toBe(22);
    expect(PICKUPS.every((p) => p.value === PICKUP_POINTS && p.value === 10)).toBe(true);
    expect(new Set(PICKUPS.map((p) => `${p.col},${p.row}`)).size).toBe(22);
    expect(new Set(PICKUPS.map((p) => p.id)).size).toBe(22);
    const exitKeys = new Set(EXITS.map((e) => `${e.col},${e.row}`));
    const startKeys = new Set([`${STARTS.left.col},${STARTS.left.row}`, `${STARTS.right.col},${STARTS.right.row}`]);
    const deadKeys = new Set(deadEndCells().map((c) => `${c.col},${c.row}`));
    const dist = bfsDistances(0, 0);
    let nearTop = 0;
    let onDeadEnds = 0;
    for (const p of PICKUPS) {
      expect(inGrid(p.col, p.row)).toBe(true);
      expect(exitKeys.has(`${p.col},${p.row}`)).toBe(false);
      expect(startKeys.has(`${p.col},${p.row}`)).toBe(false);
      expect(Number.isFinite(dist[p.row]![p.col]!)).toBe(true);
      expect(p.x).toBe(laneX(p.col));
      expect(p.y).toBe(laneY(p.row));
      if (p.row <= 1) nearTop += 1;
      if (deadKeys.has(`${p.col},${p.row}`)) onDeadEnds += 1;
    }
    expect(nearTop).toBeGreaterThanOrEqual(5);
    expect(onDeadEnds).toBeGreaterThanOrEqual(4);
    // spread over the whole height of the maze
    expect(new Set(PICKUPS.map((p) => p.row)).size).toBe(6);
    expect(PICKUP_RADIUS).toBeLessThan(CELL_W / 2);
  });

  it('spawns 3 distinct turtle karts away from the starts and off exits/start/pickup cells', () => {
    expect(TURTLE_STARTS.length).toBe(3);
    expect(new Set(TURTLE_STARTS.map((t) => t.id)).size).toBe(3);
    expect(new Set(TURTLE_STARTS.map((t) => t.name)).size).toBe(3);
    expect(new Set(TURTLE_STARTS.map((t) => t.color)).size).toBe(3);
    const fromLeft = bfsDistances(STARTS.left.col, STARTS.left.row);
    const fromRight = bfsDistances(STARTS.right.col, STARTS.right.row);
    const blocked = new Set([...EXITS.map((e) => `${e.col},${e.row}`), ...PICKUPS.map((p) => `${p.col},${p.row}`)]);
    for (const t of TURTLE_STARTS) {
      expect(inGrid(t.col, t.row)).toBe(true);
      expect(t.x).toBe(laneX(t.col));
      expect(t.y).toBe(laneY(t.row));
      expect(blocked.has(`${t.col},${t.row}`)).toBe(false);
      const d = Math.min(fromLeft[t.row]![t.col]!, fromRight[t.row]![t.col]!);
      expect(d).toBeGreaterThanOrEqual(6);
    }
    expect(new Set(TURTLE_STARTS.map((t) => `${t.col},${t.row}`)).size).toBe(3);
  });

  it('nearestCell snaps any free pixel position to its grid cell', () => {
    expect(nearestCell(laneX(3), laneY(5))).toEqual({ col: 3, row: 5 });
    expect(nearestCell(laneX(3) + 80, laneY(5) - 60)).toEqual({ col: 4, row: 4 });
    expect(nearestCell(-500, 9999)).toEqual({ col: 0, row: ROWS - 1 });
    expect(nearestCell(9999, -500)).toEqual({ col: COLS - 1, row: 0 });
  });
});

/** BFS distances with one closed edge removed (used to tell loop edges from bridges). */
function patchedDistances(c1: number, r1: number, a: string, b: string): number[][] {
  const dist: number[][] = Array.from({ length: ROWS }, () => new Array<number>(COLS).fill(Infinity));
  dist[r1]![c1] = 0;
  const queue: [number, number][] = [[c1, r1]];
  while (queue.length > 0) {
    const [c, r] = queue.shift()!;
    for (const d of DIRS) {
      if (!canMove(openMask(c, r), d)) continue;
      const n = cellInDir(c, r, d);
      const edgeKey = [`${c},${r}`, `${n.col},${n.row}`].sort().join('|');
      if (edgeKey === [a, b].sort().join('|')) continue;
      if (dist[n.row]![n.col]! > dist[r]![c]! + 1) {
        dist[n.row]![n.col] = dist[r]![c]! + 1;
        queue.push([n.col, n.row]);
      }
    }
  }
  return dist;
}

describe('Gold Mountain v2 — direction / view mapping (side, rear, front)', () => {
  it('maps movement direction to the correct car view: left/right = side, up = rear, down = front', () => {
    expect(viewForDir('left')).toBe('side');
    expect(viewForDir('right')).toBe('side');
    expect(viewForDir('up')).toBe('rear');
    expect(viewForDir('down')).toBe('front');
  });

  it('maps side-view facing: right = +1, left = -1; rear/front views use facing +1', () => {
    expect(facingForDir('right')).toBe(1);
    expect(facingForDir('left')).toBe(-1);
    expect(facingForDir('up')).toBe(1);
    expect(facingForDir('down')).toBe(1);
  });

  it('oppositeDir and cellInDir are consistent', () => {
    for (const d of DIRS) {
      expect(oppositeDir(oppositeDir(d))).toBe(d);
      const a = { col: 4, row: 3 };
      const b = cellInDir(a.col, a.row, d);
      expect(cellInDir(b.col, b.row, oppositeDir(d))).toEqual(a);
    }
  });

  it('defaults: a fresh walker keeps its initial view (P1 side facing right, P2 side facing left)', () => {
    const p1 = createWalker(STARTS.left.col, STARTS.left.row, STARTS.left.dir);
    expect(walkerView(p1)).toBe('side');
    expect(walkerFacing(p1)).toBe(1);
    expect(walkerMoving(p1)).toBe(false);
    const p2 = createWalker(STARTS.right.col, STARTS.right.row, STARTS.right.dir);
    expect(walkerView(p2)).toBe('side');
    expect(walkerFacing(p2)).toBe(-1);
    expect(p1.x).toBe(STARTS.left.x);
    expect(p1.y).toBe(STARTS.left.y);
  });
});

describe('Gold Mountain v2 — grid walker (lane-locked, no jumping)', () => {
  it('drives right along the lane at ~190 px/s and reaches the next cell centre in ~0.76 s', () => {
    const w = createWalker(STARTS.left.col, STARTS.left.row, 'right');
    drive(w, 'right', 400);
    expect(w.dir).toBe('right');
    expect(walkerView(w)).toBe('side');
    expect(walkerFacing(w)).toBe(1);
    expect(w.y).toBe(laneY(5));
    expect(w.x).toBeGreaterThan(laneX(3) + 60);
    expect(w.x).toBeLessThan(laneX(4));
    const out = drive(w, 'right', 500); // 760 ms total > 758 ms needed for 144 px
    expect(out.arrived).toBe(1);
    expect(w.col).toBe(4);
    expect(w.row).toBe(5);
    expect(w.x).toBe(laneX(4));
  });

  it('stops exactly at the centre when the lane ahead is a wall (dead end), without clipping or leaving the lane', () => {
    const w = createWalker(4, 5, 'left'); // (4,5) is a dead end; only left is open
    // blocked right from a standstill: no movement, view keeps the last direction (left)
    drive(w, 'right', 500);
    expect(w.dir).toBeNull();
    expect(w.x).toBe(laneX(4));
    expect(w.y).toBe(laneY(5));
    expect(w.viewDir).toBe('left');
    expect(walkerView(w)).toBe('side');
    expect(walkerFacing(w)).toBe(-1);
    // drive left, then turn back right mid-lane: it faces right and stops exactly at the centre
    drive(w, 'left', 200);
    expect(w.dir).toBe('left');
    const back = drive(w, 'right', 900);
    expect(back.reversed).toBe(1);
    expect(w.dir).toBeNull();
    expect(w.col).toBe(4);
    expect(w.row).toBe(5);
    expect(w.x).toBe(laneX(4));
    expect(w.y).toBe(laneY(5));
    expect(walkerMoving(w)).toBe(false);
    // idle keeps the last driven view (right, side)
    expect(w.viewDir).toBe('right');
    expect(walkerView(w)).toBe('side');
    expect(walkerFacing(w)).toBe(1);
    // other blocked directions do nothing either and do not change the view
    drive(w, 'down', 300);
    drive(w, 'right', 300);
    expect(w.x).toBe(laneX(4));
    expect(w.y).toBe(laneY(5));
    expect(w.viewDir).toBe('right');
    // now a valid direction starts moving again
    drive(w, 'left', 200);
    expect(w.dir).toBe('left');
    expect(w.x).toBeLessThan(laneX(4));
  });

  it('drives up and down vertical lanes (94 px) showing rear for up and front for down', () => {
    const up = createWalker(3, 5, 'right');
    drive(up, 'up', 300);
    expect(up.dir).toBe('up');
    expect(walkerView(up)).toBe('rear');
    expect(up.x).toBe(laneX(3));
    expect(up.y).toBeLessThan(laneY(5));
    const outUp = drive(up, 'up', 300); // 600 ms > 94/190 = 495 ms
    expect(outUp.arrived).toBe(1);
    expect(up.col).toBe(3);
    expect(up.row).toBe(4);
    expect(up.y).toBe(laneY(4));

    const down = createWalker(3, 4, 'right');
    drive(down, 'down', 300);
    expect(down.dir).toBe('down');
    expect(walkerView(down)).toBe('front');
    expect(down.x).toBe(laneX(3));
    drive(down, 'down', 300);
    expect(down.col).toBe(3);
    expect(down.row).toBe(5);
    expect(down.y).toBe(laneY(5));
  });

  it('keeps the last view while idle and switches view immediately with each new movement direction', () => {
    const w = createWalker(4, 3, 'right'); // 4-way junction (4,3)
    drive(w, 'right', 200);
    expect(walkerView(w)).toBe('side');
    expect(walkerFacing(w)).toBe(1);
    drive(w, 'left', 100); // reverse mid-lane -> side facing left
    expect(w.dir).toBe('left');
    expect(walkerView(w)).toBe('side');
    expect(walkerFacing(w)).toBe(-1);
    drive(w, 'up', 200); // up is open from (4,3) after arriving back
    expect(walkerView(w)).toBe('rear');
    // stop at a centre and stay idle: rear stays
    const idle = createWalker(4, 3, 'down');
    drive(idle, 'down', 100);
    expect(walkerView(idle)).toBe('front');
    const stopped = createWalker(4, 5, 'down');
    drive(stopped, 'down', 400); // blocked immediately (dead end)
    expect(stopped.dir).toBeNull();
    expect(walkerView(stopped)).toBe('front');
  });

  it('turns at an intersection when the new direction is held (4-way cell 4,3)', () => {
    const w = createWalker(3, 3, 'right'); // (3,3) -> (4,3) open; (4,3) is a 4-way junction
    drive(w, (t) => (t < 600 ? 'right' : 'up'), 760);
    // started right, switched to holding up just before arriving at (4,3) -> turns up
    expect(w.col).toBe(4);
    expect(w.dir).toBe('up');
    expect(walkerView(w)).toBe('rear');
    expect(w.x).toBe(laneX(4));
    drive(w, 'up', 600);
    expect(w.col).toBe(4);
    expect(w.row).toBe(2);
    // at (4,2) holding up: the passage above is closed, so it stops exactly at that centre still showing rear
    expect(w.col).toBe(4);
    expect(w.row).toBe(2);
    expect(w.dir).toBeNull();
    expect(w.x).toBe(laneX(4));
    expect(w.y).toBe(laneY(2));
    expect(walkerView(w)).toBe('rear');
  });

  it('forgives a slightly late turn: a perpendicular press just after a junction snaps back and turns (within 24 px)', () => {
    const w = createWalker(3, 3, 'right');
    // 144 px at 190 px/s = 758 ms. Keep holding right until we are 12 px past (4,3), then press up.
    drive(w, 'right', 758 + 60); // ~11 px past the centre of (4,3) on the lane toward (5,3)
    expect(w.col).toBe(4);
    expect(w.row).toBe(3);
    expect(w.dir).toBe('right');
    const xPast = w.x;
    expect(xPast).toBeGreaterThan(laneX(4));
    // pressing up late: snaps back to (4,3) and drives up (V[2][4] is open)
    drive(w, 'up', 120);
    expect(w.dir).toBe('up');
    expect(w.x).toBe(laneX(4));
    expect(w.y).toBeLessThan(laneY(3));
    // a press later than 24 px past the centre does not snap back; the car keeps going straight
    const late = createWalker(3, 3, 'right');
    drive(late, 'right', 758 + 100); // ~19 px past
    drive(late, 'up', 20); // still inside the snap window (3 px more travel per frame)
    expect(late.dir).toBe('up');
    const tooLate = createWalker(3, 3, 'right');
    drive(tooLate, 'right', 758 + 250); // ~47 px past the centre, into the lane toward (5,3)
    drive(tooLate, 'up', 20);
    expect(tooLate.col).toBe(4);
    expect(tooLate.dir).toBe('right');
  });

  it('buffers a tap pressed slightly early so the car turns at the next cell centre', () => {
    const w = createWalker(3, 3, 'right');
    // 144 px at 190 px/s = 758 ms; tap "up" 90 ms before arriving (one frame only)
    drive(w, 'right', 668);
    expect(w.col).toBe(3);
    pressWalkerDir(w, 'up');
    const out = drive(w, null, 200); // no longer held, buffer alive for 160 ms
    expect(out.arrived).toBe(1);
    expect(w.col).toBe(4);
    expect(w.row).toBe(3);
    expect(w.dir).toBe('up');
    expect(w.y).toBeLessThan(laneY(3));
    // and the buffer is consumed / expired: without input the car keeps going up only until the next wall
    expect(w.x).toBe(laneX(4));
  });

  it('ignores a buffer that has expired and continues straight (or stops at a dead end)', () => {
    const w = createWalker(3, 3, 'right');
    drive(w, 'right', 200);
    pressWalkerDir(w, 'up'); // 160 ms buffer, but the next centre is 558 ms away
    drive(w, 'right', 560);
    expect(w.col).toBe(4);
    expect(w.row).toBe(3);
    expect(w.dir).toBe('right'); // up was forgotten, straight ahead (4,3)->(5,3) is open
    expect(w.dir).not.toBe('up');
  });

  it('reverses instantly in the middle of a lane without leaving the lane or jumping position', () => {
    const w = createWalker(3, 5, 'right');
    drive(w, 'right', 300);
    const beforeX = w.x;
    expect(w.col).toBe(3);
    expect(w.nextCol).toBe(4);
    expect(beforeX).toBeGreaterThan(laneX(3));
    expect(beforeX).toBeLessThan(laneX(4));
    pressWalkerDir(w, 'left');
    stepWalker(w, CAR_SPEED, STEP_MS);
    expect(w.dir).toBe('left');
    expect(w.col).toBe(4); // now heading back toward (3,5)
    expect(w.nextCol).toBe(3);
    expect(Math.abs(w.x - beforeX)).toBeLessThan(4); // continuous position (one frame of travel)
    expect(w.y).toBe(laneY(5));
    expect(walkerFacing(w)).toBe(-1);
    expect(walkerView(w)).toBe('side');
    // driving left reaches (3,5) and continues left to (2,5) since that passage is open
    drive(w, 'left', 1300);
    expect(w.col).toBe(2);
    expect(w.row).toBe(5);
    expect(w.dir).toBe('left');
  });

  it('never moves diagonally or off a lane, and never moves faster than its speed (random input fuzz over the maze)', () => {
    let seed = 12345;
    const rnd = (): number => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      return seed / 0x7fffffff;
    };
    const w = createWalker(3, 5, 'right');
    let held: Dir | null = null;
    const dt = STEP_MS;
    const maxStep = (CAR_SPEED * dt) / 1000 + 1e-6;
    let x = w.x;
    let y = w.y;
    for (let i = 0; i < 1400; i += 1) {
      if (i % 9 === 0) held = rnd() < 0.15 ? null : DIRS[Math.floor(rnd() * 4)]!;
      if (held) pressWalkerDir(w, held);
      const prevX = w.x;
      const prevY = w.y;
      stepWalker(w, CAR_SPEED, dt);
      x = w.x;
      y = w.y;
      // step length bound
      expect(Math.hypot(x - prevX, y - prevY)).toBeLessThanOrEqual(maxStep);
      // lane invariant: horizontal position must sit on a lane row, or vertical position on a lane column
      const onLaneRow = Array.from({ length: ROWS }, (_, r) => Math.abs(y - laneY(r)) < 1e-6).some(Boolean);
      const onLaneCol = Array.from({ length: COLS }, (_, c) => Math.abs(x - laneX(c)) < 1e-6).some(Boolean);
      expect(onLaneRow || onLaneCol, `off lane at frame ${i}: (${x}, ${y})`).toBe(true);
      if (onLaneRow && !onLaneCol) {
        // moving horizontally between the two lane columns that bracket x: the passage must be open
        const row = Math.round((y - GRID_Y - CELL_H / 2) / CELL_H);
        const leftCol = Math.floor((x - laneX(0)) / CELL_W);
        if (leftCol >= 0 && leftCol < COLS - 1) expect(isOpenBetween(leftCol, row, leftCol + 1, row), `wall clip at (${x.toFixed(1)},${y})`).toBe(true);
        else expect(Math.abs(x - laneX(0)) < 1e-6 || Math.abs(x - laneX(COLS - 1)) < 1e-6).toBe(true);
      }
      if (onLaneCol && !onLaneRow) {
        const col = Math.round((x - GRID_X - CELL_W / 2) / CELL_W);
        const topRow = Math.floor((y - laneY(0)) / CELL_H);
        if (topRow >= 0 && topRow < ROWS - 1) expect(isOpenBetween(col, topRow, col, topRow + 1), `wall clip at (${x.toFixed(1)},${y})`).toBe(true);
        else expect(Math.abs(y - laneY(0)) < 1e-6 || Math.abs(y - laneY(ROWS - 1)) < 1e-6).toBe(true);
      }
      // position matches the logical cell + progress at all times
      const from = cellCenter(w.col, w.row);
      if (w.dir) {
        const to = cellCenter(w.nextCol, w.nextRow);
        expect(x).toBeCloseTo(from.x + (to.x - from.x) * w.progress, 6);
        expect(y).toBeCloseTo(from.y + (to.y - from.y) * w.progress, 6);
        expect(canMove(openMask(w.col, w.row), w.dir)).toBe(true);
      } else {
        expect(x).toBe(from.x);
        expect(y).toBe(from.y);
      }
    }
  });

  it('a zero/negative dt or zero speed never moves the walker', () => {
    const w = createWalker(3, 5, 'right');
    pressWalkerDir(w, 'right');
    stepWalker(w, CAR_SPEED, 0);
    stepWalker(w, CAR_SPEED, -50);
    stepWalker(w, 0, 100);
    expect(w.x).toBe(laneX(3));
    expect(w.y).toBe(laneY(5));
    expect(w.dir).toBeNull();
  });
});

/** Steps the scene-side buffered walker while holding `heldDir` (tap buffer mutated separately). */
function driveBuffered(
  state: WalkerState,
  tap: ReturnType<typeof createTapBuffer>,
  heldDir: Dir | null,
  ms: number,
  speed: number = CAR_SPEED,
): void {
  let t = 0;
  while (t < ms) {
    const dt = Math.min(STEP_MS, ms - t);
    stepBufferedWalker(state, tap, heldDir, speed, dt);
    t += dt;
  }
}

describe('Gold Mountain v2 — buffered fresh-press taps (turn buffer while holding forward)', () => {
  it('QA repro: holding D and tapping W 4-11 px before the (4,3) junction turns up (tap survives key release)', () => {
    const w = createWalker(3, 3, 'right');
    const tap = createTapBuffer();
    // Hold right until ~9 px before the centre of (4,3) (laneX(4) = 712).
    driveBuffered(w, tap, 'right', 690);
    expect(w.dir).toBe('right');
    expect(w.x).toBeGreaterThan(laneX(4) - 13);
    expect(w.x).toBeLessThan(laneX(4));
    // Fresh keydown W, held for only ~25 ms, then keyup (no call) while D stays held.
    bufferTap(tap, 'up');
    driveBuffered(w, tap, 'right', 25);
    expect(tap.dir).toBe('up');
    driveBuffered(w, tap, 'right', 75);
    expect(w.col).toBe(4);
    expect(w.row).toBe(3);
    expect(w.dir).toBe('up');
    expect(walkerView(w)).toBe('rear');
    expect(w.y).toBeLessThan(laneY(3));
    expect(tap.dir).toBeNull();
    // Still holding D must not snap the car back to the right at the same junction; it finishes the
    // tapped up-segment and only takes the held fallback again at the next centre (4,2).
    driveBuffered(w, tap, 'right', 80);
    expect(w.col).toBe(4);
    expect(w.row).toBe(3);
    expect(w.dir).toBe('up');
    expect(w.y).toBeLessThan(laneY(3));
    driveBuffered(w, tap, 'right', 520);
    expect(w.col).toBe(4);
    expect(w.row).toBe(2);
    expect(w.dir).toBe('right');
    expect(w.x).toBeGreaterThan(laneX(4));
  });

  it('a tap pressed more than TURN_BUFFER_MS before the centre expires and the held direction continues straight', () => {
    const w = createWalker(3, 3, 'right');
    const tap = createTapBuffer();
    driveBuffered(w, tap, 'right', 120); // ~22 px along the 144 px lane
    bufferTap(tap, 'up');
    expect(TURN_BUFFER_MS).toBe(160);
    driveBuffered(w, tap, 'right', 260); // > 160 ms, still short of the centre
    expect(tap.dir).toBeNull();
    expect(w.dir).toBe('right');
    driveBuffered(w, tap, 'right', 600);
    expect(w.col).toBe(4);
    expect(w.row).toBe(3);
    expect(w.dir).toBe('right');
    expect(w.y).toBe(laneY(3));
    expect(w.x).toBeGreaterThan(laneX(4));
  });

  it('a fresh tap replaces the pending tap and executes the newest direction at the centre', () => {
    const w = createWalker(3, 3, 'right');
    const tap = createTapBuffer();
    driveBuffered(w, tap, 'right', 650); // ~20 px before (4,3): inside the 160 ms buffer window
    bufferTap(tap, 'down');
    driveBuffered(w, tap, 'right', 25);
    bufferTap(tap, 'up'); // fresh press replaces down
    driveBuffered(w, tap, 'right', 130);
    expect(w.col).toBe(4);
    expect(w.row).toBe(3);
    expect(w.dir).toBe('up');
    expect(walkerView(w)).toBe('rear');
    expect(w.y).toBeLessThan(laneY(3));
  });

  it('tapping the opposite direction mid-lane while holding forward reverses and does not immediately re-reverse', () => {
    const w = createWalker(3, 5, 'right');
    const tap = createTapBuffer();
    driveBuffered(w, tap, 'right', 300); // ~57 px past (3,5), heading to (4,5)
    const beforeX = w.x;
    expect(w.dir).toBe('right');
    bufferTap(tap, 'left');
    driveBuffered(w, tap, 'right', STEP_MS);
    expect(w.dir).toBe('left');
    expect(walkerFacing(w)).toBe(-1);
    expect(walkerView(w)).toBe('side');
    expect(tap.dir).toBeNull();
    // D is still held, but the executed tap locks the fallback out mid-lane: keep going left.
    driveBuffered(w, tap, 'right', 100);
    expect(w.dir).toBe('left');
    expect(w.x).toBeLessThan(beforeX);
    expect(Math.abs(w.x - laneX(3))).toBeGreaterThan(1); // still moving inside the lane, no teleport
    expect(w.y).toBe(laneY(5));
  });

  it('late corner snap still works with a fresh tap while forward is held, and the old held key does not snap back', () => {
    const w = createWalker(3, 3, 'right');
    const tap = createTapBuffer();
    driveBuffered(w, tap, 'right', 758 + 60); // ~11 px past the centre of (4,3) toward (5,3)
    expect(w.col).toBe(4);
    expect(w.row).toBe(3);
    expect(w.dir).toBe('right');
    expect(w.x).toBeGreaterThan(laneX(4));
    bufferTap(tap, 'up');
    driveBuffered(w, tap, 'right', 40);
    expect(w.dir).toBe('up');
    expect(w.col).toBe(4);
    expect(w.row).toBe(3);
    expect(w.y).toBeLessThan(laneY(3));
    expect(tap.dir).toBeNull();
    driveBuffered(w, tap, 'right', 60);
    expect(w.dir).toBe('up'); // held D locked out at the junction after the snap-turn
  });

  it('clearTapBuffer cancels a pending tap and any held-fallback lock (pause/blur/reset)', () => {
    const w = createWalker(3, 3, 'right');
    const tap = createTapBuffer();
    driveBuffered(w, tap, 'right', 690); // just before (4,3)
    bufferTap(tap, 'up');
    clearTapBuffer(tap);
    expect(tap).toEqual({ dir: null, ttlMs: 0, heldLocked: false });
    driveBuffered(w, tap, 'right', 250);
    expect(w.col).toBe(4);
    expect(w.row).toBe(3);
    expect(w.dir).toBe('right');
    expect(w.y).toBe(laneY(3));

    // also clears the post-tap held lock: after a cleared tap, held direction takes over normally.
    const w2 = createWalker(3, 3, 'right');
    const tap2 = createTapBuffer();
    driveBuffered(w2, tap2, 'right', 690);
    bufferTap(tap2, 'up');
    driveBuffered(w2, tap2, 'right', 120);
    expect(w2.dir).toBe('up');
    expect(tap2.heldLocked).toBe(true);
    clearTapBuffer(tap2);
    expect(tap2.heldLocked).toBe(false);
    // the next step may take the held fallback again (here right snaps/turns only if within snap; just check lock is gone)
    driveBuffered(w2, tap2, 'right', STEP_MS);
    expect(tap2.dir).toBeNull();
  });

  it('still rolls straight to a wall when no key is held and stops at the cell centre', () => {
    const w = createWalker(3, 5, 'right'); // (4,5) is a dead end
    const tap = createTapBuffer();
    bufferTap(tap, 'right');
    driveBuffered(w, tap, null, 1000);
    expect(w.col).toBe(4);
    expect(w.row).toBe(5);
    expect(w.dir).toBeNull();
    expect(w.x).toBe(laneX(4));
    expect(w.y).toBe(laneY(5));
    expect(walkerMoving(w)).toBe(false);
    expect(walkerView(w)).toBe('side');
  });
});

describe('Gold Mountain v2 — turtle BFS chase helpers', () => {
  it('firstStepTowards picks the first step of a shortest path to the nearest of several targets', () => {
    const targets = [{ col: 0, row: 0 }, { col: 7, row: 0 }];
    const from = { col: 3, row: 1 };
    const step = firstStepTowards(from.col, from.row, targets)!;
    expect(step).not.toBeNull();
    const dL = bfsDistances(0, 0)[from.row]![from.col];
    expect(Number.isFinite(dL)).toBe(true);
    // the chosen first step must be open and lie on the shortest path to the chosen target
    const chosen = targets[step.targetIndex]!;
    const path = shortestDirPath(from.col, from.row, chosen.col, chosen.row)!;
    expect(step.dir).toBe(path[0]);
    expect(step.dist).toBe(path.length);
    // the chosen target is the closer one by BFS distance
    const d0 = bfsDistances(from.col, from.row)[0]![0]!;
    const d1 = bfsDistances(from.col, from.row)[0]![7]!;
    expect(step.dist).toBe(Math.min(d0, d1));
    expect(step.targetIndex).toBe(d0 <= d1 ? 0 : 1);
  });

  it('firstStepTowards returns dir null at distance 0 and null when there are no targets', () => {
    const at = firstStepTowards(3, 5, [{ col: 3, row: 5 }])!;
    expect(at).toEqual({ dir: null, targetIndex: 0, dist: 0 });
    expect(firstStepTowards(3, 5, [])).toBeNull();
  });

  it('a turtle using the BFS chooser reaches a stationary hero cell-by-cell and never clips walls', () => {
    const turtle = createWalker(TURTLE_STARTS[0]!.col, TURTLE_STARTS[0]!.row, 'down');
    const hero = { col: STARTS.left.col, row: STARTS.left.row };
    const chooser = chaseChooser([hero]);
    let arrivedAtHero = false;
    let t = 0;
    while (t < 12000) {
      const info = stepWalker(turtle, TURTLE_SPEED, STEP_MS, chooser);
      t += STEP_MS;
      if (turtle.col === hero.col && turtle.row === hero.row && turtle.dir === null) {
        arrivedAtHero = true;
        break;
      }
      void info;
    }
    expect(arrivedAtHero).toBe(true);
    expect(turtle.x).toBe(laneX(hero.col));
    expect(turtle.y).toBe(laneY(hero.row));
    expect(turtle.dir).toBeNull(); // stops on the hero's cell
    // BFS distance (1,1) -> (3,5) is 8 moves; at 156 px/s that takes roughly 7 s
    const dist = bfsDistances(1, 1)[5]![3]!;
    expect(dist).toBe(8);
    expect(t).toBeGreaterThan(5000);
    expect(t).toBeLessThan(12000);
  });

  it('a player driving the same path is faster than the turtle (escape is possible)', () => {
    const path = shortestDirPath(1, 1, 3, 5)!;
    const turtle = createWalker(1, 1, 'down');
    const hero = createWalker(1, 1, 'down');
    const timeToCover = (w: WalkerState, speed: number): number => {
      let t = 0;
      let i = 0;
      while (i < path.length && t < 20000) {
        pressWalkerDir(w, path[i]!);
        const info = stepWalker(w, speed, STEP_MS);
        t += STEP_MS;
        if (info.arrived) i += 1;
      }
      return t;
    };
    const tPlayer = timeToCover(hero, CAR_SPEED);
    const tTurtle = timeToCover(turtle, TURTLE_SPEED);
    expect(hero.col).toBe(3);
    expect(hero.row).toBe(5);
    expect(tPlayer).toBeLessThan(tTurtle * 0.9);
  });

  it('turtle chooser returns null (stops) when there are no living targets or it is already on the target', () => {
    const turtle = createWalker(3, 5, 'down');
    const none = (_s: WalkerState, c: number, r: number): Dir | null => {
      const step = firstStepTowards(c, r, []);
      return step ? step.dir : null;
    };
    const info = stepWalker(turtle, TURTLE_SPEED, STEP_MS, none);
    expect(turtle.dir).toBeNull();
    expect(info.stopped).toBe(true);
    // chooser proposing a closed direction stops at the centre instead of clipping
    const bad = createWalker(4, 5, 'down');
    stepWalker(bad, TURTLE_SPEED, STEP_MS, () => 'right');
    expect(bad.dir).toBeNull();
    expect(bad.x).toBe(laneX(4));
  });

  it('a chasing turtle retargets when its prey moves away between cells', () => {
    const turtle = createWalker(4, 3, 'down');
    const chooser = chaseChooser([{ col: 4, row: 2 }]);
    drive(turtle, null, 0);
    let t = 0;
    while (t < 700) {
      stepWalker(turtle, TURTLE_SPEED, STEP_MS, chooser);
      t += STEP_MS;
    }
    expect(turtle.col).toBe(4);
    expect(turtle.row).toBe(2); // reached the target cell
    expect(turtle.dir).toBeNull();
    // prey is now elsewhere: the same chooser starts chasing the new cell (4,3)
    let moved = false;
    for (let i = 0; i < 30; i += 1) {
      const info = stepWalker(turtle, TURTLE_SPEED, STEP_MS, chaseChooser([{ col: 4, row: 3 }]));
      if (info.started) moved = true;
      if (turtle.dir === 'down') break;
    }
    expect(moved).toBe(true);
    expect(turtle.dir).toBe('down');
  });

  it('contact is a centre-distance check (<= 30 px) and the exit/pickup radii are sane', () => {
    expect(walkersInContact({ x: 100, y: 100 }, { x: 100, y: 100 })).toBe(true);
    expect(walkersInContact({ x: 100, y: 100 }, { x: 100 + CONTACT_DIST, y: 100 })).toBe(true);
    expect(walkersInContact({ x: 100, y: 100 }, { x: 100 + CONTACT_DIST + 1, y: 100 })).toBe(false);
    expect(CONTACT_DIST).toBe(30);
    expect(EXIT_RADIUS).toBeGreaterThanOrEqual(CONTACT_DIST);
    expect(EXIT_RADIUS).toBeLessThan(CELL_H / 2);
    expect(PICKUP_RADIUS).toBeLessThan(EXIT_RADIUS);
  });
});

describe('Gold Mountain — contact windup, turtle wait, pickups', () => {
  it('windup does not trigger before X and triggers exactly at X', () => {
    let ms = 0;
    let triggered = false;
    for (let i = 0; i < 5; i += 1) {
      const step = advanceContactWindup(ms, true, 200);
      ms = step.ms;
      triggered = triggered || step.triggered;
    }
    expect(ms).toBe(1000);
    expect(triggered).toBe(false);
    expect(advanceContactWindup(ms, true, 200)).toEqual({ ms: 1200, triggered: true });
  });

  it('windup accumulates fractional frames and triggers on the frame that crosses X', () => {
    let ms = 0;
    let hitFrame = -1;
    for (let frame = 1; frame <= 100; frame += 1) {
      const step = advanceContactWindup(ms, true, 1000 / 60);
      ms = step.ms;
      if (step.triggered) {
        hitFrame = frame;
        break;
      }
    }
    expect(hitFrame).toBeGreaterThanOrEqual(72);
    expect(hitFrame).toBeLessThanOrEqual(73);
    expect(ms).toBe(1200);
  });

  it('contact break resets the windup to zero (no damage)', () => {
    let ms = 0;
    ms = advanceContactWindup(ms, true, 800).ms;
    expect(ms).toBe(800);
    const broken = advanceContactWindup(ms, false, 16);
    expect(broken).toEqual({ ms: 0, triggered: false });
    expect(advanceContactWindup(broken.ms, true, 1100)).toEqual({ ms: 1100, triggered: false });
  });

  it('contact progress clamps to 0..1', () => {
    expect(contactProgress(0)).toBe(0);
    expect(contactProgress(600)).toBeCloseTo(0.5);
    expect(contactProgress(5000)).toBe(1);
    expect(contactProgress(-10)).toBe(0);
  });

  it('turtle wait Y counts down to 0, the turtle is waiting only while > 0 and reattacks after Y', () => {
    let wait = TURTLE_WAIT_Y_MS;
    expect(isTurtleWaiting(wait)).toBe(true);
    expect(waitProgress(wait)).toBe(1);
    for (let i = 0; i < 5; i += 1) wait = advanceTurtleWait(wait, 600);
    expect(wait).toBe(0);
    expect(isTurtleWaiting(wait)).toBe(false);
    expect(waitProgress(wait)).toBe(0);
    expect(advanceTurtleWait(100, 500)).toBe(0);
    expect(waitProgress(1500)).toBeCloseTo(0.5);
  });

  it('a fresh windup is needed after the wait expires (second hit takes another full X)', () => {
    expect(advanceContactWindup(1200 - 16, true, 16).triggered).toBe(true);
    let wait = advanceTurtleWait(TURTLE_WAIT_Y_MS, 1500);
    expect(isTurtleWaiting(wait)).toBe(true);
    wait = advanceTurtleWait(wait, 1500);
    expect(isTurtleWaiting(wait)).toBe(false);
    expect(advanceContactWindup(0, true, 1000).triggered).toBe(false);
    expect(advanceContactWindup(1000, true, 200).triggered).toBe(true);
  });

  it('pickups give +10 to the collector round and total scores', () => {
    expect(collectPickupScore({ round: 20, total: 50 })).toEqual({ round: 30, total: 60, gained: 10 });
    expect(collectPickupScore({ round: 0, total: 0 }, 20)).toEqual({ round: 20, total: 20, gained: 20 });
  });
});

describe('Gold Mountain — round resolution', () => {
  it('an escape wins the round even with fewer shiitake points', () => {
    const out = resolveRound(round({ escaped: 'left', leftPoints: 0, rightPoints: 90 }));
    expect(out).toMatchObject({ kind: 'escape', winner: 'left', escaped: 'left' });
    expect(out?.reason).toBe('Peach escaped Gold Mountain!');
    expect(out?.banner).toBe('PEACH ESCAPED!');
  });

  it('right-side escape resolves for P2', () => {
    const out = resolveRound(round({ escaped: 'right' }));
    expect(out).toMatchObject({ kind: 'escape', winner: 'right' });
    expect(out?.reason).toBe('Daisy escaped Gold Mountain!');
  });

  it('escape takes priority over timeout and both-out in the same frame', () => {
    expect(resolveRound(round({ escaped: 'right', timeUp: true, leftOut: true, rightOut: true, leftPoints: 50 }))).toMatchObject({
      kind: 'escape',
      winner: 'right',
    });
    expect(resolveRound(round({ escaped: 'left', leftOut: true, rightOut: true, rightPoints: 50 }))).toMatchObject({
      kind: 'escape',
      winner: 'left',
    });
  });

  it('same-frame double escape goes to P1 (left) deterministically', () => {
    expect(firstEscape({ left: true, right: true })).toBe('left');
    expect(firstEscape({ left: false, right: true })).toBe('right');
    expect(firstEscape({ left: false, right: false })).toBeNull();
  });

  it('returns null while the round is still running', () => {
    expect(resolveRound(round())).toBeNull();
    expect(resolveRound(round({ leftOut: true }))).toBeNull();
    expect(resolveRound(round({ rightOut: true, leftPoints: 30 }))).toBeNull();
  });

  it('timeout: the player with more shiitake points this round wins', () => {
    const out = resolveRound(round({ timeUp: true, leftPoints: 30, rightPoints: 10 }));
    expect(out).toMatchObject({ kind: 'time', winner: 'left', banner: "TIME'S UP!" });
    expect(out?.reason).toBe("Time's up! Peach scored more shiitake (30–10).");
    const right = resolveRound(round({ timeUp: true, leftPoints: 10, rightPoints: 40 }));
    expect(right).toMatchObject({ kind: 'time', winner: 'right' });
    expect(right?.reason).toBe("Time's up! Daisy scored more shiitake (40–10).");
  });

  it('timeout with level points is a drawn round (no round win)', () => {
    const out = resolveRound(round({ timeUp: true, leftPoints: 20, rightPoints: 20 }));
    expect(out).toMatchObject({ kind: 'time', winner: 'draw' });
    expect(out?.reason).toBe("Time's up! Shiitake points level at 20–20 — draw round.");
    expect(out?.banner).toBe("TIME'S UP!");
  });

  it('both cars out resolves on this round’s points (kind bothOut, not a timeout)', () => {
    const out = resolveRound(round({ leftOut: true, rightOut: true, leftPoints: 10, rightPoints: 30 }));
    expect(out).toMatchObject({ kind: 'bothOut', winner: 'right', banner: 'BOTH CARS WRECKED!' });
    expect(out?.reason).toBe('Both cars wrecked! Daisy scored more shiitake (30–10).');
    expect(out?.kind).not.toBe('time');
    expect(out?.banner).not.toBe("TIME'S UP!");
  });

  it('both cars out with level points is a drawn round (bothOut draw copy)', () => {
    const out = resolveRound(round({ leftOut: true, rightOut: true, leftPoints: 0, rightPoints: 0 }));
    expect(out).toMatchObject({ kind: 'bothOut', winner: 'draw', banner: 'BOTH CARS WRECKED!' });
    expect(out?.reason).toBe('Both cars wrecked! Shiitake points level at 0–0 — draw round.');
  });

  it('a timeout plus both out is reported as a timeout', () => {
    const out = resolveRound(round({ timeUp: true, leftOut: true, rightOut: true, leftPoints: 10, rightPoints: 0 }));
    expect(out).toMatchObject({ kind: 'time', winner: 'left' });
  });
});

describe('Gold Mountain — resolveRaceEnd (timeout vs both-out are derived from real facts)', () => {
  const end = (partial: Partial<Parameters<typeof resolveRaceEnd>[0]> = {}) =>
    resolveRaceEnd({ escaped: null, timeLeftMs: 40000, leftOut: false, rightOut: false, leftPoints: 0, rightPoints: 0, ...NAMES, ...partial });

  it('both cars out with time still on the clock is kind bothOut (never TIME’S UP)', () => {
    const out = end({ timeLeftMs: 41234, leftOut: true, rightOut: true, leftPoints: 10, rightPoints: 0 });
    expect(out).toMatchObject({ kind: 'bothOut', winner: 'left', escaped: null, banner: 'BOTH CARS WRECKED!' });
    expect(out?.reason).toBe('Both cars wrecked! Peach scored more shiitake (10–0).');
    expect(out?.reason.startsWith('Time')).toBe(false);
  });

  it('both cars out 0–0 with time remaining is a bothOut drawn round', () => {
    const out = end({ timeLeftMs: 5000, leftOut: true, rightOut: true, leftPoints: 0, rightPoints: 0 });
    expect(out).toMatchObject({ kind: 'bothOut', winner: 'draw', banner: 'BOTH CARS WRECKED!' });
    expect(out?.reason).toBe('Both cars wrecked! Shiitake points level at 0–0 — draw round.');
  });

  it('both cars out with only one side out is not a round end yet', () => {
    expect(end({ leftOut: true, rightOut: false, leftPoints: 50 })).toBeNull();
    expect(end({ leftOut: false, rightOut: true, rightPoints: 50 })).toBeNull();
    expect(end()).toBeNull();
  });

  it('true timeout (clock 0) keeps kind time, TIME’S UP! and the points rule', () => {
    const out = end({ timeLeftMs: 0, leftPoints: 30, rightPoints: 10 });
    expect(out).toMatchObject({ kind: 'time', winner: 'left', banner: "TIME'S UP!" });
    expect(out?.reason).toBe("Time's up! Peach scored more shiitake (30–10).");
    const draw = end({ timeLeftMs: 0, leftPoints: 20, rightPoints: 20 });
    expect(draw).toMatchObject({ kind: 'time', winner: 'draw', banner: "TIME'S UP!" });
    expect(draw?.reason).toBe("Time's up! Shiitake points level at 20–20 — draw round.");
  });

  it('timeout wins over both-out when the clock is 0 in the same frame', () => {
    const out = end({ timeLeftMs: 0, leftOut: true, rightOut: true, leftPoints: 0, rightPoints: 20 });
    expect(out).toMatchObject({ kind: 'time', winner: 'right', banner: "TIME'S UP!" });
    expect(out?.reason).toBe("Time's up! Daisy scored more shiitake (20–0).");
  });

  it('an escape still wins regardless of clock or both cars out', () => {
    expect(end({ escaped: 'right', timeLeftMs: 0, leftOut: true, rightOut: true, leftPoints: 90, rightPoints: 0 })).toMatchObject({
      kind: 'escape',
      winner: 'right',
      banner: 'DAISY ESCAPED!',
    });
    expect(end({ escaped: 'left', timeLeftMs: 30000, leftOut: true, rightOut: true, rightPoints: 90 })).toMatchObject({
      kind: 'escape',
      winner: 'left',
    });
  });
});

describe('Gold Mountain — best-of-three match', () => {
  const win = (escaped: Side, leftPoints = 0, rightPoints = 0) => resolveRound(round({ escaped, leftPoints, rightPoints }))!;

  it('applyRoundOutcome banks points and round wins (draws bank points only)', () => {
    let state = initialMatchState();
    state = applyRoundOutcome(state, win('left', 20, 10));
    expect(state).toEqual({ roundWins: { left: 1, right: 0 }, totalPoints: { left: 20, right: 10 }, roundsPlayed: 1 });
    const draw = resolveRound(round({ timeUp: true, leftPoints: 10, rightPoints: 10 }))!;
    state = applyRoundOutcome(state, draw);
    expect(state.roundWins).toEqual({ left: 1, right: 0 });
    expect(state.totalPoints).toEqual({ left: 30, right: 20 });
    expect(state.roundsPlayed).toBe(2);
  });

  it('isMatchDecided: 2 wins ends early, 3 rounds always ends, a 4th round is never played', () => {
    expect(isMatchDecided({ roundWins: { left: 1, right: 0 }, totalPoints: { left: 0, right: 0 }, roundsPlayed: 1 })).toBe(false);
    expect(isMatchDecided({ roundWins: { left: 1, right: 1 }, totalPoints: { left: 0, right: 0 }, roundsPlayed: 2 })).toBe(false);
    expect(isMatchDecided({ roundWins: { left: 2, right: 0 }, totalPoints: { left: 0, right: 0 }, roundsPlayed: 2 })).toBe(true);
    expect(isMatchDecided({ roundWins: { left: 1, right: 2 }, totalPoints: { left: 0, right: 0 }, roundsPlayed: 3 })).toBe(true);
    expect(isMatchDecided({ roundWins: { left: 1, right: 1 }, totalPoints: { left: 0, right: 0 }, roundsPlayed: 3 })).toBe(true);
    expect(isMatchDecided({ roundWins: { left: 0, right: 0 }, totalPoints: { left: 0, right: 0 }, roundsPlayed: 3 })).toBe(true);
  });

  it('decideMatchWinner: more round wins wins even with fewer total points', () => {
    const state: MatchState = { roundWins: { left: 2, right: 0 }, totalPoints: { left: 0, right: 120 }, roundsPlayed: 2 };
    expect(decideMatchWinner(state)).toBe('left');
    const reverse: MatchState = { roundWins: { left: 1, right: 2 }, totalPoints: { left: 90, right: 20 }, roundsPlayed: 3 };
    expect(decideMatchWinner(reverse)).toBe('right');
  });

  it('decideMatchWinner: tied round wins fall back to total shiitake points', () => {
    expect(decideMatchWinner({ roundWins: { left: 1, right: 1 }, totalPoints: { left: 70, right: 90 }, roundsPlayed: 3 })).toBe('right');
    expect(decideMatchWinner({ roundWins: { left: 0, right: 0 }, totalPoints: { left: 30, right: 10 }, roundsPlayed: 3 })).toBe('left');
  });

  it('decideMatchWinner: draw only when rounds and points are both level', () => {
    expect(decideMatchWinner({ roundWins: { left: 1, right: 1 }, totalPoints: { left: 50, right: 50 }, roundsPlayed: 3 })).toBe('draw');
    expect(decideMatchWinner({ roundWins: { left: 0, right: 0 }, totalPoints: { left: 0, right: 0 }, roundsPlayed: 3 })).toBe('draw');
  });

  it('matchFinishReason formats wins, points tiebreak and draw like the spec', () => {
    const wins: MatchState = { roundWins: { left: 2, right: 1 }, totalPoints: { left: 60, right: 120 }, roundsPlayed: 3 };
    expect(matchFinishReason(wins, 'Peach', 'Daisy')).toBe('Best of 3: Peach wins 2–1 (60–120 pts)');
    const early: MatchState = { roundWins: { left: 2, right: 0 }, totalPoints: { left: 0, right: 40 }, roundsPlayed: 2 };
    expect(matchFinishReason(early, 'Peach', 'Daisy')).toBe('Best of 3: Peach wins 2–0 (0–40 pts)');
    const tie: MatchState = { roundWins: { left: 1, right: 1 }, totalPoints: { left: 70, right: 90 }, roundsPlayed: 3 };
    expect(matchFinishReason(tie, 'Mario', 'Luigi')).toBe('Best of 3 tied 1–1 — Luigi wins on points 90–70');
    const draw: MatchState = { roundWins: { left: 1, right: 1 }, totalPoints: { left: 50, right: 50 }, roundsPlayed: 3 };
    expect(matchFinishReason(draw, 'Peach', 'Daisy')).toBe('Draw — levels on rounds and points');
  });

  it('scripted 2–1 match: P1, P2, P1 rounds end 2–1 for P1 only after round 3', () => {
    let state = initialMatchState();
    state = applyRoundOutcome(state, win('left', 10, 20));
    expect(isMatchDecided(state)).toBe(false);
    state = applyRoundOutcome(state, win('right', 30, 10));
    expect(isMatchDecided(state)).toBe(false);
    state = applyRoundOutcome(state, win('left', 0, 40));
    expect(isMatchDecided(state)).toBe(true);
    expect(decideMatchWinner(state)).toBe('left');
    expect(state.roundWins).toEqual({ left: 2, right: 1 });
    expect(state.totalPoints).toEqual({ left: 40, right: 70 });
    expect(matchFinishReason(state, 'Peach', 'Daisy')).toBe('Best of 3: Peach wins 2–1 (40–70 pts)');
  });

  it('scripted 2–0 match ends after round 2 and never plays round 3', () => {
    let state = initialMatchState();
    state = applyRoundOutcome(state, win('left'));
    state = applyRoundOutcome(state, win('left'));
    expect(isMatchDecided(state)).toBe(true);
    expect(state.roundsPlayed).toBe(2);
    expect(decideMatchWinner(state)).toBe('left');
  });

  it('trustWinner scenario: P1 escapes twice with 0 pickups, P2 only farms shiitake', () => {
    let state = initialMatchState();
    state = applyRoundOutcome(state, win('left', 0, 60));
    state = applyRoundOutcome(state, win('left', 0, 60));
    expect(isMatchDecided(state)).toBe(true);
    const winner = decideMatchWinner(state);
    expect(winner).toBe('left');
    expect(state.totalPoints.right).toBeGreaterThan(state.totalPoints.left);
    expect(matchFinishReason(state, 'Mario', 'Luigi')).toBe('Best of 3: Mario wins 2–0 (0–120 pts)');
    expect(matchFinishReason(state, 'Mario', 'Luigi', winner)).toContain('Mario wins 2–0');
  });

  it('three drawn rounds end in a draw or a points tiebreak', () => {
    const drawRound = resolveRound(round({ timeUp: true, leftPoints: 10, rightPoints: 10 }))!;
    let state = initialMatchState();
    for (let i = 0; i < 3; i += 1) state = applyRoundOutcome(state, drawRound);
    expect(isMatchDecided(state)).toBe(true);
    expect(state.roundWins).toEqual({ left: 0, right: 0 });
    expect(decideMatchWinner(state)).toBe('draw');
    expect(matchFinishReason(state, 'Peach', 'Daisy')).toBe('Draw — levels on rounds and points');

    let tb = initialMatchState();
    tb = applyRoundOutcome(tb, resolveRound(round({ timeUp: true, leftPoints: 30, rightPoints: 10 }))!);
    tb = applyRoundOutcome(tb, resolveRound(round({ timeUp: true, leftPoints: 10, rightPoints: 10 }))!);
    tb = applyRoundOutcome(tb, win('right'));
    expect(tb.roundWins).toEqual({ left: 1, right: 1 });
    expect(decideMatchWinner(tb)).toBe('left');
    expect(matchFinishReason(tb, 'Peach', 'Daisy')).toBe('Best of 3 tied 1–1 — Peach wins on points 40–20');
  });
});

describe('Gold Mountain v2 — HUD, input & intro copy', () => {
  const roster = { leftHero: 'peach' as PlayerId, rightHero: 'daisy' as PlayerId };

  it('HUD shows the full limit during intro, the countdown while racing and 0 after the round', () => {
    const base = { timeLimitMs: 80000, timeLeftMs: 42000, totalPoints: { left: 30, right: 10 }, hp: { left: 3, right: 5 } };
    expect(buildHud(roster, { ...base, phase: 'intro' }).timeLeftMs).toBe(80000);
    expect(buildHud(roster, { ...base, phase: 'race' }).timeLeftMs).toBe(42000);
    expect(buildHud(roster, { ...base, phase: 'roundEnd' }).timeLeftMs).toBe(0);
    expect(buildHud(roster, { ...base, phase: 'matchEnd' }).timeLeftMs).toBe(0);
  });

  it('HUD maps cumulative points and current HP onto the active heroes only (6 keys, inactive 0)', () => {
    const hud = buildHud(roster, {
      phase: 'race',
      timeLimitMs: 60000,
      timeLeftMs: 1000,
      totalPoints: { left: 50, right: 20 },
      hp: { left: 0, right: 4 },
    });
    expect(hud).toEqual({
      timeLeftMs: 1000,
      score: { mario: 0, luigi: 0, peach: 50, daisy: 20, bowser: 0, waluigi: 0 },
      hp: { mario: 0, luigi: 0, peach: 0, daisy: 4, bowser: 0, waluigi: 0 },
      maxHp: { mario: 0, luigi: 0, peach: 5, daisy: 5, bowser: 0, waluigi: 0 },
    });
  });

  it('initialHud shows the difficulty limit with full hearts and zero score', () => {
    const hud = initialHud(roster, 'hard');
    expect(hud.timeLeftMs).toBe(60000);
    expect(hud.score).toEqual({ mario: 0, luigi: 0, peach: 0, daisy: 0, bowser: 0, waluigi: 0 });
    expect(hud.hp).toEqual({ mario: 0, luigi: 0, peach: 5, daisy: 5, bowser: 0, waluigi: 0 });
    expect(hud.maxHp).toEqual({ mario: 0, luigi: 0, peach: 5, daisy: 5, bowser: 0, waluigi: 0 });
  });

  it('sideHero / heroSide follow the roster sides (auto-swap safe)', () => {
    expect(sideHero(roster, 'left')).toBe('peach');
    expect(sideHero(roster, 'right')).toBe('daisy');
    expect(sideHero({ leftHero: 'luigi', rightHero: 'mario' }, 'left')).toBe('luigi');
    expect(heroSide(roster, 'peach')).toBe('left');
    expect(heroSide(roster, 'mario')).toBeNull();
  });

  it('maps exactly 8 physical codes: P1 W A S D and P2 arrow keys (no jump, attack, numpad or P/Esc)', () => {
    expect(SIDE_KEY_CODES.left).toEqual({ up: 'KeyW', left: 'KeyA', down: 'KeyS', right: 'KeyD' });
    expect(SIDE_KEY_CODES.right).toEqual({ up: 'ArrowUp', left: 'ArrowLeft', down: 'ArrowDown', right: 'ArrowRight' });
    expect(GAMEPLAY_KEY_CODES).toEqual(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight']);
    expect(new Set(GAMEPLAY_KEY_CODES).size).toBe(8);
    for (const banned of ['KeyF', 'Numpad0', 'KeyP', 'Escape', 'Space', 'KeyH', 'KeyJ', 'ShiftLeft']) {
      expect(GAMEPLAY_KEY_CODES).not.toContain(banned);
    }
    expect(keyToSideDir('KeyW')).toEqual({ side: 'left', dir: 'up' });
    expect(keyToSideDir('KeyS')).toEqual({ side: 'left', dir: 'down' });
    expect(keyToSideDir('KeyA')).toEqual({ side: 'left', dir: 'left' });
    expect(keyToSideDir('KeyD')).toEqual({ side: 'left', dir: 'right' });
    expect(keyToSideDir('ArrowUp')).toEqual({ side: 'right', dir: 'up' });
    expect(keyToSideDir('ArrowDown')).toEqual({ side: 'right', dir: 'down' });
    expect(keyToSideDir('ArrowLeft')).toEqual({ side: 'right', dir: 'left' });
    expect(keyToSideDir('ArrowRight')).toEqual({ side: 'right', dir: 'right' });
    expect(keyToSideDir('KeyF')).toBeNull();
    expect(keyToSideDir('KeyP')).toBeNull();
  });

  it('pickDirFromHeld uses the most recently pressed held key of that side only', () => {
    // held order: newest first
    expect(pickDirFromHeld(['KeyD', 'KeyW'], 'left')).toBe('right');
    expect(pickDirFromHeld(['KeyW', 'KeyD'], 'left')).toBe('up');
    expect(pickDirFromHeld(['ArrowLeft'], 'right')).toBe('left');
    expect(pickDirFromHeld(['ArrowLeft', 'KeyD'], 'right')).toBe('left');
    expect(pickDirFromHeld(['KeyD', 'ArrowLeft'], 'left')).toBe('right');
    expect(pickDirFromHeld(['ArrowUp', 'ArrowDown'], 'right')).toBe('up');
    expect(pickDirFromHeld([], 'left')).toBeNull();
    expect(pickDirFromHeld(['ArrowUp'], 'left')).toBeNull();
    expect(pickDirFromHeld(['KeyD'], 'right')).toBeNull();
  });

  it('intro hints are plain-ASCII, show 4-way driving for both sides and fit the banner', () => {
    expect(INTRO_HINTS.left).toBe('P1   W A S D  DRIVE');
    expect(INTRO_HINTS.right).toBe('P2   ARROW KEYS  DRIVE');
    for (const s of [INTRO_HINTS.left, INTRO_HINTS.right]) {
      expect(s).toContain('DRIVE');
      for (const banned of ['HOP', 'JUMP', '←', '→', '↑', '↓']) expect(s).not.toContain(banned);
      expect(s.length * 13).toBeLessThan(700);
    }
    expect(INTRO_HINTS.left).toContain('W A S D');
    expect(INTRO_HINTS.right).toContain('ARROW KEYS');
  });

  it('win pips give two clearly separate slots: 0 wins empty/empty, 1 win filled/empty, 2 wins filled/filled', () => {
    expect(winPips(0)).toEqual([false, false]);
    expect(winPips(1)).toEqual([true, false]);
    expect(winPips(2)).toEqual([true, true]);
    expect(winPips(3)).toEqual([true, true]);
    expect(winPips(-1)).toEqual([false, false]);
    expect(winPips(Number.NaN)).toEqual([false, false]);
    expect(winPips(1, 3)).toEqual([true, false, false]);
    expect(winPips(0, 0)).toEqual([]);
  });
});

describe('Gold Mountain — six-hero roster & 3-view car metadata', () => {
  it('has 6 heroes (mario, luigi, peach, daisy, bowser, waluigi) matching PLAYER_IDS', () => {
    expect(PLAYER_IDS).toEqual(['mario', 'luigi', 'peach', 'daisy', 'bowser', 'waluigi']);
    expect(CAR_HEROES).toEqual(PLAYER_IDS);
    expect(new Set(CAR_HEROES).size).toBe(6);
    expect(CAR_HEROES).toContain('bowser');
    expect(CAR_HEROES).toContain('waluigi');
  });

  it('builds unique side/rear/front textures for every hero (18 keys)', () => {
    expect(CAR_VIEWS).toEqual(['side', 'rear', 'front']);
    expect(CAR_VIEW_KEYS).toHaveLength(18);
    expect(new Set(CAR_VIEW_KEYS).size).toBe(18);
    for (const hero of CAR_HEROES) {
      expect(CAR_VIEWS.map((view) => TEX.car(hero, view))).toEqual([
        `gm-car-${hero}-side`,
        `gm-car-${hero}-rear`,
        `gm-car-${hero}-front`,
      ]);
      for (const view of CAR_VIEWS) expect(CAR_VIEW_KEYS).toContain(TEX.car(hero, view));
    }
    expect(TEX.car('bowser', 'side')).toBe('gm-car-bowser-side');
    expect(TEX.car('waluigi', 'front')).toBe('gm-car-waluigi-front');
  });

  it('keeps the documented 3-view sizes (side 80x38, rear/front 48x46) inside the 58/62 px lanes', () => {
    expect(CAR_VIEW_DIMS).toEqual({ side: { w: 80, h: 38 }, rear: { w: 48, h: 46 }, front: { w: 48, h: 46 } });
    expect([CAR_SIDE_W, CAR_SIDE_H, CAR_TALL_W, CAR_TALL_H]).toEqual([80, 38, 48, 46]);
    expect(CAR_VIEW_DIMS.side.h).toBeLessThanOrEqual(LANE_HALF * 2);
    expect(CAR_VIEW_DIMS.rear.w).toBeLessThanOrEqual(V_LANE_HALF * 2);
    expect(CAR_VIEW_DIMS.front.w).toBeLessThanOrEqual(V_LANE_HALF * 2);
    for (const view of CAR_VIEWS) {
      const dims = CAR_VIEW_DIMS[view];
      expect(dims.w).toBeGreaterThan(0);
      expect(dims.h).toBeGreaterThan(0);
    }
  });

  it('gives every hero Drive controls with no jump/attack and keeps Gold Mountain metadata', () => {
    const controls = goldMountainGame.controls;
    expect(Object.keys(controls).sort()).toEqual([...PLAYER_IDS].sort());
    expect(Object.keys(controls)).toHaveLength(6);
    for (const hero of PLAYER_IDS) expect(controls[hero]).toEqual({ move: 'Drive', jump: '', attack: '' });
    expect(goldMountainGame.usesRoundLength).toBe(false);
    expect(goldMountainGame.usesSeason).toBe(false);
    expect(goldMountainGame.trustWinner).toBe(true);
    expect(goldMountainGame.tagline).toContain('Six heroes');
    expect(goldMountainGame.description).toContain('Six heroes');
    expect(goldMountainGame.description).toContain('Bowser');
    expect(goldMountainGame.description).toContain('Waluigi');
  });

  it('handles bowser/waluigi on either side (swapped roster) in roster/HUD helpers', () => {
    const swapped = { leftHero: 'waluigi' as PlayerId, rightHero: 'bowser' as PlayerId };
    expect(sideHero(swapped, 'left')).toBe('waluigi');
    expect(sideHero(swapped, 'right')).toBe('bowser');
    expect(heroSide(swapped, 'bowser')).toBe('right');
    expect(heroSide(swapped, 'waluigi')).toBe('left');
    expect(heroSide(swapped, 'mario')).toBeNull();
    const map = heroMap(0);
    expect(Object.keys(map).sort()).toEqual([...PLAYER_IDS].sort());
    expect(map.bowser).toBe(0);
    expect(map.waluigi).toBe(0);
    const hud = initialHud(swapped, 'normal');
    expect(hud.timeLeftMs).toBe(80000);
    expect(hud.score).toEqual({ mario: 0, luigi: 0, peach: 0, daisy: 0, bowser: 0, waluigi: 0 });
    expect(hud.hp).toEqual({ mario: 0, luigi: 0, peach: 0, daisy: 0, bowser: 5, waluigi: 5 });
    expect(hud.maxHp).toEqual({ mario: 0, luigi: 0, peach: 0, daisy: 0, bowser: 5, waluigi: 5 });
  });
});
