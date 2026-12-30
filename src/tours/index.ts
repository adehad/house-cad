import type { RoadSide } from "../render/scene.ts";
import { simulateSlowly } from "../thermal/simulate.ts";
import { airCase, airTour } from "./air.ts";
import { arrivalsTour } from "./arrivals.ts";
import { dayTour } from "./day.ts";
import { daylightTour } from "./daylight.ts";
import { rainTour } from "./rain.ts";
import type { Tour } from "./track.ts";
import { wheelsTour } from "./wheels.ts";

type House = { road: RoadSide; neighbours: boolean };
type Prepare = (house: House, wanted: () => boolean) => Tour | Promise<Tour | undefined>;

const air =
  (flat: 0 | 1): Prepare =>
  async (house, wanted) => {
    const c = airCase(house);
    const result = await simulateSlowly(c, wanted);
    return result && airTour(c, result, flat);
  };

/** Each tour by the name its button in the page carries. */
export const TOURS = {
  day: dayTour,
  arrivals: ({ road }) => arrivalsTour(road),
  wheels: ({ road }) => wheelsTour(road),
  daylight: daylightTour,
  rain: rainTour,
  "air-1": air(0),
  "air-2": air(1),
} satisfies Record<string, Prepare>;
export type TourId = keyof typeof TOURS;
