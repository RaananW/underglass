/**
 * `controller.invalidate(id)` captures the layer it names and no other (issue #349), on `runtime.html` with three layers: `primary`
 * rgb(240,30,60) at (40,50) 260x300, `stationary` rgb(20,200,90) at (380,60) 140x100 and `third-layer` rgb(30,100,220) at (400,210)
 * 100x50, on a white 640x420 frame.
 *
 * Core asks for a paint after `invalidate(id)`, and that paint names no changed element when nothing on the page changed. Core used to
 * read an empty list as "unknown" and capture every layer. It now remembers that it asked only for the layers it marked, and captures
 * those. A paint core did not ask for still refreshes every layer it cannot attribute, and a change the browser names is captured as
 * before; the third test proves both with a change no mutation observer sees (an adopted stylesheet).
 */
import { test, expect } from "../helpers/current-browser.mjs";
import { mkdir, writeFile } from "node:fs/promises";
import { PNG } from "pngjs";
import { evidenceDirectory } from "../helpers/evidence.mjs";

const evidence = evidenceDirectory("core-targeted-capture");
const save = async (name, report) => {
  await mkdir(evidence, { recursive: true });
  await writeFile(`${evidence}/${name}.json`, JSON.stringify(report, null, 2));
};
const PRIMARY = [240, 30, 60], STATIONARY = [20, 200, 90], THIRD = [30, 100, 220], ORANGE = [250, 150, 20];
const near = (actual, expected, tolerance = 10) => expected.every((value, index) => Math.abs(actual[index] - value) <= tolerance);

/** Opens `runtime.html`, waits for GPU, adds the third layer and lets everything settle. */
async function open(page) {
  const errors = [];
  page.on("pageerror", error => errors.push(String(error)));
  page.on("console", message => { if (message.type() === "error") errors.push(`console: ${message.text()}`); });
  await page.goto("/runtime.html");
  await page.waitForFunction(() => window.runtimeProbe?.state().mode === "gpu" && !window.runtimeProbe.state().initializing);
  await page.locator("#third").click();
  await page.waitForFunction(() => window.runtimeProbe.state().layers.some(layer => layer.id === "third-layer"));
  await quiet(page);
  return errors;
}
/** Settles, then waits ten frames and settles again, so focus and admission captures are behind us. */
async function quiet(page) {
  await page.evaluate(async () => {
    await window.runtimeProbe.settle();
    for (let i = 0; i < 10; i++) await new Promise(resolve => requestAnimationFrame(resolve));
    await window.runtimeProbe.settle();
  });
}
const captures = page => page.evaluate(() => {
  const { metrics } = window.runtimeProbe.state();
  return { primary: metrics.perLayer.primary.captures, stationary: metrics.perLayer.stationary.captures,
    third: metrics.perLayer["third-layer"].captures, paints: metrics.paintNotifications };
});
const delta = (after, before) => Object.fromEntries(Object.keys(after).map(key => [key, after[key] - before[key]]));
/** Screenshots `#frame` and returns a sampler that takes frame-local CSS pixels. */
async function snap(page) {
  const png = PNG.sync.read(await page.locator("#frame").screenshot());
  const ratio = png.width / 640;
  return (x, y) => { const offset = (Math.round(y * ratio) * png.width + Math.round(x * ratio)) * 4; return [...png.data.subarray(offset, offset + 3)]; };
}
/** GPU is on, every layer shows its own colour, and a real press on `primary` lands on its native control. */
async function healthy(page, colours = { stationary: STATIONARY }) {
  const state = await page.evaluate(() => window.runtimeProbe.state());
  expect(state.mode, state.reason).toBe("gpu");
  const pixel = await snap(page);
  expect(near(pixel(45, 340), PRIMARY), `primary (${pixel(45, 340)})`).toBe(true);
  expect(near(pixel(515, 155), colours.stationary), `stationary (${pixel(515, 155)})`).toBe(true);
  expect(near(pixel(495, 255), THIRD), `third-layer (${pixel(495, 255)})`).toBe(true);
  const before = await page.locator("#count").textContent();
  await page.locator("#count").click();
  await page.evaluate(() => window.runtimeProbe.settle());
  expect(await page.locator("#count").textContent(), "a native press on primary's button").not.toBe(before);
  expect((await page.evaluate(() => window.runtimeProbe.state())).mode).toBe("gpu");
}

