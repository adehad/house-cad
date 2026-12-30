import * as THREE from "three";
import {
  CAR_BAY,
  DEPTH,
  EDGE_LEVEL,
  GROUND_GARDEN,
  OUTER_WALL,
  RAMPS,
  SIDE_STRIP,
  WIDTH,
  groundLevel,
  type Rect,
  type Side,
} from "../plan.ts";
import { BIKE_BAYS, edgePlanting } from "../nav.ts";
import { Batch, type Corner } from "./batch.ts";

/** The sloping floor, planting, ramps and parking of one plot. */
export function buildPlot(b: Batch, road: Side) {
  const step = 0.6;
  const o = OUTER_WALL;
  for (let x = -o; x < WIDTH + o - 0.01; x += step)
    for (let y = -o; y < DEPTH + o - 0.01; y += step) {
      const x1 = Math.min(x + step, WIDTH + o);
      const y1 = Math.min(y + step, DEPTH + o);
      const at = (px: number, py: number): Corner => [px, groundLevel(px, py), py];
      b.quad("stone", at(x, y), at(x, y1), at(x1, y1), at(x1, y));
    }
  for (const [x, y, w, d] of [
    [-o, -o, WIDTH + 2 * o, 0.02],
    [-o, DEPTH + o - 0.02, WIDTH + 2 * o, 0.02],
    [-o, -o, 0.02, DEPTH + 2 * o],
    [WIDTH + o - 0.02, -o, 0.02, DEPTH + 2 * o],
  ] as const)
    b.box("stone", { x, y, w, d, z: 0, h: EDGE_LEVEL });

  for (const r of RAMPS[road]) {
    const h = EDGE_LEVEL + 0.004;
    const [x0, x1, y0, y1] = [r.x, r.x + r.w, r.y, r.y + r.d];
    const z = { A: [0, h, h, 0], B: [0, 0, h, h], C: [h, 0, 0, h], D: [h, h, 0, 0] }[r.side] as number[];
    const c: [Corner, Corner, Corner, Corner] = [
      [x0, z[0]!, y0],
      [x1, z[1]!, y0],
      [x1, z[2]!, y1],
      [x0, z[3]!, y1],
    ];
    b.quad("road", c[3], c[2], c[1], c[0]);
    for (let i = 0; i < 4; i++) {
      const p = c[i]!;
      const q = c[(i + 1) % 4]!;
      b.quad("stone", p, q, [q[0], 0, q[2]], [p[0], 0, p[2]]);
      b.quad("stone", [p[0], 0, p[2]], [q[0], 0, q[2]], q, p);
    }
  }
  edgePlanting(road).forEach((r, i) => bed(b, r, EDGE_LEVEL + 0.35, i));
  garden(b);
  for (const r of BIKE_BAYS) {
    const [x, y] = [r.x + r.w / 2, r.y + r.d / 2];
    b.model("motorbike", x, y, groundLevel(x, y));
  }
  const bay = CAR_BAY[road];
  const [x, y] = [bay.x + bay.w / 2, bay.y + bay.d / 2];
  b.model("car", x, y, groundLevel(x, y), bay.w > bay.d ? 0 : Math.PI / 2);
}

function bed(b: Batch, r: Rect, top: number, seed: number) {
  b.box("plaster", { ...r, z: 0, h: top });
  b.box("soil", { x: r.x + 0.08, y: r.y + 0.08, w: r.w - 0.16, d: r.d - 0.16, z: top, h: 0.01 });
  const along = Math.max(r.w, r.d);
  const count = Math.round(along / 0.45);
  for (let i = 0; i < count; i++) {
    const at = ((i + 0.5) / count) * along;
    const side = (i % 2 ? 0.12 : -0.12) as number;
    const wide = r.w > r.d;
    b.model(
      "plant",
      wide ? r.x + at : r.x + r.w / 2 + side,
      wide ? r.y + r.d / 2 + side : r.y + at,
      top,
      (i + seed) * 2.4,
      0.95 + ((i + seed) % 3) * 0.2,
    );
  }
}

const TREES = [0.75, GROUND_GARDEN.w - 0.75].flatMap((x) =>
  [0.75, GROUND_GARDEN.d - 0.75].map((y) => [GROUND_GARDEN.x + x, GROUND_GARDEN.y + y] as const),
);
/** The middle of each garden tree's string of lights. */
export const LANTERNS = TREES.map(([x, y]) => new THREE.Vector3(x, 2, y));

