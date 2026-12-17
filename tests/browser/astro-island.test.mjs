/**
 * Browser test of the Astro example (`fixtures/astro-island`, the guide page `docs/guide/astro.md`): an Underglass
 * React application started from a `client:only="react"` island. It builds the static site with Astro, serves it
 * from 127.0.0.1 (a secure context, which WebGPU needs) and checks that
 * - the island mounts the application into the page's own frame, which is outside the island's React root, as
 *   `createCanvasHosts` requires: the frame holds exactly the three hosts;
 * - in plain DOM the original controls work;
 * - Enable GPU (the island's button) admits GPU presentation, a real click lands on the original button in the
 *   canvas, and GPU stays on through the update it causes.
 */
import { test, expect } from "../helpers/current-browser.mjs";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../fixtures/astro-island/", import.meta.url));
const dist = new URL("../../fixtures/astro-island/dist/", import.meta.url);
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml" };
let server;
let origin;

test.beforeAll(async () => {
  test.setTimeout(180000);
  process.env.ASTRO_TELEMETRY_DISABLED = "1";
  const { build } = await import("astro");
  await build({ root, logLevel: "error", telemetry: false });
  server = createServer(async (request, response) => {
    const path = new URL(request.url, "http://127.0.0.1").pathname;
    const file = new URL(`.${path.endsWith("/") ? `${path}index.html` : path}`, dist);
    try {
      const body = await readFile(file);
      response.writeHead(200, { "content-type": types[extname(file.pathname)] ?? "application/octet-stream" });
      response.end(body);
    } catch {
      response.writeHead(404);
      response.end();
    }
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  origin = `http://127.0.0.1:${server.address().port}`;
});

test.afterAll(async () => {
  await new Promise(resolve => server?.close(resolve) ?? resolve());
});

/**
 * Collects console warnings and errors and uncaught page errors, except Chrome's notice that WebGPU ignores
 * `powerPreference` on Windows (crbug.com/369219127), which every GPU page logs there.
 */
function watch(page) {
  const messages = [];
  page.on("console", message => {
    if ((message.type() === "warning" || message.type() === "error") && !/powerPreference/.test(message.text())) messages.push(`${message.type()}: ${message.text()}`);
  });
  page.on("pageerror", error => messages.push(`pageerror: ${error.message}`));
  return messages;
}

/** Opens the example and waits for the island to have mounted the application. */
async function open(page) {
  await page.goto(`${origin}/`);
  await page.waitForFunction(() => window.astroIsland);
  await expect(page.locator("#enable-gpu")).toBeEnabled();
}

test("Astro island mounts Underglass into the page's frame, outside its own React root, and works in plain DOM", async ({ page }) => {
  const messages = watch(page);
  await open(page);
  // The frame holds the three hosts and nothing else; no island is its ancestor.
  expect(await page.locator("#stage").evaluate(frame => [...frame.children].map(node => node.localName))).toEqual(["canvas", "div", "div"]);
  expect(await page.locator("#stage").evaluate(frame => frame.closest("astro-island") === null)).toBe(true);
  await expect(page.locator("#mode")).toHaveText("dom");

  // The original controls are live React controls.
  await page.locator("#name").fill("Grace");
  await page.locator("#save").click();
  await expect(page.locator("#saved")).toHaveText("Saved 1 times as Grace");
  expect(messages).toEqual([]);
});

test("Astro island enables GPU presentation and real clicks reach the original controls", async ({ page }) => {
  const messages = watch(page);
  await open(page);
  await page.locator("#enable-gpu").click();
  await expect(page.locator("#mode")).toHaveText("gpu");
  const admitted = await page.evaluate(() => window.astroIsland.state());
  expect(admitted.mode, admitted.reason).toBe("gpu");

  // A real pointer click at the Save button's centre, after checking the browser hits that element there.
  const centre = await page.locator("#save").evaluate(node => {
    const rect = node.getBoundingClientRect();
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
  });
  expect(await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.id, centre)).toBe("save");
  await page.mouse.click(centre.x, centre.y);
  await expect(page.locator("#saved")).toHaveText("Saved 1 times as Ada");
  const after = await page.evaluate(() => window.astroIsland.state());
  expect(after.mode, after.reason).toBe("gpu");
  expect(messages).toEqual([]);
});
