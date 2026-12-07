/**
 * A layer nothing moved costs no native geometry work in a frame that moves others (`policy-frames.html`, `window.policyProbe`:
 * owned layers animate, free ones stand still). Counts core's `getElementTransform` reads per element over 30 frames of motion, with
 * GPU on and real clicks landing on a moved layer, a still one, and a still one once it moves. Then proves the read-back still guards what it guarded: a
 * geometry cleared behind core's back is caught at the next change to the page.
 */
import { test, expect } from "../helpers/current-browser.mjs";

async function ready(page) {
  await page.goto("/policy-frames.html?owned=2");
  await page.waitForFunction(() => window.policyProbe?.state().mode === "gpu");
  await page.evaluate(() => window.policyProbe.settle());
}
/** Clicks layer `id`'s native button, the layer's corner being at (x, y) in the frame, and checks that it counted the click. */
async function click(page, id, x, y) {
  const frame = await page.locator("#frame").boundingBox();
  await page.mouse.click(frame.x + x + 20, frame.y + y + 18);
  await expect(page.locator(`#${id}-button`)).toHaveText(`${id} 1`);
}

test("only the moving layers' geometry is read back while they move", async ({ page }) => {
  await ready(page);
  const report = await page.evaluate(async () => {
    const host = document.querySelector("#output"), original = host.getElementTransform, reads = {};
    const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
    for (const motion of window.policyProbe.motions) motion.play();
    for (let index = 0; index < 5; index++) await frame();
    const before = window.policyProbe.state().metrics;
    host.getElementTransform = function(element) { reads[element.id] = (reads[element.id] ?? 0) + 1; return original.call(this, element); };
    for (let index = 0; index < 30; index++) await frame();
    host.getElementTransform = original;
    const after = window.policyProbe.state();
    return { reads, frames: after.metrics.gpuFrames - before.gpuFrames, updates: after.metrics.geometryUpdates - before.geometryUpdates, mode: after.mode };
  });
  expect(report.mode).toBe("gpu");
  expect(report.frames).toBeGreaterThan(20);
  for (const id of ["owned-0", "owned-1"]) expect(report.reads[id], `${id}: ${JSON.stringify(report)}`).toBeGreaterThan(20);
  for (const id of ["free-0", "free-1", "free-2", "free-3"]) expect(report.reads[id] ?? 0, `${id}: ${JSON.stringify(report)}`).toBe(0);
  // Native hits: a moved layer, held at its far end (60 px right), a still one beside it, then that one once a commit moves it.
  await page.evaluate(() => { for (const motion of window.policyProbe.motions) { motion.pause(); motion.seek(1000); } return window.policyProbe.settle(); });
  await click(page, "owned-0", 20 + 60, 20);
  await click(page, "free-0", 20, 220);
  await page.evaluate(() => { window.policyProbe.shift(30); return window.policyProbe.settle(); });
  await click(page, "free-1", 220 + 30, 220);
  expect((await page.evaluate(() => window.policyProbe.state())).mode).toBe("gpu");
});

test("a geometry cleared behind core's back is caught at the next page change", async ({ page }) => {
  await ready(page);
  const mode = await page.evaluate(async () => {
    const free = document.getElementById("free-0");
    document.querySelector("#output").clearElementGeometry(free);
    free.append(document.createElement("i"));
    await window.policyProbe.settle();
    for (let index = 0; index < 10; index++) await new Promise(resolve => requestAnimationFrame(resolve));
    return window.policyProbe.state();
  });
  expect(mode.mode).toBe("dom");
  expect(mode.reason).toMatch(/geometry/i);
});
