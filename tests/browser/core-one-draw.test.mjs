/**
 * A frame that writes the DOM is drawn once: core's frame callback draws it, and the native paint uploads the new captures and
 * leaves their draw to the next frame's callback (`policy-frames.html`, `window.policyProbe`).
 *
 * What is presented is judged from the compositor's frames (`frame-recorder.mjs`), never from the canvas read inside the paint
 * event. The browser presents a WebGPU draw made in the paint event one frame later (Chrome Canary 158.0.8114.0 and
 * 162.0.8242.0), so such a read shows the next frame's pixels, not this one's. An earlier design left the frame callback's draw
 * to the paint and passed every test that read the canvas there; in these recordings its layers were one frame behind the
 * page in 89 of 91 frames, with their native hits on time.
 */
import { chromium } from "@playwright/test";
import { createRequire } from "node:module";
import { PNG } from "pngjs";
import { mkdir, writeFile } from "node:fs/promises";
import { test, expect } from "../helpers/current-browser.mjs";
import { previewURL } from "../helpers/urls.mjs";
import { browserLaunchOptions } from "../helpers/browser.mjs";
import { evidenceDirectory } from "../helpers/evidence.mjs";
import { startRecording } from "../helpers/frame-recorder.mjs";

const evidence = evidenceDirectory("core-one-draw"), WIDTH = 900, HEIGHT = 600, STEPS = 18;
const polyfill = createRequire(import.meta.url).resolve("@underglass/html-in-canvas-polyfill/iife");
async function save(name, report) {
  await mkdir(evidence, { recursive: true });
  await writeFile(`${evidence}/${name}.json`, JSON.stringify(report, null, 2));
}
/** Opens the fixture on the GPU, with two plain elements below the canvas: `mark` moves with `free-0`, `tone` is coloured with `free-1`. */
async function ready(page, query = "?owned=0") {
  const errors = [];
  page.on("pageerror", error => errors.push(String(error)));
  await page.goto(`${previewURL}/policy-frames.html${query}`);
  await page.waitForFunction(() => window.policyProbe?.state().mode === "gpu");
  await page.evaluate(async () => {
    const add = (id, left, color) => { const element = document.createElement("div"); element.id = id; element.style.cssText = `position:absolute;left:${left}px;top:460px;width:110px;height:60px;background:${color}`; document.body.append(element); };
    add("mark", 20, "rgb(0,160,0)"); add("tone", 220, "rgb(200,0,0)");
    const output = document.getElementById("output"), { controller, state } = window.policyProbe;
    const copy = new OffscreenCanvas(1, 1), context = copy.getContext("2d", { willReadFrequently: true });
    window.helpers = {
      counts: () => { const { mode, reason, metrics, runtimeResources, publication } = state(); return { mode, reason, frames: metrics.gpuFrames, passes: metrics.policyPasses, paints: metrics.paintNotifications, uploads: metrics.uploads, callbacks: runtimeResources.controllerFrames, pending: publication?.pending }; },
      tint: n => { for (const id of ["free-1", "tone"]) document.getElementById(id).style.backgroundColor = `rgb(200,${n % 18 * 10},0)`; },
      move: n => { const x = n % 18 * 5; controller.setTransform("free-0", { x }); document.getElementById("mark").style.left = `${20 + x}px`; },
      /** The output's pixel at a point (CSS px): what was drawn last, valid in the task that drew it. */
      pixel: (x, y) => { const scale = output.width / output.clientWidth; context.clearRect(0, 0, 1, 1); context.drawImage(output, Math.floor(x * scale), Math.floor(y * scale), 1, 1, 0, 0, 1, 1); return [...context.getImageData(0, 0, 1, 1).data.subarray(0, 3)]; },
      /**
       * Rests for two frames, writes \`free-1\`'s colour (n = 9) and runs \`then\` behind core's paint listener, which is while the paint's draw is
       * owed; resolves behind core's next frame callback with the counts at each point and the pixels drawn there.
       */
      owe: then => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => {
        const report = { start: window.helpers.counts() };
        window.helpers.tint(9);
        output.addEventListener("paint", () => {
          report.paint = window.helpers.counts();
          requestAnimationFrame(() => { report.callback = { ...window.helpers.counts(), content: output.hidden ? null : window.helpers.pixel(325, 320), other: output.hidden ? null : window.helpers.pixel(630, 320) }; setTimeout(() => resolve(report), 0); });
          if (then) new Function("report", then)(report);
        }, { once: true });
      }))),
    };
    window.helpers.tint(0);
    await window.policyProbe.settle();
  });
  await page.waitForTimeout(100);
  return errors;
}
const at = (png, x, y) => { const k = png.width / WIDTH, o = (Math.round(y * k) * png.width + Math.round(x * k)) * 4; return [...png.data.subarray(o, o + 3)]; };
/** For each recorded frame: how many steps `free-0` is behind `mark`, and `free-1`'s colour behind `tone`'s. */
function lags(frames) {
  const wrap = value => (value % STEPS + STEPS) % STEPS;
  return frames.map(frame => {
    const png = PNG.sync.read(Buffer.from(frame.data, "base64"));
    const left = (y, accepts) => { for (let x = 10; x < 215; x++) if (accepts(at(png, x, y))) return Math.round((x - 20) / 5); return NaN; };
    const step = color => Math.round(color[1] / 10);
    return { motion: wrap(left(490, c => c[1] > 120 && c[0] < 60 && c[2] < 60) - left(300, c => c[2] > 180 && c[0] < 80)), content: wrap(step(at(png, 275, 490)) - step(at(png, 325, 320))) };
  });
}
/** `{ lag: frames }` of one key. */
const tally = (list, key) => list.reduce((all, item) => ({ ...all, [item[key]]: (all[item[key]] ?? 0) + 1 }), {});
/** Records `count` frames of motion with a DOM write in each, `writer` "frame" (one frame callback writes both) or "task" (the DOM is written in a task before the frame). `at`: code run in the frame of a step. */
async function record(page, dpr, { writer = "frame", count = 60, tint = true, at: changes = {} } = {}) {
  const recorder = await startRecording(page, { width: WIDTH, height: HEIGHT, dpr });
  const run = await page.evaluate(({ writer, count, tint, changes }) => new Promise(resolve => {
    const { counts, move } = window.helpers, write = tint ? window.helpers.tint : () => {}, samples = [], channel = new MessageChannel();
    let n = 0;
    channel.port1.onmessage = () => write(n);
    const frame = () => {
      samples.push(counts());
      if (++n > count) { resolve(samples); return; }
      if (writer === "frame") write(n);
      move(n);
      if (changes[n]) new Function(changes[n])();
      if (writer === "task") channel.port2.postMessage(0);
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }), { writer, count, tint, changes });
  await page.waitForTimeout(250);
  const frames = lags(await recorder.stop());
  const each = key => run.slice(1).map((sample, index) => sample[key] - run[index][key]).slice(6);
  return { frames, motion: tally(frames, "motion"), content: tally(frames, "content"), each: { frames: each("frames"), passes: each("passes"), uploads: each("uploads"), paints: each("paints") }, end: run.at(-1) };
}
/** Asserts what the compositor shows now, and that a real click reaches the control where it is drawn. */
async function shows(page, { content, x = 0 }) {
  const png = PNG.sync.read(await page.screenshot());
  expect(at(png, 325, 320), "the new content is presented").toEqual(content);
  expect(at(png, 20 + x + 105, 320), "the moved layer is presented at its place").toEqual([30, 100, 220]);
  const before = Number((await page.locator("#free-0-button").textContent()).split(" ")[1]), box = await page.locator("#frame").boundingBox();
  await page.mouse.click(box.x + 20 + x + 20, box.y + 220 + 18);
  await expect(page.locator("#free-0-button")).toHaveText(`free-0 ${before + 1}`);
}
const NINE = [200, 90, 0];
/** A material that needs a pass of its own: a plain relief face for a 110 x 110 layer. */
const RELIEF = { kind: "relief", bounds: "layer", interaction: "material", media: "identity", fallback: "static", scene: { format: "strata-scene", version: 4,
  extent: { width: 110, height: 110 }, outset: { top: 0, right: 0, bottom: 0, left: 0 }, backdrop: "#dee1e6", light: { azimuth: 323, elevation: 41 },
  bevel: { width: 3, gain: 1, profile: "quarter-round" }, shadow: { strength: 0.24 }, interior: { max: 0.04 },
  state: { hoverHeight: 1.6, pressHeight: 0.25, hoverLift: 0.02, pressSink: 0.03 }, focus: { colour: "#2563eb", width: 2, offset: 2 }, materials: { face: { base: { roughness: 1 } } }, primitives: [] } };

for (const dpr of [1, 2]) for (const writer of ["frame", "task"]) {
  test(`every presented frame shows the motion of its own frame and is drawn once (${writer} writer, DPR ${dpr})`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: WIDTH, height: HEIGHT }, deviceScaleFactor: dpr }), page = await context.newPage();
    try {
      const errors = await ready(page), report = await record(page, dpr, { writer });
      await save(`motion-${writer}-dpr${dpr}`, report);
      expect(report.end.mode, report.end.reason).toBe("gpu");
      expect(report.frames.length).toBeGreaterThan(40);
      expect(Object.keys(report.motion), `frames by how far the layer is behind the page: ${JSON.stringify(report.motion)}`).toEqual(["0"]);
      // New DOM content needs the paint, whose upload can only be presented with the next frame: one frame, never two.
      expect(Object.keys(report.content).filter(lag => lag > 1), `frames by how far the content is behind: ${JSON.stringify(report.content)}`).toEqual([]);
      expect(Math.max(...report.each.frames), "GPU draws a frame").toBe(1);
      expect(report.each.frames.reduce((sum, value) => sum + value, 0), "no frame without its draw").toBeGreaterThanOrEqual(report.each.frames.length - 1);
      await shows(page, { content: [200, 60 % STEPS * 10, 0], x: 60 % STEPS * 5 });
      expect(errors).toEqual([]);
    } finally { await context.close(); }
  });
}

