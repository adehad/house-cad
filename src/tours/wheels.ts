import { TURNING_RADIUS } from "../audit.ts";
import { WHEELCHAIR, buildWorld, type Mover } from "../nav.ts";
import { CORES, CORE_PARTS, DEPTH, EDGE_LEVEL, FLATS, LANTERN, RAMPS, ROOF, ROOMS, WIDTH } from "../plan.ts";
import type { RoadSide } from "../render/scene.ts";
import { liftOf, metres, middleOf, roomSpot } from "./arrivals.ts";
import { INTO_LIFT, findRoute, lengthOf, trackAlong } from "./route.ts";
import { joinParts, type Point, type Setting, type Tour } from "./track.ts";

/** Speed, m/s, and height of the eyes of someone seated, m. */
const PACE = 1.2;
const EYES = 1.2;
const SETTING: Setting = { season: "spring", hour: 10, blinds: "raised" };
const BEDROOM = "main1";

/** Each leg of the way from the street to the roof, between rides in the lift. */
export function wheelRoutes(road: RoadSide) {
  const world = buildWorld(road);
  const [ramp] = RAMPS[road];
  const foot =
    ramp.side === "D"
      ? { x: middleOf(ramp).x, y: ramp.y + ramp.d + 2, z: 0 }
      : { x: ramp.x + ramp.w + 2, y: middleOf(ramp).y, z: 0 };
  const lift = liftOf(CORES[0]!);
  const garden = roomSpot("garden");
  const view = { x: LANTERN.x + LANTERN.w + 0.9, y: LANTERN.y + LANTERN.d * 0.75 };
  const go = (from: Mover, to: { x: number; y: number }) => findRoute(world, WHEELCHAIR, from, to);
  return {
    ramp: go(foot, lift),
    garden: go({ ...lift, z: FLATS[0] }, garden),
    bedroom: go({ ...garden, z: FLATS[0] }, roomSpot(BEDROOM)),
    roof: go({ ...lift, z: ROOF }, view),
  };
}

/** The way from the street to the roof for someone in a wheelchair. */
export function wheelsTour(road: RoadSide): Tour {
  const routes = wheelRoutes(road);
  const [ramp] = RAMPS[road];
  const slope = Math.round(Math.max(ramp.w, ramp.d) / EDGE_LEVEL) || 12;
  const { lift } = CORE_PARTS;
  const along = ({ points }: { points: Point[] }, looksAt: Point, hold?: number) => ({
    ...SETTING,
    track: trackAlong(points, EYES, PACE, looksAt, hold),
  });
  const stop = (
    seconds: number,
    from: number,
    view: number,
    title: string,
    value: string,
    of: string,
    words: string,
  ) => ({ title, reading: { value, of }, words, from: from * seconds, view: view * seconds });

  const door = liftOf(CORES[0]!);
  const up = along(routes.ramp, [door.x, door.y + 2, 0], INTO_LIFT);
  const main = middleOf(
    ROOMS.find((r) => r.id === BEDROOM)!.rects.reduce((a, b) => (b.w * b.d > a.w * a.d ? b : a)),
  );
  const across = along(routes.garden, [LANTERN.x + LANTERN.w / 2, LANTERN.y, 0]);
  const bed = along(routes.bedroom, [main.x, main.y, 0]);
  const top = along(routes.roof, [WIDTH, DEPTH, 0]);
  const longest = Object.values(routes).reduce((sum, r) => sum + lengthOf(r.points), 0);
  const narrowest = 2 * Math.min(routes.garden.tightest, routes.bedroom.tightest);
  return {
    name: "Street to roof on wheels",
    note: "Slopes and widths are measured from the plan and have not been checked against an access standard. The pace and the lift ride between floors are only illustrative.",
    ...joinParts([
      {
        ...up,
        stops: [
          stop(
            up.track.seconds,
            0,
            0.02,
            "Up the ramp",
            `1 in ${slope}`,
            "slope of the ramp",
            `The ramp climbs ${EDGE_LEVEL * 100}\u00a0cm from the street. Bikes use it too.`,
          ),
          stop(
            up.track.seconds,
            0.5,
            0.86,
            "Under the house to the lift",
            `${lift.w} × ${lift.d}\u00a0m`,
            "lift shaft",
            "The open ground floor slopes gently, with no step. The lift stops at both flats and the roof.",
          ),
        ],
      },
      {
        ...across,
        stops: [
          stop(
            across.track.seconds,
            0,
            0.75,
            "Into the garden",
            metres(2 * roomSpot("garden").radius),
            "clear circle to turn in",
            `A wheelchair needs about ${2 * TURNING_RADIUS}\u00a0m to turn round. The garden has more than that, clear of seats and plants.`,
          ),
        ],
      },
      {
        ...bed,
        stops: [
          stop(
            bed.track.seconds,
            0,
            0.95,
            "On to a main bedroom",
            metres(narrowest),
            "narrowest gap on the way",
            "No doorway has a raised threshold, and there is space to turn beside the bed.",
          ),
        ],
      },
      {
        ...top,
        stops: [
          stop(
            top.track.seconds,
            0,
            0.97,
            "Out on the roof",
            metres(longest),
            "from the street, with no steps",
            "The lift opens level with the roof floor, in the shade of the solar roof.",
          ),
        ],
      },
    ]),
  };
}
