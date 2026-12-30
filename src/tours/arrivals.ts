import { turningCircles } from "../audit.ts";
import { WALKER, buildWorld, type Mover, type World } from "../nav.ts";
import { laneEntries, outline } from "../outside.ts";
import {
  CORES,
  CORE_PARTS,
  FLATS,
  OPENINGS,
  contains,
  placeInCore,
  roomAt,
  type Core,
  type Rect,
} from "../plan.ts";
import type { RoadSide } from "../render/scene.ts";
import { INTO_LIFT, findRoute, lengthOf, trackAlong } from "./route.ts";
import { joinParts, type Point, type Setting, type Stop, type Tour } from "./track.ts";

/** A relaxed walk, m/s, and the height of the eyes, m. */
const PACE = 1.35;
const EYES = 1.62;
/** How far down the street each walk starts, m. */
const APPROACH = 7;
const SETTING: Setting = { season: "spring", hour: 16, blinds: "private" };

export const middleOf = (r: Rect) => ({ x: r.x + r.w / 2, y: r.y + r.d / 2 });
export const liftOf = (core: Core) => middleOf(placeInCore(core, CORE_PARTS.lift));
export const metres = (v: number) => `${v.toFixed(v < 10 ? 1 : 0)}\u00a0m`;

/** The middle of an opening, at the height of someone's eyes. */
const through = (id: string): Point => {
  const o = OPENINGS.find((v) => v.id === id)!;
  const middle = (o.a + o.b) / 2;
  return o.axis === "x" ? [o.at, middle, 0] : [middle, o.at, 0];
};

/** The clearest place in a room of the lower flat. */
export const roomSpot = (room: string) => turningCircles(0).find((t) => t.room === room)!;

const plan = ([x, y]: Point): [number, number] => [x, y];

function walk(world: World, from: Mover, to: { x: number; y: number }, looksAt: Point, hold?: number) {
  const { points } = findRoute(world, WALKER, from, to);
  return { points, length: lengthOf(points), track: trackAlong(points, EYES, PACE, looksAt, hold) };
}

/** Both arrivals as walked, from the street to a seat in the lower flat. */
export function arrivalWalks(road: RoadSide) {
  const world = buildWorld(road);
  const out = outline(road);
  const arrive = (core: Core, majlis: string) => {
    const landing = middleOf(laneEntries(road).find((e) => e.core === core)!.landing);
    const street =
      road === "D"
        ? { x: landing.x, y: out.y + out.d + APPROACH, z: 0 }
        : { x: out.x + out.w + APPROACH, y: landing.y, z: 0 };
    const lift = liftOf(core);
    const seat = roomSpot(majlis);
    const outside = walk(world, street, lift, [lift.x, lift.y + (core.turned ? -2 : 2), 0], INTO_LIFT);
    const whole = placeInCore(core, CORE_PARTS.whole);
    let door = 0;
    while (!contains(whole, ...plan(outside.track.sample(door).at))) door += 0.1;
    return {
      /** When the walk from the street goes in at the door, s. */
      door,
      outside,
      inside: walk(world, { ...lift, z: FLATS[0] }, seat, through(`${majlis}-window`)),
    };
  };
  const [mens, womens] = CORES;
  return { guest: arrive(mens!, "mens"), family: arrive(womens!, "womens") };
}

/** Rooms of the flat that a walk passes through. */
export function roomsOn(points: Point[]): Set<string> {
  const rooms = new Set<string>();
  for (const [i, to] of points.entries()) {
    const from = points[i - 1] ?? to;
    for (let t = 0; t <= 1; t += 0.02) {
      const room = roomAt(from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t);
      if (room) rooms.add(room.id);
    }
  }
  return rooms;
}

/** A guest arrives on the men's side, then family on the women's, and no room is on both ways. */
export function arrivalsTour(road: RoadSide): Tour {
  const { guest, family } = arrivalWalks(road);
  const theirs = roomsOn(family.inside.points);
  const shared = [...roomsOn(guest.inside.points)].filter((r) => theirs.has(r)).length;
  const passage = road === "D";
  const part = (
    w: { track: Tour["track"] },
    stops: (Omit<Stop, "from" | "view"> & { at: [from: number, view: number] })[],
  ) => ({
    ...SETTING,
    track: w.track,
    stops: stops.map(({ at: [from, view], ...s }) => ({ ...s, from, view })),
  });
  return {
    name: "Two ways in",
    note: "The routes are worked out from the plan. The pace, the hour and the lift ride between floors are only illustrative.",
    ...joinParts([
      part(guest.outside, [
        {
          at: [0, 1],
          title: "A guest arrives",
          reading: { value: metres(guest.outside.length), of: "from street to lift" },
          words: passage
            ? "The men's entrance has its own passage down one side of the house."
            : "The men's entrance is at the far side, across the open ground floor.",
        },
        {
          at: [guest.door - 3.5, guest.door - (passage ? 1.7 : 0.2)],
          title: "The men's door",
          reading: { value: "1 of 2", of: "entrances" },
          words: "This door leads only to the men's stairs and lift. Both serve every floor.",
        },
      ]),
      part(guest.inside, [
        {
          at: [0, guest.inside.track.seconds - 0.5],
          title: "Straight to the men's majlis",
          reading: { value: metres(guest.inside.length), of: "from lift to seat" },
          words:
            "The majlis opens straight off the men's entrance. A blind is drawn across this corner of the garden.",
        },
      ]),
      part(family.outside, [
        {
          at: [0, 1],
          title: "The family comes home",
          reading: { value: metres(family.outside.length), of: "from street to lift" },
          words: passage
            ? "The women's entrance is on the other side of the house, down a passage of its own."
            : "The women's entrance is close to the street, away from the men's.",
        },
        {
          at: [family.door - 3.5, family.door - 1.7],
          title: "The women's door",
          reading: { value: "2 of 2", of: "entrances" },
          words: "A second set of stairs and a second lift, at the opposite corner from the men's.",
        },
      ]),
      part(family.inside, [
        {
          at: [0, family.inside.track.seconds * 0.5],
          title: "Through the garden",
          reading: { value: metres(family.inside.length), of: "from lift to seat" },
          words: "The women's entrance opens into the garden majlis, behind the drawn blind.",
        },
        {
          at: [family.inside.track.seconds * 0.6, family.inside.track.seconds - 0.5],
          title: "The women's majlis",
          reading: { value: String(shared), of: "rooms on both routes" },
          words: "Guest and family reach their seats without passing through any of the same rooms.",
        },
      ]),
    ]),
  };
}