// A new composition holds the last complete frame until it is captured, so the page is ahead of the layers for two frames (one step, then two)
// after each enrolment, resize and output resize. The draw made twice a frame before had exactly the same recording, frame for frame.
for (const dpr of [1, 2]) test(`a layer enrolled, resized and removed, and an output resized, during the motion (DPR ${dpr})`, async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: WIDTH, height: HEIGHT }, deviceScaleFactor: dpr }), page = await context.newPage();
  try {
    const errors = await ready(page);
    const report = await record(page, dpr, { at: {
      12: "window.policyProbe.extra(true);", 24: `document.getElementById("free-3").style.width = "150px";`,
      36: "window.policyProbe.extra(false);", 48: `document.getElementById("frame").style.height = "440px";` } });
    await save(`structure-dpr${dpr}`, report);
    expect(report.end.mode, report.end.reason).toBe("gpu");
    expect(report.frames.map(frame => frame.motion).join(""), "steps the layer is behind the page, frame by frame").toMatch(/^0+(120+){0,3}$/);
    expect(Math.max(...report.frames.map(frame => frame.content)), JSON.stringify(report.content)).toBeLessThanOrEqual(2);
    expect(Math.max(...report.each.frames), "GPU draws a frame").toBeLessThanOrEqual(2);
    await page.evaluate(() => window.policyProbe.settle());
    await shows(page, { content: [200, 60 % STEPS * 10, 0], x: 60 % STEPS * 5 });
    expect(errors).toEqual([]);
  } finally { await context.close(); }
});

