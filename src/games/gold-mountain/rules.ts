import type { ControlSide, Difficulty, HudState, PlayerId } from '../../engine/types';
import { PLAYER_IDS } from '../../engine/config';
import type { HeroRoster } from '../../engine/config';

export type Facing = 1 | -1;
export type Side = ControlSide;
export const SIDES: readonly Side[] = ['left', 'right'];

// ---------------------------------------------------------------- view & match constants

export const VIEW_W = 1280;
export const VIEW_H = 720;

/** Summit road (mountain surface) y; the top band 0..140 is sky + surface, tunnels start below. */
export const SURFACE_Y = 140;
/** Bottom of the solid top rock band / ceiling of the top tunnel (y = 160). */
export const ROCK_TOP_Y = 160;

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
export const TURTLE_SPEED = 186;
/** How often a chasing turtle re-plans its waypoint path (ms). */
export const TURTLE_REPLAN_MS = 280;
/** Recoil impulses (px/s) applied when a turtle hit lands. */
export const PLAYER_RECOIL_VX = 330;
export const PLAYER_RECOIL_VY = -300;
export const TURTLE_RECOIL_PX = 14;

export type Phase = 'intro' | 'race' | 'roundEnd' | 'matchEnd';

// ---------------------------------------------------------------- car physics (pure, shared by scene)

/**
 * Car physics tuning (px, ms). Jump apex = jumpVel^2 / (2 * gravity) = 152 px, which is what lets a car
 * climb the 120 px hatch to the next tunnel (bump against the upper floor edge, hold toward it, jump).
 * Inside a tunnel the slab ceiling caps the hop (60 px in B/C/D, 76 px in A). Cars are 52x44 bodies
 * (smaller than their ~160x132 sprites for forgiving hits).
 */
export const CAR = {
  halfW: 26,
  halfH: 22,
  height: 44,
  width: 52,
  accel: 1700,
  airAccel: 1500,
  maxSpeed: 265,
  brakeDecel: 3200,
  friction: 2200,
  airDrag: 300,
  gravity: 1900,
  jumpVel: 760,
  maxFall: 900,
  coyoteMs: 90,
  jumpBufferMs: 130,
} as const;

