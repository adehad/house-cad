import { expect, test } from "bun:test";
import { FANS } from "../../src/fittings.ts";
import {
  HEAD_TANK,
  ROOF_HOLES,
  ROOF_TANKS,
  SLAB_HOLES,
  WALKER,
  WHEELCHAIR,
  buildWorld,
  coreWalls,
  flatObstacles,
  move,
  shaftWalls,
  subtract,
  type Body,
} from "../../src/nav.ts";
import { CORES, DEPTH, FLATS, LANTERN, LANTERN_WALL, ROOF, SLAB, WELLS, WIDTH } from "../../src/plan.ts";
import { BAY, BAYS, PANEL, roofAt } from "../../src/solar-roof.ts";
import { simulate, windAtLantern } from "../../src/thermal/simulate.ts";
import { AIR_HOUR, airCase, airTour } from "../../src/tours/air.ts";
import { arrivalWalks, arrivalsTour, roomsOn } from "../../src/tours/arrivals.ts";
import { dayTour } from "../../src/tours/day.ts";
import { daylightTour } from "../../src/tours/daylight.ts";
import { rainTour } from "../../src/tours/rain.ts";
import { trackThrough, type Point } from "../../src/tours/track.ts";
import { wheelRoutes, wheelsTour } from "../../src/tours/wheels.ts";
import type { Box } from "../../src/walls.ts";

const house = { x: 0, y: 0, w: WIDTH, d: DEPTH };
const lift = (boxes: Box[], z: number) => boxes.map((b) => ({ ...b, z: b.z + z }));
const SOLID: Box[] = [
  ...FLATS.flatMap((z, flat) => lift(flatObstacles(flat as 0 | 1), z)),
  ...FLATS.flatMap((z) => subtract(house, SLAB_HOLES).map((r) => ({ ...r, z: z - SLAB, h: SLAB }))),
  ...subtract(house, ROOF_HOLES).map((r) => ({ ...r, z: ROOF - SLAB, h: SLAB })),
  ...WELLS.flatMap((w) => lift(shaftWalls(w, LANTERN.deck), ROOF)),
  ...CORES.flatMap((c) => lift(coreWalls(c, 2.6), ROOF)),
  ...LANTERN_WALL.map((r) => ({ ...r, z: ROOF + LANTERN.deck, h: LANTERN.top - LANTERN.deck })),
  ...BAYS.flatMap(({ x, y }) =>
    Array.from({ length: 8 }, (_, i) => {
      const [low, high] = [x + (i * PANEL) / 8, x + ((i + 1) * PANEL) / 8]
        .map(roofAt)
        .toSorted((a, b) => a - b);
      return { x: x + (i * PANEL) / 8, y, w: PANEL / 8, d: BAY, z: ROOF + low!, h: high! - low! };
    }),
  ),
  { ...ROOF_TANKS, z: ROOF, h: 1.4 },
  { ...HEAD_TANK, z: ROOF + LANTERN.top + 0.1, h: 0.5 },
  // Rods of the ceiling fans.
  ...FLATS.flatMap((z) => FANS.map((f) => ({ x: f.x, y: f.y, w: 0, d: 0, z: z + 2.6, h: 1.4 }))),
];
/** Room for the eye and the nearest thing it can draw. */
const EYE = 0.1;

const ROADS = ["D", "C"] as const;
const CASES = ROADS.map((road) => airCase({ road, neighbours: true }));
const TOURS = [
  ...CASES.flatMap((c) => {
    const result = simulate(c);
    return ([0, 1] as const).map((flat) => ({ road: c.road, ...airTour(c, result, flat) }));
  }),
  ...ROADS.flatMap((road) => [arrivalsTour(road), wheelsTour(road)].map((t) => ({ road, ...t }))),
  ...[dayTour(), daylightTour(), rainTour()].map((t) => ({ road: "D", ...t })),
];

test("no tour takes the eye into anything solid", () => {
  for (const { name, road, track } of TOURS) {
    const hits = new Set<string>();
    for (let t = 0; t <= track.seconds; t += 0.02) {
      const [x, y, z] = track.sample(t).at;
      const hit = SOLID.find(
        (b) =>
          x > b.x - EYE &&
          x < b.x + b.w + EYE &&
          y > b.y - EYE &&
          y < b.y + b.d + EYE &&
          z > b.z - EYE &&
          z < b.z + b.h + EYE,
      );
      if (hit) hits.add(`${t.toFixed(1)} s: ${JSON.stringify(hit)}`);
    }
    expect([...hits], `${name}, road ${road}`).toEqual([]);
  }
});

test("the air tour enters where the flaps are drawn open", () => {
  for (const c of CASES) expect(windAtLantern(c, AIR_HOUR).end).toBe("north");
});

test("the stops of every tour run in order, inside the scene they start in", () => {
  for (const { name, track, stops, scenes } of TOURS) {
    const starts = stops.map((s) => s.from);
    expect(starts, name).toEqual(starts.toSorted((a, b) => a - b));
    expect(starts[0], name).toBe(0);
    const sceneAt = (time: number) => scenes.findLastIndex((s) => s.from <= time);
    for (const [i, s] of stops.entries()) {
      expect(s.view, `${name}: ${s.title}`).toBeGreaterThanOrEqual(s.from);
      expect(s.view, `${name}: ${s.title}`).toBeLessThan(starts[i + 1] ?? track.seconds + 1e-6);
      expect(sceneAt(s.view), `${name}: ${s.title}`).toBe(sceneAt(s.from));
    }
  }
});

/** How far a body ends from the end of a route when it is driven along it. */
function missedBy(road: "C" | "D", body: Body, points: Point[]) {
  const world = buildWorld(road);
  const [x, y, z] = points[0]!;
  let me = { x, y, z };
  for (const [px, py] of points.slice(1)) me = move(world, body, me, px - me.x, py - me.y);
  const end = points.at(-1)!;
  return Math.hypot(me.x - end[0], me.y - end[1], me.z - end[2]);
}

test("the wheelchair tour can be driven from the street to the roof", () => {
  for (const road of ROADS)
    for (const [leg, { points }] of Object.entries(wheelRoutes(road)))
      expect(missedBy(road, WHEELCHAIR, points), `${leg}, road ${road}`).toBeLessThan(0.1);
});

test("guest and family can walk to their seats, and share no room", () => {
  for (const road of ROADS) {
    const { guest, family } = arrivalWalks(road);
    for (const leg of [guest, family].flatMap((a) => [a.outside, a.inside]))
      expect(missedBy(road, WALKER, leg.points)).toBeLessThan(0.1);
    const theirs = roomsOn(family.inside.points);
    expect([...roomsOn(guest.inside.points)].filter((r) => theirs.has(r))).toEqual([]);
  }
});

test("a track passes through its keys and never beyond them", () => {
  const key = (x: number, seconds: number) =>
    ({ at: [x, 0, 0], looksAt: [x, -1, 0], seconds, clear: 1, air: 20 }) as const;
  const track = trackThrough([key(0, 0), key(1, 1), key(1.2, 5), key(9, 1), key(3, 2)]);
  expect(track.times.map((t) => track.sample(t).at[0])).toEqual([0, 1, 1.2, 9, 3]);
  for (let t = 0; t < track.seconds; t += 0.01) {
    const i = track.times.findLastIndex((v) => v <= t);
    const ends = [0, 1, 1.2, 9, 3].slice(i, i + 2);
    const x = track.sample(t).at[0];
    expect(x).toBeGreaterThanOrEqual(Math.min(...ends) - 1e-9);
    expect(x).toBeLessThanOrEqual(Math.max(...ends) + 1e-9);
  }
});
