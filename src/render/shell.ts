import * as THREE from "three";
import {
  CEILING,
  CORES,
  CORE_PARTS,
  DEPTH,
  EDGE_LEVEL,
  FLATS,
  INNER_WALL,
  OPENINGS,
  OUTER_WALL,
  PERGOLA,
  ROOMS,
  SLAB,
  STOREY,
  WELLS,
  WIDTH,
  grow,
  isBalconyDoor,
  pergolaRings,
  placeInCore,
  ringInset,
  roomAt,
  type Core,
  type Opening,
  type Rect,
  type RoomKind,
  type Side,
} from "../plan.ts";
import { LIGHT_RING } from "../fittings.ts";
import { FURNITURE } from "../furniture.ts";
import {
  CLIMBS,
  FLIGHT_STEPS,
  SLAB_HOLES,
  coreInner,
  coreWalls,
  pillars,
  shaftWalls,
  subtract,
} from "../nav.ts";
import { HOUSE, LANE_DOOR, laneEntries } from "../outside.ts";
import { WALLS, across, solidParts, type Box, type Wall } from "../walls.ts";
import type { Batch, Corner } from "./batch.ts";
import type { MaterialName } from "./materials.ts";

const SKIN = 0.025;

/** Maps wall coordinates to the plan: along the wall, across it, and up. */
export function onWall(w: Wall) {
  return {
    box(along: number, length: number, depth: number, thick: number, z: number, h: number): Box {
      return w.axis === "x"
        ? { x: depth, y: along, z, w: thick, d: length, h }
        : { x: along, y: depth, z, w: length, d: thick, h };
    },
    corner(along: number, depth: number, z: number): Corner {
      return w.axis === "x" ? [depth, z, along] : [along, z, depth];
    },
  };
}

export function pointedArch(width: number, spring: number, rise: number): THREE.Path {
  const path = new THREE.Path();
  const h = width / 2;
  path.moveTo(-h, 0);
  path.lineTo(-h, spring);
  path.bezierCurveTo(-h, spring + rise * 0.62, -h * 0.32, spring + rise * 0.8, 0, spring + rise);
  path.bezierCurveTo(h * 0.32, spring + rise * 0.8, h, spring + rise * 0.62, h, spring);
  path.lineTo(h, 0);
  path.closePath();
  return path;
}

/** Stands a flat drawing on a wall line, centred at `along`. */
export function stand(g: THREE.BufferGeometry, axis: "x" | "y", at: number, along: number, z: number) {
  if (axis === "x") g.rotateY(-Math.PI / 2);
  return axis === "x" ? g.translate(at, z, along) : g.translate(along, z, at);
}

function windowUnit(b: Batch, w: Wall, o: Opening) {
  const p = onWall(w);
  const [lo, hi] = across(w);
  const length = o.b - o.a;
  const out = w.outward;
  const outerFace = out < 0 ? lo : hi;
  const innerFace = out < 0 ? hi : lo;
  const bar = 0.05;
  const middle = (lo + hi) / 2;
  for (const [a, l, z, h] of [
    [o.a, bar, o.sill, o.head - o.sill],
    [o.b - bar, bar, o.sill, o.head - o.sill],
    ...(isBalconyDoor(o) ? [] : [[o.a, length, o.sill, bar] as const]),
    [o.a, length, o.head - bar, bar],
  ] as const)
    b.box("timber", p.box(a, l, middle - 0.05, 0.1, z, h));
  if (isBalconyDoor(o)) balconyLeaves(b, w, o, middle);

  const trim = 0.14;
  const face = out < 0 ? outerFace - 0.04 : outerFace;
  b.box("plaster", p.box(o.a - trim, trim, face, 0.04, o.sill - trim, o.head - o.sill + trim));
  b.box("plaster", p.box(o.b, trim, face, 0.04, o.sill - trim, o.head - o.sill + trim));
  if (!isBalconyDoor(o)) b.box("plaster", p.box(o.a, length, face, 0.04, o.sill - trim, trim));
  b.box("plaster", p.box(o.a - trim, length + 2 * trim, face, 0.04, o.head, 0.09));

  if (o.kind !== "window" || roomAt(...insidePoint(w, o))?.kind === "hall") return;
  const c = (o.a + o.b) / 2;
  indoorUnit(b, w.axis, innerFace, out < 0 ? 1 : -1, c);
  outdoorUnit(b, p, c, outerFace, out);
}

