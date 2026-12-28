/**
 * A resized layer's native hits stay where its pixels are, in every presented frame (`policy-frames.html`, `window.policyProbe`).
 *
 * A layer that grows needs a new capture, which the browser can present two frames later at the earliest. Until then core draws the
 * layer from its last capture with the geometry of the new size, and native hits reach no further than that capture. Before, the
 * last frame stayed on screen while the hits already had the new size, for two frames or for a whole CSS transition.
 *
 * The drawn box of `free-2` is read from the compositor's own frames (`frame-recorder.mjs`), each of which names the page's frame in
 * the colour of a plain element. The box of its hits is scanned with `elementFromPoint` in a task behind that frame.
 */
import { createRequire } from "node:module";
import { chromium } from "@playwright/test";
import { PNG } from "pngjs";
import { mkdir, writeFile } from "node:fs/promises";
import { test, expect } from "../helpers/current-browser.mjs";
import { previewURL } from "../helpers/urls.mjs";
import { browserLaunchOptions } from "../helpers/browser.mjs";
import { evidenceDirectory } from "../helpers/evidence.mjs";
import { startRecording } from "../helpers/frame-recorder.mjs";

const evidence = evidenceDirectory("core-resize-geometry"), WIDTH = 900, HEIGHT = 560, FRAMES = 22, ROW = 300;
const COLUMN = 520, polyfill = createRequire(import.meta.url).resolve("@underglass/html-in-canvas-polyfill/iife");
const healthy = /^Current content=drawable owning WebGPU canvas/;
const isBlue = color => color[2] > 180 && color[0] < 143;

/** Opens the fixture on the GPU; `free-2` (110 x 110 at x 420) is scaled 1.2 about `origin`. */
async function ready(page, origin, query = "") {
  const errors = [];
  page.on("pageerror", error => errors.push(String(error)));
  page.on("console", message => { if (message.type() === "error") errors.push(`console: ${message.text()}`); });
  await page.goto(`${previewURL}/policy-frames.html?owned=0${query}`);
  await page.waitForFunction(() => window.policyProbe?.state().mode === "gpu");
  await page.evaluate(async origin => {
    const { controller } = window.policyProbe;
    controller.setOrigin("free-2", origin);
    controller.setTransform("free-2", { scaleX: 1.2, scaleY: 1.2 });
    const tick = document.createElement("div");
    tick.id = "tick";
    tick.style.cssText = "position:absolute;left:20px;top:460px;width:100px;height:60px;background:rgb(0,0,0)";
    document.body.append(tick);
    /** The first and last x (CSS px) on the row where a native hit finds `free-2`. */
    window.hitBox = row => {
      let first = null, last = null;
      for (let x = 360; x < 660; x++) {
        if (document.elementFromPoint(x + 0.5, row)?.closest("#free-2")) { first ??= x; last = x; } else if (first !== null) break;
      }
      return [first, last];
    };
    /** The same on a column. */
    window.hitColumn = column => {
      let first = null, last = null;
      for (let y = 180; y < 420; y++) {
        if (document.elementFromPoint(column, y + 0.5)?.closest("#free-2")) { first ??= y; last = y; } else if (first !== null) break;
      }
      return [first, last];
    };
    await controller.settle();
  }, origin);
  return errors;
}
/** The first and last x (CSS px) on the row where `free-2` is drawn in a screenshot. */
function drawnBox(png) {
  const scale = png.width / WIDTH;
  let first = null, last = null;
  for (let x = 360; x < 660; x++) {
    const offset = (Math.floor(ROW * scale) * png.width + Math.floor((x + 0.5) * scale)) * 4;
    if (isBlue(png.data.subarray(offset, offset + 3))) { first ??= x; last = x; } else if (first !== null) break;
  }
  return [first, last];
}
/** The first and last y (CSS px) on the column where `free-2` is drawn in a screenshot. */
function drawnColumn(png) {
  const scale = png.width / WIDTH;
  let first = null, last = null;
  for (let y = 180; y < 420; y++) {
    const offset = (Math.floor((y + 0.5) * scale) * png.width + Math.floor(COLUMN * scale)) * 4;
    if (isBlue(png.data.subarray(offset, offset + 3))) { first ??= y; last = y; } else if (first !== null) break;
  }
  return [first, last];
}
const agree = (drawn, hit) => drawn[0] !== null && hit[0] !== null && Math.abs(drawn[0] - hit[0]) <= 1 && Math.abs(drawn[1] - hit[1]) <= 1;

