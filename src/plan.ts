/**
 * The house as data. Lengths are metres.
 *
 * x runs from side A to side C, y from side B to side D, both from the inside
 * face of the outer walls. Heights are above the road.
 */

export type Rect = { x: number; y: number; w: number; d: number };

export type RoomKind = "bed" | "wet" | "hall" | "garden" | "majlis" | "kitchen" | "core";

export type Room = { id: string; name: string; kind: RoomKind; rects: Rect[] };

/** A "high" opening starts above eye level, in an outer wall or between two rooms. */
export type OpeningKind = "window" | "high" | "grille" | "door" | "split" | "fold" | "vent";

/** A hole in a wall. The wall lies on x = at or y = at, and the hole runs from a to b along it. */
export type Opening = {
  id: string;
  axis: "x" | "y";
  at: number;
  a: number;
  b: number;
  sill: number;
  head: number;
  kind: OpeningKind;
};

export const WIDTH = 13.8;
export const DEPTH = 20.6;
export const OUTER_WALL = 0.35;
export const INNER_WALL = 0.12;

/** Strip each plot keeps clear on the sides that face a neighbour. */
export const SIDE_STRIP = 1.5;

export const CEILING = 4;
export const SLAB = 0.3;
export const STOREY = CEILING + SLAB;
export const GARDEN_LEVEL = 0.5;
export const EDGE_LEVEL = 0.3;
export const FLATS = [3.7, 3.7 + STOREY] as const;
export const ROOF = 3.7 + 2 * STOREY;
export const PILLAR = 0.35;
export const PILLAR_X = [0, 4.8, 10.2, 13.8] as const;
export const PILLAR_Y = [0, 5.7, 9.3, 14.9, 20.6] as const;

const rect = (x: number, y: number, w: number, d: number): Rect => ({ x, y, w, d });

export const ROOMS: Room[] = [
  { id: "wc2", name: "WC 2", kind: "wet", rects: [rect(0, 0, 3.3, 2.2)] },
  { id: "shower", name: "Walk-in shower", kind: "wet", rects: [rect(0, 2.2, 3.3, 3.5)] },
  { id: "bed1", name: "Bedroom 1", kind: "bed", rects: [rect(0, 5.7, 3.3, 3.6)] },
  { id: "bed2", name: "Bedroom 2", kind: "bed", rects: [rect(0, 9.3, 3.3, 3.6)] },
  { id: "wc1", name: "WC 1", kind: "wet", rects: [rect(0, 12.9, 3.3, 2)] },
  { id: "hall", name: "Corridor", kind: "hall", rects: [rect(3.3, 0, 1.5, 5.7)] },
  {
    id: "main1",
    name: "Main bedroom 1",
    kind: "bed",
    rects: [rect(6.9, 0, 2.1, 2.4), rect(4.8, 2.4, 4.2, 3.3)],
  },
  { id: "ensuite1", name: "Ensuite 1", kind: "wet", rects: [rect(4.8, 0, 2.1, 2.4)] },
  { id: "womens-core", name: "Women's entrance", kind: "core", rects: [rect(9, 0, 4.8, 5.7)] },
  { id: "garden", name: "Winter garden majlis", kind: "garden", rects: [rect(3.3, 5.7, 6.9, 9.2)] },
  { id: "main2", name: "Main bedroom 2", kind: "bed", rects: [rect(10.2, 5.7, 3.6, 3.3)] },
  { id: "ensuite2", name: "Ensuite 2", kind: "wet", rects: [rect(10.2, 9, 3.6, 2.2)] },
  {
    id: "womens",
    name: "Women's majlis",
    kind: "majlis",
    rects: [rect(10.2, 11.2, 3.6, 3.7), rect(8.4, 14.9, 3, 2.6)],
  },
  {
    id: "kitchen",
    name: "Kitchen",
    kind: "kitchen",
    rects: [rect(8.4, 17.5, 5.4, 3.1), rect(11.4, 14.9, 2.4, 2.6)],
  },
  { id: "mens", name: "Men's majlis", kind: "majlis", rects: [rect(4.8, 14.9, 3.6, 5.7)] },
  { id: "mens-core", name: "Men's entrance", kind: "core", rects: [rect(0, 14.9, 4.8, 5.7)] },
];

