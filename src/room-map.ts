import { icon, roomIcon, type IconName } from "./icons.ts";
import { furnitureOf } from "./furniture.ts";
import { LEVELS, coreWalls, pillars, type LevelId } from "./nav.ts";
import {
  CAR_BAY,
  CEILING,
  CORES,
  DEPTH,
  GROUND_GARDEN,
  LANTERN,
  OUTER_WALL,
  PERGOLA,
  ROOMS,
  WELLS,
  WIDTH,
  contains,
  placeInCore,
  CORE_PARTS,
  type Rect,
  type Side,
} from "./plan.ts";
import { WALLS, across, solidParts } from "./walls.ts";

/** A place to jump to, and the floor area that stands for it on the map. */
type Spot = { id: string; name: string; icon: IconName; rects: Rect[] };

const MIDDLE: Rect = { x: 0, y: 5.7, w: WIDTH, d: 9.2 };
const ENTRANCES: Spot[] = CORES.map((c) => ({
  id: c.id,
  name: c.name,
  icon: "door",
  rects: [placeInCore(c, CORE_PARTS.whole)],
}));
const FLAT: Spot[] = ROOMS.map(({ id, name, rects }) => ({ id, name, icon: roomIcon(id), rects }));

const SPOTS: Record<LevelId, Spot[]> = {
  ground: [{ id: "ground", name: "Ground floor garden", icon: "trees", rects: [MIDDLE] }, ...ENTRANCES],
  flat1: FLAT,
  flat2: FLAT,
  roof: [{ id: "roof", name: "Roof", icon: "house", rects: [MIDDLE] }, ...ENTRANCES],
};

/** Height at which walls and windows are cut through. */
const CUT = 1.5;
const FRAME: Rect = {
  x: -OUTER_WALL,
  y: -OUTER_WALL,
  w: WIDTH + 2 * OUTER_WALL,
  d: DEPTH + 2 * OUTER_WALL,
};

const boxes = (kind: string, list: Rect[]) =>
  `<g class="${kind}">${list.map((r) => `<rect x="${r.x}" y="${r.y}" width="${r.w}" height="${r.d}"/>`).join("")}</g>`;

const atCut = <T extends { z: number; h: number }>(parts: T[]) =>
  parts.filter((p) => p.z < CUT && p.z + p.h > CUT);

function flatPlan(flat: 0 | 1) {
  const glass = WALLS.flatMap((wall) => {
    const [lo, hi] = across(wall);
    const from = (lo + hi) / 2 - 0.05;
    return wall.openings
      .filter((o) => o.sill < CUT && o.head > CUT && ["window", "grille"].includes(o.kind))
      .map((o) =>
        wall.axis === "x"
          ? { x: from, y: o.a, w: 0.1, d: o.b - o.a }
          : { x: o.a, y: from, w: o.b - o.a, d: 0.1 },
      );
  });
  return (
    boxes("well", flat ? [...WELLS] : [PERGOLA]) +
    boxes(
      "things",
      furnitureOf(flat).filter((f) => f.z < 0.6 && f.h > 0.1),
    ) +
    boxes("walls", [...atCut(WALLS.flatMap((w) => solidParts(w, CEILING))), ...pillars(CEILING)]) +
    boxes("glass", glass)
  );
}

function outdoorPlan(level: "ground" | "roof", road: Side) {
  const cores = boxes("walls", atCut(CORES.flatMap((c) => coreWalls(c, 2.6))));
  return level === "ground"
    ? boxes("green", [GROUND_GARDEN]) + boxes("things", [CAR_BAY[road]]) + boxes("walls", pillars(3)) + cores
    : boxes("well", [LANTERN]) + cores;
}

const share = (part: number, whole: number) => `${(100 * part) / whole}%`;