/**
 * Resizes `free-2` in frame 7 and returns, per page frame that the compositor presented, the box drawn and the box hit. `from`: a
 * frame callback, one that runs behind core's own, or a CSS transition. `busy`: the page also writes a colour and a transform in every frame.
 */
async function sequence(page, dpr, { width, from, busy, change, column }) {
  const recorder = await startRecording(page, { width: WIDTH, height: HEIGHT, dpr });
  const hits = await page.evaluate(({ width, from, busy, change, column, FRAMES, ROW, COLUMN }) => new Promise(resolve => {
    const { controller, state } = window.policyProbe, output = document.getElementById("output"), tick = document.getElementById("tick"), other = document.getElementById("free-1");
    const sheet = new CSSStyleSheet(), channel = new MessageChannel(), hits = {};
    document.adoptedStyleSheets = [sheet];
    const resize = change ? new Function("layer", "sheet", change).bind(null, document.getElementById("free-2"), sheet) : () => sheet.replaceSync(`#free-2 { width: ${width}px !important; ${from === "transition" ? "transition: width 80ms linear;" : ""} }`);
    let n = 0;
    channel.port1.onmessage = () => { hits[n] = { box: column ? window.hitColumn(COLUMN) : window.hitBox(ROW), mode: state().mode }; };
    const frame = () => {
      if (++n > FRAMES) {
        // The recorder can drop a frame on a busy machine, and a page at rest presents no other: the marker goes on changing its blue.
        resolve(hits);
        const again = () => { tick.style.background = `rgb(${FRAMES * 10}, 200, ${n++ % 2 * 9})`; window.presenting = requestAnimationFrame(again); };
        again();
        return;
      }
      tick.style.background = `rgb(${n * 10}, 200, 0)`;
      if (busy) { other.style.backgroundColor = `rgb(200, ${n * 9}, 0)`; controller.setTransform("free-2", { scaleX: 1.2, scaleY: 1.2 }); }
      // A callback asked for behind the paint of frame 6 runs behind the one core asked for before it.
      if (from === "behind" && n === 6) output.addEventListener("paint", () => requestAnimationFrame(resize), { once: true });
      if (from !== "behind" && n === 7) resize();
      channel.port2.postMessage(0);
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }), { width, from, busy, change, column, FRAMES, ROW, COLUMN });
  await recorder.until(frame => tickOf(PNG.sync.read(Buffer.from(frame.data, "base64"))) === FRAMES, "the last frame of the sequence");
  await page.evaluate(() => cancelAnimationFrame(window.presenting));
  const drawn = new Map();
  for (const frame of await recorder.stop()) {
    const png = PNG.sync.read(Buffer.from(frame.data, "base64")), n = tickOf(png);
    if (n && !(n === FRAMES && drawn.has(n))) drawn.set(n, column ? drawnColumn(png) : drawnBox(png));
  }
  return [...drawn].filter(([n]) => hits[n]).map(([n, box]) => ({ n, drawn: box, hit: hits[n].box, mode: hits[n].mode }));
}
/** The page frame a recorded frame shows, or 0 before the first. */
function tickOf(png) {
  const scale = png.width / WIDTH, offset = (Math.floor(490 * scale) * png.width + Math.floor(70 * scale)) * 4;
  return png.data[offset + 1] > 190 && png.data[offset + 1] < 210 ? Math.round(png.data[offset] / 10) : 0;
}
async function check(page, dpr, name, origin, options) {
  const errors = await ready(page, origin), frames = await sequence(page, dpr, options);
  await page.evaluate(() => window.policyProbe.settle());
  const end = await page.evaluate(ROW => { const { mode, reason } = window.policyProbe.state(); return { mode, reason, hit: window.hitBox(ROW) }; }, ROW);
  const drawn = drawnBox(PNG.sync.read(await page.screenshot()));
  await mkdir(evidence, { recursive: true });
  await writeFile(`${evidence}/${name}.json`, JSON.stringify({ frames, end, drawn }, null, 2));
  // A busy machine presents fewer frames, but some of the six from the resize on have to be there for this to show anything.
  expect(frames.filter(frame => frame.n >= 7 && frame.n <= 12).length, "presented frames from the resize on").toBeGreaterThan(1);
  expect(frames.filter(frame => !agree(frame.drawn, frame.hit)), "presented frames whose pixels and hits differ").toEqual([]);
  expect(frames.filter(frame => frame.mode !== "gpu")).toEqual([]);
  expect(end.mode, end.reason).toBe("gpu");
  expect(end.reason).toMatch(healthy);
  const width = options.width * 1.2, left = origin === "center" ? 420 + options.width / 2 - width / 2 : 420;
  expect(agree(drawn, [Math.round(left), Math.round(left + width) - 1]), `the new size is drawn in the end: ${drawn}`).toBe(true);
  expect(agree(drawn, end.hit)).toBe(true);
  expect(errors).toEqual([]);
}

for (const dpr of [1, 2]) for (const origin of ["center", "top-left"]) for (const width of [160, 60]) for (const from of ["frame", "behind", "transition"]) {
  const busy = from !== "frame", name = `${from}-${origin}-${width}-dpr${dpr}`;
  test(`pixels and hits agree in every frame of a resize to ${width} px (${from}, origin ${origin}, DPR ${dpr})`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: WIDTH, height: HEIGHT }, deviceScaleFactor: dpr });
    try { await check(await context.newPage(), dpr, name, origin, { width, from, busy }); }
    finally { await context.close(); }
  });
}

