import { expect, test } from "bun:test";
import { BLADES, FANS, LIGHTS } from "../../src/fittings.ts";
import { FURNITURE } from "../../src/furniture.ts";
import { ROOMS } from "../../src/plan.ts";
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
    for (const b of FURNITURE.filter((b) => b.z + b.h > BLADES - 0.15)) {
      const dx = Math.max(b.x - f.x, 0, f.x - b.x - b.w);
      const dy = Math.max(b.y - f.y, 0, f.y - b.y - b.d);
      expect(Math.hypot(dx, dy)).toBeGreaterThan(reach);
    }
  }
});

test("no fan blade passes between a light and the room", () => {
  for (const l of LIGHTS)
    for (const f of FANS) {
      const clear = Math.hypot(l.x - f.x, l.y - f.y) - f.size / 2;
      expect(l.z < BLADES - 0.3 || clear > 1).toBe(true);
    }
});

test("wall lights sit on solid wall that nothing covers", () => {
  for (const l of LIGHTS) {
    if (!l.faces) continue;
    const [at, along, axis] = l.faces[0] ? [l.x, l.y, "x"] : [l.y, l.x, "y"];
    const wall = WALLS.find((w) => w.axis === axis && w.at === at && along > w.a && along < w.b);
    expect(wall).toBeDefined();
    for (const o of wall!.openings) expect(along < o.a - 0.15 || along > o.b + 0.15).toBe(true);
    const [x, y] = [l.x + l.faces[0] * 0.17, l.y + l.faces[1] * 0.17];
    for (const b of FURNITURE.filter((b) => b.z + b.h > l.z - 0.2))
      expect(x < b.x - 0.1 || x > b.x + b.w + 0.1 || y < b.y - 0.1 || y > b.y + b.d + 0.1).toBe(true);
    const room = ROOMS.find((r) => r.id === l.room)!;
    expect(room.rects.some((r) => x > r.x && x < r.x + r.w && y > r.y && y < r.y + r.d)).toBe(true);
  }
});
