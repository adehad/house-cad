import { STAMP_LENGTH } from "../src/render/light-file.ts";

/** Changes whenever the code that shapes, paints or lights the house does, but not with comments or layout. */
export async function houseStamp(): Promise<string> {
  const built = await Bun.build({
    entrypoints: ["src/render/scene.ts"],
    external: ["three", "three/*"],
    target: "browser",
    minify: true,
  });
  const hash = new Bun.CryptoHasher("sha256");
  for (const o of built.outputs) if (o.kind === "entry-point") hash.update(await o.arrayBuffer());
  return hash.digest("hex").slice(0, STAMP_LENGTH);
}