/** Glazed leaves of a balcony door, folded back in pairs against each side of the opening. */
function balconyLeaves(b: Batch, w: Wall, o: Opening, from: number) {
  const p = onWall(w);
  const wide = (o.b - o.a) / 4 - 0.02;
  const rail = 0.06;
  const h = o.head - o.sill - 0.08;
  const depth = (away: number, thick: number) => (w.outward < 0 ? from - away - thick : from + away);
  for (const along of [o.a + 0.06, o.a + 0.11, o.b - 0.15, o.b - 0.1]) {
    const piece = (m: MaterialName, away: number, l: number, z: number, height: number) =>
      b.box(
        m,
        p.box(along + (m === "glass" ? 0.015 : 0), m === "glass" ? 0.01 : 0.04, depth(away, l), l, z, height),
      );
    for (const away of [0.05, 0.05 + wide - rail]) piece("timber", away, rail, o.sill, h);
    for (const z of [o.sill, o.sill + 0.7, o.sill + h - rail]) piece("timber", 0.05, wide, z, rail);
    piece("glass", 0.05, wide, o.sill, h);
  }
}

/** Indoor half of a split AC unit. at is the face of the wall it hangs on, and into points into the room. */
function indoorUnit(b: Batch, axis: "x" | "y", at: number, into: 1 | -1, along: number) {
  const box = (from: number, length: number, away: number, thick: number, z: number, h: number): Box => {
    const depth = into > 0 ? at + away : at - away - thick;
    return axis === "x"
      ? { x: depth, y: from, z, w: thick, d: length, h }
      : { x: from, y: depth, z, w: length, d: thick, h };
  };
  b.box("ceramic", box(along - 0.42, 0.84, 0, 0.21, 2.42, 0.29));
  b.box("dark", box(along - 0.38, 0.76, 0.2, 0.015, 2.43, 0.05));
}

/** Units of the bedrooms whose only windows are high. Their outdoor halves stand on the ledges. */
function bedroomUnits(b: Batch) {
  indoorUnit(b, "y", 5.76, 1, 2.6);
  indoorUnit(b, "y", 12.84, -1, 2.6);
  indoorUnit(b, "y", 5.76, 1, 10.85);
}

/** A row of double-glazed casements between timber mullions, above eye level. */
function highWindow(b: Batch, w: Wall, o: Opening) {
  const p = onWall(w);
  const [lo, hi] = across(w);
  const middle = (lo + hi) / 2;
  const length = o.b - o.a;
  const panes = Math.max(1, Math.round(length / 0.8));
  const bar = 0.05;
  const frame = (a: number, l: number, z: number, h: number) =>
    b.box("timber", p.box(a, l, middle - 0.03, 0.06, z, h));
  for (let i = 0; i <= panes; i++) frame(o.a + (i * (length - bar)) / panes, bar, o.sill, o.head - o.sill);
  frame(o.a, length, o.sill, bar);
  frame(o.a, length, o.head - bar, bar);
}

/** Casements behind pierced timber shutters, which stand near the wall's outer face to stop sun before the glass. */
function grilledWindow(b: Batch, w: Wall, o: Opening) {
  highWindow(b, w, o);
  const p = onWall(w);
  const [lo, hi] = across(w);
  const face = w.outward < 0 ? lo + 0.05 : hi - 0.05;
  const bar = 0.04;
  const leaves = Math.round((o.b - o.a) / 0.8);
  const wide = (o.b - o.a) / leaves;
  const h = o.head - o.sill;
  for (let i = 0; i < leaves; i++) {
    const a = o.a + i * wide;
    for (const q of [a, a + wide - bar]) b.box("timber", p.box(q, bar, face - bar / 2, bar, o.sill, h));
    for (const z of [o.sill, o.head - bar]) b.box("timber", p.box(a, wide, face - bar / 2, bar, z, bar));
  }
  b.quad(
    "lattice",
    p.corner(o.a, face, o.sill),
    p.corner(o.b, face, o.sill),
    p.corner(o.b, face, o.head),
    p.corner(o.a, face, o.head),
  );
}

