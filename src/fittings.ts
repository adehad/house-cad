import { FURNITURE } from "./furniture.ts";
import { coreInner, pillars } from "./nav.ts";
import { CEILING, CORES, CORE_PARTS, PERGOLA, ROOMS, contains, placeInCore, roomAt } from "./plan.ts";
import { WALLS } from "./walls.ts";

/** A ceiling fan. x and y give the middle, and size is the width across the blades. */
export type Fan = { room: string; x: number; y: number; size: number };

/** Height of the blades above the floor, which keeps them out of reach. */
export const BLADES = 2.6;

const fan = (room: string, x: number, y: number, size = 1.2): Fan => ({ room, x, y, size });

export const FANS: Fan[] = [
  fan("bed1", 1.65, 6.8),
  fan("bed2", 1.65, 10.5),
  fan("main1", 6.9, 3.7),
  fan("main2", 12, 6.4),
  fan("garden", 7.2, 6.2),
  fan("garden", 7.2, 12.8),
  fan("womens", 12, 12.4),
  fan("womens", 9.9, 15.5),
  fan("mens", 6.6, 16.8),
  // Well away from the hob, so its draught does not pull smoke out from under the hood.
  fan("kitchen", 12.6, 15.5, 0.9),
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
  z: 1.95,
  faces: [dx, dy],
});

/** Wall lights hang below fan blades and ceiling lights stay clear of them, so no blade chops the light. */
export const LIGHTS: Light[] = [
  wall("bed1", 1.65, 5, 0, 1),
  wall("bed1", 0, 7.4, 1, 0),
  wall("bed2", 1.65, 12.2, 0, -1),
  wall("bed2", 0, 10.2, 1, 0),
  wall("main1", 6.2, 5, 0, -1),
  wall("main1", 9, 4.55, -1, 0),
  ceiling("main1", 7.6, 1.2),
  wall("main2", 12, 5, 0, 1),
  wall("main2", 13.8, 7.25, -1, 0),
  wall("garden", 4.8, 7.7, 1, 0),
  wall("garden", 4.8, 9.8, 1, 0),
  wall("garden", 10.2, 9.6, -1, 0),
  wall("garden", 6.1, 5, 0, 1),
  wall("garden", 8.7, 14.2, 0, -1),
  wall("womens", 12, 10.5, 0, 1),
  wall("womens", 13.8, 13.2, -1, 0),
  wall("womens", 8.4, 15.4, 1, 0),
  wall("womens", 10, 16.8, 0, -1),
  wall("mens", 4.8, 17.2, 1, 0),
  wall("mens", 8.4, 15.9, -1, 0),
  wall("mens", 5.9, 19.2, 0, -1),
  ceiling("kitchen", 12.5, 17.9),
  ceiling("kitchen", 10, 17.9),
  ceiling("hall", 4.05, 3),
  ceiling("hall", 4.05, 9.5),
  ceiling("mens-core", 3.9, 14.95),
  ceiling("womens-core", 9.9, 4.25),
  ceiling("wc1", 1.65, 13.2),
  ceiling("wc2", 1.65, 1.1),
  ceiling("shower", 1.65, 3.6),
  ceiling("ensuite1", 5.85, 1.2),
  ceiling("ensuite2", 12, 9.2),
];

/** Rooms people cross on the way to somewhere else. */
export const PASSAGES = new Set(
  ROOMS.filter((r) => ["hall", "garden", "core"].includes(r.kind)).map((r) => r.id),
);

export type FootLight = { room: string; x: number; y: number; z: number; faces: [number, number] };

const SPACING = 1.6;
const BLOCKS = [...FURNITURE, ...pillars(CEILING), ...CORES.flatMap((c) => coreInner(c, CEILING))].filter(
  (b) => b.z < 0.4,
);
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

/** Lights in the long faces of the planters, for the walk around the garden. */
const PLANTER_FOOT_LIGHTS: FootLight[] = FURNITURE.filter((f) => f.kind === "planter" && f.d > f.w).flatMap(
  (f) => {
    const side = f.x < PERGOLA.x ? -1 : 1;
    const x = (side < 0 ? f.x : f.x + f.w) - side * 0.06;
    const count = Math.round(f.d / SPACING);
    return Array.from({ length: count }, (_, i): FootLight => ({
      room: "garden",
      x,
      y: f.y + ((i + 0.5) * f.d) / count,
      z: 0.3,
      faces: [side, 0],
    }));
  },
);

export const FOOT_LIGHTS = [...WALL_FOOT_LIGHTS, ...PLANTER_FOOT_LIGHTS];
