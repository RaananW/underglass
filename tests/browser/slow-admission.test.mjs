/**
 * Browser suite for a slow GPU during admission on `surface.html` (`window.surfaceProbe`). A busy machine or a cold GPU process is slow,
 * which is neither a GPU error nor missing support, so core diagnoses it and goes on (`startupDeadline` in `renderer.ts`). The delivery of
 * a real GPU result is held back here by a gate (`window.__openGate()`), past the 1.5 s diagnosis:
 * - the functional probe's readback (`GPUBuffer.mapAsync`) and the first composition's preparation (`GPUDevice.popErrorScope`): the ordinary
 *   DOM stays presented and interactive, and the surface ends on GPU with fresh pixels and native hits;
 * - an explicit `disable()` ends the wait soon, whatever the GPU does, and a later `enable()` is admitted.
 * A readback that never arrives is `runtime.test.mjs` (*functional readback timeout*), a slow engine request `surface.test.mjs`.
 */
import { test, expect } from "../helpers/current-browser.mjs";
import { PNG } from "pngjs";

const CONTENT_DOM = [30, 100, 220, 255], CONTENT_GPU = [240, 30, 60, 255];
const gates = { "probe readback": ["GPUBuffer", "mapAsync", "Functional admission"], "first preparation": ["GPUDevice", "popErrorScope", "Successor composition preparation"] };

const state = page => page.evaluate(() => window.surfaceProbe.state());
async function pixel(page) {
  const png = PNG.sync.read(await page.locator(".surface-frame").screenshot()), offset = (225 * png.width + 30) * 4;
  return [...png.data.subarray(offset, offset + 4)];
}
/** Opens the page on DOM and starts `enable()` with `type.prototype.method` delivering its results only once the gate opens. */
async function start(page, [type, method, step]) {
  await page.goto("/surface.html?dom");
  await page.waitForFunction(() => window.surfaceProbe && document.querySelector("#count"));
  await page.evaluate(([type, method]) => {
    const prototype = window[type].prototype, original = prototype[method];
    let open;
    const gate = new Promise(resolve => { open = resolve; });
    prototype[method] = function (...args) { return original.apply(this, args).then(value => gate.then(() => value)); };
    window.__openGate = () => { prototype[method] = original; open(); };
    window.__result = undefined;
    void window.surfaceProbe.enable().then(result => { window.__result = result; });
  }, [type, method]);
  await page.waitForFunction(step => window.surfaceProbe.state().reason.startsWith(`GPU admission slow (${step}`), step, { timeout: 30000 });
}

for (const [name, gate] of Object.entries(gates)) test(`a slow ${name} stays on DOM, then ends on GPU`, async ({ page }) => {
  await start(page, gate);
  // Longer than every limit these steps had before.
  await page.waitForTimeout(3500);
  const slow = await state(page);
  expect(slow.mode).toBe("dom");
  expect(slow.initializing).toBe(true);
  expect(slow.reason).toContain("ordinary DOM stays presented and admission continues");
  expect(slow.metrics.admission.slowSteps).toBe(1);
  expect(await page.evaluate(() => window.__result), "enable() is still pending").toBe(undefined);
  expect(await pixel(page), "the ordinary DOM is what shows").toEqual(CONTENT_DOM);
  await page.locator("#count").click();
  await expect(page.locator("#count")).toHaveText("Count 1");

  await page.evaluate(() => window.__openGate());
  await page.waitForFunction(() => window.__result, null, { timeout: 30000 });
  const admitted = await state(page);
  expect(admitted.mode, admitted.reason).toBe("gpu");
  expect(admitted.reason).not.toContain("slow");
  await page.evaluate(() => window.surfaceProbe.settle());
  expect(await pixel(page)).toEqual(CONTENT_GPU);
  const shown = await page.screenshot();
  expect(await page.locator("#count").evaluate(button => { const box = button.getBoundingClientRect(); return button.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)); })).toBe(true);
  await page.locator("#count").click();
  await expect(page.locator("#count")).toHaveText("Count 2");
  await page.evaluate(() => window.surfaceProbe.settle());
  expect((await page.screenshot()).equals(shown), "the update shows").toBe(false);
  expect((await state(page)).mode).toBe("gpu");
  const disposed = await page.evaluate(() => window.surfaceProbe.dispose());
  expect(Object.values(disposed.resources).every(value => value === 0)).toBe(true);
});

for (const [name, gate] of Object.entries(gates)) test(`disable() ends the wait for a slow ${name}`, async ({ page }) => {
  await start(page, gate);
  const ended = await page.evaluate(async () => {
    const started = performance.now();
    await window.surfaceProbe.disable();
    return { after: performance.now() - started, state: window.surfaceProbe.state() };
  });
  expect(ended.state.mode).toBe("dom");
  expect(ended.state.initializing).toBe(false);
  expect(ended.after, "one look at the cancelled step and the teardown's own wait, not the 15 s limit").toBeLessThan(8000);
  expect(await pixel(page)).toEqual(CONTENT_DOM);
  await page.evaluate(() => window.__openGate());
  await page.waitForFunction(() => { const { resources } = window.surfaceProbe.state(); return resources.pendingCleanups === 0 && resources.probeReadbacks === 0 && resources.engines === 0; });
  const again = await page.evaluate(() => window.surfaceProbe.enable());
  expect(again.mode, again.reason).toBe("gpu");
  const disposed = await page.evaluate(() => window.surfaceProbe.dispose());
  expect(Object.values(disposed.resources).every(value => value === 0)).toBe(true);
});
