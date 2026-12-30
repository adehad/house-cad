import { expect, test } from "bun:test";
import {
  GRAVITY,
  OUTSIDE,
  airDensity,
  solveAir,
  windCoefficient,
  type AirLink,
} from "../../src/thermal/airflow.ts";
import { GAPS, LAYERS, SURFACES, ZONES, zoneOf } from "../../src/thermal/building.ts";
import { effectiveTemperature, underFan } from "../../src/thermal/comfort.ts";
import { wetBulb } from "../../src/thermal/clay.ts";
import { Slab } from "../../src/thermal/conduction.ts";
import { DEFAULT_CASE, STEPS, simulate, type Case } from "../../src/thermal/simulate.ts";
import { CEILING, DEPTH, WIDTH } from "../../src/plan.ts";
import { sunAt } from "../../src/sun.ts";
import { DAY_OF_YEAR, STATIONS } from "../../src/thermal/weather.ts";

const run = (change: Partial<Case> = {}) => simulate({ ...DEFAULT_CASE, season: "summer", ...change });
const peak = (r: ReturnType<typeof run>, zone: number) =>
  Math.max(...Array.from({ length: STEPS }, (_, k) => r.air[k * ZONES.length + zone]!));

test("a wall between steady temperatures passes heat at its U value", () => {
  const layer = { thickness: 0.35, conductivity: 0.8, density: 1800, heat: 900 };
  const wall = new Slab([layer], 7.7, 15, 3600, 20);
  for (let i = 0; i < 2000; i++) {
    wall.prepare(0, 0);
    wall.finish(20, 40);
  }
  const heat = (20 - wall.cells[0]!) * wall.linkA;
  expect(-heat).toBeCloseTo(20 / (1 / 7.7 + 0.35 / 0.8 + 1 / 15), 3);
});

test("a daily temperature wave fades with depth as theory says", () => {
  const layer = { thickness: 2, conductivity: 0.8, density: 1800, heat: 900 };
  const wall = new Slab([layer], 15, 7.7, 600, 0);
  const swing = [0, 0];
  for (let i = 0; i < 144 * 30; i++) {
    wall.prepare(0, 0);
    wall.finish(10 * Math.sin((2 * Math.PI * i) / 144), 0);
    if (i > 144 * 29) [2, 7].forEach((c, j) => (swing[j] = Math.max(swing[j]!, wall.cells[c]!)));
  }
  const depth = Math.sqrt((0.8 / (1800 * 900)) * (86400 / Math.PI));
  expect(swing[1]! / swing[0]!).toBeCloseTo(Math.exp(-0.2 / depth), 2);
});

test("warm air rises through two openings at the textbook rate", () => {
  const area = 0.5;
  const links: AirLink[] = [1, 4].map((z) => ({ a: 0, b: OUTSIDE, area, z, wind: 0 }));
  const flows = solveAir(links, [30], 20, [], new Float64Array(1));
  const inside = airDensity(30);
  const outside = airDensity(20);
  const drop = (outside - inside) * GRAVITY * 3;
  const mass = 0.6 * area * Math.sqrt((2 * drop) / (1 / outside + 1 / inside));
  expect(-flows[0]!).toBeCloseTo(mass, 3);
  expect(flows[1]!).toBeCloseTo(mass, 3);
});

test("wind pushes on the wall it meets and pulls on the others", () => {
  expect(windCoefficient(0, 1)).toBeCloseTo(0.6, 1);
  expect(windCoefficient(180, 1)).toBeLessThan(-0.2);
  expect(windCoefficient(90, 1)).toBeLessThan(-0.2);
  expect(windCoefficient(-40, 1.4)).toBeCloseTo(windCoefficient(40, 1.4), 9);
});

test("the thermal model covers the whole plan", () => {
  const sum = (face: string) => SURFACES.filter((s) => s.face === face).reduce((t, s) => t + s.area, 0);
  const holes = (face: string) => GAPS.filter((g) => g.face === face).reduce((t, g) => t + g.area, 0);
  for (const [face, width] of [
    ["A", DEPTH],
    ["B", WIDTH],
    ["C", DEPTH],
    ["D", WIDTH],
  ] as const)
    expect(sum(face) + holes(face)).toBeCloseTo(2 * width * CEILING, 6);
  expect(ZONES.reduce((t, z) => t + z.area, 0)).toBeCloseTo(2 * WIDTH * DEPTH, 6);
  expect(SURFACES.every((s) => s.area > 0)).toBe(true);
  expect(SURFACES.filter((s) => s.layers === LAYERS.floor)).toHaveLength(ZONES.length);
});

