import { expect, test } from "bun:test";
import { BLINDS, sidesOf } from "../../src/blinds.ts";
import { BLADES, DRAINS, FANS, FOOT_LIGHTS, LIGHTS, PASSAGES, RING_LAMPS } from "../../src/fittings.ts";
import { FURNITURE, furnitureOf } from "../../src/furniture.ts";
import { CEILING, OPENINGS, ROOMS, SHAFT_WALL, WELLS, contains, grow } from "../../src/plan.ts";
import { pillars } from "../../src/nav.ts";
import { WALLS } from "../../src/walls.ts";

const roomsOf = (...kinds: string[]) => ROOMS.filter((r) => kinds.includes(r.kind)).map((r) => r.id);

test("every room people sit, sleep or cook in has a fan, and every room has a light", () => {
  for (const id of roomsOf("bed", "majlis", "garden", "kitchen"))
    expect(FANS.some((f) => f.room === id)).toBe(true);
  for (const r of ROOMS) expect(LIGHTS.some((l) => l.room === r.id)).toBe(true);
});

test("fan blades clear heads, walls and tall furniture", () => {
  expect(BLADES).toBeGreaterThan(2.3);
  for (const f of FANS) {
    const reach = f.size / 2;
    const rect = ROOMS.find((r) => r.id === f.room)!.rects.find(
      (r) => f.x > r.x && f.x < r.x + r.w && f.y > r.y && f.y < r.y + r.d,
    )!;
    const gap = Math.min(f.x - rect.x, rect.x + rect.w - f.x, f.y - rect.y, rect.y + rect.d - f.y) - reach;
    expect(gap).toBeGreaterThan(0.45);
    const tall = FURNITURE.filter((b) => b.z + b.h > BLADES - 0.15);
    for (const b of [...tall, grow(WELLS[0], SHAFT_WALL), WELLS[1]]) {
      const dx = Math.max(b.x - f.x, 0, f.x - b.x - b.w);
      const dy = Math.max(b.y - f.y, 0, f.y - b.y - b.d);
      expect(Math.hypot(dx, dy)).toBeGreaterThan(reach);
    }
  }
});

test("no fan blade passes between a light and the room", () => {
  // The ring shines from all round its well, so a blade near one side of it hides little.
  for (const [lights, least] of [
    [LIGHTS, 1],
    [RING_LAMPS.flat(), 0.5],
  ] as const)
    for (const l of lights)
      for (const f of FANS) {
        const clear = Math.hypot(l.x - f.x, l.y - f.y) - f.size / 2;
        expect(l.z < BLADES - 0.3 || clear > least).toBe(true);
      }
});

test("wall lights sit on solid wall that nothing covers", () => {
  for (const l of LIGHTS) {
    if (!l.faces) continue;
    const [at, along, axis] = l.faces[0] ? [l.x, l.y, "x"] : [l.y, l.x, "y"];
    const wall = WALLS.find((w) => w.axis === axis && w.at === at && along > w.a && along < w.b);
    expect(wall).toBeDefined();
    for (const o of wall!.openings.filter((o) => o.sill < l.z + 0.2))
      expect(along < o.a - 0.15 || along > o.b + 0.15).toBe(true);
    const [x, y] = [l.x + l.faces[0] * 0.17, l.y + l.faces[1] * 0.17];
    for (const b of FURNITURE.filter((b) => b.z + b.h > l.z - 0.2))
      expect(x < b.x - 0.1 || x > b.x + b.w + 0.1 || y < b.y - 0.1 || y > b.y + b.d + 0.1).toBe(true);
    const room = ROOMS.find((r) => r.id === l.room)!;
    expect(room.rects.some((r) => x > r.x && x < r.x + r.w && y > r.y && y < r.y + r.d)).toBe(true);
  }
});

test("every opening into a bedroom or majlis has a blind", () => {
  const rooms = roomsOf("bed", "majlis");
  for (const o of OPENINGS.filter((o) => ["window", "high", "grille"].includes(o.kind))) {
    const { low, high } = sidesOf(o);
    expect(BLINDS.includes(o), o.id).toBe([low, high].some((id) => rooms.includes(id!)));
  }
});

