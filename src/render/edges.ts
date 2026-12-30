import { PRIVATE_TO } from "../blinds.ts";
import {
  BALCONY,
  HOUSE,
  LEDGE_SLATS,
  RAIL,
  SIDES,
  balconyRails,
  edgeDepth,
  facesNeighbour,
  onSide,
  outline,
  sideLength,
} from "../outside.ts";
import { subtract } from "../nav.ts";
import { CEILING, OUTER_WALL, PERGOLA, SLAB, isBalconyDoor, type Opening, type Side } from "../plan.ts";
import { WALLS, across, type Box, type Wall } from "../walls.ts";
import type { Batch, Corner } from "./batch.ts";
import type { MaterialName } from "./materials.ts";
import { onWall } from "./shell.ts";

/** Balconies, ledges and window screens of one flat, which depend on the side the road is on. */
export function buildEdges(b: Batch, road: Side) {
  for (const side of SIDES)
    if (edgeDepth(road, side) === BALCONY) balcony(b, side);
    else ledge(b, road, side);
  for (const s of balconyRails(road).screens) endScreen(b, s);
  for (const r of subtract(outline(road), [HOUSE])) {
    const deep = Math.min(r.w, r.d) > BALCONY - 0.01;
    const h = deep ? SLAB : 0.16;
    b.box("plaster", { ...r, z: -h, h });
  }
  for (const wall of WALLS)
    for (const o of wall.openings)
      if (facesNeighbour(road, o)) ledgeSlats(b, wall, o);
      else if ((o.kind === "window" && !isBalconyDoor(o)) || o.kind === "vent") bentSlats(b, wall, o);
}

/** The top slab carried out over the balconies and ledges below. */
export function buildEaves(b: Batch, road: Side) {
  for (const r of subtract(outline(road), [HOUSE])) b.box("plaster", { ...r, z: -SLAB, h: SLAB });
}

/** A flat face standing along a side of the house. */
function face(
  b: Batch,
  m: MaterialName,
  side: Side,
  from: number,
  length: number,
  away: number,
  z: number,
  h: number,
) {
  const r = onSide(side, from, length, away, 0);
  const c = (end: boolean, up: number): Corner => [r.x + (end ? r.w : 0), z + up, r.y + (end ? r.d : 0)];
  b.quad(m, c(false, 0), c(true, 0), c(true, h), c(false, h));
}

/** Posts, a pierced rail, a slatted shutter over half of each bay and a pierced plaster frieze. */
function balcony(b: Batch, side: Side) {
  const length = sideLength(side);
  const bays = Math.round(length / 2.6);
  const post = RAIL.thick;
  const line = BALCONY - post;
  const step = (length - post) / bays;
  const put = (m: MaterialName, from: number, l: number, away: number, t: number, z: number, h: number) =>
    b.box(m, { ...onSide(side, from, l, away, t), z, h });
  put("plaster", 0, length, BALCONY - 0.02, 0.06, -SLAB - 0.04, SLAB + 0.08);
  for (let i = 0; i <= bays; i++) {
    put("plaster", i * step, post, line, post, 0, CEILING);
    if (i === bays) continue;
    const from = i * step + post;
    const clear = step - post;
    put("timber", from, clear, line + 0.05, 0.08, 1.05, 0.07);
    put("timber", from, clear, line + 0.05, 0.08, 0.06, 0.06);
    face(b, "lattice", side, from, clear, line + 0.09, 0.12, 0.93);
    const shutter = from + (i % 2 ? clear / 2 : 0);
    for (let z = 1.18; z < 2.5; z += 0.11) put("slat", shutter, clear / 2, line + 0.06, 0.05, z, 0.055);
    for (const edge of [shutter, shutter + clear / 2 - 0.05])
      put("timber", edge, 0.05, line + 0.05, 0.07, 1.12, 1.45);
    put("plaster", from, clear, line + 0.04, 0.1, CEILING - 0.34, 0.06);
    face(b, "stucco", side, from, clear, line + 0.09, CEILING - 0.28, 0.28);
  }
}

