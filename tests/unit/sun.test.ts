import { expect, test } from "bun:test";
import { LATITUDE, sunAt } from "../../src/sun.ts";

test("noon elevation at the equinox is 90 degrees minus the latitude", () => {
  const sun = sunAt(81, 12);
  expect(sun.elevation).toBeCloseTo(90 - LATITUDE, 1);
  expect(sun.azimuth).toBeCloseTo(180, 0);
});

test("the midsummer noon sun stands north of Tarim", () => {
  const { azimuth } = sunAt(172, 12);
  expect(Math.min(azimuth, 360 - azimuth)).toBeLessThan(1);
});

test("the sun rises in the east and sets in the west", () => {
  expect(sunAt(81, 7).azimuth).toBeLessThan(180);
  expect(sunAt(81, 17).azimuth).toBeGreaterThan(180);
});
