import { expect, test } from "bun:test";
import { TURNING_RADIUS, bestView, inDoorSwing, reachable, turningCircles } from "../../src/audit.ts";
import { WALKER, WHEELCHAIR, buildWorld, move, type Body, type Mover } from "../../src/nav.ts";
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

const MENS_LOBBY = [3.9, 15] as const;
const WOMENS_LOBBY = [9.7, 4.2] as const;

test("a wheelchair reaches every room from either lift", () => {
  const all = ROOMS.map((r) => r.id).sort();
  expect([...reachable(...MENS_LOBBY)].sort()).toEqual(all);
  expect([...reachable(...WOMENS_LOBBY)].sort()).toEqual(all);
});

test("women reach the kitchen without entering the men's majlis, and the reverse for men", () => {
  expect(reachable(...WOMENS_LOBBY, ["mens"]).has("kitchen")).toBe(true);
  expect(reachable(...MENS_LOBBY, ["womens"]).has("kitchen")).toBe(true);
});

test("a wheelchair can turn in every room", () => {
  const tight = turningCircles()
    .filter((t) => t.radius < TURNING_RADIUS)
    .map((t) => `${t.room} ${(t.radius * 2).toFixed(2)} m`);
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
    const loop = [at(1.8, 15), at(1.8, 18.6), at(0.6, 18.6), at(0.6, 15)];
    const [x, y] = at(3.9, 15);
    const end = walk(WALKER, "D", { x, y, z: 0.4 }, [...loop, ...loop, ...loop]);
    expect(end.z).toBeCloseTo(ROOF, 5);
  }
});

test("a wheelchair cannot take the stairs", () => {
  const end = walk(WHEELCHAIR, "D", { x: 3.9, y: 15, z: FLATS[0] }, [
    [1.8, 15],
    [1.8, 18.6],
  ]);
  expect(end.z).toBe(FLATS[0]);
});

test("a wheelchair gets from the road into both lifts, whichever side the road is on", () => {
  const { lift } = CORE_PARTS;
  const routes: Record<Side, { start: [number, number]; enter: [number, number][] }> = {
    A: {
      start: [-4.2, 12.7],
      enter: [
        [3.9, 12.7],
        [6.5, 13.4],
      ],
    },
    B: {
      start: [2.6, -4.2],
      enter: [
        [2.6, 4.9],
        [4.1, 5.8],
        [4.1, 13.4],
        [6.5, 13.4],
      ],
    },
    C: {
      start: [WIDTH + 4.2, 6.8],
      enter: [
        [9.9, 6.8],
        [9.9, 13],
        [6.5, 13.4],
      ],
    },
    D: { start: [6.5, DEPTH + 4.2], enter: [[6.5, 13.4]] },
  };
  for (const road of ["A", "B", "C", "D"] as const) {
    const { start, enter } = routes[road];
    const from = { x: start[0], y: start[1], z: 0 };
    const mens = walk(WHEELCHAIR, road, from, [...enter, [3.92, 13.4], [3.92, 15], [3.65, 15], [3.65, 16.8]]);
    expect(contains(lift, mens.x, mens.y), `men's lift, road on ${road}`).toBe(true);
    const womens = walk(WHEELCHAIR, road, from, [
      ...enter,
      [9.88, 13],
      [9.88, 4.2],
      [10.15, 4.2],
      [10.15, 2.4],
    ]);
    expect(contains(placeInCore(CORES[1]!, lift), womens.x, womens.y), `women's lift, road on ${road}`).toBe(
      true,
    );
  }
});

test("no room opens with the viewer against a door", () => {
  const blocked = ROOMS.map((r) => ({ room: r.id, ...bestView(r.id) })).filter((v) => inDoorSwing(v.x, v.y));
  expect(blocked).toEqual([]);
});
