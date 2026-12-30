import * as THREE from "three/webgpu";
import { FLATS, PERGOLA, ROOMS, WELLS } from "../plan.ts";
import { subtract } from "../nav.ts";
import { OUTSIDE } from "../thermal/airflow.ts";
import { ZONES } from "../thermal/building.ts";
import type { Flow } from "../thermal/simulate.ts";

/** Colours for air temperature. The grey middle is a comfortable 27 degrees. */
export const SCALE: [number, string][] = [
  [15, "#1c5cab"],
  [21, "#6da7ec"],
  [27, "#d9d6cd"],
  [33, "#ec835a"],
  [39, "#b3261e"],
];

const stops = SCALE.map(([t, c]) => [t, new THREE.Color(c)] as const);
export function heatColour(celsius: number, into = new THREE.Color()): THREE.Color {
  const above = stops.findIndex(([t]) => t >= celsius);
  if (above === 0) return into.copy(stops[0]![1]);
  if (above < 0) return into.copy(stops.at(-1)![1]);
  const [t0, c0] = stops[above - 1]!;
  const [t1, c1] = stops[above]!;
  return into.lerpColors(c0, c1, (celsius - t0) / (t1 - t0));
}

export const AIR_COLOUR = "#00707f";
const ARROWS = 320;
/** Distance an arrow covers on each side of its opening, m. */
const REACH = 1.1;
/** Slower air than this is left out, m/s. */
const STILL_AIR = 0.03;

type Arrow = {
  start: THREE.Vector3;
  along: THREE.Vector3;
  turn: THREE.Quaternion;
  speed: number;
  at: number;
};

/** Floor colours for room temperature and arrows for air passing through openings. */
export class HeatView {
  readonly flats = [new THREE.Group(), new THREE.Group()] as const;
  private readonly floors: THREE.MeshBasicMaterial[] = [];
  private readonly swarms: THREE.InstancedMesh[] = [];
  private arrows: Arrow[][] = [[], []];
  private readonly pose = new THREE.Matrix4();

  constructor() {
    const shape = new THREE.ConeGeometry(0.055, 0.26, 8);
    const paint = new THREE.MeshBasicMaterial({ color: AIR_COLOUR });
    for (const flat of [0, 1] as const) {
      const base = FLATS[flat]!;
      for (const room of ROOMS) {
        const material = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.8, depthWrite: false });
        this.floors.push(material);
        for (const r of room.rects.flatMap((q) => subtract(q, [PERGOLA]))) {
          const tile = new THREE.Mesh(new THREE.PlaneGeometry(r.w, r.d).rotateX(-Math.PI / 2), material);
          tile.position.set(r.x + r.w / 2, base + 0.03, r.y + r.d / 2);
          this.flats[flat].add(tile);
        }
      }
      const swarm = new THREE.InstancedMesh(shape, paint, ARROWS);
      swarm.frustumCulled = false;
      swarm.count = 0;
      this.swarms.push(swarm);
      this.flats[flat].add(swarm);
    }
    this.show(false);
  }

  show(on: boolean) {
    for (const f of this.flats) f.visible = on;
  }

  colour(temperatures: ArrayLike<number>) {
    this.floors.forEach((m, i) => heatColour(temperatures[i]!, m.color));
  }

  /** Lays arrows along every opening with moving air. */
  setFlows(flows: Flow[]) {
    this.arrows = [[], []];
    for (const f of flows) {
      if (f.speed < STILL_AIR) continue;
      const { gap } = f;
      const inward = f.from === OUTSIDE || (f.from === gap.b && f.to === gap.a);
      const flat = ZONES[gap.a]!.flat;
      const list = this.arrows[flat]!;
      const spots: THREE.Vector3[] = [];
      const along = new THREE.Vector3();
      if (gap.kind === "floor" || gap.kind === "catcher") {
        if (gap.kind === "floor" && !gap.id.startsWith("pergola")) continue;
        const well = WELLS[flat];
        const rising = (gap.face === "under") === inward;
        along.set(0, rising ? 1 : -1, 0);
        for (const u of [0.25, 0.75])
          for (const v of [0.12, 0.37, 0.63, 0.88])
            spots.push(new THREE.Vector3(well.x + u * well.w, gap.top - 0.15, well.y + v * well.d));
      } else {
        const o = gap.opening!;
        // Side a is the lower room, except on outer walls at 0, where the only room is the higher one.
        const lowIsA = !(gap.b === OUTSIDE && o.at === 0);
        const sign = inward === lowIsA ? -1 : 1;
        if (o.axis === "x") along.set(sign, 0, 0);
        else along.set(0, 0, sign);
        const height = gap.bottom + (gap.top - gap.bottom) * (f.upper ? 0.78 : 0.3);
        const across = Math.max(1, Math.round((o.b - o.a) / 0.5));
        for (let i = 0; i < across; i++) {
          const v = o.a + ((i + 0.5) * (o.b - o.a)) / across;
          spots.push(
            o.axis === "x" ? new THREE.Vector3(o.at, height, v) : new THREE.Vector3(v, height, o.at),
          );
        }
      }
      const turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), along);
      spots.forEach((start, i) => {
        for (const at of [0, 0.5])
          if (list.length < ARROWS)
            list.push({ start, along, turn, speed: f.speed, at: (at + i * 0.31 + (f.upper ? 0.2 : 0)) % 1 });
      });
    }
    this.place();
  }

  /** Moves the arrows on. Returns whether the picture changed. */
  move(seconds: number): boolean {
    if (!this.flats[0].visible || this.still) return false;
    for (const list of this.arrows)
      for (const a of list) a.at = (a.at + (Math.min(1.5, a.speed) * seconds) / (2 * REACH)) % 1;
    this.place();
    return this.arrows.some((l) => l.length > 0);
  }
  /** Keeps arrows in place for people who ask for less motion. */
  still = false;

  private place() {
    const spot = new THREE.Vector3();
    const size = new THREE.Vector3();
    this.swarms.forEach((swarm, flat) => {
      const list = this.arrows[flat]!;
      swarm.count = list.length;
      list.forEach((a, i) => {
        const fade = Math.sin(Math.PI * a.at);
        const width = 0.4 + 0.6 * fade;
        size.set(width, width * Math.min(2.2, 0.7 + 2 * a.speed), width);
        spot.copy(a.start).addScaledVector(a.along, (a.at - 0.5) * 2 * REACH);
        swarm.setMatrixAt(i, this.pose.compose(spot, a.turn, size));
      });
      swarm.instanceMatrix.needsUpdate = true;
    });
  }
}
