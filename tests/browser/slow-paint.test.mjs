/**
 * A native paint that is slow to arrive (`policy-frames.html`, `window.policyProbe`). The browser fires a requested `paint` in its next
 * rendering update, so one that renders no frame for a while (a busy machine, a stalled GPU process) fires none either. That is neither
 * a GPU error nor missing support: core diagnoses it after 1.5 s and waits, and only a browser that renders frames without the paint
 * ends in the ordinary DOM (`paintSlow` in `renderer.ts`).
 *
 * This is a model: a page cannot stop the real browser from rendering. A gate keeps what a rendering update would call from the page
 * instead. While it is closed for paints, no `paint` event reaches core; while it is closed for frames, `requestAnimationFrame` only
 * queues. Opening it hands the queued callbacks to the browser and asks for the paint it owes. A paint event swallowed here takes its
 * `changedElements` with it, which a browser that renders no frame would not lose, so contents are changed by DOM mutations, which core
 * sees itself. The screen shows core's last frame during the wait, as such a browser would.
 */
import { test, expect } from "../helpers/current-browser.mjs";
import { PNG } from "pngjs";
import { previewURL } from "../helpers/urls.mjs";

const BLUE = [30, 100, 220], RED = [240, 30, 60], WHITE = [255, 255, 255], ORANGE = [200, 90, 0];
const healthy = /^Current content=drawable owning WebGPU canvas/, slow = /^GPU paint slow \(no native paint for 1500 ms\)/, slowUpdate = /^GPU update slow/;
const at = (png, x, y) => { const offset = (y * png.width + x) * 4; return [...png.data.subarray(offset, offset + 3)]; };
const shot = async page => PNG.sync.read(await page.screenshot());
const state = page => page.evaluate(() => window.policyProbe.state());
const hit = (page, x, y) => page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.closest("#free-0, #free-1, #free-2, #free-3")?.id ?? null, [x, y]);
/** Waits for a reason with a timer: `requestAnimationFrame` may be closed. */
const reason = (page, start) => page.waitForFunction(start => window.policyProbe.state().reason.startsWith(start), start, { polling: 20, timeout: 10000 });

/** Opens the fixture on the GPU with the gate installed and open. Layer `free-i` is blue, 110 x 110, at x 20 + 200 i, y 220. */
async function open(page) {
  const logs = { errors: [], warnings: [] };
  page.on("pageerror", error => logs.errors.push(String(error)));
  page.on("console", message => { if (message.type() === "error") logs.errors.push(message.text()); else if (message.type() === "warning") logs.warnings.push(message.text()); });
  await page.addInitScript(() => {
    const ask = window.requestAnimationFrame.bind(window), cancel = window.cancelAnimationFrame.bind(window), later = window.setTimeout.bind(window);
    const queued = new Map(), asked = new Map(), closed = { paint: false, frames: false };
    let serial = 0;
    // What the page schedules, for the counts of an ordinary update. `realFrame` is the test's own and is not counted.
    window.scheduledCalls = { frames: 0, timers: 0 };
    window.realFrame = () => new Promise(resolve => ask(resolve));
    window.setTimeout = (...args) => { window.scheduledCalls.timers++; return later(...args); };
    const schedule = (id, callback) => asked.set(id, ask(time => { asked.delete(id); if (closed.frames) queued.set(id, callback); else callback(time); }));
    window.requestAnimationFrame = callback => {
      window.scheduledCalls.frames++;
      const id = ++serial;
      if (closed.frames) queued.set(id, callback); else schedule(id, callback);
      return id;
    };
    window.cancelAnimationFrame = id => { queued.delete(id); if (asked.has(id)) { cancel(asked.get(id)); asked.delete(id); } };
    window.addEventListener("paint", event => { if (closed.paint) event.stopImmediatePropagation(); }, true);
    window.closeGate = (...parts) => { for (const part of parts) closed[part] = true; };
    window.openGate = () => {
      closed.paint = closed.frames = false;
      for (const [id, callback] of queued) schedule(id, callback);
      queued.clear();
      document.getElementById("output").requestPaint();
    };
    // Holds back the results of preparations, as in `slow-successor.test.mjs`.
    const { pushErrorScope, popErrorScope } = GPUDevice.prototype, { drawElementImageToTexture, submit } = GPUQueue.prototype, scopes = [];
    let held;
    window.holdPreparations = () => { held = new Promise(resolve => { window.releasePreparations = () => { held = undefined; resolve(); }; }); };
    GPUDevice.prototype.pushErrorScope = function (filter) { scopes.push({ worked: false }); return pushErrorScope.call(this, filter); };
    const works = original => function (...args) { for (const scope of scopes) scope.worked = true; return original.apply(this, args); };
    GPUQueue.prototype.drawElementImageToTexture = works(drawElementImageToTexture);
    GPUQueue.prototype.submit = works(submit);
    GPUDevice.prototype.popErrorScope = function () {
      const scope = scopes.pop(), result = popErrorScope.call(this), wait = held;
      return !wait || scope?.worked ? result : result.then(error => wait.then(() => error));
    };
  });
  await page.goto(`${previewURL}/policy-frames.html?owned=0`);
  await page.waitForFunction(() => window.policyProbe?.state().mode === "gpu");
  await page.evaluate(() => window.policyProbe.settle());
  return logs;
}
/** Closes the gate for `parts` and gives `free-1` another colour in the same task. */
const paintBehind = (page, ...parts) => page.evaluate(([parts, color]) => {
  window.closeGate(...parts);
  document.getElementById("free-1").style.backgroundColor = color;
}, [parts, `rgb(${ORANGE})`]);
const release = page => page.evaluate(() => { window.openGate(); return window.policyProbe.settle(); });
/** What core did over 30 frames in which nothing of the page changes. */
const rest = page => page.evaluate(async () => {
  const counts = () => { const { captures, uploads, gpuFrames, paintNotifications } = window.policyProbe.state().metrics; return { captures, uploads, gpuFrames, paintNotifications, ...window.scheduledCalls }; };
  for (let index = 0; index < 5; index++) await window.realFrame();
  const before = counts();
  for (let index = 0; index < 30; index++) await window.realFrame();
  const after = counts();
  return Object.fromEntries(Object.keys(before).map(key => [key, after[key] - before[key]]));
});
const still = { captures: 0, uploads: 0, gpuFrames: 0, paintNotifications: 0, frames: 0, timers: 0 };
const zero = resources => expect(Object.entries(resources).filter(([, value]) => value !== 0)).toEqual([]);

