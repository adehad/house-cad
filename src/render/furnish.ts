import * as THREE from "three";
import { CEILING, PERGOLA, ROOMS } from "../plan.ts";
import { BLADES, DRAINS, FANS, FOOT_LIGHTS, LIGHTS, PASSAGES, type Light } from "../fittings.ts";
import { furnitureOf, type Furniture } from "../furniture.ts";
import { Batch } from "./batch.ts";
import type { MaterialName } from "./materials.ts";
import { pointedArch, stand } from "./shell.ts";

type Local = (
  m: MaterialName,
  u: number,
  v: number,
  z: number,
  lu: number,
  lv: number,
  h: number,
  shape?: "box" | "cushion",
) => void;

/** Lets a piece be drawn with v = 0 at its back edge and u along it. */
function local(b: Batch, f: Furniture): { put: Local; length: number; depth: number } {
  const sideways = f.back === "A" || f.back === "C";
  const length = sideways ? f.d : f.w;
  const depth = sideways ? f.w : f.d;
  return {
    length,
    depth,
    put(m, u, v, z, lu, lv, h, shape = "box") {
      const from = f.back === "C" ? f.x + f.w - v - lv : f.back === "D" ? f.y + f.d - v - lv : v;
      b[shape](
        m,
        sideways
          ? { x: f.back === "A" ? f.x + v : from, y: f.y + u, z: f.z + z, w: lv, d: lu, h }
          : { x: f.x + u, y: f.back === "B" ? f.y + v : from, z: f.z + z, w: lu, d: lv, h },
      );
    },
  };
}

/** The turn that faces a model away from the wall behind it. */
const FACING = { A: Math.PI / 2, B: 0, C: -Math.PI / 2, D: Math.PI };

/** Height of the bowl above the foot of the basin model, which is the end of its drain. */
const BOWL = 0.144;