/** A shelf that shades the wall below it, with a pierced plaster edge. Bedroom AC units stand on it. */
function ledge(b: Batch, road: Side, side: Side) {
  const depth = edgeDepth(road, side);
  const length = sideLength(side);
  face(b, "stucco", side, 0, length, depth - 0.02, -0.42, 0.26);
  const units = { A: [6.8, 10.4], B: [], C: [6.6], D: [] }[side];
  for (const y of units) {
    const from = y - HOUSE.y - 0.4;
    b.box("tank", { ...onSide(side, from, 0.8, 0.1, 0.28), z: 0.05, h: 0.52 });
    face(b, "lattice", side, from - 0.15, 1.1, depth - 0.04, 0, 0.75);
    b.box("timber", { ...onSide(side, from - 0.15, 1.1, depth - 0.06, 0.04), z: 0.75, h: 0.04 });
  }
}

function endScreen(b: Batch, s: Box) {
  b.box("plaster", { ...s, h: 0.16 });
  b.box("plaster", { ...s, z: s.h - 0.1, h: 0.1 });
  b.box("carved", { ...s, x: s.x + 0.02, w: s.w - 0.04, z: 0.16, h: s.h - 0.26 });
}

/** Slats hung from the ledge in front of a window that looks at the house next door. */
function ledgeSlats(b: Batch, w: Wall, o: Opening) {
  const p = onWall(w);
  const out = w.outward;
  const [lo, hi] = across(w);
  const wallFace = out < 0 ? lo : hi;
  const { spacing, leg } = LEDGE_SLATS;
  const away = 0.46;
  const [a, e] = [o.a - 0.2, o.b + 0.2];
  const low = Math.max(0.05, o.sill - 0.2);
  const top = o.head + 0.42;
  const at = (along: number, d: number, z: number) => p.corner(along, wallFace + out * d, z);
  for (let z = low; z < top - leg; z += spacing)
    b.quad("slat", at(a, away, z), at(e, away, z), at(e, away + leg, z + leg), at(a, away + leg, z + leg));
  const box = (from: number, l: number, d: number, t: number, z: number, h: number) =>
    b.box("timber", p.box(from, l, out < 0 ? wallFace - d - t : wallFace + d, t, z, h));
  for (const q of [a - 0.05, e]) box(q, 0.05, away, 0.1, low - 0.05, top - low + 0.09);
  for (const z of [low - 0.05, top]) {
    box(a, e - a, away, 0.1, z, 0.05);
    for (const q of [a, e - 0.04]) box(q, 0.04, 0, away, z, 0.04);
  }
}

/** Bent slats up to eye level inside the wall's thickness, and a lattice above them. */
function bentSlats(b: Batch, w: Wall, o: Opening) {
  const p = onWall(w);
  const out = w.outward;
  const [lo, hi] = across(w);
  const depth = (out < 0 ? lo : hi) - out * (OUTER_WALL - 0.11);
  const { spacing, leg } = PERGOLA;
  for (let z = o.sill + 0.02; z < Math.min(PRIVATE_TO, o.head) - 0.05; z += spacing) {
    const at = (bend: number, up: number, along: number) => p.corner(along, depth + out * bend * leg, z + up);
    b.quad("slat", at(0, leg, o.a), at(0, leg, o.b), at(1, 0, o.b), at(1, 0, o.a));
    b.quad("slat", at(1, 0, o.a), at(1, 0, o.b), at(2, leg, o.b), at(2, leg, o.a));
  }
  b.quad(
    "lattice",
    p.corner(o.a, depth, PRIVATE_TO),
    p.corner(o.b, depth, PRIVATE_TO),
    p.corner(o.b, depth, o.head),
    p.corner(o.a, depth, o.head),
  );
}
