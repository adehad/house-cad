import {
  builtinAOContext,
  mrt,
  normalView,
  packNormalToRGB,
  pass,
  sample,
  screenUV,
  unpackRGBToNormal,
} from "three/tsl";
import * as THREE from "three/webgpu";
import { SkyMesh } from "three/addons/objects/SkyMesh.js";
import { ssao } from "three/addons/tsl/display/SSAONode.js";
import { DEPTH, FLATS, OPPOSITE, ROOF, WIDTH, plotPitch, roomAt, type Side } from "../plan.ts";
import { TURNING_RADIUS, turningCircles } from "../audit.ts";
import { LEVELS, type LevelId } from "../nav.ts";
import type { Sun } from "../sun.ts";
import type { Blinds } from "../blinds.ts";
import { Batch } from "./batch.ts";
import { LIGHTS, PASSAGES } from "../fittings.ts";
import { BlindView } from "./blinds.ts";
import { FootLightView } from "./foot-lights.ts";
import { FanView } from "./fans.ts";
import { furnishFlat, lampAt } from "./furnish.ts";
import { HeatView } from "./heat.ts";
import { createMaterials, type MaterialName } from "./materials.ts";
import { buildFlat, buildGround, buildGroundStairs, buildRoof } from "./shell.ts";
import { buildLandscape, buildPlot } from "./site.ts";

/** Finishes seen outdoors, which catch the full light of the sky. */
const OUTDOOR = new Set<MaterialName>([
  "earth",
  "plaster",
  "sand",
  "road",
  "rock",
  "frond",
  "bark",
  "stone",
  "tank",
]);
const LAMP_LIGHTS = 8;
const CENTRE = new THREE.Vector3(WIDTH / 2, 0, DEPTH / 2);

export type RoadSide = Extract<Side, "C" | "D">;

export class HouseScene {
  readonly scene = new THREE.Scene();
  readonly renderer: THREE.WebGPURenderer;
  readonly heat = new HeatView();
  private readonly materials = createMaterials();
  readonly fans = new FanView(this.materials);
  private readonly blinds = new BlindView(this.materials);
  private readonly footLights = new FootLightView();
  private readonly levels: Record<LevelId, THREE.Group>;
  private readonly circles = new THREE.Group();
  private readonly sky = new SkyMesh();
  private readonly skyScene = new THREE.Scene();
  private readonly sunLight = new THREE.DirectionalLight("#fff", 4);
  private readonly fill = new THREE.HemisphereLight("#dfeaf2", "#b08a5e", 0.6);
  private readonly lamps: THREE.PointLight[] = [];
  private readonly pmrem: THREE.PMREMGenerator;
  private environment: THREE.RenderTarget | undefined;
  private plot = new THREE.Group();
  private neighbours = new THREE.Group();
  private neighboursShown = true;
  private night = 0;
  private late = false;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly pipeline: THREE.RenderPipeline;
  private readonly view: ReturnType<typeof pass>;

  /** Resolves once the graphics device is ready. */
  static async create(canvas: HTMLCanvasElement, camera: THREE.PerspectiveCamera): Promise<HouseScene> {
    const renderer = new THREE.WebGPURenderer({ canvas, antialias: false });
    await renderer.init();
    return new HouseScene(renderer, camera);
  }

