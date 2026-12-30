import { icon } from "./icons.ts";
import { FANS } from "./fittings.ts";
import type { Side } from "./plan.ts";
import { AIR_COLOUR, SCALE, type HeatView } from "./render/heat.ts";
import { ZONES, zoneOf } from "./thermal/building.ts";
import { underFan } from "./thermal/comfort.ts";
import { HEAT_SOURCES, type HeatSource } from "./thermal/heat.ts";
import {
  DEFAULT_CASE,
  STEPS,
  simulateDays,
  type Case,
  type Gains,
  type Result,
  type Windows,
} from "./thermal/simulate.ts";
import { STATIONS, atHour } from "./thermal/weather.ts";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const degrees = (v: number) => `${v.toFixed(1)} °C`;
const clock = (hour: number) =>
  `${String(Math.floor(hour) % 24).padStart(2, "0")}:${String(Math.round((hour % 1) * 60)).padStart(2, "0")}`;

const PARTS: [keyof Gains, string][] = [
  ["sun", "Sun through windows"],
  ["things", "People and things"],
  ["structure", "Walls, floor, ceiling"],
  ["air", "Moving air"],
  ["cooling", "AC unit"],
];

const CHART = { width: 316, height: 132, left: 30, right: 6, top: 8, bottom: 20 };

/** The heat and air controls, and the solve behind them. */
export class HeatPanel {
  private case: Case = { ...DEFAULT_CASE, sources: HEAT_SOURCES.map((s) => ({ ...s })) };
  private result: Result | undefined;
  open = false;
  private stale = true;
  private run = 0;
  private hour = 12;
  private zone = zoneOf(0, "garden");

  constructor(
    private readonly view: HeatView,
    private readonly redraw: () => void,
    still: boolean,
    private readonly pickHour: (hour: number) => void,
    turnFans: (on: boolean) => void,
  ) {
    view.still = still;
    const coolTo = $<HTMLSelectElement>("cool-to");
    for (let t = 24; t <= 30; t++) coolTo.append(new Option(`${t} °C`, String(t)));
    coolTo.value = String(this.case.coolTo);
    coolTo.addEventListener("change", () => this.setHouse({ coolTo: Number(coolTo.value) }));
    $("fans").addEventListener("change", (e) => {
      const fans = (e.target as HTMLInputElement).checked;
      this.setHouse({ fans });
      turnFans(fans);
    });

    const rooms = $<HTMLSelectElement>("heat-room");
    for (const flat of [0, 1]) {
      const group = document.createElement("optgroup");
      group.label = `Flat ${flat + 1}`;
      ZONES.forEach((z, i) => {
        if (z.flat === flat) group.append(new Option(`${z.name}, flat ${flat + 1}`, String(i)));
      });
      rooms.append(group);
    }
    rooms.addEventListener("change", () => this.choose(Number(rooms.value)));

    const station = $<HTMLSelectElement>("station");
    for (const s of STATIONS) station.append(new Option(s.name, s.id));
    station.addEventListener("change", () => this.setHouse({ station: station.value }));
    for (const i of document.querySelectorAll<HTMLInputElement>("input[name=windows]"))
      i.addEventListener("change", () => this.setHouse({ windows: i.value as Windows }));
    $("cooling").addEventListener("change", (e) =>
      this.setHouse({ cooling: (e.target as HTMLInputElement).checked }),
    );

    $("clay").addEventListener("change", (e) =>
      this.setHouse({ clay: (e.target as HTMLInputElement).checked }),
    );

    const button = $("heat-button");
    const toggle = (open: boolean) => {
      this.open = open;
      button.setAttribute("aria-pressed", String(open));
      $("heat").hidden = !open;
      $("heat-key").hidden = !open;
      view.show(open && !!this.result);
      if (open && this.stale) void this.solve();
      this.redraw();
    };
    button.addEventListener("click", () => toggle(!this.open));
    $("heat-close").addEventListener("click", () => {
      toggle(false);
      button.focus();
    });
    this.drawKey();
    this.choose(this.zone);
  }

  setHouse(
    change: Partial<
      Pick<
        Case,
        | "season"
        | "road"
        | "neighbours"
        | "station"
        | "windows"
        | "cooling"
        | "coolTo"
        | "fans"
        | "clay"
        | "blinds"
      >
    >,
  ) {
    const next = { ...this.case, ...change };
    if (Object.keys(change).every((k) => next[k as keyof Case] === this.case[k as keyof Case])) return;
    this.case = next;
    this.changed();
  }

  setHour(hour: number) {
    this.hour = hour;
    this.show();
  }

