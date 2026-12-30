import { bestView } from "../audit.ts";
import { FLATS, GARDEN_BLIND, OPENINGS, ROOMS, WELLS } from "../plan.ts";
import { sunAt } from "../sun.ts";
import { DAY_OF_YEAR, type Season } from "../thermal/weather.ts";
import type { Blinds } from "../blinds.ts";
import { middleOf } from "./arrivals.ts";
import { joinParts, trackThrough, type Point, type Tour } from "./track.ts";

const SEASON: Season = "spring";
const EYES = 1.55;
const SECONDS = 9;

const clock = (hour: number) => `${String(Math.floor(hour)).padStart(2, "0")}:${hour % 1 ? "30" : "00"}`;

/** A slow move between two places at one hour, once for each part of the day. */
type Shot = { hour: number; blinds: Blinds; from: Point; to: Point; looks: [Point, Point] };

/** One day in the lower garden, from first light behind the blinds to the foot lights at night. */
export function dayTour(): Tour {
  const base = FLATS[0];
  const well = WELLS[0];
  const at = (x: number, y: number, z = EYES): Point => [x, y, base + z];
  const middle = middleOf(well);
  /** A place against a far wall of a room, with most of the room in view. */
  const corner = bestView(0, "main2");
  const window = OPENINGS.find((o) => o.id === "main2-high")!;
  const blind = middleOf(GARDEN_BLIND);
  // The aisle between the planters and the wall on each side of the well.
  const garden = ROOMS.find((r) => r.id === "garden")!.rects[0]!;
  const north = garden.y + 0.45;
  const east = (well.x + well.w + garden.x + garden.w) / 2;
  /** Beside the well, on the family's side of the blind. */
  const open = { x: east, y: GARDEN_BLIND.y - 0.35 };
  const across = at(middle.x, middle.y, 1.1);

  const shots: (Shot & { title: string; words: string })[] = [
    {
      hour: 7,
      blinds: "closed",
      from: at(corner.x, corner.y),
      to: at(corner.x + 0.3, corner.y + 0.1),
      looks: [at(window.at, (window.a + window.b) / 2, 1.9), at(window.at, (window.a + window.b) / 2, 2.1)],
      title: "Morning, blinds shut",
      words:
        "The blinds of the bedrooms and majlis are closed for sleep. Thin lines of daylight show between the slats.",
    },
    {
      hour: 9,
      blinds: "raised",
      from: at(open.x, open.y),
      to: at(open.x - 0.1, open.y - 0.4),
      looks: [across, at(middle.x, middle.y, 1.5)],
      title: "The blinds go up",
      words: "With every blind raised, light comes down the well and in from the high windows all round.",
    },
    {
      hour: 12,
      blinds: "raised",
      from: at(east, middle.y + 0.5),
      to: at(east - 0.1, middle.y),
      looks: [at(middle.x, middle.y, 3), at(middle.x + 0.6, middle.y, 4.6)],
      title: "Noon under the light well",
      words:
        "The sun is nearly overhead. The cloth lantern lets through part of its light and takes off the glare.",
    },
    {
      hour: 16,
      blinds: "private",
      from: at(east, north),
      to: at(east, north + 0.7),
      looks: [at(blind.x, blind.y, 1), at(blind.x, blind.y, 1.2)],
      title: "Guests in the afternoon",
      words:
        "One blind closes off the corner by the men's entrance. The family keeps the rest of the garden.",
    },
    {
      hour: 19,
      blinds: "private",
      from: at(open.x, open.y),
      to: at(open.x - 0.1, open.y - 0.4),
      looks: [at(middle.x, middle.y, 1.7), at(middle.x, middle.y, 2.3)],
      title: "The ring comes on",
      words:
        "A ring of light under the well shines up at the ceiling and the shaft, and the wall lamps join in.",
    },
    {
      hour: 22.5,
      blinds: "private",
      from: at(open.x, open.y),
      to: at(open.x - 0.1, open.y - 0.4),
      looks: [at(middle.x, middle.y, 1), at(middle.x, middle.y, 0.8)],
      title: "Foot lights through the night",
      words: "After ten the ring goes off. Small lights near the floor are enough to walk by.",
    },
  ];
  return {
    name: "A day in the garden",
    note: "The sun follows its worked-out path for the day. The daylight is drawn to look right and is not a daylight calculation. The hours for blinds and lamps are only illustrative.",
    ...joinParts(
      shots.map(({ hour, blinds, from, to, looks, title, words }) => {
        const { elevation } = sunAt(DAY_OF_YEAR[SEASON], hour);
        const air = { clear: 0, air: 0 };
        return {
          season: SEASON,
          hour,
          blinds,
          track: trackThrough([
            { at: from, looksAt: looks[0], seconds: 0, ...air },
            { at: to, looksAt: looks[1], seconds: SECONDS, ...air },
          ]),
          stops: [
            {
              title,
              reading: {
                value: clock(hour),
                of: elevation > 0 ? `sun ${Math.round(elevation)}° up` : "after sunset",
              },
              words,
              from: 0,
              view: SECONDS * 0.8,
            },
          ],
        };
      }),
    ),
  };
}
