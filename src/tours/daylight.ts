import { CEILING, CLOTH_LIGHT, FLATS, LANTERN, OPENINGS, ROOF, ROOMS, WELLS } from "../plan.ts";
import { sidesOf } from "../blinds.ts";
import { FANS } from "../fittings.ts";
import { sunAt } from "../sun.ts";
import { DAY_OF_YEAR } from "../thermal/weather.ts";
import { metres, middleOf, roomSpot } from "./arrivals.ts";
import { trackThrough, type Key, type Point, type Tour } from "./track.ts";

const SETTING = { season: "spring", hour: 12, blinds: "raised" } as const;

/** Follows daylight from the sun through the lantern into a bedroom of the lower flat. */
export function daylightTour(): Tour {
  const base = FLATS[0];
  const well = WELLS[0];
  const middle = middleOf(well);
  // The bedroom whose high windows onto the garden are nearest to the well.
  const windows = OPENINGS.flatMap((o) => {
    if (o.kind !== "high" || o.axis !== "x") return [];
    const { low, high } = sidesOf(o);
    const room = [low, high].find((id) => ROOMS.some((r) => r.id === id && r.kind === "bed"));
    return room && [low, high].includes("garden")
      ? [{ o, room, away: Math.hypot(o.at - middle.x, (o.a + o.b) / 2 - middle.y) }]
      : [];
  });
  const { o, room } = windows.reduce((a, b) => (b.away < a.away ? b : a));
  const name = ROOMS.find((r) => r.id === room)!.name.toLowerCase();
  const inward = Math.sign(roomSpot(room).x - o.at);
  // A third of the way along the glass from one end or the other, whichever is clearer of the fans.
  const fanGap = (y: number) => Math.min(...FANS.map((f) => Math.hypot(f.x - o.at, f.y - y)));
  const [near, off] = [o.a + (o.b - o.a) / 3, o.b - (o.b - o.a) / 3];
  const glass = fanGap(near) > fanGap(off) ? near : off;
  const height = base + (Math.max(o.sill, 2.6) + o.head) / 2;
  const far = ROOMS.find((r) => r.id === room)!.rects[0]!;
  const end: Point = [inward < 0 ? far.x + 0.7 : far.x + far.w - 0.7, glass, base + 1.7];

  const { elevation, azimuth } = sunAt(DAY_OF_YEAR[SETTING.season], SETTING.hour);
  const bearing = (azimuth * Math.PI) / 180;
  const flat = 1 / Math.tan((elevation * Math.PI) / 180);
  const cloth = ROOF + LANTERN.top + 0.8;
  const above = (rise: number): Point => [
    middle.x + Math.sin(bearing) * flat * rise,
    middle.y - Math.cos(bearing) * flat * rise,
    cloth + rise,
  ];
  const keys: Key[] = [];
  const go = (seconds: number, at: Point, looksAt: Point, clear: number) =>
    keys.push({ seconds, at, looksAt, clear, air: 0 }) - 1;
  const floor: Point = [middle.x + inward * 0.6, middle.y, base];

  const sun = go(0, above(14), [middle.x, middle.y, cloth], 2.5);
  const lantern = go(8, above(6), [middle.x, middle.y, cloth - 1], 1.2);
  const shaft = go(4, [middle.x, middle.y, ROOF + LANTERN.deck], floor, well.w / 3);
  const deep = go(6, [middle.x, middle.y, base + CEILING + 2], floor, well.w / 3);
  const garden = go(5, [middle.x, middle.y, base + CEILING - 0.9], [o.at, glass, height - 0.6], 0.8);
  const window = go(6, [o.at - inward * 0.7, glass, height], [o.at + inward * 2, glass, height - 0.5], 0.4);
  go(3, [o.at + inward * 0.5, glass, height], [o.at + inward * 2.5, glass, height - 0.8], 0.4);
  const inside = go(5, end, [o.at, glass, height], 0.5);
  go(4, end, [middle.x, glass, height + 0.2], 0.5);

  const { times, ...track } = trackThrough(keys);
  const stop = (from: number, view: number, title: string, value: string, of: string, words: string) => ({
    title,
    reading: { value, of },
    words,
    from: times[from]!,
    view: times[view]!,
  });
  const depth = ROOF + LANTERN.deck - base;
  return {
    name: "Follow the daylight",
    note: "One ray is drawn bending from place to place. Real light scatters in all directions. The share through the cloth is a design figure, and nothing here is a daylight calculation.",
    track,
    streaks: "#ffe2a0",
    scenes: [{ ...SETTING, from: 0 }],
    stops: [
      stop(
        sun,
        sun,
        "Noon in spring",
        `${Math.round(elevation)}°`,
        "height of the sun",
        "The sun stands high over the roof. The solar panels take its light on both sides of the lantern.",
      ),
      stop(
        lantern,
        lantern,
        "Through the cloth",
        `${CLOTH_LIGHT * 100}%`,
        "of the light gets in",
        "The pale cloth holds back most of the light and spreads the rest, so no hard beam comes down.",
      ),
      stop(
        shaft,
        deep,
        "Down the light well",
        metres(depth),
        "from lantern to floor",
        "Pale plaster passes the light on from wall to wall, past the upper flat and down to the lower one.",
      ),
      stop(
        garden,
        garden,
        "Out across the garden",
        metres(Math.abs(o.at - middle.x)),
        "to the bedroom wall",
        "The garden gets its light from above, so it needs no window onto the street.",
      ),
      stop(
        window,
        inside,
        `Into ${name}`,
        `${o.sill}\u00a0m`,
        "up to the window sill",
        "High windows let the light carry on into the room. They start above eye level, which keeps the room private.",
      ),
    ],
  };
}