const DOOR_HEAD = 2.1;
const WINDOW_HEAD = 2.2;

const hole =
  (kind: OpeningKind, sill: number, head: number) =>
  (id: string, axis: "x" | "y", at: number, a: number, b: number): Opening => ({
    id,
    axis,
    at,
    a,
    b,
    sill,
    head,
    kind,
  });

const door = hole("door", 0, DOOR_HEAD);
const split = hole("split", 0, DOOR_HEAD);
const fold = hole("fold", 0, 2.3);
const window = hole("window", 0.7, WINDOW_HEAD);
/** A glazed door onto a balcony, level enough for a wheelchair. */
const balconyDoor = hole("window", 0.02, WINDOW_HEAD);
const kitchenWindow = hole("window", 1.1, WINDOW_HEAD);
const vent = hole("vent", 1.75, WINDOW_HEAD);
const HIGH_HEAD = CEILING - 0.1;
/** Starts above the AC units and the heads of ordinary windows. */
const high = hole("high", 2.95, HIGH_HEAD);
/** Bedrooms have no ordinary window, so theirs is taller and stands on a grilled one. */
const bedHigh = hole("high", 2.1, HIGH_HEAD);
/** Glass behind a pierced timber grille that reaches above eye level. */
const grille = hole("grille", 1.1, 2.1);
/** Brings light from the garden into the rooms round it. */
const band = hole("high", 2.2, HIGH_HEAD);

export const OPENINGS: Opening[] = [
  window("womens-window", "x", WIDTH, 11.6, 12.75),
  balconyDoor("main1-window", "y", 0, 7.4, 8.7),
  balconyDoor("mens-window", "y", DEPTH, 6.95, 8.2),
  kitchenWindow("kitchen-window-d", "y", DEPTH, 11.8, 13.2),
  kitchenWindow("kitchen-window-c", "x", WIDTH, 15.9, 17.1),
  window("hall-window", "y", 0, 3.55, 4.55),
  vent("wc2-vent", "x", 0, 0.8, 1.4),
  vent("shower-vent", "x", 0, 3.3, 3.9),
  vent("wc1-vent", "x", 0, 14.37, 14.7),
  vent("ensuite1-vent", "y", 0, 6.42, 6.82),
  vent("ensuite2-vent", "x", WIDTH, 9.7, 10.25),

  high("wc2-high", "x", 0, 0.2, 2),
  high("shower-high", "x", 0, 2.4, 5.5),
  grille("bed1-grille", "x", 0, 5.9, 9.1),
  bedHigh("bed1-high", "x", 0, 5.9, 9.1),
  grille("bed2-grille", "x", 0, 9.5, 12.7),
  bedHigh("bed2-high", "x", 0, 9.5, 12.7),
  high("wc1-high", "x", 0, 13.1, 14.7),
  high("mens-core-high", "x", 0, 15.3, 20.3),
  high("hall-high", "y", 0, 3.5, 4.6),
  high("ensuite1-high", "y", 0, 5, 6.7),
  high("main1-high", "y", 0, 7.1, 8.8),
  high("womens-core-high", "x", WIDTH, 0.3, 5.3),
  grille("main2-grille", "x", WIDTH, 5.9, 8.8),
  bedHigh("main2-high", "x", WIDTH, 5.9, 8.8),
  high("ensuite2-high", "x", WIDTH, 9.2, 11),
  high("womens-high", "x", WIDTH, 11.4, 14.7),
  high("kitchen-high-c", "x", WIDTH, 15.1, 20.3),
  high("kitchen-high-d", "y", DEPTH, 8.7, 13.5),
  high("mens-high", "y", DEPTH, 5, 8.2),

  band("bed1-band", "x", 3.3, 5.9, 9.1),
  band("bed2-band", "x", 3.3, 9.5, 12.7),
  band("main1-band", "y", 5.7, 5, 8.8),
  band("main2-band", "x", 10.2, 5.9, 8.8),
  band("womens-band", "x", 10.2, 11.4, 14.7),
  band("mens-band", "y", 14.9, 5.1, 8.2),
  band("kitchen-band-y", "y", 17.5, 8.6, 11.2),
  band("kitchen-band-x", "x", 11.4, 15.1, 17.3),

  door("wc2-door", "x", 3.3, 0.7, 1.65),
  door("shower-door", "x", 3.3, 3.1, 4.05),
  door("bed1-door", "x", 3.3, 7.95, 8.9),
  door("bed2-door", "x", 3.3, 9.7, 10.65),
  door("wc1-door", "y", 14.9, 2.2, 3.15),
  door("main1-door", "x", 4.8, 3.3, 4.25),
  door("ensuite1-door", "y", 2.4, 5.4, 6.35),
  door("main2-door", "x", 10.2, 7.85, 8.8),
  door("ensuite2-door", "y", 9, 10.6, 11.55),
  door("hall-garden-door", "y", 5.7, 3.5, 4.6),
  split("womens-garden-door", "x", 10.2, 13.2, 14.3),
  fold("womens-kitchen", "y", 14.9, 11.95, 13.05),
  fold("mens-kitchen", "x", 8.4, 18.05, 19.25),

  door("mens-core-garden", "y", 14.9, 3.4, 4.45),
  door("mens-core-majlis", "x", 4.8, 15.15, 16.2),
  door("womens-core-garden", "y", 5.7, 9.12, 10.02),
];

