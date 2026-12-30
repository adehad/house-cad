import {
  CEILING,
  FLATS,
  LANTERN,
  LANTERN_WALL,
  OUTER_WALL,
  ROOF,
  SHAFT_WALL,
  WELLS,
  contains,
  flanks,
  grow,
  roomAt,
} from "../plan.ts";
import type { Side } from "../plan.ts";
import { BALCONY } from "../outside.ts";
import { OUTSIDE, airDensity } from "../thermal/airflow.ts";
import { ZONES, zoneOf, type Gap } from "../thermal/building.ts";
import { ADDED_VAPOUR, bankTowards } from "../thermal/clay.ts";
import { DEFAULT_CASE, STEPS, windAtLantern, type Case, type Result } from "../thermal/simulate.ts";
import { trackThrough, type Key, type Point, type Stop, type Tour } from "./track.ts";

/** A hot hour with the wind on the end of the lantern whose flaps are drawn open. */
export const AIR_SEASON = "summer";
export const AIR_HOUR = 15;
export const airCase = (house: Pick<Case, "road" | "neighbours">): Case => ({
  ...DEFAULT_CASE,
  season: AIR_SEASON,
  ...house,
});

/** How far the view into the garden falls for each metre away. */
const GLANCE = 0.25;

const COMPASS = ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"];
const degrees = (v: number) => `${v.toFixed(1)}\u00a0°C`;

/** The high openings that carry the most air from a garden into a room beside it and on outside. */
function wayOut(flows: Result["flows"][number], garden: number) {
  const through = (from: number, leads: (to: number) => boolean) => {
    const sums = new Map<Gap, { to: number; kg: number }>();
    for (const f of flows)
      if (f.from === from && f.gap.kind === "high" && leads(f.to))
        sums.set(f.gap, { to: f.to, kg: f.kg + (sums.get(f.gap)?.kg ?? 0) });
    return [...sums].map(([gap, sum]) => ({ gap, ...sum }));
  };
  const ways = through(garden, (to) => to !== OUTSIDE).flatMap((band) =>
    through(band.to, (to) => to === OUTSIDE).map((window) => ({
      room: band.to,
      band: band.gap,
      window: window.gap,
      kg: Math.min(band.kg, window.kg),
    })),
  );
  if (!ways.length) throw new Error("No air leaves the garden through high windows");
  return ways.reduce((best, w) => (w.kg > best.kg ? w : best));
}