test("a browser that renders no frame keeps GPU, and its next frame has fresh pixels and native hits", async ({ page }) => {
  const logs = await open(page);
  await page.evaluate(color => {
    window.closeGate("paint", "frames");
    document.getElementById("free-1").style.backgroundColor = color;
    window.policyProbe.controller.setTransform("free-0", { x: 40 });
  }, `rgb(${ORANGE})`);
  await page.waitForTimeout(2500);
  const waiting = await state(page), during = await shot(page);
  expect(waiting.mode, waiting.reason).toBe("gpu");
  expect(waiting.reason).toMatch(slow);
  expect(waiting.metrics.slowPaints).toBe(1);
  expect(waiting.metrics.slowSuccessors).toBe(0);
  expect(waiting.metrics.admission.slowSteps).toBe(0);
  expect(waiting.resources.paintWaits).toBe(1);
  // The move is drawn in the task that writes it, with its hits; only the content waits for the paint.
  expect([at(during, 320, 320), at(during, 30, 320), at(during, 165, 320)], "the last capture stays").toEqual([BLUE, WHITE, BLUE]);
  expect([await hit(page, 30, 320), await hit(page, 165, 320)]).toEqual([null, "free-0"]);

  await release(page);
  const after = await shot(page), done = await state(page);
  expect(done.mode, done.reason).toBe("gpu");
  expect(done.reason).toMatch(healthy);
  expect(at(after, 320, 320), "the new colour shows").toEqual(ORANGE);
  expect([at(after, 30, 320), at(after, 165, 320)], "the moved layer shows at its place").toEqual([WHITE, BLUE]);
  expect([await hit(page, 30, 320), await hit(page, 165, 320)]).toEqual([null, "free-0"]);
  // Real clicks where the controls are drawn.
  await page.mouse.click(20 + 40 + 25, 238);
  await page.mouse.click(245, 238);
  await expect(page.locator("#free-0-button")).toHaveText("free-0 1");
  await expect(page.locator("#free-1-button")).toHaveText("free-1 1");
  await page.evaluate(() => window.policyProbe.settle());
  expect(await rest(page), "nothing runs at rest").toEqual(still);
  expect((await state(page)).metrics.slowPaints).toBe(1);
  expect(logs.errors).toEqual([]);
  expect(logs.warnings.filter(text => slow.test(text))).toHaveLength(1);
  zero((await page.evaluate(() => window.policyProbe.dispose())).resources);
});

