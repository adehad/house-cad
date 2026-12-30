import { floorAt, type Body, type Mover, type World } from "../nav.ts";
import type { Point, Track } from "./track.ts";

const CELL = 0.15;
/** People keep about this far from walls where there is room, m. */
const EASY = 0.6;
/** Ground searched beyond the two ends, m. */
const MARGIN = 9;

type Route = {
  points: Point[];
  /** Least distance from the middle of the body to anything solid on the way, m. */
  tightest: number;
};

/** The easiest way for a body between two places on one storey, by the floors and obstacles a walker meets. */
export function findRoute(world: World, body: Body, from: Mover, to: { x: number; y: number }): Route {
  const obstacles = world.obstacles.filter((b) => b.z < from.z + body.height + 1 && b.z + b.h > from.z - 1);
  const clearance = (x: number, y: number, z: number) => {
    let gap = EASY;
    for (const b of obstacles) {
      if (b.z >= z + body.height || b.z + b.h <= z + 0.1) continue;
      gap = Math.min(
        gap,
        Math.hypot(Math.max(b.x - x, 0, x - b.x - b.w), Math.max(b.y - y, 0, y - b.y - b.d)),
      );
    }
    return gap;
  };
  const low = { x: Math.min(from.x, to.x) - MARGIN, y: Math.min(from.y, to.y) - MARGIN };
  const columns = Math.ceil((Math.abs(from.x - to.x) + 2 * MARGIN) / CELL);
  const rows = Math.ceil((Math.abs(from.y - to.y) + 2 * MARGIN) / CELL);
  const cellAt = (x: number, y: number) =>
    Math.round((x - low.x) / CELL) + columns * Math.round((y - low.y) / CELL);
  const place = (cell: number) => ({
    x: low.x + (cell % columns) * CELL,
    y: low.y + Math.floor(cell / columns) * CELL,
  });

  type Seen = { cost: number; back: number; z: number; gap: number; done: boolean };
  const seen = new Map<number, Seen>();
  const [start, end] = [cellAt(from.x, from.y), cellAt(to.x, to.y)];
  seen.set(start, { cost: 0, back: -1, z: from.z, gap: EASY, done: false });
  const queue = new Queue();
  queue.add(start, 0);
  for (let cell = queue.take(); cell !== end; cell = queue.take()) {
    if (cell === undefined) throw new Error("There is no way through");
    const here = seen.get(cell)!;
    if (here.done) continue;
    here.done = true;
    const column = cell % columns;
    for (const [dx, dy] of STEPS) {
      const next = cell + dx + dy * columns;
      if (column + dx < 0 || column + dx >= columns || next < 0 || next >= rows * columns) continue;
      if (seen.get(next)?.done) continue;
      const { x, y } = place(next);
      const z = floorAt(world, body, x, y, here.z);
      if (z === undefined || Math.abs(z - here.z) > body.step) continue;
      const gap = clearance(x, y, z);
      if (gap < body.radius) continue;
      const cost = here.cost + Math.hypot(dx, dy) * (1 + (3 * (EASY - gap)) / EASY);
      if (cost >= (seen.get(next)?.cost ?? Infinity)) continue;
      seen.set(next, { cost, back: cell, z, gap, done: false });
      const left = place(end);
      queue.add(next, cost + Math.hypot(x - left.x, y - left.y) / CELL);
    }
  }

  const cells: number[] = [];
  for (let cell = end; cell !== -1; cell = seen.get(cell)!.back) cells.unshift(cell);
  const path = cells.map((c) => ({ ...place(c), ...seen.get(c)! }));
  // Straight lines replace the steps of the grid where they are no tighter.
  const corners = [0];
  for (let i = 0; i < path.length - 1;) {
    let far = i + 1;
    let least = Math.min(path[i]!.gap, path[i + 1]!.gap);
    for (let j = i + 2; j < path.length; j++) {
      least = Math.min(least, path[j]!.gap);
      const [a, b] = [path[i]!, path[j]!];
      const steps = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 0.1);
      const clear = Array.from({ length: steps }, (_, k) => k / steps).every((t) => {
        const [x, y, z] = [a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t];
        const floor = floorAt(world, body, x, y, z);
        return floor !== undefined && Math.abs(floor - z) < 0.04 && clearance(x, y, z) >= least - 0.02;
      });
      if (clear) far = j;
    }
    corners.push(far);
    i = far;
  }
  return {
    points: corners.map((i): Point => [path[i]!.x, path[i]!.y, path[i]!.z]),
    tightest: Math.min(...path.map((p) => p.gap)),
  };
}