export const JUMP_APEX_PX = (CAR.jumpVel * CAR.jumpVel) / (2 * CAR.gravity);
/** Conservative hop rise used by the reachability planner when there is no ceiling (16 px of headroom kept). */
export const MAX_JUMP_RISE_PX = JUMP_APEX_PX - 16;
/** Tunnel-to-tunnel rise (floor to the next floor up). */
export const LEVEL_RISE = 120;

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function rectsOverlap(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

export function carBox(x: number, y: number, halfW: number = CAR.halfW, halfH: number = CAR.halfH): Rect {
  return { x: x - halfW, y: y - halfH, w: halfW * 2, h: halfH * 2 };
}

// ---------------------------------------------------------------- maze geometry (single fixed 64x36 grid of 20px cells)

export const CELL = 20;
export const WALL_L = 40;
export const WALL_R = 1240;
export const SLAB_H = 16;
export const FLOOR_A = 280;
export const FLOOR_B = 400;
export const FLOOR_C = 520;
export const FLOOR_D = 640;
export const HATCH_W = 100;

export type Level = 'A' | 'B' | 'C' | 'D';

export interface FloorPiece {
  id: string;
  level: Level;
  x0: number;
  x1: number;
  y: number;
}

/**
 * Walkable tunnel rooms (floors). The four tunnel levels run across the mountain interior; within a
 * level, rooms are separated by 100 px hatches (holes in the slab) that connect up/down to the rooms
 * on the neighbouring levels. Rooms on the same level are never jumpable across (the slab ceiling caps
 * the hop well below the 100 px hatch), so travel between rooms goes through the hatches.
 */
export const FLOORS: readonly FloorPiece[] = [
  { id: 'D', level: 'D', x0: 40, x1: 1240, y: FLOOR_D },
  { id: 'C1', level: 'C', x0: 40, x1: 280, y: FLOOR_C },
  { id: 'C2', level: 'C', x0: 380, x1: 660, y: FLOOR_C },
  { id: 'C3', level: 'C', x0: 760, x1: 1000, y: FLOOR_C },
  { id: 'C4', level: 'C', x0: 1100, x1: 1240, y: FLOOR_C },
  { id: 'B1', level: 'B', x0: 40, x1: 160, y: FLOOR_B },
  { id: 'B2', level: 'B', x0: 260, x1: 560, y: FLOOR_B },
  { id: 'B3', level: 'B', x0: 660, x1: 900, y: FLOOR_B },
  { id: 'B4', level: 'B', x0: 1000, x1: 1240, y: FLOOR_B },
  { id: 'A1', level: 'A', x0: 40, x1: 380, y: FLOOR_A },
  { id: 'A2', level: 'A', x0: 480, x1: 760, y: FLOOR_A },
  { id: 'A3', level: 'A', x0: 860, x1: 1240, y: FLOOR_A },
];

export interface HatchSpec {
  id: string;
  /** Level of the slab this hatch is cut into: [x0, x1] at y = FLOOR_<level>. */
  level: 'A' | 'B' | 'C';
  x0: number;
  x1: number;
  y: number;
}

/** Eight 100 px hatches (3 in the C slab, 3 in the B slab, 2 in the A slab). Each one climbs and drops. */
export const HATCHES: readonly HatchSpec[] = [
  { id: 'HC_L', level: 'C', x0: 280, x1: 380, y: FLOOR_C },
  { id: 'HC_M', level: 'C', x0: 660, x1: 760, y: FLOOR_C },
  { id: 'HC_R', level: 'C', x0: 1000, x1: 1100, y: FLOOR_C },
  { id: 'HB_L', level: 'B', x0: 160, x1: 260, y: FLOOR_B },
  { id: 'HB_M', level: 'B', x0: 560, x1: 660, y: FLOOR_B },
  { id: 'HB_R', level: 'B', x0: 900, x1: 1000, y: FLOOR_B },
  { id: 'HA1', level: 'A', x0: 380, x1: 480, y: FLOOR_A },
  { id: 'HA2', level: 'A', x0: 760, x1: 860, y: FLOOR_A },
];

/** Collision solids: rock frame, bedrock and the three tunnel slabs with their hatch holes cut out. */
export const SOLIDS: readonly Rect[] = (() => {
  const list: Rect[] = [
    // top rock band (surface + 20 px cap): nothing can jump above y = ROCK_TOP_Y
    { x: 0, y: 0, w: VIEW_W, h: ROCK_TOP_Y },
    // side walls + bedrock under the lowest floor
    { x: 0, y: 0, w: WALL_L, h: VIEW_H },
    { x: WALL_R, y: 0, w: VIEW_W - WALL_R, h: VIEW_H },
    { x: 0, y: FLOOR_D, w: VIEW_W, h: VIEW_H - FLOOR_D },
  ];
  // slabs: merge each floor piece's solid span, splitting around hatches per level
  for (const level of ['A', 'B', 'C'] as const) {
    const y = level === 'A' ? FLOOR_A : level === 'B' ? FLOOR_B : FLOOR_C;
    let cursor = WALL_L;
    const holes = HATCHES.filter((h) => h.level === level).sort((a, b) => a.x0 - b.x0);
    for (const h of holes) {
      if (h.x0 > cursor) list.push({ x: cursor, y, w: h.x0 - cursor, h: SLAB_H });
      cursor = h.x1;
    }
    if (cursor < WALL_R) list.push({ x: cursor, y, w: WALL_R - cursor, h: SLAB_H });
  }
  return list;
})();

/** Grid occupancy (64x36 cells of 20 px) used by the procedural background painter. */
export function buildOccupancyGrid(): boolean[][] {
  const cols = VIEW_W / CELL;
  const rows = VIEW_H / CELL;
  const grid: boolean[][] = Array.from({ length: rows }, () => new Array<boolean>(cols).fill(false));
  for (const s of SOLIDS) {
    const c0 = Math.floor(s.x / CELL);
    const c1 = Math.ceil((s.x + s.w) / CELL);
    const r0 = Math.floor(s.y / CELL);
    const r1 = Math.ceil((s.y + s.h) / CELL);
    for (let r = Math.max(0, r0); r < Math.min(rows, r1); r += 1) {
      for (let c = Math.max(0, c0); c < Math.min(cols, c1); c += 1) grid[r]![c] = true;
    }
  }
  return grid;
}

// ---------------------------------------------------------------- exits, pickups, starts

export interface ExitSpec {
  id: string;
  /** Short label shown on the pipe's sign, e.g. `EXIT 1`. */
  label: string;
  /** Pipe centre x and the floor y it stands on. */
  x: number;
  y: number;
  level: Level;
  /** Floor room the pipe stands in. */
  room: string;
  /** Where the escaping car pops out on the summit road. */
  surfaceX: number;
  /** Trigger rect (slightly forgiving, inside the 64x80 pipe art). */
  rect: Rect;
}

/** Five classic green warp pipes; touching any one wins the round instantly. */
export const EXITS: readonly ExitSpec[] = [
  { id: 'pipe-c-left', label: 'EXIT 1', x: 150, y: FLOOR_C, level: 'C', room: 'C1', surfaceX: 396, rect: { x: 122, y: FLOOR_C - 68, w: 56, h: 68 } },
  { id: 'pipe-c-right', label: 'EXIT 2', x: 1180, y: FLOOR_C, level: 'C', room: 'C4', surfaceX: 1120, rect: { x: 1152, y: FLOOR_C - 68, w: 56, h: 68 } },
  { id: 'pipe-b-left', label: 'EXIT 3', x: 100, y: FLOOR_B, level: 'B', room: 'B1', surfaceX: 560, rect: { x: 72, y: FLOOR_B - 68, w: 56, h: 68 } },
  { id: 'pipe-b-right', label: 'EXIT 4', x: 1180, y: FLOOR_B, level: 'B', room: 'B4', surfaceX: 780, rect: { x: 1152, y: FLOOR_B - 68, w: 56, h: 68 } },
  { id: 'pipe-a-top', label: 'EXIT 5', x: 1180, y: FLOOR_A, level: 'A', room: 'A3', surfaceX: 1030, rect: { x: 1152, y: FLOOR_A - 68, w: 56, h: 68 } },
];

export interface PickupSpec {
  id: string;
  x: number;
  y: number;
  value: number;
  /** Room (or D) the pickup floats above. */
  platform: string;
  air: boolean;
}

/** Air pickups float 84 px above the floor (26 px above a resting car's roof): a hop is needed to grab them. */
export const AIR_PICKUP_LIFT = 84;
export const FLOOR_PICKUP_LIFT = 30;
export const PICKUP_HALF = 13;

/** 18 stationary shiitake: floor pickups everywhere plus 4 air pickups that need a hop. */
export const PICKUPS: readonly PickupSpec[] = [
  { id: 'p1', x: 140, y: FLOOR_D - 30, platform: 'D', air: false, value: PICKUP_POINTS },
  { id: 'p2', x: 560, y: FLOOR_D - AIR_PICKUP_LIFT, platform: 'D', air: true, value: PICKUP_POINTS },
  { id: 'p3', x: 900, y: FLOOR_D - 30, platform: 'D', air: false, value: PICKUP_POINTS },
  { id: 'p4', x: 235, y: FLOOR_C - 30, platform: 'C1', air: false, value: PICKUP_POINTS },
  { id: 'p5', x: 440, y: FLOOR_C - 30, platform: 'C2', air: false, value: PICKUP_POINTS },
  { id: 'p6', x: 520, y: FLOOR_C - AIR_PICKUP_LIFT, platform: 'C2', air: true, value: PICKUP_POINTS },
  { id: 'p7', x: 820, y: FLOOR_C - 30, platform: 'C3', air: false, value: PICKUP_POINTS },
  { id: 'p8', x: 1120, y: FLOOR_C - 30, platform: 'C4', air: false, value: PICKUP_POINTS },
  { id: 'p9', x: 330, y: FLOOR_B - 30, platform: 'B2', air: false, value: PICKUP_POINTS },
  { id: 'p10', x: 430, y: FLOOR_B - AIR_PICKUP_LIFT, platform: 'B2', air: true, value: PICKUP_POINTS },
  { id: 'p11', x: 500, y: FLOOR_B - 30, platform: 'B2', air: false, value: PICKUP_POINTS },
  { id: 'p12', x: 720, y: FLOOR_B - 30, platform: 'B3', air: false, value: PICKUP_POINTS },
  { id: 'p13', x: 140, y: FLOOR_A - 30, platform: 'A1', air: false, value: PICKUP_POINTS },
  { id: 'p14', x: 300, y: FLOOR_A - 30, platform: 'A1', air: false, value: PICKUP_POINTS },
  { id: 'p15', x: 220, y: FLOOR_A - AIR_PICKUP_LIFT, platform: 'A1', air: true, value: PICKUP_POINTS },
  { id: 'p16', x: 600, y: FLOOR_A - 30, platform: 'A2', air: false, value: PICKUP_POINTS },
  { id: 'p17', x: 950, y: FLOOR_A - 30, platform: 'A3', air: false, value: PICKUP_POINTS },
  { id: 'p18', x: 1080, y: FLOOR_A - 30, platform: 'A3', air: false, value: PICKUP_POINTS },
];

export const STARTS: Record<Side, { x: number; y: number; facing: Facing }> = {
  left: { x: 560, y: FLOOR_D - CAR.halfH, facing: 1 },
  right: { x: 720, y: FLOOR_D - CAR.halfH, facing: -1 },
};

/** Safe bounds for the car centre. */
export const CAR_BOUNDS = {
  minX: WALL_L + CAR.halfW,
  maxX: WALL_R - CAR.halfW,
  minY: ROCK_TOP_Y + CAR.halfH,
  maxY: FLOOR_D - CAR.halfH,
} as const;

// ---------------------------------------------------------------- turtle waypoint graph

export interface WaypointSpec {
  id: string;
  x: number;
  y: number;
}

export interface WaypointEdgeSpec {
  a: string;
  b: string;
  kind: 'drive' | 'hop';
  /** Directed edge (drop shafts) — only traversable from a to b. */
  oneWay?: boolean;
}

/** Waypoint centres (car centre coordinates) covering every tunnel room, hatch approach and hatch landing. */
export const WAYPOINTS: readonly WaypointSpec[] = [
  // level D (one long room)
  { id: 'd1', x: 80, y: FLOOR_D - CAR.halfH },
  { id: 'd2', x: 200, y: FLOOR_D - CAR.halfH },
  { id: 'd3', x: 330, y: FLOOR_D - CAR.halfH },
  { id: 'd4', x: 480, y: FLOOR_D - CAR.halfH },
  { id: 'd5', x: 620, y: FLOOR_D - CAR.halfH },
  { id: 'd6', x: 710, y: FLOOR_D - CAR.halfH },
  { id: 'd7', x: 860, y: FLOOR_D - CAR.halfH },
  { id: 'd7b', x: 955, y: FLOOR_D - CAR.halfH },
  { id: 'd8', x: 1050, y: FLOOR_D - CAR.halfH },
  { id: 'd9', x: 1160, y: FLOOR_D - CAR.halfH },
  { id: 'd10', x: 1210, y: FLOOR_D - CAR.halfH },
  // level C
  { id: 'c1', x: 90, y: FLOOR_C - CAR.halfH },
  { id: 'c2', x: 220, y: FLOOR_C - CAR.halfH },
  { id: 'c3', x: 430, y: FLOOR_C - CAR.halfH },
  { id: 'c4', x: 610, y: FLOOR_C - CAR.halfH },
  { id: 'c5', x: 810, y: FLOOR_C - CAR.halfH },
  { id: 'c6', x: 950, y: FLOOR_C - CAR.halfH },
  { id: 'c7', x: 1150, y: FLOOR_C - CAR.halfH },
  // level B
  { id: 'b1', x: 100, y: FLOOR_B - CAR.halfH },
  { id: 'b2', x: 320, y: FLOOR_B - CAR.halfH },
  { id: 'b3', x: 450, y: FLOOR_B - CAR.halfH },
  { id: 'b4', x: 700, y: FLOOR_B - CAR.halfH },
  { id: 'b5', x: 820, y: FLOOR_B - CAR.halfH },
  { id: 'b6', x: 860, y: FLOOR_B - CAR.halfH },
  { id: 'b7', x: 1060, y: FLOOR_B - CAR.halfH },
  { id: 'b8', x: 1150, y: FLOOR_B - CAR.halfH },
  // level A
  { id: 'a1', x: 150, y: FLOOR_A - CAR.halfH },
  { id: 'a2', x: 300, y: FLOOR_A - CAR.halfH },
  { id: 'a3', x: 560, y: FLOOR_A - CAR.halfH },
  { id: 'a4', x: 680, y: FLOOR_A - CAR.halfH },
  { id: 'a5', x: 920, y: FLOOR_A - CAR.halfH },
  { id: 'a6', x: 1060, y: FLOOR_A - CAR.halfH },
  { id: 'a7', x: 1150, y: FLOOR_A - CAR.halfH },
];

export const WAYPOINT_EDGES: readonly WaypointEdgeSpec[] = [
  // D floor run
  { a: 'd1', b: 'd2', kind: 'drive' },
  { a: 'd2', b: 'd3', kind: 'drive' },
  { a: 'd3', b: 'd4', kind: 'drive' },
  { a: 'd4', b: 'd5', kind: 'drive' },
  { a: 'd5', b: 'd6', kind: 'drive' },
  { a: 'd6', b: 'd7', kind: 'drive' },
  { a: 'd7', b: 'd7b', kind: 'drive' },
  { a: 'd7b', b: 'd8', kind: 'drive' },
  { a: 'd8', b: 'd9', kind: 'drive' },
  { a: 'd9', b: 'd10', kind: 'drive' },
  // hatch HC_L [280,380]: D <-> C1 / C2
  { a: 'd3', b: 'c2', kind: 'hop' },
  { a: 'd3', b: 'c3', kind: 'hop' },
  // hatch HC_M [660,760]: D <-> C2 / C3
  { a: 'd6', b: 'c4', kind: 'hop' },
  { a: 'd6', b: 'c5', kind: 'hop' },
  // hatch HC_R [1000,1100]: D <-> C3 / C4
  { a: 'd8', b: 'c6', kind: 'hop' },
  { a: 'd8', b: 'c7', kind: 'hop' },
  // C room runs
  { a: 'c1', b: 'c2', kind: 'drive' },
  { a: 'c3', b: 'c4', kind: 'drive' },
  { a: 'c5', b: 'c6', kind: 'drive' },
  // hatch HB_L [160,260]: C1 <-> B1 / B2
  { a: 'c2', b: 'b1', kind: 'hop' },
  { a: 'c2', b: 'b2', kind: 'hop' },
  // hatch HB_M [560,660]: C2 <-> B2 / B3
  { a: 'c4', b: 'b3', kind: 'hop' },
  { a: 'c4', b: 'b4', kind: 'hop' },
  // hatch HB_R [900,1000]: C3 <-> B3 / B4
  { a: 'c6', b: 'b6', kind: 'hop' },
  { a: 'c6', b: 'b7', kind: 'hop' },
  // B room runs
  { a: 'b2', b: 'b3', kind: 'drive' },
  { a: 'b4', b: 'b5', kind: 'drive' },
  { a: 'b5', b: 'b6', kind: 'drive' },
  { a: 'b7', b: 'b8', kind: 'drive' },
  // hatch HA1 [380,480]: B2 <-> A1 / A2
  { a: 'b3', b: 'a2', kind: 'hop' },
  { a: 'b3', b: 'a3', kind: 'hop' },
  // hatch HA2 [760,860]: B3 <-> A2 / A3
  { a: 'b5', b: 'a4', kind: 'hop' },
  { a: 'b5', b: 'a5', kind: 'hop' },
  // A room runs
  { a: 'a1', b: 'a2', kind: 'drive' },
  { a: 'a3', b: 'a4', kind: 'drive' },
  { a: 'a5', b: 'a6', kind: 'drive' },
  { a: 'a6', b: 'a7', kind: 'drive' },
];

export interface WaypointStep {
  to: string;
  kind: 'drive' | 'hop';
}

export function buildWaypointGraph(): Map<string, WaypointStep[]> {
  const graph = new Map<string, WaypointStep[]>();
  for (const w of WAYPOINTS) graph.set(w.id, []);
  for (const e of WAYPOINT_EDGES) {
    graph.get(e.a)?.push({ to: e.b, kind: e.kind });
    if (!e.oneWay) graph.get(e.b)?.push({ to: e.a, kind: e.kind });
  }
  return graph;
}

export function getWaypoint(id: string): WaypointSpec | undefined {
  return WAYPOINTS.find((w) => w.id === id);
}

export function nearestWaypointId(x: number, y: number): string {
  let best = WAYPOINTS[0]!;
  let bestD = Infinity;
  for (const w of WAYPOINTS) {
    const d = (w.x - x) ** 2 + (w.y - y) ** 2;
    if (d < bestD) {
      bestD = d;
      best = w;
    }
  }
  return best.id;
}

/** Car-centre x range of the tunnel room at height `y` that contains `x` (for the turtles' final approach). */
export function roomBoundsAt(x: number, y: number): { x0: number; x1: number } | null {
  for (const f of FLOORS) {
    if (f.y !== y + CAR.halfH) continue;
    if (x < f.x0 + CAR.halfW - 0.01 || x > f.x1 - CAR.halfW + 0.01) continue;
    return { x0: f.x0 + CAR.halfW, x1: f.x1 - CAR.halfW };
  }
  return null;
}

/** Moves `cur` toward `target` by at most `maxStep` (never overshoots). */
export function stepToward(cur: number, target: number, maxStep: number): number {
  if (Math.abs(target - cur) <= maxStep) return target;
  return cur + Math.sign(target - cur) * maxStep;
}

/** BFS shortest path on the turtle waypoint graph; returns node ids from `from` to `to` (inclusive) or null. */
export function shortestWaypointPath(graph: Map<string, WaypointStep[]>, from: string, to: string): string[] | null {
  if (from === to) return [from];
  const prev = new Map<string, string>();
  const queue: string[] = [from];
  const seen = new Set<string>([from]);
  while (queue.length > 0) {
    const cur = queue.shift()!;
    for (const step of graph.get(cur) ?? []) {
      if (seen.has(step.to)) continue;
      seen.add(step.to);
      prev.set(step.to, cur);
      if (step.to === to) {
        const path = [to];
        let n = to;
        while (n !== from) {
          n = prev.get(n)!;
          path.push(n);
        }
        return path.reverse();
      }
      queue.push(step.to);
    }
  }
  return null;
}

export interface TurtleStart {
  id: string;
  name: string;
  color: number;
  node: string;
  x: number;
  y: number;
}

/** Three evil turtle karts, all away from the start chamber (x 560/720 on level D). */
export const TURTLE_STARTS: readonly TurtleStart[] = [
  { id: 't1', name: 'SPIKE', color: 0xe23b3b, node: 'd1', x: 80, y: FLOOR_D - CAR.halfH },
  { id: 't2', name: 'SHELLBY', color: 0x8a52d9, node: 'd10', x: 1210, y: FLOOR_D - CAR.halfH },
  { id: 't3', name: 'SNAP', color: 0x2e9e5e, node: 'b4', x: 700, y: FLOOR_B - CAR.halfH },
];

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

// ---------------------------------------------------------------- pure car physics

export interface CarState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  grounded: boolean;
  facing: Facing;
  coyoteMs: number;
  jumpBufferMs: number;
}

