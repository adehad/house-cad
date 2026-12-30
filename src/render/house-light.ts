import * as THREE from "three/webgpu";
import {
  If,
  Fn,
  array,
  cameraPosition,
  faceDirection,
  float,
  getShIrradianceAt,
  luminance,
  materialColor,
  mix,
  normalWorld,
  normalWorldGeometry,
  pmremTexture,
  positionWorld,
  roughness,
  texture3D,
  uniform,
  vec3,
  vec4,
} from "three/tsl";
import type { LightProbeGrid } from "three/addons/lighting/LightProbeGrid.js";
import { ATLAS_PADDING } from "three/addons/tsl/lighting/LightProbeGridNode.js";
import { openPoint } from "./open-space.ts";

// The typings of TSL chains cannot follow values that are built up inside a shader function.
// oxlint-disable-next-line typescript/no-explicit-any
type Shade = any;

/** The nine light coefficients of a probe grid at a point, read once for any number of directions. */
function readProbes(grid: LightProbeGrid, point: Shade): Shade {
  const { min, max } = grid.boundingBox;
  const n = grid.resolution;
  const half = vec3(0.5 / n.x, 0.5 / n.y, 0.5 / n.z);
  const at: Shade = point
    .sub(vec3(min))
    .div(vec3(max.clone().sub(min)))
    .clamp(half, half.oneMinus());
  const slices = n.z + 2 * ATLAS_PADDING;
  const depth = at.z.mul(n.z).add(ATLAS_PADDING);
  const s: Shade[] = Array.from({ length: 7 }, (_, i) =>
    (texture3D(grid.texture!) as Shade)
      .sample(vec3(at.xy, depth.add(slices * i).div(slices * 7)))
      .level(0)
      .toVar(),
  );
  const coefficients: Shade = array([
    s[0].xyz,
    vec3(s[0].w, s[1].xy),
    vec3(s[1].zw, s[2].x),
    s[2].yzw,
    s[3].xyz,
    vec3(s[3].w, s[4].xy),
    vec3(s[4].zw, s[5].x),
    s[5].yzw,
    s[6].xyz,
  ] as Shade);
  return coefficients.toVar();
}

const received = (coefficients: Shade, direction: Shade): Shade =>
  (getShIrradianceAt(direction, coefficients) as Shade).max(vec3(0));

/**
 * All light that does not come straight from the sun or a lamp. Inside the probe grid it is the
 * baked light of the sky, the sun and the lamps after bouncing. Beyond it, it is the open sky.
 */
export class HouseLight extends THREE.Light {
  /** 0 by day and 1 at night, when eyes are left to find a dark house dark. */
  readonly night = uniform(0);
  /** Where the viewer's eye is. */
  readonly eye = uniform(new THREE.Vector3());
  readonly exposure: Shade;

  constructor(
    readonly grid: LightProbeGrid,
    readonly sky: THREE.Texture,
  ) {
    super();
    // Eyes adapt to the brightness and the colour of the light around them, but not all the way,
    // so a dim room still looks dimmer and lamplight still looks warm.
    this.exposure = Fn(() => {
      const around: Shade = readProbes(grid, this.eye).element(0).mul(0.282095).toVar();
      const bright: Shade = luminance(around)
        .max(mix(DARKEST, DARKEST_AT_NIGHT, this.night))
        .toVar();
      const tint: Shade = around
        .div(luminance(around).max(1e-6))
        .max(vec3(0.1))
        .pow(vec3(-WHITENING))
        .toVar();
      return tint.div(luminance(tint)).mul(bright.pow(-ADAPTATION)).mul(KEY);
    })().toVertexStage();
  }

  /** The picture as an adapted eye sees it, with a bright window held back so its screen stays visible. */
  view(picture: Shade): Shade {
    const seen: Shade = picture.rgb.mul(this.exposure).toVar();
    const bright: Shade = luminance(seen).max(1e-6).toVar();
    const over = bright.sub(SHOULDER).max(0);
    const held = bright.min(SHOULDER).add(over.mul(HEADROOM).div(over.add(HEADROOM)));
    return vec4(seen.mul(held.div(bright)), 1);
  }

  /** Keeps flat signs, such as the heat colours, at the same brightness however the eye adapts. */
  steady(root: THREE.Object3D) {
    root.traverse((o) => {
      const material: Shade = (o as THREE.Mesh).material;
      if (material) material.colorNode = (materialColor as Shade).mul(SIGNS).div(this.exposure);
    });
  }
}

/** Share of a change in light that the eye makes up for. */
const ADAPTATION = 0.9;
/** Share of a colour cast that the eye makes up for. */
const WHITENING = 0.65;
/** Average brightness below which the eye adapts no further. */
const DARKEST = 0.00004;
const DARKEST_AT_NIGHT = 0.0016;
const KEY = 1.05;
const SIGNS = 0.8;
/** Brightness above which light is squeezed, and the room left above that for the brightest light. */
const SHOULDER = 0.7;
const HEADROOM = 0.9;

class HouseLightNode extends THREE.AnalyticLightNode<HouseLight> {
  static get type() {
    return "HouseLightNode";
  }

  setup(builder: THREE.NodeBuilder): undefined {
    const { grid, sky } = this.light!;
    const { min, max } = grid.boundingBox;
    const step = max.clone().sub(min).divide(grid.resolution);
    const mirror: Shade = positionWorld.sub(cameraPosition).normalize().reflect(normalWorld);
    const irradiance: Shade = vec3(0).toVar();
    const radiance: Shade = vec3(0).toVar();
    const point = openPoint(
      (normalWorldGeometry as Shade).mul(faceDirection),
      Math.max(step.x, step.y, step.z),
    );
    const inside: Shade = point
      .greaterThanEqual(vec3(min))
      .all()
      .and(point.lessThanEqual(vec3(max)).all());
    (If as Shade)(inside, () => {
      const probes = readProbes(grid, point);
      irradiance.assign(received(probes, normalWorld));
      radiance.assign(received(probes, mirror).div(Math.PI));
    }).Else(() => {
      irradiance.assign((pmremTexture(sky, normalWorld, float(1)) as Shade).mul(Math.PI));
      radiance.assign(pmremTexture(sky, mirror, roughness) as Shade);
    });
    const context = (builder as Shade).context;
    context.irradiance.addAssign(irradiance);
    context.radiance.addAssign(radiance);
    return undefined;
  }
}
HouseLight.registerNode(HouseLightNode as Shade);