test.describe("the draw owed for a paint", () => {
  test.use({ viewport: { width: WIDTH, height: HEIGHT } });
  test("is made by the next frame's callback when nothing else happens, once", async ({ page }) => {
    const errors = await ready(page), report = await page.evaluate(() => window.helpers.owe());
    await page.waitForTimeout(100);
    const end = await page.evaluate(() => window.helpers.counts());
    await save("last-paint", { ...report, end });
    expect(report.paint).toMatchObject({ mode: "gpu", frames: report.start.frames, paints: report.start.paints + 1, pending: true });
    expect(report.callback).toMatchObject({ frames: report.start.frames + 1, content: NINE });
    expect(end, "and no more").toMatchObject({ frames: report.start.frames + 1, callbacks: 0, pending: false });
    await shows(page, { content: NINE });
    expect(errors).toEqual([]);
  });

  test("holds settle() until it is made, from wherever it is called", async ({ page }) => {
    await ready(page);
    const reports = await page.evaluate(async () => {
      const { counts, tint } = window.helpers, { controller } = window.policyProbe, output = document.getElementById("output"), all = [];
      const settled = async (label, start) => { await controller.settle(); all.push({ label, start, end: counts() }); };
      let start = counts(); tint(3); await settled("in the task of the write", start);
      start = counts(); tint(5);
      await new Promise(resolve => output.addEventListener("paint", () => resolve(settled("in the paint", start)), { once: true }));
      start = counts(); tint(7);
      await new Promise(resolve => output.addEventListener("paint", () => setTimeout(() => resolve(settled("in a task after the paint", start))), { once: true }));
      // Content that never stops changing does not hold it.
      let run = true, n = 0; const loop = () => { if (run) { tint(++n); requestAnimationFrame(loop); } }; loop();
      const began = performance.now(); await controller.settle(); const took = performance.now() - began; run = false;
      tint(9); await controller.settle();
      return { all, took };
    });
    await save("settle", reports);
    for (const { label, start, end } of reports.all) {
      expect(end.uploads, `${label}: uploaded`).toBeGreaterThan(start.uploads);
      expect(end.frames, `${label}: drawn`).toBeGreaterThan(start.frames);
      expect(end.pending, label).toBe(false);
    }
    expect(reports.took).toBeLessThan(1000);
    await shows(page, { content: NINE });
  });

  test("is made as the document is hidden, and showing it again goes on", async ({ page }) => {
    const errors = await ready(page);
    const report = await page.evaluate(async () => {
      let hidden = false;
      Object.defineProperty(document, "hidden", { configurable: true, get: () => hidden });
      window.show = value => { hidden = !value; document.dispatchEvent(new Event("visibilitychange")); };
      return window.helpers.owe("window.show(false); report.hidden = window.helpers.counts();");
    });
    expect(report.hidden, "drawn as it is hidden").toMatchObject({ mode: "gpu", frames: report.start.frames + 1, callbacks: 0, pending: false });
    expect(report.callback.frames, "nothing is drawn while hidden").toBe(report.start.frames + 1);
    expect(at(PNG.sync.read(await page.screenshot()), 325, 320)).toEqual(NINE);
    await page.evaluate(async () => { window.show(true); await window.policyProbe.settle(); });
    await save("hidden", { ...report, end: await page.evaluate(() => window.helpers.counts()) });
    await shows(page, { content: NINE });
    expect(errors).toEqual([]);
  });

  // Each of these makes the next callback refuse to draw while a new composition is prepared. The paint's content is still shown then.
  const refusals = {
    // What the task that enrols a layer writes appears with the new layer, not before it (docs/api.md, "When writes are drawn").
    "a layer joins and another moves": { then: `window.policyProbe.controller.setTransform("free-3", { x: 60 }); window.policyProbe.extra(true);` },
    "a layer leaves and another grows": { extra: true, then: `window.policyProbe.extra(false); document.getElementById("free-3").style.width = "150px";` },
    "a layer grows": { then: `document.getElementById("free-3").style.width = "150px";` },
    "a layer grows by a stylesheet": { then: `const sheet = new CSSStyleSheet(); sheet.replaceSync("#free-3 { width: 150px !important; }"); document.adoptedStyleSheets = [sheet];` },
    "a material is set": { then: `window.policyProbe.controller.setMaterial("free-3", window.relief);` },
  };
  for (const [name, { extra, then }] of Object.entries(refusals)) test(`is made as the paint left it when ${name} before the callback`, async ({ page }) => {
    const errors = await ready(page);
    const report = await page.evaluate(async ({ extra, then, relief }) => {
      window.relief = relief;
      if (extra) { window.policyProbe.extra(true); await window.policyProbe.settle(); }
      return window.helpers.owe(then);
    }, { extra, then, relief: RELIEF });
    await page.evaluate(() => window.policyProbe.settle());
    const end = await page.evaluate(() => window.helpers.counts());
    await save(`refused-${name.replaceAll(" ", "-")}`, { ...report, end });
    expect(report.paint.frames).toBe(report.start.frames);
    expect(report.callback.frames, "drawn by the next callback at the latest").toBeGreaterThan(report.start.frames);
    expect(report.callback.content, "with what the paint uploaded").toEqual(NINE);
    expect(report.callback.other, "and the changed layer still as it was").toEqual([30, 100, 220]);
    expect(end.mode, end.reason).toBe("gpu");
    await shows(page, { content: NINE });
    expect(errors).toEqual([]);
  });

  test("is never made over a violation written before the callback", async ({ page }) => {
    await ready(page);
    // Nothing reports a stylesheet; \`input\` drops the cached structural checks, as any write would.
    const report = await page.evaluate(() => window.helpers.owe(`
      const sheet = new CSSStyleSheet(); sheet.replaceSync("#free-2 { z-index: 5 !important; }"); document.adoptedStyleSheets = [sheet];
      document.getElementById("free-1-button").dispatchEvent(new Event("input", { bubbles: true }));`));
    await save("violation", report);
    expect(report.callback.mode, "recovered by the next frame's callback").toBe("dom");
    expect(report.callback.reason).toBe("Custom stacking/clipping requires ordinary DOM");
    expect(report.callback).toMatchObject({ frames: report.start.frames, content: null });
    await shows(page, { content: NINE });
  });

  const ends = {
    "a mutation that breaks the contract": `document.getElementById("free-2").style.zIndex = "5";`,
    "disable()": "window.policyProbe.controller.disable();",
    "dispose()": "window.policyProbe.dispose();",
    "device loss": `document.getElementById("output").getContext("webgpu").getConfiguration().device.destroy();`,
  };
  for (const [name, then] of Object.entries(ends)) test(`is dropped by ${name}`, async ({ page }) => {
    const errors = await ready(page);
    const report = await page.evaluate(then => window.helpers.owe(then), then);
    await page.waitForTimeout(400);
    const end = await page.evaluate(() => window.helpers.counts());
    await save(`dropped-${name.replaceAll(/\W+/g, "-")}`, { ...report, end });
    expect(end.mode).toBe(name === "dispose()" ? "disposed" : "dom");
    // A destroyed device reports its loss in a later task: the callback before it may still draw.
    expect(end.frames).toBeLessThanOrEqual(report.start.frames + (name === "device loss" ? 1 : 0));
    expect(end.callbacks, "no frame callback is left").toBe(0);
    if (name !== "dispose()") await shows(page, { content: NINE });
    expect(errors).toEqual([]);
  });
});

