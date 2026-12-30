import { CLAY_BANKS, LANTERN, ROOF, WELLS } from "../plan.ts";
import { HEAD_TANK } from "../nav.ts";
import {
  BAY,
  BAYS,
  COLUMNS,
  CROSS_PIPE,
  DOWNPIPE,
  GUTTERS,
  LOW,
  PANEL,
  PITCH,
  TANKS,
  roofAt,
} from "../solar-roof.ts";
import { metres } from "./arrivals.ts";
import { joinParts, trackThrough, type Key, type Point, type Tour } from "./track.ts";

const SETTING = { season: "spring", hour: 10, blinds: "raised" } as const;
/** Height of the eye over the water, m. */
const SKIM = 0.55;

/** Follows a raindrop from a solar panel to the tanks and on to the clay tubes. */
export function rainTour(): Tour {
  // A whole row of panels on the east wing, whose water has the longest way to go.
  const row = BAYS.filter((b) => b.wing === 1 && b.panel);
  const rowNumber = Math.max(
    ...row.map((b) => b.row).filter((r) => row.filter((b) => b.row === r).length === COLUMNS),
  );
  const lane = row.find((b) => b.row === rowNumber)!.y + BAY / 2;
  const up = (x: number, y: number, z: number): Point => [x, y, ROOF + z];
  const [, east] = GUTTERS;
  const high = east + PANEL * (COLUMNS - 0.7);

  const parts = () => {
    const keys: Key[] = [];
    const go = (seconds: number, at: Point, looksAt: Point, clear: number) =>
      keys.push({ seconds, at, looksAt, clear, air: 0 }) - 1;
    return { keys, go };
  };

  const fall = parts();
  const foot = up(high, lane, roofAt(high));
  const sky = fall.go(0, up(high + 1.5, lane + 0.6, roofAt(high) + 9), foot, 2.2);
  fall.go(5, up(high + 0.4, lane + 0.1, roofAt(high) + 1.4), up(high - 2, lane, roofAt(high - 2)), 1);
  const panel = fall.go(2, up(high, lane, roofAt(high) + SKIM), up(east, lane, LOW - 0.6), 0.3);
  const low = east + 0.35;
  fall.go(6, up(low, lane, roofAt(low) + SKIM), up(east - 0.6, lane - 0.6, LOW - 0.3), 0.3);

  // Along the east gutter, under the lantern, and beside the pipe to the west one.
  const [head, mouth] = CROSS_PIPE;
  // Just off the middle of the gutter, clear of the edge of the panels.
  const along = head[0] - 0.04;
  const under = LOW + 0.05;
  const turn = LANTERN.y + LANTERN.d + 0.6;
  const gutter = fall.go(2.5, up(along, lane - 0.8, LOW + SKIM), up(along, turn, LOW), 0.1);
  fall.go(5, up(along, turn, under + 0.05), up(along, head[1], under), 0.08);
  fall.go(5, up(along, head[1] + 1, under), up(along, head[1] - 1, under), 0.08);

  const run = parts();
  const level = head[2] - 0.35;
  run.go(0, up(head[0] - 0.1, head[1], level), up(mouth[0], mouth[1], mouth[2] - 0.2), 0.15);
  run.go(6, up(mouth[0], mouth[1], level - 0.1), up(mouth[0] - 1.5, mouth[1] - 1.2, 2.3), 0.12);
  const [, , filter, outlet] = DOWNPIPE as [Point, Point, Point, Point];
  run.go(3, up(mouth[0], filter[1] - 0.3, 2.45), up(filter[0], filter[1], filter[2] - 0.3), 0.12);
  const tanks = run.go(5, up(filter[0] + 1.9, outlet[1], 1.95), up(TANKS.x, outlet[1], 1), 0.15);
  run.go(4, up(filter[0] + 1.7, outlet[1], 1.8), up(TANKS.x, outlet[1], 0.9), 0.15);

  const lift = parts();
  const t = HEAD_TANK;
  const small = up(t.x + t.w / 2, t.y + t.d / 2, LANTERN.top + 0.3);
  lift.go(0, up(t.x + 0.4, t.y - 0.9, 2.2), small, 0);
  lift.go(8, up(t.x + 0.42, t.y - 0.75, 4.3), small, 0);

  const clay = parts();
  const bank = CLAY_BANKS.find((b) => b.flat === 0 && b.end === "north")!;
  const face = LANTERN.y;
  const mid = bank.x + bank.w / 2;
  const tubes = up(mid, face + 0.4, (LANTERN.deck + LANTERN.top) / 2);
  clay.go(0, up(mid + 0.5, face - 2.4, LANTERN.deck + 1), tubes, 0);
  clay.go(9, up(mid, face - 1.2, LANTERN.deck + 0.85), tubes, 0);

  const area = BAYS.filter((b) => b.panel).length * PANEL * BAY;
  const tens = (v: number, to: number) => (Math.round(v / to) * to).toLocaleString("en-GB");
  const holds = TANKS.y.length * Math.PI * TANKS.radius ** 2 * TANKS.height * 1000;
  const small200 = t.w * t.d * 0.5 * 1000;
  const wet = CLAY_BANKS.reduce((sum, b) => sum + b.across * b.rows, 0);
  const shot = (p: ReturnType<typeof parts>) => ({ ...SETTING, track: trackThrough(p.keys) });
  const [first, second, third, fourth] = [fall, run, lift, clay].map(shot) as [
    ReturnType<typeof shot>,
    ReturnType<typeof shot>,
    ReturnType<typeof shot>,
    ReturnType<typeof shot>,
  ];
  const stop = (from: number, view: number, title: string, value: string, of: string, words: string) => ({
    title,
    reading: { value, of },
    words,
    from,
    view,
  });
  return {
    name: "A raindrop's journey",
    note: "Litres are worked out from the drawn sizes and have not been checked. The shower and its speed are only illustrative, and so is the way up to the small tank, which has no pipe or pump drawn yet.",
    streaks: "#9fd0e8",
    ...joinParts([
      {
        ...first,
        stops: [
          stop(
            0,
            first.track.times[sky]! + 1.5,
            "Rain on the solar roof",
            `${tens(area, 10)} litres`,
            "from 1 mm of rain",
            "That is what lands on the panels fitted so far, if none is lost. The slatted bays let rain through.",
          ),
          stop(
            first.track.times[panel]!,
            first.track.times[panel]! + 1,
            "Down the panels",
            `${PITCH}°`,
            "slope of each side",
            "Both sides fall towards the middle of the house, so all the water meets in two gutters.",
          ),
          stop(
            first.track.times[gutter]!,
            first.track.times[gutter]! + 2,
            "Along the gutter",
            metres(lane - head[1]),
            "to the pipe under the lantern",
            "The gutter runs on beneath the lantern, between the solar panels and the light wells.",
          ),
        ],
      },
      {
        ...second,
        stops: [
          stop(
            0,
            1.5,
            "Between the light wells",
            metres(WELLS[1].y - WELLS[0].y - WELLS[0].d),
            "between the two wells",
            "A pipe carries water from the far gutter across to this side. One downpipe then serves the whole roof.",
          ),
          stop(
            second.track.times[tanks]! - 3,
            second.track.seconds - 0.5,
            "Into the tanks",
            `${tens(holds, 100)} litres`,
            "in two tanks, by outside size",
            "A filter box over the tanks catches leaves and dust first.",
          ),
        ],
      },
      {
        ...third,
        stops: [
          stop(
            0,
            third.track.seconds - 0.5,
            "Up to the small tank",
            `${tens(small200, 10)} litres`,
            "held above the clay",
            "From here water runs down to the clay without a pump. Getting it up here still needs one, which is not drawn yet.",
          ),
        ],
      },
      {
        ...fourth,
        stops: [
          stop(
            0,
            fourth.track.seconds - 2,
            "Onto the clay",
            String(wet),
            "clay tubes in the lantern",
            "Water soaks through the clay and dries in the wind, which cools the air on its way down to the gardens.",
          ),
        ],
      },
    ]),
  };
}