for (const task of [false, true]) test(`a layer that is smaller for one draw is drawn and hit whole again (put back ${task ? "in a task" : "in the same frame"})`, async ({ page }) => {
  await page.setViewportSize({ width: WIDTH, height: HEIGHT });
  const errors = await ready(page, "top-left");
  await page.evaluate(async task => {
    const { controller } = window.policyProbe, layer = document.getElementById("free-2"), frame = () => new Promise(resolve => requestAnimationFrame(resolve));
    await frame();
    layer.style.width = "60px";
    controller.setTransform("free-2", { scaleX: 1.2, scaleY: 1.2, y: 1 });
    if (task) await new Promise(resolve => setTimeout(resolve));
    layer.style.width = "110px";
    await controller.settle();
    await frame(); await frame();
  }, task);
  const drawn = drawnBox(PNG.sync.read(await page.screenshot()));
  expect(drawn).toEqual([420, 551]);
  expect(agree(drawn, await page.evaluate(ROW => window.hitBox(ROW), ROW))).toBe(true);
  expect(await page.evaluate(() => window.policyProbe.state().mode)).toBe("gpu");
  expect(errors).toEqual([]);
});

test("pixels and hits agree in every frame of a resize at a real DPR of 1.5", async () => {
  const browser = await chromium.launch(browserLaunchOptions({ args: ["--force-device-scale-factor=1.5", "--window-size=1000,800"] }));
  try {
    const context = await browser.newContext({ viewport: null }), page = await context.newPage();
    // The recorded frames show the whole viewport, so it gets the size the boxes are read at.
    const cdp = await context.newCDPSession(page);
    await cdp.send("Emulation.setDeviceMetricsOverride", { width: WIDTH, height: HEIGHT, deviceScaleFactor: 0, mobile: false });
    await check(page, 1.5, "real-dpr", "center", { width: 160, from: "behind", busy: true });
  } finally { await browser.close(); }
});