export interface CarInput {
  move: -1 | 0 | 1;
  /** True only on the frame the jump key went down (edge) — holding never auto-hops. */
  jump: boolean;
}

export interface CarStepInfo {
  jumped: boolean;
  landed: boolean;
  hitWall: boolean;
}

export function makeCarState(x: number, y: number, facing: Facing = 1): CarState {
  return { x, y, vx: 0, vy: 0, grounded: false, facing, coyoteMs: 0, jumpBufferMs: 0 };
}

const PHYSICS_SUBSTEP_MS = 8;

/**
 * Advances one car by `dtMs` using fixed <= 8 ms substeps (no tunnelling, deterministic).
 * Mutates `car` in place and returns what happened. Axis-separated AABB collision against `solids`.
 */
export function stepCar(car: CarState, dtMs: number, input: CarInput, solids: readonly Rect[] = SOLIDS): CarStepInfo {
  const info: CarStepInfo = { jumped: false, landed: false, hitWall: false };
  const total = Math.max(0, Math.min(dtMs, 100));
  if (total <= 0) return info;
  const steps = Math.max(1, Math.ceil(total / PHYSICS_SUBSTEP_MS));
  const dt = total / steps / 1000;
  if (input.jump) car.jumpBufferMs = CAR.jumpBufferMs;

  for (let i = 0; i < steps; i += 1) {
    // horizontal acceleration / friction
    const dir = input.move;
    if (dir !== 0) {
      car.facing = dir;
      const target = dir * CAR.maxSpeed;
      const opposing = car.vx * dir < 0;
      const rate = opposing ? CAR.brakeDecel : car.grounded ? CAR.accel : CAR.airAccel;
      car.vx = car.vx < target ? Math.min(target, car.vx + rate * dt) : Math.max(target, car.vx - rate * dt);
    } else {
      const drag = car.grounded ? CAR.friction : CAR.airDrag;
      car.vx = car.vx > 0 ? Math.max(0, car.vx - drag * dt) : Math.min(0, car.vx + drag * dt);
    }

    // jump (buffered + coyote) — only the press edge requested this substep
    if (car.jumpBufferMs > 0) {
      if (car.grounded || car.coyoteMs > 0) {
        car.vy = -CAR.jumpVel;
        car.grounded = false;
        car.coyoteMs = 0;
        car.jumpBufferMs = 0;
        info.jumped = true;
      } else if (i === 0) {
        car.jumpBufferMs = Math.max(0, car.jumpBufferMs - dt * 1000);
      }
    }

    // gravity
    car.vy = Math.min(CAR.maxFall, car.vy + CAR.gravity * dt);

    // X axis
    car.x += car.vx * dt;
    if (car.x < CAR_BOUNDS.minX) {
      car.x = CAR_BOUNDS.minX;
      car.vx = 0;
      info.hitWall = true;
    } else if (car.x > CAR_BOUNDS.maxX) {
      car.x = CAR_BOUNDS.maxX;
      car.vx = 0;
      info.hitWall = true;
    }
    for (const s of solids) {
      if (!aabbHit(car.x, car.y, s)) continue;
      if (car.vx > 0) car.x = s.x - CAR.halfW;
      else if (car.vx < 0) car.x = s.x + s.w + CAR.halfW;
      else car.x = car.x < s.x + s.w / 2 ? s.x - CAR.halfW : s.x + s.w + CAR.halfW;
      car.vx = 0;
      info.hitWall = true;
    }

    // Y axis
    const wasGrounded = car.grounded;
    car.grounded = false;
    car.y += car.vy * dt;
    for (const s of solids) {
      if (!aabbHit(car.x, car.y, s)) continue;
      if (car.vy >= 0) {
        car.y = s.y - CAR.halfH;
        car.vy = 0;
        car.grounded = true;
        if (!wasGrounded) info.landed = true;
      } else {
        car.y = s.y + s.h + CAR.halfH;
        car.vy = 0;
      }
    }

    if (car.grounded) car.coyoteMs = CAR.coyoteMs;
    else car.coyoteMs = Math.max(0, car.coyoteMs - dt * 1000);
  }
  return info;
}

