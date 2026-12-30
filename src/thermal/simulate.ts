import { blindFaces, type Blinds } from "../blinds.ts";
import { BALCONY, edgeDepth, facesNeighbour } from "../outside.ts";
import { CEILING, CLOTH_LIGHT, FLATS, LANTERN, ROOF, STOREY, type Side } from "../plan.ts";
import { sunAt } from "../sun.ts";
import {
  AIR_HEAT,
  DISCHARGE,
  GRAVITY,
  OUTSIDE,
  airDensity,
  floorExchange,
  solveAir,
  windCoefficient,
  type AirLink,
  type Extract,
} from "./airflow.ts";
import {
  BEARING,
  COOLED,
  GAPS,
  LAYERS,
  NEIGHBOUR_TOP,
  PASSAGE,
  PROPORTION,
  SURFACES,
  ZONES,
  flanked,
  type Gap,
} from "./building.ts";
import { Slab } from "./conduction.ts";
import { FANS } from "../fittings.ts";
import { ADDED_VAPOUR, VAPORISE, WET_ABOVE, bankCools, bankPasses, bankTowards, wetBulb } from "./clay.ts";
import { HEAT_SOURCES, HOOD_HOURS, isOccupied, isOn, type HeatSource } from "./heat.ts";
import { solve } from "./linear.ts";
import { DAY_OF_YEAR, STATIONS, atHour, type Day, type Season } from "./weather.ts";

export type Windows = "open" | "night" | "shut";
export type Case = {
  station: string;
  season: Season;
  windows: Windows;
  blinds: Blinds;
  cooling: boolean;
  /** Air temperature the AC units hold. */
  coolTo: number;
  fans: boolean;
  /** Whether water runs to the clay tubes in the lantern on hot hours. */
  clay: boolean;
  road: Side;
  neighbours: boolean;
  sources: HeatSource[];
};

/** Hours when windows are open in the night setting. */
export const NIGHT_AIR: [number, number] = [22, 7];
export const STEPS = 96;

const STEP = 86400 / STEPS;
const COOLING_LIMIT = 3500;
/** Electricity one ceiling fan uses, all of which ends up as heat in the room. */
const FAN_WATTS = 35;
/** Heat moved per unit of electricity by a split unit. */
const COOLING_RATIO = 3;
/** Furniture and the thin top layer of finishes follow the air closely, so they count as extra air. */
const AIR_STORE = 5;
const FILM_IN = 7.7;
const FILM_OUT = 15;
const FILM_UNDER = 10;
const SOAK = { wall: 0.6, roof: 0.35 };
/** Double glazing with a low-emissivity coat, W/m2K. */
const GLASS_LOSS = 1.6;
/** Share of the sun on a window that gets past the lattice and louvres. */
const SUN_THROUGH = { open: 0.35, shut: 0.15 };
/** High windows have no lattice, only their glass. */
const SUN_THROUGH_HIGH = { open: 0.6, shut: 0.4 };
/** What the solar panels and slats over the roof let down to it. */
const PAST_SOLAR = { sun: 0.25, sky: 0.3 };
/** Sun and sky left behind a ledge, a ledge's leaning slats and a balcony. */
const PAST_LEDGE = { sun: 1, sky: 0.75 };
const PAST_SLATS = { sun: 0.5, sky: 0.6 };
const PAST_BALCONY = { sun: 0.5, sky: 0.5 };
/** Depth of the boards hanging from a balcony's ceiling. */
const BALCONY_FRIEZE = 0.34;
/** Share of the hole that air can use when it is open. */
const CLEAR: Record<Gap["kind"], number> = {
  window: 0.45,
  vent: 0.5,
  high: 0.45,
  grille: 0.3,
  door: 1,
  split: 1,
  fold: 0.85,
  floor: 0.5,
  catcher: 1,
};
/** Share of an opening left for air past a closed blind. */
const BLIND_AIR = 0.05;
/** Share of a high outer window left open by day when windows are opened at night, to let hot air out. */
const DAY_CRACK = 0.05;
/** Share of the sun already through a window's lattice that also gets past a closed blind. */
const BLIND_SUN = 0.3;
const CRACK = 0.01;
const DOOR_GAP = 0.02;
const EXTRACT = 0.018;
const HOOD = 0.12;
/** Airport wind, measured at 10 m in the open, brought to the height of a flat in a built-up area. */
const windAt = (speed: number, z: number) => speed * (270 / 10) ** 0.14 * (z / 370) ** 0.22;
/** Wind speed left in the passage between two houses. */
const PASSAGE_WIND = 0.5;
const ROOF_SUCTION = -0.3;
const GROUND_REFLECTS = 0.3;
const BOLTZMANN = 5.67e-8;

