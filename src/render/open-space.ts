import * as THREE from "three/webgpu";
import { If, int, ivec2, positionWorld, texture, vec3 } from "three/tsl";
import {
  CEILING,
  CORES,
  CORE_PARTS,
  DEPTH,
  FLATS,
  OUTER_WALL,
  ROOF,
  SLAB,
  WELLS,
  WIDTH,
  contains,
  placeInCore,
  roomAt,
} from "../plan.ts";

const CELL = 0.1;
/** Open air drawn round the house, wider than the distance kept from walls. */
const RIM = 0.6;
const FAR = 1000;

const from = -OUTER_WALL - RIM;
const across = Math.round((WIDTH - 2 * from) / CELL);
const deep = Math.round((DEPTH - 2 * from) / CELL);

const inCore = (x: number, y: number) =>
  CORES.some((c) => contains(placeInCore(c, CORE_PARTS.whole), x, y)) ? "core" : "open";

const inRoom = (x: number, y: number) => {
  const out = x < -OUTER_WALL || x > WIDTH + OUTER_WALL || y < -OUTER_WALL || y > DEPTH + OUTER_WALL;
  return out ? "open" : (roomAt(x, y)?.id ?? "wall");
};

/** Names the space around a point on the ground floor, in each flat and on the roof. */
const SPACES: ((x: number, y: number) => string)[] = [
  inCore,
  inRoom,
  (x, y) => (contains(WELLS[0], x, y) ? "shaft" : inRoom(x, y)),
  (x, y) => {
    const well = WELLS.findIndex((w) => contains(w, x, y));
    return well < 0 ? inCore(x, y) : `shaft ${well}`;
  },
];

/** For every spot of each floor, how far the space it belongs to runs in each direction before a wall. */
function map(): THREE.DataTexture {
  const data = new Float32Array(across * deep * SPACES.length * 4);
  SPACES.forEach((spaceAt, level) => {
    const name = Array.from({ length: across * deep }, (_, i) =>
      spaceAt(from + ((i % across) + 0.5) * CELL, from + (Math.floor(i / across) + 0.5) * CELL),
    );
    const sweep = (lines: number, length: number, at: (line: number, k: number) => number, slot: number) => {
      for (let line = 0; line < lines; line++)
        for (let k = 0; k < length;) {
          let end = k;
          while (end < length && name[at(line, end)] === name[at(line, k)]) end++;
          const low = k === 0 ? -FAR : from + k * CELL;
          const high = end === length ? FAR : from + end * CELL;
          for (; k < end; k++) data.set([low, high], (level * across * deep + at(line, k)) * 4 + slot);
        }
    };
    sweep(deep, across, (y, x) => y * across + x, 0);
    sweep(across, deep, (x, y) => y * across + x, 2);
  });
  const t = new THREE.DataTexture(data, across, deep * SPACES.length, THREE.RGBAFormat, THREE.FloatType);
  t.needsUpdate = true;
  return t;
}

// oxlint-disable-next-line typescript/no-explicit-any
type Shade = any;

/**
 * Where to read baked light for the point being drawn: just off the surface, and far enough from
 * every wall, floor and ceiling that only probes in the same room take part.
 */
export function openPoint(normal: Shade, keep: number): Shade {
  const spot: Shade = (positionWorld as Shade).add(normal.mul(0.1)).toVar();
  const p: Shade = (positionWorld as Shade).add(normal.mul(keep / 2)).toVar();
  const inPlan: Shade = spot.x
    .greaterThan(from)
    .and(spot.x.lessThan(from + across * CELL))
    .and(spot.z.greaterThan(from))
    .and(spot.z.lessThan(from + deep * CELL));
  const within = (value: Shade, low: Shade, high: Shade) => {
    const middle = low.add(high).mul(0.5);
    return value.clamp(low.add(keep).min(middle), high.sub(keep).max(middle));
  };
  (If as Shade)(inPlan, () => {
    const slab = SLAB / 2;
    const above = (floor: number): Shade => spot.y.greaterThan(floor - slab).select(int(1), int(0));
    const level = above(FLATS[0]).add(above(FLATS[1])).add(above(ROOF)).toVar();
    const cell = ivec2(int(spot.x.sub(from).div(CELL)), int(spot.z.sub(from).div(CELL)).add(level.mul(deep)));
    const room = (texture(MAP) as Shade).load(cell).toVar();
    p.x.assign(within(p.x, room.x, room.y));
    p.z.assign(within(p.z, room.z, room.w));
    const covered = spot.x
      .greaterThan(-OUTER_WALL)
      .and(spot.x.lessThan(WIDTH + OUTER_WALL))
      .and(spot.z.greaterThan(-OUTER_WALL))
      .and(spot.z.lessThan(DEPTH + OUTER_WALL));
    (If as Shade)(covered, () => {
      const pick = (ground: number, lower: number, upper: number, roof: number): Shade =>
        level
          .equal(0)
          .select(
            vec3(ground),
            level.equal(1).select(vec3(lower), level.equal(2).select(vec3(upper), vec3(roof))),
          ).x;
      const low = pick(0.4, FLATS[0], FLATS[1], ROOF);
      const high = pick(FLATS[0] - SLAB, FLATS[0] + CEILING, FLATS[1] + CEILING, FAR);
      p.y.assign(within(p.y, low, high));
    });
  });
  p.y.assign(p.y.max(keep));
  return p;
}
const MAP = map();