/** Outdoor AC unit behind a star screen, open at the top. */
function outdoorUnit(b: Batch, p: ReturnType<typeof onWall>, c: number, face: number, out: number) {
  const depth = (from: number, thick: number) => (out < 0 ? face - from - thick : face + from);
  const low = 2.3;
  const top = 2.88;
  b.box("tank", p.box(c - 0.4, 0.8, depth(0.05, 0.28), 0.28, low + 0.05, 0.5));
  b.box("timber", p.box(c - 0.52, 1.04, depth(0, 0.42), 0.42, low, 0.05));
  for (const end of [-0.52, 0.48])
    b.box("timber", p.box(c + end, 0.04, depth(0, 0.42), 0.42, low + 0.05, top - low - 0.05));
  const front = face + out * 0.4;
  b.quad(
    "lattice",
    p.corner(c - 0.5, front, low + 0.05),
    p.corner(c + 0.5, front, low + 0.05),
    p.corner(c + 0.5, front, top),
    p.corner(c - 0.5, front, top),
  );
  b.box("timber", p.box(c - 0.52, 1.04, depth(0.38, 0.04), 0.04, top, 0.04));
}

const insidePoint = (w: Wall, o: Opening): [number, number] => {
  const middle = (o.a + o.b) / 2;
  const inside = w.at - (w.outward || 1) * 0.1;
  return w.axis === "x" ? [inside, middle] : [middle, inside];
};

function innerUnit(b: Batch, w: Wall, o: Opening) {
  const p = onWall(w);
  const length = o.b - o.a;
  const t = 0.16;
  const from = w.at - t / 2;
  const lintel = 0.06;
  const foot = o.sill > 0 ? o.sill - 0.04 : 0;
  b.box("timber", p.box(o.a - lintel, lintel, from, t, foot, o.head + lintel - foot));
  b.box("timber", p.box(o.b, lintel, from, t, foot, o.head + lintel - foot));
  b.box("timber", p.box(o.a, length, from, t, o.head, lintel));

  if (o.kind === "fold") {
    const panels = Math.max(4, Math.round(length / 0.55));
    const width = Math.min(0.52, length / panels);
    for (let i = 0; i < panels; i++) {
      const along = i % 2 ? o.b - 0.05 - Math.floor(i / 2) * 0.05 : o.a + 0.02 + Math.floor(i / 2) * 0.05;
      b.box("timber", p.box(along, 0.03, w.at + 0.06, width, 0.02, o.head - 0.06));
    }
    return;
  }
  // Leaves stand open at a right angle, on the side the door swings to.
  const low = w.axis === "x" ? roomAt(w.at - 0.1, (o.a + o.b) / 2) : roomAt((o.a + o.b) / 2, w.at - 0.1);
  const out = low?.kind === "wet" || low?.kind === "hall" ? 1 : -1;
  const wet = low?.kind === "wet" || o.id.startsWith("ensuite");
  const leaf = (z: number, h: number) => {
    if (wet && w.axis === "x") {
      b.box("timber", p.box(o.b + 0.02, length, w.at + 0.1, 0.045, z, h));
      return;
    }
    const start = out > 0 ? w.at + 0.08 : w.at - 0.08 - length;
    b.box("timber", p.box(o.b - 0.045, 0.045, start, length, z, h));
    b.box(
      "brass",
      p.box(o.b - 0.09, 0.04, out > 0 ? start + length - 0.14 : start + 0.04, 0.1, z + h * 0.5, 0.03),
    );
  };
  if (o.kind === "split") {
    leaf(0.02, 1);
    leaf(1.05, o.head - 1.07);
  } else leaf(0.02, o.head - 0.04);
}

/** Laps wall pieces over each other by a millimetre, so no light shows through the joints. */
const snug = ({ x, y, z, w, d, h }: Box): Box => ({
  x: x - 1e-3,
  y: y - 1e-3,
  z: z - 1e-3,
  w: w + 2e-3,
  d: d + 2e-3,
  h: h + 2e-3,
});

