import * as THREE from "three/webgpu";
import { LightProbeGrid } from "three/addons/lighting/LightProbeGrid.js";
import { PRIVATE_TO, blindFaces, type Blinds, type GardenBlind } from "../blinds.ts";
import { facesNeighbour } from "../outside.ts";
import {
  CLOTH_LIGHT,
  DEPTH,
  FLATS,
  GARDEN_BLIND,
  LANTERN,
  OPENINGS,
  PERGOLA,
  ROOF,
  SLAB,
  WELLS,
  WIDTH,
  isBalconyDoor,
  type Side,
} from "../plan.ts";
import type { Box } from "../walls.ts";
import { ProbeBaker } from "./probe-baker.ts";
import { slatLight } from "./slat-light.ts";
import type { MaterialName, Materials } from "./materials.ts";

/** A lamp for the bake: its place in the scene, its strength and the boxes its light stays inside. */
export type Lamp = { at: THREE.Vector3; power: number; rooms: THREE.Box3[] };

const VOXEL = 0.125;
const PROBE = 0.5;
/** A screen that lets through less light than this counts as shut, since one hole in it would glare. */
const LEAST_OPEN = 0.02;
/** Reaches the walls of the houses next door, which shade the side windows. */
const MARGIN = 3.5;
/** With far fewer, too few rays find the gaps between window slats and rooms turn dim and orange. */
const RAYS = 256;
/** A computer that draws in software would need minutes for more, and its browser gives up. */
const SOFTWARE_RAYS = 16;
const SOFTWARE_BOUNCES = 1;
/** Layers baked in a frame until all light has settled once. A slow graphics chip may give up on more. */
const FIRST_LAYERS = 4;
/** Frames longer than this, in milliseconds, halve the layers baked in the next one. */
const LONG_FRAME = 120;
/** Light plaster passes light on many times before it fades. */
const BOUNCES = 5;
/** Passes that make a picture worth showing while the rest are baked. */
const ROUGH_PASSES = 2;
/** Passes that carry a finished bake over to a new hour. */
const UPDATE_PASSES = 3;

/** Finishes too thin or too open for a voxel. Screens are added by the light they let through. */
const OPEN = new Set<string>([
  "glass",
  "slat",
  "blind",
  "lattice",
  "stucco",
  "cloth",
  "clay",
  "glow",
  "passageGlow",
  "gardenGlow",
]);
/** Far larger than the grid, which gets a floor of its own instead. */
const WIDE = new Set<string>(["sand", "road", "rock"]);

const size = new THREE.Vector3(WIDTH + 2 * MARGIN, ROOF + LANTERN.deck + 1.3, DEPTH + 2 * MARGIN);
const middle = new THREE.Vector3(WIDTH / 2, size.y / 2 - 0.2, DEPTH / 2);

function probes() {
  const count = size.clone().divideScalar(PROBE).round();
  const grid = new LightProbeGrid(size.x, size.y, size.z, count.x, count.y, count.z);
  grid.position.copy(middle);
  return grid;
}

type Screen = { box: Box; open: number; paint: MaterialName };

/** What covers the windows and parts the garden. */
export type Shading = { blinds: Blinds; garden: GardenBlind; road: Side };

/** Share of light past the leaning slats of a ledge, which are open to the upper half of the sky. */
const LEDGE_SLATS_PASS = 0.35;
/** Share of light past a balcony's rail and shutters. */
const BALCONY_PASS = 0.6;
const GARDEN_BLIND_PASS: Record<GardenBlind, number> = { cloth: 0.35, timber: 0.08 };

