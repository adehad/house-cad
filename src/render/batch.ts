import * as THREE from "three";
import { mergeGeometries, mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import type { Box } from "../walls.ts";
import type { MaterialName, Materials } from "./materials.ts";
import type { ModelName, Models } from "./models.ts";

/** Materials cut and joined by hand, whose edges are eased. Walls and floors meet at sharp corners. */
const EASED = new Map<MaterialName, number>([
  ["timber", 0.006],
  ["cabinet", 0.004],
  ["counter", 0.006],
  ["ceramic", 0.03],
  ["metal", 0.006],
  ["brass", 0.004],
  ["dark", 0.003],
  ["linen", 0.05],
  ["cushion", 0.03],
  ["tank", 0.05],
]);
/** Boxes thinner than this keep sharp edges. */
const THIN = 0.008;

/** Collects shapes and merges them into one mesh per material. Plan y becomes scene z. */
export class Batch {
  private parts = new Map<MaterialName, THREE.BufferGeometry[]>();
  private copies = new Map<ModelName, THREE.Matrix4[]>();

  constructor(private readonly base = 0) {}

  /** Adds a box. ease overrides how far its edges are cut back. */
  box(material: MaterialName, b: Box, ease = EASED.get(material) ?? 0) {
    if (b.w <= 0 || b.d <= 0 || b.h <= 0) return;
    const size = new THREE.Vector3(b.w, b.h, b.d);
    const least = Math.min(b.w, b.h, b.d);
    const cut = least < THIN ? 0 : Math.min(ease, least * 0.3);
    this.piece(
      material,
      cut ? easedBox(size, cut) : new THREE.BoxGeometry(b.w, b.h, b.d),
      b,
      EASED.has(material),
    );
  }

  /** Stands a model on a spot, turned about its foot. */
  model(
    name: ModelName,
    x: number,
    y: number,
    z: number,
    turn = 0,
    size: number | [number, number, number] = 1,
  ) {
    const spot = new THREE.Matrix4().compose(
      new THREE.Vector3(x, z + this.base, y),
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), turn),
      typeof size === "number" ? new THREE.Vector3().setScalar(size) : new THREE.Vector3(...size),
    );
    const list = this.copies.get(name);
    if (list) list.push(spot);
    else this.copies.set(name, [spot]);
  }

  /** Adds a stuffed cushion that fills a box and rises a little above it. */
  cushion(material: MaterialName, b: Box) {
    this.piece(material, stuffed(new THREE.Vector3(b.w, b.h, b.d)), b, true);
  }

  /** Separate pieces carry their own stretch of pattern, with grain and stripes along their length. */
  private piece(material: MaterialName, g: THREE.BufferGeometry, b: Box, separate: boolean) {
    const shape = split(g);
    const middle = new THREE.Vector3(b.x + b.w / 2, b.z + b.h / 2, b.y + b.d / 2);
    const grained = material === "timber";
    if (separate)
      projectUv(shape, b, grained, grained ? Math.round(middle.dot(SCATTER)) * 0.24 + 0.12 : 0.45);
    shape.translate(middle.x, middle.y, middle.z);
    if (!separate) projectUv(shape);
    this.collect(material, shape);
  }

  /** Adds a shape in scene axes, with heights from this batch's base. */
  add(material: MaterialName, shape: THREE.BufferGeometry) {
    const g = split(shape);
    projectUv(g);
    this.collect(material, g);
  }

  private collect(material: MaterialName, g: THREE.BufferGeometry) {
    g.translate(0, this.base, 0);
    const list = this.parts.get(material);
    if (list) list.push(g);
    else this.parts.set(material, [g]);
  }

  /** Adds a four-cornered face. Corners are [x, height, y]. */
  quad(material: MaterialName, ...c: [Corner, Corner, Corner, Corner]) {
    const g = new THREE.BufferGeometry();
    const points = [c[0], c[1], c[2], c[0], c[2], c[3]].flat();
    g.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
    g.computeVertexNormals();
    this.add(material, g);
  }

  /** Needs the models only if some were added. */
  build(materials: Materials, models?: Models): THREE.Group {
    const group = new THREE.Group();
    for (const [name, list] of this.parts) {
      const mesh = new THREE.Mesh(mergeGeometries(list), materials[name]);
      const seeThrough = materials[name].transparent;
      mesh.castShadow = !seeThrough;
      mesh.receiveShadow = true;
      mesh.name = name;
      group.add(mesh);
    }
    for (const [name, spots] of this.copies)
      for (const { geometry, material } of models![name]) {
        const mesh = new THREE.InstancedMesh(geometry, material, spots.length);
        spots.forEach((spot, i) => mesh.setMatrixAt(i, spot));
        mesh.castShadow = mesh.receiveShadow = true;
        mesh.name = name;
        group.add(mesh);
      }
    return group;
  }
}

export type Corner = [number, number, number];

const SCATTER = new THREE.Vector3(37, 11, 23);

/** Loose triangles with only positions and normals. */
function split(shape: THREE.BufferGeometry) {
  const g = shape.index ? shape.toNonIndexed() : shape;
  for (const name of Object.keys(g.attributes))
    if (name !== "position" && name !== "normal") g.deleteAttribute(name);
  return g;
}

