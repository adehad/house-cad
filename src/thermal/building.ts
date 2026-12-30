import { PARAPET, ROOF_HOLES, SLAB_HOLES, subtract } from "../nav.ts";
import {
  CEILING,
  DEPTH,
  FLATS,
  OUTER_WALL,
  PERGOLA,
  ROOF,
  ROOMS,
  SIDE_STRIP,
  SLAB,
  WELLS,
  WIDTH,
  flanks,
  roomAt,
  type Opening,
  type RoomKind,
  type Side,
} from "../plan.ts";
import { WALLS } from "../walls.ts";
import type { Layer } from "./conduction.ts";
import { OUTSIDE } from "./airflow.ts";

const BLOCK = { conductivity: 0.8, density: 1800, heat: 900 };
const CONCRETE = { conductivity: 1.6, density: 2300, heat: 900 };
const SCREED = { conductivity: 1, density: 2000, heat: 900 };
const INSULATION = { conductivity: 0.035, density: 30, heat: 1400 };

/** Assumed layers. Outer walls and roofs run from the inside out, floors from the top down. */
export const LAYERS = {
  // Block stays on the inside, where it can soak up heat, with insulation and render over it.
  outer: [
    { thickness: OUTER_WALL - 0.1, ...BLOCK },
    { thickness: 0.08, ...INSULATION },
    { thickness: 0.02, ...SCREED },
  ],
  inner: [{ thickness: 0.12, ...BLOCK }],
  floor: [
    { thickness: 0.1, ...SCREED },
    { thickness: SLAB - 0.1, ...CONCRETE },
  ],
  roof: [
    { thickness: SLAB - 0.1, ...CONCRETE },
    { thickness: 0.08, ...INSULATION },
    { thickness: 0.05, ...SCREED },
  ],
} satisfies Record<string, Layer[]>;

export type Zone = {
  id: string;
  room: string;
  flat: 0 | 1;
  name: string;
  kind: RoomKind;
  area: number;
  volume: number;
};

/** A wall or slab between two spaces. Side A is always indoors. */
export type Surface = {
  a: number;
  b: number;
  area: number;
  layers: Layer[];
  /** What the far face sees when it is outdoors. */
  face?: Side | "roof" | "under";
  z: number;
};

export type Gap = {
  id: string;
  opening?: Opening;
  a: number;
  b: number;
  /** Area of the whole hole, m2. */
  area: number;
  bottom: number;
  top: number;
  face?: Side | "roof" | "under";
  /** A catcher is the hole in a garden's ceiling that leads up to its half of the lantern. */
  kind: Opening["kind"] | "floor" | "catcher";
};

export const ZONES: Zone[] = ([0, 1] as const).flatMap((flat) =>
  ROOMS.map((r) => {
    const area = r.rects.reduce((sum, q) => sum + q.w * q.d, 0);
    return {
      id: `${flat}-${r.id}`,
      room: r.id,
      flat,
      name: r.name,
      kind: r.kind,
      area,
      volume: area * CEILING,
    };
  }),
);
export const zoneOf = (flat: number, room: string) =>
  ZONES.findIndex((z) => z.flat === flat && z.room === room);

/** Rooms with a split AC unit. */
export const COOLED = ["bed1", "bed2", "main1", "main2", "womens", "mens", "kitchen"];

export const BEARING: Record<Side, number> = { A: 270, B: 0, C: 90, D: 180 };
/** Width of a side over the width of the sides next to it. */
export const PROPORTION: Record<Side, number> = {
  A: DEPTH / WIDTH,
  B: WIDTH / DEPTH,
  C: DEPTH / WIDTH,
  D: WIDTH / DEPTH,
};
export const PASSAGE = 2 * SIDE_STRIP;
export const NEIGHBOUR_TOP = ROOF + PARAPET;
export const flanked = (road: Side, neighbours: boolean): Side[] => (neighbours ? flanks(road) : []);

const PROBE = 0.05;
const sideOf = (axis: "x" | "y", outward: number): Side =>
  axis === "x" ? (outward < 0 ? "A" : "C") : outward < 0 ? "B" : "D";

const cuts = (axis: "x" | "y") => [
  ...new Set(
    ROOMS.flatMap((r) => r.rects.flatMap((q) => (axis === "x" ? [q.y, q.y + q.d] : [q.x, q.x + q.w]))),
  ),
];

