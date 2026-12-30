import * as THREE from "three/webgpu";
import { BLADES, FANS } from "../fittings.ts";
import { FLATS } from "../plan.ts";
import { Batch } from "./batch.ts";
import type { Materials } from "./materials.ts";

const TURNS_PER_SECOND = 1.4;
const COUNT = 5;

/** The turning parts of the ceiling fans. Their rods belong to the fixed furniture. */
export class FanView {
  readonly flats = [new THREE.Group(), new THREE.Group()] as const;
  on = true;

  constructor(materials: Materials) {
    const blades = new Batch();
    for (let i = 0; i < COUNT; i++) {
      const blade = new THREE.BoxGeometry(0.4, 0.012, 0.11).rotateX(0.2).translate(0.3, 0, 0);
      blades.add("timber", blade.rotateY((i / COUNT) * Math.PI * 2));
    }
    blades.add("brass", new THREE.CylinderGeometry(0.09, 0.07, 0.09, 20));
    const shape = blades.build(materials);
    this.flats.forEach((flat, i) => {
      for (const f of FANS) {
        const turning = shape.clone();
        for (const part of turning.children) part.castShadow = false;
        turning.position.set(f.x, FLATS[i]! + BLADES, f.y);
        turning.scale.set(f.size, 1, f.size);
        turning.rotation.y = f.x + f.y;
        flat.add(turning);
      }
    });
  }

  /** Turns the fans of one flat. Returns whether the picture changed. */
  spin(flat: 0 | 1, seconds: number): boolean {
    if (!this.on) return false;
    for (const f of this.flats[flat].children) f.rotation.y += TURNS_PER_SECOND * 2 * Math.PI * seconds;
    return true;
  }
}
