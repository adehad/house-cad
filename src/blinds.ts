import { OPENINGS, ROOMS, roomAt, type Opening } from "./plan.ts";

/**
 * raised: every blind up and the garden open from end to end. private: the garden blind drawn.
 * closed: the blinds of the bedrooms and majlis shut as well, for sleep.
 */
export type Blinds = "raised" | "private" | "closed";
export type GardenBlind = "cloth" | "timber";

/** Above a standing adult's eyes, so anyone looking through an opening from here up sees only ceiling. */
export const PRIVATE_TO = 1.8;

const PRIVATE_ROOMS = new Set(ROOMS.filter((r) => ["bed", "majlis"].includes(r.kind)).map((r) => r.id));

export const sidesOf = (o: Opening) => {
  const middle = (o.a + o.b) / 2;
  const at = (away: number) =>
    o.axis === "x" ? roomAt(o.at + away, middle)?.id : roomAt(middle, o.at + away)?.id;
  return { low: at(-0.05), high: at(0.05) };
};

/** Direction from an opening towards the private room its blind hangs in, or 0 when it has none. */
export function blindFaces(o: Opening): -1 | 0 | 1 {
  if (!["window", "high", "grille"].includes(o.kind)) return 0;
  const { low, high } = sidesOf(o);
  if (low && PRIVATE_ROOMS.has(low)) return -1;
  return high && PRIVATE_ROOMS.has(high) ? 1 : 0;
}

export const BLINDS = OPENINGS.filter((o) => blindFaces(o) !== 0);
