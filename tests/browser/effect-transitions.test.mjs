/**
 * Browser suite for effect transitions on `effect-transitions.html` (`window.transitionProbe`, from
 * `examples/playground/src/demo/effect-transitions-demo.tsx`): `controller.effectTransition`, the built-in transition
 * effects and `Presence` with an effect as its enter and exit, on layers with real controls, under GPU. Pixels are
 * decoded from `#frame` screenshots of the owning GPU canvas.
 *
 * For every built-in effect (and an application's own) the suite proves on the installed GPU that its shaders compile
 * and GPU stays on, that the chain is a byte-exact identity at progress 0, draws nothing at progress 1 and never
 * touches another layer, and that its frames are GPU-only work (no capture, upload or React commit). It then proves
 * the contract of a run: the layer's content is inert while it runs and while a layer that has gone is held, a real
 * click lands on the layer that stayed meanwhile and on the layer itself afterwards, a replaced run of the same effect
 * continues from its progress, refused calls change nothing, reduced motion completes at once with GPU on, a hidden
 * document pauses a run, ordinary DOM keeps the timing and the inert content, and disposal mid-run leaves no
 * resources. Tests marked `strict` use the Vite dev server (React StrictMode); the others use the preview build.
 *
 * Frame coordinates (640x420 at DPR 1): the `keep` panel at (20,20) 200x160, the `card` layer at (250,20) 160x180 and
 * the `stage` layer at (450,20) 160x180, with white between them.
 */
import { test, expect } from "../helpers/current-browser.mjs";
import { developmentURL } from "../helpers/urls.mjs";
import { mkdir, writeFile } from "node:fs/promises";
import { PNG } from "pngjs";
import { evidenceDirectory } from "../helpers/evidence.mjs";

const evidence = evidenceDirectory("effect-transitions");
async function save(name, data) {
  await mkdir(evidence, { recursive: true });
  await writeFile(`${evidence}/${name}.json`, JSON.stringify(data, null, 2));
}
const KEEP = [20, 20, 200, 160], CARD = [250, 20, 160, 180], STAGE = [450, 20, 160, 180];
const EFFECTS = ["dissolve", "burn", "iris", "scan", "mosaic", "exposure", "blinds", "water", "pixelate", "glitch", "genie", "fold", "slide"];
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
const probe = page => page.evaluate(() => window.transitionProbe.state());
/** Opens the page (dev server with StrictMode when `strict`; `dom` skips the automatic enable) and waits for it to rest. */
async function ready(page, { strict = false, dom = false, query = "" } = {}) {
  const flags = [strict ? "strict" : "", dom ? "dom" : "", query].filter(Boolean).join("&");
  await page.goto(`${strict ? developmentURL : ""}/effect-transitions.html${flags ? `?${flags}` : ""}`);
  await page.waitForFunction(() => window.transitionProbe && !window.transitionProbe.state().initializing);
  if (!dom) await page.waitForFunction(() => window.transitionProbe.state().mode === "gpu");
  await page.waitForTimeout(300);
  await page.evaluate(() => window.transitionProbe.settle());
}
/** Settles pending GPU work, then screenshots `#frame` (saved as evidence) and returns the decoded PNG. */
async function pixels(page, name) {
  await page.evaluate(() => window.transitionProbe.settle());
  await mkdir(evidence, { recursive: true });
  return PNG.sync.read(await page.locator("#frame").screenshot({ path: `${evidence}/${name}.png` }));
}
/** The RGBA bytes of a rectangle of the frame. */
function region(png, [x, y, width, height]) {
  const rows = [];
  for (let row = y; row < y + height; row++) rows.push(png.data.subarray((row * png.width + x) * 4, (row * png.width + x + width) * 4));
  return Buffer.concat(rows);
}
/** Counts the bytes that differ between two equal-length buffers. */
const changed = (a, b) => a.reduce((sum, value, index) => sum + (value !== b[index] ? 1 : 0), 0);
const blank = bytes => bytes.every(value => value === 255);
/** Starts a transition on the card and returns how many results there were before it. */
async function run(page, effect, options) {
  return page.evaluate(({ effect, options }) => { const before = window.transitionProbe.state().results.length; window.transitionProbe.run(effect, options); return before; }, { effect, options });
}
/** Waits for the result after the first `count` and returns it. */
async function result(page, count) {
  await page.waitForFunction(count => window.transitionProbe.state().results.length > count, count);
  return (await probe(page)).results[count];
}
/** A real pointer click at the centre of `selector`, wherever the hit lands: an inert control does not take it. */
async function press(page, selector) {
  const box = await page.locator(selector).boundingBox();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
}
/** Asserts that disposal left no GPU or runtime resources. */
function zero(state) {
  expect(Object.values(state.resources).every(value => value === 0)).toBe(true);
  expect(Object.values(state.runtimeResources).every(value => value === 0)).toBe(true);
}

