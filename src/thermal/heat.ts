import type { IconName } from "../icons.ts";

/** Something that warms a room. Hours can wrap past midnight. The watts are heat reaching the room's air. */
export type HeatSource = {
  id: string;
  room: string;
  name: string;
  icon: IconName;
  watts: number;
  hours: [number, number][];
};

const source = (
  id: string,
  room: string,
  name: string,
  icon: IconName,
  watts: number,
  ...hours: [number, number][]
): HeatSource => ({ id, room, name, icon, watts, hours });

const ALL_DAY: [number, number] = [0, 24];
const NIGHT: [number, number] = [22, 6];

/** Assumed heat in one flat. One resting adult gives off about 75 W that you can feel. */
export const HEAT_SOURCES: HeatSource[] = [
  source("bed1-people", "bed1", "One person asleep", "person", 75, NIGHT),
  source("bed1-desk", "bed1", "Laptop and lamp", "laptop", 60, [17, 21]),
  source("bed2-people", "bed2", "One person asleep", "person", 75, NIGHT),
  source("bed2-desk", "bed2", "Laptop and lamp", "laptop", 60, [17, 21]),
  source("main1-people", "main1", "Two people asleep", "person", 150, NIGHT),
  source("main2-people", "main2", "Two people asleep", "person", 150, NIGHT),
  source("womens-people", "womens", "Five people sitting", "person", 375, [16, 21]),
  source("womens-lights", "womens", "Lights and television", "lamp", 110, [17, 22]),
  source("mens-people", "mens", "Eight people sitting", "person", 600, [19, 22]),
  source("mens-lights", "mens", "Lights", "lamp", 40, [18, 22]),
  source("garden-people", "garden", "Four people sitting", "person", 300, [7, 10], [17, 19]),
  source("garden-lights", "garden", "Lights", "lamp", 40, [18, 23]),
  source(
    "kitchen-hob",
    "kitchen",
    "Hob, heat the hood misses",
    "pot",
    700,
    [6.5, 7],
    [11.5, 13],
    [18.5, 19.5],
  ),
  source("kitchen-people", "kitchen", "One person cooking", "person", 100, [6.5, 7], [11, 13], [18, 19.5]),
  source("kitchen-fridge", "kitchen", "Fridge", "fridge", 70, ALL_DAY),
  source("hall-lights", "hall", "Lights", "lamp", 20, [18, 23]),
];

export const isOn = (s: HeatSource, hour: number) =>
  s.hours.some(([from, to]) => (from < to ? hour >= from && hour < to : hour >= from || hour < to));

/** Whether anyone is in a room, which is when its fan runs. */
export const isOccupied = (sources: HeatSource[], room: string, hour: number) =>
  sources.some((s) => s.room === room && s.icon === "person" && s.watts > 0 && isOn(s, hour));

/** Hours when the kitchen hood runs. */
export const HOOD_HOURS = HEAT_SOURCES.find((s) => s.id === "kitchen-hob")!;
