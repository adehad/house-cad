import type { Color } from "three";

/**
 * Share of soft light that gets through a row of bent slats, by following rays between two of
 * them as they bounce. No straight ray passes, so the colour of the slats decides the answer.
 */
export function slatLight({ spacing, leg }: { spacing: number; leg: number }, paint: Color): number {
  const albedo = 0.2126 * paint.r + 0.7152 * paint.g + 0.0722 * paint.b;
  let seed = 1;
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const rays = 4000;
  let through = 0;
  for (let i = 0; i < rays; i++) {
    // Slat k follows x = |y - leg| + k * spacing, and light enters at y = 0.
    let [x, y] = [leg + random() * spacing, 0];
    let dx = 2 * random() - 1;
    let dy = Math.sqrt(1 - dx * dx);
    for (let light = 1; light > 1e-4; light *= albedo) {
      let near = Infinity;
      let normal: [number, number] = [0, 0];
      for (const k of [0, 1])
        for (const bend of [-1, 1]) {
          const t = (bend * (y - leg) + k * spacing - x) / (dx - bend * dy);
          const at = y + dy * t;
          const onSlat = bend < 0 ? at >= 0 && at <= leg : at >= leg && at <= 2 * leg;
          if (t < 1e-7 || t >= near || !onSlat) continue;
          near = t;
          const side = k ? -Math.SQRT1_2 : Math.SQRT1_2;
          normal = [side, -bend * side];
        }
      if (near === Infinity) {
        if (dy > 0) through += light;
        break;
      }
      x += dx * near + normal[0] * 1e-6;
      y += dy * near + normal[1] * 1e-6;
      const tilt = 2 * random() - 1;
      const up = Math.sqrt(1 - tilt * tilt);
      dx = normal[0] * up - normal[1] * tilt;
      dy = normal[1] * up + normal[0] * tilt;
    }
  }
  return through / rays;
}
