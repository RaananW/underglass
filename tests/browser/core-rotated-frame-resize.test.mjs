/**
 * A frame that changes size keeps GPU on with rotated layers at its edge (`policy-frames.html?owned=1`, `window.policyProbe`).
 * A rotated layer has no rectangular clip of its own: it relies on the output canvas ending where the frame does
 * (`canvasBoundsFrame`). A check made between a frame's change and the next reconcile compared the new frame with the canvas as
 * it was before, refused the layer and left GPU for good.
 *
 * Three layers are rotated by 20 degrees about their top left corner, on a frame 820 or 780 px wide: `free-3` crosses the right edge
 * at both widths, `free-2` only at 780, `free-1` at neither. The frame narrows and widens, by its own inline width or a stylesheet
 * rule, with the shared clock running (an owned motion plays) and idle; also through its parent, with a border and padding on the
 * canvas outside the frame, and after the device pixel ratio changed (GPU and hits only: a screenshot puts the old ratio back).
 * After each: GPU is on, every layer's pixels are where it is and cut at the frame's edge, a real click lands on each layer's button,
 * and one beside the rotated layer, inside its bounding box, does not.
 *
 * The refusal itself stays: when the canvas does not end where the frame does (padding or a border on it, or a canvas that keeps its
 * width while the frame narrows), a rotated layer over the edge still goes to ordinary DOM with the same reason.
 */
import { test, expect } from "../helpers/current-browser.mjs";
import { PNG } from "pngjs";

const REASON = "Viewport clipping requires positive axis-aligned layer transforms";
const BLUE = [30, 100, 220], WHITE = [255, 255, 255];
const angle = 20 * Math.PI / 180;
const layers = [
  { id: "free-1", x: 220 + 180, y: 220, move: { x: 180 } },
  { id: "free-2", x: 420 + 280, y: 220 - 200, move: { x: 280, y: -200 } },
  { id: "free-3", x: 620 + 120, y: 220, move: { x: 120 } },
];
/** A layer's own point (u, v), in frame CSS pixels. */
const at = (layer, u, v) => ({ x: layer.x + u * Math.cos(angle) - v * Math.sin(angle), y: layer.y + u * Math.sin(angle) + v * Math.cos(angle) });
const width = value => `#frame { width: ${value}px; }`;
const near = (actual, expected) => expected.every((value, index) => Math.abs(actual[index] - value) <= 12);

async function open(browser, { dpr = 1, css = "", clock = false } = {}) {
  const context = await browser.newContext({ viewport: { width: 900, height: 750 }, deviceScaleFactor: dpr });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", error => errors.push(String(error)));
  await page.goto("/policy-frames.html?owned=1");
  await page.waitForFunction(() => window.policyProbe?.state().mode === "gpu");
  if (css) await page.addStyleTag({ content: css });
  await page.evaluate(async ({ layers, clock }) => {
    const probe = window.policyProbe;
    for (let index = 0; index < 5; index++) await new Promise(requestAnimationFrame);
    await probe.settle();
    for (const { id, move } of layers) probe.controller.setTransform(id, { ...move, rotation: 20 });
    if (clock) probe.motions[0].play();
    await probe.settle();
    for (let index = 0; index < 5; index++) await new Promise(requestAnimationFrame);
  }, { layers, clock });
  expect(await page.evaluate(() => window.policyProbe.state().mode), "GPU before the change").toBe("gpu");
  return { context, page, errors };
}
/** Makes a change in a task of its own, between two frames, then lets ten frames pass. */
const change = (page, { inline, rule, body }) => page.evaluate(async ({ inline, rule, body }) => {
  await new Promise(requestAnimationFrame);
  await new Promise(resolve => setTimeout(resolve));
  if (inline) document.getElementById("frame").style.width = `${inline}px`;
  if (body) document.body.style.width = `${body}px`;
  if (rule) { const style = document.createElement("style"); style.textContent = rule; document.head.append(style); }
  for (let index = 0; index < 10; index++) await new Promise(requestAnimationFrame);
  await window.policyProbe.settle();
}, { inline, rule, body });
const mode = page => page.evaluate(() => { const { mode, reason } = window.policyProbe.state(); return { mode, reason }; });

