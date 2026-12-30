import * as THREE from "three/webgpu";
import type { Tour, Track } from "../tours/track.ts";
import { heatColour } from "./heat.ts";

const COUNT = 90;
/** How far behind and ahead of the viewer streaks are drawn, in seconds of the tour. */
const BEHIND = 1;
const AHEAD = 7;
/** Time a streak takes to pass from one end of that range to the other, s. */
const PASSING = 7;
const LENGTH = 0.45;
/** Streaks nearer than this get thinner, so none fills the view, m. */
const NEAR = 2.5;

const fraction = (v: number) => v - Math.floor(v);

/** Streaks along a tour, of one colour or coloured by the temperature of the air. */
export class StreakView {
  readonly swarm: THREE.InstancedMesh;
  private track: Track | undefined;
  private drift = 0;
  private byHeat = false;
  private readonly pose = new THREE.Matrix4();
  private readonly tint = new THREE.Color();

  constructor() {
    // The thick end leads and the point trails.
    const shape = new THREE.ConeGeometry(0.009, 1, 5).rotateX(Math.PI);
    this.swarm = new THREE.InstancedMesh(shape, new THREE.MeshBasicMaterial(), COUNT);
    this.swarm.frustumCulled = false;
    for (let i = 0; i < COUNT; i++) this.swarm.setColorAt(i, this.tint);
    this.swarm.visible = false;
  }

  /** Shows streaks along a tour, or none. */
  follow(tour: Tour | undefined) {
    const colour = tour?.streaks;
    this.track = colour ? tour.track : undefined;
    this.swarm.visible = !!colour;
    this.byHeat = colour === "air";
    if (colour && !this.byHeat) this.tint.set(colour);
  }

  /** Draws the streaks around the viewer at a time in the tour, moved on by some seconds. */
  move(time: number, seconds: number) {
    const { track, swarm } = this;
    if (!track) return;
    this.drift += seconds / PASSING;
    const [ex, ey, ez] = track.sample(time).at;
    const eye = new THREE.Vector3(ex, ez, ey);
    const along = new THREE.Vector3();
    const right = new THREE.Vector3();
    const up = new THREE.Vector3();
    const spot = new THREE.Vector3();
    const size = new THREE.Vector3();
    const turn = new THREE.Quaternion();
    let shown = 0;
    for (let i = 0; i < COUNT; i++) {
      const way = fraction(i * 0.8191725 + this.drift);
      const when = time - BEHIND + way * (BEHIND + AHEAD);
      if (when < 0 || when > track.seconds - 0.1) continue;
      const here = track.sample(when);
      if (!here.clear) continue;
      const next = track.sample(when + 0.1);
      along.set(next.at[0] - here.at[0], next.at[2] - here.at[2], next.at[1] - here.at[1]);
      if (along.lengthSq() < 1e-8) continue;
      along.normalize();
      right.set(Math.cos(here.yaw), 0, -Math.sin(here.yaw));
      right.addScaledVector(along, -right.dot(along)).normalize();
      up.crossVectors(right, along);
      const angle = 2 * Math.PI * fraction(i * 0.6710436);
      const away = here.clear * Math.sqrt(0.12 + 0.88 * fraction(i * 0.5497005));
      spot
        .set(here.at[0], here.at[2], here.at[1])
        .addScaledVector(right, Math.cos(angle) * away)
        .addScaledVector(up, Math.sin(angle) * away);
      const fade = Math.sin(Math.PI * way);
      const width = fade * Math.min(1, spot.distanceTo(eye) / NEAR);
      size.set(width, LENGTH * fade, width);
      turn.setFromUnitVectors(UP, along);
      swarm.setMatrixAt(shown, this.pose.compose(spot, turn, size));
      swarm.setColorAt(shown, this.byHeat ? heatColour(here.air, this.tint) : this.tint);
      shown++;
    }
    swarm.count = shown;
    swarm.instanceMatrix.needsUpdate = true;
    swarm.instanceColor!.needsUpdate = true;
  }
}

const UP = new THREE.Vector3(0, 1, 0);