  /** Follows the viewer into a room. */
  enter(flat: number, room: string) {
    const zone = zoneOf(flat, room);
    if (zone !== this.zone) this.choose(zone);
  }

  private choose(zone: number) {
    this.zone = zone;
    $<HTMLSelectElement>("heat-room").value = String(zone);
    this.listSources();
    this.drawChart();
    this.show();
  }

  private changed() {
    this.stale = true;
    if (this.open) void this.solve();
  }

  private async solve() {
    const run = ++this.run;
    this.stale = false;
    const status = $("heat-status");
    status.textContent = "Working out temperatures";
    $("heat").setAttribute("aria-busy", "true");
    try {
      const days = simulateDays({ ...this.case, road: this.case.road as Side });
      for (;;) {
        await new Promise((r) => setTimeout(r));
        if (run !== this.run) return;
        const step = days.next();
        if (!step.done) continue;
        this.result = step.value;
        break;
      }
      status.textContent = "";
    } catch (error) {
      console.error(error);
      this.result = undefined;
      status.textContent = "These settings could not be worked out, so the colours are off.";
    }
    $("heat").removeAttribute("aria-busy");
    this.view.show(this.open && !!this.result);
    this.drawChart();
    this.show();
  }

  private step = () => Math.min(STEPS - 1, Math.floor((this.hour / 24) * STEPS));

  private show() {
    const r = this.result;
    const k = this.step();
    $("heat-now").textContent = r ? degrees(r.air[k * ZONES.length + this.zone]!) : "";
    $("heat-outside").textContent = r ? degrees(r.outside[k]!) : "";
    $("electricity").hidden = !r || !(this.case.cooling || this.case.fans);
    $("water").textContent = r?.water
      ? `Water a day from the tap, both flats: about ${(Math.round(r.water / 10) * 10).toFixed(0)} litres.`
      : "";
    this.showFan(r?.air[k * ZONES.length + this.zone]);
    this.listParts(r?.gains[k]![this.zone]);
    const mark = document.getElementById("heat-mark");
    if (mark) for (const end of ["x1", "x2"]) mark.setAttribute(end, String(x(this.hour)));
    if (!r) return;
    const { cooling, fans } = r.electricity;
    const uses = [
      this.case.cooling && `AC about ${cooling.toFixed(0)} kWh`,
      this.case.fans && `fans about ${fans.toFixed(0)} kWh`,
    ].filter(Boolean);
    $("electricity").textContent = `Electricity a day, both flats: ${uses.join(", ")}.`;
    this.view.colour(r.air.subarray(k * ZONES.length, (k + 1) * ZONES.length));
    this.view.setFlows(r.flows[k]!);
    this.redraw();
  }

  private showFan(air: number | undefined) {
    const { room, flat } = ZONES[this.zone]!;
    const shown = air !== undefined && this.case.fans && FANS.some((f) => f.room === room);
    $("heat-feels").hidden = !shown;
    if (!shown) return;
    const day = STATIONS.find((s) => s.id === this.case.station)!.seasons[this.case.season];
    const felt = underFan(air, atHour(day.vapour, this.hour) + this.result!.damp[flat][this.step()]!);
    $("heat-feels").textContent = `Feels like ${degrees(felt)} under the fan`;
  }

  private listParts(gains: Gains | undefined) {
    const most = Math.max(100, ...PARTS.map(([key]) => Math.abs(gains?.[key] ?? 0)));
    $("heat-parts").replaceChildren(
      ...PARTS.map(([key, name]) => {
        const watts = Math.round((gains?.[key] ?? 0) / 10) * 10;
        const row = document.createElement("tr");
        const title = document.createElement("th");
        title.scope = "row";
        title.textContent = name;
        const bar = document.createElement("td");
        const fill = document.createElement("i");
        fill.className = watts < 0 ? "cools" : "warms";
        fill.style.width = `${(Math.abs(watts) / most) * 50}%`;
        bar.append(fill);
        const value = document.createElement("td");
        value.textContent = `${watts > 0 ? "+" : ""}${watts || 0} W`;
        row.append(title, bar, value);
        return row;
      }),
    );
  }

