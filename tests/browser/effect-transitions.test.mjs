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
 * The last tests are of `controller.effectHandover`, from the `card` layer to the `next` layer: both layers are
 * written in the same frames on one clock, in frames that capture and upload nothing and are drawn once; the layer that
 * leaves ends blank and held, the one that arrives ends as it is with its native hits; an offset brings the one in when
 * the other has gone; `cancel` leaves both as they are, a run ended from outside leaves the other running, the reverse
 * handover turns both round, refused calls change neither layer, and reduced motion, a hidden document and ordinary DOM
 * behave as for one run. `?stacked` puts `next` exactly over `card`, as a page that takes another's place, and `?late`
 * mounts `next` in the task that hands over to it.
 *
 * Frame coordinates (640x420 at DPR 1): the `keep` panel at (20,20) 200x160, the `card` layer at (250,20) 160x180,
 * the `stage` layer at (450,20) 160x180 and the `next` layer at (250,220) 160x180, with white between them.
 */
import { test, expect } from "../helpers/current-browser.mjs";
import { developmentURL } from "../helpers/urls.mjs";
import { mkdir, writeFile } from "node:fs/promises";
import { PNG } from "pngjs";
import { evidenceDirectory } from "../helpers/evidence.mjs";
import { startRecording, layerRuns } from "../helpers/frame-recorder.mjs";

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
/** The `next` layer, which a handover brings in while `card` goes out. */
const NEXT = [250, 220, 160, 180];
/** Starts a handover between two layers and returns how many results there were before it. */
async function handover(page, from, to, effect, options) {
  return page.evaluate(({ from, to, effect, options }) => {
    const before = window.transitionProbe.state().results.length;
    window.transitionProbe.handover(from, to, effect, options);
    return before;
  }, { from, to, effect, options });
}
/** The `amount` of the first operation of the chains on `card` and `next` (`undefined` for a layer without one). */
const amounts = page => page.evaluate(() => ["card", "next"].map(id => window.transitionProbe.state().decorativeEffects.find(entry => entry.id === id)?.effects[0].parameters.amount));
/** Whether the faces of `card` and `next` are inert. */
const inert = page => page.evaluate(() => ["#card-face", "#next-face"].map(selector => document.querySelector(selector).inert));
/** Captures frames (saved as `name`) until one satisfies `accept`, and returns it. */
async function until(page, name, accept) {
  for (const deadline = Date.now() + 15000; ;) {
    const png = await pixels(page, name);
    if (accept(png)) return png;
    if (Date.now() > deadline) throw new Error(`No frame satisfied ${name}`);
  }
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

/** Holds the page's clock, which a transition reads every frame, until `release`: a run then moves only as `exitTo` moves the clock. */
const hold = page => page.evaluate(() => {
  const real = performance.now.bind(performance), own = { at: real(), lost: 0 };
  performance.now = () => own.at ?? real() - own.lost;
  window.heldClock = { advance: ms => { own.at += ms; }, release: () => { own.lost = real() - own.at; own.at = undefined; } };
});
/** Where the stage's exit is: the effect's progress, whether the children are mounted and how many runs have ended. */
const exit = page => page.evaluate(() => {
  const state = window.transitionProbe.state();
  return { progress: state.decorativeEffects.find(entry => entry.id === "stage")?.effects[0].parameters.amount, mounted: !!document.querySelector("#stage-card"), ended: state.completions.length };
});
/** Moves the held clock on, a little each frame, until the stage's exit has reached `progress`. */
const exitTo = (page, progress) => page.waitForFunction(progress => {
  if (window.transitionProbe.state().decorativeEffects.find(entry => entry.id === "stage")?.effects[0].parameters.amount >= progress) return true;
  window.heldClock.advance(10);
  return false;
}, progress);

// `Presence` with an effect as its exit and enter: the children stay mounted, inert, through the exit, the layer shows
// nothing between the end of the exit and the commit that removes them, and the hold ends with that commit. The enter
// brings new children in, interactive at its end. The exit is looked at by its progress, with the clock held, so a slow
// screenshot is still one of the middle of it; the burn has eaten the whole stage from a progress of about 0.9. Every frame of a
// moving exit is recorded below ("no frame shows a Presence's children again").
for (const strict of [false, true]) for (const mode of ["default", "sync"]) {
  test(`Presence exits and enters through an effect mode=${mode} strict=${strict}`, async ({ page }) => {
    const messages = watch(page);
    await ready(page, { strict });
    const neutral = await pixels(page, `presence-neutral-${mode}-${strict}`);
    await hold(page);
    await page.evaluate(mode => window.transitionProbe.showStage(false, mode), mode);
    for (const progress of [0.15, 0.25, 0.35, 0.45, 0.55, 0.65, 0.75]) {
      await exitTo(page, progress);
      const before = await exit(page), exiting = await pixels(page, `presence-exiting-${mode}-${strict}`);
      expect(await exit(page), "the exit stands still for its screenshot").toEqual(before);
      expect(before, `the children stay mounted at ${progress}`).toMatchObject({ mounted: true, ended: 0 });
      expect(blank(region(exiting, STAGE)), `the stage is blank at ${progress} of its exit`).toBe(false);
      expect(changed(region(exiting, STAGE), region(neutral, STAGE)), `the effect shows at ${progress}`).toBeGreaterThan(500);
      expect(changed(region(exiting, CARD), region(neutral, CARD)), `the card beside it is untouched at ${progress}`).toBe(0);
    }
    await press(page, "#stage-input");
    expect(await page.evaluate(() => document.activeElement?.id ?? "")).not.toBe("stage-input");
    expect(await exit(page), "the press came during the exit").toMatchObject({ mounted: true, ended: 0 });
    await page.evaluate(() => window.heldClock.release());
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

/** Starts recording every presented frame; `runs(box)` stops it and returns the runs of the layer in frame box `box` (`layerRuns`), inside its edges. */
async function record(page) {
  const frame = await page.locator("#frame").boundingBox();
  const recording = await startRecording(page, { ...page.viewportSize(), dpr: 1 });
  return {
    async runs([x, y, width, height]) {
      return layerRuns(await recording.stop(), { x: Math.round(frame.x) + x + 8, y: Math.round(frame.y) + y + 8, width: width - 16, height: height - 16 });
    },
  };
}
const kinds = runs => runs.map(run => run.kind);

// Every presented frame of an exit and an enter (a screencast, not samples). The children an exit effect took away
// are removed by a later commit, and the layer's texture holds them until the browser has painted the layer without
// them: no frame in between may show them again. The stage reads at rest, in the effect, gone, in the effect, at rest.
for (const [mode, strict] of [["default", false], ["sync", false], ["default", true]]) {
  test(`no frame shows a Presence's children again once its exit effect has taken them away mode=${mode} strict=${strict}`, async ({ page }) => {
    const messages = watch(page);
    await ready(page, { strict, query: "stage=burn&duration=500" });
    const recording = await record(page);
    await page.waitForTimeout(150);
    await page.evaluate(mode => window.transitionProbe.showStage(false, mode), mode);
    await page.waitForFunction(() => window.transitionProbe.state().completions.length === 1);
    await expect(page.locator("#stage-card")).toHaveCount(0);
    await page.waitForTimeout(400);
    await expect.poll(async () => (await probe(page)).runtimeResources.transitionEffects).toBe(0);
    await page.evaluate(mode => window.transitionProbe.showStage(true, mode), mode);
    await page.waitForFunction(() => window.transitionProbe.state().completions.length === 2);
    await page.waitForTimeout(300);
    const runs = await recording.runs(STAGE);
    await save(`presence-frames-${mode}-${strict}`, { runs });
    expect(kinds(runs), JSON.stringify(runs)).toEqual(["rest", "effect", "gone", "effect", "rest"]);
    const state = await probe(page);
    expect(state.mode, state.reason).toBe("gpu");
    expect(messages).toEqual([]);
  });
}

// The same in core, without an adapter: the content of a layer that has gone is removed and the handle cancelled in one
// task, in either order. The layer stays, empty; no frame shows the content it left with. Content put back shows at once.
for (const order of ["removal-first", "cancel-first"]) test(`a layer that has gone is released with the capture of content removed in the same task order=${order}`, async ({ page }) => {
  const messages = watch(page);
  await ready(page);
  const recording = await record(page);
  await page.waitForTimeout(150);
  const count = await run(page, "dissolve", { duration: 500 });
  expect(await result(page, count)).toMatchObject({ status: "completed", reason: "Finished" });
  await page.waitForTimeout(150);
  await page.evaluate(order => window.transitionProbe.emptyCard(order), order);
  await expect(page.locator("#card-face")).toHaveCount(0);
  await expect.poll(async () => (await probe(page)).runtimeResources.transitionEffects).toBe(0);
  await page.waitForTimeout(300);
  const runs = await recording.runs(CARD);
  await save(`release-frames-${order}`, { runs });
  expect(kinds(runs), JSON.stringify(runs)).toEqual(["rest", "effect", "gone"]);
  expect(blank(region(await pixels(page, `release-empty-${order}`), CARD))).toBe(true);
  // The layer is itself again: content put back is shown and takes a click.
  await page.evaluate(() => window.transitionProbe.fillCard());
  await page.locator("#card-button").click();
  await expect(page.locator("#card-clicks")).toHaveText("1");
  expect(blank(region(await pixels(page, `release-filled-${order}`), CARD))).toBe(false);
  const state = await probe(page);
  expect(state.mode, state.reason).toBe("gpu");
  expect(state.runtimeResources.controllerFrames).toBe(0);
  expect(messages).toEqual([]);
});

// A layer that has gone and whose content did not change shows it again in the frame after the handle is cancelled.
test("a layer that has gone and is cancelled with its content unchanged shows it again at once", async ({ page }) => {
  await ready(page);
  const recording = await record(page);
  await page.waitForTimeout(150);
  const count = await run(page, "dissolve", { duration: 500 });
  expect(await result(page, count)).toMatchObject({ status: "completed", reason: "Finished" });
  await page.waitForTimeout(150);
  await page.evaluate(() => window.transitionProbe.cancel());
  await expect.poll(async () => (await probe(page)).runtimeResources.transitionEffects).toBe(0);
  await page.waitForTimeout(200);
  const runs = await recording.runs(CARD);
  expect(kinds(runs), JSON.stringify(runs)).toEqual(["rest", "effect", "gone", "rest"]);
  await page.locator("#card-button").click();
  await expect(page.locator("#card-clicks")).toHaveText("1");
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

// A handover, on the GPU. Held by a delay, the layer that leaves is untouched and the one that arrives is not drawn.
// Running, both chains are written in the same frames (the dissolve's amounts always add up to 1, and one moves exactly
// when the other does), in frames that capture, upload and compile nothing and are drawn once. At the end the layer
// that left is blank and held inert, and the one that arrived is the neutral frame's, with its button under a real
// click.
for (const strict of [false, true]) test(`a handover takes one layer out and brings the other in on one clock, in GPU-only frames strict=${strict}`, async ({ page }) => {
  const messages = watch(page);
  await ready(page, { strict });
  const neutral = await pixels(page, `handover-neutral-${strict}`);
  expect(blank(region(neutral, NEXT))).toBe(false);

  let count = await handover(page, "card", "next", "dissolve", { duration: 1000, delay: 50000 });
  const held = await pixels(page, `handover-delay-${strict}`);
  expect(region(held, CARD)).toEqual(region(neutral, CARD));
  expect(blank(region(held, NEXT))).toBe(true);
  expect(region(held, KEEP)).toEqual(region(neutral, KEEP));
  expect(region(held, STAGE)).toEqual(region(neutral, STAGE));
  expect((await probe(page)).runtimeResources.transitionEffects).toBe(2);
  expect(await inert(page)).toEqual([true, true]);
  await page.evaluate(() => window.transitionProbe.cancel());
  expect(await result(page, count)).toMatchObject({ status: "cancelled", reason: "Cancelled", direction: "card>next" });
  expect(changed((await pixels(page, `handover-cancelled-${strict}`)).data, neutral.data)).toBe(0);
  expect(await inert(page)).toEqual([false, false]);

  count = await handover(page, "card", "next", "dissolve", { duration: 2400 });
  await page.waitForTimeout(400);
  const { before, after, samples } = await page.evaluate(async () => {
    const read = () => ["card", "next"].map(id => window.transitionProbe.state().decorativeEffects.find(entry => entry.id === id).effects[0].parameters.amount);
    const before = window.transitionProbe.state(), samples = [read()];
    for (let frame = 0; frame < 20; frame++) { await new Promise(resolve => requestAnimationFrame(resolve)); samples.push(read()); }
    return { before, after: window.transitionProbe.state(), samples };
  });
  for (const key of ["captures", "pixelCopies", "pixelReadbacks", "uploads", "effectShaderCompilations"]) expect(after.metrics[key], key).toBe(before.metrics[key]);
  expect(after.metrics.gpuFrames - before.metrics.gpuFrames).toBeGreaterThanOrEqual(18);
  expect(after.metrics.gpuFrames - before.metrics.gpuFrames, "one draw a frame for both layers").toBeLessThanOrEqual(22);
  // One clock: what the one layer has lost the other has gained, in every frame, and neither moves without the other.
  for (const [out, into] of samples) expect(out + into).toBeCloseTo(1, 9);
  const moved = samples.slice(1).map((sample, index) => [sample[0] > samples[index][0], sample[1] < samples[index][1]]);
  for (const [out, into] of moved) expect(out).toBe(into);
  expect(moved.filter(([out]) => out).length).toBeGreaterThanOrEqual(18);
  const middle = await pixels(page, `handover-middle-${strict}`);
  for (const layer of [CARD, NEXT]) {
    expect(changed(region(middle, layer), region(neutral, layer))).toBeGreaterThan(500);
    expect(blank(region(middle, layer))).toBe(false);
  }
  expect(region(middle, KEEP)).toEqual(region(neutral, KEEP));
  expect(region(middle, STAGE)).toEqual(region(neutral, STAGE));
  await press(page, "#card-button");
  await press(page, "#next-button");
  await expect(page.locator("#card-clicks")).toHaveText("0");
  await expect(page.locator("#next-clicks")).toHaveText("0");
  expect(await result(page, count)).toMatchObject({ status: "completed", reason: "Finished", effect: "dissolve", direction: "card>next" });
  const end = await pixels(page, `handover-end-${strict}`);
  expect(blank(region(end, CARD))).toBe(true);
  expect(region(end, NEXT)).toEqual(region(neutral, NEXT));
  expect(region(end, KEEP)).toEqual(region(neutral, KEEP));
  expect(region(end, STAGE)).toEqual(region(neutral, STAGE));
  // The layer that left is held, as after a plain `out`: its chain stays, its content is inert, and no frame is asked for.
  await expect.poll(async () => (await probe(page)).runtimeResources.controllerFrames).toBe(0);
  const holding = await probe(page);
  expect(holding.mode).toBe("gpu");
  expect(holding.runtimeResources.transitionEffects).toBe(1);
  expect(await inert(page)).toEqual([true, false]);
  await page.locator("#next-button").click();
  await expect(page.locator("#next-clicks")).toHaveText("1");
  await press(page, "#card-button");
  await expect(page.locator("#card-clicks")).toHaveText("0");
  // Cancelling the handle of a completed handover ends the hold.
  await page.evaluate(() => window.transitionProbe.cancel());
  await page.locator("#card-button").click();
  await expect(page.locator("#card-clicks")).toHaveText("1");
  const state = await probe(page);
  expect(state.mode).toBe("gpu");
  expect(state.runtimeResources.transitionEffects).toBe(0);
  expect(state.results).toHaveLength(2);
  expect(messages).toEqual([]);
  await save(`handover-${strict}`, { samples, frames: after.metrics.gpuFrames - before.metrics.gpuFrames, results: state.results, messages });
});

// Each layer its own effect, both custom (their passes compile before the one clock starts), the one that arrives
// `duration` after the one that leaves: while the card burns nothing of the next card is drawn, and when the next card
// shows, nothing is left of the card.
test("a handover with an effect for each layer and an offset brings the one in when the other has gone", async ({ page }) => {
  const messages = watch(page);
  await ready(page);
  const neutral = await pixels(page, "offset-neutral");
  const count = await handover(page, "card", "next", { out: "burn", in: "slide" }, { duration: 1500, offset: 1500, easing: "ease-in-out" });
  const leaving = await until(page, "offset-leaving", png => changed(region(png, CARD), region(neutral, CARD)) > 500 && !blank(region(png, CARD)));
  expect(blank(region(leaving, NEXT))).toBe(true);
  const arriving = await until(page, "offset-arriving", png => !blank(region(png, NEXT)));
  expect(blank(region(arriving, CARD))).toBe(true);
  expect(await result(page, count)).toMatchObject({ status: "completed", reason: "Finished", effect: "burn>slide" });
  const end = await pixels(page, "offset-end");
  expect(blank(region(end, CARD))).toBe(true);
  expect(region(end, NEXT)).toEqual(region(neutral, NEXT));
  const state = await probe(page);
  expect(state.mode).toBe("gpu");
  expect(state.runtimeResources.transitionEffects).toBe(1);
  await page.locator("#next-button").click();
  await expect(page.locator("#next-clicks")).toHaveText("1");
  expect(messages).toEqual([]);
});

test("cancelling a handover mid-run leaves both layers as they are, and a run ended from outside leaves the other running", async ({ page }) => {
  const messages = watch(page);
  await ready(page);
  const neutral = await pixels(page, "handover-cancel-neutral");
  let count = await handover(page, "card", "next", { out: "mosaic", in: "iris" }, { duration: 3000 });
  await until(page, "handover-cancel-running", png => changed(region(png, CARD), region(neutral, CARD)) > 500 && !blank(region(png, NEXT)));
  expect(await inert(page)).toEqual([true, true]);
  await page.evaluate(() => window.transitionProbe.cancel());
  expect(await result(page, count)).toMatchObject({ status: "cancelled", reason: "Cancelled" });
  expect(changed((await pixels(page, "handover-cancel-cancelled")).data, neutral.data)).toBe(0);
  expect(await inert(page)).toEqual([false, false]);
  let state = await probe(page);
  expect(state.runtimeResources.transitionEffects).toBe(0);
  await expect.poll(async () => (await probe(page)).runtimeResources.controllerFrames).toBe(0);
  await page.locator("#card-button").click();
  await page.locator("#next-button").click();
  await expect(page.locator("#card-clicks")).toHaveText("1");
  await expect(page.locator("#next-clicks")).toHaveText("1");

  // A plain `setEffects` takes the card's chain: the card is itself at once, the next card goes on arriving, and the
  // handover reports the card's reason when the next card has arrived.
  count = await handover(page, "card", "next", "dissolve", { duration: 1500 });
  await page.waitForTimeout(400);
  await page.evaluate(() => window.transitionProbe.replace());
  const [card, next] = await amounts(page);
  expect(card).toBe(undefined);
  expect(next).toBeGreaterThan(0.2);
  expect(next).toBeLessThan(1);
  expect(await inert(page)).toEqual([false, true]);
  expect((await probe(page)).results).toHaveLength(count);
  expect(await result(page, count)).toMatchObject({ status: "cancelled", reason: "Validated successor acquired ownership", direction: "card>next" });
  expect(await amounts(page)).toEqual([undefined, undefined]);
  await page.locator("#next-button").click();
  await page.locator("#card-button").click();
  await expect(page.locator("#next-clicks")).toHaveText("2");
  await expect(page.locator("#card-clicks")).toHaveText("2");
  state = await probe(page);
  expect(state.mode).toBe("gpu");
  expect(state.runtimeResources.transitionEffects).toBe(0);
  expect(messages).toEqual([]);
});

test("the reverse handover turns both layers round from where they are", async ({ page }) => {
  await ready(page);
  const neutral = await pixels(page, "handover-reverse-neutral");
  let count = await handover(page, "card", "next", "blinds", { duration: 2000 });
  await page.waitForTimeout(900);
  // Handed back very slowly from where they were: part of each card is there. From the far ends the card would be
  // blank and the next card whole.
  await handover(page, "next", "card", "blinds", { duration: 60000 });
  expect(await result(page, count)).toMatchObject({ status: "cancelled", reason: "Replaced", direction: "card>next" });
  const partial = await pixels(page, "handover-reverse-partial");
  for (const layer of [CARD, NEXT]) {
    expect(blank(region(partial, layer))).toBe(false);
    expect(changed(region(partial, layer), region(neutral, layer))).toBeGreaterThan(500);
  }
  expect((await probe(page)).runtimeResources.transitionEffects).toBe(2);
  count = (await probe(page)).results.length;
  await page.evaluate(() => window.transitionProbe.cancel());
  expect(await result(page, count)).toMatchObject({ status: "cancelled", reason: "Cancelled", direction: "next>card" });
  expect(changed((await pixels(page, "handover-reverse-end")).data, neutral.data)).toBe(0);
  const state = await probe(page);
  expect(state.mode).toBe("gpu");
  expect(state.runtimeResources.transitionEffects).toBe(0);
});

// `next` lies exactly over `card`, as a page that takes another's place: at the end of the handover the place shows the
// next card alone, byte for byte what it showed with the next card over the card, and the next card's button takes a
// click there; handed back, it shows the card alone.
test("a handover between stacked layers shows the layer that arrives in place of the one that leaves", async ({ page }) => {
  const messages = watch(page);
  await ready(page, { query: "stacked" });
  const above = await pixels(page, "stacked-next-over-card");
  // Held by a delay the next card is not drawn: the card alone shows.
  let count = await handover(page, "card", "next", "dissolve", { duration: 1000, delay: 50000 });
  const below = await pixels(page, "stacked-card-alone");
  expect(changed(region(below, CARD), region(above, CARD))).toBeGreaterThan(500);
  await page.evaluate(() => window.transitionProbe.cancel());
  expect(await result(page, count)).toMatchObject({ status: "cancelled" });

  count = await handover(page, "card", "next", "dissolve", { duration: 1600 });
  await page.waitForTimeout(500);
  const middle = await pixels(page, "stacked-middle");
  expect(changed(region(middle, CARD), region(above, CARD))).toBeGreaterThan(500);
  expect(changed(region(middle, CARD), region(below, CARD))).toBeGreaterThan(500);
  expect(await result(page, count)).toMatchObject({ status: "completed", reason: "Finished" });
  expect(changed((await pixels(page, "stacked-end")).data, above.data)).toBe(0);
  await page.locator("#next-button").click();
  await expect(page.locator("#next-clicks")).toHaveText("1");
  await expect(page.locator("#card-clicks")).toHaveText("0");

  count = await handover(page, "next", "card", { out: "scan", in: "exposure" }, { duration: 400 });
  expect(await result(page, count)).toMatchObject({ status: "completed", reason: "Finished", direction: "next>card" });
  expect(changed(region(await pixels(page, "stacked-back"), CARD), region(below, CARD))).toBe(0);
  // The next card has gone but is not removed: it still takes the clicks on its area, over the card.
  await press(page, "#card-button");
  await expect(page.locator("#card-clicks")).toHaveText("0");
  const state = await probe(page);
  expect(state.mode).toBe("gpu");
  expect(state.runtimeResources.transitionEffects).toBe(1);
  expect(messages).toEqual([]);
});

// The flow of a page swap: the layer that arrives is mounted in the task that hands over to it, and the layer that left
// is removed when the handover has finished. A frame taken during the delay shows nothing of the new layer, and removing
// the old one ends its hold and leaves nothing behind.
for (const strict of [false, true]) test(`a handover to a layer mounted in the same task, and removal of the one that left strict=${strict}`, async ({ page }) => {
  const messages = watch(page);
  await ready(page, { strict, query: "late" });
  const neutral = await pixels(page, `late-neutral-${strict}`);
  expect(blank(region(neutral, NEXT))).toBe(true);
  let count = await page.evaluate(() => {
    const before = window.transitionProbe.state().results.length;
    window.transitionProbe.mountNext(true);
    window.transitionProbe.handover("card", "next", { out: "blinds", in: "slide" }, { duration: 500, delay: 700 });
    return before;
  });
  await page.waitForTimeout(350);
  const waiting = await pixels(page, `late-delay-${strict}`);
  expect(blank(region(waiting, NEXT))).toBe(true);
  expect(region(waiting, CARD)).toEqual(region(neutral, CARD));
  expect(await result(page, count)).toMatchObject({ status: "completed", reason: "Finished" });
  const arrived = await pixels(page, `late-arrived-${strict}`);
  expect(blank(region(arrived, CARD))).toBe(true);
  expect(blank(region(arrived, NEXT))).toBe(false);
  await page.locator("#next-button").click();
  await expect(page.locator("#next-clicks")).toHaveText("1");
  // Handed back, the next card is removed when it has gone: its held chain goes with it.
  count = await handover(page, "next", "card", "dissolve", { duration: 300 });
  expect(await result(page, count)).toMatchObject({ status: "completed", reason: "Finished", direction: "next>card" });
  await page.evaluate(() => window.transitionProbe.mountNext(false));
  await expect(page.locator("#next")).toHaveCount(0);
  await expect.poll(async () => (await probe(page)).runtimeResources.transitionEffects).toBe(0);
  expect(changed((await pixels(page, `late-removed-${strict}`)).data, neutral.data)).toBe(0);
  await page.locator("#card-button").click();
  await expect(page.locator("#card-clicks")).toHaveText("1");
  const state = await probe(page);
  expect(state.mode).toBe("gpu");
  expect(state.runtimeResources.controllerFrames).toBe(0);
  expect(messages).toEqual([]);
});

test("refused handovers throw and change neither layer", async ({ page }) => {
  await ready(page);
  const neutral = await pixels(page, "handover-refused-neutral");
  const refusals = await page.evaluate(() => {
    const probe = window.transitionProbe;
    return [
      probe.refusedHandover("card", "card", "burn", { duration: 300 }),
      probe.refusedHandover("card", "missing", "burn", { duration: 300 }),
      probe.refusedHandover("missing", "next", "burn", { duration: 300 }),
      probe.refusedHandover("card", "next", "not-defined", { duration: 300 }),
      probe.refusedHandover("card", "next", "burn", { duration: 0 }),
      probe.refusedHandover("card", "next", "burn", { duration: 300, offset: 60000 }),
      probe.refusedHandover("card", "next", "burn", { duration: 300, direction: "in" }),
      probe.refusedHandover("card", "next", "burn", { duration: 300, easing: "steps(3)" }),
    ];
  });
  expect(refusals[0]).toMatch(/two different layers/);
  expect(refusals[1]).toMatch(/Unknown Surface/);
  expect(refusals[2]).toMatch(/Unknown Surface/);
  expect(refusals[3]).toMatch(/defineTransitionEffect/);
  for (const refusal of refusals.slice(4)) expect(refusal).toMatch(/Error/);
  const state = await probe(page);
  expect(state.mode).toBe("gpu");
  expect(state.runtimeResources.transitionEffects).toBe(0);
  expect(state.runtimeResources.controllerFrames).toBe(0);
  expect(state.results).toEqual([]);
  expect(changed((await pixels(page, "handover-refused-end")).data, neutral.data)).toBe(0);
  expect(await inert(page)).toEqual([false, false]);
  await page.locator("#card-button").click();
  await page.locator("#next-button").click();
  await expect(page.locator("#card-clicks")).toHaveText("1");
  await expect(page.locator("#next-clicks")).toHaveText("1");
});

test("reduced motion completes a handover at once, draws nothing of the effects and keeps GPU", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await ready(page);
  const neutral = await pixels(page, "handover-reduced-neutral");
  let count = await handover(page, "card", "next", "burn", { duration: 60000 });
  expect(await result(page, count)).toMatchObject({ status: "completed", reason: "Reduced motion" });
  expect(changed((await pixels(page, "handover-reduced-end")).data, neutral.data)).toBe(0);
  // The card has left as far as the application is concerned, and the next card has arrived.
  expect(await inert(page)).toEqual([true, false]);
  await press(page, "#card-button");
  await expect(page.locator("#card-clicks")).toHaveText("0");
  await page.locator("#next-button").click();
  await expect(page.locator("#next-clicks")).toHaveText("1");
  // The preference arriving mid-run ends both runs the same way.
  await page.emulateMedia({ reducedMotion: "no-preference" });
  count = await handover(page, "next", "card", { out: "scan", in: "blinds" }, { duration: 60000 });
  await page.waitForTimeout(300);
  expect((await probe(page)).results).toHaveLength(count);
  await page.emulateMedia({ reducedMotion: "reduce" });
  expect(await result(page, count)).toMatchObject({ status: "completed", reason: "Reduced motion", direction: "next>card" });
  expect(await inert(page)).toEqual([false, true]);
  await page.locator("#card-button").click();
  await expect(page.locator("#card-clicks")).toHaveText("1");
  const state = await probe(page);
  expect(state.mode).toBe("gpu");
  expect(state.runtimeResources.transitionEffects).toBe(1);
  expect(state.runtimeResources.controllerFrames).toBe(0);
});

// The synthetic hidden document of the test above, for the one clock of a handover: both runs stand still together and
// go on together.
test("a hidden document pauses both runs of a handover, which go on together", async ({ page }) => {
  await ready(page);
  const count = await handover(page, "card", "next", "dissolve", { duration: 1200 });
  await page.waitForTimeout(350);
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  const paused = await amounts(page);
  expect(paused[0]).toBeGreaterThan(0.1);
  expect(paused[0]).toBeLessThan(0.7);
  expect(paused[0] + paused[1]).toBeCloseTo(1, 9);
  const hidden = await probe(page);
  expect(hidden.runtimeResources.controllerFrames).toBe(0);
  await page.waitForTimeout(1500);
  expect(await amounts(page)).toEqual(paused);
  expect((await probe(page)).results).toHaveLength(count);
  expect((await probe(page)).metrics.gpuFrames).toBe(hidden.metrics.gpuFrames);
  await page.evaluate(() => { delete document.hidden; document.dispatchEvent(new Event("visibilitychange")); });
  await page.waitForTimeout(150);
  const resumed = await amounts(page);
  expect(resumed[0]).toBeGreaterThan(paused[0]);
  expect(resumed[0]).toBeLessThan(paused[0] + 0.4);
  expect(resumed[0] + resumed[1]).toBeCloseTo(1, 9);
  expect(await result(page, count)).toMatchObject({ status: "completed", reason: "Finished" });
  expect((await probe(page)).mode).toBe("gpu");
});

test("ordinary DOM keeps a handover's timing and inert content", async ({ page }) => {
  await ready(page, { dom: true });
  expect((await probe(page)).mode).toBe("dom");
  const count = await handover(page, "card", "next", { out: "burn", in: "iris" }, { duration: 600, offset: 200 });
  expect(await inert(page)).toEqual([true, true]);
  await expect(page.locator("#card-face")).toBeVisible();
  await expect(page.locator("#next-face")).toBeVisible();
  expect(await result(page, count)).toMatchObject({ status: "completed", reason: "Finished" });
  expect(await inert(page)).toEqual([true, false]);
  await press(page, "#card-button");
  await expect(page.locator("#card-clicks")).toHaveText("0");
  await page.locator("#next-button").click();
  await expect(page.locator("#next-clicks")).toHaveText("1");
  expect((await probe(page)).mode).toBe("dom");
});
