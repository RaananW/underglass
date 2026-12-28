/**
 * A React commit that changes only content inside a layer is drawn once (issue #334), on the performance fixture
 * (`performance.html?layers=8&variant=gpu-static`, `examples/playground/src/demo/performance-demo.tsx`): eight cards, the first holding a
 * controlled native input.
 *
 * Each character typed is one commit. The commit's layout effects ask the runtime to reconcile; with no size and no geometry change that
 * reconcile used to ask for a draw of the pixels already on screen, and the paint that uploads the new capture drew again: two draws per
 * character. The reconcile now asks for a draw only when it applied geometry, so the paint's draw is the only one.
 */
import { test, expect } from "../helpers/current-browser.mjs";
import { mkdir, writeFile } from "node:fs/promises";
import { PNG } from "pngjs";
import { evidenceDirectory } from "../helpers/evidence.mjs";

const evidence = evidenceDirectory("core-content-commit");

for (const dpr of [1, 2]) {
  test(`typing into a native input: one draw per character, GPU on, the GPU pixels fresh after every character (DPR ${dpr})`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 900, height: 750 }, deviceScaleFactor: dpr });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", error => errors.push(String(error)));
    page.on("console", message => { if (message.type() === "error") errors.push(`console: ${message.text()}`); });
    try {
      await page.goto("/performance.html?layers=8&variant=gpu-static");
      await page.waitForFunction(() => window.measurement);
      // A blinking caret raises paints of its own between characters; hidden, every paint counted below is a character's.
      await page.addStyleTag({ content: "#measurement-input { caret-color: transparent; }" });
      const input = page.getByLabel("Native input", { exact: true });
      // A real click focuses the native input through its native hit region; focus captures are behind us after the settle.
      await input.click();
      await expect(input).toBeFocused();
      const quiet = () => page.evaluate(async () => {
        await window.measurement.settle();
        for (let i = 0; i < 5; i++) await new Promise(resolve => requestAnimationFrame(resolve));
        await window.measurement.settle();
      });
      await quiet();
      const box = await input.boundingBox();
      // The pixels inside the input, read from a screenshot: in GPU mode the page shows the output canvas. Compared pixel by pixel, not
      // by the amount of ink: past about eight characters the input scrolls its text, and the ink stays the same while the pixels move.
      const field = async () => {
        const png = PNG.sync.read(await page.screenshot());
        const pixels = [];
        for (let y = Math.ceil(box.y * dpr) + 2; y < Math.floor((box.y + box.height) * dpr) - 2; y++) {
          for (let x = Math.ceil(box.x * dpr) + 2; x < Math.floor((box.x + box.width) * dpr) - 2; x++) {
            const offset = (y * png.width + x) * 4;
            pixels.push(png.data[offset] + png.data[offset + 1] + png.data[offset + 2]);
          }
        }
        return pixels;
      };
      const changed = (a, b) => a.reduce((count, value, index) => count + (Math.abs(value - b[index]) > 60 ? 1 : 0), 0);
      const read = () => page.evaluate(() => {
        const state = window.measurement.state();
        return { commits: state.commits, captures: state.metrics.captures, draws: state.metrics.gpuFrames, paints: state.metrics.paintNotifications,
          geometryUpdates: state.metrics.geometryUpdates, mode: state.mode, reason: state.reason };
      });
      const text = "WMWMWMWMWMWM";
      let previous = await field();
      const changes = [];
      // Counted over each character's own frames only: from the key press to four frames later. The settle that follows raises paints of
      // its own, which are not the commit's.
      const row = { dpr, characters: text.length, commits: 0, paints: 0, captures: 0, draws: 0, geometryUpdates: 0, perCharacter: [], changedPixels: changes };
      for (const character of text) {
        // The screenshot raises a paint of its own, whose draw is the next frame callback's: let it pass before counting.
        await page.evaluate(async () => { for (let i = 0; i < 3; i++) await new Promise(resolve => requestAnimationFrame(resolve)); });
        const before = await read();
        await page.keyboard.type(character);
        await page.evaluate(async () => { for (let i = 0; i < 4; i++) await new Promise(resolve => requestAnimationFrame(resolve)); });
        const after = await read();
        const own = Object.fromEntries(["commits", "paints", "captures", "draws", "geometryUpdates"].map(key => [key, after[key] - before[key]]));
        row.perCharacter.push(own);
        for (const key in own) row[key] += own[key];
        await quiet();
        const now = await field();
        const count = changed(previous, now);
        changes.push(count);
        expect(count, `the GPU pixels inside the input change once "${character}" is typed (character ${changes.length})`).toBeGreaterThan(10);
        previous = now;
      }
      const after = await read();
      await mkdir(evidence, { recursive: true });
      await writeFile(`${evidence}/typing-dpr${dpr}.json`, JSON.stringify(row, null, 2));
      expect(after.mode, after.reason).toBe("gpu");
      await expect(input).toHaveValue(text);
      expect(row.commits, "one commit per character").toBe(text.length);
      expect(row.geometryUpdates, "no geometry changed").toBe(0);
      expect(row.paints, "each character raises a paint").toBeGreaterThanOrEqual(text.length);
      expect(row.captures, "each character is captured").toBeGreaterThanOrEqual(text.length);
      // Every draw is a paint's: no draw of the pixels already on screen. (The browser may raise a paint of its own, for example when the
      // input starts scrolling its text; that paint's draw is not a redundant one.)
      expect(row.draws, "no draw without a paint").toBeLessThanOrEqual(row.paints);
      expect(errors).toEqual([]);
    } finally { await context.close(); }
  });
}