/** Walls cut into stretches with the same room on each side. */
const STRETCHES = WALLS.flatMap((wall) => {
  const at = (away: number, along: number): string | undefined =>
    (wall.axis === "x" ? roomAt(wall.at + away, along) : roomAt(along, wall.at + away))?.id;
  const marks = [wall.a, wall.b, ...cuts(wall.axis)]
    .filter((v) => v >= wall.a && v <= wall.b)
    .sort((p, q) => p - q);
  const parts: { low: string | undefined; high: string | undefined; a: number; b: number }[] = [];
  for (let i = 0; i + 1 < marks.length; i++) {
    const [a, b] = [marks[i]!, marks[i + 1]!];
    if (b - a < 1e-6) continue;
    const low = at(-PROBE, (a + b) / 2);
    const high = at(PROBE, (a + b) / 2);
    const last = parts.at(-1);
    if (last && last.low === low && last.high === high) last.b = b;
    else parts.push({ low, high, a, b });
  }
  return parts.map((p) => ({
    ...p,
    wall,
    openings: wall.openings.filter((o) => (o.a + o.b) / 2 > p.a && (o.a + o.b) / 2 < p.b),
  }));
});

function assemble() {
  const surfaces: Surface[] = [];
  const gaps: Gap[] = [];
  for (const flat of [0, 1]) {
    const base = FLATS[flat]!;
    for (const s of STRETCHES) {
      const inside = s.low ?? s.high!;
      const other = s.low === undefined ? undefined : s.high;
      const a = zoneOf(flat, inside);
      const b = other === undefined ? OUTSIDE : zoneOf(flat, other);
      const face = b === OUTSIDE ? sideOf(s.wall.axis, s.wall.outward) : undefined;
      const holes = s.openings.reduce((sum, o) => sum + (o.b - o.a) * (o.head - o.sill), 0);
      surfaces.push({
        a,
        b,
        face,
        area: (s.b - s.a) * CEILING - holes,
        layers: face ? LAYERS.outer : LAYERS.inner,
        z: base,
      });
      for (const o of s.openings)
        gaps.push({
          id: `${flat}-${o.id}`,
          opening: o,
          a,
          b,
          face,
          kind: o.kind,
          area: (o.b - o.a) * (o.head - o.sill),
          bottom: base + o.sill,
          top: base + o.head,
        });
    }
    for (const room of ROOMS) {
      const solid = (holes: typeof SLAB_HOLES) =>
        room.rects.flatMap((r) => subtract(r, holes)).reduce((sum, r) => sum + r.w * r.d, 0);
      const here = zoneOf(flat, room.id);
      surfaces.push({
        a: here,
        b: flat ? zoneOf(0, room.id) : OUTSIDE,
        area: solid(SLAB_HOLES),
        layers: LAYERS.floor,
        face: flat ? undefined : "under",
        z: base,
      });
      if (flat)
        surfaces.push({
          a: here,
          b: OUTSIDE,
          area: solid(ROOF_HOLES),
          layers: LAYERS.roof,
          face: "roof",
          z: ROOF,
        });
    }
  }

  const floorHole = (id: string, a: number, b: number, area: number, z: number, face?: Gap["face"]) =>
    gaps.push({ id, a, b, area, bottom: z - SLAB, top: z, face, kind: "floor" });
  floorHole("pergola-ground", zoneOf(0, "garden"), OUTSIDE, PERGOLA.w * PERGOLA.d, FLATS[0], "under");
  WELLS.forEach((well, flat) => {
    const ceiling = FLATS[flat]! + CEILING;
    gaps.push({
      id: `catcher-${flat}`,
      a: zoneOf(flat, "garden"),
      b: OUTSIDE,
      area: well.w * well.d,
      bottom: ceiling,
      top: ceiling,
      face: "roof",
      kind: "catcher",
    });
  });
  for (const core of ["mens-core", "womens-core"])
    floorHole(`${core}-stairs`, zoneOf(0, core), zoneOf(1, core), STAIRS, FLATS[1]);
  return { surfaces, gaps };
}

/** Clear area of the stairwell between two storeys, m2. */
const STAIRS = 4;

export const { surfaces: SURFACES, gaps: GAPS } = assemble();
