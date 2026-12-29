import { solve } from "./linear.ts";

/** Thickness in m, conductivity in W/mK, density in kg/m3, specific heat in J/kgK. */
export type Layer = { thickness: number; conductivity: number; density: number; heat: number };

const CELL = 0.04;

/**
 * Heat stored in and passing through one square metre of a wall or slab, by
 * finite volumes and implicit steps. Films are the surface coefficients in
 * W/m2K on the first and last face.
 */
export class Slab {
  readonly cells: Float64Array;
  /** Air to first cell and air to last cell, W/m2K. */
  readonly linkA: number;
  readonly linkB: number;
  /** Share of the sun landing on a face that goes into the slab. The rest warms the air at once. */
  readonly keepA: number;
  readonly keepB: number;
  private readonly n: number;
  private readonly store: number[];
  private readonly inverse: Float64Array;
  private readonly carried: Float64Array;

  constructor(layers: Layer[], filmA: number, filmB: number, step: number, start: number) {
    const cells = layers.flatMap((l) => {
      const count = Math.max(1, Math.round(l.thickness / CELL));
      return Array.from({ length: count }, () => ({ ...l, thickness: l.thickness / count }));
    });
    const n = (this.n = cells.length);
    const half = cells.map((c) => (2 * c.conductivity) / c.thickness);
    this.keepA = half[0]! / (half[0]! + filmA);
    this.keepB = half[n - 1]! / (half[n - 1]! + filmB);
    this.linkA = filmA * this.keepA;
    this.linkB = filmB * this.keepB;
    this.store = cells.map((c) => (c.thickness * c.density * c.heat) / step);
    this.cells = new Float64Array(n).fill(start);
    this.carried = new Float64Array(n);

    const m = new Float64Array(n * n);
    for (let i = 0; i < n; i++) {
      m[i * n + i]! += this.store[i]!;
      if (i + 1 === n) continue;
      const g = 1 / (1 / half[i]! + 1 / half[i + 1]!);
      m[i * n + i]! += g;
      m[(i + 1) * n + i + 1]! += g;
      m[i * n + i + 1]! -= g;
      m[(i + 1) * n + i]! -= g;
    }
    m[0]! += this.linkA;
    m[n * n - 1]! += this.linkB;
    this.inverse = new Float64Array(n * n);
    for (let j = 0; j < n; j++) {
      const unit = new Float64Array(n);
      unit[j] = 1;
      solve(m.slice(), unit, n).forEach((v, i) => (this.inverse[i * n + j] = v));
    }
  }

  /**
   * Prepares a step with the given sun on each face in W/m2. The first and last
   * cell then end the step at base + a * (air at A) + b * (air at B).
   */
  prepare(sunA: number, sunB: number) {
    const { n, inverse, carried } = this;
    const load = this.store.map((c, i) => c * this.cells[i]!);
    load[0]! += sunA * this.keepA;
    load[n - 1]! += sunB * this.keepB;
    for (let i = 0; i < n; i++) {
      let sum = 0;
      for (let j = 0; j < n; j++) sum += inverse[i * n + j]! * load[j]!;
      carried[i] = sum;
    }
    const at = (i: number) => ({
      base: carried[i]!,
      a: inverse[i * n]! * this.linkA,
      b: inverse[i * n + n - 1]! * this.linkB,
    });
    return { first: at(0), last: at(n - 1) };
  }

  /** Finishes the step once the air temperatures are known. */
  finish(airA: number, airB: number) {
    const { n, inverse, carried, cells } = this;
    for (let i = 0; i < n; i++)
      cells[i] =
        carried[i]! + inverse[i * n]! * this.linkA * airA + inverse[i * n + n - 1]! * this.linkB * airB;
  }
}