// Each effect, on the GPU: held at progress 0 by a delay it is a byte-exact identity of the whole frame; half way it has
// changed the card and nothing else, in frames that capture, upload and commit nothing; at its end nothing of the card
// is drawn and the rest is untouched; brought back in, the frame is the neutral one again. A shader that failed to
// compile would have returned the page to ordinary DOM: GPU is on throughout.
for (const effect of EFFECTS) test(`${effect}: identity at 0, the card alone changes, nothing at 1, and back, on the GPU`, async ({ page }) => {
  const messages = watch(page);
  await ready(page);
  const neutral = await pixels(page, `${effect}-neutral`);
  expect(blank(region(neutral, CARD))).toBe(false);

  let count = await run(page, effect, { duration: 1000, delay: 50000 });
  // The delay starts once the layer's pass has the effect's shaders; give a compile time to land.
  await page.waitForTimeout(400);
  const held = await pixels(page, `${effect}-progress-0`);
  expect(changed(held.data, neutral.data)).toBe(0);
  expect((await probe(page)).runtimeResources.transitionEffects).toBe(1);
  await page.evaluate(() => window.transitionProbe.cancel());
  expect(await result(page, count)).toMatchObject({ status: "cancelled", reason: "Cancelled" });

  count = await run(page, effect, { duration: 2400 });
  await page.waitForTimeout(400);
  // Twenty frames of the run are GPU-only work: each is drawn, and none captures, uploads, reads back or compiles.
  // (Measured without a screenshot between the two readings: taking one makes the browser repaint the page.)
  const { before, after } = await page.evaluate(async () => {
    const before = window.transitionProbe.state();
    for (let frame = 0; frame < 20; frame++) await new Promise(resolve => requestAnimationFrame(resolve));
    return { before, after: window.transitionProbe.state() };
  });
  for (const key of ["captures", "pixelCopies", "pixelReadbacks", "uploads", "effectShaderCompilations"]) expect(after.metrics[key], key).toBe(before.metrics[key]);
  expect(after.metrics.gpuFrames - before.metrics.gpuFrames).toBeGreaterThanOrEqual(18);
  // One draw a frame, also where an operation's own clock runs: its tick steps the transition and draws for both.
  expect(after.metrics.gpuFrames - before.metrics.gpuFrames, "one draw a frame").toBeLessThanOrEqual(22);
  const clock = state => state.decorativeEffects.find(entry => entry.id === "card").effects.find(entry => entry.time.playing)?.time.seconds;
  if (effect === "water") expect(clock(after) - clock(before), "the ripple's own clock runs during the transition").toBeGreaterThan(0.25);
  else expect(clock(after)).toBe(undefined);
  const middle = await pixels(page, `${effect}-middle`);
  expect(changed(region(middle, CARD), region(neutral, CARD))).toBeGreaterThan(500);
  expect(blank(region(middle, CARD))).toBe(false);
  expect(region(middle, KEEP)).toEqual(region(neutral, KEEP));
  expect(region(middle, STAGE)).toEqual(region(neutral, STAGE));
  expect(await result(page, count)).toMatchObject({ status: "completed", reason: "Finished", effect, direction: "out" });
  const gone = await pixels(page, `${effect}-progress-1`);
  expect(blank(region(gone, CARD))).toBe(true);
  expect(region(gone, KEEP)).toEqual(region(neutral, KEEP));
  expect(region(gone, STAGE)).toEqual(region(neutral, STAGE));
  // The layer that has gone is held: its chain stays, and no frame is asked for.
  const holding = await probe(page);
  expect(holding.mode).toBe("gpu");
  expect(holding.runtimeResources.transitionEffects).toBe(1);
  expect(holding.runtimeResources.controllerFrames).toBe(0);

  count = await run(page, effect, { duration: 200, direction: "in" });
  expect(await result(page, count)).toMatchObject({ status: "completed", reason: "Finished", direction: "in" });
  const back = await pixels(page, `${effect}-back`);
  expect(changed(back.data, neutral.data)).toBe(0);
  const end = await probe(page);
  expect(end.mode).toBe("gpu");
  expect(end.runtimeResources.transitionEffects).toBe(0);
  expect(end.runtimeResources.controllerFrames).toBe(0);
  expect(messages).toEqual([]);
  await save(effect, { compilations: end.metrics.effectShaderCompilations, results: end.results, messages });
});

