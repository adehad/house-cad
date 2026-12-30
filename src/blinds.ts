import { OPENINGS, ROOMS, roomAt, type Opening } from "./plan.ts";

/**
 * raised: blinds up. private: bent slats up to PRIVATE_TO with a clear strip
 * above. closed: every blind down and shut, for sleep.
 */
export type Blinds = "raised" | "private" | "closed";

/** Above a standing adult's eyes, so anyone looking through the strip on top sees only ceiling. */
export const PRIVATE_TO = 1.8;

/** Bent slats like the pergola's, sized to fit inside an inner wall. */
export const BLIND_SLATS = { spacing: 0.04, leg: 0.05 };

const PRIVATE_ROOMS = new Set(ROOMS.filter((r) => r.kind === "bed" || r.id === "womens").map((r) => r.id));

export const sidesOf = (o: Opening) => {
  const middle = (o.a + o.b) / 2;
  const at = (away: number) =>
    o.axis === "x" ? roomAt(o.at + away, middle)?.id : roomAt(middle, o.at + away)?.id;
  return { low: at(-0.05), high: at(0.05) };
};

/** Direction from an inner window towards the private room its blind covers, or 0 when it has none. */
export function blindFaces(o: Opening): -1 | 0 | 1 {
  if (o.kind !== "inner-window") return 0;
  const { low, high } = sidesOf(o);
  if (low && PRIVATE_ROOMS.has(low)) return -1;
  return high && PRIVATE_ROOMS.has(high) ? 1 : 0;
}

export const BLINDS = OPENINGS.filter((o) => blindFaces(o) !== 0);