/** Straight lines along which air crosses a whole flat. */
export const BREEZE_PATHS = [
  { axis: "y", at: 6.9 },
  { axis: "y", at: 12.3 },
  { axis: "x", at: 8.05 },
] as const;

/**
 * Light well of the lower flat. Its slats fill a hole in that flat's floor, over the ground
 * floor garden, and above it a walled shaft passes through the upper flat to the roof.
 */
export const PERGOLA: Rect & { spacing: number; leg: number } = {
  ...rect(5.55, 6.7, 2.4, 2.9),
  spacing: 0.08,
  leg: 0.1,
};

/** Light well over the garden of each flat, the lower one first. */
export const WELLS: readonly [Rect, Rect] = [PERGOLA, rect(5.55, 10.9, 2.4, 2.8)];
export const SHAFT_WALL = 0.14;
export const grow = (r: Rect, by: number): Rect => rect(r.x - by, r.y - by, r.w + 2 * by, r.d + 2 * by);

/** Share of light that gets through the lantern's cloth. */
export const CLOTH_LIGHT = 0.25;

/** The raised room over both wells that catches wind. deck and top are above the roof floor. */
export const LANTERN = { ...rect(4.45, 5.8, 4.6, 8.8), deck: 3.55, top: 5 };

const crossing = 10.18;
const [lower, upper] = WELLS;
/** The Z-shaped wall inside the lantern. North of the crossing the lower flat has the wide side, and south of it the upper one. */
export const LANTERN_WALL: Rect[] = [
  rect(lower.x + lower.w, LANTERN.y, SHAFT_WALL, crossing + SHAFT_WALL / 2 - LANTERN.y),
  rect(
    upper.x - SHAFT_WALL,
    crossing - SHAFT_WALL / 2,
    SHAFT_WALL,
    LANTERN.y + LANTERN.d - crossing + SHAFT_WALL / 2,
  ),
  rect(upper.x, crossing - SHAFT_WALL / 2, upper.w, SHAFT_WALL),
];

