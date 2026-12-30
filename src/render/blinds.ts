import * as THREE from "three/webgpu";
import { BLINDS, BLIND_SLATS, PRIVATE_TO, blindFaces, type Blinds } from "../blinds.ts";
import { FLATS, OPENINGS, roomAt, type Opening } from "../plan.ts";
import { Batch, type Corner } from "./batch.ts";
import type { Materials } from "./materials.ts";

const corner = (o: Opening, along: number, away: number, z: number): Corner =>
  o.axis === "x" ? [o.at + away, z, along] : [along, z, o.at + away];

const box = (b: Batch, o: Opening, from: number, thick: number, z: number, h: number) => {
  const [a, length] = [o.a + 0.01, o.b - o.a - 0.02];
  b.box(
    "blind",
    o.axis === "x"
      ? { x: o.at + from, y: a, z, w: thick, d: length, h }
      : { x: a, y: o.at + from, z, w: length, d: thick, h },
  );
};

function slats(b: Batch, o: Opening) {
  const { spacing, leg } = BLIND_SLATS;
  for (let z = o.sill; z < PRIVATE_TO; z += spacing) {
    const line = (away: number, up: number) =>
      [corner(o, o.a, away, z + up), corner(o, o.b, away, z + up)] as const;
    const [a0, b0] = line(-leg, leg);
    const [a1, b1] = line(0, 0);
    const [a2, b2] = line(leg, leg);
    b.quad("blind", a0, b0, b1, a1);
    b.quad("blind", a1, b1, b2, a2);
  }
}

/** Distance from an outer window's inside face at which its own blind hangs. */
const HANG = 0.03;

function shut(b: Batch, o: Opening) {
  const inward = blindFaces(o) || (o.at === 0 ? 1 : -1);
  const face = o.kind === "inner-window" ? inward * 0.05 : -inward * HANG;
  for (let z = o.sill; z < o.head - 0.01; z += 0.05) box(b, o, face - 0.006, 0.012, z, 0.046);
}

/** Blinds in every position, of which one shows at a time. */
export class BlindView {
  readonly flats: readonly [THREE.Group, THREE.Group];
  private readonly sets: { state: Blinds; group: THREE.Group }[] = [];

  constructor(materials: Materials) {
    const outer = OPENINGS.filter((o) => o.kind === "window" && indoorRoom(o) !== "hall");
    const build = (state: Blinds, base: number) => {
      const b = new Batch(base);
      if (state === "private") for (const o of BLINDS) slats(b, o);
      if (state === "closed") for (const o of [...BLINDS, ...outer]) shut(b, o);
      for (const o of state === "closed" ? [] : BLINDS)
        box(
          b,
          o,
          -0.045,
          0.09,
          o.head - (state === "raised" ? 0.12 : 0.04),
          state === "raised" ? 0.12 : 0.04,
        );
      const group = b.build(materials);
      this.sets.push({ state, group });
      return group;
    };
    const flat = (base: number) =>
      new THREE.Group().add(...(["raised", "private", "closed"] as const).map((s) => build(s, base)));
    this.flats = [flat(FLATS[0]), flat(FLATS[1])];
    this.set("private");
  }

  set(state: Blinds) {
    for (const s of this.sets) s.group.visible = s.state === state;
  }
}

const indoorRoom = (o: Opening) => {
  const middle = (o.a + o.b) / 2;
  const inside = o.at + (o.at === 0 ? 0.05 : -0.05);
  return (o.axis === "x" ? roomAt(inside, middle) : roomAt(middle, inside))?.kind;
};
