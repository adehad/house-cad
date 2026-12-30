import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { bestView } from "./audit.ts";
import type { Blinds, GardenBlind } from "./blinds.ts";
import { WalkInput, stride } from "./controls.ts";
import { HeatPanel } from "./heat-panel.ts";
import { fillIcons, icon, roomIcon, type IconName } from "./icons.ts";
import {
  LEVELS,
  WALKER,
  WHEELCHAIR,
  buildWorld,
  coreAt,
  move,
  type Body,
  type LevelId,
  type Mover,
  type World,
} from "./nav.ts";
import { DEPTH, FLATS, ROOF, ROOMS, WIDTH, contains, groundLevel, roomAt } from "./plan.ts";
import openingLight from "./opening.light" with { type: "file" };
import { HouseScene, type RoadSide } from "./render/scene.ts";
import { Stats } from "./stats.ts";
import { sunAt } from "./sun.ts";
import { DAY_OF_YEAR, type Season } from "./thermal/weather.ts";
import { TourPanel } from "./tour-panel.ts";
import { TOURS, type TourId } from "./tours/index.ts";
import type { Setting } from "./tours/track.ts";

type Mode = "walk" | "wheelchair" | "overview";

const SPEED = { walk: 1.9, wheelchair: 1.4 };
const EYE = { walk: 1.62, wheelchair: 1.2 };
const TURN_RATE = 1.9;
/** The longest a tour stays dark for new light, ms, and the most it moves on in a frame, s. */
const LONGEST_FADE = 6000;
const LONGEST_STEP = 0.25;
/** Hours when passages go down to their foot lights. */
const ASLEEP = [22, 5] as const;

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = $<HTMLCanvasElement>("view");
const still = matchMedia("(prefers-reduced-motion: reduce)");
/** Phones and tablets have the least time to spare for building shaders. */
const touch = matchMedia("(pointer: coarse)").matches;

/** Milliseconds a frame may take on average before the picture gets simpler. A 60 Hz screen draws one in 17. */
const SLOW_FRAME = 20;

/** Defined only by the script that makes the opening light. */
declare const BAKING: true | undefined;
const BAKE = typeof BAKING !== "undefined";

/** Without it the page still works out the light by itself. */
async function fetchOpeningLight() {
  const reply = await fetch(new URL(openingLight, document.baseURI)).catch(() => undefined);
  return reply?.ok ? new Uint8Array(await reply.arrayBuffer()) : undefined;
}