/** A block of clay tubes in one end of the lantern. across counts tubes in a row and rows counts along the wind. */
export type ClayBank = {
  flat: 0 | 1;
  end: "north" | "south";
  x: number;
  w: number;
  across: number;
  rows: number;
  pitch: number;
  tube: number;
  height: number;
};
const TUBES = { tube: 0.05, height: LANTERN.top - LANTERN.deck - 0.1 };
const WIDE = { ...TUBES, w: 1.75, across: 24, rows: 10, pitch: 0.07 };
/** The narrow lane past the other flat's well. */
const LANE = { ...TUBES, w: 0.84, across: 9, rows: 24, pitch: 0.1 };
export const CLAY_BANKS: ClayBank[] = [
  { flat: 0, end: "north", x: lower.x + lower.w - 0.03 - WIDE.w, ...WIDE },
  { flat: 1, end: "north", x: lower.x + lower.w + SHAFT_WALL + 0.02, ...LANE },
  { flat: 0, end: "south", x: LANTERN.x + 0.11, ...LANE },
  { flat: 1, end: "south", x: upper.x + 0.03, ...WIDE },
];

/** Where the garden's blind hangs. It closes off the corner by the men's entrance. */
export const GARDEN_BLIND = { ...rect(3.36, 10.8, 5.5, 4.04), top: 2.42 };

/** Planting on the ground, under the pergola opening. */
export const GROUND_GARDEN = rect(5.2, 7.3, 4, 5.6);

export type Core = {
  id: "mens-core" | "womens-core";
  name: string;
  /** The women's core is the men's core turned half a turn about the middle of the plan. */
  turned: boolean;
};

export const CORES: Core[] = [
  { id: "mens-core", name: "Men's entrance", turned: false },
  { id: "womens-core", name: "Women's entrance", turned: true },
];

/** Parts of the men's core. Pass them through placeInCore for either core. */
export const CORE_PARTS = {
  whole: rect(0, 14.9, 4.8, 5.7),
  lobby: rect(0, 14.9, 4.8, 1.5),
  flightUp: rect(1.2, 16.4, 1.2, 3),
  halfLanding: rect(0, 19.4, 2.4, 1.2),
  flightBack: rect(0, 16.4, 1.2, 3),
  lift: rect(2.55, 16.4, 2.25, 2.2),
  store: rect(2.4, 18.6, 2.4, 2),
};

export function placeInCore(core: Core, r: Rect): Rect {
  return core.turned ? rect(WIDTH - r.x - r.w, DEPTH - r.y - r.d, r.w, r.d) : r;
}

export type Side = "A" | "B" | "C" | "D";

/** A ramp from the road up to the edge of the ground floor, on the side that faces the road. */
export type Ramp = Rect & { name: string; side: Side };

const RAMP_LENGTH = EDGE_LEVEL * 12;

const ramp = (side: Side, name: string, from: number, width: number): Ramp =>
  ({
    name,
    side,
    ...(side === "A" && rect(-RAMP_LENGTH, from, RAMP_LENGTH, width)),
    ...(side === "C" && rect(WIDTH, from, RAMP_LENGTH, width)),
    ...(side === "B" && rect(from, -RAMP_LENGTH, width, RAMP_LENGTH)),
    ...(side === "D" && rect(from, DEPTH, width, RAMP_LENGTH)),
  }) as Ramp;

const BIKES = "Bikes and wheelchairs";

/** Ramps for a house whose road is on the given side. The first one is for bikes and wheelchairs. */
export const RAMPS: Record<Side, [Ramp, Ramp]> = {
  A: [ramp("A", BIKES, 12.4, 2), ramp("A", "Car", 1, 3)],
  B: [ramp("B", BIKES, 1.6, 2), ramp("B", "Car", 5.4, 3)],
  C: [ramp("C", BIKES, 6.5, 2), ramp("C", "Car", 15.9, 3)],
  D: [ramp("D", BIKES, 5.5, 2), ramp("D", "Car", 10.5, 3)],
};

export const CAR_BAY: Record<Side, Rect> = {
  A: rect(0.8, 1.1, 5.2, 2.8),
  B: rect(5.5, 0.9, 2.8, 5.2),
  C: rect(8, 16, 5.2, 2.8),
  D: rect(10.6, 14.1, 2.8, 5.2),
};

