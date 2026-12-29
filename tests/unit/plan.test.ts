import { expect, test } from "bun:test";
import {
  BREEZE_PATHS,
  DEPTH,
  OPENINGS,
  PERGOLA,
  ROOMS,
  WIDTH,
  contains,
  flanks,
  pergolaViewPasses,
  sightlinePasses,
  windowsOn,
} from "../../src/plan.ts";
import { WALLS } from "../../src/walls.ts";
import { FURNITURE } from "../../src/furniture.ts";

test("rooms cover the floor once", () => {
  const wrong: string[] = [];
  for (let x = 0.05; x < WIDTH; x += 0.1)
    for (let y = 0.05; y < DEPTH; y += 0.1) {
      const hits = ROOMS.filter((r) => r.rects.some((q) => contains(q, x, y))).length;
      if (hits !== 1) wrong.push(`${x.toFixed(2)},${y.toFixed(2)}: ${hits}`);
    }
  expect(wrong).toEqual([]);
});

test("every wall on a breeze path has an opening on it", () => {
  for (const path of BREEZE_PATHS) {
    const crossed = WALLS.filter((w) => w.axis !== path.axis && w.a < path.at && w.b > path.at);
    expect(crossed.length).toBeGreaterThan(3);
    for (const wall of crossed)
      expect(
        wall.openings.some((o) => o.a < path.at && o.b > path.at),
        `wall ${wall.axis}=${wall.at} blocks ${path.axis}=${path.at}`,
      ).toBe(true);
  }
});

test("every bedroom, majlis, kitchen and bathroom has an outside opening", () => {
  const outside = OPENINGS.filter((o) => (o.axis === "x" ? [0, WIDTH] : [0, DEPTH]).includes(o.at));
  for (const room of ROOMS.filter((r) => ["bed", "majlis", "kitchen", "wet"].includes(r.kind))) {
    const own = outside.filter((o) => {
      const middle = (o.a + o.b) / 2;
      return room.rects.some((r) => (o.axis === "x" ? contains(r, o.at, middle) : contains(r, middle, o.at)));
    });
    expect(own.length, room.id).toBeGreaterThan(0);
  }
});

test("no straight view passes the bent slats", () => {
  let open = 0;
  for (let deg = -89; deg <= 89; deg += 0.25)
    for (let i = 0; i < 100; i++)
      if (
        sightlinePasses(
          (i / 100) * PERGOLA.spacing,
          Math.tan((deg * Math.PI) / 180),
          PERGOLA.spacing,
          PERGOLA.leg,
        )
      )
        open++;
  expect(open).toBe(0);
});

test("the slat check does find a view when slats are too far apart", () => {
  expect(sightlinePasses(0.15, 0, 0.3, 0.1)).toBe(true);
});

test("the hob is against an outer wall", () => {
  const hob = FURNITURE.find((f) => f.kind === "hob")!;
  expect(DEPTH - (hob.y + hob.d)).toBeLessThan(0.1);
});

test("no straight view passes the pergola, including across its corners", () => {
  const { x, y, w, d } = PERGOLA;
  let seed = 7;
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  let open = 0;
  for (let i = 0; i < 200_000; i++) {
    const x0 = x + random() * w;
    const y0 = y + random() * d;
    const reach = random() < 0.5 ? 0.4 : 4;
    if (pergolaViewPasses(x0, y0, x0 + (random() - 0.5) * reach, y0 + (random() - 0.5) * reach)) open++;
  }
  expect(open).toBe(0);
});

test("no window faces a window of the house next door", () => {
  for (const road of ["C", "D"] as const)
    for (const side of flanks(road)) {
      const length = side === "A" || side === "C" ? DEPTH : WIDTH;
      const own = windowsOn(side);
      const facing = own.map(([a, b]) => [length - b, length - a] as const);
      expect(own.length).toBeGreaterThan(1);
      for (const [a, b] of own)
        for (const [c, d] of facing)
          expect(b <= c || d <= a, `side ${side}: ${a}-${b} faces ${c}-${d}`).toBe(true);
    }
});
