import { expect, test } from "bun:test";
import { TURNING_RADIUS, bestView, inDoorSwing, reachable, turningCircles } from "../../src/audit.ts";
import {
  CLIMBS,
  FLIGHT_STEPS,
  WALKER,
  WHEELCHAIR,
  buildWorld,
  move,
  type Body,
  type Mover,
} from "../../src/nav.ts";
import { HOUSE, laneEntries } from "../../src/outside.ts";
import {
  CORES,
  CORE_PARTS,
  DEPTH,
  FLATS,
  ROOF,
  ROOMS,
  WIDTH,
  contains,
  placeInCore,
  type Side,
} from "../../src/plan.ts";

const MENS_LOBBY = [3.9, 15.7] as const;
const WOMENS_LOBBY = [9.7, 4.9] as const;
const FLOORS = [0, 1] as const;

test("a wheelchair reaches every room from either lift", () => {
  const all = ROOMS.map((r) => r.id).sort();
  for (const flat of FLOORS)
    for (const [x, y] of [MENS_LOBBY, WOMENS_LOBBY]) expect([...reachable(flat, x, y)].sort()).toEqual(all);
});

test("women reach the kitchen without entering the men's majlis, and the reverse for men", () => {
  for (const flat of FLOORS) {
    expect(reachable(flat, ...WOMENS_LOBBY, ["mens"]).has("kitchen")).toBe(true);
    expect(reachable(flat, ...MENS_LOBBY, ["womens"]).has("kitchen")).toBe(true);
  }
});

test("a wheelchair can turn in every room", () => {
  const tight = FLOORS.flatMap((flat) =>
    turningCircles(flat)
      .filter((t) => t.radius < TURNING_RADIUS)
      .map((t) => `flat ${flat + 1} ${t.room} ${(t.radius * 2).toFixed(2)} m`),
  );
  expect(tight).toEqual([]);
});

function walk(body: Body, road: Side, start: Mover, points: [number, number][]): Mover {
  const world = buildWorld(road);
  return points.reduce((at, [x, y]) => move(world, body, at, x - at.x, y - at.y), start);
}

test("stairs lead from the ground to the roof in both cores", () => {
  for (const core of CORES) {
    const at = (x: number, y: number): [number, number] => {
      const p = placeInCore(core, { x, y, w: 0, d: 0 });
      return [p.x, p.y];
    };
    const loop = [at(1.8, 15.7), at(1.8, 20), at(0.6, 20), at(0.6, 15.7)];
    const [x, y] = at(3.9, 15.7);
    const end = walk(WALKER, "D", { x, y, z: 0.4 }, [...loop, ...loop, ...loop]);
    expect(end.z).toBeCloseTo(ROOF, 5);
  }
});

test("stairs are easy to climb", () => {
  for (const [from, to] of CLIMBS) {
    const rise = (to - from) / 2 / FLIGHT_STEPS;
    const tread = CORE_PARTS.flightUp.d / FLIGHT_STEPS;
    expect(rise).toBeLessThanOrEqual(0.18);
    expect(tread).toBeGreaterThanOrEqual(0.25);
  }
});

test("a wheelchair cannot take the stairs", () => {
  const end = walk(WHEELCHAIR, "D", { x: 3.9, y: 15.7, z: FLATS[0] }, [
    [1.8, 15.7],
    [1.8, 20],
  ]);
  expect(end.z).toBe(FLATS[0]);
});

test("a wheelchair gets from the road into both lifts, whichever side the road is on", () => {
  const { lift } = CORE_PARTS;
  const routes: Record<Side, { start: [number, number]; enter: [number, number][] }> = {
    A: {
      start: [-4.2, 13.4],
      enter: [
        [3.9, 13.4],
        [6.5, 14.1],
      ],
    },
    B: {
      start: [2.6, -4.2],
      enter: [
        [2.6, 5.6],
        [4.1, 6.5],
        [4.1, 14.1],
        [6.5, 14.1],
      ],
    },
    C: {
      start: [WIDTH + 4.2, 7.5],
      enter: [
        [9.9, 7.5],
        [9.9, 13.7],
        [6.5, 14.1],
      ],
    },
    D: { start: [6.5, DEPTH + 4.2], enter: [[6.5, 14.1]] },
  };
  for (const road of ["A", "B", "C", "D"] as const) {
    const { start, enter } = routes[road];
    const from = { x: start[0], y: start[1], z: 0 };
    const mens = walk(WHEELCHAIR, road, from, [
      ...enter,
      [3.92, 14.1],
      [3.92, 15.7],
      [3.65, 15.7],
      [3.65, 17.5],
    ]);
    expect(contains(lift, mens.x, mens.y), `men's lift, road on ${road}`).toBe(true);
    const womens = walk(WHEELCHAIR, road, from, [
      ...enter,
      [9.88, 13.7],
      [9.88, 4.9],
      [10.15, 4.9],
      [10.15, 3.1],
    ]);
    expect(contains(placeInCore(CORES[1]!, lift), womens.x, womens.y), `women's lift, road on ${road}`).toBe(
      true,
    );
  }
});

test("no room opens with the viewer against a door", () => {
  const blocked = FLOORS.flatMap((flat) =>
    ROOMS.map((r) => ({ flat, room: r.id, ...bestView(flat, r.id) })),
  ).filter((v) => inDoorSwing(v.x, v.y));
  expect(blocked).toEqual([]);
});

test("a wheelchair reaches each entrance along its own side passage", () => {
  for (const { core, landing, ramp } of laneEntries("D")) {
    const x = ramp!.x + ramp!.w / 2;
    const inside = placeInCore(core, { x: 0.6, y: 15.7, w: 0, d: 0 });
    const end = walk(WHEELCHAIR, "D", { x, y: DEPTH + 2.5, z: 0 }, [
      [x, landing.y + landing.d / 2],
      [inside.x, inside.y],
    ]);
    expect(contains(placeInCore(core, CORE_PARTS.lobby), end.x, end.y), core.name).toBe(true);
  }
});

test("a wheelchair gets onto the balconies and nobody gets off their ends", () => {
  for (const z of FLATS)
    for (const { inside, out } of [
      { inside: [7.8, 0.7], out: -1 },
      { inside: [7.5, 19.8], out: 1 },
    ] as const) {
      const deep = out < 0 ? -0.8 : DEPTH + 0.8;
      const start = { x: inside[0], y: inside[1], z };
      const at = walk(WHEELCHAIR, "D", start, [[inside[0], deep]]);
      expect(at.y).toBeCloseTo(deep, 1);
      expect(at.z).toBe(z);
      for (const [x, y] of [
        [-4, deep],
        [WIDTH + 4, deep],
        [inside[0], deep + out * 4],
      ] as const) {
        const end = walk(WALKER, "D", at, [[x, y]]);
        expect(end.z).toBe(z);
        expect(contains(HOUSE, end.x, HOUSE.y + 1)).toBe(true);
      }
    }
});