test("settle() outlasts a time without frames that is longer than its limit", async ({ page }) => {
  const logs = await open(page);
  await paintBehind(page, "paint", "frames");
  await page.evaluate(() => { window.policyProbe.settle().then(() => { window.settled = "settled"; }, error => { window.settled = String(error); }); });
  await page.waitForTimeout(4000);
  expect(await page.evaluate(() => window.settled)).toBe(undefined);
  await page.evaluate(() => window.openGate());
  await page.waitForFunction(() => window.settled);
  expect(await page.evaluate(() => window.settled)).toBe("settled");
  expect(at(await shot(page), 320, 320)).toEqual(ORANGE);
  expect((await state(page)).reason).toMatch(healthy);
  expect(logs.errors).toEqual([]);
});

test("the first paint of admission is waited for in the same way", async ({ page }) => {
  const logs = await open(page);
  await page.evaluate(async color => {
    await window.policyProbe.controller.disable();
    document.getElementById("free-1").style.backgroundColor = color;
    // The status is written in the task that moves the root and asks for the paint; the gate closes at its end.
    const status = document.getElementById("status");
    new MutationObserver((_, observer) => { if (status.textContent === "admitting") { observer.disconnect(); window.closeGate("paint", "frames"); } }).observe(status, { childList: true, characterData: true, subtree: true });
    window.policyProbe.controller.enable().then(result => { window.admitted = result; });
  }, `rgb(${ORANGE})`);
  await reason(page, "GPU paint slow");
  // Longer than the limit of `settle()`, which admission waits with.
  await page.waitForTimeout(2500);
  const waiting = await state(page);
  expect(waiting.mode, waiting.reason).toBe("admitting");
  expect(waiting.reason).toMatch(slow);
  expect(waiting.metrics.slowPaints).toBe(1);
  await page.evaluate(() => window.openGate());
  await page.waitForFunction(() => window.admitted);
  await page.evaluate(() => window.policyProbe.settle());
  const done = await state(page);
  expect(done.mode, done.reason).toBe("gpu");
  expect(done.reason).toMatch(healthy);
  expect(at(await shot(page), 320, 320)).toEqual(ORANGE);
  await page.mouse.click(245, 238);
  await expect(page.locator("#free-1-button")).toHaveText("free-1 1");
  expect(logs.errors).toEqual([]);
  zero((await page.evaluate(() => window.policyProbe.dispose())).resources);
});

test("a browser that renders frames without the paint ends in the diagnosed DOM, and enable() returns to the GPU", async ({ page }) => {
  await open(page);
  await paintBehind(page, "paint");
  await page.waitForFunction(() => window.policyProbe.state().mode === "dom", null, { timeout: 10000 });
  await page.waitForFunction(() => window.policyProbe.state().resources.engines === 0);
  const fallen = await state(page);
  expect(fallen.reason).toContain("native paint timed out: none in 30 rendered frames after 1500 ms");
  expect(fallen.metrics.slowPaints).toBe(1);
  expect(fallen.admission.intent).toBe("blocked");
  expect([fallen.resources.paintWaits, fallen.resources.scheduledFrames]).toEqual([0, 0]);
  expect(at(await shot(page), 320, 320), "the DOM shows the change").toEqual(ORANGE);
  await page.locator("#free-1-button").click();
  await expect(page.locator("#free-1-button")).toHaveText("free-1 1");
  await page.evaluate(() => window.openGate());
  const again = await page.evaluate(() => window.policyProbe.controller.enable());
  expect(again.mode, again.reason).toBe("gpu");
  await page.evaluate(() => window.policyProbe.settle());
  expect(at(await shot(page), 320, 320)).toEqual(ORANGE);
  await page.mouse.click(245, 238);
  await expect(page.locator("#free-1-button")).toHaveText("free-1 2");
});

for (const end of ["disable", "dispose"]) test(`${end}() ends the wait`, async ({ page }) => {
  const logs = await open(page);
  await paintBehind(page, "paint", "frames");
  await reason(page, "GPU paint slow");
  const ended = await page.evaluate(end => window.policyProbe.controller[end](), end);
  expect(ended.mode).toBe(end === "disable" ? "dom" : "disposed");
  expect(ended.reason).toMatch(end === "disable" ? /^Explicit disable/ : /^Disposed/);
  expect([ended.resources.paintWaits, ended.resources.scheduledFrames, ended.resources.engines, ended.resources.textures]).toEqual([0, 0, 0, 0]);
  if (end === "disable") {
    await page.evaluate(() => window.openGate());
    expect((await page.evaluate(() => window.policyProbe.controller.enable())).mode).toBe("gpu");
    zero((await page.evaluate(() => window.policyProbe.dispose())).resources);
  } else zero(ended.resources);
  expect(logs.errors).toEqual([]);
});