test("the light ring hangs around its well and clear of the shaft", () => {
  RING_LAMPS.forEach((lamps, flat) => {
    for (const l of lamps) {
      expect(contains(WELLS[flat]!, l.x, l.y)).toBe(false);
      expect(contains(grow(WELLS[flat]!, 0.35), l.x, l.y)).toBe(true);
      if (flat) expect(contains(grow(WELLS[0], SHAFT_WALL), l.x, l.y)).toBe(false);
    }
  });
});

test("every wet room and the kitchen has a floor drain that nothing stands on", () => {
  for (const id of roomsOf("wet", "kitchen")) {
    const drain = DRAINS.find((d) => d.room === id)!;
    expect(ROOMS.find((r) => r.id === id)!.rects.some((r) => contains(r, drain.x, drain.y))).toBe(true);
    for (const f of FURNITURE.filter((f) => f.z < 0.3)) expect(contains(f, drain.x, drain.y)).toBe(false);
  }
});

test("the kitchen's wall cupboards leave its windows and pillars clear", () => {
  const hung = FURNITURE.filter((f) => ["cupboard", "plateRack", "hearth"].includes(f.kind));
  for (const f of hung) {
    const [axis, at, a, b] =
      f.back === "A" || f.back === "C" ? ["x", f.x, f.y, f.y + f.d] : ["y", f.y, f.x, f.x + f.w];
    for (const o of OPENINGS.filter((o) => o.axis === axis && Math.abs(o.at - (at as number)) < 0.7)) {
      const beside = (b as number) <= o.a || (a as number) >= o.b;
      expect(beside || f.z + f.h <= o.sill || f.z >= o.head, `${f.kind} and ${o.id}`).toBe(true);
    }
    for (const p of pillars(CEILING))
      expect(f.x < p.x + p.w && f.x + f.w > p.x && f.y < p.y + p.d && f.y + f.d > p.y).toBe(false);
  }
});

test("the plate rack drips into the sink and the hearth reaches past the hob", () => {
  const [rack, sink, hearth, hob] = ["plateRack", "sink", "hearth", "hob"].map((kind) =>
    FURNITURE.find((f) => f.kind === kind)!,
  );
  expect(rack!.x).toBeGreaterThanOrEqual(sink!.x);
  expect(rack!.x + rack!.w).toBeLessThanOrEqual(sink!.x + sink!.w);
  expect(hob!.y - hearth!.y).toBeGreaterThan(0.25);
  expect(hearth!.y + hearth!.d - hob!.y - hob!.d).toBeGreaterThan(0.25);
});

test("each side has a hand basin outside the kitchen", () => {
  const basins = FURNITURE.filter((f) => f.kind === "basin");
  for (const id of ["mens", "womens"]) {
    const { rects } = ROOMS.find((r) => r.id === id)!;
    expect(basins.some((f) => rects.some((r) => contains(r, f.x + f.w / 2, f.y + f.d / 2)))).toBe(true);
  }
});

test("foot lights lead along every passage and stay out of doorways", () => {
  for (const lights of FOOT_LIGHTS)
    for (const id of PASSAGES) expect(lights.some((l) => l.room === id)).toBe(true);
  for (const [flat, l] of FOOT_LIGHTS.flatMap((lights, i) => lights.map((l) => [i as 0 | 1, l] as const))) {
    const [x, y] = [l.x + l.faces[0] * 0.2, l.y + l.faces[1] * 0.2];
    expect(furnitureOf(flat).some((f) => f.z < 0.3 && contains(f, x, y))).toBe(false);
    const [at, along, axis] = l.faces[0] ? [l.x, l.y, "x"] : [l.y, l.x, "y"];
    for (const o of OPENINGS.filter((o) => o.axis === axis && o.at === at && o.sill < 0.4))
      expect(along < o.a - 0.1 || along > o.b + 0.1).toBe(true);
  }
  const hall = FOOT_LIGHTS[0]!.filter((l) => l.room === "hall").map((l) => l.y);
  const marks = [0, ...hall.sort((a, b) => a - b), 5];
  for (let i = 1; i < marks.length; i++) expect(marks[i]! - marks[i - 1]!).toBeLessThan(3.5);
});
