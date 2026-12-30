import {
  builtinAOContext,
  faceDirection,
  mrt,
  normalViewGeometry,
  packNormalToRGB,
  pass,
  positionWorld,
  sample,
  screenUV,
  uniform,
  unpackRGBToNormal,
} from "three/tsl";
import * as THREE from "three/webgpu";
import { SkyMesh } from "three/addons/objects/SkyMesh.js";
import { ssao } from "three/addons/tsl/display/SSAONode.js";
import {
  CEILING,
  CLOTH_LIGHT,
  DEPTH,
  FLATS,
  OPPOSITE,
  ROOF,
  ROOMS,
  SLAB,
  WIDTH,
  plotPitch,
  roomAt,
  type Side,
} from "../plan.ts";
import { TURNING_RADIUS, turningCircles } from "../audit.ts";
import { LEVELS, type LevelId } from "../nav.ts";
import type { Sun } from "../sun.ts";
import { laneEntries } from "../outside.ts";
import type { Blinds, GardenBlind } from "../blinds.ts";
import { Batch } from "./batch.ts";
import { LIGHTS, PASSAGES, RING_LAMPS } from "../fittings.ts";
import { BlindView } from "./blinds.ts";
import { FootLightView } from "./foot-lights.ts";
import { FanView } from "./fans.ts";
import { furnishFlat, lampAt } from "./furnish.ts";
import { HeatView } from "./heat.ts";
import { LAMP_COLOUR, LightBake, type Lamp, type Shading } from "./bake.ts";
import { HouseLight } from "./house-light.ts";
import { createMaterials } from "./materials.ts";
import { loadModels, type Models } from "./models.ts";
import { buildEaves, buildEdges } from "./edges.ts";
import { buildRoof } from "./roof.ts";
import { StreakView } from "./streaks.ts";
import { buildFlat, buildGround, buildLanes } from "./shell.ts";
import { LANTERNS, buildLandscape, buildPlot } from "./site.ts";

const LAMP_LIGHTS = 8;
/** The layer of the houses next door. Seen from indoors they are too far off to need corner shading. */
const NEXT_DOOR = 1;
const CENTRE = new THREE.Vector3(WIDTH / 2, 0, DEPTH / 2);
const SUN = 7;
const MOON = 0.001;
const NIGHT_SKY = 0.0004;
/** Mean brightness of the daytime sky, for the light it casts on the sand. */
const SKY_LIGHT = 0.35;
/** On the same scale as the sun, so lamps look weak where daylight reaches. */
const LAMP = 0.02;
/** Brightness of a lit lampshade. */
const SHADE = 0.05;
const SAND = new THREE.Color("#d9b98a");

/** A lamp that lights only its own room. It has no shadow, so walls would not stop its light. */
class RoomLight extends THREE.PointLight {
  private readonly tint = uniform(new THREE.Color());
  private readonly spaces = [0, 1].map(() => ({
    min: uniform(new THREE.Vector3()),
    max: uniform(new THREE.Vector3()),
  }));

  constructor() {
    super(LAMP_COLOUR, 1, 12, 2);
    const [a, b] = this.spaces.map(({ min, max }) =>
      positionWorld.greaterThanEqual(min).all().and(positionWorld.lessThanEqual(max).all()),
    );
    // oxlint-disable-next-line typescript/no-explicit-any
    (this as any).colorNode = (a as any).or(b).select(this.tint, new THREE.Color(0, 0, 0));
  }

  show(lamp: Lamp | undefined) {
    this.tint.value.copy(LAMP_COLOUR).multiplyScalar(lamp?.power ?? 0);
    if (!lamp) return;
    this.position.copy(lamp.at);
    this.spaces.forEach(({ min, max }, i) => {
      const room = lamp.rooms[i] ?? lamp.rooms[0]!;
      min.value.copy(room.min);
      max.value.copy(room.max);
    });
  }
}

/**
 * By day only the hall and the entrances are lit, since little daylight reaches them. Late at
 * night all passages are left to their foot lights.
 */
type LampHours = "day" | "evening" | "late";

