import { expect, test } from "bun:test";
import { houseStamp } from "../../scripts/house-stamp.ts";
import { stampOf } from "../../src/render/light-file.ts";

test("the light the site opens with was made for this house", async () => {
  const file = new Uint8Array(await Bun.file("src/opening.light").arrayBuffer());
  if (stampOf(file) !== (await houseStamp()))
    throw new Error(
      "The house changed since its light was made. Run `bun run bake` and commit src/opening.light.",
    );
  expect(file.length).toBeLessThan(600_000);
});