test("weather hours line up with the sun", () => {
  for (const s of STATIONS)
    for (const season of ["summer", "spring", "winter"] as const) {
      const { beam } = s.seasons[season];
      const lit = (h: number) => beam[h]! > 20;
      const middle = beam.reduce((t, v, h) => t + v * (h + 0.5), 0) / beam.reduce((t, v) => t + v, 0);
      expect(Math.abs(middle - 12)).toBeLessThan(0.1);
      for (let h = 0; h < 24; h++)
        if (lit(h)) expect(sunAt(DAY_OF_YEAR[season], h + 0.5).elevation).toBeGreaterThan(-4);
    }
});

test("heat and air balance over a repeating day", () => {
  for (const c of [{}, { windows: "night" }, { cooling: true }] as Partial<Case>[]) {
    const r = run(c);
    expect(Math.abs(r.drift)).toBeLessThan(0.01);
    for (const flows of r.flows) {
      const net = new Float64Array(ZONES.length);
      for (const f of flows) {
        if (f.from !== OUTSIDE) net[f.from]! -= f.kg;
        if (f.to !== OUTSIDE) net[f.to]! += f.kg;
      }
      // Bathroom fans and the kitchen hood take the rest.
      net.forEach((v, i) =>
        expect(v).toBeGreaterThan(ZONES[i]!.kind === "wet" || ZONES[i]!.kind === "kitchen" ? -1 : -1e-6),
      );
    }
  }
}, 30_000);

test("changes to the house push temperatures the right way", () => {
  const bed = zoneOf(1, "bed1");
  const plain = run();
  const heater = {
    id: "heater",
    room: "bed1",
    name: "Heater",
    icon: "plus" as const,
    watts: 1000,
    hours: [[0, 24]] as [number, number][],
  };
  expect(peak(run({ sources: [...DEFAULT_CASE.sources, heater] }), bed)).toBeGreaterThan(
    peak(plain, bed) + 0.3,
  );
  expect(peak(run({ neighbours: false }), bed)).toBeGreaterThan(peak(plain, bed));
  const cooled = run({ cooling: true });
  expect(peak(cooled, bed)).toBeLessThan(26.1);
  expect(cooled.electricity.cooling).toBeGreaterThan(0);
}, 30_000);

test("comfort matches the validation table in ASHRAE 55", () => {
  // Air, radiant, humidity %, speed, activity, clothing, expected. The table allows 0.5 either way.
  const table = [
    [25, 25, 50, 0.15, 1, 0.5, 23.8],
    [0, 25, 50, 0.15, 1, 0.5, 12.1],
    [30, 25, 50, 0.15, 1, 0.5, 26.4],
    [40, 25, 50, 0.15, 1, 0.5, 34.3],
    [25, 25, 10, 0.15, 1, 0.5, 23.3],
    [25, 25, 90, 0.15, 1, 0.5, 24.9],
    [25, 25, 50, 0.6, 1, 0.5, 21.3],
    [25, 25, 50, 1.1, 1, 0.5, 20.2],
    [25, 25, 50, 3, 1, 0.5, 18.6],
    [25, 40, 50, 0.15, 1, 0.5, 31.6],
    [25, 25, 50, 0.15, 1, 1, 27.2],
    [25, 25, 50, 0.15, 2, 0.5, 25.9],
    [29, 25, 50, 1.1, 1.5, 0.5, 25],
  ] as const;
  for (const [air, radiant, humidity, speed, activity, clothing, expected] of table) {
    const vapour = humidity * 1.33322 * Math.exp(18.6686 - 4030.183 / (air + 235));
    const got = effectiveTemperature(air, radiant, speed, vapour, { activity, clothing });
    expect(Math.abs(got - expected)).toBeLessThan(0.5);
  }
});

test("a fan makes a room feel cooler but adds its own heat", () => {
  expect(underFan(30, 1200)).toBeLessThan(28.5);
  const bed = zoneOf(1, "bed1");
  expect(peak(run({ fans: true }), bed)).toBeGreaterThanOrEqual(peak(run({ fans: false }), bed));
}, 30_000);

test("closed blinds stop the breeze from the garden", () => {
  const through = (blinds: Case["blinds"]) =>
    run({ blinds })
      .flows.flat()
      .filter((f) => f.gap.id === "1-bed1-band")
      .reduce((t, f) => t + f.kg, 0);
  expect(through("closed")).toBeLessThan(through("raised") * 0.3);
}, 30_000);

test("the wet bulb matches a published chart", () => {
  const vapour = 0.2 * 610.94 * Math.exp((17.625 * 40) / (40 + 243.04));
  expect(Math.abs(wetBulb(40, vapour) - 22.1)).toBeLessThan(0.7);
});

test("wet clay cools both gardens, and needs little water in winter", () => {
  const wet = run();
  const dry = run({ clay: false });
  for (const flat of [0, 1]) {
    const garden = zoneOf(flat, "garden");
    expect(peak(wet, garden)).toBeLessThan(peak(dry, garden) - 0.5);
  }
  expect(wet.water).toBeGreaterThan(20);
  expect(dry.water).toBe(0);
  expect(run({ season: "winter" }).water).toBeLessThan(wet.water / 5);
}, 30_000);