/** Strength of each of the four lamps that stand for the garden's light ring, against a ceiling light. */
const RING_POWER = 0.25;

const lampIsOn = (room: string, hours: LampHours) =>
  hours === "evening" || (PASSAGES.has(room) ? hours === "day" && room !== "garden" : hours === "late");

/** Lanterns beside the lane doors. */
const LANE_LANTERNS = laneEntries("D").map(({ core, landing }) => {
  const [x, y] = [landing.x + landing.w / 2, landing.y + landing.d / 2];
  return new THREE.Vector3(core.turned ? x - 0.3 : x + 0.3, 2.35, y);
});

const lampsOn = (hours: LampHours): Lamp[] => [
  ...(hours === "day" ? [] : [...LANTERNS, ...LANE_LANTERNS].map(lantern)),
  ...FLATS.flatMap((base, flat) =>
    [
      ...LIGHTS.map((l) => ({ ...l, power: LAMP })),
      ...RING_LAMPS[flat]!.map((l) => ({ ...l, power: LAMP * RING_POWER })),
    ]
      .filter((l) => lampIsOn(l.room, hours))
      .map((l) => {
        const [x, y] = lampAt(l);
        const edge = 0.03;
        return {
          at: new THREE.Vector3(x, base + l.z - (l.faces ? 0 : 0.12), y),
          power: l.power,
          rooms: ROOMS.find((r) => r.id === l.room)!.rects.map(
            (r) =>
              new THREE.Box3(
                new THREE.Vector3(r.x - edge, base - edge, r.y - edge),
                new THREE.Vector3(r.x + r.w + edge, base + CEILING + edge, r.y + r.d + edge),
              ),
          ),
        };
      }),
  ),
];

const lantern = (at: THREE.Vector3): Lamp => ({
  at,
  power: LAMP * 0.6,
  rooms: [
    new THREE.Box3(new THREE.Vector3(-2, 0, -2), new THREE.Vector3(WIDTH + 2, FLATS[0] - SLAB, DEPTH + 2)),
  ],
});

export type RoadSide = Extract<Side, "C" | "D">;

export class HouseScene {
  readonly scene = new THREE.Scene();
  readonly renderer: THREE.WebGPURenderer;
  readonly heat = new HeatView();
  readonly streaks = new StreakView();
  private readonly materials = createMaterials();
  readonly fans = new FanView(this.materials);
  private readonly blinds = new BlindView(this.materials);
  private readonly footLights = new FootLightView();
  private readonly levels: Record<LevelId, THREE.Group>;
  private readonly circles = new THREE.Group();
  private readonly sky = new SkyMesh();
  private readonly skyScene = new THREE.Scene();
  private readonly skyCamera: THREE.CubeCamera;
  private readonly ground = new THREE.MeshBasicMaterial();
  private readonly nightSky = new THREE.MeshBasicMaterial({
    side: THREE.BackSide,
    blending: THREE.AdditiveBlending,
    depthTest: false,
  });
  private readonly sunLight = new THREE.DirectionalLight("#fff", SUN);
  private readonly lamps: RoomLight[] = [];
  private readonly bake: LightBake;
  private readonly light: HouseLight;
  private readonly shading: Shading = { blinds: "raised", garden: "cloth", road: "D" };
  /** Balconies, ledges and eaves, which move when the road does. */
  private edges: { on: THREE.Group; shape: THREE.Group }[] = [];
  private plot = new THREE.Group();
  private neighbours = new THREE.Group();
  private neighboursShown = true;
  private night = 0;
  private lampHours: LampHours | undefined;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly pipeline: THREE.RenderPipeline;
  private readonly view: ReturnType<typeof pass>;
  private readonly passes: ReturnType<typeof pass>[];
  private prepared = false;
  private readonly shaded = new THREE.Layers();

  /**
   * Resolves once the graphics device is ready. `simple` leaves out the shading of corners, which
   * nearly doubles the shaders to build before the first picture.
   */
  static async create(
    canvas: HTMLCanvasElement,
    camera: THREE.PerspectiveCamera,
    simple: boolean,
  ): Promise<HouseScene> {
    const renderer = new THREE.WebGPURenderer({ canvas, antialias: false });
    const [models] = await Promise.all([loadModels(), renderer.init()]);
    return new HouseScene(renderer, camera, models, simple);
  }