/** Heat reaching a room's air, in W. */
export type Gains = { sun: number; things: number; structure: number; air: number; cooling: number };

export type Flow = { gap: Gap; upper: boolean; from: number; to: number; kg: number; speed: number };

export type Result = {
  /** Air temperature for every step and room, room index first within a step. */
  air: Float32Array;
  outside: Float32Array;
  gains: Gains[][];
  flows: Flow[][];
  /** Electricity over the day in both flats, kWh. */
  electricity: { cooling: number; fans: number };
  /** Water that evaporates from the clay over the day for both flats, litres. */
  water: number;
  /** Water vapour that the clay adds to the air of each flat at each step, Pa. */
  damp: [Float32Array, Float32Array];
  /** Heat gained by the whole building over the day as a share of all heat that moved. Near 0 when settled. */
  drift: number;
  days: number;
};

const RAD = Math.PI / 180;

/** Sun on level ground, and sun and sky on every outside face, W/m2, for one step. */
function sunlight(c: Case, hour: number) {
  const day = STATIONS.find((s) => s.id === c.station)!.seasons[c.season];
  const sun = sunAt(DAY_OF_YEAR[c.season], hour);
  const up = Math.sin(sun.elevation * RAD);
  const beam = up > 0.02 ? atHour(day.beam, hour) : 0;
  const diffuse = atHour(day.diffuse, hour);
  const level = beam * Math.max(0, up) + diffuse;
  const air = atHour(day.air, hour);
  const skyDeficit = atHour(day.infrared, hour) - BOLTZMANN * (air + 273.15) ** 4;
  const close = flanked(c.road, c.neighbours);

  const on = (face: Gap["face"], z: number, gap?: Gap) => {
    if (face === "under" || face === undefined) return { sun: 0, sky: 0 };
    if (face === "roof") return { sun: PAST_SOLAR.sun * level, sky: PAST_SOLAR.sky * 0.9 * skyDeficit };
    const across = Math.cos((sun.azimuth - BEARING[face]) * RAD) * Math.cos(sun.elevation * RAD);
    let lit = across > 0 ? 1 : 0;
    let seesSky = 0.5;
    if (close.includes(face)) {
      const shadow = across > 0.01 ? NEIGHBOUR_TOP - (PASSAGE * up) / across : NEIGHBOUR_TOP;
      lit *= Math.min(1, Math.max(0, (z + STOREY - shadow) / STOREY));
      const rise = Math.max(0, NEIGHBOUR_TOP - z - CEILING / 2);
      seesSky = (1 - rise / Math.hypot(rise, PASSAGE)) / 2;
    }
    const depth = edgeDepth(c.road, face);
    const slatted = gap?.opening && facesNeighbour(c.road, gap.opening);
    const past = depth === BALCONY ? PAST_BALCONY : slatted ? PAST_SLATS : PAST_LEDGE;
    if (across > 0.01) {
      const [low, high] = gap ? [gap.bottom, gap.top] : [z, z + CEILING];
      const slab = FLATS[z < FLATS[1] ? 0 : 1] + CEILING - (depth === BALCONY ? BALCONY_FRIEZE : 0);
      const shade = slab - (depth * up) / across;
      lit *= Math.min(1, Math.max(0, (shade - low) / (high - low))) * past.sun;
    }
    seesSky *= past.sky;
    return {
      sun: beam * Math.max(0, across) * lit + diffuse * seesSky + level * GROUND_REFLECTS * seesSky,
      sky: 0.9 * seesSky * skyDeficit,
    };
  };
  return { on, level };
}