test("an owned animation, an effect and animate() draw the paint's content in their own draw: once a frame", async ({ page }) => {
  await page.setViewportSize({ width: WIDTH, height: HEIGHT });
  const errors = await ready(page, "?owned=1&extra=600");
  const report = await page.evaluate(async () => {
    const { controller, motions } = window.policyProbe, { counts, tint } = window.helpers;
    const run = async () => {
      const samples = []; let n = 0;
      await new Promise(resolve => { const frame = () => { samples.push(counts()); if (++n > 30) { resolve(); return; } tint(n); requestAnimationFrame(frame); }; requestAnimationFrame(frame); });
      return samples.slice(1).map((sample, index) => sample.frames - samples[index].frames).slice(6);
    };
    const all = {};
    motions[0].play(); all.animation = await run(); motions[0].pause(); await controller.settle();
    window.policyProbe.extra(true); await controller.settle();
    controller.setRipple("extra", { amplitude: 4, seconds: 0, playing: true }); all.effect = await run(); controller.setRipple("extra", null); await controller.settle();
    const moving = controller.animate("free-0", { x: 40 }, 60); all.animate = await run(); await moving;
    let stop = false, n = 0; const loop = () => { if (!stop) { tint(++n); requestAnimationFrame(loop); } }; loop();
    const before = counts(); await controller.advance(30); all.advance = counts().frames - before.frames; stop = true;
    tint(9); await controller.settle();
    return { ...all, end: counts() };
  });
  await save("clock", report);
  expect(report.end.mode, report.end.reason).toBe("gpu");
  for (const key of ["animation", "effect", "animate"]) expect(Math.max(...report[key]), `${key}: ${report[key]}`).toBe(1);
  expect(report.advance).toBeLessThanOrEqual(33);
  await shows(page, { content: NINE, x: 40 });
  expect(errors).toEqual([]);
});

