/**
 * A structure change on a slow GPU, once GPU presents (`policy-frames.html`, `window.policyProbe`). A new composition is prepared before
 * it is shown, and a busy machine can take long for that, which is neither a GPU error nor missing support: core diagnoses it after
 * 1.5 s and goes on (`stepDeadline` in `renderer.ts`), and the composition on screen stays fresh meanwhile (`refreshPresented`).
 *
 * The gate holds back the result of `GPUDevice.popErrorScope` for preparations only: an error scope in which nothing was uploaded and
 * nothing was submitted. The scopes of native uploads and of draws are delivered as usual.
 */
import { test, expect } from "../helpers/current-browser.mjs";
import { PNG } from "pngjs";
import { previewURL } from "../helpers/urls.mjs";
import { startRecording } from "../helpers/frame-recorder.mjs";

const BLUE = [30, 100, 220], RED = [240, 30, 60], WHITE = [255, 255, 255], ORANGE = [200, 90, 0];
const healthy = /^Current content=drawable owning WebGPU canvas/, slow = /^GPU update slow \(Successor composition preparation over 1500 ms\)/;
const at = (png, x, y) => { const offset = (y * png.width + x) * 4; return [...png.data.subarray(offset, offset + 3)]; };
const shot = async page => PNG.sync.read(await page.screenshot());
const state = page => page.evaluate(() => window.policyProbe.state());
const hit = (page, x, y) => page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.closest("#free-0, #free-1, #free-2, #free-3")?.id ?? null, [x, y]);
/** The part of the page that shows `free-1` (110 x 110 at 220, 220). */
const card = page => page.screenshot({ clip: { x: 220, y: 220, width: 110, height: 110 } });

/** Opens the fixture on the GPU with the gate installed and open. Layer `free-i` is blue, 110 x 110, at x 20 + 200 i, y 220. */
async function open(page) {
  const logs = { errors: [], warnings: [] };
  page.on("pageerror", error => logs.errors.push(String(error)));
  page.on("console", message => { if (message.type() === "error") logs.errors.push(message.text()); else if (message.type() === "warning") logs.warnings.push(message.text()); });
  await page.addInitScript(() => {
    const { pushErrorScope, popErrorScope } = GPUDevice.prototype, { drawElementImageToTexture, submit } = GPUQueue.prototype, scopes = [];
    let gate;
    window.held = 0;
    window.closeGate = () => { gate = new Promise(resolve => { window.openGate = () => { gate = undefined; resolve(); }; }); };
    GPUDevice.prototype.pushErrorScope = function (filter) { scopes.push({ worked: false }); return pushErrorScope.call(this, filter); };
    const works = original => function (...args) { for (const scope of scopes) scope.worked = true; return original.apply(this, args); };
    GPUQueue.prototype.drawElementImageToTexture = works(drawElementImageToTexture);
    GPUQueue.prototype.submit = works(submit);
    GPUDevice.prototype.popErrorScope = function () {
      const scope = scopes.pop(), result = popErrorScope.call(this), closed = gate;
      if (!closed || scope?.worked) return result;
      window.held++;
      return result.then(error => closed.then(() => error));
    };
  });
  await page.goto(`${previewURL}/policy-frames.html?owned=0`);
  await page.waitForFunction(() => window.policyProbe?.state().mode === "gpu");
  await page.evaluate(() => window.policyProbe.settle());
  return logs;
}
/** Closes the gate and makes `change` (page code) in the same task; then waits until the presented layers no longer wait for it (250 ms). */
async function change(page, code) {
  await page.evaluate(code => { window.closeGate(); new Function(code)(); }, code);
  await page.waitForTimeout(400);
}
const paint = (page, color) => page.evaluate(color => { document.getElementById("free-1").style.backgroundColor = color; }, `rgb(${color})`);
const release = page => page.evaluate(() => { window.openGate(); return window.policyProbe.settle(); });
/** What core did over 30 frames in which nothing of the page changes. */
const rest = page => page.evaluate(async () => {
  const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
  const counts = () => { const { captures, uploads, gpuFrames, paintNotifications } = window.policyProbe.state().metrics; return { captures, uploads, gpuFrames, paintNotifications }; };
  for (let index = 0; index < 5; index++) await frame();
  const before = counts();
  for (let index = 0; index < 30; index++) await frame();
  const after = counts();
  return Object.fromEntries(Object.keys(before).map(key => [key, after[key] - before[key]]));
});
const still = { captures: 0, uploads: 0, gpuFrames: 0, paintNotifications: 0 };

