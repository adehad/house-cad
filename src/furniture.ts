import type { Box } from "./walls.ts";

export type FurnitureKind =
  | "bed"
  | "wardrobe"
  | "ledge"
  | "desk"
  | "majlis"
  | "worktop"
  | "hob"
  | "sink"
  | "fridge"
  | "toilet"
  | "basin"
  | "shower"
  | "table"
  | "planter";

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

/** One flat's fixed furniture. Toilets face B or D, across the qibla rather than along it. */
export const FURNITURE: Furniture[] = [
  item("bed", "A", 0.08, 5.4, 2, 1, 0.7),
  item("desk", "A", 2.1, 5.45, 0.45, 0.9, 0.04, 0.95),
  item("ledge", "A", 0, 5.4, 0.08, 1.5, 0.05, 0.72),
  item("wardrobe", "D", 0.1, 7.94, 2.1, 0.6, 2.4),

  item("bed", "A", 0.08, 11.05, 2, 1, 0.7),
  item("desk", "A", 2.1, 11.1, 0.45, 0.9, 0.04, 0.95),
  item("ledge", "A", 0, 10.8, 0.08, 1.35, 0.05, 0.72),
  item("wardrobe", "B", 0.1, 8.66, 2.1, 0.6, 2.4),

  { ...item("bed", "C", 6.94, 2.6, 2, 1.6, 0.48), transfer: true },
  item("wardrobe", "C", 8.34, 0.1, 0.6, 1.9, 2.4),

  item("bed", "C", 11.78, 5.35, 2, 1.6, 0.6),
  item("wardrobe", "D", 11.8, 7.64, 1.9, 0.6, 2.4),

  item("toilet", "B", 0.35, 0.06, 0.4, 0.7, 0.46),
  item("basin", "B", 1.5, 0.06, 0.6, 0.45, 0.14, 0.7),
  item("shower", "B", 0.05, 2.26, 1.3, 1.3, 0.02),
  item("basin", "D", 1.5, 4.5, 0.6, 0.45, 0.14, 0.7),
  item("toilet", "B", 0.35, 12.26, 0.4, 0.7, 0.46),
  item("basin", "B", 1.5, 12.26, 0.6, 0.45, 0.14, 0.7),
  item("toilet", "B", 5.05, 0.02, 0.4, 0.7, 0.46),
  item("basin", "C", 6.4, 0.95, 0.42, 0.55, 0.14, 0.7),
  item("shower", "A", 4.86, 1.35, 0.95, 0.98, 0.02),
  item("toilet", "D", 13.1, 9.74, 0.4, 0.7, 0.46),
  item("basin", "D", 12.2, 10, 0.6, 0.45, 0.14, 0.7),
  item("shower", "D", 10.3, 9.45, 1.3, 1, 0.02),

  item("majlis", "A", 4.86, 5.1, 0.62, 7.2, SEAT),
  item("majlis", "B", 5.48, 5.06, 3.3, 0.62, SEAT),
  item("majlis", "C", 9.5, 8.35, 0.64, 2.35, SEAT),
  item("planter", "A", 6.12, 7.12, 2.16, 0.28, 0.5),
  item("planter", "A", 6.12, 11.4, 2.16, 0.28, 0.5),
  item("planter", "A", 6.12, 7.4, 0.28, 4, 0.5),
  item("planter", "A", 8, 7.4, 0.28, 4, 0.5),

  item("majlis", "C", 13.1, 10.56, 0.7, 2.7, SEAT),
  item("majlis", "B", 10.3, 10.56, 2.8, 0.7, SEAT),
  item("majlis", "A", 8.46, 14.3, 0.7, 2.44, SEAT),
  item("majlis", "D", 9.16, 16.04, 2.18, 0.7, SEAT),

  item("majlis", "A", 4.86, 15.75, 0.7, 3.45, SEAT),
  item("majlis", "D", 5.56, 18.5, 2.5, 0.7, SEAT),
  item("table", "A", 6.3, 16.3, 0.8, 1.4, 0.4),

  item("worktop", "D", 8.46, 18.6, 5.34, 0.6, 0.88),
  item("worktop", "C", 13.2, 15, 0.6, 3.6, 0.88),
  item("worktop", "B", 8.46, 16.86, 3.44, 0.45, 0.88),
  item("worktop", "A", 11.46, 14.3, 0.44, 2.56, 0.88),
  item("hob", "D", 9.2, 18.65, 0.75, 0.5, 0.02, 0.88),
  item("sink", "D", 10.85, 18.68, 0.7, 0.42, 0.02, 0.88),
  item("fridge", "C", 13.12, 14.28, 0.68, 0.7, 1.9),
];