const draw: Record<Furniture["kind"], (b: Batch, f: Furniture) => void> = {
  bed(b, f) {
    const { put, length, depth } = local(b, f);
    const top = f.h - 0.2;
    put("timber", 0, 0, top - 0.12, length, depth, 0.12);
    for (const u of [0, length - 0.07])
      for (const v of [0, depth - 0.07]) put("timber", u, v, 0, 0.07, 0.07, top);
    const drawers = length > 1.2 ? 3 : 2;
    if (!f.transfer)
      for (let i = 0; i < drawers; i++)
        put(
          "cabinet",
          0.1,
          0.12 + (i * (depth - 0.24)) / drawers,
          0.04,
          length - 0.2,
          (depth - 0.24) / drawers - 0.04,
          top - 0.2,
        );
    put("timber", 0, 0, 0, length, 0.05, f.h + 0.45);
    put("linen", 0.03, 0.05, top, length - 0.06, depth - 0.08, 0.2);
    put("cushion", 0.01, depth * 0.52, top + 0.03, length - 0.02, depth * 0.45, 0.19);
    const pillows = length > 1.2 ? 2 : 1;
    for (let i = 0; i < pillows; i++)
      put("pillow", (length / pillows) * i + 0.14, 0.12, f.h, length / pillows - 0.28, 0.36, 0.13, "cushion");
  },
  desk(b, f) {
    const { put, length, depth } = local(b, f);
    put("timber", 0, 0, 0, length, depth, f.h);
    put("brass", 0.05, 0.02, -0.5, 0.03, 0.03, 0.5);
    put("brass", length - 0.08, 0.02, -0.5, 0.03, 0.03, 0.5);
  },
  ledge(b, f) {
    b.box("timber", f);
  },
  wardrobe(b, f) {
    const { put, length, depth } = local(b, f);
    put("timber", 0, 0, 0, length, depth, f.h);
    const doors = Math.max(2, Math.round(length / 0.55));
    for (let i = 0; i < doors; i++) {
      const w = length / doors;
      put("room", i * w + 0.07, depth, 0.14, w - 0.14, 0.012, f.h - 0.28);
      put("cabinet", i * w + 0.13, depth + 0.01, 0.95, w - 0.26, 0.012, f.h - 1.2);
      put("brass", i % 2 ? i * w + 0.02 : (i + 1) * w - 0.05, depth, 1.05, 0.03, 0.03, 0.18);
    }
  },
  majlis(b, f) {
    const { put, length, depth } = local(b, f);
    put("timber", 0, 0, 0, length, depth, 0.14);
    const seats = Math.max(1, Math.round(length / 0.85));
    const w = length / seats;
    for (let i = 0; i < seats; i++) {
      put("cushion", i * w + 0.01, 0, 0.14, w - 0.02, depth, f.h - 0.16, "cushion");
      put("cushion", i * w + 0.02, 0, f.h - 0.02, w - 0.04, 0.17, 0.38, "cushion");
      if (i % 2) put("pillow", i * w - 0.2, 0.16, f.h, 0.4, 0.16, 0.32, "cushion");
    }
  },
  worktop(b, f) {
    const { put, length, depth } = local(b, f);
    put("dark", 0, 0, 0, length, depth - 0.06, 0.09);
    put("cabinet", 0, 0, 0.09, length, depth - 0.02, f.h - 0.12);
    put("counter", 0, 0, f.h - 0.03, length, depth, 0.035);
    const doors = Math.round(length / 0.5);
    for (let i = 0; i < doors; i++)
      put("brass", ((i + 0.5) * length) / doors - 0.07, depth - 0.02, f.h - 0.14, 0.14, 0.02, 0.02);
  },
  hob(b, f) {
    b.box("dark", f);
    for (const [u, v] of [
      [0.25, 0.3],
      [0.75, 0.3],
      [0.25, 0.72],
      [0.75, 0.72],
    ] as const)
      b.add(
        "metal",
        new THREE.CylinderGeometry(0.08, 0.08, 0.015, 20).translate(f.x + f.w * u, f.z + 0.03, f.y + f.d * v),
      );
  },
  /** A plaster hearth over the hob, whose cheeks and tapered hood hold the smoke until it leaves by the duct. */
  hearth(b, f) {
    const { put, length, depth } = local(b, f);
    const cheek = 0.12;
    const face = 1.07;
    const middle = f.y + length / 2;
    for (const u of [0, length - cheek]) put("plaster", u, 0, 0, cheek, depth - 0.06, face);
    put("wetTile", cheek, 0, 0, length - 2 * cheek, 0.03, face);
    const front = new THREE.Shape([
      new THREE.Vector2(-length / 2, 0),
      new THREE.Vector2(length / 2, 0),
      new THREE.Vector2(length / 2, face),
      new THREE.Vector2(-length / 2, face),
    ]);
    front.holes.push(pointedArch(length - 2 * cheek, 0.55, 0.3));
    const arch = new THREE.ExtrudeGeometry(front, { depth: 0.06, bevelEnabled: false });
    b.add("plaster", stand(arch, "x", f.x + 0.06, middle, f.z));
    put("plaster", -0.03, 0, face, length + 0.06, depth + 0.04, 0.05);
    // Narrows on three sides to meet the duct in the wall below the high window.
    const [low, high] = [f.z + face + 0.05, f.z + f.h];
    const back = f.x + f.w;
    const at = (end: -1 | 1, out: number, top: boolean): [number, number, number] => [
      back - (top ? 0.22 : depth) * out,
      top ? high : low,
      middle + (end * (top ? 0.5 : length)) / 2,
    ];
    b.quad("plaster", at(-1, 1, false), at(1, 1, false), at(1, 1, true), at(-1, 1, true));
    b.quad("plaster", at(-1, 0, false), at(-1, 1, false), at(-1, 1, true), at(-1, 0, true));
    b.quad("plaster", at(1, 1, false), at(1, 0, false), at(1, 0, true), at(1, 1, true));
    b.quad("plaster", at(-1, 1, true), at(1, 1, true), at(1, 0, true), at(-1, 0, true));
  },
  cupboard(b, f) {
    const { put, length, depth } = local(b, f);
    put("timber", 0, 0, 0, length, depth - 0.02, f.h);
    const doors = Math.max(1, Math.round(length / 0.46));
    const w = length / doors;
    for (let i = 0; i < doors; i++) {
      put("cabinet", i * w + 0.008, depth - 0.02, 0.01, w - 0.016, 0.02, f.h - 0.02);
      put("brass", i % 2 ? i * w + 0.04 : (i + 1) * w - 0.055, depth, 0.06, 0.015, 0.025, 0.12);
    }
  },
  plateRack(b, f) {
    const { put, length, depth } = local(b, f);
    const side = 0.02;
    for (const u of [0, length - side]) put("timber", u, 0, 0, side, depth, f.h);
    put("timber", 0, 0, f.h - side, length, depth, side);
    const inner = length - 2 * side;
    for (const z of [0.02, 0.38])
      for (const v of [0.06, 0.15, 0.24, depth - 0.02]) put("metal", side, v, z, inner, 0.01, 0.01);
    const plates = 11;
    for (let i = 0; i < plates; i++)
      b.add(
        "ceramic",
        new THREE.CylinderGeometry(0.125, 0.08, 0.014, 20)
          .rotateZ(Math.PI / 2)
          .translate(f.x + side + ((i + 0.7) * inner) / (plates + 0.4), f.z + 0.155, f.y + f.d - 0.18),
      );
    for (let i = 0; i < 7; i++)
      b.add(
        "ceramic",
        new THREE.CylinderGeometry(0.03, 0.042, 0.085, 14).translate(
          f.x + side + ((i + 0.5) * inner) / 7,
          f.z + 0.435,
          f.y + f.d - 0.18,
        ),
      );
  },
  sink(b, f) {
    b.box("metal", f);
    b.box("dark", {
      ...f,
      x: f.x + 0.05,
      y: f.y + 0.05,
      w: f.w - 0.1,
      d: f.d - 0.1,
      z: f.z + 0.012,
      h: 0.012,
    });
    b.box("brass", { x: f.x + f.w / 2 - 0.015, y: f.y + f.d, z: f.z, w: 0.03, d: 0.03, h: 0.28 });
    b.box("brass", {
      x: f.x + f.w / 2 - 0.015,
      y: f.y + f.d - 0.18,
      z: f.z + 0.26,
      w: 0.03,
      d: 0.2,
      h: 0.025,
    });
  },
  fridge(b, f) {
    const { put, length, depth } = local(b, f);
    put("metal", 0, 0, 0, length, depth, f.h);
    put("dark", 0, depth - 0.002, 1.2, length, 0.004, 0.015);
    put("dark", 0.05, depth, 1.3, 0.025, 0.03, 0.4);
  },
  toilet(b, f) {
    const { put, length } = local(b, f);
    b.model("toilet", f.x + f.w / 2, f.y + f.d / 2, f.z, FACING[f.back], [0.95, 1.1, 1.1]);
    put("metal", length + 0.3, 0.02, 0.72, 0.035, 0.62, 0.035);
  },
  basin(b, f) {
    const { put, length, depth } = local(b, f);
    const middle = [f.x + f.w / 2, f.y + f.d / 2] as const;
    b.model("basin", ...middle, f.z - BOWL, FACING[f.back], [length / 0.49, 1, depth / 0.3]);
    put("metal", 0.02, 0, 0.42, length - 0.04, 0.015, 0.75);
  },
  shower(b, f) {
    const { put, length, depth } = local(b, f);
    put("stone", 0, 0, 0, length, depth, 0.012);
    put("dark", length * 0.2, 0.08, 0.012, length * 0.6, 0.06, 0.004);
    put("brass", length / 2, 0.03, 0.9, 0.025, 0.025, 1.25);
    put("brass", length / 2 - 0.1, 0.05, 2.12, 0.22, 0.22, 0.02);
    put("metal", 0.1, 0.04, 0.8, length * 0.35, 0.035, 0.035);
    put("timber", 0.08, 0, 0.45, length * 0.4, 0.38, 0.04);
  },
  table(b, f) {
    b.box("timber", { ...f, z: f.h - 0.06, h: 0.06 });
    b.box("timber", { x: f.x + 0.12, y: f.y + 0.12, w: f.w - 0.24, d: f.d - 0.24, z: 0.02, h: f.h - 0.08 });
    b.model("teaSet", f.x + f.w / 2, f.y + f.d / 2, f.h, 0.6, 1.2);
  },
  planter(b, f) {
    b.box("plaster", f, 0.015);
    b.box("soil", { x: f.x + 0.04, y: f.y + 0.04, w: f.w - 0.08, d: f.d - 0.08, z: f.h, h: 0.01 });
    const along = Math.max(f.w, f.d);
    const count = Math.round(along / 0.32);
    for (let i = 0; i < count; i++) {
      const at = ((i + 0.5) / count) * along;
      b.model(
        "plant",
        f.w > f.d ? f.x + at : f.x + f.w / 2,
        f.w > f.d ? f.y + f.d / 2 : f.y + at,
        f.h,
        i * 2.4,
        0.75 + (i % 3) * 0.15,
      );
    }
  },
  tree(b, f) {
    b.box("plaster", f, 0.015);
    b.box("soil", { x: f.x + 0.04, y: f.y + 0.04, w: f.w - 0.08, d: f.d - 0.08, z: f.h, h: 0.01 });
    b.model("tree", f.x + f.w / 2, f.y + f.d / 2, f.h - 0.03, f.x * 2 + f.y, 0.5);
  },
  pool(b, f) {
    const rim = 0.12;
    b.box("tile", { ...f, h: f.h - 0.05 });
    for (const [x, y, w, d] of [
      [f.x, f.y, f.w, rim],
      [f.x, f.y + f.d - rim, f.w, rim],
      [f.x, f.y + rim, rim, f.d - 2 * rim],
      [f.x + f.w - rim, f.y + rim, rim, f.d - 2 * rim],
    ] as const)
      b.box("plaster", { x, y, w, d, z: f.h - 0.05, h: 0.05 });
    b.box("water", {
      x: f.x + rim,
      y: f.y + rim,
      w: f.w - 2 * rim,
      d: f.d - 2 * rim,
      z: f.h - 0.05,
      h: 0.02,
    });
  },
};

