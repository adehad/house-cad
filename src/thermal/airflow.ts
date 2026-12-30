import { solve } from "./linear.ts";

export const GRAVITY = 9.81;
export const AIR_HEAT = 1006;
export const DISCHARGE = 0.6;
/** Pressure in Pa below which flow falls off smoothly to zero instead of as a square root. */
const SOFT = 0.002;

export const airDensity = (celsius: number) => 325.8 / (celsius + 273.15);

/** An opening between two spaces. OUTSIDE stands for the open air. */
export type AirLink = {
  a: number;
  b: number;
  area: number;
  /** Height of its middle above the street, m. */
  z: number;
  /** Wind pressure on the outside end, Pa. */
  wind: number;
};
export const OUTSIDE = -1;

/** Air a fan takes from a space to the outside, kg/s. */
export type Extract = { from: number; flow: number };

/**
 * Finds the pressure in each space at which the air entering it equals the air
 * leaving, from wind, warm air rising and fans. Returns kg/s from a to b for
 * each link. pressures is the first guess and receives the answer.
 */
export function solveAir(
  links: AirLink[],
  temperatures: ArrayLike<number>,
  outside: number,
  extracts: Extract[],
  pressures: Float64Array,
): Float64Array {
  const n = pressures.length;
  const flows = new Float64Array(links.length);
  const density = Array.from({ length: n }, (_, i) => airDensity(temperatures[i]!));
  const open = airDensity(outside);
  const slopes = new Float64Array(links.length);

  const balance = (p: Float64Array) => {
    const net = new Float64Array(n);
    links.forEach((l, i) => {
      const end = (s: number) =>
        s === OUTSIDE ? l.wind - open * GRAVITY * l.z : p[s]! - density[s]! * GRAVITY * l.z;
      const drop = end(l.a) - end(l.b);
      const from = drop > 0 ? l.a : l.b;
      const rho = from === OUTSIDE ? open : density[from]!;
      const k = DISCHARGE * l.area * Math.sqrt(2 * rho);
      const soft = drop * drop + SOFT * SOFT;
      flows[i] = (k * drop) / soft ** 0.25;
      slopes[i] = (k * (soft - 0.5 * drop * drop)) / soft ** 1.25;
      if (l.a !== OUTSIDE) net[l.a]! -= flows[i]!;
      if (l.b !== OUTSIDE) net[l.b]! += flows[i]!;
    });
    for (const e of extracts) net[e.from]! -= e.flow;
    return net;
  };
  const size = (net: Float64Array) => Math.hypot(...net);

  let net = balance(pressures);
  let error = size(net);
  for (let round = 0; error > 1e-7; round++) {
    if (round === 80) throw new Error("The airflow did not settle");
    const m = new Float64Array(n * n);
    links.forEach((l, i) => {
      const s = slopes[i]!;
      if (l.a !== OUTSIDE) m[l.a * n + l.a]! += s;
      if (l.b !== OUTSIDE) m[l.b * n + l.b]! += s;
      if (l.a !== OUTSIDE && l.b !== OUTSIDE) {
        m[l.a * n + l.b]! -= s;
        m[l.b * n + l.a]! -= s;
      }
    });
    const change = solve(m, net.slice(), n);
    let share = 1;
    for (;;) {
      const next = pressures.map((v, i) => v + share * change[i]!);
      const nextNet = balance(next);
      const nextError = size(nextNet);
      if (nextError < error * (1 - share / 4) || share < 1e-4) {
        pressures.set(next);
        net = nextNet;
        error = nextError;
        break;
      }
      share /= 2;
    }
  }
  return flows;
}

/**
 * Two-way exchange through a hole in a floor when the air below is warmer,
 * in kg/s, after Epstein (1988).
 */
export function floorExchange(area: number, below: number, above: number): number {
  if (below <= above) return 0;
  const across = Math.sqrt((4 * area) / Math.PI);
  const mean = (below + above) / 2 + 273.15;
  return airDensity(below) * 0.055 * Math.sqrt((GRAVITY * (below - above)) / mean) * across ** 2.5;
}

/**
 * Wind pressure coefficient of a wall, averaged over its area, for the angle
 * between the wind and the wall's outward direction. After Swami and Chandra
 * (1988). side is the wall's width divided by the width of the walls next to it.
 */
export function windCoefficient(degrees: number, side: number): number {
  const angle = (Math.abs(((degrees + 540) % 360) - 180) * Math.PI) / 180;
  const g = Math.log(side);
  const s = Math.sin(angle / 2);
  const c = Math.cos(angle / 2);
  return (
    0.6 *
    Math.log(
      1.248 -
        0.703 * s -
        1.175 * Math.sin(angle) ** 2 +
        0.131 * Math.sin(2 * angle * g) ** 3 +
        0.769 * c +
        0.07 * g * g * s * s +
        0.717 * c * c,
    )
  );
}