/** Every slatted, pierced or cloth screen, with the share of light it lets through. */
function screens(shading: Shading, lattice: number, paint: Record<string, THREE.Color>): Screen[] {
  const { blinds, garden, road } = shading;
  const list: Screen[] = [];
  const slats = slatLight(PERGOLA, paint["slat"]!);
  const across = (at: number, a: number, b: number, axis: "x" | "y", z: number, h: number): Box =>
    axis === "x" ? { x: at, y: a, z, w: 0, d: b - a, h } : { x: a, y: at, z, w: b - a, d: 0, h };
  for (const base of FLATS) {
    for (const o of OPENINGS) {
      const add = (z: number, to: number, open: number) =>
        list.push({ box: across(o.at, o.a, o.b, o.axis, base + z, to - z), open, paint: "timber" });
      if (blinds === "closed" && blindFaces(o)) add(o.sill, o.head, 0);
      else if (facesNeighbour(road, o)) add(o.sill, o.head, LEDGE_SLATS_PASS);
      else if (isBalconyDoor(o)) add(o.sill, o.head, BALCONY_PASS);
      else if (o.kind === "window" || o.kind === "vent") {
        add(o.sill, PRIVATE_TO, slats);
        add(PRIVATE_TO, o.head, lattice);
      }
    }
    if (blinds !== "raised") {
      const { x, y, w, d, top } = GARDEN_BLIND;
      const look = {
        open: GARDEN_BLIND_PASS[garden],
        paint: garden === "cloth" ? "curtain" : "slat",
      } as const;
      list.push({ box: across(y, x, x + w, "y", base, top), ...look });
      list.push({ box: across(x + w, y, y + d, "x", base, top), ...look });
    }
  }
  list.push({ box: { ...PERGOLA, z: FLATS[0] - SLAB + 0.1, h: 0 }, open: slats, paint: "slat" });
  for (const well of WELLS)
    list.push({ box: { ...well, z: ROOF + LANTERN.deck + 0.1, h: 0 }, open: CLOTH_LIGHT, paint: "cloth" });
  return list;
}

/**
 * Works out how sky, sun and lamp light spread through the house, a few slices per frame.
 * It reads the same shapes that are drawn, so it follows any change to the plan.
 */
export class LightBake {
  readonly grid = probes();
  private readonly bounces: number;
  private readonly baker: ProbeBaker;
  /** Strength of the sun in the last bake, or 0 before the first. */
  private bakedSun = 0;
  /** Whether a first bake is done, so there is light to draw with. */
  ready = false;
  private readonly stage = new THREE.Scene();
  private readonly sun = new THREE.DirectionalLight();
  private readonly solid: Record<string, THREE.MeshStandardMaterial> = {};
  private readonly paint: Record<string, THREE.Color> = {};
  private readonly lattice: number;
  private first = true;
  private layers = FIRST_LAYERS;
  private stepped = Infinity;
  private stale = { shapes: true, sun: true, lamps: true };
  private lamps: Lamp[] = [];

  constructor(
    private readonly renderer: THREE.WebGPURenderer,
    materials: Materials,
    sky: THREE.CubeTexture,
    software: boolean,
  ) {
    this.bounces = software ? SOFTWARE_BOUNCES : BOUNCES;
    const rays = software ? SOFTWARE_RAYS : RAYS;
    this.baker = new ProbeBaker(this.grid, { voxelSize: VOXEL, rays });
    for (const [name, m] of Object.entries(materials) as [MaterialName, THREE.MeshStandardMaterial][]) {
      const { colour } = average(m.map);
      this.paint[name] = colour.multiply(m.color);
      this.solid[name] = new THREE.MeshStandardMaterial({ color: this.paint[name], metalness: m.metalness });
    }
    this.lattice = average(materials.lattice.alphaMap, materials.lattice.alphaTest).above;
    this.sun.castShadow = true;
    this.stage.background = sky;
    this.stage.add(this.sun, this.sun.target);
    this.grid.updateBoundingBox();
  }

  get settled() {
    const { shapes, sun, lamps } = this.stale;
    return !shapes && !sun && !lamps && this.baker.state === "done";
  }

  setSun(light: THREE.DirectionalLight) {
    this.sun.position.copy(light.position);
    this.sun.target.position.copy(light.target.position);
    this.sun.color.copy(light.color);
    this.sun.intensity = light.intensity;
    this.stale.sun = true;
  }

  setLamps(lamps: Lamp[]) {
    this.lamps = lamps;
    this.stale.lamps = true;
  }