const isNight = (hour: number) => hour >= NIGHT_AIR[0] || hour < NIGHT_AIR[1];
const isOuterWindow = (gap: Gap) => gap.b === OUTSIDE && ["window", "high", "grille"].includes(gap.kind);

function isOpen(c: Case, gap: Gap, hour: number, wet: boolean): boolean {
  if (gap.kind === "floor" || gap.kind === "vent") return true;
  if (gap.kind === "door") return false;
  if (gap.kind === "catcher")
    return c.windows === "open" || (c.windows === "night" && (wet || isNight(hour)));
  const cooled = (i: number) => i !== OUTSIDE && COOLED.includes(ZONES[i]!.room);
  if (c.cooling && (cooled(gap.a) || cooled(gap.b))) return false;
  if (!isOuterWindow(gap) || c.windows === "open") return true;
  return c.windows === "night" && (gap.kind === "high" || isNight(hour));
}

/** Share of its usual opening that a window has, after its blind and the hour. */
function share(c: Case, gap: Gap, hour: number) {
  const ajar = c.windows === "night" && gap.kind === "high" && isOuterWindow(gap) && !isNight(hour);
  const covered = c.blinds === "closed" && gap.opening && blindFaces(gap.opening);
  return (ajar ? DAY_CRACK : 1) * (covered ? BLIND_AIR : 1);
}

/** Tall holes become two links, one above the other, so warm air can leave above cool air coming in. */
const PARTS = GAPS.flatMap((gap, i) => {
  if (gap.kind === "floor" || gap.kind === "catcher")
    return [{ gap: i, share: 1, z: (gap.bottom + gap.top) / 2, upper: false }];
  // The lower half of a Dutch door stays shut.
  const bottom = gap.kind === "split" ? gap.bottom + 1.05 : gap.bottom;
  const tall = gap.top - bottom;
  const share = tall / (gap.top - gap.bottom) / 2;
  return [
    { gap: i, share, z: bottom + tall / 4, upper: false },
    { gap: i, share, z: bottom + (3 * tall) / 4, upper: true },
  ];
});

/** The link through each garden's ceiling to the lantern. */
const CATCHERS = ([0, 1] as const).map((flat) =>
  PARTS.findIndex((p) => GAPS[p.gap]!.id === `catcher-${flat}`),
);
/** Middle of the lantern's openings, above the street. */
const SCOOP = ROOF + (LANTERN.deck + LANTERN.top) / 2;

/** Direction the wind comes from, in degrees clockwise from north. */
const windBearing = (day: Day, hour: number) =>
  Math.atan2(atHour(day.fromEast, hour), atHour(day.fromNorth, hour)) / RAD;

/** Wind pressure coefficient at each end of the lantern. */
const lanternCatches = (bearing: number) => ({
  north: windCoefficient(bearing, 1),
  south: windCoefficient(bearing - 180, 1),
});

/** The end of the lantern that faces the wind, where the flaps open. */
function windwardEnd(bearing: number): "north" | "south" {
  const { north, south } = lanternCatches(bearing);
  return north > south ? "north" : "south";
}

/** Wind at the height of the lantern: m/s, the direction it comes from in radians, and the end it blows into. */
export function windAtLantern(c: Case, hour: number) {
  const day = STATIONS.find((s) => s.id === c.station)!.seasons[c.season];
  const bearing = windBearing(day, hour);
  return {
    speed: windAt(atHour(day.wind, hour), SCOOP),
    bearing: bearing * RAD,
    end: windwardEnd(bearing),
  };
}

