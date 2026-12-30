import * as THREE from "three/webgpu";
import { FOOT_LIGHTS } from "../fittings.ts";
import { FLATS } from "../plan.ts";

const REACH = 0.75;
/** Brightness of the middle of a pool, against the lamps in the rooms. */
const GLOW = 0.0025;

/** Soft pools of light on the floor under the foot lights. They only show once it is dark. */
export class FootLightView {
  readonly flats: readonly [THREE.Group, THREE.Group];
  private readonly pool: THREE.MeshBasicMaterial;

  constructor() {
    this.pool = new THREE.MeshBasicMaterial({
      map: glow(),
      color: new THREE.Color("#ffb765").multiplyScalar(GLOW),
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    // The bright edge sits on the wall line and the pool spreads into the room.
    const shape = new THREE.PlaneGeometry(2 * REACH, REACH).translate(0, REACH / 2, 0).rotateX(-Math.PI / 2);
    const flat = (level: 0 | 1) => {
      const lights = FOOT_LIGHTS[level]!;
      const pools = new THREE.InstancedMesh(shape, this.pool, lights.length);
      lights.forEach((l, i) => {
        const [dx, dy] = l.faces;
        const turn = new THREE.Matrix4().makeRotationY(Math.atan2(-dx, -dy));
        pools.setMatrixAt(i, turn.setPosition(l.x + dx * 0.075, FLATS[level] + 0.04, l.y + dy * 0.075));
      });
      pools.frustumCulled = false;
      return new THREE.Group().add(pools);
    };
    this.flats = [flat(0), flat(1)];
  }

  /** Sets the brightness, where 0 is day and 1 is a dark house. */
  dim(level: number) {
    this.pool.opacity = level;
    for (const f of this.flats) f.visible = level > 0.02;
  }
}

function glow() {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 128;
  const c = canvas.getContext("2d")!;
  const g = c.createRadialGradient(128, 128, 4, 128, 128, 126);
  g.addColorStop(0, "#fff");
  g.addColorStop(0.35, "#777");
  g.addColorStop(0.7, "#222");
  g.addColorStop(1, "#000");
  c.fillStyle = g;
  c.fillRect(0, 0, 256, 128);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return map;
}