export const OPPOSITE: Record<Side, Side> = { A: "C", C: "A", B: "D", D: "B" };

/** Distance between the centres of two neighbouring houses along the street. */
export const plotPitch = (road: Side) =>
  (road === "B" || road === "D" ? WIDTH : DEPTH) + 2 * OUTER_WALL + 2 * SIDE_STRIP;

/**
 * Every second house in a street is turned half a turn, which staggers facing
 * windows. A side therefore always faces the same side of the house next door.
 */
export const flanks = (road: Side): Side[] => (road === "B" || road === "D" ? ["A", "C"] : ["B", "D"]);

export const openingsOn = (side: Side): Opening[] => {
  const [axis, at] = ({ A: ["x", 0], B: ["y", 0], C: ["x", WIDTH], D: ["y", DEPTH] } as const)[side];
  return OPENINGS.filter((o) => o.axis === axis && o.at === at);
};

export const isBalconyDoor = (o: Opening) => o.kind === "window" && o.sill < 0.1;

const TOLERANCE = 1e-6;

export const contains = (r: Rect, x: number, y: number) =>
  x >= r.x - TOLERANCE && x <= r.x + r.w + TOLERANCE && y >= r.y - TOLERANCE && y <= r.y + r.d + TOLERANCE;

export const roomAt = (x: number, y: number): Room | undefined =>
  ROOMS.find((room) => room.rects.some((r) => contains(r, x, y)));

/** Ground height, highest around the garden and falling evenly to the edges. */
export function groundLevel(x: number, y: number): number {
  const g = GROUND_GARDEN;
  const away = (v: number, lo: number, hi: number, max: number) =>
    v < lo ? (lo - v) / lo : v > hi ? (v - hi) / (max - hi) : 0;
  const t = Math.min(1, Math.max(away(x, g.x, g.x + g.w, WIDTH), away(y, g.y, g.y + g.d, DEPTH)));
  return GARDEN_LEVEL + (EDGE_LEVEL - GARDEN_LEVEL) * t;
}

/**
 * Whether a straight line crosses a row of bent slats without touching one.
 * offset is where it enters, slope is sideways travel per unit of height.
 */
export function sightlinePasses(offset: number, slope: number, spacing: number, leg: number) {
  const crosses = (from: number, to: number) =>
    Math.floor(Math.max(from, to) / spacing) >= Math.ceil(Math.min(from, to) / spacing);
  const middle = offset + slope * leg - leg;
  return !crosses(offset, middle) && !crosses(middle, offset + slope * 2 * leg);
}

/**
 * The pergola is a set of nested rectangular rings. Each ring's slat leans
 * towards the edge of the opening for its lower half and back for its upper half.
 * The innermost rings only exist around their bend, where they fit inside the opening.
 */
export const pergolaRings = () =>
  Array.from(
    { length: Math.ceil((PERGOLA.w / 2 + PERGOLA.leg) / PERGOLA.spacing) },
    (_, i) => i * PERGOLA.spacing,
  );

/** Distance in from the edge at which a ring's slat sits, at a height above its base. */
export const ringInset = (ring: number, height: number) =>
  ring - PERGOLA.leg + Math.abs(height - PERGOLA.leg);

/** Whether a line from (x0, y0) at the pergola's base to (x1, y1) at its top gets through. */
export function pergolaViewPasses(x0: number, y0: number, x1: number, y1: number): boolean {
  const { x, y, w, d, spacing, leg } = PERGOLA;
  const rings = pergolaRings().length;
  let channel: number | undefined;
  for (let i = 0; i <= 60; i++) {
    const t = i / 60;
    const px = x0 + (x1 - x0) * t;
    const py = y0 + (y1 - y0) * t;
    const inset = Math.min(px - x, x + w - px, py - y, y + d - py);
    if (inset < 0) return false;
    const past = Math.floor((inset - ringInset(0, t * 2 * leg)) / spacing);
    const now = Math.min(past, rings - 1);
    if (channel !== undefined && now !== channel) return false;
    channel = now;
  }
  return true;
}