for (const dpr of [1, 2]) test(`while a grown layer waits for its capture, real clicks land where it is drawn and the other layers move on (DPR ${dpr})`, async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: WIDTH, height: HEIGHT }, deviceScaleFactor: dpr }), page = await context.newPage();
  try {
    // The preparation of the new texture ends when the page says so, instead of a frame later.
    await page.addInitScript(() => {
      const pop = GPUDevice.prototype.popErrorScope;
      window.hold = Promise.resolve();
      GPUDevice.prototype.popErrorScope = function () { const held = window.hold; return pop.call(this).then(result => held.then(() => result)); };
    });
    const errors = await ready(page, "center"), uploads = () => page.evaluate(() => window.policyProbe.state().metrics.perLayer["free-2"].uploads);
    const before = await uploads();
    await page.evaluate(async () => {
      window.hold = new Promise(resolve => { window.letGo = resolve; });
      window.landed = [];
      document.addEventListener("click", event => window.landed.push(event.target.closest("#free-0, #free-1, #free-2, #free-3")?.id ?? null), true);
      const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
      document.getElementById("free-2").style.width = "160px";
      await frame(); await frame(); await frame();
      window.policyProbe.controller.setTransform("free-0", { x: 40 });
      await frame(); await frame(); await frame();
    });
    const shot = async () => PNG.sync.read(await page.screenshot());
    const at = (png, x, y) => { const offset = (Math.round(y * dpr) * png.width + Math.round(x * dpr)) * 4; return [...png.data.subarray(offset, offset + 3)]; };
    const held = await shot();
    // At 160 px the layer starts at x 404 and would end at 596; its capture is 110 px wide and ends at 536.
    expect(drawnBox(held)).toEqual([404, 535]);
    const hit = await page.evaluate(ROW => window.hitBox(ROW), ROW);
    expect(agree([404, 535], hit), `hits reach as far as the pixels: ${hit}`).toBe(true);
    expect(await uploads(), "no new capture yet").toBe(before);
    expect(isBlue(at(held, 165, ROW)), "the other layer moved meanwhile").toBe(true);
    for (const x of [406, 533, 560]) await page.mouse.click(x, ROW);
    expect(await page.evaluate(() => window.landed)).toEqual(["free-2", "free-2", null]);

    await page.evaluate(() => { window.letGo(); return window.policyProbe.settle(); });
    expect(drawnBox(await shot())).toEqual([404, 595]);
    await page.mouse.click(560, ROW);
    expect(await page.evaluate(() => window.landed.at(-1)), "the new part takes hits once it is drawn").toBe("free-2");
    expect(await uploads(), "from a fresh capture").toBeGreaterThan(before);
    const { mode, reason } = await page.evaluate(() => window.policyProbe.state());
    expect(mode, reason).toBe("gpu");
    expect(errors).toEqual([]);
  } finally { await context.close(); }
});

// The same growth of 50 px, made in ways that reach core differently: by the mutation it observes, by the resize observer, or by neither.
const contentBox = `layer.style.boxSizing = "content-box"; layer.style.width = layer.style.height = "94px";`;
const growths = {
  "an inline width": { change: `layer.style.width = "160px";` },
  "an inline height": { change: `layer.style.height = "160px";`, column: true },
  "inline padding": { before: contentBox, change: `layer.style.paddingRight = "58px";` },
  "a stylesheet's padding": { before: contentBox, change: `sheet.replaceSync("#free-2 { padding-right: 58px !important; }");` },
  "a stylesheet's border": { before: contentBox, change: `sheet.replaceSync("#free-2 { border-right: 50px solid rgb(30, 100, 220) !important; }");` },
  "an inline width of a layer that clips its content": { change: `layer.style.width = "160px";`, query: "&clip" },
};
for (const [name, { before = "", change, column = false, query = "" }] of Object.entries(growths)) for (const from of ["frame", "behind"]) test(`pixels and hits agree in every frame of a growth by ${name} (${from})`, async ({ page }) => {
  await page.setViewportSize({ width: WIDTH, height: HEIGHT });
  const errors = await ready(page, "center", query);
  await page.evaluate(async before => { new Function("layer", before)(document.getElementById("free-2")); await window.policyProbe.settle(); await new Promise(requestAnimationFrame); }, before);
  const frames = await sequence(page, 1, { from, busy: from === "behind", change, column });
  await page.evaluate(() => window.policyProbe.settle());
  expect(frames.filter(frame => frame.n >= 7 && frame.n <= 12).length, "presented frames from the resize on").toBeGreaterThan(1);
  expect(frames.filter(frame => !agree(frame.drawn, frame.hit)), "presented frames whose pixels and hits differ").toEqual([]);
  expect(frames.at(-1).drawn).toEqual(column ? [204, 395] : [404, 595]);
  expect(await page.evaluate(() => window.policyProbe.state().mode)).toBe("gpu");
  expect(errors).toEqual([]);
});

/** Lets the page hold the preparation of new textures: `window.hold = new Promise(...)`. */
const holdable = page => page.addInitScript(() => {
  const pop = GPUDevice.prototype.popErrorScope;
  window.hold = Promise.resolve();
  GPUDevice.prototype.popErrorScope = function () { const held = window.hold; return pop.call(this).then(result => held.then(() => result)); };
});

