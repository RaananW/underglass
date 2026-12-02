/**
 * One draw measures the frame size and each layer's matrix and clip once (issue #333), and a change between draws is
 * never drawn or hit-tested from an earlier draw's measurement. On `runtime.html`: `primary` rgb(240,30,60) at (40,50)
 * 260x300 holding the native button `#count`, on a white 640x420 frame.
 *
 * `primary` moves every frame for 40 frames, then the frame itself narrows and the layer moves again. After each step
 * the GPU pixels are at the new place, the old place is white, a real press at the moved button lands on it, and GPU
 * stays on. Each frame of the motion is a draw of its own, so a measurement kept past its draw would show the layer
 * where an earlier frame put it.
 */
import { test, expect } from "../helpers/current-browser.mjs";
import { PNG } from "pngjs";

const PRIMARY = [240, 30, 60], WHITE = [255, 255, 255];
const near = (actual, expected, tolerance = 10) => expected.every((value, index) => Math.abs(actual[index] - value) <= tolerance);

for (const dpr of [1, 2]) {
  test(`a layer moved every frame and a resized frame are drawn and hit where they are now (DPR ${dpr})`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 900, height: 750 }, deviceScaleFactor: dpr });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", error => errors.push(String(error)));
    page.on("console", message => { if (message.type() === "error") errors.push(`console: ${message.text()}`); });
    try {
      await page.goto("/runtime.html");
      await page.waitForFunction(() => window.runtimeProbe?.state().mode === "gpu" && !window.runtimeProbe.state().initializing);
      await page.evaluate(() => window.runtimeProbe.settle());
      const button = await page.locator("#count").boundingBox();
      /** Screenshots `#frame` and returns a sampler that takes frame-local CSS pixels. */
      const snap = async () => {
        const frame = await page.locator("#frame").boundingBox();
        const png = PNG.sync.read(await page.locator("#frame").screenshot());
        const ratio = png.width / frame.width;
        return (x, y) => { const offset = (Math.round(y * ratio) * png.width + Math.round(x * ratio)) * 4; return [...png.data.subarray(offset, offset + 3)]; };
      };
      /** `primary` drawn at (40 + x, 50 + y), white where it was, and a press on the moved button lands on it. */
      const placed = async (x, y, label) => {
        const state = await page.evaluate(() => window.runtimeProbe.state());
        expect(state.mode, `${label}: ${state.reason}`).toBe("gpu");
        const pixel = await snap();
        expect(near(pixel(40 + x + 5, 50 + y + 290), PRIMARY), `${label}: drawn at its new place (${pixel(40 + x + 5, 50 + y + 290)})`).toBe(true);
        expect(near(pixel(40 + x - 5, 50 + y + 150), WHITE), `${label}: its old place is white (${pixel(40 + x - 5, 50 + y + 150)})`).toBe(true);
        const before = await page.locator("#count").textContent();
        await page.mouse.click(button.x + x + button.width / 2, button.y + y + button.height / 2);
        await page.evaluate(() => window.runtimeProbe.settle());
        expect(await page.locator("#count").textContent(), `${label}: a native press on the moved button`).not.toBe(before);
      };
      const drawn = await page.evaluate(async () => {
        const probe = window.runtimeProbe, start = probe.state().metrics.gpuFrames;
        for (let i = 1; i <= 40; i++) {
          await new Promise(resolve => requestAnimationFrame(resolve));
          probe.transform("primary", { x: i * 2, y: i });
        }
        await probe.settle();
        return probe.state().metrics.gpuFrames - start;
      });
      expect(drawn, "a draw for each frame of the motion").toBeGreaterThanOrEqual(40);
      await placed(80, 40, "after 40 frames of motion");
      // The frame narrows: its size is measured again, and the layer moves back in the same frames.
      await page.evaluate(async () => {
        document.querySelector("#frame").style.width = "600px";
        for (let i = 0; i < 2; i++) await new Promise(resolve => requestAnimationFrame(resolve));
        window.runtimeProbe.transform("primary", { x: 30, y: 10 });
        await window.runtimeProbe.settle();
      });
      await placed(30, 10, "after the frame narrowed");
      expect(errors).toEqual([]);
    } finally { await context.close(); }
  });
}
