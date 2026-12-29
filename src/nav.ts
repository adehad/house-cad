import {
  CAR_BAY,
  CEILING,
  CORES,
  CORE_PARTS,
  DEPTH,
  EDGE_LEVEL,
  FLATS,
  OUTER_WALL,
  PERGOLA,
  PILLAR,
  PILLAR_X,
  PILLAR_Y,
  RAMPS,
  ROOF,
  STOREY,
  WIDTH,
  contains,
  groundLevel,
  placeInCore,
  type Core,
  type Ramp,
  type Rect,
  type Side,
} from "./plan.ts";
import { FURNITURE } from "./furniture.ts";
import { WALLS, solidParts, type Box } from "./walls.ts";

export type LevelId = "ground" | "flat1" | "flat2" | "roof";
export const LEVELS: { id: LevelId; name: string; z: number }[] = [
  { id: "ground", name: "Ground", z: EDGE_LEVEL },
  { id: "flat1", name: "Flat 1", z: FLATS[0] },
  { id: "flat2", name: "Flat 2", z: FLATS[1] },
  { id: "roof", name: "Roof", z: ROOF },
];

export const PARAPET = 1.1;
export const EDGE_PLANTING = 0.7;

type Surface = { rect: Rect; height: (x: number, y: number) => number; stairs?: boolean };

export type Mover = { x: number; y: number; z: number };
export type Body = { radius: number; height: number; step: number; stairs: boolean };

export const WALKER: Body = { radius: 0.24, height: 1.7, step: 0.36, stairs: true };
export const WHEELCHAIR: Body = { radius: 0.35, height: 1.3, step: 0.05, stairs: false };

/** Splits an area around holes. */
export function subtract(area: Rect, holes: Rect[]): Rect[] {
  let parts = [area];
  for (const h of holes)
    parts = parts.flatMap((r) => {
      const x0 = Math.max(r.x, h.x);
      const x1 = Math.min(r.x + r.w, h.x + h.w);
      const y0 = Math.max(r.y, h.y);
      const y1 = Math.min(r.y + r.d, h.y + h.d);
      if (x1 <= x0 || y1 <= y0) return [r];
      return [
        { x: r.x, y: r.y, w: r.w, d: y0 - r.y },
        { x: r.x, y: y1, w: r.w, d: r.y + r.d - y1 },
        { x: r.x, y: y0, w: x0 - r.x, d: y1 - y0 },
        { x: x1, y: y0, w: r.x + r.w - x1, d: y1 - y0 },
      ].filter((p) => p.w > 1e-6 && p.d > 1e-6);
    });
  return parts;
}

const STAIR_WELL: Rect = { x: 0, y: 15.7, w: 2.4, d: 3.5 };

/** Openings in every slab above the ground. */
export const SLAB_HOLES: Rect[] = [
  PERGOLA,
  ...CORES.flatMap((c) => [placeInCore(c, STAIR_WELL), placeInCore(c, CORE_PARTS.lift)]),
];

export const rampHeight = (r: Ramp, x: number, y: number) =>
  EDGE_LEVEL *
  { A: (x - r.x) / r.w, B: (y - r.y) / r.d, C: 1 - (x - r.x) / r.w, D: 1 - (y - r.y) / r.d }[r.side];

/** Walls around a core where no flat walls exist, on the ground and on the roof. */
export function coreWalls(core: Core, height: number): Box[] {
  const t = OUTER_WALL;
  const doorA = 3.4;
  const doorB = 4.45;
  const head = 2.2;
  const parts: Box[] = [
    { x: -t, y: 14.2, z: 0, w: t, d: 5 + t, h: height },
    { x: 0, y: DEPTH, z: 0, w: 4.8, d: t, h: height },
    { x: 4.65, y: 14.35, z: 0, w: 0.15, d: 4.85, h: height },
    { x: 0, y: 14.2, z: 0, w: doorA, d: 0.15, h: height },
    { x: doorB, y: 14.2, z: 0, w: 4.8 - doorB, d: 0.15, h: height },
    { x: doorA, y: 14.2, z: head, w: doorB - doorA, d: 0.15, h: height - head },
  ];
  return parts.map((b) => ({ ...b, ...placeInCore(core, b) }));
}