// While a transition runs, and while a layer that has gone is held, the card's own button takes no click, and a real
// click on the layer that stayed lands and reaches the canvas. Afterwards the card's button takes its click where it is
// drawn.
for (const strict of [false, true]) test(`a running and a held transition keep the content inert, and native hits stay correct strict=${strict}`, async ({ page }) => {
  const messages = watch(page);
  await ready(page, { strict });
  const neutral = await pixels(page, `inert-neutral-${strict}`);
  let count = await run(page, "burn", { duration: 60000 });
  await page.waitForTimeout(300);
  await press(page, "#card-button");
  await expect(page.locator("#card-clicks")).toHaveText("0");
  expect(await page.evaluate(() => document.querySelector("#card-face").inert)).toBe(true);
  await page.locator("#recolour").click();
  await expect(page.locator("#recoloured")).toHaveText("warm");
  await expect.poll(async () => [...region(await pixels(page, `inert-warm-${strict}`), [200, 160, 1, 1])]).toEqual([220, 120, 20, 255]);
  await page.locator("#recolour").click();
  await expect(page.locator("#recoloured")).toHaveText("cool");
  // Cancelled: the card is itself again at once, and takes a click.
  await page.evaluate(() => window.transitionProbe.cancel());
  expect(await result(page, count)).toMatchObject({ status: "cancelled", reason: "Cancelled" });
  expect(await page.evaluate(() => document.querySelector("#card-face").inert)).toBe(false);
  await page.locator("#card-button").click();
  await expect(page.locator("#card-clicks")).toHaveText("1");

  count = await run(page, "iris", { duration: 150 });
  expect(await result(page, count)).toMatchObject({ status: "completed" });
  expect(blank(region(await pixels(page, `inert-held-${strict}`), CARD))).toBe(true);
  await press(page, "#card-button");
  await expect(page.locator("#card-clicks")).toHaveText("1");
  // Cancelling the handle of a completed `out` ends the hold.
  await page.evaluate(() => window.transitionProbe.cancel());
  await page.locator("#card-button").click();
  await expect(page.locator("#card-clicks")).toHaveText("2");
  // The click's commit repainted the card (its count), so compare the layers the click did not touch.
  const end = await pixels(page, `inert-end-${strict}`);
  expect(blank(region(end, CARD))).toBe(false);
  expect(region(end, STAGE)).toEqual(region(neutral, STAGE));
  const state = await probe(page);
  expect(state.mode).toBe("gpu");
  expect(state.runtimeResources.transitionEffects).toBe(0);
  expect(state.results).toHaveLength(2);
  expect(messages).toEqual([]);
});

