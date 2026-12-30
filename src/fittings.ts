import { furnitureOf } from "./furniture.ts";
import { coreInner, pillars } from "./nav.ts";
import {
  CEILING,
  CORES,
  CORE_PARTS,
  ROOMS,
  SHAFT_WALL,
  WELLS,
  contains,
  grow,
  placeInCore,
  roomAt,
} from "./plan.ts";
import { WALLS } from "./walls.ts";

/** A ceiling fan. x and y give the middle, and size is the width across the blades. */
export type Fan = { room: string; x: number; y: number; size: number };

/** Height of the blades above the floor, which keeps them out of reach. */
export const BLADES = 2.6;

const fan = (room: string, x: number, y: number, size = 1.2): Fan => ({ room, x, y, size });

export const FANS: Fan[] = [
  fan("bed1", 1.65, 7.5),
  fan("bed2", 1.65, 11.2),
  fan("main1", 6.9, 3.7),
  fan("main2", 12, 7.1),
  fan("garden", 4.36, 7.1),
  fan("garden", 4.36, 11.6),
  fan("garden", 9.14, 9.9),
  fan("womens", 12, 13.1),
  fan("womens", 9.9, 16.2),
  fan("mens", 6.6, 17.5),
  // Well away from the hob, so its draught does not pull smoke out from under the hood.
  fan("kitchen", 12.6, 16.2, 0.9),
];

/** A lamp. For one on a wall, x and y are on the wall line and faces points into the room. */
export type Light = {
  room: string;
  x: number;
  y: number;
  z: number;
  faces?: [number, number];
};

const ceiling = (room: string, x: number, y: number): Light => ({ room, x, y, z: CEILING - 0.1 });
const wall = (room: string, x: number, y: number, dx: number, dy: number): Light => ({
  room,
  x,
  y,
  z: 1.85,
  faces: [dx, dy],
});

/** Wall lights hang below fan blades and ceiling lights stay clear of them, so no blade chops the light. */
export const LIGHTS: Light[] = [
  wall("bed1", 1.65, 5.7, 0, 1),
  wall("bed1", 3.3, 6.8, -1, 0),
  wall("bed2", 1.65, 12.9, 0, -1),
  wall("bed2", 3.3, 11.7, -1, 0),
  wall("main1", 6.2, 5.7, 0, -1),
  wall("main1", 9, 5.25, -1, 0),
  ceiling("main1", 7.6, 1.2),
  wall("main2", 12, 5.7, 0, 1),
  wall("main2", 10.2, 6.9, 1, 0),
  wall("garden", 3.3, 7.3, 1, 0),
  wall("garden", 3.3, 12.4, 1, 0),
  wall("garden", 10.2, 9.9, -1, 0),
  wall("garden", 8.4, 5.7, 0, 1),
  wall("garden", 8.7, 14.9, 0, -1),
  wall("womens", 12, 11.2, 0, 1),
  wall("womens", 13.8, 13.9, -1, 0),
  wall("womens", 8.4, 16.1, 1, 0),
  wall("womens", 10, 17.5, 0, -1),
  wall("mens", 4.8, 17.9, 1, 0),
  wall("mens", 8.4, 17.4, -1, 0),
  wall("mens", 5.9, 20.6, 0, -1),
  ceiling("kitchen", 12.5, 18.6),
  ceiling("kitchen", 10, 18.6),
  ceiling("hall", 4.05, 3),
  ceiling("mens-core", 3.9, 15.65),
  ceiling("womens-core", 9.9, 4.25),
  ceiling("wc1", 1.65, 13.9),
  ceiling("wc2", 1.65, 1.1),
  ceiling("shower", 1.65, 3.6),
  ceiling("ensuite1", 5.85, 1.2),
  ceiling("ensuite2", 12, 9.9),
];

/** Floor drains. Every wet room has one, and the kitchen is washed down in the same way. */
export const DRAINS = [
  { room: "wc2", x: 1.1, y: 1.3 },
  { room: "shower", x: 0.8, y: 4.3 },
  { room: "wc1", x: 1.1, y: 14.2 },
  { room: "ensuite1", x: 6.15, y: 1.75 },
  { room: "ensuite2", x: 11.9, y: 10.25 },
  { room: "kitchen", x: 11.2, y: 19.4 },
];

/** A ring of light hung under each flat's light well. inner is its gap from the well and drop its distance below the ceiling. */
export const LIGHT_RING = { inner: 0.02, outer: 0.3, drop: 0.26 };

