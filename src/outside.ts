import {
  CORES,
  DEPTH,
  EDGE_LEVEL,
  OUTER_WALL,
  WIDTH,
  flanks,
  grow,
  isBalconyDoor,
  openingsOn,
  placeInCore,
  type Core,
  type Opening,
  type Rect,
  type Side,
} from "./plan.ts";
import type { Box } from "./walls.ts";

/** The house to the outside face of its walls. */
export const HOUSE: Rect = grow({ x: 0, y: 0, w: WIDTH, d: DEPTH }, OUTER_WALL);

export const BALCONY = 1.2;
export const LEDGE = 0.6;
export const RAIL = { height: 1.12, thick: 0.18 };
const SCREEN = { height: 2.4, thick: 0.1 };

export const SIDES = ["A", "B", "C", "D"] as const;
export const alongX = (side: Side) => side === "B" || side === "D";
export const sideLength = (side: Side) => (alongX(side) ? HOUSE.w : HOUSE.d);

/** Depth of the slab outside a wall: a balcony where a door leads to it, and a ledge beside neighbours. */
export const edgeDepth = (road: Side, side: Side) =>
  !flanks(road).includes(side) && openingsOn(side).some(isBalconyDoor) ? BALCONY : LEDGE;

/** The house with its balconies and ledges. */
export function outline(road: Side): Rect {
  const [a, b, c, d] = SIDES.map((s) => edgeDepth(road, s)) as [number, number, number, number];
  return { x: HOUSE.x - a, y: HOUSE.y - b, w: HOUSE.w + a + c, d: HOUSE.d + b + d };
}

/**
 * A strip outside one side of the house. from and length run along the side from the corner of
 * the outer wall, and away is the distance out from the wall's face.
 */
export function onSide(side: Side, from: number, length: number, away: number, thick: number): Rect {
  const out = {
    A: HOUSE.x - away - thick,
    B: HOUSE.y - away - thick,
    C: HOUSE.x + HOUSE.w + away,
    D: HOUSE.y + HOUSE.d + away,
  };
  return alongX(side)
    ? { x: HOUSE.x + from, y: out[side], w: length, d: thick }
    : { x: out[side], y: HOUSE.y + from, w: thick, d: length };
}

export const balconies = (road: Side) => SIDES.filter((s) => edgeDepth(road, s) === BALCONY);

/** Rails, and the screens that end each balcony and part the men's stretch from the kitchen's. */
export function balconyRails(road: Side): { rails: Box[]; screens: Box[] } {
  const rails: Box[] = [];
  const screens: Box[] = [];
  for (const side of balconies(road)) {
    const length = sideLength(side);
    rails.push({ ...onSide(side, 0, length, BALCONY - RAIL.thick, RAIL.thick), z: 0, h: RAIL.height });
    for (const from of [0, length - SCREEN.thick, ...(side === "D" ? [8.35 - HOUSE.x] : [])])
      screens.push({ ...onSide(side, from, SCREEN.thick, 0, BALCONY), z: 0, h: SCREEN.height });
  }
  return { rails, screens };
}

/** Slats that lean outwards and up, so sky light slides in between them. */
export const LEDGE_SLATS = { spacing: 0.12, leg: 0.122 };

/** Whether a line gets between leaning slats. slope is its rise per unit of distance outwards. */
export function leaningSlatPasses(offset: number, slope: number, { spacing, leg }: typeof LEDGE_SLATS) {
  const outer = offset + (slope - 1) * leg;
  return Math.floor(Math.max(offset, outer) / spacing) < Math.ceil(Math.min(offset, outer) / spacing);
}

/** Whether a window looks at the house next door, so that leaning slats stand in front of it. */
export const facesNeighbour = (road: Side, o: Opening) =>
  o.kind === "window" && flanks(road).some((side) => openingsOn(side).includes(o));

/** The door of each core onto its own side passage, in the men's core. head is above the core's floor. */
export const LANE_DOOR = { a: 14.45, b: 15.55, head: 2.35 };
const RAMP_LENGTH = EDGE_LEVEL * 12;

export type LaneEntry = {
  core: Core;
  landing: Rect;
  /** Reaches through the outer wall. */
  threshold: Rect;
  /** Falls towards higher y, or towards lower y when back is set. There is none beside the road. */
  ramp?: Rect;
  back: boolean;
};

/** One passage beside the house serves the men's entrance and the other the women's. */
export function laneEntries(road: Side): LaneEntry[] {
  return CORES.map((core) => {
    const landing = placeInCore(core, { x: HOUSE.x - 1.45, y: 14.1, w: 1.45, d: 1.8 });
    const wall = { x: HOUSE.x, y: LANE_DOOR.a, w: OUTER_WALL, d: LANE_DOOR.b - LANE_DOOR.a };
    const back = road === "B";
    const y = back ? landing.y - RAMP_LENGTH : landing.y + landing.d;
    const x = core.turned ? HOUSE.x + HOUSE.w : HOUSE.x - 1.35;
    return {
      core,
      landing,
      threshold: placeInCore(core, wall),
      back,
      ...(flanks(road).includes("A") && { ramp: { x, y, w: 1.35, d: RAMP_LENGTH } }),
    };
  });
}

export const laneRampHeight = (e: LaneEntry, y: number) => {
  const share = (y - e.ramp!.y) / e.ramp!.d;
  return EDGE_LEVEL * (e.back ? share : 1 - share);
};