/** Solves a case while the page keeps drawing. Gives nothing once wanted() turns false. */
export async function simulateSlowly(c: Case, wanted: () => boolean): Promise<Result | undefined> {
  const days = simulateDays(c);
  for (;;) {
    await new Promise((r) => setTimeout(r));
    if (!wanted()) return undefined;
    const step = days.next();
    if (step.done) return step.value;
  }
}

/** Solves a case to the end. */
export function simulate(c: Case): Result {
  const days = simulateDays(c);
  for (;;) {
    const step = days.next();
    if (step.done) return step.value;
  }
}

/** Repeats one day until it settles. It pauses after each day so a page can draw in between. */
export function* simulateDays(c: Case): Generator<void, Result> {
  const weather = STATIONS.find((s) => s.id === c.station)!.seasons[c.season];
  const n = ZONES.length;
  const close = flanked(c.road, c.neighbours);
  const start = weather.air.reduce((s, v) => s + v, 0) / 24;
  const slabs = SURFACES.map((s) => {
    const far = s.b === OUTSIDE ? (s.face === "under" ? FILM_UNDER : FILM_OUT) : FILM_IN;
    return new Slab(s.layers, FILM_IN, far, STEP, start);
  });
  const floors = ZONES.map((_, i) => SURFACES.findIndex((s) => s.a === i && s.layers === LAYERS.floor));
  const store = ZONES.map((z) => (z.volume * 1.15 * AIR_HEAT * AIR_STORE) / STEP);
  const rejects = ZONES.map((z) => c.cooling && COOLED.includes(z.room));

  // Everything set by the clock and the weather repeats each day.
  const times = Array.from({ length: STEPS }, (_, k) => {
    const hour = ((k + 0.5) * 24) / STEPS;
    const light = sunlight(c, hour);
    const outside = atHour(weather.air, hour);
    const bearing = windBearing(weather, hour);
    const met = atHour(weather.wind, hour);
    const rho = airDensity(outside);
    const wet = c.clay && c.windows !== "shut" && outside > WET_ABOVE;
    const catches = lanternCatches(bearing);
    const end = windwardEnd(bearing);
    const banks = ([0, 1] as const).map((flat) => bankTowards(flat, end));
    const wind = (gap: Gap) => {
      if (gap.kind === "catcher") return 0.5 * rho * catches[end] * windAt(met, SCOOP) ** 2;
      if (gap.b !== OUTSIDE || gap.face === "under") return 0;
      if (gap.face === "roof") return 0.5 * rho * ROOF_SUCTION * windAt(met, ROOF) ** 2;
      const face = gap.face as Side;
      const speed = windAt(met, (gap.bottom + gap.top) / 2) * (close.includes(face) ? PASSAGE_WIND : 1);
      return 0.5 * rho * windCoefficient(bearing - BEARING[face], PROPORTION[face]) * speed ** 2;
    };
    const links: AirLink[] = PARTS.map((p) => {
      const gap = GAPS[p.gap]!;
      const shut = gap.kind === "door" ? DOOR_GAP : CRACK;
      const whole = gap.kind === "catcher" ? bankPasses(banks[ZONES[gap.a]!.flat]!) / DISCHARGE : gap.area;
      const area = isOpen(c, gap, hour, wet)
        ? whole * p.share * CLEAR[gap.kind] * share(c, gap, hour)
        : shut / 2;
      return { a: gap.a, b: gap.b, area, z: p.z, wind: wind(gap) };
    });
    const extracts: Extract[] = ZONES.flatMap((z, i) => {
      if (z.kind === "wet") return [{ from: i, flow: EXTRACT }];
      return z.kind === "kitchen" && isOn(HOOD_HOURS, hour) ? [{ from: i, flow: HOOD }] : [];
    });
    const things = new Float64Array(n);
    for (const s of c.sources)
      if (isOn(s, hour)) ZONES.forEach((z, i) => z.room === s.room && (things[i]! += s.watts));
    let fanPower = 0;
    if (c.fans)
      ZONES.forEach((z, i) => {
        if (!isOccupied(c.sources, z.room, hour)) return;
        const watts = FANS.filter((f) => f.room === z.room).length * FAN_WATTS;
        things[i]! += watts;
        fanPower += watts;
      });
    const sun = new Float64Array(n);
    const glass = new Float64Array(n);
    for (const gap of GAPS) {
      if (gap.b !== OUTSIDE || gap.kind === "floor") continue;
      if (gap.kind === "catcher") {
        sun[gap.a]! += gap.area * CLOTH_LIGHT * light.level;
        continue;
      }
      const open = isOpen(c, gap, hour, wet) && share(c, gap, hour) === 1;
      const blind = c.blinds === "closed" && gap.opening && blindFaces(gap.opening) ? BLIND_SUN : 1;
      const through = (gap.kind === "high" ? SUN_THROUGH_HIGH : SUN_THROUGH)[open ? "open" : "shut"] * blind;
      sun[gap.a]! += gap.area * through * light.on(gap.face, gap.bottom, gap).sun;
      if (!open) glass[gap.a]! += gap.area * GLASS_LOSS;
    }
    const outerSun = SURFACES.map((s) => {
      if (s.b !== OUTSIDE) return 0;
      const l = light.on(s.face, s.z);
      return l.sun * (s.face === "roof" ? SOAK.roof : SOAK.wall) + l.sky;
    });
    const bulb = wetBulb(outside, atHour(weather.vapour, hour));
    return { outside, wet, bulb, banks, links, extracts, things, fanPower, sun, glass, outerSun };
  });

  let air: Float64Array = new Float64Array(n).fill(start);
  const pressures = new Float64Array(n);
  let flow: Float64Array | undefined;
  let exchange: Float64Array = new Float64Array(PARTS.length);
  /** Air temperature in the shaft from each garden up to the lantern. */
  const shaft = [start, start];

  const result: Result = {
    air: new Float32Array(STEPS * n),
    outside: Float32Array.from(times, (t) => t.outside),
    gains: [],
    flows: [],
    electricity: { cooling: 0, fans: times.reduce((s, t) => s + (t.fanPower * STEP) / 3.6e6, 0) },
    water: 0,
    damp: [new Float32Array(STEPS), new Float32Array(STEPS)],
    drift: 0,
    days: 0,
  };

  for (let day = 1; day <= 60; day++) {
    let change = 0;
    let gained = 0;
    let moved = 0;
    result.gains = [];
    result.flows = [];
    result.electricity.cooling = 0;
    result.water = 0;

    times.forEach((t, k) => {
      const links = t.links.map((l, i) => {
        const flat = CATCHERS.indexOf(i);
        if (flat < 0) return l;
        const heavier = airDensity(shaft[flat]!) - airDensity(t.outside);
        return { ...l, wind: l.wind + heavier * GRAVITY * (SCOOP - l.z) };
      });
      const fresh = solveAir(links, air, t.outside, t.extracts, pressures);
      const freshExchange = Float64Array.from(t.links, (l, i) => {
        if (GAPS[PARTS[i]!.gap]!.kind !== "floor") return 0;
        const ta = air[l.a]!;
        const tb = l.b === OUTSIDE ? t.outside : air[l.b]!;
        const under = GAPS[PARTS[i]!.gap]!.face === "under";
        return Math.max(0, floorExchange(l.area, under ? tb : ta, under ? ta : tb) - Math.abs(fresh[i]!));
      });
      // Averaging with the last step stops warm and cool air trading places every step.
      flow = flow ? fresh.map((v, i) => (v + flow![i]!) / 2) : fresh;
      exchange = exchange.map((v, i) => (v + freshExchange[i]!) / 2);

      const m = new Float64Array(n * n);
      const rhs = new Float64Array(n);
      const intake = new Float64Array(n);
      for (let i = 0; i < n; i++) {
        m[i * n + i]! += store[i]! + t.glass[i]!;
        rhs[i]! += store[i]! * air[i]! + t.glass[i]! * t.outside + t.things[i]!;
      }
      /** Temperature at which outside air comes in through each link. */
      const enters = t.links.map(() => t.outside);
      CATCHERS.forEach((i, flat) => {
        const kg = -flow![i]!;
        const caught = kg > 0;
        if (caught && t.wet) enters[i] = t.outside - bankCools(t.banks[flat]!, kg) * (t.outside - t.bulb);
        const cooled = t.outside - enters[i]!;
        result.damp[flat]![k] = ADDED_VAPOUR * cooled;
        result.water += (Math.max(0, kg) * AIR_HEAT * cooled * STEP) / VAPORISE;
        const now = caught ? enters[i]! : air[t.links[i]!.a]!;
        shaft[flat] = (shaft[flat]! + now) / 2;
      });
      const pour = (from: number, to: number, kg: number, arrives = t.outside) => {
        if (to === OUTSIDE || kg <= 0) return;
        const c = kg * AIR_HEAT;
        m[to * n + to]! += c;
        if (from === OUTSIDE) {
          rhs[to]! += c * arrives;
          intake[to]! += kg;
        } else m[to * n + from]! -= c;
      };
      t.links.forEach((l, i) => {
        pour(l.a, l.b, Math.max(0, flow![i]!) + exchange[i]!);
        pour(l.b, l.a, Math.max(0, -flow![i]!) + exchange[i]!, enters[i]);
      });

      const steps = SURFACES.map((s, i) => {
        const slab = slabs[i]!;
        const onFloor = floors[s.a] === i ? t.sun[s.a]! / s.area : 0;
        const ready = slab.prepare(onFloor, t.outerSun[i]!);
        const la = slab.linkA * s.area;
        const lb = slab.linkB * s.area;
        const direct = onFloor * (1 - slab.keepA) * s.area;
        m[s.a * n + s.a]! += la * (1 - ready.first.a);
        rhs[s.a]! += la * ready.first.base + direct;
        if (s.b === OUTSIDE) rhs[s.a]! += la * ready.first.b * t.outside;
        else {
          m[s.a * n + s.b]! -= la * ready.first.b;
          m[s.b * n + s.b]! += lb * (1 - ready.last.b);
          m[s.b * n + s.a]! -= lb * ready.last.a;
          rhs[s.b]! += lb * ready.last.base;
        }
        return { ready, la, lb, direct };
      });

      const { next, cooling } = withCooling(m, rhs, rejects, c.coolTo, n);
      const structure = new Float64Array(n);
      SURFACES.forEach((s, i) => {
        const { ready, la, lb, direct } = steps[i]!;
        const ta = next[s.a]!;
        const tb = s.b === OUTSIDE ? t.outside : next[s.b]!;
        structure[s.a]! += la * (ready.first.base + ready.first.a * ta + ready.first.b * tb - ta) + direct;
        const outward = lb * (ready.last.base + ready.last.a * ta + ready.last.b * tb - tb);
        if (s.b === OUTSIDE) {
          const taken = t.outerSun[i]! * s.area * slabs[i]!.keepB - outward;
          gained += taken;
          moved += Math.abs(taken);
        } else structure[s.b]! += outward;
        slabs[i]!.finish(ta, tb);
      });
      const gains = ZONES.map((_, i): Gains => {
        const sun = t.sun[i]!;
        const glass = t.glass[i]! * (t.outside - next[i]!);
        const held = structure[i]! - sun + glass;
        const stored = store[i]! * (next[i]! - air[i]!);
        const things = t.things[i]!;
        return {
          sun,
          things,
          structure: held,
          cooling: cooling[i]!,
          air: stored - sun - things - held - cooling[i]!,
        };
      });
      ZONES.forEach((_, i) => {
        const g = gains[i]!;
        const inside = g.sun + g.things + g.cooling + t.glass[i]! * (t.outside - next[i]!);
        gained += inside;
        moved += g.sun + g.things - g.cooling;
        result.electricity.cooling -= (g.cooling * STEP) / 3.6e6 / COOLING_RATIO;
      });
      const leaving = outflow(t.links, flow!, exchange, t.extracts, next, enters);
      gained -= leaving;

      for (let i = 0; i < n; i++) {
        change = Math.max(change, Math.abs(next[i]! - result.air[k * n + i]!));
        result.air[k * n + i] = next[i]!;
      }
      result.gains.push(gains);
      result.flows.push(
        PARTS.map((p, i): Flow => {
          const l = t.links[i]!;
          const kg = flow![i]!;
          const [from, to] = kg >= 0 ? [l.a, l.b] : [l.b, l.a];
          return {
            gap: GAPS[p.gap]!,
            upper: p.upper,
            from,
            to,
            kg: Math.abs(kg),
            speed: Math.abs(kg) / airDensity(t.outside) / l.area,
          };
        }),
      );
      air = next;
    });
    result.drift = gained / moved;
    result.days = day;
    if (change < 0.01) return result;
    yield;
  }
  throw new Error("The temperatures did not settle into a repeating day");
}