function plasterSkins(b: Batch, wall: Wall) {
  if (wall.outward === 0) return;
  const inner: Wall = { ...wall, outward: 0 };
  for (const part of solidParts(wall, CEILING)) {
    const trimmed =
      wall.axis === "x"
        ? { ...part, x: wall.outward < 0 ? inner.at : inner.at - SKIN, w: SKIN }
        : { ...part, y: wall.outward < 0 ? inner.at : inner.at - SKIN, d: SKIN };
    b.box("room", snug(trimmed));
  }
}

export function slabs(b: Batch, holes: Rect[] = SLAB_HOLES) {
  for (const r of subtract(HOUSE, holes)) b.box("room", { ...r, z: -SLAB, h: SLAB - 0.02 });
  for (const core of CORES) b.box("room", { ...placeInCore(core, CORE_PARTS.lift), z: -0.1, h: 0.1 });
}

/** The pergola in the hole of this slab, seen from the flat below. */
function pergola(b: Batch) {
  const { x, y, w, d, leg } = PERGOLA;
  const base = -SLAB + 0.02;
  const ring = (inset: number): [number, number][] => [
    [x + inset, y + inset],
    [x + w - inset, y + inset],
    [x + w - inset, y + d - inset],
    [x + inset, y + d - inset],
  ];
  for (const r of pergolaRings())
    for (const half of [0, 1]) {
      // A ring that would pass the middle of the opening is cut off there.
      const cut = Math.max(0, r - w / 2);
      const from = half ? leg : cut;
      const to = half ? 2 * leg - cut : leg;
      const lower = ring(ringInset(r, from));
      const upper = ring(ringInset(r, to));
      for (let i = 0; i < 4; i++) {
        const j = (i + 1) % 4;
        b.quad(
          "slat",
          [lower[i]![0], base + from, lower[i]![1]],
          [lower[j]![0], base + from, lower[j]![1]],
          [upper[j]![0], base + to, upper[j]![1]],
          [upper[i]![0], base + to, upper[i]![1]],
        );
      }
    }
}

/** Stairs of one storey, from a height above the batch's base. */
function flight(b: Batch, core: Core, from: number, height: number) {
  const { flightUp, flightBack, halfLanding } = CORE_PARTS;
  const steps = FLIGHT_STEPS;
  const run = flightUp.d / steps;
  const rise = height / 2 / steps;
  const place = (r: Rect, z: number, h: number) =>
    b.box("stone", { ...placeInCore(core, r), z: from + z, h });
  for (let i = 0; i < steps; i++) {
    place({ ...flightUp, y: flightUp.y + i * run, d: run }, i * rise - 0.12, rise + 0.12);
    place(
      { ...flightBack, y: flightBack.y + (steps - 1 - i) * run, d: run },
      height / 2 + i * rise - 0.12,
      rise + 0.12,
    );
  }
  place(halfLanding, height / 2 - 0.15, 0.15);
}

export function coreFittings(b: Batch, core: Core, height: number, floor = 0) {
  for (const box of coreInner(core, height, floor)) b.box("room", box);
  const { lift } = CORE_PARTS;
  const at = (r: Rect, z: number, h: number, m: MaterialName) => b.box(m, { ...placeInCore(core, r), z, h });
  at({ x: 3.0, y: 16.36, w: 0.05, d: 0.05 }, 0, floor + 2.15, "brass");
  at({ x: 4.25, y: 16.36, w: 0.05, d: 0.05 }, 0, floor + 2.15, "brass");
  at({ x: 3.0, y: 16.36, w: 1.3, d: 0.05 }, floor + 2.1, 0.06, "brass");
  at({ x: lift.x + 0.03, y: lift.y + lift.d - 0.08, w: lift.w - 0.06, d: 0.03 }, floor + 0.9, 1.1, "metal");
  at({ x: lift.x + 0.03, y: lift.y + lift.d - 0.13, w: lift.w - 0.06, d: 0.04 }, floor + 0.82, 0.04, "brass");
  at({ x: lift.x + 0.5, y: lift.y + 0.6, w: 1.2, d: 1.1 }, height - 0.12, 0.03, "glow");
}

