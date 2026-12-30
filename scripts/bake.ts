/** Works out the light the site opens with, in Chrome on this computer's graphics chip. */
import { basename } from "node:path";
import { chromium } from "playwright";
import { packLight } from "../src/render/light-file.ts";
import { houseStamp } from "./house-stamp.ts";

const OUT = "src/opening.light";
if (!(await Bun.file(OUT).exists())) await Bun.write(OUT, "");
const built = await Bun.build({
  entrypoints: ["index.html"],
  define: { "process.env.NODE_ENV": '"production"', BAKING: "true" },
});
const files = new Map(built.outputs.map((o) => [`/${basename(o.path)}`, o]));
const server = Bun.serve({
  port: 0,
  fetch(request) {
    const { pathname } = new URL(request.url);
    const file = files.get(pathname === "/" ? "/index.html" : pathname);
    return file ? new Response(file) : new Response(null, { status: 404 });
  },
});
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--ignore-gpu-blocklist", "--force_high_performance_gpu"],
});
try {
  const page = await browser.newPage({ viewport: { width: 480, height: 360 }, serviceWorkers: "block" });
  await page.goto(server.url.href);
  await page.waitForSelector("canvas[data-light=settled]", { timeout: 90_000 });
  const { n, values } = await page.evaluate(async () => {
    const adapter = await navigator.gpu?.requestAdapter();
    if (!adapter || adapter.info.isFallbackAdapter) throw new Error("Baking needs a graphics chip.");
    const { size, read } = await (
      globalThis as unknown as {
        readLight(): Promise<{
          size: { x: number; y: number; z: number };
          read(k: number, x: number, y: number, z: number): number;
        }>;
      }
    ).readLight();
    const all: number[] = [];
    for (let y = 0; y < size.y; y++)
      for (let z = 0; z < size.z; z++)
        for (let x = 0; x < size.x; x++)
          for (let k = 0; k < 27; k++) all.push(Number(read(k, x, y, z).toPrecision(5)));
    return { n: { ...size }, values: all };
  });
  const file = await packLight(
    n,
    await houseStamp(),
    (k, x, y, z) => values[((y * n.z + z) * n.x + x) * 27 + k]!,
  );
  await Bun.write(OUT, file);
  console.log(`${OUT} ${(file.length / 1024).toFixed(0)} kB`);
} finally {
  await browser.close();
  server.stop(true);
}