  /** Call after anything solid is shown, hidden or replaced. */
  reshape() {
    this.stale = { shapes: true, sun: true, lamps: true };
    this.bakedSun = 0;
  }

  /** Does one frame's share of work. Returns whether the picture changed. */
  step(solids: THREE.Object3D[], shading: Shading): boolean {
    if (this.stale.shapes) this.fill(solids, shading);
    // A bake under way runs to its end, so dragging the time slider still shows new light.
    if ((this.stale.sun || this.stale.lamps) && this.baker.state !== "baking") {
      // What is left of the last bake would outshine much weaker light, so then it starts afresh.
      const close = Math.abs(Math.log2(this.sun.intensity / this.bakedSun)) < 1;
      const carry = this.bakedSun > 0 && close && !this.stale.lamps;
      if (this.stale.lamps) this.baker.glow(lit(this.baker.voxels, this.lamps));
      this.baker.bounces = carry ? Math.min(UPDATE_PASSES, this.bounces) : this.bounces;
      this.baker.startBake(this.renderer, this.stage);
      if (carry) this.baker.carryOn();
      this.bakedSun = this.sun.intensity;
      this.stale.sun = this.stale.lamps = false;
    }
    if (this.baker.state !== "baking") return false;
    const before = this.passes;
    const now = performance.now();
    if (now - this.stepped > LONG_FRAME) this.layers = Math.max(1, this.layers / 2);
    this.stepped = now;
    this.baker.layersPerFrame = this.first ? this.layers : 1;
    this.baker.step(this.renderer);
    this.ready ||= this.passes >= Math.min(ROUGH_PASSES, this.bounces + 1);
    if (this.settled) this.first = false;
    return this.passes !== before;
  }

  private get passes() {
    const { baker } = this;
    return Math.floor(baker.progress * (baker.bounces + 1) + 1e-6);
  }

  private fill(solids: THREE.Object3D[], shading: Shading) {
    this.stale.shapes = false;
    const copy = new THREE.Group();
    for (const root of solids) {
      root.updateWorldMatrix(true, true);
      root.traverseVisible((o) => {
        const plain = o instanceof THREE.Mesh && !OPEN.has(o.name) && !WIDE.has(o.name) && this.solid[o.name];
        if (!plain) return;
        const mesh = new THREE.Mesh((o as THREE.Mesh).geometry, plain);
        mesh.matrixAutoUpdate = false;
        mesh.matrix.copy(o.matrixWorld);
        copy.add(mesh);
      });
    }
    const { baker } = this;
    baker.voxelizeScene(copy);

    const grid = new VoxelView(baker.voxels);
    const sand = this.paint["sand"]!;
    const floor = grid.cell(0, 0, 0)[1];
    for (let z = 0; z < grid.n[2]; z++)
      for (let x = 0; x < grid.n[0]; x++) if (!grid.solid(x, floor, z)) grid.set(x, floor, z, sand);

    // A screen becomes a sheet of voxels with holes. The share of holes is the share of light it passes.
    for (const { box, open, paint } of screens(shading, this.lattice, this.paint)) {
      const [x0, y0, z0] = grid.cell(box.x + 1e-3, box.z + 1e-3, box.y + 1e-3);
      const [x1, y1, z1] = grid.cell(box.x + box.w - 1e-3, box.z + box.h - 1e-3, box.y + box.d - 1e-3);
      let n = 0;
      for (let z = z0; z <= Math.max(z0, z1); z++)
        for (let y = y0; y <= Math.max(y0, y1); y++)
          for (let x = x0; x <= Math.max(x0, x1); x++) {
            // The golden ratio spreads the holes evenly over the sheet.
            const hole = open > LEAST_OPEN && (0.5 + n++ * 0.6180339887) % 1 < open;
            if (!hole) grid.set(x, y, z, this.paint[paint]!);
            else grid.clear(x, y, z);
          }
    }
    baker.updateProbeValidity();
    baker.voxelTexture.needsUpdate = true;
  }
}