function facadeBands(b: Batch) {
  const t = 0.05;
  const o = OUTER_WALL;
  for (const [z, h] of [
    [-SLAB, SLAB + 0.12],
    [CEILING - 0.02, 0.12],
  ] as const) {
    b.box("plaster", { x: -o - t, y: -o - t, z, w: WIDTH + 2 * (o + t), d: t, h });
    b.box("plaster", { x: -o - t, y: DEPTH + o, z, w: WIDTH + 2 * (o + t), d: t, h });
    b.box("plaster", { x: -o - t, y: -o, z, w: t, d: DEPTH + 2 * o, h });
    b.box("plaster", { x: WIDTH + o, y: -o, z, w: t, d: DEPTH + 2 * o, h });
  }
}

/** The parts of one flat that stay the same whichever side the road is on. */
export function buildFlat(b: Batch, flat: 0 | 1) {
  slabs(b);
  floorFinish(b);
  wallTiles(b);
  if (flat) shaft(b);
  else pergola(b);
  lightRing(b, WELLS[flat]);
  foldingPanels(b);
  carvedWall(b);
  bedroomUnits(b);
  facadeBands(b);
  for (const wall of WALLS) {
    for (const part of solidParts(wall, CEILING)) b.box(wall.outward ? "earth" : "room", snug(part));
    plasterSkins(b, wall);
    for (const o of wall.openings)
      if (o.kind === "high") highWindow(b, wall, o);
      else if (o.kind === "grille") grilledWindow(b, wall, o);
      else if (o.kind === "window" || o.kind === "vent") windowUnit(b, wall, o);
      else innerUnit(b, wall, o);
  }
  for (const p of pillars(CEILING)) b.box("plaster", p);
  for (const core of CORES) {
    coreFittings(b, core, STOREY);
    flight(b, core, 0, STOREY);
  }
  b.box("plaster", { ...HOOD_DUCT, z: -SLAB, h: STOREY });
  coreArches(b);
}

const hob = FURNITURE.find((f) => f.kind === "hob")!;
export const HOOD_DUCT: Rect = { x: WIDTH + OUTER_WALL, y: hob.y + hob.d / 2 - 0.2, w: 0.28, d: 0.4 };

/** The lower flat's light well on its way through the upper flat, with carved lime plaster on its faces. */
function shaft(b: Batch) {
  for (const s of shaftWalls(PERGOLA, CEILING)) {
    b.box("plaster", { ...s, z: -SLAB, h: STOREY });
    b.box("carved", { ...grow(s, 0.015), z: 0.95, h: 2.2 });
  }
}

/** Carved lime plaster on the garden's north wall. */
function carvedWall(b: Batch) {
  b.box("carved", { x: 5, y: 5.76, z: 0.55, w: 3.9, d: 0.02, h: 1.55 });
}

/** A ring hung under the light well. One strip faces up to the ceiling and shaft, and a thin one shows below. */
function lightRing(b: Batch, well: Rect) {
  const { inner, outer, drop } = LIGHT_RING;
  const z = CEILING - drop;
  const ring = (m: MaterialName, from: number, to: number, at: number, h: number) => {
    for (const r of subtract(grow(well, to), [grow(well, from)])) b.box(m, { ...r, z: at, h });
  };
  ring("timber", inner, outer, z, 0.03);
  ring("timber", outer - 0.02, outer, z, 0.08);
  ring("timber", inner, inner + 0.02, z, 0.08);
  ring("gardenGlow", 0.13, 0.17, z + 0.035, 0.01);
  ring("gardenGlow", 0.14, 0.18, z - 0.006, 0.008);
  const rods = grow(well, 0.155);
  for (const x of [rods.x, rods.x + rods.w])
    for (const y of [rods.y, rods.y + rods.d])
      b.box("brass", { x, y, z: z + 0.03, w: 0.012, d: 0.012, h: drop - 0.03 });
}

