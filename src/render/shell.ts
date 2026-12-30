import { PRIVATE_TO, blindFaces } from "../blinds.ts";
import * as THREE from "three";
import {
  CEILING,
  CORES,
  CORE_PARTS,
  DEPTH,
  FLATS,
  OUTER_WALL,
  PERGOLA,
  ROOF,
  ROOMS,
  SLAB,
  STOREY,
  WIDTH,
  pergolaRings,
  placeInCore,
  ringInset,
  roomAt,
  type Core,
  type Opening,
  type Rect,
  type RoomKind,
} from "../plan.ts";
import { PARAPET, ROOF_TANKS, SLAB_HOLES, coreInner, coreWalls, pillars, subtract } from "../nav.ts";
import { WALLS, across, solidParts, type Box, type Wall } from "../walls.ts";
import { FURNITURE } from "../furniture.ts";
import { Batch, type Corner } from "./batch.ts";
import type { MaterialName } from "./materials.ts";

const SKIN = 0.025;

/** Maps wall coordinates to the plan: along the wall, across it, and up. */
function onWall(w: Wall) {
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

function pointedArch(width: number, spring: number, rise: number): THREE.Path {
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
function stand(g: THREE.BufferGeometry, axis: "x" | "y", at: number, along: number, z: number) {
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
    [o.a, length, o.sill, bar],
    [o.a, length, o.head - bar, bar],
  ] as const)
    b.box("timber", p.box(a, l, middle - 0.05, 0.1, z, h));

  const slatDepth = outerFace - out * 0.24;
  const top = Math.min(PRIVATE_TO, o.head);
  for (let z = o.sill + 0.02; z < top - 0.05; z += PERGOLA.spacing) {
    const leg = PERGOLA.leg;
    const d = [slatDepth, slatDepth + out * leg, slatDepth + out * 2 * leg] as const;
    const at = (depth: number, up: number, along: number) => p.corner(along, depth, z + up);
    b.quad("slat", at(d[0], leg, o.a), at(d[0], leg, o.b), at(d[1], 0, o.b), at(d[1], 0, o.a));
    b.quad("slat", at(d[1], 0, o.a), at(d[1], 0, o.b), at(d[2], leg, o.b), at(d[2], leg, o.a));
  }
  if (o.head > PRIVATE_TO)
    b.quad(
      "lattice",
      p.corner(o.a, slatDepth, PRIVATE_TO),
      p.corner(o.b, slatDepth, PRIVATE_TO),
      p.corner(o.b, slatDepth, o.head),
      p.corner(o.a, slatDepth, o.head),
    );

  const trim = 0.14;
  const face = out < 0 ? outerFace - 0.04 : outerFace;
  b.box("plaster", p.box(o.a - trim, trim, face, 0.04, o.sill - trim, o.head - o.sill + trim));
  b.box("plaster", p.box(o.b, trim, face, 0.04, o.sill - trim, o.head - o.sill + trim));
  b.box("plaster", p.box(o.a, length, face, 0.04, o.sill - trim, trim));
  b.box("plaster", p.box(o.a - trim, length + 2 * trim, face, 0.04, o.head, 0.09));

  if (o.kind !== "window" || roomAt(...insidePoint(w, o))?.kind === "hall") return;
  const c = (o.a + o.b) / 2;
  b.box("ceramic", p.box(c - 0.42, 0.84, out < 0 ? innerFace : innerFace - 0.21, 0.21, 2.42, 0.29));
  b.box("dark", p.box(c - 0.38, 0.76, out < 0 ? innerFace + 0.2 : innerFace - 0.215, 0.015, 2.43, 0.05));
  outdoorUnit(b, p, c, outerFace, out);
}