for (const rotate of [90, 30]) test(`the hits of a layer turned by ${rotate} degrees while it waits for its capture`, async ({ page }) => {
  await page.setViewportSize({ width: WIDTH, height: HEIGHT });
  await holdable(page);
  const errors = await ready(page, "center");
  await page.evaluate(async rotate => {
    const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
    window.policyProbe.controller.setTransform("free-2", { rotation: rotate }); await window.policyProbe.settle();
    window.hold = new Promise(resolve => { window.letGo = resolve; });
    document.getElementById("free-2").style.width = "160px";
    await frame(); await frame(); await frame();
  }, rotate);
  const compare = async () => {
    const png = PNG.sync.read(await page.screenshot());
    const blue = (x, y) => { const offset = (y * png.width + x) * 4; return isBlue(png.data.subarray(offset, offset + 3)); };
    const hits = await page.evaluate(() => { const hits = []; for (let y = 180; y < 420; y += 4) for (let x = 370; x < 612; x += 4) { const hit = document.elementFromPoint(x + 0.5, y + 0.5); if (!hit?.closest("button")) hits.push([x, y, !!hit?.closest("#free-2")]); } return hits; });
    // Points inside or outside by more than 2 px, away from the button.
    const clear = hits.map(([x, y, hit]) => ({ x, y, hit, drawn: blue(x, y) })).filter(({ x, y, drawn }) => [[-2, 0], [2, 0], [0, -2], [0, 2]].every(([dx, dy]) => blue(x + dx, y + dy) === drawn));
    return { empty: clear.filter(point => point.hit && !point.drawn).length, dead: clear.filter(point => !point.hit && point.drawn).length, drawn: clear.filter(point => point.drawn).length };
  };
  const held = await compare();
  await page.evaluate(() => { window.letGo(); return window.policyProbe.settle(); });
  const end = await compare();
  console.log(`turned ${rotate}: ${JSON.stringify({ held, end })}`);
  expect(held.drawn).toBeGreaterThan(400);
  expect(held.dead, "every drawn point takes hits").toBe(0);
  if (rotate === 90) expect(held.empty, "no hit where nothing is drawn").toBe(0);
  expect(end.dead).toBe(0);
  expect(errors).toEqual([]);
});

test("a layer whose drawn part is outside the stage takes no hits in the part it gained until that is drawn", async ({ page }) => {
  await page.setViewportSize({ width: WIDTH, height: HEIGHT });
  await holdable(page);
  const errors = await ready(page, "top-left");
  const hits = () => page.evaluate(() => { let hits = 0; for (let x = 0; x < 60; x++) if (document.elementFromPoint(x + 0.5, 300)?.closest("#free-2")) hits++; return hits; });
  await page.evaluate(async () => {
    const { controller, settle } = window.policyProbe, frame = () => new Promise(resolve => requestAnimationFrame(resolve));
    controller.setTransform("free-0", { y: -180 }); controller.setTransform("free-2", { x: -540 }); await settle();
    window.hold = new Promise(resolve => { window.letGo = resolve; });
    document.getElementById("free-2").style.width = "160px";
    await frame(); await frame(); await frame();
  });
  expect(await page.evaluate(() => window.policyProbe.state().mode)).toBe("gpu");
  expect(await hits()).toBe(0);
  await page.evaluate(() => { window.letGo(); return window.policyProbe.settle(); });
  expect(await hits()).toBe(40);
  expect(errors).toEqual([]);
});

const relief = (width, outset) => ({ kind: "relief", bounds: "layer", interaction: "material", media: "identity", fallback: "static", scene: {
  format: "strata-scene", version: 1, extent: { width, height: 110 }, outset: { top: outset, right: outset, bottom: outset, left: outset }, backdrop: "#ffffff", light: { azimuth: 323, elevation: 41 },
  bevel: { width: 6, gain: 1, profile: "quarter-round" }, shadow: { strength: 0.6 }, interior: { max: 0.04 },
  state: { hoverHeight: 1.6, pressHeight: 0.25, hoverLift: 0.02, pressSink: 0.03 }, focus: { colour: "#2563eb", width: 2, offset: 2 },
  materials: { face: { base: { roughness: 0.6 } } }, primitives: [{ face: "raised", rect: [0, 0, width, 110], radius: 10, height: 12, material: "face" }] } });