function rugs(b: Batch) {
  for (const [x, y, w, d] of [
    [5.8, 16.65, 2.1, 2.9],
    [10.5, 12.3, 2.3, 1.7],
    [9.3, 15.2, 1.9, 1.4],
    [4.12, 11, 1.05, 2.8],
  ] as const)
    b.box("cushion", { x, y, w, d, z: 0, h: 0.012 });
}

function rail(b: Batch) {
  const { x, y, w, d } = PERGOLA;
  for (const [rx, ry, rw, rd] of [
    [x, y, w, 0.03],
    [x, y + d, w, 0.03],
    [x, y, 0.03, d],
    [x + w, y, 0.03, d],
  ] as const) {
    b.box("brass", { x: rx, y: ry, z: 1.05, w: rw, d: rd, h: 0.035 });
    const length = Math.max(rw, rd);
    for (let i = 0; i <= length / 0.4; i++)
      b.box("brass", {
        x: rx + (rw > rd ? i * 0.4 : 0),
        y: ry + (rd > rw ? i * 0.4 : 0),
        z: 0.5,
        w: 0.02,
        d: 0.02,
        h: 0.56,
      });
  }
}

export function furnishFlat(b: Batch, flat: 0 | 1) {
  for (const f of furnitureOf(flat)) draw[f.kind](b, f);
  rugs(b);
  if (!flat) rail(b);
  for (const d of DRAINS) drain(b, d);
  for (const l of LIGHTS) lamp(b, l);
  for (const l of FOOT_LIGHTS[flat]!) {
    const [dx, dy] = l.faces;
    const slot = (out: number, z: number, h: number) => ({
      x: l.x + (dx ? dx * 0.06 - (dx < 0 ? out : 0) : -0.07),
      y: l.y + (dy ? dy * 0.06 - (dy < 0 ? out : 0) : -0.07),
      z,
      w: dx ? out : 0.14,
      d: dy ? out : 0.14,
      h,
    });
    b.box("brass", slot(0.035, l.z, 0.05));
    b.box("glow", slot(0.03, l.z - 0.012, 0.012));
  }
  for (const f of FANS) {
    b.add(
      "brass",
      new THREE.CylinderGeometry(0.015, 0.015, CEILING - BLADES, 8).translate(
        f.x,
        (CEILING + BLADES) / 2,
        f.y,
      ),
    );
    b.add("brass", new THREE.CylinderGeometry(0.07, 0.05, 0.06, 16).translate(f.x, CEILING - 0.03, f.y));
  }
}