/** Follows the wind from the roof through the lantern, the clay and a garden, and out again. */
export function airTour(c: Case, result: Result, flat: 0 | 1): Tour {
  const step = Math.floor((AIR_HOUR / 24) * STEPS);
  const temperature = (zone: number) => result.air[step * ZONES.length + zone]!;
  const garden = zoneOf(flat, "garden");
  const flows = result.flows[step]!;
  const outside = result.outside[step]!;
  const caught = flows.find((f) => f.gap.id === `catcher-${flat}`)!;
  if (caught.from !== OUTSIDE) throw new Error("No wind comes down the lantern");
  const cooledBy = result.damp[flat][step]! / ADDED_VAPOUR;
  const cooled = outside - cooledBy;
  const wind = windAtLantern(c, AIR_HOUR);
  const out = wayOut(flows, garden);

  const keys: Key[] = [];
  const go = (seconds: number, at: Point, looksAt: Point, clear: number, air: number) =>
    keys.push({ seconds, at, looksAt, clear, air }) - 1;

  // Along the wind to the open end of the lantern.
  const { x, y, w, d, deck, top } = LANTERN;
  const inward = wind.end === "north" ? 1 : -1;
  const face = wind.end === "north" ? y : y + d;
  const bank = bankTowards(flat, wind.end);
  const lane = bank.x + bank.w / 2;
  const scoop = ROOF + (deck + top) / 2;
  const windward = (away: number, z: number): Point => [
    x + w / 2 + Math.sin(wind.bearing) * away,
    face - Math.cos(wind.bearing) * away,
    z,
  ];
  const start = go(0, windward(13, ROOF + top + 4), [x + w / 2, y + d / 2, ROOF + deck], 2.4, outside);
  const mouth: Point = [lane, face + inward, scoop];
  go(6, windward(6.5, ROOF + top + 1.6), [lane, face, ROOF + top], 1.8, outside);
  const lantern = go(4, [lane, face - inward * 2.6, scoop + 0.35], mouth, 0.6, outside);
  const clay = go(6, [lane, face - inward * 0.45, scoop], mouth, bank.w / 3, outside);

  // Through the tubes, round the wall between the flats if the well is not straight ahead, and down.
  const well = WELLS[flat];
  const middle = [well.x + well.w / 2, well.y + well.d / 2] as const;
  const past = face + inward * (0.12 + bank.rows * bank.pitch + 0.2);
  const ahead: Point = [lane, past + inward * 3, scoop - 0.2];
  go(5, [lane, past, scoop], ahead, bank.w / 3, cooled);
  if (lane < well.x || lane > well.x + well.w) {
    const across = LANTERN_WALL.find((p) => p.w > p.d)!;
    const corner = inward > 0 ? across.y + across.d + 0.4 : across.y - 0.4;
    go(2.5, [lane, corner, scoop], [...middle, ROOF + deck], 0.3, cooled);
  }

  const passage = (gap: Gap, room: number) => {
    const o = gap.opening!;
    const at = (along: number, away: number, z: number): Point =>
      o.axis === "x" ? [o.at + away, along, z] : [along, o.at + away, z];
    const beyond = roomAt(...(at((o.a + o.b) / 2, 0.05, 0).slice(0, 2) as [number, number]))?.id;
    return { at, o, sign: beyond === (room === OUTSIDE ? undefined : ZONES[room]!.room) ? 1 : -1 };
  };
  const band = passage(out.band, out.room);
  const window = passage(out.window, OUTSIDE);
  const height = (Math.max(out.band.bottom, out.window.bottom) + out.window.top) / 2;
  // A third of the way along from the end nearer the well, clear of a fan in the middle of the room.
  const along = ({ axis, a, b }: { axis: "x" | "y"; a: number; b: number }) => {
    const [first, second] = [a + (b - a) / 3, b - (b - a) / 3];
    const wellAt = middle[axis === "x" ? 1 : 0];
    return Math.abs(second - wellAt) < Math.abs(first - wellAt) ? second : first;
  };
  const [bandAt, windowAt] = [along(band.o), along(window.o)];
  const ceiling = FLATS[flat] + CEILING;
  const doorway = band.at(bandAt, 0, height);
  const entry = band.at(bandAt, -band.sign * 1.1, height);
  // The shaft down to the lower flat stands in the upper garden, so the way out may have to go round it.
  const shaft = grow(WELLS[0], SHAFT_WALL + 0.45);
  const blocked =
    flat === 1 &&
    Array.from({ length: 50 }, (_, i) => i / 50).some((t) =>
      contains(shaft, middle[0] + (entry[0] - middle[0]) * t, middle[1] + (entry[1] - middle[1]) * t),
    );
  const corner: Point | undefined = blocked ? [entry[0], shaft.y + shaft.d, height] : undefined;
  const heading = corner ?? doorway;
  /** A point on the floor part way from the well to the way out, to look at while sinking. */
  const floorAhead: Point = [
    middle[0] + (heading[0] - middle[0]) * 0.22,
    middle[1] + (heading[1] - middle[1]) * 0.22,
    FLATS[flat],
  ];
  const sinking = go(3, [...middle, scoop - 0.35], floorAhead, well.w / 3, cooled);
  const overGarden = go(flat ? 5 : 8, [...middle, ceiling + 0.3], floorAhead, well.w / 3, cooled);

  const inGarden = go(
    3,
    [...middle, ceiling - 1.1],
    [
      heading[0],
      heading[1],
      ceiling - 1.1 - GLANCE * Math.hypot(heading[0] - middle[0], heading[1] - middle[1]),
    ],
    1,
    cooled,
  );
  if (corner) go(3.5, corner, entry, 0.4, temperature(garden));
  go(corner ? 3.5 : 7, entry, band.at(bandAt, band.sign * 2, height), 0.6, temperature(garden));
  const before = window.at(windowAt, -window.sign * 0.8, height);
  const leaving = go(2, band.at(bandAt, band.sign * 0.4, height), before, 0.35, temperature(garden));
  go(4, before, window.at(windowAt, window.sign * 3, height), 0.5, temperature(out.room));
  const side = out.window.face as Side;
  if (flanks(c.road).includes(side)) {
    const edge = window.sign * (OUTER_WALL + 0.25);
    go(3, window.at(windowAt, edge, height), window.at(windowAt, 2 * edge, height + 0.4), 0.3, outside);
  } else {
    const edge = window.sign * (OUTER_WALL + BALCONY);
    go(3, window.at(windowAt, edge, height), window.at(windowAt, 3 * edge, height), 0.6, outside);
    go(
      6,
      window.at(windowAt, edge + window.sign * 9, height + 3),
      window.at(windowAt, -4 * edge, height),
      2,
      outside,
    );
  }

  const { times, ...track } = trackThrough(keys);
  const flatName = `flat ${flat + 1}`;
  const lastRoom = ZONES[out.room]!.name.toLowerCase();
  const theRoom = /\d$/.test(lastRoom) ? lastRoom : `the ${lastRoom}`;
  const litres = Math.round((caught.kg / airDensity(cooled)) * 100) * 10;
  const tubes = bank.across * bank.rows;
  const stop = (
    from: number,
    view: number,
    title: string,
    reading: Stop["reading"],
    words: string,
  ): Stop => ({
    title,
    reading,
    words,
    from: times[from]!,
    view: times[view]!,
  });
  return {
    name: `Ride the air, ${flatName}`,
    note: "Temperatures, wind and flow come from the heat model, which is not verified. The path, its speed and the streaks are only illustrative.",
    track,
    scenes: [{ from: 0, season: AIR_SEASON, hour: AIR_HOUR, blinds: "raised" }],
    streaks: "air",
    stops: [
      stop(
        start,
        start,
        "Wind over the solar roof",
        { value: degrees(outside), of: "outside" },
        `Three o'clock on a summer afternoon. Wind of ${wind.speed.toFixed(1)}\u00a0m/s blows from the ${COMPASS[Math.round(((wind.bearing / Math.PI) * 4 + 8) % 8) % 8]} over the panels.`,
      ),
      stop(
        lantern,
        lantern,
        "Caught by the cloth lantern",
        { value: `${litres} litres`, of: "of air a second" },
        `Flaps open towards the wind. A wall inside splits the air between the flats, and this side feeds ${flatName}.`,
      ),
      stop(
        clay,
        clay,
        "Past the wet clay",
        { value: `−${degrees(cooledBy)}`, of: "past the tubes" },
        `Water soaks through ${tubes} clay tubes. As it dries, it takes heat out of the air.`,
      ),
      stop(
        sinking,
        overGarden,
        "Down the light well",
        { value: degrees(cooled), of: "in the shaft" },
        flat
          ? "Wind pushes the air down, and cool air is heavier, so it sinks. The same shaft brings daylight."
          : "Wind pushes the air down, and cool air is heavier, so it sinks. The walls keep it apart from flat 2 on the way.",
      ),
      stop(
        inGarden,
        inGarden,
        "Into the garden majlis",
        { value: degrees(temperature(garden)), of: "in the garden" },
        `Cool air mixes with warm air from the rooms around. The garden ends up ${degrees(outside - temperature(garden))} cooler than outside.`,
      ),
      stop(
        leaving,
        leaving,
        "Out through the high windows",
        { value: degrees(temperature(out.room)), of: `in ${theRoom}` },
        `More air leaves the garden this way than by any other high windows. It crosses ${theRoom} and carries warmth out.`,
      ),
    ],
  };
}