/** The corners of a room of one or two rectangles, as a clip path for the button that covers it. */
function outlineOf(rects: Rect[], frame: Rect) {
  const at = (x: number, y: number) => `${share(x - frame.x, frame.w)} ${share(y - frame.y, frame.d)}`;
  // Walking down one rectangle's edge and back again joins them without crossing open floor.
  return `polygon(${rects
    .flatMap(({ x, y, w, d }) => [at(x, y), at(x + w, y), at(x + w, y + d), at(x, y + d), at(x, y)])
    .concat(rects.length > 1 ? at(rects[0]!.x, rects[0]!.y) : [])
    .join(", ")})`;
}

const around = (rects: Rect[]): Rect => {
  const x = Math.min(...rects.map((r) => r.x));
  const y = Math.min(...rects.map((r) => r.y));
  return {
    x,
    y,
    w: Math.max(...rects.map((r) => r.x + r.w)) - x,
    d: Math.max(...rects.map((r) => r.y + r.d)) - y,
  };
};

const largest = (rects: Rect[]) => rects.reduce((a, b) => (b.w * b.d > a.w * a.d ? b : a));

type Viewer = { level: LevelId; x: number; y: number; yaw: number };

/** A floor plan whose rooms are buttons, under a list of the floors. */
export class RoomMap {
  private readonly floor = document.getElementById("map-floor") as HTMLSelectElement;
  private readonly map = document.getElementById("map")!;

  constructor(private readonly go: (level: LevelId, spot: string) => void) {
    this.floor.append(...LEVELS.map((l) => new Option(l.name, l.id)).reverse());
    this.map.style.setProperty("--shape", String(FRAME.w / FRAME.d));
  }

  /** Opens on the viewer's own floor, or the lower flat when they are out in the street. */
  show(viewer: Viewer | undefined, road: Side) {
    const inside = viewer && contains(FRAME, viewer.x, viewer.y) ? viewer : undefined;
    this.floor.value = inside?.level ?? "flat1";
    this.floor.onchange = () => this.draw(inside, road);
    this.draw(inside, road);
  }

  private draw(viewer: Viewer | undefined, road: Side) {
    const level = this.floor.value as LevelId;
    const here = viewer?.level === level ? viewer : undefined;
    const plan = level === "flat1" ? flatPlan(0) : level === "flat2" ? flatPlan(1) : outdoorPlan(level, road);
    const marker = here
      ? `<path class="me" d="M0-.55L.4.45 0 .2-.4.45z" transform="translate(${here.x} ${here.y}) rotate(${(-here.yaw * 180) / Math.PI})"/>`
      : "";
    const view = `viewBox="${FRAME.x} ${FRAME.y} ${FRAME.w} ${FRAME.d}" aria-hidden="true"`;
    this.map.innerHTML = `<svg ${view}>${plan}</svg>`;
    this.map.append(...SPOTS[level].map((s) => this.button(level, s, here)));
    this.map.insertAdjacentHTML("beforeend", `<svg class="over" ${view}>${marker}</svg><p>Road</p>`);
    this.map.dataset["road"] = road;
  }

  private button(level: LevelId, spot: Spot, here: Viewer | undefined) {
    const frame = around(spot.rects);
    const b = document.createElement("button");
    b.type = "button";
    if (here && spot.rects.some((r) => contains(r, here.x, here.y)))
      b.setAttribute("aria-current", "location");
    const place = (e: HTMLElement, r: Rect, inside: Rect) =>
      Object.assign(e.style, {
        left: share(r.x - inside.x, inside.w),
        top: share(r.y - inside.y, inside.d),
        width: share(r.w, inside.w),
        height: share(r.d, inside.d),
      });
    place(b, frame, FRAME);
    if (spot.rects.length > 1) b.style.clipPath = outlineOf(spot.rects, frame);
    const label = document.createElement("span");
    place(label, largest(spot.rects), frame);
    label.append(icon(spot.icon), spot.name);
    b.append(label);
    b.addEventListener("click", () => this.go(level, spot.id));
    return b;
  }
}