/** Heat carried out of the building by air, less heat carried in, W above 0 C. */
function outflow(
  links: AirLink[],
  flow: Float64Array,
  exchange: Float64Array,
  extracts: Extract[],
  air: Float64Array,
  enters: number[],
) {
  let watts = 0;
  links.forEach((l, i) => {
    if (l.b !== OUTSIDE) return;
    const out = Math.max(0, flow[i]!) + exchange[i]!;
    const into = Math.max(0, -flow[i]!) + exchange[i]!;
    watts += AIR_HEAT * (out * air[l.a]! - into * enters[i]!);
  });
  for (const e of extracts) watts += AIR_HEAT * e.flow * air[e.from]!;
  return watts;
}

/** Finds the air temperatures, holding cooled rooms at the set temperature up to what a unit can do. */
function withCooling(m: Float64Array, rhs: Float64Array, cooled: boolean[], coolTo: number, n: number) {
  const mode: ("off" | "hold" | "full")[] = cooled.map(() => "off");
  const cooling = new Float64Array(n);
  for (let round = 0; ; round++) {
    const a = m.slice();
    const b = rhs.slice();
    mode.forEach((s, i) => {
      if (s === "full") b[i]! -= COOLING_LIMIT;
      if (s !== "hold") return;
      a.fill(0, i * n, i * n + n);
      a[i * n + i] = 1;
      b[i] = coolTo;
    });
    const next = solve(a, b, n);
    let settled = true;
    mode.forEach((s, i) => {
      if (!cooled[i]) return;
      let need = -rhs[i]!;
      for (let j = 0; j < n; j++) need += m[i * n + j]! * next[j]!;
      cooling[i] = s === "off" ? 0 : need;
      if (s === "off" && next[i]! > coolTo + 1e-6) mode[i] = "hold";
      else if (s === "hold" && need > 1e-6) mode[i] = "off";
      else if (s === "hold" && need < -COOLING_LIMIT - 1e-6) mode[i] = "full";
      else return;
      settled = false;
    });
    if (settled || round > 12) return { next, cooling };
  }
}

export const DEFAULT_CASE: Case = {
  station: "seiyun",
  season: "spring",
  windows: "open",
  blinds: "raised",
  cooling: false,
  coolTo: 26,
  fans: true,
  clay: true,
  road: "D",
  neighbours: true,
  sources: HEAT_SOURCES,
};
