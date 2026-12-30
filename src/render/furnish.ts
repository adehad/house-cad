import * as THREE from "three";
import { CEILING, PERGOLA } from "../plan.ts";
import { BLADES, FANS, FOOT_LIGHTS, LIGHTS, PASSAGES, type Light } from "../fittings.ts";
import { FURNITURE, type Furniture } from "../furniture.ts";
import { Batch } from "./batch.ts";
import type { MaterialName } from "./materials.ts";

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

/** Blades that rise from one spot and arch over. */
function plant(b: Batch, x: number, y: number, z: number, size: number, seed: number) {
  const leaves = 11;
  const steps = 5;
  for (let i = 0; i < leaves; i++) {
    const turn = i * 2.4 + seed;
    const length = size * (0.75 + ((i * 3) % 4) * 0.13);
    const width = length * 0.075;
    const g = new THREE.PlaneGeometry(2, 1, 2, steps);
    const p = g.getAttribute("position");
    let out = 0;
    let up = 0;
    for (let row = 0; row <= steps; row++) {
      const along = row / steps;
      const lean = 0.15 + (i / leaves) * 0.55 + along * (0.5 + ((i * 7) % 5) * 0.12);
      const half = width * Math.sin(Math.PI * (0.18 + 0.82 * along)) ** 0.8;
      for (let side = 0; side < 3; side++) {
        const across = (side - 1) * half;
        const fold = Math.abs(across) * 0.45;
        const from = (steps - row) * 3 + side;
        p.setXYZ(from, across, up + fold * Math.sin(lean), out - fold * Math.cos(lean));
      }
      out += (Math.sin(lean) * length) / steps;
      up += (Math.cos(lean) * length) / steps;
    }
    g.computeVertexNormals();
    g.rotateY(turn);
    g.translate(x, z, y);
    b.add("leaf", g);
  }
}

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
    const { put, length, depth } = local(b, f);
    put("ceramic", 0, 0, 0.35, length, 0.17, 0.5);
    put("ceramic", 0.06, 0.1, 0, length - 0.12, depth - 0.2, 0.36);
    put("ceramic", 0.02, 0.17, 0.34, length - 0.04, depth - 0.19, 0.1);
    put("linen", 0.03, 0.19, 0.44, length - 0.06, depth - 0.22, 0.03);
    put("metal", length + 0.3, 0.02, 0.72, 0.035, 0.62, 0.035);
  },
  basin(b, f) {
    const { put, length, depth } = local(b, f);
    put("ceramic", 0, 0, 0, length, depth, f.h);
    put("water", 0.07, 0.1, f.h - 0.005, length - 0.14, depth - 0.16, 0.01);
    put("brass", length / 2 - 0.015, 0.03, f.h, 0.03, 0.03, 0.16);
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
    b.add(
      "brass",
      new THREE.CylinderGeometry(0.22, 0.2, 0.03, 24).translate(f.x + f.w / 2, f.h + 0.015, f.y + f.d / 2),
    );
    b.add("brass", new THREE.SphereGeometry(0.08, 16, 12).translate(f.x + f.w / 2, f.h + 0.1, f.y + f.d / 2));
  },
  planter(b, f) {
    b.box("plaster", f, 0.015);
    b.box("soil", { x: f.x + 0.04, y: f.y + 0.04, w: f.w - 0.08, d: f.d - 0.08, z: f.h, h: 0.01 });
    const along = Math.max(f.w, f.d);
    const count = Math.round(along / 0.32);
    for (let i = 0; i < count; i++) {
      const at = ((i + 0.5) / count) * along;
      plant(
        b,
        f.w > f.d ? f.x + at : f.x + f.w / 2,
        f.w > f.d ? f.y + f.d / 2 : f.y + at,
        f.h,
        0.42 + (i % 3) * 0.1,
        i,
      );
    }
  },
};

function rugs(b: Batch) {
  for (const [x, y, w, d] of [
    [5.8, 15.95, 2.1, 2.3],
    [10.5, 11.6, 2.3, 1.7],
    [9.3, 14.5, 1.9, 1.4],
    [5.55, 12.35, 2.8, 1.5],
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

export function furnishFlat(b: Batch) {
  for (const f of FURNITURE) draw[f.kind](b, f);
  rugs(b);
  rail(b);
  for (const l of LIGHTS) lamp(b, l);
  for (const l of FOOT_LIGHTS) {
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

function lamp(b: Batch, l: Light) {
  const shade = PASSAGES.has(l.room) ? "passageGlow" : "glow";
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

export { plant };
