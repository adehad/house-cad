import { DEPTH, INNER_WALL, OPENINGS, OUTER_WALL, ROOMS, WIDTH, roomAt, type Opening } from "./plan.ts";

/** A straight wall. outward is the direction of the outside, or 0 between two rooms. */
export type Wall = {
  axis: "x" | "y";
  at: number;
  a: number;
  b: number;
  outward: -1 | 0 | 1;
  openings: Opening[];
};

export type Box = { x: number; y: number; z: number; w: number; d: number; h: number };

const unique = (values: number[]) =>
  [...new Set(values.map((v) => Math.round(v * 1000) / 1000))].sort((p, q) => p - q);

/** Puts a wall wherever two neighbouring points belong to different rooms. */
function deriveWalls(): Wall[] {
  const rects = ROOMS.flatMap((room) => room.rects);
  const xs = unique(rects.flatMap((r) => [r.x, r.x + r.w]));
  const ys = unique(rects.flatMap((r) => [r.y, r.y + r.d]));
  const walls: Wall[] = [];
  const probe = 0.01;

  const scan = (axis: "x" | "y", lines: number[], cuts: number[], size: number) => {
    for (const at of lines) {
      let open: Wall | undefined;
      for (let i = 0; i + 1 < cuts.length; i++) {
        const a = cuts[i]!;
        const b = cuts[i + 1]!;
        const middle = (a + b) / 2;
        const look = (v: number) => (axis === "x" ? roomAt(v, middle) : roomAt(middle, v));
        if (look(at - probe)?.id === look(at + probe)?.id) {
          open = undefined;
          continue;
        }
        if (open) open.b = b;
        else {
          open = { axis, at, a, b, outward: at === 0 ? -1 : at === size ? 1 : 0, openings: [] };
          walls.push(open);
        }
      }
    }
  };
  scan("x", xs, ys, WIDTH);
  scan("y", ys, xs, DEPTH);

  for (const o of OPENINGS) {
    const wall = walls.find((w) => w.axis === o.axis && w.at === o.at && w.a <= o.a && w.b >= o.b);
    if (!wall) throw new Error(`Opening ${o.id} is not on a wall`);
    wall.openings.push(o);
  }
  for (const w of walls) w.openings.sort((p, q) => p.a - q.a);
  return walls;
}

export const WALLS = deriveWalls();

/** The footprint across a wall's thickness. Outer walls grow outwards from the room face. */
export function across(wall: Pick<Wall, "at" | "outward">): [number, number] {
  if (wall.outward === 0) return [wall.at - INNER_WALL / 2, wall.at + INNER_WALL / 2];
  return wall.outward < 0 ? [wall.at - OUTER_WALL, wall.at] : [wall.at, wall.at + OUTER_WALL];
}

export function wallBox(wall: Wall, a: number, b: number, z: number, h: number): Box {
  const [lo, hi] = across(wall);
  return wall.axis === "x"
    ? { x: lo, y: a, z, w: hi - lo, d: b - a, h }
    : { x: a, y: lo, z, w: b - a, d: hi - lo, h };
}

/** The solid pieces of a wall around its openings. */
export function solidParts(wall: Wall, height: number): Box[] {
  const extra = wall.outward === 0 ? 0 : OUTER_WALL;
  const start = wall.a === 0 && wall.axis === "y" ? wall.a - extra : wall.a;
  const end = wall.axis === "y" && wall.b === WIDTH ? wall.b + extra : wall.b;
  const cuts = unique([start, end, ...wall.openings.flatMap((o) => [o.a, o.b])]);
  const parts: Box[] = [];
  for (let i = 0; i + 1 < cuts.length; i++) {
    const [a, b] = [cuts[i]!, cuts[i + 1]!];
    const middle = (a + b) / 2;
    let from = 0;
    // Openings can stand above one another.
    for (const o of wall.openings
      .filter((o) => o.a < middle && o.b > middle)
      .sort((p, q) => p.sill - q.sill)) {
      if (o.sill > from) parts.push(wallBox(wall, a, b, from, o.sill - from));
      from = o.head;
    }
    if (from < height) parts.push(wallBox(wall, a, b, from, height - from));
  }
  return parts;
}