  private constructor(renderer: THREE.WebGPURenderer, camera: THREE.PerspectiveCamera) {
    this.renderer = renderer;
    this.camera = camera;
    renderer.shadowMap.enabled = true;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.pmrem = new THREE.PMREMGenerator(this.renderer);
    this.levels = {
      ground: this.group((b) => {
        buildGround(b);
        buildGroundStairs(b);
      }, 0),
      flat1: this.flat(FLATS[0]),
      flat2: this.flat(FLATS[1]),
      roof: this.group(buildRoof, ROOF),
    };
    for (const [i, level] of [this.levels.flat1, this.levels.flat2].entries())
      for (const extra of [this.heat, this.fans, this.blinds, this.footLights]) level.add(extra.flats[i]!);
    this.scene.add(...Object.values(this.levels), this.fill, this.sunLight, this.sunLight.target);
    this.addCircles();

    this.sky.scale.setScalar(4000);
    this.sky.rayleigh.value = 1.6;
    this.sky.mieCoefficient.value = 0.006;
    this.sky.mieDirectionalG.value = 0.78;
    this.sky.cloudCoverage.value = 0.18;
    this.scene.add(this.sky);
    this.scene.fog = new THREE.Fog("#e6d3b4", 120, 900);

    const s = this.sunLight.shadow;
    s.mapSize.setScalar(4096);
    s.camera.left = s.camera.bottom = -32;
    s.camera.right = s.camera.top = 32;
    s.camera.near = 1;
    s.camera.far = 160;
    s.bias = -0.0004;
    s.normalBias = 0.03;
    s.autoUpdate = false;
    this.sunLight.castShadow = true;

    for (let i = 0; i < LAMP_LIGHTS; i++) {
      const light = new THREE.PointLight("#ffc37a", 0, 9, 1.6);
      this.lamps.push(light);
      this.scene.add(light);
    }

    const before = pass(this.scene, camera, { type: THREE.UnsignedByteType });
    before.transparent = false;
    before.setMRT(mrt({ output: packNormalToRGB(normalView) }));
    const normals = sample((uv) => unpackRGBToNormal(before.getTextureNode().sample(uv)));
    const corners = ssao(before.getTextureNode("depth"), normals, camera);
    corners.radius.value = 0.9;
    corners.intensity.value = 2;
    this.view = pass(this.scene, camera, { samples: 4 });
    this.view.contextNode = builtinAOContext(corners.getTextureNode().sample(screenUV).r);
    this.pipeline = new THREE.RenderPipeline(renderer);
    this.pipeline.outputNode = this.view;
  }

  resize(width: number, height: number, ratio: number) {
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(width, height, false);
  }

  /** Drops the corner shading, the costliest step of a frame. */
  simplify() {
    this.view.contextNode = null;
    this.view.needsUpdate = true;
    this.pipeline.needsUpdate = true;
  }

  private group(fill: (b: Batch) => void, base: number): THREE.Group {
    const b = new Batch(base);
    fill(b);
    return b.build(this.materials);
  }

  private flat(base: number): THREE.Group {
    const both = new THREE.Group();
    both.add(this.group(buildFlat, base), this.group(furnishFlat, base));
    return both;
  }

  private addCircles() {
    const ring = new THREE.RingGeometry(TURNING_RADIUS - 0.05, TURNING_RADIUS, 48).rotateX(-Math.PI / 2);
    const disc = new THREE.CircleGeometry(TURNING_RADIUS - 0.05, 48).rotateX(-Math.PI / 2);
    const line = new THREE.MeshBasicMaterial({ color: "#0f8f7f" });
    const fill = new THREE.MeshBasicMaterial({
      color: "#19b7a2",
      transparent: true,
      opacity: 0.35,
      depthWrite: false,
    });
    for (const z of FLATS)
      for (const t of turningCircles()) {
        const mark = new THREE.Group();
        mark.add(new THREE.Mesh(ring, line), new THREE.Mesh(disc, fill));
        mark.position.set(t.x, z + 0.025, t.y);
        this.circles.add(mark);
      }
    this.circles.visible = false;
    this.scene.add(this.circles);
  }

  /** Rebuilds the plot, the street and both neighbours for a road on the given side. */
  setRoad(road: RoadSide) {
    dispose(this.plot);
    this.scene.remove(this.plot, this.neighbours);
    this.plot = this.group((b) => {
      buildPlot(b, road);
      buildLandscape(b, road);
    }, 0);
    const turnedPlot = this.group((b) => buildPlot(b, OPPOSITE[road]), 0);
    this.neighbours = new THREE.Group();
    for (const k of [-1, 1]) {
      const house = new THREE.Group();
      const { ground, flat1, flat2, roof } = this.levels;
      for (const part of [ground, flat1.children[0]!, flat2.children[0]!, roof, turnedPlot]) {
        const copy = part.clone();
        copy.visible = true;
        house.add(copy);
      }
      house.rotation.y = Math.PI;
      const pitch = k * plotPitch(road);
      house.position.set(WIDTH + (road === "D" ? pitch : 0), 0, DEPTH + (road === "C" ? pitch : 0));
      this.neighbours.add(house);
    }
    this.neighbours.visible = this.neighboursShown;
    this.scene.add(this.plot, this.neighbours);
    this.sunLight.shadow.needsUpdate = true;
  }

  showNeighbours(shown: boolean) {
    this.neighboursShown = shown;
    this.neighbours.visible = shown;
    this.sunLight.shadow.needsUpdate = true;
  }

  showCircles(shown: boolean) {
    this.circles.visible = shown;
  }