test("a slow preparation keeps GPU, and the presented layers keep fresh pixels and native hits", async ({ page }) => {
  const logs = await open(page), original = await card(page);
  expect(await rest(page), "nothing runs at rest").toEqual(still);
  const before = (await state(page)).publication.generation;
  await change(page, `window.policyProbe.extra(true)`);
  // A second change replaces the pending composition: a layer that needs a larger texture.
  await page.evaluate(() => { document.getElementById("free-2").style.width = "160px"; });
  await page.waitForFunction(() => window.policyProbe.state().reason.startsWith("GPU update slow"));
  await page.waitForTimeout(2000);
  const waiting = await state(page);
  expect(waiting.mode, waiting.reason).toBe("gpu");
  expect(waiting.reason).toMatch(slow);
  expect(waiting.metrics.slowSuccessors).toBe(1);
  expect(waiting.metrics.admission.slowSteps).toBe(0);
  expect(waiting.publication.pending).toBe(true);
  expect(waiting.publication.generation, "two compositions were prepared, the second in place of the first").toBe(before + 2);
  expect(await page.evaluate(() => window.held), "both results are held").toBeGreaterThanOrEqual(2);

  // A real click where the control is drawn, a content change and a move, all while the gate is closed.
  await page.mouse.click(245, 238);
  await expect(page.locator("#free-1-button")).toHaveText("free-1 1");
  await page.waitForTimeout(100);
  const clicked = await card(page);
  expect(clicked.equals(original), "the counter's new text shows").toBe(false);
  await paint(page, ORANGE);
  await page.evaluate(() => window.policyProbe.controller.setTransform("free-0", { x: 40 }));
  await page.waitForTimeout(100);
  const during = await shot(page), drawn = await card(page);
  expect(at(during, 320, 320), "the new colour shows").toEqual(ORANGE);
  expect([at(during, 30, 320), at(during, 165, 320)], "the moved layer shows at its place").toEqual([WHITE, BLUE]);
  expect([await hit(page, 30, 320), await hit(page, 165, 320)]).toEqual([null, "free-0"]);
  expect([at(during, 525, 320), at(during, 575, 320)], "the grown layer shows its last capture").toEqual([BLUE, WHITE]);
  expect([await hit(page, 525, 320), await hit(page, 575, 320)]).toEqual(["free-2", null]);
  expect(at(during, 75, 75), "the new layer is not drawn yet").toEqual(WHITE);
  expect(await rest(page), "the wait itself costs nothing").toEqual(still);
  expect((await state(page)).mode).toBe("gpu");

  await release(page);
  const published = await state(page), after = await shot(page);
  expect(published.mode, published.reason).toBe("gpu");
  expect(published.reason).toMatch(healthy);
  expect(published.publication.pending).toBe(false);
  expect((await card(page)).equals(drawn), "the refreshed layer is the same in the new composition").toBe(true);
  expect(at(after, 75, 75)).toEqual(RED);
  expect(at(after, 575, 320)).toEqual(BLUE);
  expect(await hit(page, 575, 320)).toBe("free-2");
  await page.mouse.click(285, 238 + 60);
  await page.mouse.click(245, 238);
  await expect(page.locator("#free-1-button")).toHaveText("free-1 2");
  await page.evaluate(() => window.policyProbe.settle());
  expect((await card(page)).equals(drawn), "and goes on being refreshed").toBe(false);
  expect(await rest(page)).toEqual(still);
  expect(logs.errors).toEqual([]);
  expect(logs.warnings.filter(text => slow.test(text))).toHaveLength(1);
  const disposed = await page.evaluate(() => window.policyProbe.dispose());
  expect(Object.values(disposed.resources).every(value => value === 0), JSON.stringify(disposed.resources)).toBe(true);
});

test("what was written with a new layer before the wait got long shows during it", async ({ page }) => {
  const logs = await open(page);
  await change(page, `window.policyProbe.extra(true); document.getElementById("free-1").style.backgroundColor = "rgb(${ORANGE})"; window.policyProbe.controller.setTransform("free-0", { x: 40 });`);
  const during = await shot(page);
  expect((await state(page)).publication.pending).toBe(true);
  expect([at(during, 320, 320), at(during, 30, 320), at(during, 165, 320)]).toEqual([ORANGE, WHITE, BLUE]);
  expect([await hit(page, 30, 320), await hit(page, 165, 320)]).toEqual([null, "free-0"]);
  await release(page);
  expect(at(await shot(page), 75, 75)).toEqual(RED);
  expect(logs.errors).toEqual([]);
});

test("a layer that left stays as it was until the new composition is prepared, and the others move on", async ({ page }) => {
  const logs = await open(page);
  await page.evaluate(() => { window.policyProbe.extra(true); return window.policyProbe.settle(); });
  await change(page, `window.policyProbe.extra(false); document.getElementById("free-2").style.width = "160px";`);
  await paint(page, ORANGE);
  await page.waitForTimeout(100);
  const during = await shot(page);
  expect(at(during, 75, 75), "no gap where the layer was").toEqual(RED);
  expect(at(during, 320, 320)).toEqual(ORANGE);
  expect(await hit(page, 245, 238)).toBe("free-1");
  await release(page);
  const after = await shot(page);
  expect([at(after, 75, 75), at(after, 320, 320), at(after, 575, 320)]).toEqual([WHITE, ORANGE, BLUE]);
  expect((await state(page)).reason).toMatch(healthy);
  expect(logs.errors).toEqual([]);
});

