import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { Box } from "../walls.ts";
import type { MaterialName, Materials } from "./materials.ts";

/** Collects shapes and merges them into one mesh per material. Plan y becomes scene z. */
export class Batch {
  private parts = new Map<MaterialName, THREE.BufferGeometry[]>();

  constructor(private readonly base = 0) {}

  box(material: MaterialName, b: Box) {
    if (b.w <= 0 || b.d <= 0 || b.h <= 0) return;
    const g = new THREE.BoxGeometry(b.w, b.h, b.d);
    g.translate(b.x + b.w / 2, b.z + b.h / 2, b.y + b.d / 2);
    this.add(material, g);
  }

  /** Adds a shape in scene axes, with heights from this batch's base. */
  add(material: MaterialName, shape: THREE.BufferGeometry) {
    const g = shape.index ? shape.toNonIndexed() : shape;
    for (const name of Object.keys(g.attributes))
      if (name !== "position" && name !== "normal") g.deleteAttribute(name);
    g.translate(0, this.base, 0);
    projectUv(g);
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

  build(materials: Materials): THREE.Group {
    const group = new THREE.Group();
    for (const [name, list] of this.parts) {
      const mesh = new THREE.Mesh(mergeGeometries(list), materials[name]);
      const seeThrough = materials[name].transparent;
      mesh.castShadow = !seeThrough;
      mesh.receiveShadow = true;
      mesh.name = name;
      group.add(mesh);
    }
    return group;
  }
}

export type Corner = [number, number, number];

/** One texture repeat per metre, projected along each face's main direction. */
function projectUv(g: THREE.BufferGeometry) {
  const p = g.getAttribute("position");
  const n = g.getAttribute("normal");
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const nx = Math.abs(n.getX(i));
    const ny = Math.abs(n.getY(i));
    const nz = Math.abs(n.getZ(i));
    const flat = ny >= nx && ny >= nz;
    uv[i * 2] = !flat && nx > nz ? p.getZ(i) : p.getX(i);
    uv[i * 2 + 1] = flat ? p.getZ(i) : p.getY(i);
  }
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
}