/** Lift shaft and the wall between flights, for one storey. */
export function coreInner(core: Core, height: number): Box[] {
  const { lift } = CORE_PARTS;
  const parts: Box[] = [
    { x: 1.17, y: 15.7, z: 0, w: 0.06, d: 2.3, h: height },
    { x: 2.4, y: 15.7, z: 0, w: 0.15, d: 3.5, h: height },
    { x: 2.55, y: lift.y + lift.d, z: 0, w: 2.25, d: 0.12, h: height },
    { x: 2.55, y: 15.7, z: 0, w: 0.5, d: 0.1, h: height },
    { x: 4.25, y: 15.7, z: 0, w: 0.55, d: 0.1, h: height },
    { x: 3.05, y: 15.7, z: 2.1, w: 1.2, d: 0.1, h: height - 2.1 },
  ];
  return parts.map((b) => ({ ...b, ...placeInCore(core, b) }));
}

/** Walls, pillars and furniture of one flat, with heights from its floor. */
export function flatObstacles(): Box[] {
  return [
    ...WALLS.flatMap((w) => solidParts(w, CEILING)),
    ...pillars(CEILING),
    ...FURNITURE,
    ...CORES.flatMap((c) => coreInner(c, CEILING)),
  ];
}

export function pillars(height: number): Box[] {
  return PILLAR_X.flatMap((x) =>
    PILLAR_Y.map((y) => ({ x: x - PILLAR / 2, y: y - PILLAR / 2, z: 0, w: PILLAR, d: PILLAR, h: height })),
  );
}

const cutRange = (a: number, b: number, cuts: [number, number][]) => {
  let parts: [number, number][] = [[a, b]];
  for (const [c, d] of cuts)
    parts = parts.flatMap(([p, q]): [number, number][] =>
      d <= p || c >= q
        ? [[p, q]]
        : (
            [
              [p, c],
              [d, q],
            ] as [number, number][]
          ).filter(([m, n]) => n - m > 0.3),
    );
  return parts;
};

/** Planting beds along the open edges of the ground floor, clear of ramps. */
export function edgePlanting(road: Side): Rect[] {
  const gap = 0.25;
  const p = EDGE_PLANTING;
  const cuts = (side: Side) =>
    RAMPS[road]
      .filter((r) => r.side === side)
      .map((r): [number, number] =>
        side === "B" || side === "D" ? [r.x - gap, r.x + r.w + gap] : [r.y - gap, r.y + r.d + gap],
      );
  return [
    ...cutRange(0, 14, cuts("A")).map(([a, b]) => ({ x: 0, y: a, w: p, d: b - a })),
    ...cutRange(p, 8.8, cuts("B")).map(([a, b]) => ({ x: a, y: 0, w: b - a, d: p })),
    ...cutRange(5.2, DEPTH, cuts("C")).map(([a, b]) => ({ x: WIDTH - p, y: a, w: p, d: b - a })),
    ...cutRange(5, WIDTH - p, cuts("D")).map(([a, b]) => ({ x: a, y: DEPTH - p, w: b - a, d: p })),
  ];
}

export const BIKE_BAYS: Rect[] = [0, 1, 2, 3, 4].map((i) => ({ x: 1.1, y: 5.6 + i * 1.2, w: 2, d: 0.7 }));

export type World = {
  surfaces: Surface[];
  obstacles: Box[];
};

