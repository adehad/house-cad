import { rm } from "node:fs/promises";
import { basename } from "node:path";

await rm("dist", { recursive: true, force: true });
const define = { "process.env.NODE_ENV": '"production"' };
const page = await Bun.build({ entrypoints: ["index.html"], outdir: "dist", minify: true, define });

const files = page.outputs.map((o) => basename(o.path)).filter((f) => f !== "index.html");
const hash = new Bun.CryptoHasher("sha256");
for (const o of page.outputs) hash.update(await o.arrayBuffer());

await Bun.build({
  entrypoints: ["src/sw.ts"],
  outdir: "dist",
  minify: true,
  define: {
    ...define,
    FILES: JSON.stringify(["./", ...files.map((f) => `./${f}`)]),
    VERSION: JSON.stringify(hash.digest("hex").slice(0, 12)),
  },
});
for (const o of page.outputs) console.log(basename(o.path), `${(o.size / 1024).toFixed(0)} kB`);
