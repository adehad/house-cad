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
import { plant } from "./furnish.ts";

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
  BIKE_BAYS.forEach((r, i) => bike(b, r, i));
  car(b, CAR_BAY[road]);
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
    plant(
      b,
      wide ? r.x + at : r.x + r.w / 2 + side,
      wide ? r.y + r.d / 2 + side : r.y + at,
      top,
      0.5 + ((i + seed) % 3) * 0.16,
      i + seed,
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
    b.add("bark", new THREE.CylinderGeometry(0.04, 0.06, 1, 8).translate(x, z + 0.9, y));
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      b.add(
        "leaf",
        new THREE.IcosahedronGeometry(0.3, 1)
          .scale(1, 0.8, 1)
          .translate(x + Math.cos(a) * 0.24, z + 1.5 + (i % 2) * 0.18, y + Math.sin(a) * 0.24),
      );
    }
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
      plant(b, x + (i % 2 ? 0.2 : -0.2), y + (i < 2 ? 0.2 : -0.2), z + 0.4, 0.35, i);
  }
}

function bike(b: Batch, r: Rect, seed: number) {
  const y = r.y + r.d / 2;
  const z = groundLevel(r.x + r.w / 2, y);
  for (const x of [r.x + 0.35, r.x + r.w - 0.35]) {
    b.add("dark", new THREE.TorusGeometry(0.26, 0.055, 8, 22).translate(x, z + 0.32, y));
    b.add(
      "metal",
      new THREE.CylinderGeometry(0.06, 0.06, 0.1, 10).rotateX(Math.PI / 2).translate(x, z + 0.32, y),
    );
  }
  const colour = seed % 2 ? "paint" : "cabinet";
  b.box("dark", { x: r.x + 0.75, y: y - 0.13, w: 0.5, d: 0.26, z: z + 0.28, h: 0.32 });
  b.add(
    colour,
    new THREE.SphereGeometry(0.2, 14, 10).scale(1.4, 0.75, 0.75).translate(r.x + 1.22, z + 0.78, y),
  );
  b.box("dark", { x: r.x + 0.3, y: y - 0.12, w: 0.72, d: 0.24, z: z + 0.7, h: 0.09 });
  b.add(
    "metal",
    new THREE.CylinderGeometry(0.025, 0.025, 0.72, 8).rotateZ(0.42).translate(r.x + r.w - 0.5, z + 0.65, y),
  );
  b.box("dark", { x: r.x + r.w - 0.68, y: y - 0.34, w: 0.04, d: 0.68, z: z + 0.98, h: 0.035 });
}

/** A small pickup drawn along the longer side of its bay. */
function car(b: Batch, bay: Rect) {
  const along = bay.w > bay.d;
  const length = 4.1;
  const width = 1.62;
  const cx = bay.x + bay.w / 2;
  const cy = bay.y + bay.d / 2;
  const z = groundLevel(cx, cy);
  const put = (
    m: "linen" | "dark" | "metal",
    u: number,
    v: number,
    lu: number,
    lv: number,
    h0: number,
    h: number,
  ) =>
    b.box(
      m,
      along
        ? { x: cx + u, y: cy + v, w: lu, d: lv, z: z + h0, h }
        : { x: cx + v, y: cy + u, w: lv, d: lu, z: z + h0, h },
    );
  const l = length / 2;
  const w = width / 2;
  put("linen", -l, -w, length, width, 0.36, 0.48);
  put("linen", -0.75, -w + 0.06, 1.5, width - 0.12, 1.36, 0.08);
  put("dark", -0.72, -w + 0.1, 1.44, width - 0.2, 0.84, 0.52);
  put("dark", 0.85, -w + 0.1, l - 0.95, width - 0.2, 0.78, 0.07);
  put("metal", -l - 0.06, -w + 0.05, 0.08, width - 0.1, 0.34, 0.14);
  put("metal", l - 0.02, -w + 0.05, 0.08, width - 0.1, 0.34, 0.14);
  for (const u of [-1.25, 1.25])
    for (const v of [-w + 0.08, w - 0.08]) {
      const g = new THREE.CylinderGeometry(0.33, 0.33, 0.2, 20);
      if (along) g.rotateX(Math.PI / 2);
      else g.rotateZ(Math.PI / 2);
      b.add("dark", g.translate(along ? cx + u : cx + v, z + 0.33, along ? cy + v : cy + u));
    }
}

const random = (seed: number) => {
  let s = seed;
  return () => (s = (s * 48271) % 2147483647) / 2147483647;
};

function palm(b: Batch, x: number, y: number, height: number, seed: number) {
  const lean = Math.sin(seed) * 0.5;
  for (let i = 0; i < 6; i++) {
    const g = new THREE.CylinderGeometry(0.13 - i * 0.008, 0.16 - i * 0.008, height / 6 + 0.03, 8);
    b.add("bark", g.translate(x + lean * (i / 6) ** 2, (height * (i + 0.5)) / 6, y));
  }
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2 + seed;
    const rise = i % 2 ? 0.75 : 0.25;
    const points: number[] = [];
    let previous: [number, number, number] = [0, 0, 0.05];
    for (let s = 1; s <= 5; s++) {
      const t = s / 5;
      const next: [number, number, number] = [
        t * 2.1,
        rise * t * 1.6 - t * t * 1.9,
        0.3 * Math.sin(Math.PI * Math.min(1, t * 0.9 + 0.1)),
      ];
      const [x0, h0, w0] = previous;
      const [x1, h1, w1] = next;
      const sag = 0.12;
      for (const k of [-1, 1])
        points.push(
          x0,
          h0,
          0,
          x1,
          h1,
          0,
          x1,
          h1 - sag,
          k * w1,
          x0,
          h0,
          0,
          x1,
          h1 - sag,
          k * w1,
          x0,
          h0 - sag,
          k * w0,
        );
      previous = next;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
    g.rotateY(a);
    g.translate(x + lean, height, y);
    g.computeVertexNormals();
    b.add("frond", g);
  }
}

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
    palm(b, x, y, height, planted++);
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