test("a layer that waits for a new effect keeps its picture and fresh content", async ({ page }) => {
  const logs = await open(page);
  const install = name => `const { controller, define } = window.policyProbe;
    const definition = define({ name: "${name}", geometry: "color", bounds: "layer", interaction: "decorative", capabilities: ["webgpu"], parameters: { amount: { min: 0, max: 1 } }, wgsl: "${name === "green" ? "return vec4f(0.0, 1.0, 0.0, color.a);" : "return vec4f(color.b, color.g, color.r, color.a);"}" });
    controller.setEffects("extra", [{ kind: "custom", definition, bounds: "layer", interaction: "decorative", media: "identity", fallback: "static", parameters: { amount: 1 }, time: { seconds: 0, playing: false } }]);`;
  await page.evaluate(() => { window.policyProbe.extra(true); return window.policyProbe.settle(); });
  await page.evaluate(code => { new Function(code)(); return window.policyProbe.settle(); }, install("green"));
  expect(at(await shot(page), 75, 75)).toEqual([0, 255, 0]);
  await change(page, install("swap"));
  await paint(page, ORANGE);
  await page.waitForTimeout(100);
  const during = await shot(page);
  expect(at(during, 75, 75), "the last picture, not one without an effect").toEqual([0, 255, 0]);
  expect(at(during, 320, 320)).toEqual(ORANGE);
  await release(page);
  expect(at(await shot(page), 75, 75), "the new effect").toEqual([60, 30, 240]);
  expect((await state(page)).mode).toBe("gpu");
  expect(logs.errors).toEqual([]);
});

test("every frame of the change-over shows what was refreshed during the wait", async ({ page }) => {
  const logs = await open(page);
  // The pending composition has a larger texture for free-2, which is back at its old size: the presented one is another texture.
  await change(page, `window.policyProbe.extra(true); document.getElementById("free-2").style.width = "160px";`);
  await page.waitForTimeout(100);
  await page.evaluate(() => { document.getElementById("free-2").style.width = "110px"; });
  await page.waitForTimeout(100);
  await page.evaluate(color => { for (const id of ["free-1", "free-2"]) document.getElementById(id).style.backgroundColor = color; }, `rgb(${ORANGE})`);
  await page.waitForTimeout(100);
  const during = await shot(page);
  expect([at(during, 320, 320), at(during, 525, 320), at(during, 75, 75)]).toEqual([ORANGE, ORANGE, WHITE]);
  const recorder = await startRecording(page, { width: 900, height: 750, dpr: 1 });
  await release(page);
  const frames = [];
  await recorder.until(frame => at(PNG.sync.read(Buffer.from(frame.data, "base64")), 75, 75)[0] > 200 && at(PNG.sync.read(Buffer.from(frame.data, "base64")), 75, 75)[1] < 100, "the new layer");
  for (const frame of await recorder.stop()) frames.push(PNG.sync.read(Buffer.from(frame.data, "base64")));
  const orange = color => color[0] > 150 && color[2] < 60;
  expect(frames.filter(png => !orange(at(png, 320, 320)) || !orange(at(png, 525, 320)))).toHaveLength(0);
  const after = await shot(page);
  expect([at(after, 320, 320), at(after, 525, 320), at(after, 575, 320), at(after, 75, 75)]).toEqual([ORANGE, ORANGE, WHITE, RED]);
  expect((await state(page)).reason).toMatch(healthy);
  expect(logs.errors).toEqual([]);
});

test("a resized output takes its new size during the wait", async ({ page }) => {
  const logs = await open(page);
  await change(page, `document.getElementById("frame").style.width = "880px";`);
  await page.waitForTimeout(100);
  await paint(page, ORANGE);
  await page.waitForTimeout(100);
  const during = await shot(page), waiting = await state(page);
  expect(waiting.publication.pending).toBe(true);
  expect(await page.evaluate(() => document.getElementById("output").width)).toBe(880);
  expect([at(during, 625, 320), at(during, 725, 320), at(during, 740, 320)], "drawn at its size, not stretched").toEqual([BLUE, BLUE, WHITE]);
  expect(at(during, 320, 320)).toEqual(ORANGE);
  expect([await hit(page, 725, 320), await hit(page, 740, 320)]).toEqual(["free-3", null]);
  expect(await rest(page)).toEqual(still);
  await release(page);
  expect(at(await shot(page), 320, 320)).toEqual(ORANGE);
  expect((await state(page)).reason).toMatch(healthy);
  expect(logs.errors).toEqual([]);
});

