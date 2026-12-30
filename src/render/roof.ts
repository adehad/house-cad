import * as THREE from "three";
import {
  HEAD_TANK,
  PARAPET,
  ROOF_HOLES,
  ROOF_TANKS,
  coreWalls,
  pillars,
  shaftWalls,
  subtract,
} from "../nav.ts";
import {
  CLAY_BANKS,
  CORES,
  DEPTH,
  LANTERN,
  LANTERN_WALL,
  OUTER_WALL,
  SLAB,
  WELLS,
  WIDTH,
  placeInCore,
  type Rect,
} from "../plan.ts";
import type { Box } from "../walls.ts";
import type { Batch, Corner } from "./batch.ts";
import type { MaterialName } from "./materials.ts";
import { HOOD_DUCT, coreFittings, slabs } from "./shell.ts";

export function buildRoof(b: Batch) {
  slabs(b, ROOF_HOLES);
  for (const r of subtract({ x: 0, y: 0, w: WIDTH, d: DEPTH }, ROOF_HOLES))
    b.box("stone", { ...r, z: -0.02, h: 0.02 });
  parapet(b);
  for (const p of pillars(LANTERN.deck)) {
    const h = roofAt(p.x + p.w / 2) - 0.45;
    b.box("plaster", { ...p, h });
    b.box("plaster", { x: p.x - 0.07, y: p.y - 0.07, z: h - 0.12, w: p.w + 0.14, d: p.d + 0.14, h: 0.12 });
  }
  for (const core of CORES) {
    for (const w of coreWalls(core, 2.6)) b.box("earth", w);
    coreFittings(b, core, 2.6);
    const lid = placeInCore(core, { x: -0.45, y: 14.75, w: 5.3, d: 6.3 });
    b.box("plaster", { ...lid, z: 2.6, h: 0.16 });
    b.box("timber", { ...placeInCore(core, { x: 1.2, y: 16.36, w: 1.2, d: 0.06 }), z: 0, h: 1.05 });
  }
  solarRoof(b);
  sideSlats(b);
  lantern(b);
  tanks(b);
  b.box("plaster", { ...HOOD_DUCT, z: -SLAB, h: PARAPET + 1.3 });
  b.box("metal", {
    x: HOOD_DUCT.x - 0.05,
    y: HOOD_DUCT.y - 0.05,
    z: PARAPET + 1.05,
    w: HOOD_DUCT.w + 0.1,
    d: HOOD_DUCT.d + 0.1,
    h: 0.1,
  });
  for (const [x, y] of [
    [0.3, 0.4],
    [0.3, 4.4],
    [0.3, 14.1],
    [5.2, 0.3],
    [13.2, 9.9],
  ] as const) {
    b.box("plaster", { x, y, z: 0, w: 0.3, d: 0.3, h: 1.4 });
    b.box("metal", { x: x - 0.05, y: y - 0.05, z: 1.4, w: 0.4, d: 0.4, h: 0.06 });
  }
}

