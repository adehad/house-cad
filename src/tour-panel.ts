import { icon, type IconName } from "./icons.ts";
import type { Moment, Scene, Tour } from "./tours/track.ts";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

/** Which stop a tour has reached. */
export const stopAt = (tour: Tour, time: number) =>
  Math.max(
    0,
    tour.stops.findLastIndex((s) => s.from <= time + 1e-6),
  );

/** Which scene a tour is in. */
const sceneAt = (tour: Tour, time: number) => tour.scenes.findLast((s) => s.from <= time) ?? tour.scenes[0]!;

type Host = {
  /** Hides the change of view while it happens. */
  cut(change: () => void): Promise<void>;
  /** Gets the page ready for a tour. */
  ready(tour: Tour): void;
  /** Sets the hour, the season and the blinds. */
  stage(scene: Scene): void;
  /** Puts the page back as it was. */
  leave(): void;
  redraw(): void;
};

/**
 * Plays a tour and shows its words. For people who ask for less motion, the view never moves by
 * itself and each stop is a still picture.
 */
export class TourPanel {
  private tour: Tour | undefined;
  private run = 0;
  private time = 0;
  private playing = false;
  private shown = -1;
  private scene: Scene | undefined;
  private open = false;
  private readonly bar = $("tour-progress").firstElementChild as HTMLElement;

  constructor(
    private readonly host: Host,
    private readonly still: boolean,
  ) {
    $("tour-back").addEventListener("click", () => this.step(-1));
    $("tour-next").addEventListener("click", () => this.step(1));
    $("tour-leave").addEventListener("click", () => this.leave());
    $("tour-play").addEventListener("click", () => this.toggle());
    $("tour-play").hidden = still;
    window.addEventListener("keydown", (e) => {
      if (!this.open || e.ctrlKey || e.metaKey || e.altKey) return;
      const onButton = e.target instanceof HTMLElement && e.target.closest("button");
      if (e.key === "Escape") this.leave();
      else if (e.key === "ArrowLeft") this.step(-1);
      else if (e.key === "ArrowRight") this.step(1);
      else if (e.key === " " && !onButton && !still) this.toggle();
      else return;
      e.preventDefault();
    });
    document.addEventListener("visibilitychange", () => document.hidden && this.play(false));
  }

  /** Whether a tour has the camera. */
  get on() {
    return !!this.tour;
  }

  get paused() {
    return this.on && !this.playing;
  }

  get name() {
    return this.tour?.name;
  }

  /** Opens the panel at once and plays the tour when it has been worked out. */
  async start(prepare: (wanted: () => boolean) => Tour | undefined | Promise<Tour | undefined>) {
    const run = ++this.run;
    this.jumps = 0;
    this.jumping = false;
    this.open = true;
    this.shown = -1;
    document.body.classList.add("touring");
    $("tour").hidden = false;
    $("tour-name").textContent = "Tour";
    this.write("", "Working out the way", "", "", "");
    $("tour-note").textContent = "";
    this.enable(false);
    this.mark("pause", "Pause");
    this.bar.style.transform = "scaleX(0)";
    $("tour-leave").focus();
    try {
      // Lets the page show the panel before the work starts.
      await new Promise((r) => setTimeout(r, 50));
      if (run !== this.run) return;
      const tour = await prepare(() => run === this.run);
      if (!tour || run !== this.run) return;
      await this.host.cut(() => {
        if (run !== this.run) return;
        this.tour = tour;
        this.scene = undefined;
        $("tour-name").textContent = tour.name;
        $("tour-note").textContent = tour.note;
        this.host.ready(tour);
        this.go(this.still ? tour.stops[0]!.view : 0);
        this.enable(true);
        this.showEnds();
        if (document.activeElement === $("tour-leave")) $(this.still ? "tour-next" : "tour-play").focus();
        this.jumping = !this.still;
      });
      if (run === this.run && this.jumping && !this.jumps) this.arrive(true);
    } catch (error) {
      console.error(error);
      this.write("", "This tour could not be worked out", "", "", "Leave to go back to the house.");
    }
  }

