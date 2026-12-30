import {
  CAR_BAY,
  CEILING,
  CORES,
  CORE_PARTS,
  DEPTH,
  EDGE_LEVEL,
  FLATS,
  LANTERN,
  OUTER_WALL,
  PERGOLA,
  PILLAR,
  PILLAR_X,
  PILLAR_Y,
  RAMPS,
  ROOF,
  SHAFT_WALL,
  SLAB,
  WELLS,
  WIDTH,
  contains,
  groundLevel,
  grow,
  placeInCore,
  type Core,
  type Ramp,
  type Rect,
  type Side,
} from "./plan.ts";
import { furnitureOf } from "./furniture.ts";
import {
  BALCONY,
  LANE_DOOR,
  balconies,
  balconyRails,
  laneEntries,
  laneRampHeight,
  onSide,
  sideLength,
} from "./outside.ts";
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

const STAIR_WELL: Rect = { x: 0, y: 16.4, w: 2.4, d: 4.2 };

/** Openings in the floor of each flat. */
export const SLAB_HOLES: Rect[] = [
  PERGOLA,
  ...CORES.flatMap((c) => [placeInCore(c, STAIR_WELL), placeInCore(c, CORE_PARTS.lift)]),
];

export const rampHeight = (r: Ramp, x: number, y: number) =>
  EDGE_LEVEL *
  { A: (x - r.x) / r.w, B: (y - r.y) / r.d, C: 1 - (x - r.x) / r.w, D: 1 - (y - r.y) / r.d }[r.side];

export const ROOF_HOLES: Rect[] = [...SLAB_HOLES, WELLS[1]];

/** Each flight of stairs from floor to floor. */
export const CLIMBS = [
  [EDGE_LEVEL, FLATS[0]],
  [FLATS[0], FLATS[1]],
  [FLATS[1], ROOF],
] as const;

/** Steps in each of the two flights between storeys. */
export const FLIGHT_STEPS = 12;

/** Walls around a well, from the floor of the storey they stand in. */
export const shaftWalls = (well: Rect, height: number): Box[] =>
  subtract(grow(well, SHAFT_WALL), [well]).map((r) => ({ ...r, z: 0, h: height }));

/** Walls around a core where no flat walls exist, on the ground and on the roof. The ground floor has a lane door. */
export function coreWalls(core: Core, height: number, laneDoor = false): Box[] {
  const t = OUTER_WALL;
  const doorA = 3.4;
  const doorB = 4.45;
  const head = (laneDoor ? EDGE_LEVEL : 0) + 2.2;
  const sill = EDGE_LEVEL + LANE_DOOR.head;
  const parts: Box[] = [
    ...(laneDoor
      ? [
          { x: -t, y: 14.9, z: 0, w: t, d: LANE_DOOR.a - 14.9, h: height },
          { x: -t, y: LANE_DOOR.b, z: 0, w: t, d: DEPTH + t - LANE_DOOR.b, h: height },
          { x: -t, y: LANE_DOOR.a, z: sill, w: t, d: LANE_DOOR.b - LANE_DOOR.a, h: height - sill },
        ]
      : [{ x: -t, y: 14.9, z: 0, w: t, d: 5.7 + t, h: height }]),
    { x: 0, y: DEPTH, z: 0, w: 4.8, d: t, h: height },
    { x: 4.65, y: 15.05, z: 0, w: 0.15, d: 5.55, h: height },
    { x: 0, y: 14.9, z: 0, w: doorA, d: 0.15, h: height },
    { x: doorB, y: 14.9, z: 0, w: 4.8 - doorB, d: 0.15, h: height },
    { x: doorA, y: 14.9, z: head, w: doorB - doorA, d: 0.15, h: height - head },
  ];
  return parts.map((b) => ({ ...b, ...placeInCore(core, b) }));
}

/** Lift shaft and the wall between flights, for one storey whose floor is at the given height. */
export function coreInner(core: Core, height: number, floor = 0): Box[] {
  const { lift } = CORE_PARTS;
  const head = floor + 2.1;
  const parts: Box[] = [
    { x: 1.17, y: 16.4, z: 0, w: 0.06, d: 3, h: height },
    { x: 2.4, y: 16.4, z: 0, w: 0.15, d: 4.2, h: height },
    { x: 2.55, y: lift.y + lift.d, z: 0, w: 2.25, d: 0.12, h: height },
    { x: 2.55, y: 16.4, z: 0, w: 0.5, d: 0.1, h: height },
    { x: 4.25, y: 16.4, z: 0, w: 0.55, d: 0.1, h: height },
    { x: 3.05, y: 16.4, z: head, w: 1.2, d: 0.1, h: height - head },
  ];
  return parts.map((b) => ({ ...b, ...placeInCore(core, b) }));
}