test("hiding the page ends the wait, and showing it refreshes the layers", async ({ page }) => {
  const logs = await open(page);
  await paintBehind(page, "paint", "frames");
  await reason(page, "GPU paint slow");
  const hidden = await page.evaluate(() => {
    let hidden = true;
    Object.defineProperty(document, "hidden", { configurable: true, get: () => hidden });
    window.show = () => { hidden = false; document.dispatchEvent(new Event("visibilitychange")); };
    document.dispatchEvent(new Event("visibilitychange"));
    return window.policyProbe.state();
  });
  expect(hidden.mode).toBe("gpu");
  expect(hidden.reason, "nothing is awaited").toMatch(healthy);
  expect([hidden.resources.paintWaits, hidden.resources.scheduledFrames]).toEqual([0, 0]);
  await page.waitForTimeout(2000);
  expect((await state(page)).metrics.slowPaints, "a hidden page waits for no paint").toBe(1);
  await page.evaluate(() => { window.show(); window.openGate(); return window.policyProbe.settle(); });
  const shown = await state(page);
  expect(shown.mode, shown.reason).toBe("gpu");
  expect(shown.reason).toMatch(healthy);
  expect(at(await shot(page), 320, 320)).toEqual(ORANGE);
  await page.mouse.click(245, 238);
  await expect(page.locator("#free-1-button")).toHaveText("free-1 1");
  expect(logs.errors).toEqual([]);
});

test("a slow update and a slow paint do not end each other's diagnosis", async ({ page }) => {
  const logs = await open(page);
  // The update is slow first, and the paint arrives first.
  await page.evaluate(() => { window.holdPreparations(); window.policyProbe.extra(true); });
  await page.waitForTimeout(700);
  await paintBehind(page, "paint", "frames");
  await reason(page, "GPU update slow");
  await reason(page, "GPU paint slow");
  await page.evaluate(() => window.openGate());
  await reason(page, "GPU update slow");
  await page.waitForTimeout(100);
  expect(at(await shot(page), 320, 320), "drawn while the update is still prepared").toEqual(ORANGE);
  await page.evaluate(() => { window.releasePreparations(); return window.policyProbe.settle(); });
  expect((await state(page)).reason).toMatch(healthy);
  expect(at(await shot(page), 75, 75)).toEqual(RED);
  // The paint is slow first, and the update is prepared first.
  await page.evaluate(color => { window.closeGate("paint"); document.getElementById("free-1").style.backgroundColor = color; }, `rgb(${BLUE})`);
  await page.waitForTimeout(100);
  await page.evaluate(() => { window.holdPreparations(); document.getElementById("free-2").style.width = "160px"; });
  await page.waitForTimeout(500);
  await page.evaluate(() => window.closeGate("frames"));
  await page.waitForFunction(() => window.policyProbe.state().metrics.slowPaints === 2 && window.policyProbe.state().metrics.slowSuccessors === 2, null, { polling: 20, timeout: 10000 });
  expect((await state(page)).reason).toMatch(slowUpdate);
  await page.evaluate(() => window.releasePreparations());
  await reason(page, "GPU paint slow");
  await release(page);
  const done = await state(page), after = await shot(page);
  expect(done.mode, done.reason).toBe("gpu");
  expect(done.reason).toMatch(healthy);
  expect([at(after, 320, 320), at(after, 575, 320)], "the new colour, and the larger layer").toEqual([BLUE, BLUE]);
  expect(await hit(page, 575, 320)).toBe("free-2");
  expect(await rest(page)).toEqual(still);
  expect(logs.errors).toEqual([]);
});

test("a paint that arrives in time costs nothing more", async ({ page }) => {
  const logs = await open(page);
  const cost = await page.evaluate(async color => {
    const counts = () => { const { captures, uploads, gpuFrames, paintNotifications } = window.policyProbe.state().metrics; return { captures, uploads, gpuFrames, paintNotifications, ...window.scheduledCalls }; };
    for (let index = 0; index < 5; index++) await window.realFrame();
    const before = counts();
    document.getElementById("free-1").style.backgroundColor = color;
    for (let index = 0; index < 30; index++) await window.realFrame();
    const after = counts();
    return Object.fromEntries(Object.keys(before).map(key => [key, after[key] - before[key]]));
  }, `rgb(${ORANGE})`);
  console.log(`one content change: ${JSON.stringify(cost)}`);
  // Measured before slow paints were waited for: the timer is the one of the wait, the frame that of the draw.
  expect(cost).toEqual({ captures: 1, uploads: 1, gpuFrames: 1, paintNotifications: 1, frames: 1, timers: 1 });
  expect(at(await shot(page), 320, 320)).toEqual(ORANGE);
  expect(logs.errors).toEqual([]);
});