test("a replaced run of the same effect continues from its progress; another effect, or a plain chain, replaces it", async ({ page }) => {
  await ready(page);
  const neutral = await pixels(page, "continue-neutral");
  let count = await run(page, "blinds", { duration: 2000 });
  await page.waitForTimeout(900);
  // Brought back very slowly from where it was: part of the card is there, neither all nor nothing.
  await run(page, "blinds", { duration: 60000, direction: "in" });
  expect(await result(page, count)).toMatchObject({ status: "cancelled", reason: "Replaced" });
  const partial = await pixels(page, "continue-partial");
  expect(blank(region(partial, CARD))).toBe(false);
  expect(changed(region(partial, CARD), region(neutral, CARD))).toBeGreaterThan(500);
  // Another effect starts an arrival from nothing.
  count = (await probe(page)).results.length;
  await run(page, "exposure", { duration: 60000, direction: "in" });
  expect(await result(page, count)).toMatchObject({ status: "cancelled", reason: "Replaced", effect: "blinds", direction: "in" });
  expect(blank(region(await pixels(page, "continue-other"), CARD))).toBe(true);
  // A plain `setEffects` on the layer takes the chain: the transition reports why it ended.
  count = (await probe(page)).results.length;
  await page.evaluate(() => window.transitionProbe.replace());
  expect(await result(page, count)).toMatchObject({ status: "cancelled", reason: "Validated successor acquired ownership", effect: "exposure" });
  expect(changed((await pixels(page, "continue-end")).data, neutral.data)).toBe(0);
  const state = await probe(page);
  expect(state.mode).toBe("gpu");
  expect(state.runtimeResources.transitionEffects).toBe(0);
  expect(state.runtimeResources.controllerFrames).toBe(0);
});

test("refused calls throw and change nothing", async ({ page }) => {
  await ready(page);
  const neutral = await pixels(page, "refused-neutral");
  const refusals = await page.evaluate(() => {
    const probe = window.transitionProbe;
    return [
      probe.refused("missing", "burn", { duration: 300 }),
      probe.refused("card", "not-defined", { duration: 300 }),
      probe.refused("card", "burn", { duration: 0 }),
      probe.refused("card", "burn", { duration: 300, delay: 60000 }),
      probe.refused("card", "burn", { duration: 300, direction: "both" }),
      probe.refused("card", "burn", { duration: 300, easing: "steps(3)" }),
      probe.refused("card", "burn", { duration: 300, iterations: 2 }),
    ];
  });
  expect(refusals[0]).toMatch(/Unknown Surface/);
  expect(refusals[1]).toMatch(/defineTransitionEffect/);
  for (const refusal of refusals.slice(2)) expect(refusal).toMatch(/Error/);
  const state = await probe(page);
  expect(state.mode).toBe("gpu");
  expect(state.runtimeResources.transitionEffects).toBe(0);
  expect(state.runtimeResources.controllerFrames).toBe(0);
  expect(state.results).toEqual([]);
  expect(changed((await pixels(page, "refused-end")).data, neutral.data)).toBe(0);
  await page.locator("#card-button").click();
  await expect(page.locator("#card-clicks")).toHaveText("1");
});

// `Presence` with an effect as its exit and enter: the children stay mounted, inert, through the exit, the layer shows
// nothing between the end of the exit and the commit that removes them, and the hold ends with that commit. The enter
// brings new children in, interactive at its end.
for (const strict of [false, true]) for (const mode of ["default", "sync"]) {
  test(`Presence exits and enters through an effect mode=${mode} strict=${strict}`, async ({ page }) => {
    const messages = watch(page);
    await ready(page, { strict });
    const neutral = await pixels(page, `presence-neutral-${mode}-${strict}`);
    await page.evaluate(mode => window.transitionProbe.showStage(false, mode), mode);
    await page.waitForTimeout(500);
    const exiting = await pixels(page, `presence-exiting-${mode}-${strict}`);
    expect(changed(region(exiting, STAGE), region(neutral, STAGE))).toBeGreaterThan(500);
    expect(blank(region(exiting, STAGE))).toBe(false);
    expect(region(exiting, CARD)).toEqual(region(neutral, CARD));
    await expect(page.locator("#stage-card")).toHaveCount(1);
    await press(page, "#stage-input");
    expect(await page.evaluate(() => document.activeElement?.id ?? "")).not.toBe("stage-input");
    await page.waitForFunction(() => window.transitionProbe.state().completions.length === 1);
    await expect(page.locator("#stage-card")).toHaveCount(0);
    expect(blank(region(await pixels(page, `presence-gone-${mode}-${strict}`), STAGE))).toBe(true);
    await expect.poll(async () => (await probe(page)).runtimeResources.transitionEffects).toBe(0);

    await page.evaluate(mode => window.transitionProbe.showStage(true, mode), mode);
    await page.waitForFunction(() => window.transitionProbe.state().completions.length === 2);
    await expect(page.locator("#stage-card")).toHaveCount(1);
    const back = await pixels(page, `presence-back-${mode}-${strict}`);
    expect(changed(region(back, STAGE), region(neutral, STAGE))).toBe(0);
    await page.locator("#stage-input").click();
    await expect(page.locator("#stage-input")).toBeFocused();
    await page.keyboard.type("!");
    await expect(page.locator("#stage-input")).toHaveValue("stage!");
    const state = await probe(page);
    expect(state.mode).toBe("gpu");
    expect(state.completions).toEqual([{ status: "completed", reason: "Finished" }, { status: "completed", reason: "Finished" }]);
    expect(state.runtimeResources.transitionEffects).toBe(0);
    expect(state.runtimeResources.controllerFrames).toBe(0);
    expect(messages).toEqual([]);
    await save(`presence-${mode}-${strict}`, { completions: state.completions, messages });
  });
}

