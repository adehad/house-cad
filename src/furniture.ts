import { PERGOLA, WELLS, grow } from "./plan.ts";
import type { Box } from "./walls.ts";

export type FurnitureKind =
  | "bed"
  | "wardrobe"
  | "ledge"
  | "desk"
  | "majlis"
  | "worktop"
  | "hob"
  | "hearth"
  | "cupboard"
  | "plateRack"
  | "sink"
  | "fridge"
  | "toilet"
  | "basin"
  | "shower"
  | "table"
  | "planter"
  | "tree"
  | "pool";

/** back names the side that stands against a wall. */
export type Furniture = Box & { kind: FurnitureKind; back: "A" | "B" | "C" | "D"; transfer?: boolean };

const item = (
  kind: FurnitureKind,
  back: Furniture["back"],
  x: number,
  y: number,
  w: number,
  d: number,
  h: number,
  z = 0,
): Furniture => ({ kind, back, x, y, w, d, h, z });

const SEAT = 0.38;

/** Furniture that is the same in both flats. Toilets face B or D, across the qibla rather than along it. */
export const FURNITURE: Furniture[] = [
  item("bed", "A", 0.08, 6.1, 2, 1, 0.7),
  item("desk", "A", 2.1, 6.15, 0.45, 0.9, 0.04, 0.95),
  item("ledge", "A", 0, 6.1, 0.08, 1.5, 0.05, 0.72),
  item("wardrobe", "D", 0.1, 8.64, 2.1, 0.6, 2.4),

  item("bed", "A", 0.08, 11.75, 2, 1, 0.7),
  item("desk", "A", 2.1, 11.8, 0.45, 0.9, 0.04, 0.95),
  item("ledge", "A", 0, 11.5, 0.08, 1.35, 0.05, 0.72),
  item("wardrobe", "B", 0.1, 9.36, 2.1, 0.6, 2.4),

  { ...item("bed", "C", 6.94, 2.6, 2, 1.6, 0.48), transfer: true },
  item("wardrobe", "C", 8.34, 0.1, 0.6, 1.9, 2.4),

  item("bed", "C", 11.78, 6.05, 2, 1.6, 0.6),
  item("wardrobe", "D", 11.8, 8.34, 1.9, 0.6, 2.4),

  item("toilet", "B", 0.35, 0.06, 0.4, 0.7, 0.46),
  item("basin", "B", 1.5, 0.06, 0.6, 0.45, 0.14, 0.7),
  item("shower", "B", 0.05, 2.26, 1.3, 1.3, 0.02),
  item("basin", "D", 1.5, 5.2, 0.6, 0.45, 0.14, 0.7),
  item("toilet", "B", 0.35, 12.96, 0.4, 0.7, 0.46),
  item("basin", "B", 1.5, 12.96, 0.6, 0.45, 0.14, 0.7),
  item("toilet", "B", 5.05, 0.02, 0.4, 0.7, 0.46),
  item("basin", "C", 6.4, 0.95, 0.42, 0.55, 0.14, 0.7),
  item("shower", "A", 4.86, 1.35, 0.95, 0.98, 0.02),
  item("toilet", "D", 13.1, 10.44, 0.4, 0.7, 0.46),
  item("basin", "D", 12.2, 10.7, 0.6, 0.45, 0.14, 0.7),
  item("shower", "D", 10.3, 10.15, 1.3, 1, 0.02),

  item("majlis", "A", 3.36, 10.85, 0.66, 3.15, SEAT),
  item("majlis", "C", 9.5, 9.05, 0.64, 1.65, SEAT),
  item("majlis", "D", 5.1, 14.18, 3.1, 0.64, SEAT),

  item("majlis", "C", 13.1, 11.26, 0.7, 2.7, SEAT),
  item("majlis", "B", 10.3, 11.26, 2.8, 0.7, SEAT),
  item("majlis", "A", 8.46, 15, 0.7, 2.44, SEAT),
  item("majlis", "D", 9.16, 16.74, 2.18, 0.7, SEAT),

  item("majlis", "A", 4.86, 16.45, 0.7, 4.15, SEAT),
  item("majlis", "D", 5.56, 19.9, 1.3, 0.7, SEAT),
  // For washing hands before and after a meal, one on each side of the kitchen.
  item("basin", "C", 7.94, 16.3, 0.4, 0.6, 0.14, 0.7),
  item("basin", "D", 13.17, 14.44, 0.56, 0.4, 0.14, 0.7),

  item("table", "A", 6.3, 17, 0.8, 1.4, 0.4),

  item("worktop", "D", 8.46, 20, 5.34, 0.6, 0.88),
  item("worktop", "C", 13.2, 15.7, 0.6, 4.3, 0.88),
  item("worktop", "B", 8.46, 17.56, 3.44, 0.45, 0.88),
  item("worktop", "A", 11.46, 15, 0.44, 2.56, 0.88),
  item("hob", "C", 13.25, 17.7, 0.5, 0.75, 0.02, 0.88),
  item("hearth", "C", 13.2, 17.38, 0.6, 1.39, 2.03, 0.88),
  item("sink", "D", 10.75, 20.08, 0.9, 0.42, 0.02, 0.88),
  // Open below, so that wet plates drip into the sink.
  item("plateRack", "D", 10.75, 20.27, 0.9, 0.33, 0.7, 1.45),
  item("cupboard", "D", 8.46, 20.27, 1.54, 0.33, 0.7, 1.45),
  item("cupboard", "D", 10.38, 20.27, 0.37, 0.33, 0.7, 1.45),
  item("cupboard", "C", 13.47, 18.9, 0.33, 1.5, 0.7, 1.45),
  item("cupboard", "B", 8.46, 17.56, 2.88, 0.33, 0.7, 1.45),
  item("fridge", "C", 13.12, 14.98, 0.68, 0.7, 1.9),
];

const round = grow(PERGOLA, 0.32);
const upper = WELLS[1];

/** What stands under and beside the light well of each flat, the lower flat first. */
const GARDENS: readonly [Furniture[], Furniture[]] = [
  [
    item("planter", "B", round.x, round.y, round.w, 0.3, 0.5),
    item("planter", "D", round.x, round.y + round.d - 0.3, round.w, 0.3, 0.5),
    item("planter", "A", round.x, PERGOLA.y, 0.3, PERGOLA.d, 0.5),
    item("planter", "C", round.x + round.w - 0.3, PERGOLA.y, 0.3, PERGOLA.d, 0.5),
    item("pool", "A", 5.95, 11.2, 1.6, 1.9, 0.41),
  ],
  [
    item("planter", "A", upper.x - 0.2, upper.y + 0.65, 0.45, 1.75, 0.45),
    item("planter", "C", upper.x + upper.w - 0.25, upper.y + 0.15, 0.45, 1.75, 0.45),
    item("tree", "A", upper.x - 0.2, upper.y + 0.15, 0.5, 0.5, 0.45),
    item("tree", "C", upper.x + upper.w - 0.3, upper.y + 1.9, 0.5, 0.5, 0.45),
    item("pool", "A", upper.x + 0.55, upper.y + 0.5, 1.3, 1.5, 0.41),
    item("majlis", "C", PERGOLA.x - 0.64, PERGOLA.y, 0.5, 2.3, SEAT),
    item("majlis", "A", PERGOLA.x + PERGOLA.w + 0.14, PERGOLA.y, 0.5, 2.2, SEAT),
  ],
];

export const furnitureOf = (flat: 0 | 1): Furniture[] => [...FURNITURE, ...GARDENS[flat]];