  /** Moves the tour on. Returns whether the picture changed. */
  move(seconds: number): boolean {
    if (!this.tour || !this.playing) return false;
    const next = this.time + seconds;
    const scene = sceneAt(this.tour, next);
    if (scene !== this.scene) {
      void this.jump(scene.from, true);
      return false;
    }
    this.go(next);
    if (this.time >= this.tour.track.seconds) this.play(false);
    return true;
  }

  get now(): { moment: Moment; time: number } {
    return { moment: this.tour!.track.sample(this.time), time: this.time };
  }

  private get ended() {
    return !!this.tour && this.time >= this.tour.track.seconds;
  }

  private toggle() {
    if (!this.tour || this.jumping) return;
    if (this.ended) void this.jump(0, true);
    else this.play(!this.playing);
  }

  private play(on: boolean) {
    this.playing = on && !!this.tour;
    if (this.playing) this.mark("pause", "Pause");
    else if (this.ended) this.mark("turn", "Again");
    else if (this.tour) this.mark("play", "Play");
    this.host.redraw();
  }

  private step(by: number) {
    if (!this.tour) return;
    const { stops } = this.tour;
    const to = stops[this.shown + by];
    if (!to) return;
    this.show(this.shown + by);
    void this.jump(this.still ? to.view : to.from, this.playing || this.jumping);
  }

  /** Whether the tour plays on after the change of view that is under way. */
  private jumping = false;
  private jumps = 0;

  private async jump(time: number, playing: boolean) {
    const jump = ++this.jumps;
    this.playing = false;
    this.jumping = playing;
    await this.host.cut(() => {
      if (jump !== this.jumps || !this.tour) return;
      this.go(time);
    });
    if (jump === this.jumps) this.arrive(playing);
  }

  private arrive(playing: boolean) {
    this.jumping = false;
    this.play(playing);
  }

  private go(time: number) {
    const { track, stops } = this.tour!;
    this.time = Math.min(track.seconds, time);
    const scene = sceneAt(this.tour!, this.time);
    if (scene !== this.scene) this.host.stage(scene);
    this.scene = scene;
    const at = stopAt(this.tour!, this.time);
    this.bar.style.transform = `scaleX(${this.still ? (at + 1) / stops.length : this.time / track.seconds})`;
    this.show(at);
  }

  private show(at: number) {
    if (at === this.shown) return;
    this.shown = at;
    const { stops } = this.tour!;
    const s = stops[at]!;
    this.write(`${at + 1} of ${stops.length}`, s.title, s.reading.value, s.reading.of, s.words);
    this.showEnds();
  }

  private showEnds() {
    $("tour-back").setAttribute("aria-disabled", String(this.shown === 0));
    $("tour-next").setAttribute("aria-disabled", String(this.shown === this.tour!.stops.length - 1));
  }

  private write(count: string, title: string, value: string, of: string, words: string) {
    $("tour-count").textContent = count;
    $("tour-title").textContent = title;
    $("tour-reading").querySelector("strong")!.textContent = value;
    $("tour-reading").querySelector("span")!.textContent = of;
    $("tour-words").textContent = words;
  }

  private enable(on: boolean) {
    for (const id of ["tour-back", "tour-play", "tour-next"])
      $(id).setAttribute("aria-disabled", String(!on));
  }

  private mark(name: IconName, label: string) {
    $("tour-play").replaceChildren(icon(name), label);
  }

  leave() {
    if (!this.open) return;
    this.run++;
    this.jumps++;
    this.open = false;
    void this.host.cut(() => {
      this.tour = undefined;
      this.playing = false;
      $("tour").hidden = true;
      document.body.classList.remove("touring");
      this.host.leave();
    });
  }
}