test("while a grown layer keeps the scene of its capture, a layer that shrank has its new one", async ({ page }) => {
  await page.setViewportSize({ width: WIDTH, height: HEIGHT });
  await holdable(page);
  const errors = await ready(page, "top-left");
  // `free-2` starts at x 420 and `free-0` at 20; both are 110 px wide.
  await page.evaluate(async ({ first }) => {
    const { controller, settle } = window.policyProbe;
    controller.setTransform("free-2", {});
    window.handles = [controller.setMaterial("free-2", first), controller.setMaterial("free-0", first)];
    await settle();
  }, { first: relief(110, 16) });
  const area = async (x, width) => { const png = PNG.sync.read(await page.screenshot({ clip: { x, y: 190, width, height: 180 } })); return png.data; };
  const differ = (a, b) => { let count = 0; for (let at = 0; at < a.length; at += 4) if (Math.max(...[0, 1, 2].map(channel => Math.abs(a[at + channel] - b[at + channel]))) > 3) count++; return count; };
  const grownBefore = await area(400, 170);
  await page.evaluate(async ({ grown, shrunk }) => {
    const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
    window.hold = new Promise(resolve => { window.letGo = resolve; });
    document.getElementById("free-2").style.width = "160px"; document.getElementById("free-0").style.width = "80px";
    window.handles[0].update(grown.scene); window.handles[1].update(shrunk.scene);
    await frame(); await frame(); await frame();
  }, { grown: relief(160, 0), shrunk: relief(80, 16) });
  const grownHeld = await area(400, 170), shrunkHeld = await area(0, 150);
  await page.evaluate(() => { window.letGo(); return window.policyProbe.settle(); });
  const result = { grown: differ(grownBefore, grownHeld), shrunk: differ(shrunkHeld, await area(0, 150)), grew: differ(grownHeld, await area(400, 170)) };
  console.log(JSON.stringify(result));
  expect(result.grew, "the grown layer is drawn anew in the end").toBeGreaterThan(1000);
  expect(result.grown, "pixels of the grown layer that changed before its capture").toBe(0);
  expect(result.shrunk, "pixels of the shrunk layer that are not those of its new scene").toBe(0);
  expect(await page.evaluate(() => window.policyProbe.state().mode)).toBe("gpu");
  expect(errors).toEqual([]);
});

/** Runs `work` in the paint that draws the new capture of a grown `free-2`, behind core's own listener. */
const inPublishingPaint = (page, work) => page.evaluate(work => new Promise(resolve => {
  const output = document.getElementById("output"), layer = document.getElementById("free-2"), uploads = () => window.policyProbe.state().metrics.perLayer["free-2"].uploads, before = uploads();
  const paint = () => { if (uploads() === before) return; output.removeEventListener("paint", paint); new Function("layer", work)(layer); resolve(); };
  output.addEventListener("paint", paint);
  layer.style.width = "160px";
}), work);

test("a document hidden before the hits follow a new capture settles, and shows them where the pixels are", async ({ page }) => {
  await page.setViewportSize({ width: WIDTH, height: HEIGHT });
  // Like a hidden tab, this one runs no frame callback while `document.hidden`.
  await page.addInitScript(() => {
    let hidden = false; const late = new Map(), ask = window.requestAnimationFrame.bind(window), cancel = window.cancelAnimationFrame.bind(window);
    Object.defineProperty(document, "hidden", { configurable: true, get: () => hidden });
    window.requestAnimationFrame = work => { const id = ask(time => { if (hidden) late.set(id, work); else work(time); }); return id; };
    window.cancelAnimationFrame = id => { late.delete(id); cancel(id); };
    window.show = value => { hidden = !value; document.dispatchEvent(new Event("visibilitychange")); if (value) { const works = [...late.values()]; late.clear(); for (const work of works) ask(work); } };
  });
  const errors = await ready(page, "center");
  await inPublishingPaint(page, "window.show(false);");
  const settled = await page.evaluate(() => Promise.race([window.policyProbe.settle().then(() => "settled", String), new Promise(resolve => setTimeout(resolve, 5000, "waits"))]));
  expect(settled).toBe("settled");
  expect(agree([404, 595], await page.evaluate(ROW => window.hitBox(ROW), ROW)), "hits of what the canvas was left with").toBe(true);
  await page.evaluate(async () => { window.show(true); await window.policyProbe.settle(); });
  expect(drawnBox(PNG.sync.read(await page.screenshot()))).toEqual([404, 595]);
  expect(await page.evaluate(() => window.policyProbe.state().mode)).toBe("gpu");
  expect(errors).toEqual([]);
});