  /** Hides every level above the given one. */
  showUpTo(level: LevelId) {
    const top = LEVELS.findIndex((l) => l.id === level);
    LEVELS.forEach((l, i) => (this.levels[l.id].visible = i <= top));
    this.sunLight.shadow.needsUpdate = true;
  }

  setBlinds(state: Blinds) {
    this.blinds.set(state);
    this.sunLight.shadow.needsUpdate = true;
  }

  /** late is when the household sleeps and passages keep only their foot lights. */
  setSun(sun: Sun, late: boolean) {
    this.late = late;
    const elevation = THREE.MathUtils.degToRad(sun.elevation);
    const azimuth = THREE.MathUtils.degToRad(sun.azimuth);
    const direction = new THREE.Vector3(
      Math.sin(azimuth) * Math.cos(elevation),
      Math.sin(elevation),
      -Math.cos(azimuth) * Math.cos(elevation),
    );
    const day = THREE.MathUtils.smoothstep(sun.elevation, -14, 10);
    const direct = THREE.MathUtils.smoothstep(sun.elevation, -1, 14);
    this.night = 1 - day;
    this.sky.sunPosition.value.copy(direction);

    // After dark the same light becomes a moon, high in the south-east.
    const moon = sun.elevation < -1;
    if (moon) direction.set(0.45, 0.75, 0.5).normalize();
    this.sunLight.position.copy(CENTRE).addScaledVector(direction, 80);
    this.sunLight.target.position.copy(CENTRE);
    this.sunLight.intensity = moon ? 0.55 * THREE.MathUtils.smoothstep(-sun.elevation, 1, 8) : 3.6 * direct;
    this.sunLight.color
      .set("#ff9a55")
      .lerp(new THREE.Color("#fff3df"), THREE.MathUtils.smoothstep(sun.elevation, 2, 35));
    if (moon) this.sunLight.color.set("#9db8ff");
    this.fill.color.set("#7f95c8").lerp(new THREE.Color("#dfeaf2"), day);
    this.scene.fog!.color.set("#12151f").lerp(new THREE.Color("#e9d8bd"), day);

    this.sky.showSunDisc.value = 0;
    this.environment?.dispose();
    this.skyScene.add(this.sky);
    this.sky.position.set(0, 0, 0);
    this.environment = this.pmrem.fromScene(this.skyScene, 0, 0.1, 10000);
    this.scene.add(this.sky);
    this.sky.showSunDisc.value = 1;
    for (const [name, m] of Object.entries(this.materials)) {
      m.envMap = this.environment.texture;
      m.envMapIntensity = (OUTDOOR.has(name as MaterialName) ? 0.34 : 0.2) * (0.25 + 0.75 * day);
    }
    this.materials.glow.emissiveIntensity = 0.6 + 2.6 * this.night;
    this.materials.passageGlow.emissiveIntensity = late ? 0 : 0.6 + 2.6 * this.night;
    this.footLights.dim(this.night * (late ? 0.9 : 0.55));
    this.sunLight.shadow.needsUpdate = true;
  }

  /** Lights the lamps nearest to the viewer and opens the exposure indoors. */
  follow(x: number, y: number, z: number, indoors: boolean) {
    // Lamps have no shadows, so at night only the lamps in the viewer's own room may shine.
    const here = roomAt(x, y)?.id;
    const lit = this.late ? LIGHTS.filter((l) => l.room === here && !PASSAGES.has(l.room)) : LIGHTS;
    const near = FLATS.flatMap((base) =>
      lit.map((l) => {
        const [lx, ly] = lampAt(l);
        return new THREE.Vector3(lx, base + l.z - 0.12, ly);
      }),
    )
      .map((p) => ({ p, d: Math.hypot(p.x - x, p.z - y, (p.y - z) * 3) }))
      .sort((a, b) => a.d - b.d);
    this.lamps.forEach((light, i) => {
      light.intensity = near[i] ? 2.2 + 7 * this.night : 0;
      if (near[i]) light.position.copy(near[i].p);
    });
    this.renderer.toneMappingExposure = indoors ? 1.1 : 0.8 + 0.6 * this.night;
    this.fill.intensity = indoors ? 0.25 + 0.15 * this.night : 0.45 - 0.25 * this.night;
  }

  render() {
    this.sky.position.copy(this.camera.position);
    this.pipeline.render();
  }
}

function dispose(group: THREE.Object3D) {
  group.traverse((o) => {
    if (o instanceof THREE.Mesh) o.geometry.dispose();
  });
}