export function buildWorld(road: Side): World {
  const whole: Rect = { x: 0, y: 0, w: WIDTH, d: DEPTH };
  const flat = (rect: Rect, z: number): Surface => ({ rect, height: () => z });
  const surfaces: Surface[] = [
    { rect: { x: -60, y: -60, w: 140, d: 140 }, height: () => 0 },
    { rect: whole, height: groundLevel },
    ...RAMPS[road].map((r) => ({ rect: r, height: (x: number, y: number) => rampHeight(r, x, y) })),
  ];
  for (const z of [...FLATS, ROOF]) {
    for (const r of subtract(whole, SLAB_HOLES)) surfaces.push(flat(r, z));
    for (const core of CORES) surfaces.push(flat(placeInCore(core, CORE_PARTS.lift), z));
  }
  for (const core of CORES)
    for (const top of [...FLATS, ROOF]) {
      const base = top - STOREY;
      const { flightUp, flightBack, halfLanding } = CORE_PARTS;
      const along = (y: number) => ((core.turned ? DEPTH - y : y) - flightUp.y) / flightUp.d;
      surfaces.push(
        {
          rect: placeInCore(core, flightUp),
          height: (_x, y) => base + (STOREY / 2) * along(y),
          stairs: true,
        },
        { rect: placeInCore(core, halfLanding), height: () => base + STOREY / 2, stairs: true },
        {
          rect: placeInCore(core, flightBack),
          height: (_x, y) => top - (STOREY / 2) * along(y),
          stairs: true,
        },
      );
    }

  const lift = (boxes: Box[], z: number) => boxes.map((b) => ({ ...b, z: b.z + z }));
  const parapet: Box[] = [
    { x: -OUTER_WALL, y: -OUTER_WALL, z: 0, w: WIDTH + 2 * OUTER_WALL, d: OUTER_WALL, h: PARAPET },
    { x: -OUTER_WALL, y: DEPTH, z: 0, w: WIDTH + 2 * OUTER_WALL, d: OUTER_WALL, h: PARAPET },
    { x: -OUTER_WALL, y: 0, z: 0, w: OUTER_WALL, d: DEPTH, h: PARAPET },
    { x: WIDTH, y: 0, z: 0, w: OUTER_WALL, d: DEPTH, h: PARAPET },
  ];
  const groundHeight = FLATS[0] - 0.3;
  const obstacles: Box[] = [
    ...FLATS.flatMap((z) => lift(flatObstacles(), z)),
    ...CORES.flatMap((c) => [
      ...coreWalls(c, groundHeight),
      ...coreInner(c, groundHeight),
      ...lift(coreWalls(c, 2.6), ROOF),
      ...lift(coreInner(c, 2.6), ROOF),
      ...lift([{ ...placeInCore(c, { x: 1.2, y: 15.65, w: 1.2, d: 0.1 }), z: 0, h: 1.1 }], ROOF),
    ]),
    ...pillars(groundHeight),
    ...lift(pillars(STOREY), ROOF),
    ...lift(parapet, ROOF),
    { x: PERGOLA.x - 0.2, y: PERGOLA.y - 0.2, w: PERGOLA.w + 0.4, d: PERGOLA.d + 0.4, z: ROOF, h: 0.6 },
    { ...ROOF_TANKS, z: ROOF, h: 1.6 },
    ...edgePlanting(road).map((r) => ({ ...r, z: 0, h: 0.8 })),
    ...BIKE_BAYS.map((r) => ({ ...r, z: 0, h: 1.4 })),
    { ...inset(CAR_BAY[road], 0.4), z: 0, h: 1.7 },
  ];
  return { surfaces, obstacles };
}

/** The tanks stand on the side A pillar line, clear of both stair cores. */
export const ROOF_TANKS: Rect = { x: 0.3, y: 7.2, w: 1.4, d: 2.8 };

const inset = (r: Rect, k: number): Rect => ({ x: r.x + k, y: r.y + k, w: r.w - 2 * k, d: r.d - 2 * k });

/** Highest surface the body can stand on from its present height. */
export function floorAt(world: World, body: Body, x: number, y: number, z: number): number | undefined {
  let best: number | undefined;
  for (const s of world.surfaces) {
    if ((s.stairs && !body.stairs) || !contains(s.rect, x, y)) continue;
    const h = s.height(x, y);
    if (h <= z + body.step && (best === undefined || h > best)) best = h;
  }
  return best;
}

const MAX_DROP = 0.45;

/** Moves a body, sliding along whatever it touches. */
export function move(world: World, body: Body, from: Mover, dx: number, dy: number): Mover {
  const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 0.08));
  let at = from;
  for (let i = 0; i < steps; i++) {
    let x = at.x + dx / steps;
    let y = at.y + dy / steps;
    for (let pass = 0; pass < 3; pass++)
      for (const b of world.obstacles) {
        if (b.z >= at.z + body.height || b.z + b.h <= at.z + 0.1) continue;
        const px = Math.min(Math.max(x, b.x), b.x + b.w);
        const py = Math.min(Math.max(y, b.y), b.y + b.d);
        const gap = Math.hypot(x - px, y - py);
        if (gap >= body.radius || gap === 0) continue;
        x += ((x - px) / gap) * (body.radius - gap);
        y += ((y - py) / gap) * (body.radius - gap);
      }
    const z = floorAt(world, body, x, y, at.z);
    if (z === undefined || at.z - z > Math.max(MAX_DROP, 0) || inside(world, body, x, y, z)) return at;
    if (!body.stairs && at.z - z > body.step) return at;
    at = { x, y, z };
  }
  return at;
}

const inside = (world: World, body: Body, x: number, y: number, z: number) =>
  world.obstacles.some(
    (b) =>
      b.z < z + body.height && b.z + b.h > z + 0.1 && x > b.x && x < b.x + b.w && y > b.y && y < b.y + b.d,
  );

export const coreAt = (part: "lift" | "lobby" | "whole", x: number, y: number): Core | undefined =>
  CORES.find((c) => contains(placeInCore(c, CORE_PARTS[part]), x, y));
