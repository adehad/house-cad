import * as THREE from "three/webgpu";
import {
  Fn,
  If,
  float,
  int,
  ivec2,
  luminance,
  screenCoordinate,
  texture,
  texture3D,
  vec3,
  vec4,
} from "three/tsl";
import type { LightProbeGrid } from "three/addons/lighting/LightProbeGrid.js";
import { ATLAS_PADDING } from "three/addons/tsl/lighting/LightProbeGridNode.js";
import {
  LightProbeGridVoxelBaker,
  type LightProbeGridVoxelBakerOptions,
} from "three/addons/lighting/LightProbeGridVoxelBaker.js";

/** Most a probe may outshine the brightest of its neighbours. */
const PEAK = 1.15;
/** How much of each open neighbour is mixed into a probe, to settle the grain of the traced rays. */
const BLEND = 0.12;
/** Rounds in which light spreads into probes inside walls, as many as three does. Even, so that the result ends where it began. */
const SPREAD = 12;
/** Texels that hold the light of a probe. */
const TEXELS = 7;

/** Parts of three's baker that it keeps to itself. package.json pins the version they come from. */
type Inside = {
  _shA: THREE.RenderTarget;
  _shB: THREE.RenderTarget;
  _pass: number;
  _dilateMaterial: THREE.NodeMaterial;
  _dilateTexNode: { value: THREE.Texture };
  _emissive: Uint16Array;
  _emissiveTexture: THREE.Data3DTexture;
  _uniforms: { hasEmissive: { value: number }; vDims: { value: THREE.Vector3 } };
  _ensureEmissiveTexture(): void;
};
// oxlint-disable-next-line typescript/no-explicit-any
type Shade = any;

/**
 * three's voxel baker, with calmer light in dim rooms. There the odd ray that finds a distant gap
 * to the sky counts for far more than it should, and leaves a glaring spot. Each probe is held to
 * the level of the neighbours it can see, and mixed with them a little.
 */
export class ProbeBaker extends LightProbeGridVoxelBaker {
  private readonly source: Shade;
  private readonly calm = new THREE.NodeMaterial();
  private readonly tile = new THREE.NodeMaterial();
  private readonly quad = new THREE.QuadMesh(this.calm);

  constructor(grid: LightProbeGrid, options: LightProbeGridVoxelBakerOptions) {
    super(grid, options);
    const { x: nx, y: ny, z: nz } = grid.resolution;
    const source: Shade = texture(this.inside._shA.texture);
    const cells = this.inside._uniforms.vDims.value;
    const pace = [grid.width / nx, grid.height / ny, grid.depth / nz].map((v) => v / this.voxelSize);
    this.source = source;
    this.calm.depthTest = this.calm.depthWrite = this.tile.depthTest = this.tile.depthWrite = false;
    // Puts each slice of the grid in one piece, so it can be copied whole.
    this.tile.outputNode = Fn(() => {
      const row: Shade = int(screenCoordinate.y).toVar();
      return source.load(ivec2(int(screenCoordinate.x), row.mod(ny).mul(nz).add(row.div(ny))));
    })();
    this.calm.outputNode = Fn(() => {
      const at: Shade = ivec2(int(screenCoordinate.x), int(screenCoordinate.y)).toVar();
      const own: Shade = source.load(at).toVar();
      const x: Shade = at.x.mod(nx).toVar();
      const y: Shade = at.y.div(nz).toVar();
      const z: Shade = at.y.mod(nz).toVar();
      const most: Shade = float(0).toVar();
      const found: Shade = float(0).toVar();
      const blend: Shade = vec4(0).toVar();
      // The voxel grid starts one voxel before the probe grid.
      const here: Shade = vec3(x, y, z)
        .add(0.5)
        .mul(vec3(pace[0]!, pace[1]!, pace[2]!))
        .add(1)
        .toVar();
      for (const [dx, dy, dz] of [
        [1, 0, 0],
        [-1, 0, 0],
        [0, 1, 0],
        [0, -1, 0],
        [0, 0, 1],
        [0, 0, -1],
      ] as const) {
        const [px, py, pz] = [x.add(dx), y.add(dy), z.add(dz)];
        const row = py.mul(nz).add(pz);
        const real = px
          .greaterThanEqual(0)
          .and(px.lessThan(nx))
          .and(py.greaterThanEqual(0))
          .and(py.lessThan(ny))
          .and(pz.greaterThanEqual(0))
          .and(pz.lessThan(nz));
        (If as Shade)(real, () => {
          const way = vec3(dx * pace[0]!, dy * pace[1]!, dz * pace[2]!);
          const walls = [0.2, 0.4, 0.6, 0.8, 1].map(
            (t) =>
              (texture3D(this.voxelTexture) as Shade).sample(here.add(way.mul(t)).div(vec3(cells))).level(0)
                .a,
          );
          const blocked = walls.reduce((sum, a) => sum.add(a));
          (If as Shade)(blocked.lessThan(0.5), () => {
            blend.addAssign(source.load(ivec2(at.x.sub(x).add(px), row)));
            most.assign(most.max(luminance(source.load(ivec2(px, row)).xyz)));
            found.addAssign(1);
          });
        });
      }
      const bright = luminance(source.load(ivec2(x, at.y)).xyz);
      const share: Shade = most.mul(PEAK).div(bright.max(1e-7)).min(1);
      const limited: Shade = found.greaterThan(0.5).select(
        own
          .mul(share)
          .mul(float(1).sub(found.mul(BLEND)))
          .add(blend.mul(BLEND)),
        own,
      );
      // The last value of the last column marks the probe as traced, so it keeps its value.
      return at.x.greaterThanEqual(6 * nx).select(vec4(limited.xyz, own.w), limited);
    })();
  }