/** The ring as four lamps, one along each side of the well. It lights the ceiling and the shaft above it. */
const ringLamps = (flat: 0 | 1): Light[] => {
  const { x, y, w, d } = grow(WELLS[flat], (LIGHT_RING.inner + LIGHT_RING.outer) / 2);
  const z = CEILING - LIGHT_RING.drop - 0.2;
  return [
    [x + w / 2, y],
    [x + w / 2, y + d],
    [x, y + d / 2],
    [x + w, y + d / 2],
  ].map(([lx, ly]) => ({ room: "garden", x: lx!, y: ly!, z }));
};
export const RING_LAMPS = [ringLamps(0), ringLamps(1)] as const;

/** Rooms people cross on the way to somewhere else. */
export const PASSAGES = new Set(
  ROOMS.filter((r) => ["hall", "garden", "core"].includes(r.kind)).map((r) => r.id),
);

export type FootLight = { room: string; x: number; y: number; z: number; faces: [number, number] };

const SPACING = 1.6;
const BLOCKS = [
  ...furnitureOf(0),
  ...furnitureOf(1),
  ...pillars(CEILING),
  ...CORES.flatMap((c) => coreInner(c, CEILING)),
].filter((b) => b.z < 0.4);
/** Stairs and lifts have their own lights. */
const LOBBIES = CORES.map((c) => placeInCore(c, CORE_PARTS.lobby));
/** Clear wall each foot light needs on both sides of its middle. */
const ELBOW = 0.2;

/**
 * Small lights near the floor that shine down along every passage. They follow
 * the walls, and skip doorways, seating and the places where doors stand open.
 */
const WALL_FOOT_LIGHTS: FootLight[] = WALLS.flatMap((w) =>
  [-1, 1].flatMap((side) => {
    if (w.outward === side) return [];
    const spot = (along: number, away: number): [number, number] =>
      w.axis === "x" ? [w.at + side * away, along] : [along, w.at + side * away];
    const fits = (along: number) => {
      const [x, y] = spot(along, 0.3);
      const room = roomAt(x, y);
      if (!room || !PASSAGES.has(room.id)) return false;
      if (room.kind === "core" && !LOBBIES.some((r) => contains(r, x, y))) return false;
      const [ax, ay] = spot(along - ELBOW, 0.3);
      const [bx, by] = spot(along + ELBOW, 0.3);
      if (roomAt(ax, ay) !== room || roomAt(bx, by) !== room) return false;
      for (const o of w.openings) {
        // A bathroom door stands open against the wall beside it, on either side.
        const door = o.sill === 0 ? (o.kind === "door" ? o.b - o.a : 0) + ELBOW : -1;
        if (door > 0 && along > o.a - door && along < o.b + door) return false;
      }
      return !BLOCKS.some(
        (b) =>
          x > b.x - ELBOW - 0.1 &&
          x < b.x + b.w + ELBOW + 0.1 &&
          y > b.y - ELBOW - 0.1 &&
          y < b.y + b.d + ELBOW + 0.1,
      );
    };
    const found: FootLight[] = [];
    let last = -Infinity;
    for (let along = w.a + 0.3; along <= w.b - 0.3; along += 0.05) {
      if (along - last < SPACING || !fits(along)) continue;
      last = along;
      const [x, y] = spot(along, 0);
      const [fx, fy] = spot(0, 1);
      const faces: [number, number] = w.axis === "x" ? [fx - w.at, 0] : [0, fy - w.at];
      found.push({ room: roomAt(...spot(along, 0.3))!.id, x, y, z: 0.3, faces });
    }
    return found;
  }),
);

/** Lights in the outer faces of the planters, for the walk around the garden, and at the foot of the shaft. */
const gardenFootLights = (flat: 0 | 1): FootLight[] => {
  const middle = WELLS[flat].x + WELLS[flat].w / 2;
  const planters = furnitureOf(flat).filter((f) => f.kind === "planter" && f.d > f.w);
  const shaft = flat ? [grow(WELLS[0], SHAFT_WALL)] : [];
  const along = (x: number, y: number, d: number, side: -1 | 1) => {
    const count = Math.max(1, Math.round(d / SPACING));
    return Array.from({ length: count }, (_, i): FootLight => ({
      room: "garden",
      x: x - side * 0.06,
      y: y + ((i + 0.5) * d) / count,
      z: 0.3,
      faces: [side, 0],
    }));
  };
  return [
    ...planters.flatMap((f) => (f.x < middle ? along(f.x, f.y, f.d, -1) : along(f.x + f.w, f.y, f.d, 1))),
    // The rest of the shaft stands behind benches.
    ...shaft.map((s): FootLight => ({
      room: "garden",
      x: s.x + s.w / 2,
      y: s.y + s.d - 0.06,
      z: 0.3,
      faces: [0, 1],
    })),
  ];
};

export const FOOT_LIGHTS = ([0, 1] as const).map((flat) => [...WALL_FOOT_LIGHTS, ...gardenFootLights(flat)]);