/** Closed folding panels under the band window between the garden and the men's majlis. */
function foldingPanels(b: Batch) {
  const o = OPENINGS.find((o) => o.id === "mens-band")!;
  const panels = 6;
  const wide = (o.b - o.a) / panels;
  for (let i = 0; i < panels; i++)
    for (const y of [o.at - 0.1, o.at + 0.07]) {
      const x = o.a + i * wide;
      b.box("timber", { x: x + 0.01, y, z: 0, w: wide - 0.02, d: 0.03, h: o.sill - 0.05 });
      for (const [z, h] of [
        [0.15, 0.6],
        [0.9, 1.1],
      ] as const)
        b.box("cabinet", { x: x + 0.09, y: y - 0.008, z, w: wide - 0.18, d: 0.046, h });
    }
}

/** Lattice arches on the outer walls of the stair cores, lit from behind at night. */
function coreArches(b: Batch) {
  const width = 0.95;
  const frame = 0.14;
  for (const core of CORES)
    for (const [axis, at, centres] of [
      ["x", 0, [16.15, 19]],
      ["y", DEPTH, [1.15, 3.55]],
    ] as const)
      for (const c of centres) {
        const spot = placeInCore(
          core,
          axis === "x" ? { x: at, y: c, w: 0, d: 0 } : { x: c, y: at, w: 0, d: 0 },
        );
        const line = axis === "x" ? spot.x : spot.y;
        const out = line === 0 ? -1 : 1;
        const along = axis === "x" ? spot.y : spot.x;
        const outer = new THREE.Shape(pointedArch(width + 2 * frame, 1.45, 0.8 + frame).getPoints(16));
        outer.holes.push(
          new THREE.Path(
            pointedArch(width, 1.45, 0.8)
              .getPoints(16)
              .map((q) => q.setY(q.y * 0.97 + 0.07)),
          ),
        );
        const face = line + out * (OUTER_WALL + 0.03);
        const rim = new THREE.ExtrudeGeometry(outer, { depth: 0.07, bevelEnabled: false }).translate(
          0,
          0,
          -0.035,
        );
        b.add("plaster", stand(rim, axis, face, along, 0.35));
        const panel = new THREE.ShapeGeometry(new THREE.Shape(pointedArch(width, 1.45, 0.8).getPoints(16)));
        b.add("glow", stand(panel.clone(), axis, line + out * (OUTER_WALL + 0.004), along, 0.38));
        b.add("lattice", stand(panel, axis, line + out * (OUTER_WALL + 0.05), along, 0.38));
      }
}

/** Height to which walls that get wet are tiled. */
const TILED: Partial<Record<RoomKind, number>> = { wet: 2.1, kitchen: 1.5 };

function wallTiles(b: Batch) {
  for (const room of ROOMS) {
    const top = TILED[room.kind];
    if (!top) continue;
    for (const r of room.rects)
      for (const wall of WALLS) {
        const [near, far, a, c] =
          wall.axis === "x" ? [r.x, r.x + r.w, r.y, r.y + r.d] : [r.y, r.y + r.d, r.x, r.x + r.w];
        if (wall.at !== near && wall.at !== far) continue;
        const into = wall.at === near ? 1 : -1;
        const face = wall.at + into * (wall.outward ? SKIN : INNER_WALL / 2);
        for (const part of solidParts(wall, top)) {
          const h = Math.min(part.h, top - part.z);
          const [from, length] = wall.axis === "x" ? [part.y, part.d] : [part.x, part.w];
          const [start, end] = [Math.max(a, from), Math.min(c, from + length)];
          if (end <= start || h <= 0) continue;
          const skin = onWall(wall).box(start, end - start, face - (into < 0 ? 0.012 : 0), 0.012, part.z, h);
          b.box("wetTile", skin);
        }
      }
  }
}

const FINISH: Record<RoomKind, MaterialName> = {
  bed: "roomTile",
  wet: "wetTile",
  hall: "tile",
  garden: "tile",
  majlis: "roomTile",
  kitchen: "wetTile",
  core: "roomTile",
};

function floorFinish(b: Batch) {
  for (const room of ROOMS)
    for (const r of room.rects)
      for (const part of subtract(r, SLAB_HOLES)) b.box(FINISH[room.kind], { ...part, z: -0.02, h: 0.02 });
}