function garden(b: Batch) {
  const g = GROUND_GARDEN;
  const z = 0.5;
  const kerb = 0.18;
  b.box("tile", { ...g, z: z - 0.1, h: 0.11 });
  for (const r of [
    { x: g.x, y: g.y, w: g.w, d: kerb },
    { x: g.x, y: g.y + g.d - kerb, w: g.w, d: kerb },
    { x: g.x, y: g.y, w: kerb, d: g.d },
    { x: g.x + g.w - kerb, y: g.y, w: kerb, d: g.d },
  ])
    b.box("plaster", { ...r, z, h: 0.02 });
  const cx = g.x + g.w / 2;
  const cy = g.y + g.d / 2;
  for (const [turn, h] of [
    [0, 0.34],
    [Math.PI / 4, 0.34],
  ] as const) {
    const basin = new THREE.BoxGeometry(1.7, h, 1.7);
    basin.rotateY(turn);
    b.add("tile", basin.translate(cx, z + h / 2, cy));
    const water = new THREE.BoxGeometry(1.45, 0.02, 1.45);
    water.rotateY(turn);
    b.add("water", water.translate(cx, z + h, cy));
  }
  b.add("plaster", new THREE.CylinderGeometry(0.09, 0.14, 0.5, 12).translate(cx, z + 0.5, cy));
  b.add("plaster", new THREE.CylinderGeometry(0.34, 0.12, 0.1, 20).translate(cx, z + 0.78, cy));
  b.add("water", new THREE.CylinderGeometry(0.3, 0.3, 0.02, 20).translate(cx, z + 0.83, cy));
  for (const [x, y] of TREES) {
    b.box("plaster", { x: x - 0.4, y: y - 0.4, w: 0.8, d: 0.8, z, h: 0.4 });
    b.box("soil", { x: x - 0.34, y: y - 0.34, w: 0.68, d: 0.68, z: z + 0.4, h: 0.01 });
    b.model("tree", x, y, z + 0.37, x * 2 + y, 0.7);
    for (let i = 0; i < 6; i++)
      b.add(
        "glow",
        new THREE.SphereGeometry(0.045, 8, 6).translate(
          x + Math.cos(i) * 0.46,
          z + 1.4 + (i % 3) * 0.13,
          y + Math.sin(i) * 0.46,
        ),
      );
    for (let i = 0; i < 4; i++)
      b.model("plant", x + (i % 2 ? 0.2 : -0.2), y + (i < 2 ? 0.2 : -0.2), z + 0.4, i * 1.7, 0.5);
  }
}

const random = (seed: number) => {
  let s = seed;
  return () => (s = (s * 48271) % 2147483647) / 2147483647;
};

/** The road, the wadi floor, palms and the cliffs of the plateau. */
export function buildLandscape(b: Batch, road: Side) {
  const cx = WIDTH / 2;
  const cy = DEPTH / 2;
  const plain = new THREE.PlaneGeometry(900, 900, 1, 1).rotateX(-Math.PI / 2).translate(cx, -0.04, cy);
  b.add("sand", plain);
  const front = OUTER_WALL + 3.6;
  const along: Rect =
    road === "D"
      ? { x: cx - 200, y: DEPTH + front, w: 400, d: 6 }
      : { x: WIDTH + front, y: cy - 200, w: 6, d: 400 };
  b.box("road", { ...along, z: -0.03, h: 0.035 });

  const r = random(97);
  let planted = 0;
  while (planted < 46) {
    const x = cx + (r() - 0.5) * 120;
    const y = cy + (r() - 0.5) * 120;
    const height = 5 + r() * 5;
    const near = Math.abs(x - cx) < 26 + SIDE_STRIP && Math.abs(y - cy) < 34;
    const onRoad = road === "D" ? Math.abs(y - along.y - 3) < 5 : Math.abs(x - along.x - 3) < 5;
    if (near || onRoad) continue;
    b.model("palm", x, y, 0, planted++, height / 7);
  }
  cliffs(b);
}

function cliffs(b: Batch) {
  const steps = 150;
  const wave = (a: number, k: number, p: number) => Math.sin(a * k + p);
  const base = (a: number) =>
    235 + 38 * wave(a, 3, 1) + 20 * wave(a, 7, 2) + 11 * wave(a, 17, 0.4) + 5 * wave(a, 41, 1);
  const top = (a: number) => 46 + 7 * wave(a, 2, 0.5) + 3 * wave(a, 9, 1);
  // Each profile point is [distance beyond the foot, share of full height].
  const profile = [
    [0, 0],
    [26, 0.34],
    [30, 0.62],
    [37, 0.66],
    [40, 1],
    [190, 1.04],
  ] as const;
  const at = (i: number, k: number): Corner => {
    const a = ((i % steps) / steps) * Math.PI * 2;
    const [out, share] = profile[k]!;
    const radius = base(a) + out + (k > 0 && k < 5 ? 3 * wave(a, 53 + k * 7, k) : 0);
    return [WIDTH / 2 + Math.cos(a) * radius, top(a) * share - 0.1, DEPTH / 2 + Math.sin(a) * radius];
  };
  for (let i = 0; i < steps; i++)
    for (let k = 0; k + 1 < profile.length; k++)
      b.quad("rock", at(i + 1, k), at(i + 1, k + 1), at(i, k + 1), at(i, k));
}
