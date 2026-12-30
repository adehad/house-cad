import { expect, test } from "bun:test";
import { DataUtils } from "three";
import { packLight, stampOf, unpackLight } from "../../src/render/light-file.ts";

const n = { x: 5, y: 4, z: 6 };
/** A lamp in one corner, with every coefficient different. */
const light = (k: number, x: number, y: number, z: number) => {
  const mean = (0.5 + 0.3 * (k % 3)) / (1 + x * x + y + z);
  return k < 3 ? mean : mean * Math.sin(k + x * 0.3 + z * 0.2) * 0.8;
};

test("light survives being packed and unpacked", async () => {
  const file = await packLight(n, "0123456789abcdef", light);
  expect(stampOf(file)).toBe("0123456789abcdef");
  const atlas = await unpackLight(file, n, 1);
  const slice = n.x * n.y * 4;
  const at = (k: number, x: number, y: number, z: number) =>
    DataUtils.fromHalfFloat(atlas[((k >> 2) * (n.z + 2) + 1 + z) * slice + (y * n.x + x) * 4 + (k & 3)]!);
  for (let k = 0; k < 27; k++)
    for (let z = 0; z < n.z; z++)
      for (let y = 0; y < n.y; y++)
        for (let x = 0; x < n.x; x++) {
          const mean = light(k % 3, x, y, z);
          expect(Math.abs(at(k, x, y, z) - light(k, x, y, z)) / mean).toBeLessThan(k < 3 ? 0.03 : 0.1);
        }
  // Smooth sampling reads past the first and last slice.
  expect(at(0, 2, 1, -1)).toBe(at(0, 2, 1, 0));
  expect(at(26, 2, 1, n.z)).toBe(at(26, 2, 1, n.z - 1));
});

test("light for a grid of another size is refused", async () => {
  const file = await packLight(n, "0123456789abcdef", light);
  await expect(unpackLight(file, { ...n, x: 6 }, 1)).rejects.toThrow();
});