/** GPU on, and each rotated layer drawn (unless `pixels` is false), cut and hit where it is in a frame `edge` px wide. */
async function placed(page, edge, pixels = true) {
  const state = await mode(page);
  expect(state.mode, state.reason).toBe("gpu");
  const frame = await page.locator("#frame").boundingBox();
  expect(frame.width).toBeCloseTo(edge, 1);
  const png = pixels ? PNG.sync.read(await page.screenshot()) : undefined, ratio = png && png.width / page.viewportSize().width;
  const pixel = ({ x, y }) => { const offset = (Math.floor((frame.y + y) * ratio) * png.width + Math.floor((frame.x + x) * ratio)) * 4; return [...png.data.subarray(offset, offset + 3)]; };
  const owner = point => page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest("[id^=free-]")?.id.slice(0, 6), { x: frame.x + point.x, y: frame.y + point.y });
  for (const layer of layers) {
    const inside = at(layer, 50, 60), beside = at(layer, -8, 60), far = at(layer, 100, 45);
    // `far`, near the layer's right corner, is drawn and hit only when the frame holds it.
    if (png) {
      expect(near(pixel(inside), BLUE), `${layer.id} drawn: ${pixel(inside)}`).toBe(true);
      expect(near(pixel(beside), WHITE), `nothing beside ${layer.id}: ${pixel(beside)}`).toBe(true);
      expect(near(pixel(far), far.x < edge ? BLUE : WHITE), `${layer.id} at ${far.x} in ${edge}: ${pixel(far)}`).toBe(true);
    }
    expect(await owner(far), `${layer.id} hit at ${far.x} in ${edge}`).toBe(far.x < edge ? layer.id : undefined);
    expect(await owner(beside)).toBeUndefined();
    const button = page.locator(`#${layer.id}-button`), count = Number((await button.textContent()).split(" ")[1]);
    const press = at(layer, 22, 18);
    await page.mouse.click(frame.x + beside.x, frame.y + beside.y);
    await page.mouse.click(frame.x + press.x, frame.y + press.y);
    await expect(button, "one click, on the button").toHaveText(`${layer.id} ${count + 1}`);
  }
}

for (const dpr of [1, 2]) for (const clock of [true, false]) for (const how of ["inline width", "stylesheet rule"]) for (const [from, to] of [[820, 780], [780, 820]]) {
  test(`${how}, ${from} to ${to} px, clock ${clock ? "running" : "idle"}: rotated layers stay on the GPU (DPR ${dpr})`, async ({ browser }) => {
    const { context, page, errors } = await open(browser, { dpr, clock, css: width(from) });
    try {
      await placed(page, from);
      await change(page, how === "inline width" ? { inline: to } : { rule: width(to) });
      await placed(page, to);
      expect(errors).toEqual([]);
    } finally { await context.close(); }
  });
}

for (const clock of [true, false]) {
  test(`a frame resized by its parent, clock ${clock ? "running" : "idle"}: rotated layers stay on the GPU`, async ({ browser }) => {
    const { context, page, errors } = await open(browser, { clock, css: "body { width: 820px; } #frame { width: 100%; }" });
    try {
      await change(page, { body: 780 });
      await placed(page, 780);
      await change(page, { body: 820 });
      await placed(page, 820);
      expect(errors).toEqual([]);
    } finally { await context.close(); }
  });

  test(`an output canvas with a border and padding around the frame, clock ${clock ? "running" : "idle"}: rotated layers stay on the GPU`, async ({ browser }) => {
    const { context, page, errors } = await open(browser, { clock, css: "#output { box-sizing: content-box; inset: -10px; border: 4px solid transparent; padding: 6px; }" });
    try {
      await change(page, { inline: 780 });
      await placed(page, 780);
      await change(page, { inline: 820 });
      await placed(page, 820);
      expect(errors).toEqual([]);
    } finally { await context.close(); }
  });

  test(`a new device pixel ratio, then a resize, clock ${clock ? "running" : "idle"}: rotated layers stay on the GPU`, async ({ browser }) => {
    const { context, page, errors } = await open(browser, { clock });
    try {
      const cdp = await context.newCDPSession(page);
      for (const deviceScaleFactor of [2, 1.5]) {
        await cdp.send("Emulation.setDeviceMetricsOverride", { width: 900, height: 750, deviceScaleFactor, mobile: false });
        await page.waitForFunction(dpr => devicePixelRatio === dpr, deviceScaleFactor);
        await change(page, {});
        await placed(page, 820, false);
        for (const inline of [780, 820]) {
          await change(page, { inline });
          await placed(page, inline, false);
        }
        expect(await page.evaluate(() => devicePixelRatio), "still at the new ratio").toBe(deviceScaleFactor);
      }
      expect(errors).toEqual([]);
    } finally { await context.close(); }
  });

  // The canvas content box is not the frame, so nothing cuts a rotated layer at the frame's edge.
  for (const { name, css, ...step } of [
    { name: "padding on the output canvas", rule: "#output { box-sizing: border-box; padding-right: 40px; }" },
    { name: "a border on the output canvas", rule: "#output { box-sizing: border-box; border-right: 40px solid; }" },
    { name: "a canvas that keeps its width while the frame narrows", css: "#output { width: 820px; }", inline: 780 },
  ]) test(`${name}, clock ${clock ? "running" : "idle"}: a rotated layer over the edge is still refused`, async ({ browser }) => {
    const { context, page } = await open(browser, { clock, css });
    try {
      await change(page, step);
      const state = await mode(page);
      expect(state.mode, state.reason).toBe("dom");
      expect(state.reason).toContain(REASON);
    } finally { await context.close(); }
  });
}