function aabbHit(x: number, y: number, s: Rect): boolean {
  return x - CAR.halfW < s.x + s.w && x + CAR.halfW > s.x && y - CAR.halfH < s.y + s.h && y + CAR.halfH > s.y;
}

/** True when any part of the car box touches the rect. */
export function carTouchesRect(car: Pick<CarState, 'x' | 'y'>, rect: Rect): boolean {
  return rectsOverlap(carBox(car.x, car.y), rect);
}

/** True when a car of the given box overlaps a pickup (circle approximated by its 26x26 box). */
export function carTouchesPickup(car: Pick<CarState, 'x' | 'y'>, pickup: Pick<PickupSpec, 'x' | 'y'>): boolean {
  return rectsOverlap(carBox(car.x, car.y), {
    x: pickup.x - PICKUP_HALF,
    y: pickup.y - PICKUP_HALF,
    w: PICKUP_HALF * 2,
    h: PICKUP_HALF * 2,
  });
}

export function exitTouched(car: Pick<CarState, 'x' | 'y'>, exit: Pick<ExitSpec, 'rect'>): boolean {
  return carTouchesRect(car, exit.rect);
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

// ---------------------------------------------------------------- reachability planner (pure, used by tests)

export interface Platform {
  id: string;
  x0: number;
  x1: number;
  y: number;
  kind: 'floor';
  level: Level;
}

export const PLATFORMS: readonly Platform[] = FLOORS.map((f) => ({ id: f.id, x0: f.x0, x1: f.x1, y: f.y, kind: 'floor' as const, level: f.level }));

export function getPlatform(id: string): Platform | undefined {
  return PLATFORMS.find((p) => p.id === id);
}

export function platformGap(a: Pick<Platform, 'x0' | 'x1'>, b: Pick<Platform, 'x0' | 'x1'>): number {
  return Math.max(0, Math.max(a.x0, b.x0) - Math.min(a.x1, b.x1));
}

/**
 * Analytic hop check using the real car constants: `rise` is how much higher the target is (px,
 * positive = up), `gap` the horizontal gap between the two platform spans and `capRise` the highest
 * rise the ceiling above the jump allows (Infinity when jumping up through an open hatch).
 * A 10% safety margin is kept on speed and 2*CAR.halfW + 10 px of body travel is required.
 */
export function hopFeasible(rise: number, gap: number, capRise: number = Infinity): boolean {
  if (rise > MAX_JUMP_RISE_PX || rise > capRise) return false;
  const needed = gap + 2 * CAR.halfW + 10;
  const g = CAR.gravity;
  const v = CAR.jumpVel;
  if (rise > 0) {
    const disc = v * v - 2 * g * rise;
    if (disc <= 0) return false;
    const window = (2 * Math.sqrt(disc)) / g;
    return needed <= CAR.maxSpeed * window * 0.9;
  }
  // same level or lower: airtime is capped by the ceiling if the jump cannot reach its natural apex
  const apex = (v * v) / (2 * g);
  if (apex <= capRise) {
    const t = (v + Math.sqrt(v * v - 2 * g * rise)) / g;
    return needed <= CAR.maxSpeed * t * 0.9;
  }
  const c = capRise;
  const disc = Math.max(0, v * v - 2 * g * c);
  const tUp = (v - Math.sqrt(disc)) / g;
  const tDown = Math.sqrt((2 * Math.max(0, c - rise)) / g);
  return needed <= CAR.maxSpeed * (tUp + tDown) * 0.9;
}

/** Ceiling-capped hop rise inside a tunnel on the given level (clear height minus car height). */
export function corridorCapRise(level: Level): number {
  const clear = level === 'A' ? 120 : 104;
  return clear - CAR.height;
}

/** Platform a car lands on when it drives off `side` of `from` and falls (highest overlapping top below). */
export function dropLandingPlatform(from: Platform, side: 'left' | 'right'): string | null {
  const edge = side === 'left' ? from.x0 : from.x1;
  const cx = side === 'left' ? edge - 30 : edge + 30;
  if (cx < CAR_BOUNDS.minX || cx > CAR_BOUNDS.maxX) return null;
  let best: Platform | null = null;
  for (const p of PLATFORMS) {
    if (p === from || p.y <= from.y + 1) continue;
    // require at least 6 px of the car's 52 px body over the platform
    if (cx + CAR.halfW >= p.x0 + 6 && cx - CAR.halfW <= p.x1 - 6) {
      if (!best || p.y < best.y) best = p;
    }
  }
  return best ? best.id : null;
}

/**
 * True when a car on `lower` can jump up through a hatch in the upper slab and land in `upper`:
 * the hatch must touch one of `upper`'s edges and its 100 px column must sit over `lower`'s floor
 * (car centre window [h0+26, h1-26] inside `lower`). The rise is LEVEL_RISE with full apex headroom.
 */
export function hatchClimb(lower: Platform, upper: Platform): boolean {
  if (upper.y >= lower.y) return false;
  if (lower.y - upper.y !== LEVEL_RISE) return false;
  for (const h of HATCHES) {
    if (h.y !== upper.y) continue;
    const touchesEdge = h.x0 === upper.x1 || h.x1 === upper.x0;
    if (!touchesEdge) continue;
    const colStart = h.x0 + CAR.halfW;
    const colEnd = h.x1 - CAR.halfW;
    if (colEnd - colStart < CAR.halfW) continue; // standing window must be at least one car half wide
    if (colStart < lower.x0 - 0.01 || colEnd > lower.x1 + 0.01) continue;
    if (hopFeasible(lower.y - upper.y, 0)) return true;
  }
  return false;
}

/**
 * Directed platform graph: up through hatches touching the upper room (`hatchClimb`), drops off
 * either edge, and same-level hops when the tunnel ceiling allows them (it never does for the 100 px
 * hatches, which `hopFeasible(0, 100, corridorCapRise(level))` rejects).
 */
export function buildPlatformGraph(): Map<string, Set<string>> {
  const adj = new Map<string, Set<string>>();
  for (const p of PLATFORMS) adj.set(p.id, new Set());
  for (const p of PLATFORMS) {
    for (const side of ['left', 'right'] as const) {
      const t = dropLandingPlatform(p, side);
      if (t) adj.get(p.id)!.add(t);
    }
    for (const q of PLATFORMS) {
      if (p === q) continue;
      if (q.y < p.y && hatchClimb(p, q)) adj.get(p.id)!.add(q.id);
      if (q.y === p.y && hopFeasible(0, platformGap(p, q), corridorCapRise(p.level))) adj.get(p.id)!.add(q.id);
    }
  }
  return adj;
}

export function reachablePlatforms(startId: string, adj: Map<string, Set<string>> = buildPlatformGraph()): Set<string> {
  const seen = new Set<string>([startId]);
  const queue = [startId];
  while (queue.length > 0) {
    const cur = queue.shift()!;
    for (const next of adj.get(cur) ?? []) {
      if (seen.has(next)) continue;
      seen.add(next);
      queue.push(next);
    }
  }
  return seen;
}

/** Human-readable maze problems; empty array means the fixed maze is valid. */
export function validateMaze(): string[] {
  const issues: string[] = [];
  const graph = buildPlatformGraph();
  const fromStart = reachablePlatforms('D', graph);

  if (EXITS.length < 3) issues.push(`expected at least 3 exits, got ${EXITS.length}`);
  if (PICKUPS.length < 12 || PICKUPS.length > 18) issues.push(`expected 12..18 pickups, got ${PICKUPS.length}`);

  for (const p of PLATFORMS) {
    if (!fromStart.has(p.id)) issues.push(`platform ${p.id} is not reachable from the start floor D`);
  }

  // hatches: 100 px wide, inside the rock frame, non-overlapping per level
  for (const level of ['A', 'B', 'C'] as const) {
    const y = level === 'A' ? FLOOR_A : level === 'B' ? FLOOR_B : FLOOR_C;
    const holes = HATCHES.filter((h) => h.level === level).sort((a, b) => a.x0 - b.x0);
    let prevEnd = WALL_L;
    for (const h of holes) {
      if (h.x1 - h.x0 !== HATCH_W) issues.push(`hatch ${h.id} is not ${HATCH_W} px wide`);
      if (h.x0 < prevEnd) issues.push(`hatch ${h.id} overlaps the previous hatch or leaves the rock frame`);
      if (h.x0 % CELL !== 0 || (h.x1) % CELL !== 0) issues.push(`hatch ${h.id} is off the ${CELL} px grid`);
      if (h.y !== y) issues.push(`hatch ${h.id} is not on its level slab`);
      prevEnd = h.x1;
    }
    if (prevEnd > WALL_R) issues.push(`level ${level} hatches leave the rock frame`);
  }
  for (const f of FLOORS) {
    const leftHatch = HATCHES.some((h) => h.y === f.y && h.x1 === f.x0);
    const rightHatch = HATCHES.some((h) => h.y === f.y && h.x0 === f.x1);
    if (f.x0 !== WALL_L && !leftHatch) issues.push(`room ${f.id} left edge is not a hatch`);
    if (f.x1 !== WALL_R && !rightHatch) issues.push(`room ${f.id} right edge is not a hatch`);
    if (f.x1 - f.x0 < 100) issues.push(`room ${f.id} is narrower than a car standing window`);
    if (f.x0 % CELL !== 0 || f.x1 % CELL !== 0 || f.y % CELL !== 0) issues.push(`room ${f.id} is off the ${CELL} px grid`);
    for (const h of HATCHES) if (h.y === f.y && h.x0 < f.x1 && h.x1 > f.x0) issues.push(`room ${f.id} overlaps hatch ${h.id}`);
  }

  // exits: inside the underground box, resting on their room, reachable, not overlapping each other or a hatch
  for (let i = 0; i < EXITS.length; i += 1) {
    const e = EXITS[i]!;
    const r = e.rect;
    if (r.x < WALL_L || r.x + r.w > WALL_R || r.y < ROCK_TOP_Y || r.y + r.h !== e.y) {
      issues.push(`exit ${e.id} rect is out of bounds or not resting on its floor`);
    }
    const room = getPlatform(e.room);
    const under = !!room && room.y === e.y && room.x0 <= r.x && room.x1 >= r.x + r.w;
    if (!under || !room || !fromStart.has(room.id)) issues.push(`exit ${e.id} does not stand on a reachable room`);
    if (e.surfaceX < 100 || e.surfaceX > VIEW_W - 100) issues.push(`exit ${e.id} surface position out of range`);
    for (const h of HATCHES) if (h.y === e.y && rectsOverlap(r, { x: h.x0, y: h.y, w: h.x1 - h.x0, h: 40 })) issues.push(`exit ${e.id} overlaps hatch ${h.id}`);
    for (let j = i + 1; j < EXITS.length; j += 1) {
      if (rectsOverlap(r, EXITS[j]!.rect)) issues.push(`exits ${e.id} and ${EXITS[j]!.id} overlap`);
    }
  }

  // pickups: supported by a reachable room at the documented lift, clear of exit trigger rects
  const ids = new Set<string>();
  for (const p of PICKUPS) {
    if (ids.has(p.id)) issues.push(`duplicate pickup id ${p.id}`);
    ids.add(p.id);
    const plat = getPlatform(p.platform);
    if (!plat) {
      issues.push(`pickup ${p.id} references unknown platform ${p.platform}`);
      continue;
    }
    if (!fromStart.has(plat.id)) issues.push(`pickup ${p.id} sits on unreachable platform ${p.platform}`);
    const lift = plat.y - p.y;
    if (lift !== (p.air ? AIR_PICKUP_LIFT : FLOOR_PICKUP_LIFT)) issues.push(`pickup ${p.id} is ${lift}px above ${p.platform}`);
    if (p.x < plat.x0 + 10 || p.x > plat.x1 - 10) issues.push(`pickup ${p.id} is not over its platform`);
    if (p.x < WALL_L + PICKUP_HALF || p.x > WALL_R - PICKUP_HALF) issues.push(`pickup ${p.id} is out of bounds`);
    // air pickups must be reachable under the tunnel ceiling: rise needed (26 px) within the capped hop
    if (p.air && corridorCapRise(plat.level) < 34) issues.push(`air pickup ${p.id} cannot be reached under the ceiling`);
    // a car collecting the pickup must not also touch an exit pipe
    const collectBox = carBox(p.x, p.y + (p.air ? 0 : FLOOR_PICKUP_LIFT - CAR.halfH));
    for (const e of EXITS) {
      if (rectsOverlap(collectBox, e.rect)) issues.push(`pickup ${p.id} overlaps exit ${e.id}`);
    }
  }

  // starts: inside the start chamber, on the D floor, clear of solids and exits
  for (const side of SIDES) {
    const s = STARTS[side];
    if (s.x < 440 || s.x > 840) issues.push(`start ${side} is outside the start chamber`);
    if (s.y + CAR.halfH !== FLOOR_D) issues.push(`start ${side} is not standing on the D floor`);
    if (SOLIDS.some((r) => rectsOverlap(carBox(s.x, s.y), r))) issues.push(`start ${side} overlaps a solid`);
    if (EXITS.some((e) => exitTouched(s, e))) issues.push(`start ${side} already touches an exit`);
  }
  if (STARTS.left.x >= STARTS.right.x) issues.push('P1 must start left of P2');

  // solids inside the view
  for (const s of SOLIDS) {
    if (s.x < 0 || s.y < 0 || s.x + s.w > VIEW_W || s.y + s.h > VIEW_H) issues.push('solid outside view bounds');
  }

  // waypoint graph: unique ids, every node free and inside bounds, connected, edges plausible
  const wIds = new Set<string>();
  for (const w of WAYPOINTS) {
    if (wIds.has(w.id)) issues.push(`duplicate waypoint ${w.id}`);
    wIds.add(w.id);
    if (w.x < CAR_BOUNDS.minX || w.x > CAR_BOUNDS.maxX || w.y < CAR_BOUNDS.minY || w.y > CAR_BOUNDS.maxY) {
      issues.push(`waypoint ${w.id} is out of bounds`);
    }
    if (SOLIDS.some((r) => rectsOverlap(carBox(w.x, w.y), r))) issues.push(`waypoint ${w.id} overlaps a solid`);
  }
  for (const e of WAYPOINT_EDGES) {
    const a = WAYPOINTS.find((w) => w.id === e.a);
    const b = WAYPOINTS.find((w) => w.id === e.b);
    if (!a || !b || !wIds.has(e.a) || !wIds.has(e.b)) {
      issues.push(`waypoint edge ${e.a}->${e.b} references a missing node`);
      continue;
    }
    const dx = Math.abs(a.x - b.x);
    const dy = Math.abs(a.y - b.y);
    if (e.kind === 'drive' && dy > 0.5) issues.push(`drive edge ${e.a}-${e.b} is not level`);
    if (dx > 180) issues.push(`waypoint edge ${e.a}-${e.b} is too long for one hop (${dx}px)`);
    if (e.kind === 'hop' && Math.abs(dy - LEVEL_RISE) > 0.5) issues.push(`hop edge ${e.a}-${e.b} is not a ${LEVEL_RISE} px hatch hop (${dy}px)`);
  }
  const wg = buildWaypointGraph();
  const root = WAYPOINTS[0]!.id;
  for (const w of WAYPOINTS) {
    if (!shortestWaypointPath(wg, root, w.id)) issues.push(`waypoint ${w.id} is unreachable from ${root}`);
  }
  for (const t of TURTLE_STARTS) {
    const startWp = getWaypoint(t.node);
    if (!startWp) {
      issues.push(`turtle ${t.id} has unknown start node ${t.node}`);
      continue;
    }
    if (Math.hypot(startWp.x - t.x, startWp.y - t.y) > 1) issues.push(`turtle ${t.id} does not start on its node`);
    if (EXITS.some((e) => exitTouched(t, e))) issues.push(`turtle ${t.id} starts on an exit trigger`);
    // turtles start away from the start chamber on level D (other levels are fine: a hatch away)
    for (const side of SIDES) {
      const s = STARTS[side];
      if (Math.abs(t.y - s.y) < 5 && Math.abs(t.x - s.x) < 230) issues.push(`turtle ${t.id} starts too close to start ${side}`);
    }
  }
  return issues;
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
  const timeLeftMs =
    input.phase === 'intro' ? input.timeLimitMs : input.phase === 'race' ? Math.max(0, input.timeLeftMs) : 0;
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

export const SIDE_KEY_CODES: Record<Side, { left: string; right: string; jump: string }> = {
  left: { left: 'KeyA', right: 'KeyD', jump: 'KeyW' },
  right: { left: 'ArrowLeft', right: 'ArrowRight', jump: 'ArrowUp' },
};

/** Six physical codes; P/Esc and action keys are never mapped. */
export const GAMEPLAY_KEY_CODES: readonly string[] = [
  SIDE_KEY_CODES.left.left,
  SIDE_KEY_CODES.left.right,
  SIDE_KEY_CODES.left.jump,
  SIDE_KEY_CODES.right.left,
  SIDE_KEY_CODES.right.right,
  SIDE_KEY_CODES.right.jump,
];

export function sideAxis(held: { has(code: string): boolean }, side: Side): -1 | 0 | 1 {
  const keys = SIDE_KEY_CODES[side];
  const left = held.has(keys.left);
  const right = held.has(keys.right);
  if (left === right) return 0;
  return left ? -1 : 1;
}

/**
 * Intro-banner key reminder, one bright line per side. Plain ASCII wording (no thin arrow glyphs that
 * vanish at 12 px in the pixel font): `A / D` + `W` for P1, arrow keys + Up arrow for P2.
 */
export const INTRO_HINTS: Record<Side, string> = {
  left: 'P1   A / D  DRIVE  +  W  HOP',
  right: 'P2   ARROW KEYS  DRIVE  +  UP ARROW  HOP',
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