function parapet(b: Batch) {
  const o = OUTER_WALL;
  const walls: Box[] = [
    { x: -o, y: -o, z: 0, w: WIDTH + 2 * o, d: o, h: PARAPET },
    { x: -o, y: DEPTH, z: 0, w: WIDTH + 2 * o, d: o, h: PARAPET },
    { x: -o, y: 0, z: 0, w: o, d: DEPTH, h: PARAPET },
    { x: WIDTH, y: 0, z: 0, w: o, d: DEPTH, h: PARAPET },
  ];
  for (const p of walls) {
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
}

/** Height of the solar roof over the gutters. */
const LOW = 3.35;
const FALL = Math.tan((10 * Math.PI) / 180);
const OVERHANG = 0.3;
const COLUMNS = 5;
const ROWS = 12;
const PANEL = 1.16;
const WING = COLUMNS * PANEL;
const WEST = -OUTER_WALL - OVERHANG;
const EAST = WIDTH + OUTER_WALL + OVERHANG;
const NORTH = -OUTER_WALL - OVERHANG;
const SOUTH = DEPTH + OUTER_WALL + OVERHANG;
/** The gutters, along the inner edge of each wing. */
const GUTTERS = [WEST + WING, EAST - WING] as const;

/** Height of the solar roof at x. Both wings fall towards the middle, where the gutters collect rain. */
const roofAt = (x: number) => LOW + FALL * Math.max(0, GUTTERS[0] - x, x - GUTTERS[1]);

/** Whether a bay already has solar panels. The other bays have slats, which panels can replace later. */
const hasPanel = (wing: number, row: number) => (row + 2 * wing) % 4 < 2;

function solarRoof(b: Batch) {
  const deep = (SOUTH - NORTH) / ROWS;
  /** A board that follows the slope between two values of x. */
  const sloping = (m: MaterialName, x0: number, x1: number, y0: number, y1: number, z: number, h: number) => {
    const c = (x: number, y: number, up: number): Corner => [x, roofAt(x) + z + up, y];
    b.quad(m, c(x0, y0, h), c(x0, y1, h), c(x1, y1, h), c(x1, y0, h));
    b.quad(m, c(x0, y0, 0), c(x1, y0, 0), c(x1, y1, 0), c(x0, y1, 0));
    b.quad(m, c(x0, y1, 0), c(x1, y1, 0), c(x1, y1, h), c(x0, y1, h));
    b.quad(m, c(x0, y0, 0), c(x0, y0, h), c(x1, y0, h), c(x1, y0, 0));
    b.quad(m, c(x0, y0, 0), c(x0, y1, 0), c(x0, y1, h), c(x0, y0, h));
    b.quad(m, c(x1, y0, 0), c(x1, y0, h), c(x1, y1, h), c(x1, y1, 0));
  };
  for (const wing of [0, 1])
    for (let row = 0; row < ROWS; row++)
      for (let column = 0; column < COLUMNS; column++) {
        const x = (wing ? GUTTERS[1] : WEST) + column * PANEL;
        const y = NORTH + row * deep;
        // The lantern stands in place of the bays beside it.
        const inner = column === (wing ? 0 : COLUMNS - 1);
        if (inner && y + deep > LANTERN.y - 0.4 && y < LANTERN.y + LANTERN.d + 0.4) continue;
        if (hasPanel(wing, row)) {
          sloping("panel", x + 0.01, x + PANEL - 0.01, y + 0.01, y + deep - 0.01, 0, 0.035);
          sloping("metal", x + 0.01, x + PANEL - 0.01, y + 0.01, y + deep - 0.01, -0.03, 0.028);
        } else
          for (let k = 0; k < 7; k++) {
            const at = x + 0.02 + k * 0.166;
            b.box("slat", { x: at, y, z: roofAt(at) - 0.05, w: 0.1, d: deep, h: 0.05 });
          }
      }

  const [west, east] = GUTTERS;
  for (const [y0, y1] of [
    [NORTH, LANTERN.y - 0.8],
    [LANTERN.y + LANTERN.d + 0.8, SOUTH],
  ] as const)
    for (let x = west + 0.2; x < east - 0.2; x += 0.17)
      b.box("slat", { x, y: y0, z: LOW - 0.05, w: 0.1, d: y1 - y0, h: 0.05 });
  for (const x of [west, east - 0.18]) {
    b.box("metal", { x, y: NORTH, z: LOW - 0.17, w: 0.18, d: SOUTH - NORTH, h: 0.02 });
    for (const lip of [x, x + 0.16])
      b.box("metal", { x: lip, y: NORTH, z: LOW - 0.17, w: 0.02, d: SOUTH - NORTH, h: 0.14 });
  }
  for (const y of [0, 2.85, 5.7, 14.9, 17.75, DEPTH]) {
    sloping("timber", WEST, west, y - 0.07, y + 0.07, -0.26, 0.2);
    sloping("timber", east, EAST, y - 0.07, y + 0.07, -0.26, 0.2);
    b.box("timber", { x: west, y: y - 0.07, z: LOW - 0.4, w: east - west, d: 0.14, h: 0.2 });
  }
  for (const x of [0, 4.8, 10.2, WIDTH])
    b.box("timber", { x: x - 0.07, y: NORTH, z: roofAt(x) - 0.44, w: 0.14, d: SOUTH - NORTH, h: 0.18 });
}

/** Slats between the parapet and the solar roof. They lean outwards and up, and block level and falling views. */
function sideSlats(b: Batch) {
  const lean = 0.1;
  for (let z = PARAPET + 0.1; z < roofAt(WEST) - 0.3; z += lean) {
    if (z < roofAt(0) - 0.55)
      for (const [x, out] of [
        [0, -1],
        [WIDTH, 1],
      ] as const)
        b.quad(
          "slat",
          [x, z, 0],
          [x, z, DEPTH],
          [x + out * lean, z + lean, DEPTH],
          [x + out * lean, z + lean, 0],
        );
    for (const [y, out] of [
      [0, -1],
      [DEPTH, 1],
    ] as const) {
      const strip = (x0: number, x1: number) =>
        x1 > x0 &&
        b.quad(
          "slat",
          [x0, z, y],
          [x1, z, y],
          [x1, z + lean, y + out * lean],
          [x0, z + lean, y + out * lean],
        );
      // Above the gutters the slats stop where the falling roof meets them.
      const cut = Math.max(0, (z + 0.5 - LOW) / FALL);
      if (cut === 0) strip(0, WIDTH);
      else {
        strip(0, GUTTERS[0] - cut);
        strip(GUTTERS[1] + cut, WIDTH);
      }
    }
  }
}

/**
 * One raised room under a cloth. A Z-shaped wall gives each flat its own well and an opening at
 * both ends, where the wind comes in through a bank of wet clay tubes.
 */
function lantern(b: Batch) {
  const { x, y, w, d, deck, top } = LANTERN;
  const height = top - deck;
  for (const well of WELLS) for (const s of shaftWalls(well, deck)) b.box("plaster", s);
  for (const r of subtract(LANTERN, [...WELLS])) b.box("plaster", { ...r, z: deck - 0.06, h: 0.06 });

  const over = 0.45;
  const roof = { x: x - over, y: y - over, w: w + 2 * over, d: d + 2 * over };
  /** Height of the cloth, which is ridged along the middle and sags between its ribs. */
  const cloth = (px: number, py: number) => {
    const edge = 1 - Math.min(1, Math.abs((2 * (px - roof.x)) / roof.w - 1));
    const sag = Math.sin(Math.PI * ((((py - roof.y) / roof.d) * 4) % 1));
    return top + 0.24 + 0.6 * edge ** 1.2 - 0.1 * sag;
  };
  const [across, along] = [12, 24];
  for (let i = 0; i < across; i++)
    for (let k = 0; k < along; k++) {
      const at = (u: number, v: number): Corner => {
        const [px, py] = [roof.x + (u * roof.w) / across, roof.y + (v * roof.d) / along];
        return [px, cloth(px, py), py];
      };
      b.quad("cloth", at(i, k), at(i, k + 1), at(i + 1, k + 1), at(i + 1, k));
    }

  for (const part of LANTERN_WALL) {
    const long = part.d > part.w;
    const pieces = Math.ceil(Math.max(part.w, part.d) / 0.2);
    for (let i = 0; i < pieces; i++) {
      const q: Rect = long
        ? { ...part, y: part.y + (i * part.d) / pieces, d: part.d / pieces }
        : { ...part, x: part.x + (i * part.w) / pieces, w: part.w / pieces };
      b.box("plaster", {
        ...q,
        z: deck,
        h: Math.min(cloth(q.x, q.y), cloth(q.x + q.w, q.y + q.d)) - 0.02 - deck,
      });
    }
  }

  for (const side of [x, x + w - 0.1]) b.box("timber", { x: side, y, z: top, w: 0.1, d, h: 0.12 });
  for (const py of [y, y + d / 2 - 0.07, y + d - 0.14])
    for (const px of [x, x + w - 0.14])
      b.box("plaster", { x: px, y: py, z: deck - 0.1, w: 0.14, d: 0.14, h: height + 0.1 });
  const folds = 44;
  for (const side of [x + 0.05, x + w - 0.05])
    for (let i = 0; i < folds; i++) {
      const at = (k: number, z: number): Corner => [
        side + 0.025 * Math.sin(k * 1.3),
        z,
        y + 0.14 + (k * (d - 0.28)) / folds,
      ];
      b.quad("cloth", at(i, deck), at(i + 1, deck), at(i + 1, top), at(i, top));
    }

  for (const end of ["north", "south"] as const) lanternEnd(b, end);
  waterPipes(b);
}

function lanternEnd(b: Batch, end: "north" | "south") {
  const { x, y, w, d, deck, top } = LANTERN;
  const south = end === "south";
  const face = south ? y + d : y;
  const inward = south ? -1 : 1;
  b.box("timber", { x, y: face - 0.07, z: top - 0.02, w, d: 0.14, h: 0.14 });
  for (const bank of CLAY_BANKS.filter((c) => c.end === end)) {
    const deep = bank.rows * bank.pitch;
    const near = face + inward * 0.12;
    const tube = new THREE.CylinderGeometry(bank.tube / 2, bank.tube / 2, bank.height, 8, 1, true);
    for (let row = 0; row < bank.rows; row++)
      for (let i = 0; i < bank.across; i++)
        b.add(
          "clay",
          tube
            .clone()
            .translate(
              bank.x + ((i + 0.3 + (row % 2) * 0.4) * bank.w) / bank.across,
              (deck + top) / 2,
              near + inward * (row + 0.5) * bank.pitch,
            ),
        );
    for (const z of [deck, top - 0.06])
      b.box("clay", { x: bank.x, y: south ? near - deep : near, z, w: bank.w, d: deep, h: 0.06 });
    // Flaps hinge at the head. The north ones are drawn open and the south ones shut.
    const flaps = bank.w > 1 ? 2 : 1;
    for (let i = 0; i < flaps; i++) {
      const x0 = bank.x + (i * bank.w) / flaps + 0.01;
      const x1 = bank.x + ((i + 1) * bank.w) / flaps - 0.01;
      const hinge = face - inward * 0.08;
      if (south)
        b.box("slat", { x: x0, y: hinge, z: deck + 0.03, w: x1 - x0, d: 0.03, h: top - deck - 0.06 });
      else
        b.quad(
          "slat",
          [x0, top, hinge],
          [x1, top, hinge],
          [x1, top + 0.42, hinge - 0.75],
          [x0, top + 0.42, hinge - 0.75],
        );
    }
    if (bank.w < 1) continue;
    // Cloth closes the rest of the wide end.
    const [a, e] = south ? [bank.x + bank.w, x + w - 0.14] : [x + 0.14, bank.x];
    b.quad("cloth", [a, deck, face], [e, deck, face], [e, top, face], [a, top, face]);
  }
  // A smooth valley between the wings leads the wind to the opening.
  const eaves = south ? SOUTH : NORTH;
  b.box("plaster", {
    x: GUTTERS[0] + 0.18,
    y: Math.min(eaves, face),
    z: LOW + 0.005,
    w: GUTTERS[1] - GUTTERS[0] - 0.36,
    d: Math.abs(eaves - face),
    h: 0.02,
  });
}

/** Each flat has a pipe and a tap for its own clay, fed from a small tank above the tubes. */
function waterPipes(b: Batch) {
  const { x, y, w, d, deck, top } = LANTERN;
  const t = HEAD_TANK;
  b.box("tank", { ...t, z: top + 0.1, h: 0.5 });
  for (const px of [t.x, t.x + t.w - 0.08])
    for (const py of [t.y, t.y + t.d - 0.08])
      b.box("timber", { x: px, y: py, z: 0, w: 0.08, d: 0.08, h: top + 0.1 });
  const [west, east] = [WELLS[1].x - 0.19, WELLS[0].x + WELLS[0].w + 0.15];
  const tap = 12.3;
  for (const [px, run] of [
    [west, x + 0.3],
    [east, x + w - 0.34],
  ] as const) {
    b.box("brass", { x: px, y: tap, z: 1.1, w: 0.04, d: 0.04, h: deck - 1.2 });
    b.box("brass", {
      x: Math.min(px, run),
      y: tap,
      z: deck - 0.12,
      w: Math.abs(px - run) + 0.04,
      d: 0.04,
      h: 0.04,
    });
    b.box("brass", { x: run, y: y + 0.3, z: deck - 0.12, w: 0.04, d: d - 0.6, h: 0.04 });
    b.box("brass", { x: px - 0.04, y: tap - 0.04, z: 1.05, w: 0.12, d: 0.12, h: 0.1 });
  }
  b.box("brass", { x: t.x + t.w, y: t.y + 0.2, z: deck - 0.12, w: x + 0.34 - t.x - t.w, d: 0.04, h: 0.04 });
  b.box("brass", { x: t.x + t.w, y: t.y + 0.2, z: deck - 0.12, w: 0.04, d: 0.04, h: top + 0.2 - deck });
}

function tanks(b: Batch) {
  const t = ROOF_TANKS;
  const pipe = (from: THREE.Vector3, to: THREE.Vector3) => {
    const g = new THREE.CylinderGeometry(0.045, 0.045, from.distanceTo(to), 10);
    g.applyQuaternion(
      new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.clone().sub(from).normalize()),
    );
    const m = from.clone().add(to).multiplyScalar(0.5);
    b.add("brass", g.translate(m.x, m.y, m.z));
  };
  const v = (x: number, z: number, y: number) => new THREE.Vector3(x, z, y);
  // Rain runs from the east gutter under the lantern to the west one, and on to the tanks.
  const gutter = LOW - 0.2;
  const west = GUTTERS[0] + 0.09;
  const between = (WELLS[0].y + WELLS[0].d + WELLS[1].y) / 2;
  pipe(v(GUTTERS[1] - 0.09, gutter, between), v(west, gutter - 0.1, between));
  pipe(v(west, gutter, 8.3), v(west, 2.75, 8.3));
  pipe(v(west, 2.75, 8.3), v(1, 2.05, 8.3));
  pipe(v(1, 2.05, 8.3), v(1, 1.5, 8.3));
  b.box("metal", { x: 0.86, y: 8.15, z: 1.62, w: 0.28, d: 0.3, h: 0.3 });
  for (const y of [t.y + 0.7, t.y + 2.1]) {
    b.add("tank", new THREE.CylinderGeometry(0.62, 0.62, 1.05, 28).translate(1, 0.68, y));
    b.add("tank", new THREE.CylinderGeometry(0.2, 0.62, 0.16, 28).translate(1, 1.28, y));
    b.box("stone", { x: 0.35, y: y - 0.65, z: 0, w: 1.3, d: 1.3, h: 0.14 });
  }
}