test("a Presence shown again mid-exit brings the same children back from where the effect was", async ({ page }) => {
  await ready(page, { query: "duration=3000" });
  const neutral = await pixels(page, "reverse-neutral");
  await page.evaluate(() => window.transitionProbe.showStage(false, "sync"));
  await page.waitForTimeout(1200);
  await page.evaluate(() => { document.querySelector("#stage-input").dataset.same = "yes"; window.transitionProbe.showStage(true, "sync"); });
  // Just after the turn the stage is part there: an arrival from nothing would be blank.
  const turned = await pixels(page, "reverse-turned");
  expect(blank(region(turned, STAGE))).toBe(false);
  expect(changed(region(turned, STAGE), region(neutral, STAGE))).toBeGreaterThan(500);
  await page.waitForFunction(() => window.transitionProbe.state().completions.length === 1);
  expect(await page.evaluate(() => document.querySelector("#stage-input").dataset.same)).toBe("yes");
  expect(changed(region(await pixels(page, "reverse-back"), STAGE), region(neutral, STAGE))).toBe(0);
  const state = await probe(page);
  expect(state.mode).toBe("gpu");
  expect(state.completions).toEqual([{ status: "completed", reason: "Finished" }]);
  expect(state.runtimeResources.transitionEffects).toBe(0);
});

test("reduced motion completes at once, draws nothing of the effect and keeps GPU", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await ready(page);
  const neutral = await pixels(page, "reduced-neutral");
  let count = await run(page, "burn", { duration: 60000 });
  expect(await result(page, count)).toMatchObject({ status: "completed", reason: "Reduced motion" });
  expect(changed((await pixels(page, "reduced-out")).data, neutral.data)).toBe(0);
  // The layer has gone as far as the application is concerned: its content is inert until it is removed or brought back.
  await press(page, "#card-button");
  await expect(page.locator("#card-clicks")).toHaveText("0");
  count = await run(page, "burn", { duration: 60000, direction: "in" });
  expect(await result(page, count)).toMatchObject({ status: "completed", reason: "Reduced motion" });
  await page.locator("#card-button").click();
  await expect(page.locator("#card-clicks")).toHaveText("1");
  // The preference arriving mid-run ends the run the same way.
  await page.emulateMedia({ reducedMotion: "no-preference" });
  count = await run(page, "scan", { duration: 60000 });
  await page.waitForTimeout(200);
  await page.emulateMedia({ reducedMotion: "reduce" });
  expect(await result(page, count)).toMatchObject({ status: "completed", reason: "Reduced motion" });
  const state = await probe(page);
  expect(state.mode).toBe("gpu");
  expect(state.runtimeResources.controllerFrames).toBe(0);
});