// A write that moves no geometry still has its draw: `setTransform` that changes only opacity (`runtime.html`, `primary`
// rgb(240,30,60) at (40,50) 260x300 on a white frame). No settle before the pixels are read: a settle draws on its own and would hide a
// missing draw.
test("an opacity-only setTransform is drawn in its frames: GPU on, fresh pixels, native hits", async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 750 });
  const errors = [];
  page.on("pageerror", error => errors.push(String(error)));
  await page.goto("/runtime.html");
  await page.waitForFunction(() => window.runtimeProbe?.state().mode === "gpu" && !window.runtimeProbe.state().initializing);
  await page.evaluate(() => window.runtimeProbe.settle());
  const sample = async () => {
    const png = PNG.sync.read(await page.locator("#frame").screenshot());
    const ratio = png.width / 640, offset = (Math.round(340 * ratio) * png.width + Math.round(45 * ratio)) * 4;
    return [...png.data.subarray(offset, offset + 3)];
  };
  const near = (actual, expected) => expected.every((value, index) => Math.abs(actual[index] - value) <= 12);
  const frames = () => page.evaluate(async () => { for (let i = 0; i < 3; i++) await new Promise(resolve => requestAnimationFrame(resolve)); });
  for (const [opacity, expected] of [[.5, [248, 143, 158]], [1, [240, 30, 60]], [.25, [251, 199, 206]]]) {
    const before = await page.evaluate(() => window.runtimeProbe.state().metrics.gpuFrames);
    await page.evaluate(opacity => window.runtimeProbe.transform("primary", { opacity }), opacity);
    await frames();
    const state = await page.evaluate(() => window.runtimeProbe.state());
    expect(state.mode, state.reason).toBe("gpu");
    expect(state.metrics.gpuFrames, `opacity ${opacity} is drawn`).toBeGreaterThan(before);
    const pixel = await sample();
    expect(near(pixel, expected), `opacity ${opacity}: ${pixel}, expected ${expected}`).toBe(true);
  }
  const count = await page.locator("#count").textContent();
  await page.locator("#count").click();
  await page.evaluate(() => window.runtimeProbe.settle());
  expect(await page.locator("#count").textContent(), "a native press on primary's button").not.toBe(count);
  expect(errors).toEqual([]);
});