/** Reads and writes the baker's voxels, which run along x, then height, then plan y. */
class VoxelView {
  readonly n = [size.x, size.y, size.z].map((v) => Math.ceil(v / VOXEL) + 2) as [number, number, number];
  readonly low = middle.clone().addScaledVector(size, -0.5).subScalar(VOXEL);

  constructor(readonly data: Uint8Array) {}

  cell(x: number, y: number, z: number): [number, number, number] {
    const { low } = this;
    const at = (v: number, from: number) => Math.floor((v - from) / VOXEL);
    return [at(x, low.x), Math.max(1, at(y, low.y)), at(z, low.z)];
  }
  index = (x: number, y: number, z: number) => (x + this.n[0] * (y + this.n[1] * z)) * 4;
  solid = (x: number, y: number, z: number) => this.data[this.index(x, y, z) + 3]! > 0;
  clear(x: number, y: number, z: number) {
    this.data.fill(0, this.index(x, y, z), this.index(x, y, z) + 4);
  }
  set(x: number, y: number, z: number, c: THREE.Color) {
    const i = this.index(x, y, z);
    this.data.set([Math.sqrt(c.r) * 255, Math.sqrt(c.g) * 255, Math.sqrt(c.b) * 255, 255], i);
  }
}

/** Light sent back by each patch of wall, floor and ceiling that the lamps shine on, by its place in the voxels. */
function lit(voxels: Uint8Array, lamps: Lamp[]) {
  const grid = new VoxelView(voxels);
  const sum = new Map<number, number>();
  for (const { at, power, rooms } of lamps)
    for (const room of rooms) {
      const from = grid.cell(room.min.x, room.min.y, room.min.z);
      const to = grid.cell(room.max.x, room.max.y, room.max.z);
      for (let z = from[2]; z <= to[2]; z++)
        for (let y = from[1]; y <= to[1]; y++)
          for (let x = from[0]; x <= to[0]; x++) {
            if (!grid.solid(x, y, z)) continue;
            const v = [
              at.x - grid.low.x - (x + 0.5) * VOXEL,
              at.y - grid.low.y - (y + 0.5) * VOXEL,
              at.z - grid.low.z - (z + 0.5) * VOXEL,
            ] as const;
            const [ax, ay, az] = v.map((c) => Math.sign(c)) as [number, number, number];
            const facing = Math.max(
              grid.solid(x + ax, y, z) ? 0 : Math.abs(v[0]),
              grid.solid(x, y + ay, z) ? 0 : Math.abs(v[1]),
              grid.solid(x, y, z + az) ? 0 : Math.abs(v[2]),
            );
            if (facing === 0) continue;
            const far = Math.max(0.15, Math.hypot(...v));
            const i = grid.index(x, y, z);
            sum.set(i, (sum.get(i) ?? 0) + (power * facing) / far ** 3 / Math.PI);
          }
    }
  const light = new Map<number, THREE.Color>();
  for (const [i, shine] of sum) {
    const [r, g, b] = [0, 1, 2].map((k) => (voxels[i + k]! / 255) ** 2) as [number, number, number];
    light.set(i, new THREE.Color(r, g, b).multiply(LAMP_COLOUR).multiplyScalar(shine));
  }
  return light;
}

export const LAMP_COLOUR = new THREE.Color("#ffc890");

/** The mean colour of a texture, and the share of it brighter than a limit. */
function average(map: THREE.Texture | null, limit = 1) {
  const colour = new THREE.Color(1, 1, 1);
  if (!map) return { colour, above: 1 };
  const canvas = map.image as HTMLCanvasElement;
  const { data } = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height);
  const total = [0, 0, 0];
  let above = 0;
  const texel = new THREE.Color();
  let count = 0;
  for (let i = 0; i < data.length; i += 4 * 7) {
    texel.setRGB(data[i]! / 255, data[i + 1]! / 255, data[i + 2]! / 255, THREE.SRGBColorSpace);
    texel.toArray().forEach((v, k) => (total[k]! += v));
    if (data[i + 1]! / 255 >= limit) above++;
    count++;
  }
  return { colour: colour.fromArray(total.map((v) => v / count)), above: above / count };
}