// A synthetic `document.hidden` with its event (not real background throttling) pauses a run: it asks for no frame and
// its progress stands still for longer than the run had left, then goes on from there and ends as any run does.
test("a hidden document pauses a run, which goes on from the same progress when the document shows again", async ({ page }) => {
  const messages = watch(page);
  await ready(page);
  const amount = async () => (await probe(page)).decorativeEffects.find(entry => entry.id === "card").effects[0].parameters.amount;
  const count = await run(page, "dissolve", { duration: 1200, easing: "linear" });
  await page.waitForTimeout(350);
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  const paused = await amount();
  expect(paused).toBeGreaterThan(0.1);
  expect(paused).toBeLessThan(0.7);
  const hidden = await probe(page);
  expect(hidden.runtimeResources.controllerFrames).toBe(0);
  await page.waitForTimeout(1500);
  expect(await amount()).toBe(paused);
  const waiting = await probe(page);
  expect(waiting.results.length).toBe(count);
  expect(waiting.metrics.gpuFrames).toBe(hidden.metrics.gpuFrames);
  await page.evaluate(() => { delete document.hidden; document.dispatchEvent(new Event("visibilitychange")); });
  await page.waitForTimeout(150);
  const resumed = await amount();
  expect(resumed).toBeGreaterThan(paused);
  expect(resumed).toBeLessThan(paused + 0.4);
  expect(await result(page, count)).toMatchObject({ status: "completed", reason: "Finished" });
  // The layer that has gone is held without a frame, once the draw of its last write is through.
  await expect.poll(async () => (await probe(page)).runtimeResources.controllerFrames).toBe(0);
  const after = await probe(page);
  expect(after.mode, after.reason).toBe("gpu");
  await save("hidden", { fixture: "Synthetic hidden getter/event, not real background throttling", paused, resumed, hidden: hidden.metrics, waiting: waiting.metrics });
  expect(messages).toEqual([]);
});

test("ordinary DOM keeps the timing and the inert content, and the run goes on to the GPU", async ({ page }) => {
  await ready(page, { dom: true });
  expect((await probe(page)).mode).toBe("dom");
  let count = await run(page, "burn", { duration: 400 });
  await press(page, "#card-button");
  await expect(page.locator("#card-clicks")).toHaveText("0");
  await expect(page.locator("#card-face")).toBeVisible();
  expect(await result(page, count)).toMatchObject({ status: "completed", reason: "Finished" });
  await press(page, "#card-button");
  await expect(page.locator("#card-clicks")).toHaveText("0");
  count = await run(page, "burn", { duration: 200, direction: "in" });
  expect(await result(page, count)).toMatchObject({ status: "completed", reason: "Finished" });
  await page.locator("#card-button").click();
  await expect(page.locator("#card-clicks")).toHaveText("1");
  // A layer held gone in ordinary DOM is gone on the GPU once it is on.
  count = await run(page, "iris", { duration: 100 });
  expect(await result(page, count)).toMatchObject({ status: "completed" });
  await page.evaluate(() => window.transitionProbe.enable());
  await page.waitForFunction(() => window.transitionProbe.state().mode === "gpu");
  await expect.poll(async () => blank(region(await pixels(page, "dom-held-on-gpu"), CARD))).toBe(true);
  expect((await probe(page)).runtimeResources.transitionEffects).toBe(1);
  // Leaving the GPU ends the chain, and the hold with it: the transition had completed, so nothing more is reported.
  await page.evaluate(() => window.transitionProbe.disable());
  await page.locator("#card-button").click();
  await expect(page.locator("#card-clicks")).toHaveText("2");
  expect((await probe(page)).results).toHaveLength(3);
});

test("a return to ordinary DOM mid-run cancels the run with the reason, and disposal mid-run leaves no resources", async ({ page }) => {
  await ready(page);
  let count = await run(page, "mosaic", { duration: 60000 });
  await page.waitForTimeout(300);
  await page.evaluate(() => window.transitionProbe.disable());
  expect(await result(page, count)).toMatchObject({ status: "cancelled", reason: "Ordinary DOM uses static original decoration" });
  await page.locator("#card-button").click();
  await expect(page.locator("#card-clicks")).toHaveText("1");
  await page.evaluate(() => window.transitionProbe.enable());
  await page.waitForFunction(() => window.transitionProbe.state().mode === "gpu");
  count = await run(page, "water", { duration: 60000 });
  await page.waitForTimeout(300);
  await page.evaluate(() => window.transitionProbe.showStage(false, "sync"));
  await page.waitForTimeout(200);
  const state = await page.evaluate(() => window.transitionProbe.dispose());
  zero(state);
  expect(await result(page, count)).toMatchObject({ status: "cancelled", reason: "Disposed" });
});