function drain(b: Batch, { x, y }: { x: number; y: number }) {
  const half = 0.09;
  b.box("metal", { x: x - half, y: y - half, z: 0, w: 2 * half, d: 2 * half, h: 0.004 });
  for (let i = 0; i < 5; i++)
    b.box("dark", { x: x - 0.065 + i * 0.029, y: y - 0.065, z: 0.004, w: 0.014, d: 0.13, h: 0.001 });
}

function lamp(b: Batch, l: Light) {
  const garden = ROOMS.find((r) => r.id === l.room)!.kind === "garden";
  const shade = garden ? "gardenGlow" : PASSAGES.has(l.room) ? "passageGlow" : "glow";
  const [x, y] = lampAt(l);
  if (l.faces) {
    const [dx, dy] = l.faces;
    const back = 0.09;
    b.box("brass", {
      x: x - dx * back - (dx ? 0.012 : 0.05),
      y: y - dy * back - (dy ? 0.012 : 0.05),
      z: l.z - 0.12,
      w: dx ? 0.024 : 0.1,
      d: dy ? 0.024 : 0.1,
      h: 0.24,
    });
    b.box("brass", {
      x: x - 0.01 - (dx > 0 ? back : 0),
      y: y - 0.01 - (dy > 0 ? back : 0),
      z: l.z - 0.1,
      w: dx ? back + 0.02 : 0.02,
      d: dy ? back + 0.02 : 0.02,
      h: 0.02,
    });
    b.add(shade, new THREE.CylinderGeometry(0.06, 0.045, 0.17, 12).translate(x, l.z + 0.01, y));
    return;
  }
  b.add("brass", new THREE.CylinderGeometry(0.17, 0.17, 0.04, 24).translate(x, CEILING - 0.02, y));
  b.add(shade, new THREE.CylinderGeometry(0.15, 0.12, 0.07, 24).translate(x, CEILING - 0.075, y));
}

/** The middle of a lamp's shade, which stands off its wall. */
export function lampAt({ x, y, faces }: Light): [number, number] {
  return faces ? [x + faces[0] * 0.17, y + faces[1] * 0.17] : [x, y];
}
