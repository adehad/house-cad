import {
  CORES,
  CORE_PARTS,
  DEPTH,
  OPENINGS,
  ROOMS,
  WIDTH,
  placeInCore,
  roomAt,
  type OpeningKind,
} from "./plan.ts";
import { WHEELCHAIR, flatObstacles } from "./nav.ts";

export const TURNING_RADIUS = 0.75;
const CELL = 0.1;
const COLUMNS = Math.round(WIDTH / CELL);
const ROWS = Math.round(DEPTH / CELL);

export type Turning = { room: string; x: number; y: number; radius: number };

/** Distance from each grid cell to the nearest thing a wheelchair can hit. */
const CLEARANCE = ([0, 1] as const).map((flat) => {
  // Basins, desks and ledges with open space below do not stop a wheelchair.
  const solid = flatObstacles(flat).filter((b) => b.z < 0.65 && b.z + b.h > 0.05);
  const grid = new Float32Array(COLUMNS * ROWS);
  for (let j = 0; j < ROWS; j++)
    for (let i = 0; i < COLUMNS; i++) {
      const { x, y } = centre(j * COLUMNS + i);
      let gap = 9;
      for (const b of solid) {
        const dx = Math.max(b.x - x, 0, x - b.x - b.w);
        const dy = Math.max(b.y - y, 0, y - b.y - b.d);
        gap = Math.min(gap, Math.hypot(dx, dy));
      }
      grid[j * COLUMNS + i] = gap;
    }
  return grid;
});

function centre(cell: number) {
  return { x: ((cell % COLUMNS) + 0.5) * CELL, y: (Math.floor(cell / COLUMNS) + 0.5) * CELL };
}

/** Rooms of a flat a wheelchair can enter from a starting point without crossing the avoided rooms. */
export function reachable(flat: 0 | 1, x: number, y: number, avoid: string[] = []): Set<string> {
  const clearance = CLEARANCE[flat]!;
  const start = Math.floor(y / CELL) * COLUMNS + Math.floor(x / CELL);
  const seen = new Set([start]);
  const queue = [start];
  const rooms = new Set<string>();
  while (queue.length) {
    const cell = queue.pop()!;
    const p = centre(cell);
    rooms.add(roomAt(p.x, p.y)!.id);
    const column = cell % COLUMNS;
    const next = [cell - COLUMNS, cell + COLUMNS];
    if (column > 0) next.push(cell - 1);
    if (column < COLUMNS - 1) next.push(cell + 1);
    for (const n of next) {
      if (n < 0 || n >= clearance.length || seen.has(n) || clearance[n]! < WHEELCHAIR.radius) continue;
      const q = centre(n);
      if (avoid.includes(roomAt(q.x, q.y)!.id)) continue;
      seen.add(n);
      queue.push(n);
    }
  }
  return rooms;
}

/** The largest clear circle in each room of a flat. */
export function turningCircles(flat: 0 | 1): Turning[] {
  const best = new Map<string, Turning>();
  CLEARANCE[flat]!.forEach((radius, cell) => {
    const { x, y } = centre(cell);
    const room = roomAt(x, y)!.id;
    if (radius > (best.get(room)?.radius ?? 0)) best.set(room, { room, x, y, radius });
  });
  return [...best.values()];
}

export type View = { x: number; y: number; toX: number; toY: number };

const SWINGING = new Set<OpeningKind>(["door", "split", "fold"]);

/** Whether a point is within reach of an open door leaf, on either side of its wall. */
export const inDoorSwing = (x: number, y: number) =>
  OPENINGS.some((o) => {
    if (!SWINGING.has(o.kind)) return false;
    const [across, along] = o.axis === "x" ? [x - o.at, y] : [y - o.at, x];
    const reach = Math.min(o.b - o.a, 1.1) + 0.3;
    return Math.abs(across) < reach && along > o.a - 0.3 && along < o.b + 0.3;
  });

/** Where to stand in a room to see most of it: a far corner clear of doors, facing the middle. */
export function bestView(flat: 0 | 1, id: string): View {
  const core = CORES.find((c) => c.id === id);
  const rects = core ? [placeInCore(core, CORE_PARTS.lobby)] : ROOMS.find((r) => r.id === id)!.rects;
  const main = rects.reduce((a, b) => (b.w * b.d > a.w * a.d ? b : a));
  const view = { x: 0, y: 0, toX: main.x + main.w / 2, toY: main.y + main.d / 2 };
  let best = -Infinity;
  CLEARANCE[flat]!.forEach((radius, cell) => {
    const { x, y } = centre(cell);
    const edge = Math.min(x - main.x, main.x + main.w - x, y - main.y, main.y + main.d - y);
    if (radius < WHEELCHAIR.radius + 0.05 || edge < 0.4) return;
    const score = Math.hypot(x - view.toX, y - view.toY) - (inDoorSwing(x, y) ? 100 : 0);
    if (score > best) {
      best = score;
      view.x = x;
      view.y = y;
    }
  });
  return view;
}