test("reduced motion changes nothing: one draw a frame, and the last content is presented", async ({ page }) => {
  await page.setViewportSize({ width: WIDTH, height: HEIGHT });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await ready(page);
  const report = await record(page, 1);
  expect(Object.keys(report.motion)).toEqual(["0"]);
  expect(Math.max(...report.each.frames)).toBe(1);
  await page.evaluate(() => window.helpers.owe());
  await shows(page, { content: NINE, x: 60 % STEPS * 5 });
});

test("a native paint that comes frames late does not hold back the motion", async ({ page }) => {
  await page.setViewportSize({ width: WIDTH, height: HEIGHT });
  await ready(page);
  // Core's requests reach the browser three frames late, and nothing else in the canvas changes: the motion runs while a paint is outstanding.
  await page.evaluate(() => {
    const output = document.getElementById("output"), native = output.requestPaint.bind(output);
    output.requestPaint = () => { let left = 3; const wait = () => { if (left--) requestAnimationFrame(wait); else native(); }; wait(); };
    const again = () => { window.policyProbe.controller.invalidate("free-1"); window.again = setTimeout(again, 30); };
    again();
  });
  const report = await record(page, 1, { tint: false });
  await page.evaluate(() => { clearTimeout(window.again); delete document.getElementById("output").requestPaint; });
  await save("late-paint", report);
  expect(Object.keys(report.motion), JSON.stringify(report.motion)).toEqual(["0"]);
  expect(Math.min(...report.each.frames), "every frame of the motion is drawn").toBe(1);
  expect(report.each.paints.filter(Boolean).length, "paints came").toBeGreaterThan(2);
});

test("on the polyfill, whose paint comes from any task, the paint still draws itself", async () => {
  const browser = await chromium.launch(browserLaunchOptions({ native: false }));
  try {
    const page = await browser.newPage({ viewport: { width: WIDTH, height: HEIGHT }, deviceScaleFactor: 1 });
    await page.addInitScript({ path: polyfill });
    await ready(page);
    const report = await page.evaluate(() => window.helpers.owe());
    expect(report.paint.frames, "drawn in the paint").toBe(report.start.frames + 1);
    const motion = await record(page, 1, { tint: false });
    await save("polyfill", { report, motion });
    expect(motion.end.mode, motion.end.reason).toBe("gpu");
    expect(Math.min(...motion.each.frames), "every frame of the motion is drawn").toBeGreaterThanOrEqual(1);
    expect(Object.keys(motion.motion), JSON.stringify(motion.motion)).toEqual(["0"]);
  } finally { await browser.close(); }
});