// A size transition replaces the successor in every frame, without a slow GPU: the gate stays open. It runs for 1.5 s, several times
// the 250 ms after which the presented layers go on without the successor.
for (const [name, from, to] of [["grows", 110, 180], ["shrinks", 180, 110]]) test(`a layer that ${name} in every frame does not capture the unchanged ones again`, async ({ page }) => {
  const logs = await open(page);
  const report = await page.evaluate(async ({ from, to }) => {
    const layer = document.getElementById("free-2"), other = document.getElementById("free-1");
    const size = value => { layer.style.width = layer.style.height = `${value}px`; };
    size(from); await window.policyProbe.settle(); await new Promise(resolve => setTimeout(resolve, 200)); await window.policyProbe.settle();
    const counts = () => { const { perLayer, gpuFrames } = window.policyProbe.state().metrics; return { gpuFrames, ...Object.fromEntries(Object.entries(perLayer).map(([id, { uploads }]) => [id, uploads])) }; };
    layer.style.transition = "width 1500ms linear, height 1500ms linear"; layer.getBoundingClientRect();
    const ended = new Promise(resolve => layer.addEventListener("transitionend", resolve, { once: true })), before = counts();
    let frames = 0, run = true;
    const loop = () => { if (!run) return; other.style.backgroundColor = `rgb(200,${++frames % 200},0)`; requestAnimationFrame(loop); };
    size(to); loop();
    await ended; run = false;
    const after = counts();
    return { frames, ...Object.fromEntries(Object.keys(after).map(key => [key, after[key] - before[key]])) };
  }, { from, to });
  console.log(`a layer that ${name} in every frame: ${JSON.stringify(report)}`);
  expect(report.frames).toBeGreaterThan(40);
  // A dropped frame lets a successor be published on the way, whose paint may capture every layer once: a few times on a busy
  // machine, never in every frame.
  for (const id of ["free-0", "free-3"]) expect(report[id], JSON.stringify(report)).toBeLessThanOrEqual(Math.max(3, Math.floor(report.frames / 5)));
  // Captured by the presented composition once it goes on, or by each successor published before that (one in 250 ms at least).
  expect(report["free-1"], `the changing layer stays fresh: ${JSON.stringify(report)}`).toBeGreaterThan(3);
  // Two draws at most in a frame: the one owed for the last paint and the one of the resize. Measured: 1.3 a frame where the layer
  // grows and 1.2 where it shrinks, and up to 1.5 before this change where it shrank (the only case in which the other layers were
  // captured during a size transition).
  expect(report.gpuFrames, `draws: ${JSON.stringify(report)}`).toBeLessThanOrEqual(Math.ceil(report.frames * 1.7));
  await page.evaluate(() => window.policyProbe.settle());
  expect(at(await shot(page), 420 + to - 5, 220 + to - 5)).toEqual(BLUE);
  expect((await state(page)).mode).toBe("gpu");
  expect(logs.errors).toEqual([]);
});

test("disable() ends the wait", async ({ page }) => {
  await open(page);
  await change(page, `window.policyProbe.extra(true)`);
  await page.waitForFunction(() => window.policyProbe.state().reason.startsWith("GPU update slow"));
  const ended = await page.evaluate(async () => {
    const started = performance.now();
    await window.policyProbe.controller.disable();
    return { after: performance.now() - started, state: window.policyProbe.state() };
  });
  expect(ended.state.mode).toBe("dom");
  expect(ended.state.reason).toMatch(/^Explicit disable/);
  expect(ended.after, "one look and the teardown's own wait, not the 15 s limit").toBeLessThan(5000);
  await page.evaluate(() => window.openGate());
  const again = await page.evaluate(() => window.policyProbe.controller.enable());
  expect(again.mode, again.reason).toBe("gpu");
});

test("a preparation that never finishes ends in the diagnosed DOM", async ({ page }) => {
  await open(page);
  await change(page, `window.policyProbe.extra(true)`);
  await page.waitForTimeout(12000);
  expect((await state(page)).mode, "still waiting").toBe("gpu");
  await page.waitForFunction(() => window.policyProbe.state().mode === "dom", null, { timeout: 10000 });
  const fallen = await state(page);
  expect(fallen.reason).toContain("GPU successor failure: Error: Successor composition preparation timed out after 15000 ms");
  expect(fallen.admission.intent).toBe("blocked");
  await page.locator("#free-1-button").click();
  await expect(page.locator("#free-1-button")).toHaveText("free-1 1");
  await page.waitForTimeout(100);
  expect(at(await shot(page), 75, 75), "the new layer shows in the DOM").toEqual(RED);
});