test("a layer that leaves the document for less than a frame before its hits follow keeps the GPU on", async ({ page }) => {
  await page.setViewportSize({ width: WIDTH, height: HEIGHT });
  const errors = await ready(page, "center");
  await inPublishingPaint(page, "const { parentNode, nextSibling } = layer; layer.remove(); requestAnimationFrame(() => parentNode.insertBefore(layer, nextSibling));");
  await page.evaluate(async () => { for (let index = 0; index < 4; index++) await new Promise(requestAnimationFrame); await window.policyProbe.settle(); });
  const { mode, reason } = await page.evaluate(() => window.policyProbe.state());
  expect(mode, reason).toBe("gpu");
  expect(drawnBox(PNG.sync.read(await page.screenshot()))).toEqual([404, 595]);
  expect(agree([404, 595], await page.evaluate(ROW => window.hitBox(ROW), ROW))).toBe(true);
  expect(errors).toEqual([]);
});

test("pixels and hits agree in every frame on the polyfill, whose paint is presented with its own frame", async () => {
  const browser = await chromium.launch(browserLaunchOptions({ native: false }));
  try {
    const page = await browser.newPage({ viewport: { width: WIDTH, height: HEIGHT }, deviceScaleFactor: 1 });
    await page.addInitScript({ path: polyfill });
    await ready(page, "center");
    const frames = await sequence(page, 1, { from: "frame", busy: false, change: `layer.style.width = "160px";` });
    console.log("polyfill", frames.map(frame => `${frame.n}:${frame.drawn}/${frame.hit}`).join(" "));
    expect(frames.filter(frame => frame.n >= 7 && frame.n <= 12).length).toBeGreaterThan(1);
    expect(frames.filter(frame => !agree(frame.drawn, frame.hit))).toEqual([]);
    expect(frames.at(-1).drawn).toEqual([404, 595]);
  } finally { await browser.close(); }
});

test("content that changes with and after a growth is shown, and the other layers' content all along", async ({ page }) => {
  await page.setViewportSize({ width: WIDTH, height: HEIGHT });
  const errors = await ready(page, "center"), recorder = await startRecording(page, { width: WIDTH, height: HEIGHT, dpr: 1 });
  await page.evaluate(FRAMES => new Promise(resolve => {
    const tick = document.getElementById("tick"), layer = document.getElementById("free-2"), other = document.getElementById("free-1");
    let n = 0;
    const frame = () => {
      n++;
      const shown = Math.min(n, FRAMES);
      tick.style.background = `rgb(${shown * 10}, 200, ${n % 2 * 9})`;
      layer.style.backgroundColor = other.style.backgroundColor = `rgb(30, ${shown * 10}, 220)`;
      if (n === 7) layer.style.width = "160px";
      if (n === FRAMES + 6) resolve(); else requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }), FRAMES);
  const green = (png, x) => Math.round(png.data[(ROW * png.width + x) * 4 + 1] / 10);
  await recorder.until(frame => { const png = PNG.sync.read(Buffer.from(frame.data, "base64")); return tickOf(png) === FRAMES && green(png, 480) === FRAMES; }, "the last colour");
  const behind = (await recorder.stop()).map(frame => PNG.sync.read(Buffer.from(frame.data, "base64"))).map(png => ({ n: tickOf(png), grown: tickOf(png) - green(png, 480), other: tickOf(png) - green(png, 275) })).filter(({ n }) => n > 1);
  console.log(JSON.stringify(behind.map(({ n, grown, other }) => [n, grown, other])));
  const worst = key => Math.max(...behind.map(frame => frame[key]));
  expect(worst("other"), "frames another layer's content is behind").toBeLessThanOrEqual(3);
  expect(worst("grown"), "frames the grown layer's content is behind").toBeLessThanOrEqual(3);
  expect(errors).toEqual([]);
});
