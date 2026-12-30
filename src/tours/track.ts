import type { Blinds } from "../blinds.ts";
import type { Season } from "../thermal/weather.ts";

/** x and y on the plan, then height above the road, m. */
export type Point = readonly [number, number, number];

/** One place on a tour. Values between two places never go beyond the values at either one. */
export type Key = {
  at: Point;
  looksAt: Point;
  /** Time to get here from the place before, s. */
  seconds: number;
  /** Clear distance around the path, m. No streaks are drawn where it is 0. */
  clear: number;
  /** Air temperature, C. */
  air: number;
};

export type Moment = { at: Point; yaw: number; pitch: number; clear: number; air: number };

export type Track = {
  seconds: number;
  sample(time: number): Moment;
};

/** Smooth motion through every key. Yaw 0 looks towards side B, as it does for a walker. */
export function trackThrough(keys: Key[]): Track & { times: number[] } {
  const times: number[] = [];
  const rows: number[][] = [];
  for (const [i, k] of keys.entries()) {
    times.push(i ? times[i - 1]! + k.seconds : 0);
    const [dx, dy, dz] = k.looksAt.map((v, axis) => v - k.at[axis]!) as [number, number, number];
    let yaw = Math.atan2(-dx, -dy);
    const last = rows.at(-1)?.[3] ?? yaw;
    yaw += Math.round((last - yaw) / (2 * Math.PI)) * 2 * Math.PI;
    rows.push([...k.at, yaw, Math.atan2(dz, Math.hypot(dx, dy)), k.clear, k.air]);
  }
  const slopes = rows.map((row, i) => row.map((_, column) => slopeAt(times, rows, i, column)));

  const sample = (time: number): Moment => {
    const t = Math.min(times.at(-1)!, Math.max(0, time));
    const next = Math.max(
      1,
      times.findIndex((v) => v >= t),
    );
    const span = times[next]! - times[next - 1]!;
    const u = (t - times[next - 1]!) / span;
    const [x, y, z, yaw, pitch, clear, air] = rows[next]!.map((to, c) => {
      const from = rows[next - 1]![c]!;
      const rise = u * u * (3 - 2 * u);
      return (
        from +
        (to - from) * rise +
        span * u * (1 - u) * ((1 - u) * slopes[next - 1]![c]! - u * slopes[next]![c]!)
      );
    }) as [number, number, number, number, number, number, number];
    return { at: [x, y, z], yaw, pitch, clear, air };
  };
  return { seconds: times.at(-1)!, times, sample };
}

/** Rate of change at a key, after Fritsch and Butland (1984), which cannot overshoot. */
function slopeAt(times: number[], rows: number[][], i: number, column: number): number {
  if (i === 0 || i === rows.length - 1) return 0;
  const before = times[i]! - times[i - 1]!;
  const after = times[i + 1]! - times[i]!;
  const s0 = (rows[i]![column]! - rows[i - 1]![column]!) / before;
  const s1 = (rows[i + 1]![column]! - rows[i]![column]!) / after;
  if (s0 * s1 <= 0) return 0;
  const w0 = 2 * after + before;
  const w1 = after + 2 * before;
  return (w0 + w1) / (w0 / s0 + w1 / s1);
}

export type Stop = {
  title: string;
  /** The figure the stop is about, with what it measures. */
  reading: { value: string; of: string };
  words: string;
  /** When the stop starts, and when its view is best for a still picture, s. */
  from: number;
  view: number;
};

/** How the house stands while part of a tour plays. */
export type Setting = { season: Season; hour: number; blinds: Blinds };

/** Part of a tour in one place at one hour. The view fades out before the next one. */
export type Scene = Setting & { from: number };

export type Tour = {
  name: string;
  /** What is only illustrative or not verified. */
  note: string;
  track: Track;
  stops: Stop[];
  scenes: Scene[];
  /** Colour of the streaks along the way, or "air" to colour them by temperature. Without it there are none. */
  streaks?: string;
};

type Part = Setting & { track: Track; stops: Stop[] };

/** Joins parts that each count time from their own start. */
export function joinParts(parts: Part[]): Pick<Tour, "track" | "stops" | "scenes"> {
  const starts: number[] = [];
  let seconds = 0;
  for (const p of parts) {
    starts.push(seconds);
    seconds += p.track.seconds;
  }
  return {
    track: {
      seconds,
      sample(time) {
        const i = Math.max(
          0,
          starts.findLastIndex((s) => s <= time),
        );
        return parts[i]!.track.sample(time - starts[i]!);
      },
    },
    stops: parts.flatMap((p, i) =>
      p.stops.map((s) => ({ ...s, from: s.from + starts[i]!, view: s.view + starts[i]! })),
    ),
    scenes: parts.map(({ season, hour, blinds }, i) => ({ season, hour, blinds, from: starts[i]! })),
  };
}
