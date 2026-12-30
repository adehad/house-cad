import { ROOF_TANKS } from "./nav.ts";
import { DEPTH, LANTERN, OUTER_WALL, WELLS, WIDTH } from "./plan.ts";

/** Height of the solar roof over the gutters. Heights here are above the roof floor. */
export const LOW = 3.35;
/** Fall of each wing, degrees. */
export const PITCH = 10;
export const FALL = Math.tan((PITCH * Math.PI) / 180);
const OVERHANG = 0.3;
export const COLUMNS = 5;
export const ROWS = 12;
export const PANEL = 1.16;
const WING = COLUMNS * PANEL;
export const WEST = -OUTER_WALL - OVERHANG;
export const EAST = WIDTH + OUTER_WALL + OVERHANG;
export const NORTH = -OUTER_WALL - OVERHANG;
export const SOUTH = DEPTH + OUTER_WALL + OVERHANG;
/** Length of a bay along y. */
export const BAY = (SOUTH - NORTH) / ROWS;
/** The gutters, along the inner edge of each wing. */
export const GUTTERS = [WEST + WING, EAST - WING] as const;

/** Height of the solar roof at x. Both wings fall towards the middle, where the gutters collect rain. */
export const roofAt = (x: number) => LOW + FALL * Math.max(0, GUTTERS[0] - x, x - GUTTERS[1]);

type Bay = { x: number; y: number; wing: 0 | 1; row: number; column: number; panel: boolean };

/** Every bay of the roof. Those without solar panels have slats, which panels can replace later. */
export const BAYS: Bay[] = ([0, 1] as const).flatMap((wing) =>
  Array.from({ length: ROWS * COLUMNS }, (_, i): Bay => {
    const row = Math.floor(i / COLUMNS);
    const column = i % COLUMNS;
    return {
      x: (wing ? GUTTERS[1] : WEST) + column * PANEL,
      y: NORTH + row * BAY,
      wing,
      row,
      column,
      panel: (row + 2 * wing) % 4 < 2,
    };
  }).filter(({ y, column }) => {
    // The lantern stands in place of the bays beside it.
    const inner = column === (wing ? 0 : COLUMNS - 1);
    return !(inner && y + BAY > LANTERN.y - 0.4 && y < LANTERN.y + LANTERN.d + 0.4);
  }),
);

type Place = readonly [x: number, y: number, z: number];

const gutter = LOW - 0.2;
const west = GUTTERS[0] + 0.09;
const between = (WELLS[0].y + WELLS[0].d + WELLS[1].y) / 2;
const inlet = ROOF_TANKS.y + 1.1;
/** Middle of the two round tanks, and their size. */
export const TANKS = {
  x: 1,
  y: [ROOF_TANKS.y + 0.7, ROOF_TANKS.y + 2.1],
  z: 0.68,
  radius: 0.62,
  height: 1.05,
} as const;
/** Rain runs from the east gutter under the lantern to the west one. */
export const CROSS_PIPE: readonly [Place, Place] = [
  [GUTTERS[1] - 0.09, between, gutter],
  [west, between, gutter - 0.1],
];
/** From the west gutter to the filter over the tanks. */
export const DOWNPIPE: readonly Place[] = [
  [west, inlet, gutter],
  [west, inlet, 2.75],
  [TANKS.x, inlet, 2.05],
  [TANKS.x, inlet, 1.5],
];