const STEPS = [-1, 0, 1]
  .flatMap((dx) => [-1, 0, 1].map((dy) => [dx, dy] as const))
  .filter(([x, y]) => x || y);

/** Gives back the cell with the least cost first. */
class Queue {
  private readonly heap: [cost: number, cell: number][] = [];

  add(cell: number, cost: number) {
    const { heap } = this;
    let i = heap.push([cost, cell]) - 1;
    while (i > 0) {
      const above = (i - 1) >> 1;
      if (heap[above]![0] <= heap[i]![0]) break;
      [heap[above], heap[i]] = [heap[i]!, heap[above]!];
      i = above;
    }
  }

  take(): number | undefined {
    const { heap } = this;
    const first = heap[0];
    const last = heap.pop();
    if (!first || !last) return undefined;
    if (heap.length) {
      heap[0] = last;
      for (let i = 0; ;) {
        let least = i;
        for (const below of [2 * i + 1, 2 * i + 2])
          if (below < heap.length && heap[below]![0] < heap[least]![0]) least = below;
        if (least === i) break;
        [heap[least], heap[i]] = [heap[i]!, heap[least]!];
        i = least;
      }
    }
    return first[1];
  }
}

export const lengthOf = (points: Point[]) =>
  points.reduce((sum, p, i) => sum + (i ? Math.hypot(...p.map((v, k) => v - points[i - 1]![k]!)) : 0), 0);

/** Distance ahead that someone looks while moving, m. */
const GAZE = 1.8;
/** Time over which turns are smoothed, s. */
const EASE = 0.9;

/** Time at the end of a route to look round, s. */
const HOLD = 3.5;
/** The hold for a route into a lift, which fades out just inside the door. */
export const INTO_LIFT = -0.5;

/** Someone's view as they go along a route at an even speed, turning to a place as they arrive. */
export function trackAlong(points: Point[], eye: number, speed: number, looksAt: Point, hold = HOLD): Track {
  const lengths = points.map((_, i) => lengthOf(points.slice(0, i + 1)));
  const total = lengths.at(-1)!;
  const last = points.at(-1)!;
  const turn = Math.atan2(-(looksAt[0] - last[0]), -(looksAt[1] - last[1]));
  const at = (far: number): Point => {
    if (far <= 0) return points[0]!;
    if (far >= total) {
      const over = far - total;
      return [last[0] - Math.sin(turn) * over, last[1] - Math.cos(turn) * over, last[2]];
    }
    const next = lengths.findIndex((l) => l >= far);
    const t = (far - lengths[next - 1]!) / (lengths[next]! - lengths[next - 1]!);
    return points[next]!.map(
      (v, k) => points[next - 1]![k]! + (v - points[next - 1]![k]!) * t,
    ) as unknown as Point;
  };
  /** The mean place over a short time, which rounds off corners. */
  const eased = (far: number, furthest: number): Point => {
    const spots = [-2, -1, 0, 1, 2].map((k) => at(Math.min(furthest, far + (k / 4) * EASE * speed)));
    return [0, 1, 2].map((k) => spots.reduce((sum, s) => sum + s[k]! / spots.length, 0)) as unknown as Point;
  };
  return {
    seconds: total / speed + hold,
    sample(time) {
      const far = Math.max(0, time) * speed;
      const [x, y, z] = eased(far, total);
      const ahead = eased(far + GAZE, Infinity);
      return {
        at: [x, y, z + eye],
        yaw: Math.atan2(x - ahead[0], y - ahead[1]),
        pitch: -0.08,
        clear: 0,
        air: 0,
      };
    },
  };
}
