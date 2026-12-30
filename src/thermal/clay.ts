import { CLAY_BANKS, type ClayBank } from "../plan.ts";

/** Pressure lost by turning down into the shaft, and at the turn into a narrow lane, in velocity heads. */
const TURN_LOSS = 2;
const LANE_LOSS = 1;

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
