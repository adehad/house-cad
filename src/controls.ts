import type { Mover } from "./nav.ts";

export type Look = { yaw: number; pitch: number };
export type Intent = { forward: number; right: number; turn: number; tilt: number; fast: boolean };

const KEYS: Record<string, "forward" | "back" | "left" | "right" | "turnLeft" | "turnRight"> = {
  KeyW: "forward",
  ArrowUp: "forward",
  KeyS: "back",
  ArrowDown: "back",
  KeyA: "left",
  KeyD: "right",
  ArrowLeft: "turnLeft",
  ArrowRight: "turnRight",
  KeyQ: "turnLeft",
  KeyE: "turnRight",
};

/** Turns keys, mouse, touch and gamepad into one walking intent. */
export class WalkInput {
  look: Look = { yaw: 0, pitch: 0 };
  enabled = true;
  private held = new Set<string>();
  private stick: { id: number; x: number; y: number; dx: number; dy: number } | undefined;
  private drag: { id: number; x: number; y: number } | undefined;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly knob: HTMLElement,
    private readonly changed: () => void,
  ) {
    window.addEventListener("keydown", (e) => {
      const typing = e.target instanceof HTMLElement && e.target.closest("input, select, [popover], button");
      if (!this.enabled || typing || !(e.code in KEYS) || e.ctrlKey || e.metaKey || e.altKey) return;
      e.preventDefault();
      this.held.add(e.code);
      if (e.shiftKey) this.held.add("ShiftLeft");
      changed();
    });
    window.addEventListener("keyup", (e) => {
      this.held.delete(e.code);
      if (!e.shiftKey) this.held.delete("ShiftLeft");
    });
    window.addEventListener("blur", () => this.held.clear());
    window.addEventListener("gamepadconnected", () => changed());

    canvas.addEventListener("pointerdown", (e) => this.down(e));
    canvas.addEventListener("pointermove", (e) => this.moved(e));
    for (const end of ["pointerup", "pointercancel"] as const)
      canvas.addEventListener(end, (e) => this.up(e));
  }

  private down(e: PointerEvent) {
    if (!this.enabled) return;
    if (e.pointerType === "touch" && e.clientX < innerWidth / 2 && !this.stick) {
      this.stick = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, dy: 0 };
      this.knob.hidden = false;
      this.knob.style.translate = `${e.clientX}px ${e.clientY}px`;
    } else if (!this.drag) this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
    if (e.pointerType === "mouse" && !document.pointerLockElement)
      Promise.resolve(this.canvas.requestPointerLock()).catch(() => {});
    else if (e.pointerType === "touch") this.canvas.setPointerCapture(e.pointerId);
    this.changed();
  }

  private moved(e: PointerEvent) {
    if (!this.enabled) return;
    if (this.stick?.id === e.pointerId) {
      this.stick.dx = clamp((e.clientX - this.stick.x) / 55);
      this.stick.dy = clamp((e.clientY - this.stick.y) / 55);
      this.knob.style.setProperty("--x", `${this.stick.dx * 32}px`);
      this.knob.style.setProperty("--y", `${this.stick.dy * 32}px`);
    } else if (document.pointerLockElement === this.canvas) this.turn(e.movementX, e.movementY, 0.0022);
    else if (this.drag?.id === e.pointerId) {
      this.turn(e.clientX - this.drag.x, e.clientY - this.drag.y, 0.005);
      this.drag.x = e.clientX;
      this.drag.y = e.clientY;
    }
  }

  private up(e: PointerEvent) {
    if (this.stick?.id === e.pointerId) {
      this.stick = undefined;
      this.knob.hidden = true;
      this.knob.style.setProperty("--x", "0px");
      this.knob.style.setProperty("--y", "0px");
    }
    if (this.drag?.id === e.pointerId) this.drag = undefined;
  }

  turn(dx: number, dy: number, rate: number) {
    this.look.yaw -= dx * rate;
    this.look.pitch = Math.max(-1.45, Math.min(1.45, this.look.pitch - dy * rate));
    this.changed();
  }

  release() {
    this.held.clear();
    if (document.pointerLockElement) document.exitPointerLock();
  }

  read(): Intent {
    const on = (name: string) => ([...this.held].some((k) => KEYS[k] === name) ? 1 : 0);
    const pad = navigator.getGamepads?.().find((p) => p?.connected);
    const axis = (i: number) => {
      const v = pad?.axes[i] ?? 0;
      return Math.abs(v) < 0.15 ? 0 : v;
    };
    return {
      forward: clamp(on("forward") - on("back") - (this.stick?.dy ?? 0) - axis(1)),
      right: clamp(on("right") - on("left") + (this.stick?.dx ?? 0) + axis(0)),
      turn: clamp(on("turnLeft") - on("turnRight") - axis(2)),
      tilt: -axis(3),
      fast: this.held.has("ShiftLeft") || !!pad?.buttons[10]?.pressed,
    };
  }
}

const clamp = (v: number) => Math.max(-1, Math.min(1, v));

/** Plan displacement for an intent. Yaw 0 looks towards side B. */
export function stride(look: Look, intent: Intent, distance: number): Pick<Mover, "x" | "y"> {
  const size = Math.max(1, Math.hypot(intent.forward, intent.right));
  const f = (intent.forward / size) * distance;
  const r = (intent.right / size) * distance;
  return {
    x: -Math.sin(look.yaw) * f + Math.cos(look.yaw) * r,
    y: -Math.cos(look.yaw) * f - Math.sin(look.yaw) * r,
  };
}