  private constructor(
    renderer: THREE.WebGPURenderer,
    camera: THREE.PerspectiveCamera,
    private readonly models: Models,
    simple: boolean,
  ) {
    this.renderer = renderer;
    const software = drawsInSoftware(renderer);
    this.camera = camera;
    renderer.shadowMap.enabled = true;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.levels = {
      ground: this.group(buildGround, 0),
      flat1: this.flat(0),
      flat2: this.flat(1),
      roof: this.group(buildRoof, ROOF),
    };
    this.showBlinds();
    for (const [i, level] of [this.levels.flat1, this.levels.flat2].entries())
      for (const extra of [this.heat, this.fans, this.blinds, this.footLights]) level.add(extra.flats[i]!);
    this.scene.add(...Object.values(this.levels), this.sunLight, this.sunLight.target, this.streaks.swarm);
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
    // Left alone, three lends it the layers of whichever pass draws first.
    s.camera.layers.enable(NEXT_DOOR);
    this.sunLight.castShadow = true;

    const skyline = new THREE.CubeCamera(
      0.1,
      10000,
      new THREE.CubeRenderTarget(128, { type: THREE.HalfFloatType }),
    );
    this.skyCamera = skyline;
    const plain = new THREE.Mesh(new THREE.CircleGeometry(3900, 48).rotateX(-Math.PI / 2), this.ground);
    plain.position.y = -6;
    const dome = new THREE.Mesh(new THREE.SphereGeometry(3000, 24, 12), this.nightSky);
    dome.renderOrder = 1;
    this.skyScene.add(plain, dome);
    this.bake = new LightBake(renderer, this.materials, skyline.renderTarget.texture, software);
    this.light = new HouseLight(this.bake.grid, skyline.renderTarget.texture);
    this.scene.add(this.light);
    for (const signs of [this.circles, this.streaks.swarm, ...this.heat.flats]) this.light.steady(signs);

    for (let i = 0; i < LAMP_LIGHTS; i++) {
      const light = new RoomLight();
      this.lamps.push(light);
      this.scene.add(light);
    }

    const before = pass(this.scene, camera, { type: THREE.UnsignedByteType });
    before.transparent = false;
    before.setMRT(mrt({ output: packNormalToRGB(normalViewGeometry.mul(faceDirection)) }));
    before.setLayers(this.shaded);
    before.setResolutionScale(0.5);
    camera.layers.enable(NEXT_DOOR);
    const normals = sample((uv) => unpackRGBToNormal(before.getTextureNode().sample(uv)));
    const corners = ssao(before.getTextureNode("depth"), normals, camera);
    corners.radius.value = 0.9;
    corners.intensity.value = 2;
    this.view = pass(this.scene, camera, { samples: software ? 0 : 4 });
    if (!software && !simple)
      this.view.contextNode = builtinAOContext(corners.getTextureNode().sample(screenUV).r);
    this.passes = software || simple ? [this.view] : [before, this.view];
    this.pipeline = new THREE.RenderPipeline(renderer);
    this.pipeline.outputNode = this.light.view(this.view);
  }

  resize(width: number, height: number, ratio: number) {
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(width, height, false);
  }

  /** Builds the shaders side by side without holding up the page. Nothing is drawn until this is done. */
  async prepare() {
    await Promise.all(this.passes.map((p) => p.compileAsync(this.renderer)));
    this.prepared = true;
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
    return b.build(this.materials, this.models);
  }

  /** A flat's own parts come first, so that the houses next door and the light bake can take only those. */
  private flat(flat: 0 | 1): THREE.Group {
    return new THREE.Group().add(
      this.group((b) => buildFlat(b, flat), FLATS[flat]),
      this.group((b) => furnishFlat(b, flat), FLATS[flat]),
    );
  }

