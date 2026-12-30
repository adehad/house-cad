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

/** Names the space around a point on the ground floor, in a flat or on the roof. */
const SPACES: ((x: number, y: number) => string)[] = [
  (x, y) => (CORES.some((c) => contains(placeInCore(c, CORE_PARTS.whole), x, y)) ? "core" : "open"),
  (x, y) => {
    const out = x < -OUTER_WALL || x > WIDTH + OUTER_WALL || y < -OUTER_WALL || y > DEPTH + OUTER_WALL;
    return out ? "open" : (roomAt(x, y)?.id ?? "wall");
  },
  (x, y) => (CORES.some((c) => contains(placeInCore(c, CORE_PARTS.whole), x, y)) ? "core" : "open"),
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
    const level = (spot.y.greaterThan(FLATS[0] - slab) as Shade)
      .select(spot.y.greaterThan(ROOF - slab).select(int(2), int(1)), int(0))
      .toVar();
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
      const upper = spot.y.greaterThan(FLATS[1] - slab).select(vec3(FLATS[1]), vec3(FLATS[0])).x;
      const low = level.equal(0).select(vec3(0.4), level.equal(1).select(vec3(upper), vec3(ROOF))).x;
      const high = level
        .equal(0)
        .select(vec3(FLATS[0] - SLAB), level.equal(1).select(vec3(upper.add(CEILING)), vec3(FAR))).x;
      p.y.assign(within(p.y, low, high));
    });
  });
  p.y.assign(p.y.max(keep));
  return p;
}
const MAP = map();