/** A box with its edges cut back. Shading runs smoothly over each cut, so it reads as round. */
function easedBox(size: THREE.Vector3, cut: number) {
  const half = size.clone().multiplyScalar(0.5);
  const position: number[] = [];
  const normal: number[] = [];
  /** The corner of the box at these signs, on the face across the given axis. */
  const corner = (signs: number[], axis: number) => {
    for (let k = 0; k < 3; k++) {
      position.push(signs[k]! * (half.getComponent(k) - (k === axis ? 0 : cut)));
      normal.push(k === axis ? signs[k]! : 0);
    }
  };
  const triangle = (...c: [number[], number][]) => {
    const [a, b, d] = c.map(
      ([signs, axis]) =>
        new THREE.Vector3(...signs.map((s, k) => s * (half.getComponent(k) - (k === axis ? 0 : cut)))),
    ) as [THREE.Vector3, THREE.Vector3, THREE.Vector3];
    const outward = b.clone().sub(a).cross(d.clone().sub(a)).dot(a.clone().add(b).add(d)) > 0;
    for (const [signs, axis] of outward ? c : c.toReversed()) corner(signs, axis);
  };
  for (let axis = 0; axis < 3; axis++) {
    const u = (axis + 1) % 3;
    const v = (axis + 2) % 3;
    const at = (a: number, b: number, c: number) => {
      const signs = [0, 0, 0];
      signs[axis] = a;
      signs[u] = b;
      signs[v] = c;
      return signs;
    };
    for (const a of [-1, 1]) {
      triangle([at(a, -1, -1), axis], [at(a, 1, -1), axis], [at(a, 1, 1), axis]);
      triangle([at(a, -1, -1), axis], [at(a, 1, 1), axis], [at(a, -1, 1), axis]);
      for (const b of [-1, 1]) {
        triangle([at(a, b, -1), axis], [at(a, b, 1), axis], [at(a, b, 1), u]);
        triangle([at(a, b, -1), axis], [at(a, b, 1), u], [at(a, b, -1), u]);
      }
    }
  }
  for (const x of [-1, 1])
    for (const y of [-1, 1])
      for (const z of [-1, 1]) triangle([[x, y, z], 0], [[x, y, z], 1], [[x, y, z], 2]);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(normal, 3));
  return g;
}

/** A box with round edges and a crown on its broad sides. */
function stuffed(size: THREE.Vector3) {
  const box = new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  box.deleteAttribute("normal");
  box.deleteAttribute("uv");
  const g = mergeVertices(box);
  const half = size.clone().multiplyScalar(0.5);
  const radius = Math.min(half.x, half.y, half.z) * 0.6;
  const core = half.clone().subScalar(radius);
  const thin = [half.x, half.y, half.z].indexOf(Math.min(half.x, half.y, half.z));
  const p = g.getAttribute("position");
  const at = new THREE.Vector3();
  const inner = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    at.fromBufferAttribute(p, i).multiplyScalar(2);
    // Crowds the grid towards the edges, where the surface turns.
    for (let k = 0; k < 3; k++) at.setComponent(k, Math.sin((at.getComponent(k) * Math.PI) / 2));
    const crown = [0, 1, 2].reduce((c, k) => (k === thin ? c : c * (1 - at.getComponent(k) ** 2)), 1);
    at.multiply(half);
    inner.copy(at).clamp(core.clone().negate(), core);
    at.sub(inner).setLength(radius).add(inner);
    at.setComponent(thin, at.getComponent(thin) * (1 + 0.16 * crown));
    p.setXYZ(i, at.x, at.y, at.z);
  }
  g.computeVertexNormals();
  return g;
}

/**
 * One texture repeat per metre, projected along each triangle's main direction. With a box, the
 * pattern is moved by the shift given, and v runs along the longest side if grained and u if not.
 */
function projectUv(g: THREE.BufferGeometry, b?: Box, grained = false, shift = 0) {
  const p = g.getAttribute("position");
  const uv = new Float32Array(p.count * 2);
  const [i0, i1, i2] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const long = b && [b.w, b.h, b.d].indexOf(Math.max(b.w, b.h, b.d));
  for (let i = 0; i < p.count; i += 3) {
    i0.fromBufferAttribute(p, i);
    i1.fromBufferAttribute(p, i + 1).sub(i0);
    i2.fromBufferAttribute(p, i + 2).sub(i0);
    const [nx, ny, nz] = i1.cross(i2).toArray().map(Math.abs) as [number, number, number];
    const across = ny >= nx && ny >= nz ? 1 : nx > nz ? 0 : 2;
    let u = across === 0 ? 2 : 0;
    let v = across === 1 ? 2 : 1;
    if (long === (grained ? u : v)) [u, v] = [v, u];
    for (let k = i; k < i + 3; k++) {
      uv[k * 2] = p.getComponent(k, u) + shift;
      uv[k * 2 + 1] = p.getComponent(k, v) + shift;
    }
  }
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
}