  /** Rebuilds what surrounds the flats and the roof. */
  private buildEdges(road: RoadSide) {
    for (const { on, shape } of this.edges) {
      dispose(shape);
      on.remove(shape);
    }
    const { flat1, flat2, roof } = this.levels;
    const edge = (on: THREE.Object3D, fill: (b: Batch, road: Side) => void, base: number) => {
      const shape = this.group((b) => fill(b, road), base);
      on.add(shape);
      return { on: on as THREE.Group, shape };
    };
    this.edges = [
      edge(flat1.children[0]!, buildEdges, FLATS[0]),
      edge(flat2.children[0]!, buildEdges, FLATS[1]),
      edge(roof, buildEaves, ROOF),
    ];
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
    for (const [flat, z] of FLATS.entries())
      for (const t of turningCircles(flat as 0 | 1)) {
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
    this.shading.road = road;
    this.buildEdges(road);
    this.plot = this.group((b) => {
      buildPlot(b, road);
      buildLanes(b, road);
      buildLandscape(b, road);
    }, 0);
    const turnedPlot = this.group((b) => {
      buildPlot(b, OPPOSITE[road]);
      buildLanes(b, OPPOSITE[road]);
    }, 0);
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
    this.neighbours.traverse((o) => o.layers.set(NEXT_DOOR));
    this.neighbours.visible = this.neighboursShown;
    this.scene.add(this.plot, this.neighbours);
    this.reshape();
  }

  /** Redraws shadows and bakes again after solid parts change. */
  private reshape() {
    this.sunLight.shadow.needsUpdate = true;
    this.bake.reshape();
  }

  showNeighbours(shown: boolean) {
    this.neighboursShown = shown;
    this.neighbours.visible = shown;
    this.reshape();
  }

  showCircles(shown: boolean) {
    this.circles.visible = shown;
  }

  /** Hides every level above the given one. */
  showUpTo(level: LevelId) {
    const top = LEVELS.findIndex((l) => l.id === level);
    LEVELS.forEach((l, i) => (this.levels[l.id].visible = i <= top));
    this.reshape();
  }

  setBlinds(state: Blinds) {
    this.shading.blinds = state;
    this.showBlinds();
    this.reshape();
  }

  setGardenBlind(kind: GardenBlind) {
    this.shading.garden = kind;
    this.showBlinds();
    this.reshape();
  }

  private showBlinds() {
    this.blinds.set(this.shading.blinds, this.shading.garden);
  }

  /** late is when the household sleeps and passages keep only their foot lights. */
  setSun(sun: Sun, late: boolean) {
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
    this.sunLight.intensity = moon ? MOON * THREE.MathUtils.smoothstep(-sun.elevation, 1, 8) : SUN * direct;
    this.sunLight.color
      .set("#ff9a55")
      .lerp(new THREE.Color("#fff3df"), THREE.MathUtils.smoothstep(sun.elevation, 2, 35));
    if (moon) this.sunLight.color.set("#9db8ff");

    this.nightSky.color.set("#5f78b8").multiplyScalar(NIGHT_SKY * this.night);
    // Sand under the open sky, which sends warm light up under the arches and through the windows.
    this.ground.color
      .copy(this.sunLight.color)
      .multiplyScalar((this.sunLight.intensity * Math.max(0, direction.y)) / Math.PI)
      .add(new THREE.Color("#a9c4e6").multiplyScalar(SKY_LIGHT * day + NIGHT_SKY * this.night * 0.3))
      .multiply(SAND);
    this.scene
      .fog!.color.copy(this.ground.color)
      .lerp(new THREE.Color("#a9c4e6").multiplyScalar(SKY_LIGHT * day), 0.5);
    // Daylight on the lantern's cloth, of which a share comes out below.
    const { cloth } = this.materials;
    cloth.emissive.copy(this.sunLight.color);
    cloth.emissiveIntensity =
      CLOTH_LIGHT * ((this.sunLight.intensity * Math.max(0, direction.y)) / Math.PI + SKY_LIGHT * day);
    this.drawSky();
    this.bake.setSun(this.sunLight);

    const hours: LampHours = late ? "late" : this.night > 0.35 ? "evening" : "day";
    this.light.night.value = THREE.MathUtils.smoothstep(this.night, 0.35, 0.9);
    this.materials.glow.emissiveIntensity = hours === "day" ? 0 : SHADE;
    this.materials.gardenGlow.emissiveIntensity = hours === "evening" ? SHADE : 0;
    this.materials.passageGlow.emissiveIntensity = hours === "late" ? 0 : SHADE;
    this.footLights.dim(this.night * (late ? 0.9 : 0.55));
    this.sunLight.shadow.needsUpdate = true;
    if (hours !== this.lampHours) this.bake.setLamps(lampsOn(hours));
    this.lampHours = hours;
  }

  /** Takes a picture of the sky and the plain all round, which lights everything outside the baked space. */
  private drawSky() {
    this.sky.showSunDisc.value = 0;
    this.skyScene.add(this.sky);
    this.sky.position.set(0, 0, 0);
    this.skyCamera.update(this.renderer, this.skyScene);
    this.skyCamera.renderTarget.texture.needsPMREMUpdate = true;
    this.scene.add(this.sky);
    this.sky.showSunDisc.value = 1;
  }

  /** Uses finished light made for the house, hour and road as they are now. */
  useLight(file: Uint8Array) {
    return this.bake.load(file);
  }

  /** Works out the light here from the start. */
  relight() {
    this.bake.reshape();
  }

  readLight() {
    return this.bake.read();
  }

  /** Bakes one frame's share of light. Returns whether the picture changed. */
  settle(): boolean {
    const { ground, flat1, flat2, roof } = this.levels;
    const solids = [ground, flat1, flat2, roof].flatMap((l) =>
      l.visible ? (l === flat1 || l === flat2 ? l.children.slice(0, 1) : [l]) : [],
    );
    return this.bake.step(
      [...solids, this.plot, ...(this.neighboursShown ? [this.neighbours] : [])],
      this.shading,
    );
  }

  get settled() {
    return this.bake.settled;
  }

  /** Whether new light is ready to show. */
  get presentable() {
    return this.bake.presentable;
  }

  /** Works light out faster, at the cost of slow frames, while the picture is hidden. */
  hurry(on: boolean) {
    this.bake.hurry = on;
  }

  /** Whether the shaders and the first baked light are there to draw with. */
  get lit() {
    return this.prepared && this.bake.ready;
  }

  /** Lights the lamps nearest to the viewer, in the viewer's own room first. */
  follow(x: number, y: number, z: number) {
    const here = roomAt(x, y);
    if (here) this.shaded.disable(NEXT_DOOR);
    else this.shaded.enable(NEXT_DOOR);
    const eye = new THREE.Vector3(x, z + 1.2, y);
    const near = lampsOn(this.lampHours ?? "day")
      .map((lamp) => ({
        lamp,
        d: Math.hypot(lamp.at.x - x, lamp.at.z - y, (lamp.at.y - z) * 3),
        own: here && lamp.rooms.some((r) => r.containsPoint(eye)) ? 0 : 1,
      }))
      .sort((a, b) => a.own - b.own || a.d - b.d);
    this.lamps.forEach((light, i) => light.show(near[i]?.lamp));
  }

  render() {
    this.sky.position.copy(this.camera.position);
    this.light.eye.value.copy(this.camera.position);
    this.pipeline.render();
  }
}

/** Whether the browser has no graphics chip to draw with, and the processor does it all. */
function drawsInSoftware(renderer: THREE.WebGPURenderer) {
  const { gl } = renderer.backend as { gl?: WebGL2RenderingContext };
  const names = gl?.getExtension("WEBGL_debug_renderer_info");
  return (
    !!names && /swiftshader|llvmpipe|basic render/i.test(gl!.getParameter(names.UNMASKED_RENDERER_WEBGL))
  );
}

function dispose(group: THREE.Object3D) {
  group.traverse((o) => {
    // Copies of a model share its shape with every other group.
    if (o instanceof THREE.InstancedMesh) o.dispose();
    else if (o instanceof THREE.Mesh) o.geometry.dispose();
  });
}
