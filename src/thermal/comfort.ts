const MET = 58.2;
const NEUTRAL_SKIN = 33.7;
const NEUTRAL_CORE = 36.8;

const saturation = (celsius: number) => Math.exp(18.6686 - 4030.183 / (celsius + 235));

export type Body = { activity: number; clothing: number };
/** Sitting quietly in light clothes. */
export const SITTING: Body = { activity: 1, clothing: 0.5 };

/**
 * Standard effective temperature, the measure ASHRAE 55 uses to compare rooms
 * with different air speeds. It follows Gagge's two-node body model for an hour
 * at sea level. Vapour pressure is in Pa and air speed in m/s.
 */
export function effectiveTemperature(
  air: number,
  radiant: number,
  speed: number,
  vapour: number,
  { activity, clothing }: Body = SITTING,
): number {
  const v = Math.max(speed, 0.1);
  const damp = vapour / 133.322;
  const lewis = 2.2;
  const work = activity * MET;
  const cloth = 0.155 * clothing;
  const grown = 1 + 0.15 * clothing;
  const passes = clothing > 0 ? 0.45 : 1;
  const wettest = clothing > 0 ? 0.59 * v ** -0.08 : 0.38 * v ** -0.29;
  const moving = activity > 0.85 ? 5.66 * (activity - 0.85) ** 0.39 : 0;
  const convection = Math.max(3, 8.600001 * v ** 0.53, moving);

  let skin = NEUTRAL_SKIN;
  let core = NEUTRAL_CORE;
  let blood = 6.3;
  let share = 0.1;
  let sweatLoss = 0.1 * activity;
  let heat = work;
  let radiation = 4.7;
  let dry = 0;
  let wet = 0;
  const breathing = 0.0023 * work * (44 - damp) + 0.0014 * work * (34 - air);

  for (let minute = 1; minute < 60; minute++) {
    let film = 1 / (grown * (radiation + convection));
    let around = (radiation * radiant + convection * air) / (radiation + convection);
    let surface = (film * skin + cloth * around) / (film + cloth);
    for (let i = 0; i < 150; i++) {
      radiation = 4 * 0.95 * 5.6697e-8 * ((surface + radiant) / 2 + 273.15) ** 3 * 0.7;
      film = 1 / (grown * (radiation + convection));
      around = (radiation * radiant + convection * air) / (radiation + convection);
      const next = (film * skin + cloth * around) / (film + cloth);
      const settled = Math.abs(next - surface) <= 0.01;
      surface = next;
      if (settled) break;
    }
    dry = (skin - around) / (film + cloth);
    const outward = (core - skin) * (5.28 + 1.163 * blood);
    const mass = 0.97 * 70 * 60;
    const area = 1.8258;
    skin += ((outward - dry - sweatLoss) * area) / (mass * share);
    core += ((heat - outward - breathing) * area) / (mass * (1 - share));

    const cold = Math.max(0, NEUTRAL_SKIN - skin);
    blood = (6.3 + 120 * Math.max(0, core - NEUTRAL_CORE)) / (1 + 0.5 * cold);
    blood = Math.min(90, Math.max(0.5, blood));
    const body = share * skin + (1 - share) * core;
    const warmth = Math.max(0, body - (0.1 * NEUTRAL_SKIN + 0.9 * NEUTRAL_CORE));
    const sweat = Math.min(500, 170 * warmth * Math.exp(Math.max(0, skin - NEUTRAL_SKIN) / 10.7));
    const resist = 1 / (lewis * grown * convection) + cloth / (lewis * passes);
    const most = (saturation(skin) - damp) / resist;
    let dripping = 0.68 * sweat;
    wet = 0.06 + (0.94 * dripping) / most;
    let seeping = wet * most - dripping;
    if (wet > wettest) {
      wet = wettest;
      const ratio = (wettest - 0.06) / 0.94;
      dripping = ratio * most;
      seeping = 0.06 * (1 - ratio) * most;
    }
    if (most < 0) {
      wet = wettest;
      dripping = seeping = 0;
    }
    sweatLoss = dripping + seeping;
    heat = work + 19.4 * cold * Math.max(0, NEUTRAL_CORE - core);
    share = 0.0417737 + 0.7451833 / (blood + 0.585417);
  }

  // The still, 50% humid room in which this body would lose the same heat.
  const usualConvection = Math.max(3, moving);
  const both = usualConvection + radiation;
  const usualClothing = 1.52 / (activity + 0.6944) - 0.1835;
  const usualCloth = 0.155 * usualClothing;
  const usualGrown = 1 + 0.25 * usualClothing;
  const cover = 1 / (1 + 0.155 * usualGrown * both * usualClothing);
  const part = usualConvection / both;
  const usualPasses = (0.45 * part * (1 - cover)) / (part - cover * 0.45);
  const dryLink = 1 / (1 / (usualGrown * both) + usualCloth);
  const wetLink = 1 / (1 / (lewis * usualGrown * usualConvection) + usualCloth / (lewis * usualPasses));
  const lost = dry + sweatLoss;
  const excess = (t: number) =>
    lost - dryLink * (skin - t) - wet * wetLink * (saturation(skin) - 0.5 * saturation(t));
  return rootOf(excess, -60, 90);
}

/** Air speed on someone under a ceiling fan at a medium setting, and in a still room. */
export const FAN_SPEED = 0.8;
export const STILL_SPEED = 0.1;

/** The still-air temperature that would feel the same as this room does under a fan. */
export function underFan(air: number, vapour: number): number {
  const felt = effectiveTemperature(air, air, FAN_SPEED, vapour);
  return rootOf((t) => effectiveTemperature(t, t, STILL_SPEED, vapour) - felt, air - 15, air + 15);
}

/** Finds where a rising function crosses zero, by halving. */
function rootOf(f: (v: number) => number, low: number, high: number): number {
  for (let i = 0; i < 30; i++) {
    const middle = (low + high) / 2;
    if (f(middle) > 0) high = middle;
    else low = middle;
  }
  return (low + high) / 2;
}