/** Outdoor AC unit behind a star screen, open at the top. */
function outdoorUnit(b: Batch, p: ReturnType<typeof onWall>, c: number, face: number, out: number) {
  const depth = (from: number, thick: number) => (out < 0 ? face - from - thick : face + from);
  b.box("tank", p.box(c - 0.4, 0.8, depth(0.05, 0.28), 0.28, 2.42, 0.52));
  b.box("timber", p.box(c - 0.52, 1.04, depth(0, 0.42), 0.42, 2.34, 0.05));
  for (const end of [-0.52, 0.48]) b.box("timber", p.box(c + end, 0.04, depth(0, 0.42), 0.42, 2.39, 0.64));
  const front = face + out * 0.4;
  b.quad(
    "lattice",
    p.corner(c - 0.5, front, 2.39),
    p.corner(c + 0.5, front, 2.39),
    p.corner(c + 0.5, front, 2.99),
    p.corner(c - 0.5, front, 2.99),
  );
  b.box("timber", p.box(c - 0.52, 1.04, depth(0.38, 0.04), 0.04, 2.99, 0.04));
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

  if (o.kind === "inner-window") {
    b.box("timber", p.box(o.a, length, from, t, o.sill - 0.04, 0.06));
    // A blind fills the middle of the wall, so its lattice moves to the public side.
    const screen = w.at - blindFaces(o) * 0.07;
    b.box("timber", p.box((o.a + o.b) / 2 - 0.02, 0.04, screen - 0.02, 0.04, o.sill, o.head - o.sill));
    b.quad(
      "lattice",
      p.corner(o.a, screen, o.sill),
      p.corner(o.b, screen, o.sill),
      p.corner(o.b, screen, o.sill + 0.7),
      p.corner(o.a, screen, o.sill + 0.7),
    );
    return;
  }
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
  const out = low?.kind === "wet" || (w.axis === "x" && low?.kind === "hall") ? 1 : -1;
  const wet = low?.kind === "wet" || o.id.startsWith("ensuite");
  const leaf = (z: number, h: number) => {
    if (wet && w.axis === "x") {
      const spare = o.id === "wc1-door" ? o.a - length - 0.02 : o.b + 0.02;
      b.box("timber", p.box(spare, length, w.at + 0.1, 0.045, z, h));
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

function slabs(b: Batch) {
  const outline: Rect = {
    x: -OUTER_WALL,
    y: -OUTER_WALL,
    w: WIDTH + 2 * OUTER_WALL,
    d: DEPTH + 2 * OUTER_WALL,
  };
  for (const r of subtract(outline, SLAB_HOLES)) b.box("room", { ...r, z: -SLAB, h: SLAB - 0.02 });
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

function flight(b: Batch, core: Core, height: number) {
  const { flightUp, flightBack, halfLanding } = CORE_PARTS;
  const steps = 10;
  const run = flightUp.d / steps;
  const rise = height / 2 / steps;
  const place = (r: Rect, z: number, h: number) => b.box("stone", { ...placeInCore(core, r), z, h });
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

function coreFittings(b: Batch, core: Core, height: number) {
  for (const box of coreInner(core, height)) b.box("room", box);
  const { lift } = CORE_PARTS;
  const at = (r: Rect, z: number, h: number, m: MaterialName) => b.box(m, { ...placeInCore(core, r), z, h });
  at({ x: 3.0, y: 15.66, w: 0.05, d: 0.05 }, 0, 2.15, "brass");
  at({ x: 4.25, y: 15.66, w: 0.05, d: 0.05 }, 0, 2.15, "brass");
  at({ x: 3.0, y: 15.66, w: 1.3, d: 0.05 }, 2.1, 0.06, "brass");
  at({ x: lift.x + 0.03, y: lift.y + lift.d - 0.08, w: lift.w - 0.06, d: 0.03 }, 0.9, 1.1, "metal");
  at({ x: lift.x + 0.03, y: lift.y + lift.d - 0.13, w: lift.w - 0.06, d: 0.04 }, 0.82, 0.04, "brass");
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

/** One flat's walls, floors and fittings that stay the same on both levels. */
export function buildFlat(b: Batch) {
  slabs(b);
  floorFinish(b);
  pergola(b);
  facadeBands(b);
  for (const wall of WALLS) {
    for (const part of solidParts(wall, CEILING)) b.box(wall.outward ? "earth" : "room", snug(part));
    plasterSkins(b, wall);
    for (const o of wall.openings)
      if (o.kind === "window" || o.kind === "vent") windowUnit(b, wall, o);
      else innerUnit(b, wall, o);
  }
  for (const p of pillars(CEILING)) b.box("plaster", p);
  for (const core of CORES) {
    coreFittings(b, core, STOREY);
    flight(b, core, STOREY);
  }
  ducts(b);
  coreArches(b);
}

const hob = FURNITURE.find((f) => f.kind === "hob")!;
const HOOD_DUCT: Rect = { x: hob.x + hob.w / 2 - 0.2, y: DEPTH + OUTER_WALL, w: 0.4, d: 0.28 };

/** Arched panels on the blank outer walls of the stair cores. */
function coreArches(b: Batch) {
  const width = 1.25;
  const frame = 0.14;
  for (const core of CORES)
    for (const [axis, at, centres] of [
      ["x", 0, [15.45, 17.95]],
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
        const panel = new THREE.ExtrudeGeometry(
          new THREE.Shape(pointedArch(width, 1.45, 0.8).getPoints(16)),
          {
            depth: 0.03,
            bevelEnabled: false,
          },
        ).translate(0, 0, -0.015);
        b.add("tile", stand(panel, axis, line + out * (OUTER_WALL + 0.005), along, 0.38));
      }
}

function ducts(b: Batch) {
  b.box("plaster", { ...HOOD_DUCT, z: -SLAB, h: STOREY });
  b.box("metal", { x: hob.x, y: DEPTH - 0.5, z: 1.65, w: hob.w, d: 0.5, h: 0.12 });
  b.box("metal", { x: hob.x + 0.22, y: DEPTH - 0.32, z: 1.77, w: hob.w - 0.44, d: 0.32, h: CEILING - 1.77 });
}

const FINISH: Record<RoomKind, MaterialName> = {
  bed: "floor",
  wet: "wetTile",
  hall: "tile",
  garden: "tile",
  majlis: "floor",
  kitchen: "wetTile",
  core: "stone",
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
    [5, 8.6],
    [8.6, 14.2],
  ] as const)
    for (const x of [0, WIDTH]) arch("x", x, a, c);
  arch("x", 0, 0, 5);
  arch("x", WIDTH, 14.2, DEPTH);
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
    for (const w of coreWalls(core, height)) b.box("earth", w);
    coreFittings(b, core, height);
  }
}

/** The first storey of stairs starts at the ground floor's edge level. */
export function buildGroundStairs(b: Batch) {
  for (const core of CORES) flight(b, core, STOREY);
}

export function buildRoof(b: Batch) {
  slabs(b);
  for (const r of subtract({ x: 0, y: 0, w: WIDTH, d: DEPTH }, SLAB_HOLES))
    b.box("stone", { ...r, z: -0.02, h: 0.02 });
  pergola(b);
  const o = OUTER_WALL;
  const parapet: Box[] = [
    { x: -o, y: -o, z: 0, w: WIDTH + 2 * o, d: o, h: PARAPET },
    { x: -o, y: DEPTH, z: 0, w: WIDTH + 2 * o, d: o, h: PARAPET },
    { x: -o, y: 0, z: 0, w: o, d: DEPTH, h: PARAPET },
    { x: WIDTH, y: 0, z: 0, w: o, d: DEPTH, h: PARAPET },
  ];
  for (const p of parapet) {
    b.box("earth", p);
    b.box("plaster", { x: p.x - 0.04, y: p.y - 0.04, z: PARAPET, w: p.w + 0.08, d: p.d + 0.08, h: 0.1 });
    const alongX = p.w > p.d;
    const length = alongX ? p.w : p.d;
    const count = Math.round(length / 0.9);
    for (let i = 0; i <= count; i++) {
      const at = (i / count) * (length - 0.36);
      for (const [k, h] of [
        [0, 0.16],
        [0.08, 0.32],
        [0.14, 0.46],
      ] as const) {
        const size = 0.36 - 2 * k;
        b.box(
          "plaster",
          alongX
            ? { x: p.x + at + k, y: p.y + 0.07, z: PARAPET + 0.1, w: size, d: 0.2, h }
            : { x: p.x + 0.07, y: p.y + at + k, z: PARAPET + 0.1, w: 0.2, d: size, h },
        );
      }
    }
  }
  for (const p of pillars(STOREY)) {
    b.box("plaster", p);
    b.box("plaster", {
      x: p.x - 0.07,
      y: p.y - 0.07,
      z: STOREY - 0.12,
      w: p.w + 0.14,
      d: p.d + 0.14,
      h: 0.12,
    });
  }
  for (const core of CORES) {
    for (const w of coreWalls(core, 2.6)) b.box("earth", w);
    coreFittings(b, core, 2.6);
    const lid = placeInCore(core, { x: -0.45, y: 14.05, w: 5.3, d: 5.6 });
    b.box("plaster", { ...lid, z: 2.6, h: 0.16 });
    b.box("timber", { ...placeInCore(core, { x: 1.2, y: 15.66, w: 1.2, d: 0.06 }), z: 0, h: 1.05 });
  }
  curb(b);
  gardenRoof(b);
  tanks(b);
  b.box("plaster", { ...HOOD_DUCT, z: -SLAB, h: PARAPET + 1.3 });
  b.box("metal", {
    x: HOOD_DUCT.x - 0.05,
    y: HOOD_DUCT.y - 0.05,
    z: PARAPET + 1.05,
    w: 0.5,
    d: 0.38,
    h: 0.1,
  });
  for (const [x, y] of [
    [0.3, 0.4],
    [0.3, 4.4],
    [0.3, 13.4],
    [5.2, 0.3],
    [13.2, 9.2],
  ] as const) {
    b.box("plaster", { x, y, z: 0, w: 0.3, d: 0.3, h: 1.4 });
    b.box("metal", { x: x - 0.05, y: y - 0.05, z: 1.4, w: 0.4, d: 0.4, h: 0.06 });
  }
}

function curb(b: Batch) {
  const { x, y, w, d } = PERGOLA;
  const t = 0.2;
  for (const r of subtract({ x: x - t, y: y - t, w: w + 2 * t, d: d + 2 * t }, [PERGOLA]))
    b.box("plaster", { ...r, z: 0, h: 0.6 });
}

const GARDEN_ROOF: Rect = { x: 4.1, y: 4.3, w: 6.8, d: 10.6 };
const GUTTER_Z = 2.72;
const EAVES_Z = 3.12;

/** Two slopes that fall to a gutter along the middle, open on all four sides. */
function gardenRoof(b: Batch) {
  const { x, y, w, d } = GARDEN_ROOF;
  const mid = x + w / 2;
  for (const [edge, gutter] of [
    [x, mid - 0.12],
    [x + w, mid + 0.12],
  ] as const) {
    const flat = (z: number): [Corner, Corner, Corner, Corner] => [
      [edge, EAVES_Z + z, y],
      [gutter, GUTTER_Z + z, y],
      [gutter, GUTTER_Z + z, y + d],
      [edge, EAVES_Z + z, y + d],
    ];
    const top = flat(0.09);
    const under = flat(0);
    b.quad("plaster", ...(edge < mid ? ([...top].reverse() as typeof top) : top));
    b.quad("timber", ...(edge < mid ? under : ([...under].reverse() as typeof under)));
    const fascia = edge < mid ? edge - 0.05 : edge;
    b.box("timber", { x: fascia, y, z: EAVES_Z - 0.12, w: 0.05, d, h: 0.26 });
  }
  b.box("brass", { x: mid - 0.13, y, z: GUTTER_Z - 0.08, w: 0.26, d, h: 0.1 });
  for (const by of [5, 8.6, 14.2])
    b.box("timber", { x: 4.4, y: by - 0.08, z: GUTTER_Z - 0.26, w: 6.2, d: 0.16, h: 0.18 });
  for (let i = 1; i < 12; i++) {
    const ry = y + (d * i) / 12;
    for (const [edge, side] of [
      [x, -1],
      [x + w, 1],
    ] as const) {
      const g = new THREE.BoxGeometry(w / 2, 0.08, 0.06);
      g.rotateZ(side * Math.atan2(EAVES_Z - GUTTER_Z, w / 2));
      g.translate((edge + mid) / 2, (EAVES_Z + GUTTER_Z) / 2 - 0.05, ry);
      b.add("timber", g);
    }
  }
}

function tanks(b: Batch) {
  const t = ROOF_TANKS;
  const mid = GARDEN_ROOF.x + GARDEN_ROOF.w / 2;
  const pipe = (from: THREE.Vector3, to: THREE.Vector3) => {
    const g = new THREE.CylinderGeometry(0.045, 0.045, from.distanceTo(to), 10);
    g.applyQuaternion(
      new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.clone().sub(from).normalize()),
    );
    const m = from.clone().add(to).multiplyScalar(0.5);
    b.add("brass", g.translate(m.x, m.y, m.z));
  };
  const v = (x: number, z: number, y: number) => new THREE.Vector3(x, z, y);
  pipe(v(mid, GUTTER_Z - 0.06, 8.45), v(4.8, GUTTER_Z - 0.3, 8.45));
  pipe(v(4.8, GUTTER_Z - 0.3, 8.45), v(1, 2.05, 8.45));
  pipe(v(1, 2.05, 8.45), v(1, 1.5, 8.45));
  b.box("metal", { x: 0.86, y: 8.3, z: 1.62, w: 0.28, d: 0.3, h: 0.3 });
  for (const y of [t.y + 0.7, t.y + 2.1]) {
    b.add("tank", new THREE.CylinderGeometry(0.62, 0.62, 1.05, 28).translate(1, 0.68, y));
    b.add("tank", new THREE.CylinderGeometry(0.2, 0.62, 0.16, 28).translate(1, 1.28, y));
    b.box("stone", { x: 0.35, y: y - 0.65, z: 0, w: 1.3, d: 1.3, h: 0.14 });
  }
  for (const x of [t.x - 0.1, t.x + t.w + 0.1])
    for (const y of [t.y - 0.1, t.y + t.d]) b.box("timber", { x, y, z: 0, w: 0.1, d: 0.1, h: 2.3 });
  for (let y = t.y - 0.3; y < t.y + t.d + 0.3; y += 0.14)
    b.box("timber", { x: t.x - 0.3, y, z: 2.3, w: t.w + 0.8, d: 0.09, h: 0.06 });
}

export const LEVEL_BASE = { ground: 0, flat1: FLATS[0], flat2: FLATS[1], roof: ROOF } as const;