  private listSources() {
    const { room, name } = ZONES[this.zone]!;
    let list = this.case.sources.filter((s) => s.room === room);
    if (!list.some((s) => s.id === `${room}-other`)) {
      const other: HeatSource = {
        id: `${room}-other`,
        room,
        name: "Anything else",
        icon: "plus",
        watts: 0,
        hours: [[0, 24]],
      };
      this.case.sources.push(other);
      list = [...list, other];
    }
    $("heat-sources").replaceChildren(
      ...list.map((s) => {
        const row = document.createElement("label");
        const text = document.createElement("span");
        const hours = document.createElement("small");
        hours.textContent = s.hours
          .map(([a, b]) => (b - a === 24 ? "all day" : `${clock(a)} to ${clock(b)}`))
          .join(", ");
        text.append(s.name, hours);
        const input = document.createElement("input");
        input.type = "number";
        input.min = "0";
        input.max = "10000";
        input.step = "10";
        input.value = String(s.watts);
        input.setAttribute("aria-label", `${s.name} in ${name}, watts`);
        input.addEventListener("change", () => {
          s.watts = Math.min(10000, Math.max(0, input.valueAsNumber || 0));
          input.value = String(s.watts);
          this.changed();
        });
        row.append(icon(s.icon), text, input, "W");
        return row;
      }),
    );
  }

  private drawKey() {
    const [low, high] = [SCALE[0]![0], SCALE.at(-1)![0]];
    const bar = document.createElement("i");
    bar.style.background = `linear-gradient(to right in srgb-linear, ${SCALE.map(([, c]) => c).join(", ")})`;
    const arrow = document.createElement("b");
    arrow.style.background = AIR_COLOUR;
    $("heat-key").append(`${low} °C`, bar, `${high} °C`, arrow, "Moving air");
    $("heat-key").setAttribute("role", "img");
    $("heat-key").setAttribute(
      "aria-label",
      `Floor colours run from blue at ${low} °C to red at ${high} °C. Arrows show moving air.`,
    );
  }

  private drawChart() {
    const r = this.result;
    const box = $("heat-chart");
    if (!r) return box.replaceChildren();
    const inside = Array.from({ length: STEPS }, (_, k) => r.air[k * ZONES.length + this.zone]!);
    const outside = [...r.outside];
    const low = Math.floor(Math.min(...inside, ...outside) / 5) * 5;
    const high = Math.ceil(Math.max(...inside, ...outside) / 5) * 5;
    const { width, height, left, right, top, bottom } = CHART;
    const y = (t: number) => top + ((high - t) / (high - low)) * (height - top - bottom);
    const line = (v: number[]) =>
      v
        .map((t, k) => `${k ? "L" : "M"}${x(((k + 0.5) * 24) / STEPS).toFixed(1)} ${y(t).toFixed(1)}`)
        .join("");
    const levels: number[] = [];
    for (let t = low; t <= high; t += high - low > 15 ? 10 : 5) levels.push(t);
    const name = ZONES[this.zone]!.name;
    const span = (v: number[]) => `${degrees(Math.min(...v))} to ${degrees(Math.max(...v))}`;
    box.innerHTML = `
      <div class="key"><span class="room"></span><span class="out">Outside</span></div>
      <svg viewBox="0 0 ${width} ${height}" role="img">
        ${levels.map((t) => `<line class="grid" x1="${left}" x2="${width - right}" y1="${y(t)}" y2="${y(t)}"/><text x="${left - 6}" y="${y(t) + 4}" text-anchor="end">${t}°</text>`).join("")}
        ${[0, 6, 12, 18, 24].map((h) => `<text x="${x(h)}" y="${height - 4}" text-anchor="${h === 0 ? "start" : h === 24 ? "end" : "middle"}">${clock(h === 24 ? 24 : h).replace("00:00", h ? "24:00" : "00:00")}</text>`).join("")}
        <line id="heat-mark" x1="${x(this.hour)}" x2="${x(this.hour)}" y1="${top}" y2="${height - bottom}"/>
        <path class="out" d="${line(outside)}"/><path class="room" d="${line(inside)}"/>
      </svg>`;
    box.querySelector(".key .room")!.textContent = name;
    const svg = box.querySelector("svg")!;
    svg.setAttribute("aria-label", `${name} runs from ${span(inside)}. Outside runs from ${span(outside)}.`);
    const pick = (e: PointerEvent) => {
      const at = svg.getBoundingClientRect();
      const place = ((e.clientX - at.left) / at.width) * width;
      const hour = ((place - left) / (width - left - right)) * 24;
      this.pickHour(Math.min(23.75, Math.max(0, Math.round(hour * 4) / 4)));
    };
    svg.addEventListener("pointerdown", (e) => {
      svg.setPointerCapture(e.pointerId);
      pick(e);
    });
    svg.addEventListener("pointermove", (e) => e.buttons && pick(e));
  }
}

const x = (hour: number) => CHART.left + (hour / 24) * (CHART.width - CHART.left - CHART.right);
