import { afterAll, beforeAll, expect, test } from "bun:test";
import { chromium, type Browser, type Page } from "playwright";
import { ROOF, ROOMS } from "../../src/plan.ts";

const PORT = process.env.PORT ?? "4199";
const URL = `http://localhost:${PORT}/`;
let browser: Browser;
let server: Bun.Subprocess;

beforeAll(async () => {
  server = Bun.spawn(["bun", "scripts/serve.ts", "dist"], { env: { ...process.env, PORT }, stdout: "pipe" });
  await (server.stdout as ReadableStream).getReader().read();
  browser = await chromium.launch({
    channel: "chrome",
    args: [
      "--ignore-gpu-blocklist",
      "--enable-unsafe-swiftshader",
      ...(process.env.BROWSER_ARGS?.split(" ") ?? []),
    ],
  });
}, 30_000);
afterAll(async () => {
  await browser?.close();
  server?.kill();
});

const drawn = (page: Page) => page.waitForSelector("canvas[data-ready]", { timeout: 25_000 });

async function open() {
  const page = await (
    await browser.newContext({ reducedMotion: "reduce", viewport: { width: 480, height: 360 } })
  ).newPage();
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(URL);
  await drawn(page);
  return { page, errors };
}

const enter = async (page: Page, room: string) => {
  await page.click("[popovertarget=rooms]");
  await page.getByRole("button", { name: room, exact: true }).first().click();
};

test("the room list opens every room and nothing throws", async () => {
  const { page, errors } = await open();
  for (const room of ROOMS) {
    await enter(page, room.name);
    await page.waitForFunction(
      (name) => document.getElementById("place")!.textContent!.startsWith(name),
      room.name,
    );
  }
  expect(errors).toEqual([]);
}, 60_000);

test("the floor plan opens on the visitor's floor and leads to the others", async () => {
  const { page } = await open();
  const pick = async (floor: string, place: string) => {
    await page.click("[popovertarget=rooms]");
    await page.selectOption("#map-floor", floor);
    await page.getByRole("button", { name: place, exact: true }).click();
  };
  const place = (text: string) =>
    page.waitForFunction((t) => document.getElementById("place")!.textContent === t, text);
  await pick("flat2", "Women's majlis");
  await place("Women's majlis, Flat 2");
  await page.click("[popovertarget=rooms]");
  expect(await page.inputValue("#map-floor")).toBe("flat2");
  expect(await page.textContent("#map [aria-current]")).toBe("Women's majlis");
  await page.keyboard.press("Escape");
  await pick("roof", "Women's entrance");
  await page.waitForFunction(
    (roof) => document.getElementById("view")!.dataset["at"]!.endsWith(roof),
    ROOF.toFixed(2),
  );
  await pick("ground", "Ground floor garden");
  await place("Ground floor garden");
}, 60_000);

test("a wheelchair user takes the lift to the roof", async () => {
  const { page } = await open();
  await page.click("[data-mode=wheelchair]");
  await enter(page, "Men's entrance");
  await page.click("[data-level=roof]");
  await page.waitForSelector('[data-level=roof][aria-pressed="true"]');
  const height = await page.$eval("#view", (c) => Number((c as HTMLElement).dataset["at"]!.split(",")[2]));
  expect(height).toBe(ROOF);
}, 60_000);

test("the site loads again with the network off", async () => {
  const { page } = await open();
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await page.context().setOffline(true);
  await page.reload();
  await drawn(page);
}, 60_000);

test("adding a heat source warms its room", async () => {
  const { page, errors } = await open();
  await page.setViewportSize({ width: 1000, height: 700 });
  await enter(page, "Bedroom 1");
  await page.click("#heat-button");
  const settled = () =>
    page.waitForFunction(
      () => !document.querySelector("#heat[aria-busy]") && document.getElementById("heat-now")!.textContent,
    );
  const reading = async () => parseFloat((await page.textContent("#heat-now"))!);
  await settled();
  const before = await reading();
  await page.getByLabel("Anything else in Bedroom 1, watts").fill("2000");
  await page.keyboard.press("Tab");
  await settled();
  expect(await reading()).toBeGreaterThan(before + 1);
  expect(errors).toEqual([]);
}, 60_000);
