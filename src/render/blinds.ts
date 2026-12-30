import * as THREE from "three/webgpu";
import { BLINDS, blindFaces, type Blinds, type GardenBlind } from "../blinds.ts";
import { FLATS, GARDEN_BLIND, type Opening } from "../plan.ts";
import { Batch, type Corner } from "./batch.ts";
import type { Materials } from "./materials.ts";

/** Distance from a wall's face at which a blind hangs. */
const HANG = 0.03;

/** A closed blind on the inside of an opening. */
function shut(b: Batch, o: Opening) {
  const inward = blindFaces(o);
  const outer = o.at === 0 || (inward < 0 && o.kind === "window");
  const face = inward * (outer ? HANG : 0.06 + HANG);
  const [from, length] = [o.a + 0.01, o.b - o.a - 0.02];
  for (let z = o.sill; z < o.head - 0.01; z += 0.05)
    b.box(
      "blind",
      o.axis === "x"
        ? { x: o.at + face, y: from, z, w: 0.012, d: length, h: 0.046 }
        : { x: from, y: o.at + face, z, w: length, d: 0.012, h: 0.046 },
    );
}

const { x, y, w, d, top } = GARDEN_BLIND;

function track(b: Batch) {
  b.box("timber", { x, y: y - 0.04, z: top, w: w + 0.04, d: 0.08, h: 0.1 });
  b.box("timber", { x: x + w - 0.04, y, z: top, w: 0.08, d, h: 0.1 });
}

/** A curtain in soft folds along a line. */
function folds(b: Batch, along: number, spot: (at: number, off: number) => [number, number], width = 0.24) {
  const count = Math.ceil((along / width) * 10);
  for (let i = 0; i < count; i++) {
    const at = (k: number, z: number): Corner => {
      const [px, py] = spot((k / count) * along, Math.sin((k / 10) * 2 * Math.PI) * 0.05);
      return [px, z, py];
    };
    b.quad("curtain", at(i, 0.04), at(i + 1, 0.04), at(i + 1, top), at(i, top));
  }
}

const drawn: Record<GardenBlind, (b: Batch) => void> = {
  cloth(b) {
    folds(b, w, (at, off) => [x + at, y + off]);
    folds(b, d, (at, off) => [x + w + off, y + at]);
  },
  timber(b) {
    for (let z = 0.06; z < top - 0.02; z += 0.06) {
      b.box("slat", { x, y: y - 0.018, z, w, d: 0.035, h: 0.056 });
      b.box("slat", { x: x + w - 0.018, y, z, w: 0.035, d, h: 0.056 });
    }
  },
};

const opened: Record<GardenBlind, (b: Batch) => void> = {
  // The curtain gathers at the south end of its track.
  cloth: (b) => folds(b, 0.6, (at, off) => [x + w + off * 1.6, y + d - 0.6 + at], 0.08),
  timber(b) {
    b.box("slat", { x, y: y - 0.05, z: top - 0.2, w, d: 0.1, h: 0.2 });
    b.box("slat", { x: x + w - 0.05, y, z: top - 0.2, w: 0.1, d, h: 0.2 });
  },
};

/** Blinds in every position, of which the chosen ones show. */
export class BlindView {
  readonly flats: readonly [THREE.Group, THREE.Group];
  private readonly parts: { group: THREE.Group; shows: (state: Blinds, garden: GardenBlind) => boolean }[] =
    [];

  constructor(materials: Materials) {
    const flat = (base: number) => {
      const all = new THREE.Group();
      const part = (fill: (b: Batch) => void, shows: (state: Blinds, garden: GardenBlind) => boolean) => {
        const b = new Batch(base);
        fill(b);
        const group = b.build(materials);
        this.parts.push({ group, shows });
        all.add(group);
      };
      part(track, () => true);
      part(
        (b) => BLINDS.forEach((o) => shut(b, o)),
        (state) => state === "closed",
      );
      for (const kind of ["cloth", "timber"] as const) {
        part(drawn[kind], (state, garden) => state !== "raised" && garden === kind);
        part(opened[kind], (state, garden) => state === "raised" && garden === kind);
      }
      return all;
    };
    this.flats = [flat(FLATS[0]), flat(FLATS[1])];
  }

  set(state: Blinds, garden: GardenBlind) {
    for (const p of this.parts) p.group.visible = p.shows(state, garden);
  }
}