async function start() {
  const camera = new THREE.PerspectiveCamera(68, 1, 0.06, 5000);
  const [house, light] = await Promise.all([
    HouseScene.create(canvas, camera, touch),
    BAKE ? undefined : fetchOpeningLight(),
  ]);
  const orbit = new OrbitControls(camera, canvas);
  orbit.enabled = false;
  orbit.maxPolarAngle = 1.52;
  orbit.minDistance = 6;
  orbit.maxDistance = 120;

  let mode: Mode = "walk";
  let road: RoadSide = "D";
  let world: World = buildWorld(road);
  let me: Mover = { x: 7.4, y: DEPTH + 12.5, z: 0 };
  let cut: LevelId = "roof";
  let dirty = true;
  const redraw = () => (dirty = true);
  const input = new WalkInput(canvas, $("stick"), redraw);
  input.look = { yaw: -0.05, pitch: 0.16 };
  const body = (): Body => (mode === "wheelchair" ? WHEELCHAIR : WALKER);
  const levelOf = (z: number): LevelId =>
    z >= ROOF - 0.2 ? "roof" : z >= FLATS[1] - 0.2 ? "flat2" : z >= FLATS[0] - 0.2 ? "flat1" : "ground";

  function describe() {
    if (tour.name) return tour.name;
    const inside = contains({ x: 0, y: 0, w: WIDTH, d: DEPTH }, me.x, me.y);
    const level = LEVELS.find((l) => l.id === levelOf(me.z))!;
    if (mode === "overview") return "Overview";
    if (!inside) return "Street";
    if (level.id === "ground" || level.id === "roof")
      return coreAt("whole", me.x, me.y)?.name ?? (level.id === "roof" ? "Roof" : "Ground floor garden");
    return `${roomAt(me.x, me.y)?.name ?? ""}, ${level.name}`;
  }

  let floorsFor = "";
  function refreshPanels() {
    const place = describe();
    if ($("place").textContent !== place) {
      $("place").textContent = place;
      const level = levelOf(me.z);
      const room = roomAt(me.x, me.y);
      if (!tour.on && mode !== "overview" && room && (level === "flat1" || level === "flat2"))
        heat.enter(level === "flat1" ? 0 : 1, room.id);
    }
    const lift = mode !== "overview" && (coreAt("lift", me.x, me.y) ?? coreAt("lobby", me.x, me.y));
    const current = mode === "overview" ? cut : levelOf(me.z);
    const key = `${mode === "overview"}|${lift ? lift.id : ""}|${current}`;
    if (key === floorsFor) return;
    floorsFor = key;
    $("floors").hidden = mode !== "overview" && !lift;
    $("floors-label").replaceChildren(
      icon(mode === "overview" ? "layers" : "lift"),
      mode === "overview" ? "Show up to" : "Lift to",
    );
    for (const b of document.querySelectorAll<HTMLButtonElement>("[data-level]"))
      b.setAttribute("aria-pressed", String(b.dataset["level"] === current));
  }

  /** When a tour last changed the light. */
  let lightChanged = -Infinity;
  /** Resolves when new light is ready to show, or after a while on a slow device. */
  const newLight = () =>
    new Promise<void>((done) => {
      const look = () =>
        house.presentable || performance.now() - lightChanged > LONGEST_FADE
          ? done()
          : void setTimeout(look, 50);
      look();
    });

  async function travel(change: () => void, fade: () => Promise<void> = async () => {}) {
    $("shade").classList.add("on");
    if (!still.matches) await new Promise((r) => setTimeout(r, 260));
    change();
    redraw();
    house.hurry(true);
    await fade();
    house.hurry(false);
    $("shade").classList.remove("on");
  }

  function stand(level: LevelId, x: number, y: number) {
    me = { x, y, z: level === "ground" ? groundLevel(x, y) : LEVELS.find((l) => l.id === level)!.z };
  }

  for (const l of LEVELS) {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = l.name;
    b.dataset["level"] = l.id;
    b.addEventListener("click", () => {
      if (mode === "overview") {
        cut = l.id;
        house.showUpTo(cut);
        redraw();
      } else
        travel(() => stand(l.id, me.x, me.y)).then(() => {
          input.release();
          canvas.focus();
        });
    });
    $("floor-buttons").append(b);
  }

  /** Looks at the house from the street corner, or from above its floors when they show heat. */
  function frameOverview() {
    if (heat.open && cut !== "flat1") cut = "flat2";
    house.showUpTo(cut);
    const fromAbove = heat.open;
    const aside = fromAbove && innerWidth > 700 ? 4 : 0;
    orbit.target.set(WIDTH / 2 + aside, 5.5, DEPTH / 2);
    if (fromAbove) camera.position.set(WIDTH / 2 + aside, 38, DEPTH / 2 + 13);
    else camera.position.set(WIDTH / 2 + 17, 21, DEPTH + 19);
    redraw();
  }

  function setMode(next: Mode) {
    if (next === mode) return;
    const from = mode;
    mode = next;
    for (const b of document.querySelectorAll<HTMLButtonElement>("[data-mode]"))
      b.setAttribute("aria-pressed", String(b.dataset["mode"] === mode));
    input.enabled = mode !== "overview";
    orbit.enabled = mode === "overview";
    input.release();
    if (mode === "overview") {
      $("hint").hidden = true;
      frameOverview();
      camera.fov = 45;
    } else {
      house.showUpTo("roof");
      camera.fov = 68;
      if (from === "overview" || mode === "wheelchair") settle();
    }
    camera.updateProjectionMatrix();
    redraw();
  }

  /** Puts a wheelchair on level floor if the walker stopped on a stair or in a gap too narrow for it. */
  function settle() {
    const moved = move(world, body(), me, 0.001, 0);
    if (moved !== me) return void (me = moved);
    const level = levelOf(me.z);
    if (level === "ground" || level === "roof")
      return stand(level, level === "roof" ? 9.7 : 6.9, level === "roof" ? 12.7 : 14.3);
    goTo(level, coreAt("whole", me.x, me.y)?.id ?? roomAt(me.x, me.y)?.id ?? "garden");
  }

  function goTo(level: "flat1" | "flat2", room: string) {
    const view = bestView(level === "flat1" ? 0 : 1, room);
    stand(level, view.x, view.y);
    input.look = { yaw: Math.atan2(view.x - view.toX, view.y - view.toY), pitch: -0.16 };
  }

  const jump = (label: string, name: IconName, go: () => void) => {
    const b = document.createElement("button");
    b.type = "button";
    b.append(icon(name), label);
    b.addEventListener("click", () => {
      $("rooms").hidePopover();
      $("hint").hidden = true;
      if (mode === "overview") setMode("walk");
      travel(go).then(() => canvas.focus());
    });
    return b;
  };
  for (const level of ["flat1", "flat2"] as const) {
    const column = document.createElement("div");
    const title = document.createElement("h2");
    title.textContent = LEVELS.find((l) => l.id === level)!.name;
    column.append(title, ...ROOMS.map((r) => jump(r.name, roomIcon(r.id), () => goTo(level, r.id))));
    $("rooms").append(column);
  }
  $("rooms").append(
    jump("Ground floor garden", "trees", () => {
      stand("ground", 7.2, 15.3);
      input.look = { yaw: 0, pitch: -0.05 };
    }),
    jump("Roof", "house", () => {
      stand("roof", 9.7, 17.5);
      input.look = { yaw: 0.35, pitch: 0 };
    }),
  );

  for (const b of document.querySelectorAll<HTMLButtonElement>("[data-mode]"))
    b.addEventListener("click", () => setMode(b.dataset["mode"] as Mode));

  const time = $<HTMLInputElement>("time");
  const pickHour = (hour: number) => {
    time.value = String(hour);
    setSun();
  };
  const turnFans = (on: boolean) => (house.fans.on = on && !still.matches);
  const heat = new HeatPanel(house.heat, redraw, still.matches, pickHour, turnFans);
  turnFans(true);
  $("heat-button").addEventListener("click", () => {
    if (mode === "overview" && heat.open) frameOverview();
  });
  const radio = (name: string) =>
    document.querySelector<HTMLInputElement>(`input[name=${name}]:checked`)!.value;
  const pick = (name: string, value: string) =>
    (document.querySelector<HTMLInputElement>(`input[name=${name}][value=${value}]`)!.checked = true);
  function setSun() {
    const hour = Number(time.value);
    const text = `${String(Math.floor(hour)).padStart(2, "0")}:${String(Math.round((hour % 1) * 60)).padStart(2, "0")}`;
    $("clock").textContent = text;
    time.setAttribute("aria-valuetext", text);
    const season = radio("season") as Season;
    house.setSun(sunAt(DAY_OF_YEAR[season], hour), hour >= ASLEEP[0] || hour < ASLEEP[1]);
    heat.setHour(hour);
    heat.setHouse({ season });
    redraw();
  }
  time.addEventListener("input", setSun);
  for (const i of document.querySelectorAll("input[name=season]")) i.addEventListener("change", setSun);
  for (const i of document.querySelectorAll("input[name=road]"))
    i.addEventListener("change", () => {
      road = radio("road") as RoadSide;
      world = buildWorld(road);
      house.setRoad(road);
      heat.setHouse({ road });
      if (me.z < FLATS[0] - 0.2) stand("ground", 6.9, 14.3);
      redraw();
    });
  function setBlinds(blinds: Blinds) {
    house.setBlinds(blinds);
    heat.setHouse({ blinds });
    redraw();
  }
  for (const i of document.querySelectorAll<HTMLInputElement>("input[name=blinds]"))
    i.addEventListener("change", () => setBlinds(i.value as Blinds));
  for (const i of document.querySelectorAll<HTMLInputElement>("input[name=garden-blind]"))
    i.addEventListener("change", () => {
      house.setGardenBlind(i.value as GardenBlind);
      redraw();
    });
  $("neighbours").addEventListener("change", (e) => {
    const neighbours = (e.target as HTMLInputElement).checked;
    house.showNeighbours(neighbours);
    heat.setHouse({ neighbours });
    redraw();
  });
  $("circles").addEventListener("change", (e) => {
    house.showCircles((e.target as HTMLInputElement).checked);
    redraw();
  });
  orbit.addEventListener("change", redraw);

  const settingNow = (): Setting => ({
    season: radio("season") as Season,
    hour: Number(time.value),
    blinds: radio("blinds") as Blinds,
  });
  function setTheScene({ season, hour, blinds }: Setting) {
    const now = settingNow();
    if (now.blinds !== blinds || now.season !== season || now.hour !== hour) lightChanged = performance.now();
    if (now.blinds !== blinds) {
      pick("blinds", blinds);
      setBlinds(blinds);
    }
    if (now.season === season && now.hour === hour) return;
    pick("season", season);
    time.value = String(hour);
    setSun();
  }

  /** Takes the controls away for a tour, and returns what gives them back. */
  function lendHouse() {
    const before = { mode, heat: heat.open, setting: settingNow() };
    heat.setOpen(false);
    if (mode === "overview") setMode("walk");
    input.release();
    input.enabled = false;
    return () => {
      setTheScene(before.setting);
      input.enabled = true;
      if (before.mode === "overview") setMode("overview");
      heat.setOpen(before.heat);
    };
  }

  let takeBack = () => {};
  const tour: TourPanel = new TourPanel(
    {
      cut: (change) => travel(change, newLight),
      ready: (t) => house.streaks.follow(t),
      stage: setTheScene,
      redraw,
      leave() {
        house.streaks.follow(undefined);
        takeBack();
        $("tours-button").focus();
      },
    },
    still.matches,
  );
  for (const b of document.querySelectorAll<HTMLButtonElement>("[data-tour]"))
    b.addEventListener("click", () => {
      $("tours").hidePopover();
      takeBack = lendHouse();
      const at = { road, neighbours: $<HTMLInputElement>("neighbours").checked };
      void tour.start((wanted) => TOURS[b.dataset["tour"] as TourId](at, wanted));
    });

  let ratio = Math.min(devicePixelRatio, 2);
  function resize() {
    house.resize(innerWidth, innerHeight, ratio);
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    redraw();
  }
  addEventListener("resize", resize);

  const stats = new URLSearchParams(location.search).has("stats")
    ? new Stats(canvas, "gl" in house.renderer.backend ? "WebGL 2" : "WebGPU")
    : undefined;
  let last = performance.now();
  let pace = 0;
  let simple = touch;
  house.renderer.setAnimationLoop((now) => {
    const elapsed = now - last;
    const dt = Math.min(0.05, elapsed / 1000);
    last = now;
    stats?.frame(now, elapsed);
    let eye: Mover = me;
    if (tour.on) {
      const moving = tour.move(Math.min(LONGEST_STEP, elapsed / 1000));
      const { moment, time: when } = tour.now;
      const [x, y, z] = moment.at;
      camera.rotation.set(moment.pitch, moment.yaw, 0, "YXZ");
      camera.position.set(x, z, y);
      eye = { x, y, z: z - EYE.walk };
      if (moving || dirty) house.streaks.move(when, moving ? dt : 0);
      if (moving) redraw();
    } else if (mode === "overview") orbit.update();
    else {
      const intent = input.read();
      if (intent.turn || intent.tilt)
        input.turn(-intent.turn * TURN_RATE * dt, -intent.tilt * TURN_RATE * dt, 1);
      if (intent.forward || intent.right) {
        $("hint").hidden = true;
        const { x, y } = stride(input.look, intent, SPEED[mode] * (intent.fast ? 2 : 1) * dt);
        const next = move(world, body(), me, x, y);
        if (next !== me) redraw();
        me = next;
      }
      camera.rotation.set(input.look.pitch, input.look.yaw, 0, "YXZ");
      camera.position.set(me.x, me.z + EYE[mode], me.y);
    }
    if (house.heat.move(dt)) dirty = true;
    const storey = levelOf(eye.z);
    if (mode !== "overview" && !tour.paused && (storey === "flat1" || storey === "flat2"))
      if (house.fans.spin(storey === "flat1" ? 0 : 1, dt)) dirty = true;
    const baking = !house.settled;
    if (house.settle()) dirty = true;
    canvas.dataset["light"] = house.settled ? "settled" : "settling";
    if (!dirty || !house.lit) return;
    dirty = false;
    // Sustained slow frames drop corner shading first, then drawing resolution.
    if (!baking && elapsed < 400) pace += (elapsed - pace) / 40;
    if (pace > SLOW_FRAME) {
      pace = 0;
      // Dropping the shading rebuilds every shader, which would freeze a tour for seconds.
      if (!simple && !tour.on) {
        house.simplify();
        simple = true;
      } else if (ratio > 0.65) {
        ratio *= 0.8;
        resize();
      }
    }
    house.follow(eye.x, eye.y, mode === "overview" ? FLATS[0] : eye.z);
    house.render();
    refreshPanels();
    canvas.dataset["ready"] = "true";
    canvas.dataset["at"] = [eye.x, eye.y, eye.z].map((v) => v.toFixed(2)).join(",");
  });

  house.setRoad(road);
  setSun();
  resize();
  // A browser may put back the hour and season of the last visit, which the file has no light for.
  const asShipped =
    time.value === time.defaultValue &&
    [...document.querySelectorAll<HTMLInputElement>("input[name=season]")].every(
      (i) => i.checked === i.defaultChecked,
    );
  if (light && asShipped)
    await house.useLight(light).catch((error: unknown) => {
      console.error(error);
      house.relight();
    });
  if (BAKE) Object.assign(globalThis, { readLight: () => house.readLight() });
  await house.prepare();
  canvas.addEventListener("pointerdown", () => ($("hint").hidden = true));
}

fillIcons();
start().catch((error: unknown) => {
  console.error(error);
  $("hint").hidden = true;
  $("error").hidden = false;
  $("error").textContent =
    "This page could not start 3D graphics. Try a current browser with hardware acceleration turned on.";
});

if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator)
  navigator.serviceWorker.register(new URL("sw.js", document.baseURI)).catch(console.error);