test.describe("invalidate(id) captures only the layer it names", () => {
  test.use({ viewport: { width: 900, height: 750 } });

  test("one invalidate of one of three layers captures that layer once and no other; GPU on, pixels fresh, hits native", async ({ page }) => {
    const errors = await open(page);
    const rows = [];
    for (const id of ["primary", "stationary", "third-layer"]) {
      const before = await captures(page);
      await page.evaluate(id => window.runtimeProbe.invalidate(id), id);
      await quiet(page);
      const row = { invalidated: id, ...delta(await captures(page), before) };
      rows.push(row);
      const key = id === "third-layer" ? "third" : id;
      expect(row[key], `${id}: captured once`).toBe(1);
      for (const other of ["primary", "stationary", "third"].filter(name => name !== key)) expect(row[other], `${id}: ${other} not captured`).toBe(0);
    }
    await save("single", rows);
    await healthy(page);
    expect(errors).toEqual([]);
  });

  test("invalidating one layer every frame for 120 frames captures only that layer, at most once a frame; GPU on, pixels fresh, hits native", async ({ page }) => {
    const errors = await open(page);
    const before = await captures(page);
    const frames = await page.evaluate(async () => {
      let frames = 0;
      for (let i = 0; i < 120; i++) {
        window.runtimeProbe.invalidate("stationary");
        await new Promise(resolve => requestAnimationFrame(resolve));
        frames++;
      }
      await window.runtimeProbe.settle();
      return frames;
    });
    const row = { frames, ...delta(await captures(page), before) };
    await save("loop", row);
    expect(row.stationary, "the invalidated layer is captured").toBeGreaterThan(0);
    expect(row.stationary, "at most one capture a frame (and one for the settle)").toBeLessThanOrEqual(frames + 1);
    expect(row.primary, "primary not captured").toBe(0);
    expect(row.third, "third-layer not captured").toBe(0);
    await healthy(page);
    expect(errors).toEqual([]);
  });

  test("a change no observer sees is still captured, with or without a pending invalidate of another layer, and with the page's own requestPaint", async ({ page }) => {
    const errors = await open(page);
    const rows = {};
    // An adopted stylesheet changes `stationary`'s background: no DOM mutation, no event core listens to.
    const restyle = (colour, invalidate, request) => page.evaluate(({ colour, invalidate, request }) => {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(`#stationary { background: rgb(${colour.join(",")}) !important; }`);
      document.adoptedStyleSheets = [sheet];
      if (invalidate) window.runtimeProbe.invalidate(invalidate);
      if (request) document.querySelector("#output").requestPaint();
    }, { colour, invalidate, request });
    const cases = [
      ["browser paint only", ORANGE, undefined, false],
      ["with invalidate of primary in the same task", STATIONARY, "primary", false],
      ["with the page's own requestPaint", ORANGE, undefined, true],
      ["with invalidate of primary and the page's requestPaint", STATIONARY, "primary", true],
    ];
    for (const [name, colour, invalidate, request] of cases) {
      const before = await captures(page);
      await restyle(colour, invalidate, request);
      await quiet(page);
      const row = rows[name] = delta(await captures(page), before);
      expect(row.stationary, `${name}: the restyled layer is captured`).toBeGreaterThan(0);
      expect(row.third, `${name}: third-layer not captured`).toBe(0);
      // At least once: exactly once is the first test's claim, on a quiet page. Here a paint under load can also recapture a layer whose
      // native size or texture slot went stale, which is not the attribution this test is about; the other layer staying at 0 is.
      if (invalidate) expect(row.primary, `${name}: the invalidated layer is captured`).toBeGreaterThanOrEqual(1);
      const pixel = await snap(page);
      expect(near(pixel(515, 155), colour), `${name}: fresh pixels on the restyled layer (${pixel(515, 155)}, expected ${colour})`).toBe(true);
      expect((await page.evaluate(() => window.runtimeProbe.state())).mode).toBe("gpu");
    }
    await save("unobserved-change", rows);
    await healthy(page, { stationary: STATIONARY });
    expect(errors).toEqual([]);
  });
});