  private get inside() {
    return this as unknown as Inside;
  }

  /** The light at every probe as half floats, one column for each four coefficients. */
  async pixels(renderer: THREE.WebGPURenderer) {
    const { _shA: from } = this.inside;
    const { width, height } = from;
    const data = (await renderer.readRenderTargetPixelsAsync(from, 0, 0, width, height)) as Uint16Array;
    return { data, width };
  }

  /** Starts from the light already in the grid, so a small change does not flicker through darkness. */
  carryOn() {
    this.inside._pass = 1;
  }

  /** Sets how much light each voxel gives off, by its place in `voxels`. */
  glow(light: Map<number, THREE.Color>) {
    const { inside } = this;
    inside._ensureEmissiveTexture();
    inside._emissive.fill(0);
    for (const [i, c] of light)
      inside._emissive.set(
        [c.r, c.g, c.b].map((v) => THREE.DataUtils.toHalfFloat(v)),
        i,
      );
    inside._emissiveTexture.needsUpdate = true;
    inside._uniforms.hasEmissive.value = 1;
  }

  /** three calls this at the end of every pass, before the light reaches the grid. */
  _dilateAndPack(renderer: THREE.WebGPURenderer) {
    const { _shA: a, _shB: b } = this.inside;
    for (const [from, to] of [
      [a, b],
      [b, a],
    ] as const) {
      this.source.value = from.texture;
      to.viewport.set(0, 0, to.width, to.height);
      renderer.setRenderTarget(to);
      this.quad.render(renderer);
    }
    if ("gl" in renderer.backend) {
      const base = LightProbeGridVoxelBaker.prototype as unknown as {
        _dilateAndPack(renderer: THREE.WebGPURenderer): void;
      };
      return base._dilateAndPack.call(this, renderer);
    }
    this.quad.material = this.inside._dilateMaterial;
    for (let i = 0; i < SPREAD; i++) {
      const [from, to] = i % 2 ? [b, a] : [a, b];
      this.inside._dilateTexNode.value = from.texture;
      renderer.setRenderTarget(to);
      this.quad.render(renderer);
    }
    this.quad.material = this.tile;
    this.source.value = a.texture;
    renderer.setRenderTarget(b);
    this.quad.render(renderer);
    this.quad.material = this.calm;
    this.copySlices(renderer, b.texture);
  }

  /** three draws each slice in a job of its own. Hundreds of those hold the page up for most of a second. */
  private copySlices(renderer: THREE.WebGPURenderer, tiles: THREE.Texture) {
    const { x: nx, y: ny, z: nz } = this.grid.resolution;
    const { device, get } = renderer.backend as unknown as {
      device: GPUDevice;
      get(t: THREE.Texture): { texture: GPUTexture };
    };
    renderer.initTexture(this.grid.texture!);
    const from = get.call(renderer.backend, tiles).texture;
    const to = get.call(renderer.backend, this.grid.texture!).texture;
    const encoder = device.createCommandEncoder();
    for (let t = 0; t < TEXELS; t++)
      for (let slice = -ATLAS_PADDING; slice < nz + ATLAS_PADDING; slice++) {
        const z = Math.min(nz - 1, Math.max(0, slice));
        encoder.copyTextureToTexture(
          { texture: from, origin: [t * nx, z * ny, 0] },
          { texture: to, origin: [0, 0, t * (nz + 2 * ATLAS_PADDING) + ATLAS_PADDING + slice] },
          [nx, ny, 1],
        );
      }
    device.queue.submit([encoder.finish()]);
  }

  override dispose() {
    super.dispose();
    this.calm.dispose();
    this.tile.dispose();
  }
}