/** Pillars, arches and stair cores of the open ground floor. */
export function buildGround(b: Batch) {
  const height = FLATS[0] - SLAB;
  for (const p of pillars(height)) {
    b.box("plaster", p);
    b.box("stone", { x: p.x - 0.06, y: p.y - 0.06, z: 0, w: p.w + 0.12, d: p.d + 0.12, h: 0.75 });
  }
  const arch = (axis: "x" | "y", at: number, a: number, c: number) => {
    const clear = c - a - 0.35;
    const shape = new THREE.Shape();
    const half = (c - a) / 2;
    shape.moveTo(-half, 0);
    shape.lineTo(-half, height);
    shape.lineTo(half, height);
    shape.lineTo(half, 0);
    shape.closePath();
    shape.holes.push(pointedArch(clear, 2.05, 1.05));
    const g = new THREE.ExtrudeGeometry(shape, { depth: 0.3, bevelEnabled: false, curveSegments: 14 });
    g.translate(0, 0, -0.15);
    b.add("plaster", stand(g, axis, at, (a + c) / 2, 0));
  };
  for (const [a, c] of [
    [5.7, 9.3],
    [9.3, 14.9],
  ] as const)
    for (const x of [0, WIDTH]) arch("x", x, a, c);
  arch("x", 0, 0, 5.7);
  arch("x", WIDTH, 14.9, DEPTH);
  for (const [y, spans] of [
    [
      0,
      [
        [0, 4.8],
        [4.8, 9],
      ],
    ],
    [
      DEPTH,
      [
        [4.8, 10.2],
        [10.2, WIDTH],
      ],
    ],
  ] as const)
    for (const [a, c] of spans) arch("y", y, a, c);
  for (const core of CORES) {
    for (const w of coreWalls(core, height, true)) b.box("earth", w);
    coreFittings(b, core, height, EDGE_LEVEL);
    laneDoor(b, core);
    flight(b, core, CLIMBS[0][0], CLIMBS[0][1] - CLIMBS[0][0]);
  }
}

/** The front door of a core on its own side passage, open, between two lanterns. */
function laneDoor(b: Batch, core: Core) {
  const put = (m: MaterialName, x: number, y: number, z: number, w: number, d: number, h: number) =>
    b.box(m, { ...placeInCore(core, { x, y, w, d }), z, h });
  const { a, b: end, head } = LANE_DOOR;
  const face = HOUSE.x;
  const top = EDGE_LEVEL + head;
  for (const y of [a - 0.27, end]) put("plaster", face - 0.12, y, 0, 0.12, 0.27, top + 0.2);
  put("plaster", face - 0.16, a - 0.35, top, 0.16, end - a + 0.7, 0.4);
  const leaf: MaterialName = core.turned ? "cabinet" : "timber";
  for (const y of [a + 0.01, end - 0.07]) {
    put(leaf, 0, y, EDGE_LEVEL + 0.02, 0.54, 0.06, head - 0.04);
    for (let i = 0; i < 4; i++) put("brass", 0.24, y - 0.01, EDGE_LEVEL + 0.32 + i * 0.56, 0.06, 0.08, 0.06);
  }
  for (const y of [a - 0.5, end + 0.34]) {
    put("brass", face - 0.3, y, 2.2, 0.16, 0.16, 0.34);
    put("glow", face - 0.29, y + 0.01, 2.24, 0.14, 0.14, 0.26);
  }
}

/** Landings and ramps from the side passages up to the lane doors. */
export function buildLanes(b: Batch, road: Side) {
  for (const { landing, threshold, ramp, back } of laneEntries(road)) {
    b.box("stone", { ...landing, z: 0, h: EDGE_LEVEL });
    b.box("stone", { ...threshold, z: 0, h: EDGE_LEVEL });
    if (!ramp) continue;
    const { x, y, w, d } = ramp;
    const [near, far] = back ? [0, EDGE_LEVEL] : [EDGE_LEVEL, 0];
    b.quad("road", [x, far, y + d], [x + w, far, y + d], [x + w, near, y], [x, near, y]);
    for (const side of [x, x + w]) {
      const c: [Corner, Corner, Corner] = [
        [side, near, y],
        [side, far, y + d],
        [side, 0, back ? y + d : y],
      ];
      b.quad("stone", c[0], c[1], c[2], c[2]);
      b.quad("stone", c[2], c[1], c[0], c[0]);
    }
  }
}
