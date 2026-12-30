import * as THREE from "three/webgpu";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import basin from "../models/basin.glb" with { type: "file" };
import car from "../models/car.glb" with { type: "file" };
import motorbike from "../models/motorbike.glb" with { type: "file" };
import palm from "../models/palm.glb" with { type: "file" };
import plant from "../models/plant.glb" with { type: "file" };
import teaSet from "../models/tea-set.glb" with { type: "file" };
import toilet from "../models/toilet.glb" with { type: "file" };
import tree from "../models/tree.glb" with { type: "file" };

const FILES = { basin, car, motorbike, palm, plant, teaSet, toilet, tree };

export type ModelName = keyof typeof FILES;
/** How much brighter leaves are than their pictures. */
const LEAF_GLOW = 1.8;

type Part = { geometry: THREE.BufferGeometry; material: THREE.MeshStandardMaterial };
export type Models = Record<ModelName, Part[]>;

export async function loadModels(): Promise<Models> {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const load = async ([name, file]: [string, string]) => {
    const { scene } = await loader.loadAsync(new URL(file, document.baseURI).href);
    const parts: Part[] = [];
    scene.traverse((o) => {
      if (o instanceof THREE.Mesh) parts.push({ geometry: o.geometry, material: plainer(o.material) });
    });
    return [name, parts] as const;
  };
  return Object.fromEntries(await Promise.all(Object.entries(FILES).map(load))) as Models;
}

/** The parts of a loaded finish that this house draws with, so all models share the same few shaders. */
function plainer(from: THREE.MeshStandardMaterial) {
  const material = new THREE.MeshStandardMaterial({
    color: from.color,
    map: from.map,
    normalMap: from.normalMap,
    roughness: from.roughness,
    metalness: from.metalness,
    alphaTest: from.alphaTest,
    side: from.side,
  });
  if (material.map) material.map.anisotropy = 8;
  // Leaves pass light through to their shaded side, which this finish cannot do.
  if (material.alphaTest > 0) material.color.multiplyScalar(LEAF_GLOW);
  return material;
}
