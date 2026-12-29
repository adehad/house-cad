import {
  Accessibility,
  ArrowUpDown,
  Bath,
  BedDouble,
  BedSingle,
  Building2,
  CookingPot,
  DoorOpen,
  Eye,
  Flower2,
  Footprints,
  Hand,
  House,
  Layers,
  Move,
  MoveHorizontal,
  RectangleHorizontal,
  RectangleVertical,
  Rotate3d,
  RotateCw,
  ShowerHead,
  SlidersHorizontal,
  Snowflake,
  Sofa,
  Sprout,
  Sun,
  Toilet,
  Trees,
  createElement,
  type IconNode,
} from "lucide";

const ICONS = {
  accessibility: Accessibility,
  bath: Bath,
  bedDouble: BedDouble,
  bedSingle: BedSingle,
  corridor: MoveHorizontal,
  door: DoorOpen,
  eye: Eye,
  flower: Flower2,
  hand: Hand,
  house: House,
  houses: Building2,
  layers: Layers,
  lift: ArrowUpDown,
  long: RectangleHorizontal,
  move: Move,
  options: SlidersHorizontal,
  overview: Rotate3d,
  pot: CookingPot,
  short: RectangleVertical,
  shower: ShowerHead,
  snow: Snowflake,
  sofa: Sofa,
  sprout: Sprout,
  sun: Sun,
  toilet: Toilet,
  trees: Trees,
  turn: RotateCw,
  walk: Footprints,
} satisfies Record<string, IconNode>;

export type IconName = keyof typeof ICONS;

export const icon = (name: IconName): SVGElement =>
  createElement(ICONS[name], { width: 20, height: 20, "aria-hidden": "true" });

/** Puts an icon at the start of every element marked with data-icon. */
export function fillIcons() {
  for (const e of document.querySelectorAll<HTMLElement>("[data-icon]"))
    e.prepend(icon(e.dataset["icon"] as IconName));
}

const ROOM_ICONS: Record<string, IconName> = {
  wc1: "toilet",
  wc2: "toilet",
  shower: "shower",
  ensuite1: "bath",
  ensuite2: "bath",
  bed1: "bedSingle",
  bed2: "bedSingle",
  main1: "bedDouble",
  main2: "bedDouble",
  hall: "corridor",
  garden: "sprout",
  womens: "sofa",
  mens: "sofa",
  kitchen: "pot",
};

export const roomIcon = (id: string): IconName => ROOM_ICONS[id] ?? "door";
