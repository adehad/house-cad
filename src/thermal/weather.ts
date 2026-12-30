import stations from "./weather.json";

export type Season = "summer" | "spring" | "winter";
/** Hourly means in solar time. Vapour is water vapour pressure in Pa. Each value belongs to the middle of its hour. */
export type Day = Record<
  "air" | "vapour" | "infrared" | "beam" | "diffuse" | "wind" | "fromEast" | "fromNorth",
  number[]
>;
export type Station = { id: string; name: string; period: string; seasons: Record<Season, Day> };

export const STATIONS: Station[] = stations;
export const DAY_OF_YEAR: Record<Season, number> = { summer: 172, spring: 81, winter: 355 };

/** A value at any hour, blended between the hours on each side. */
export function atHour(values: ArrayLike<number>, hour: number): number {
  const n = values.length;
  const place = (hour / 24) * n - 0.5;
  const low = Math.floor(place);
  const from = values[(low + n) % n]!;
  return from + (values[(low + 1 + n) % n]! - from) * (place - low);
}