/** Walls, pillars and furniture of one flat, with heights from its floor. */
export function flatObstacles(flat: 0 | 1): Box[] {
  return [
    ...WALLS.flatMap((w) => solidParts(w, CEILING)),
    ...pillars(CEILING),
    ...furnitureOf(flat),
    ...(flat ? shaftWalls(PERGOLA, CEILING) : []),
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
    ...cutRange(0, 14.7, cuts("A")).map(([a, b]) => ({ x: 0, y: a, w: p, d: b - a })),
    ...cutRange(p, 8.8, cuts("B")).map(([a, b]) => ({ x: a, y: 0, w: b - a, d: p })),
    ...cutRange(5.9, DEPTH, cuts("C")).map(([a, b]) => ({ x: WIDTH - p, y: a, w: p, d: b - a })),
    ...cutRange(5, WIDTH - p, cuts("D")).map(([a, b]) => ({ x: a, y: DEPTH - p, w: b - a, d: p })),
  ];
}

export const BIKE_BAYS: Rect[] = [0, 1, 2, 3, 4].map((i) => ({ x: 1.1, y: 6.3 + i * 1.2, w: 2, d: 0.7 }));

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
  for (const e of laneEntries(road)) {
    surfaces.push(flat(e.landing, EDGE_LEVEL), flat(e.threshold, EDGE_LEVEL));
    if (e.ramp) surfaces.push({ rect: e.ramp, height: (_x, y) => laneRampHeight(e, y) });
  }
  for (const z of FLATS)
    for (const side of balconies(road))
      surfaces.push(flat(onSide(side, 0, sideLength(side), -OUTER_WALL, OUTER_WALL + BALCONY), z));
  for (const z of [...FLATS, ROOF]) {
    for (const r of subtract(whole, z === ROOF ? ROOF_HOLES : SLAB_HOLES)) surfaces.push(flat(r, z));
    for (const core of CORES) surfaces.push(flat(placeInCore(core, CORE_PARTS.lift), z));
  }
  for (const core of CORES)
    for (const [base, top] of CLIMBS) {
      const half = (top - base) / 2;
      const { flightUp, flightBack, halfLanding } = CORE_PARTS;
      const along = (y: number) => ((core.turned ? DEPTH - y : y) - flightUp.y) / flightUp.d;
      surfaces.push(
        {
          rect: placeInCore(core, flightUp),
          height: (_x, y) => base + half * along(y),
          stairs: true,
        },
        { rect: placeInCore(core, halfLanding), height: () => base + half, stairs: true },
        {
          rect: placeInCore(core, flightBack),
          height: (_x, y) => top - half * along(y),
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
  const groundHeight = FLATS[0] - SLAB;
  const { rails, screens } = balconyRails(road);
  const obstacles: Box[] = [
    ...FLATS.flatMap((z, flat) => lift([...flatObstacles(flat as 0 | 1), ...rails, ...screens], z)),
    ...CORES.flatMap((c) => [
      ...coreWalls(c, groundHeight, true),
      ...coreInner(c, groundHeight, EDGE_LEVEL),
      ...lift(coreWalls(c, 2.6), ROOF),
      ...lift(coreInner(c, 2.6), ROOF),
      ...lift([{ ...placeInCore(c, { x: 1.2, y: 16.35, w: 1.2, d: 0.1 }), z: 0, h: 1.1 }], ROOF),
    ]),
    ...pillars(groundHeight),
    ...lift(pillars(LANTERN.deck), ROOF),
    ...lift(parapet, ROOF),
    ...WELLS.flatMap((w) => lift(shaftWalls(w, LANTERN.deck), ROOF)),
    { ...ROOF_TANKS, z: ROOF, h: 1.6 },
    { ...HEAD_TANK, z: ROOF, h: LANTERN.top },
    ...edgePlanting(road).map((r) => ({ ...r, z: 0, h: 0.8 })),
    ...BIKE_BAYS.map((r) => ({ ...r, z: 0, h: 1.4 })),
    { ...inset(CAR_BAY[road], 0.4), z: 0, h: 1.7 },
  ];
  return { surfaces, obstacles };
}

/** The tanks stand on the side A pillar line, clear of both stair cores. */
export const ROOF_TANKS: Rect = { x: 0.3, y: 7.9, w: 1.4, d: 2.8 };
/** A small tank on a stand beside the lantern, high enough to feed its clay tubes. */
export const HEAD_TANK: Rect = { x: 3.8, y: 9.8, w: 0.5, d: 0.8 };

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
