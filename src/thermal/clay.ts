import { CLAY_BANKS, type ClayBank } from "../plan.ts";
import { AIR_HEAT } from "./airflow.ts";

/** Heat that evaporates one kilogram of water, J. */
export const VAPORISE = 2.43e6;
/** Vapour pressure that air gains for each degree it cools by evaporation, Pa. */
export const ADDED_VAPOUR = 62;
/** Outside temperature above which the tubes are wetted, C. High enough to spend water only in the hottest hours. */
export const WET_ABOVE = 38;
/** Share of the tubes' surface that stays wet. */
const WETTED = 0.8;
/** Pressure lost by turning down into the shaft, and at the turn into a narrow lane, in velocity heads. */
const TURN_LOSS = 2;
const LANE_LOSS = 1;
const AIR = { density: 1.1, conductivity: 0.027, viscosity: 1.7e-5, prandtlFactor: 0.88 };

const saturation = (celsius: number) => 610.94 * Math.exp((17.625 * celsius) / (celsius + 243.04));

/** The lowest temperature that evaporation can bring air to. vapour is in Pa. */
export function wetBulb(air: number, vapour: number): number {
  let [low, high] = [-20, air];
  for (let i = 0; i < 30; i++) {
    const middle = (low + high) / 2;
    if (saturation(middle) - ADDED_VAPOUR * (air - middle) > vapour) high = middle;
    else low = middle;
  }
  return (low + high) / 2;
}

export const bankTowards = (flat: 0 | 1, end: ClayBank["end"]) =>
  CLAY_BANKS.find((b) => b.flat === flat && b.end === end)!;

/** Clear area between the tubes of a row, m2. */
const between = (b: ClayBank) => (b.w - b.across * b.tube) * b.height;

/** Area of a loss-free opening that would pass as much air as the bank, m2. */
export function bankPasses(b: ClayBank): number {
  const spacing = b.w / b.across / b.tube;
  const lane = b.w < 1 ? LANE_LOSS : 0;
  return between(b) / Math.sqrt(b.rows * 0.5 * (1.5 / spacing) ** 1.3 + TURN_LOSS + lane);
}

/** How far the wet tubes bring air towards its wet bulb, from 0 to 1, at a flow in kg/s. */
export function bankCools(b: ClayBank, kg: number): number {
  const reynolds = Math.max(100, ((kg / AIR.density / between(b)) * b.tube) / AIR.viscosity);
  const film = (0.35 * reynolds ** 0.6 * AIR.prandtlFactor * AIR.conductivity) / b.tube;
  const surface = b.across * b.rows * Math.PI * b.tube * b.height * WETTED;
  return 1 - Math.exp((-film * surface) / (Math.max(kg, 1e-3) * AIR_HEAT));
}
