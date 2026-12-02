/**
 * A `<canvas>` inside a layer (issue #184). Two pages:
 * - `canvas-capture-raw.html` (`window.canvasCapture`, `window.canvasMarked`): no core, one `content="drawable"` output canvas and
 *   `drawElementImage`. It pins what this browser build captures of a nested canvas, unmarked and marked `content="drawable"` itself
 *   (before attaching, after attaching, after attaching then resized and redrawn), so a browser change is noticed here first;
 * - `core-canvas-content.html` (`window.canvasContent`): core with a probe layer and a plain layer. Core marks every `<canvas>` in an
 *   enrolled layer `content="drawable"` while GPU presents (at admission and for one added later), restores the author's value when GPU
 *   ends, and captures it like any content.
 * Measured on Canary 158.0.8112.0: an unmarked nested canvas is captured only when it is the first thing attached to its layer; a marked one
 * is captured in every arrangement and variant. At DPR 1 and 2; decoded screenshots. The OffscreenCanvas tests assert a paint per commit, which
 * needs Chromium main #1748781 (Canary 160.0.8172.0 or later): they fail on an older build.
 */
import { test, expect } from "../helpers/current-browser.mjs";
import { mkdir, writeFile } from "node:fs/promises";
import { PNG } from "pngjs";
import { evidenceDirectory } from "../helpers/evidence.mjs";

const viewport = { width: 1280, height: 720 };
const BACKGROUND = [233, 235, 239], RED = [200, 40, 40], GREEN = [40, 160, 60], BLUE = [40, 40, 200], YELLOW = [230, 200, 20];
const near = (actual, expected, tolerance = 8) => actual.every((value, index) => Math.abs(value - expected[index]) <= tolerance);
const evidence = async (name, value) => {
  await mkdir(evidenceDirectory("core-canvas-content"), { recursive: true });
  await writeFile(`${evidenceDirectory("core-canvas-content")}/${name}.json`, JSON.stringify(value, null, 2));
};

async function open(browser, dpr, path) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: dpr });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", error => errors.push(String(error)));
  page.on("console", message => { if (message.type() === "error") errors.push(`console: ${message.text()}`); });
  await page.goto(path);
  return { context, page, errors };
}
async function openCore(browser, dpr) {
  const opened = await open(browser, dpr, "/core-canvas-content.html");
  await opened.page.waitForFunction(() => window.canvasContent, null, { timeout: 60000 });
  await opened.page.addStyleTag({ content: "#status { display: none !important; }" });
  const call = (name, ...args) => opened.page.evaluate(async ({ name, args }) => {
    const api = await window.canvasContent.ready, value = api[name];
    return typeof value === "function" ? value(...args) : value;
  }, { name, args });
  const shot = async () => PNG.sync.read(await opened.page.screenshot());
  const frames = n => opened.page.evaluate(async n => { for (let i = 0; i < n; i++) await new Promise(resolve => requestAnimationFrame(resolve)); }, n);
  return { ...opened, call, shot, frames };
}
/** The pixel at the centre of a client box in a screenshot. */
function centre(png, box, dpr) {
  const x = Math.round((box.x + box.width / 2) * dpr), y = Math.round((box.y + box.height / 2) * dpr), offset = (y * png.width + x) * 4;
  return [png.data[offset], png.data[offset + 1], png.data[offset + 2]];
}
const healthy = /^Current content=drawable owning WebGPU canvas/;

test.describe("the raw browser behaviour (no core)", () => {
  async function raw(browser, only, reverse = false) {
    const { context, page, errors } = await open(browser, 1, "/canvas-capture-raw.html");
    try {
      await page.waitForFunction(() => window.canvasCapture, null, { timeout: 60000 });
      const result = await page.evaluate(({ only, reverse }) => window.canvasCapture.run(only, reverse), { only, reverse });
      expect(errors).toEqual([]);
      return result;
    } finally { await context.close(); }
  }
  const variants = ["2d-fill", "2d-drawImage", "2d-after-frame", "webgl", "webgl-preserve", "2d-read-frequently", "img-of-toDataURL", "offscreen",
    "nested-drawable-canvas", "deep-2d", "hidden-then-shown-2d"];

  test("unmarked, each variant alone in a layer is captured, with fresh pixels after a redraw", async ({ browser }) => {
    const table = [];
    for (const id of variants) {
      const [row] = await raw(browser, [id]);
      table.push(row);
      expect(row.ownBitmap, `${id}: the canvas itself holds its pixels`).toEqual(row.id === "2d-after-frame" ? GREEN : row.expected);
      expect(row.capturesFirst || id === "2d-after-frame" || id === "hidden-then-shown-2d", `${id}: captured (${row.snapshotFirst})`).toBe(true);
      expect(row.capturesSecond, `${id}: captured after the redraw/show (${row.snapshotSecond})`).toBe(true);
    }
    const [holder] = await raw(browser, ["nested-canvas-holding-canvas"]);
    table.push(holder);
    expect(holder.blank, "canvas holding a drawable child: blank").toBe(true);
    await evidence("raw-alone", table);
  });

  test("unmarked, with the variants together only the first-attached canvas is captured; the img and a nested drawable canvas are", async ({ browser }) => {
    const rows = await raw(browser, undefined);
    const byId = Object.fromEntries(rows.map(row => [row.id, row]));
    await evidence("raw-together", rows);
    expect(byId["2d-fill"].capturesSecond, "the first canvas").toBe(true);
    for (const id of ["2d-drawImage", "2d-after-frame", "webgl", "webgl-preserve", "2d-read-frequently", "offscreen", "nested-canvas-holding-canvas", "deep-2d", "hidden-then-shown-2d"]) {
      expect(byId[id].blank, `${id}: blank behind the first canvas (${byId[id].snapshotSecond})`).toBe(true);
    }
    for (const id of ["img-of-toDataURL", "nested-drawable-canvas"]) expect(byId[id].capturesSecond, `${id} is captured`).toBe(true);
    const reversed = Object.fromEntries((await raw(browser, undefined, true)).map(row => [row.id, row]));
    expect(reversed["hidden-then-shown-2d"].capturesSecond, "reversed: the first canvas").toBe(true);
    for (const id of ["2d-fill", "2d-drawImage", "webgl", "2d-read-frequently", "offscreen", "deep-2d"]) expect(reversed[id].blank, `reversed ${id}: blank`).toBe(true);
  });

  const kinds = ["2d-fill", "2d-drawImage", "2d-after-frame", "webgl", "webgl-preserve", "2d-read-frequently", "offscreen", "deep", "hidden-then-shown"];
  const arrangements = ["alone", "after-div", "after-img", "last-of-three", "insert-before"];
  for (const mode of ["before", "after", "resize"]) {
    test(`marked content="drawable" (${mode === "before" ? "set before attaching" : mode === "after" ? "set after attaching" : "set, then resized and redrawn"}): every variant in every arrangement is captured`, async ({ browser }) => {
      const { context, page, errors } = await open(browser, 1, "/canvas-capture-raw.html");
      try {
        await page.waitForFunction(() => window.canvasMarked, null, { timeout: 60000 });
        const table = [];
        for (const kind of kinds) for (const arrangement of arrangements) {
          await page.reload();
          await page.waitForFunction(() => window.canvasMarked, null, { timeout: 60000 });
          const row = await page.evaluate(a => window.canvasMarked.runMarked(a.kind, a.mode, a.arrangement), { kind, mode, arrangement });
          table.push(row);
          const label = `${mode} ${kind} ${arrangement}`;
          // An OffscreenCanvas-transferred canvas cannot be resized by the platform, marked or not: the throw is the platform's.
          expect(row.errors.filter(text => !(kind === "offscreen" && mode === "resize" && /InvalidStateError/.test(text))), `${label}: no error`).toEqual([]);
          expect(row.capturesSecond, `${label}: captured (${row.snapshotSecond}, expected ${row.expectedSecond})`).toBe(true);
          if (mode !== "resize" && kind !== "hidden-then-shown") expect(row.capturesFirst, `${label}: captured at the first snapshot (${row.snapshotFirst})`).toBe(true);
          for (const other of row.others) expect(other.captures, `${label}: the other canvas ${other.name} (${other.second})`).toBe(true);
        }
        expect(errors).toEqual([]);
        await evidence(`raw-marked-${mode}`, table);
      } finally { await context.close(); }
    });
  }

  // An OffscreenCanvas commit raises a paint from Chromium main #1748781 (crbug 576333010; first in Canary 160.0.8172.0), drawn from the main
  // thread or a worker. On an older build the two offscreen kinds raise none and this test fails: the suite targets the installed Canary.
  test("a redraw of a marked canvas raises a paint event of its own for every kind, an OffscreenCanvas-transferred one drawn from the main thread or a worker included", async ({ browser }) => {
    const { context, page, errors } = await open(browser, 1, "/canvas-capture-raw.html");
    try {
      const rows = {};
      for (const kind of ["2d", "2d-read-frequently", "webgl", "webgl-preserve", "bitmaprenderer", "offscreen", "offscreen-worker"]) {
        await page.reload();
        await page.waitForFunction(() => window.canvasMarked, null, { timeout: 60000 });
        rows[kind] = await page.evaluate(kind => window.canvasMarked.paintsAfterRedraw(kind), kind);
      }
      await evidence("raw-marked-redraw-paints", rows);
      for (const kind of ["2d", "2d-read-frequently", "webgl", "webgl-preserve", "bitmaprenderer"]) {
        expect(rows[kind].paints, `${kind}: one paint per redraw`).toEqual([1, 1, 1]);
        expect(near(rows[kind].last, BLUE), `${kind}: the layer shows the last colour (${rows[kind].last})`).toBe(true);
      }
      for (const kind of ["offscreen", "offscreen-worker"]) {
        // The first count can also hold the layer's own first paint (the background, seen headful): one or two.
        const { paints } = rows[kind];
        expect(paints[0], `${kind}: the first commit's paint (${paints})`).toBeGreaterThanOrEqual(1);
        expect(paints[0], `${kind}: the first commit's paint (${paints})`).toBeLessThanOrEqual(2);
        expect(paints.slice(1), `${kind}: one paint per later commit`).toEqual([1, 1]);
        expect(near(rows[kind].last, BLUE), `${kind}: the layer shows the last colour (${rows[kind].last})`).toBe(true);
        // Each commit's own paint already sees its colour.
        const seen = rows[kind].seen.slice(-3);
        [RED, GREEN, BLUE].forEach((colour, index) => expect(near(seen[index], colour), `${kind}: commit ${index} is seen in its paint (${seen[index]})`).toBe(true));
      }
      expect(errors).toEqual([]);
    } finally { await context.close(); }
  });

  test("scopes core does not mark: a lone canvas in an open shadow root, and a canvas that hosts a drawable child, are captured as an unmarked canvas is (first in the layer)", async ({ browser }) => {
    const { context, page, errors } = await open(browser, 1, "/canvas-capture-raw.html");
    try {
      const rows = [];
      for (const variant of ["shadow", "nested-host"]) for (const marked of [false, true]) {
        await page.reload();
        await page.waitForFunction(() => window.canvasMarked, null, { timeout: 60000 });
        const row = await page.evaluate(a => window.canvasMarked.scopes(a.variant, a.marked), { variant, marked });
        rows.push(row);
        // After a painted div, where an unmarked plain canvas would be the layer background; both are the canvas bitmap, marked or not.
        expect(row.red, `${variant} marked=${marked}: the canvas bitmap (${row.pixel})`).toBe(true);
      }
      await evidence("raw-scopes", rows);
      expect(errors).toEqual([]);
    } finally { await context.close(); }
  });

  for (const kind of ["2d", "webgl"]) {
    test(`the mark's side effects on the canvas itself (${kind}): layout, context, toDataURL, DOM pixels and hits unchanged`, async ({ browser }) => {
      const { context, page, errors } = await open(browser, 1, "/canvas-capture-raw.html");
      try {
        await page.waitForFunction(() => window.canvasMarked, null, { timeout: 60000 });
        const rows = {};
        for (const withMark of [false, true]) {
          await page.reload();
          await page.waitForFunction(() => window.canvasMarked, null, { timeout: 60000 });
          const row = await page.evaluate(a => window.canvasMarked.markEffects(a.kind, a.withMark), { kind, withMark });
          const png = PNG.sync.read(await page.screenshot());
          const offset = (Math.round(row.clientCentre[1]) * png.width + Math.round(row.clientCentre[0])) * 4;
          row.screenshotCentre = [png.data[offset], png.data[offset + 1], png.data[offset + 2]];
          rows[withMark ? "marked" : "unmarked"] = row;
        }
        await evidence(`mark-effects-${kind}`, rows);
        const { marked, unmarked } = rows;
        expect(unmarked.contentAfter, "an unmarked canvas is not drawable").not.toBe("drawable");
        expect(marked.contentAfter).toBe("drawable");
        expect(marked.rectBefore, "layout before and after the mark").toEqual(marked.rectAfter);
        expect(marked.rectAfter, "layout equals the unmarked canvas's").toEqual(unmarked.rectAfter);
        expect(marked.sameContext, "getContext returns the same context").toBe(true);
        expect(near(marked.toDataURLPixel, RED), "toDataURL still works").toBe(true);
        expect(near(marked.screenshotCentre, RED), `its own DOM presentation is unchanged (${marked.screenshotCentre})`).toBe(true);
        expect(near(unmarked.screenshotCentre, RED), "same as unmarked").toBe(true);
        expect(marked.hitOnCanvas, "native hit lands on the canvas").toBe(true);
        expect(errors).toEqual([]);
      } finally { await context.close(); }
    });
  }
});

for (const dpr of [1, 2]) {
  test.describe(`core, DPR ${dpr}`, () => {
    const colours = { "2d": RED, "2d-blue": BLUE, "2d-read-frequently": RED, webgl: YELLOW, "webgl-preserve": YELLOW, offscreen: RED, img: BLUE, div: GREEN };
    async function measure(browser, kinds) {
      const { context, call, shot, errors } = await openCore(browser, dpr);
      try {
        expect((await call("state")).mode, "starts on GPU").toBe("gpu");
        // No invalidate for an OffscreenCanvas-transferred canvas: its commit raises a paint (Chromium main #1748781 and later).
        await call("install", kinds);
        const state = await call("state");
        expect(state.mode, `GPU stays on (${state.reason})`).toBe("gpu");
        expect(state.reason).toMatch(healthy);
        const png = await shot();
        const out = [];
        for (let index = 0; index < kinds.length; index++) out.push(centre(png, await call("slot", index), dpr));
        expect(errors).toEqual([]);
        return out;
      } finally { await context.close(); }
    }

    test("every canvas in a layer is captured whatever its kind or place, and GPU stays on", async ({ browser }) => {
      const rows = {};
      for (const kinds of [["2d"], ["webgl"], ["webgl-preserve"], ["offscreen"], ["2d-read-frequently"], ["2d", "2d-blue"], ["2d", "div"], ["2d", "img"],
        ["div", "2d"], ["img", "2d", "2d-blue"], ["webgl", "2d"], ["2d", "div", "2d-blue"], ["div", "img", "2d", "webgl", "offscreen", "2d-blue", "2d-read-frequently", "webgl-preserve"]]) {
        const name = kinds.join(",");
        rows[name] = await measure(browser, kinds);
        kinds.forEach((kind, index) => expect(near(rows[name][index], colours[kind]), `${name}: slot ${index} (${kind}) is ${rows[name][index]}, expected ${colours[kind]}`).toBe(true));
      }
      await evidence(`core-dpr${dpr}`, rows);
    });

    test("a canvas redrawn or resized stays fresh, and hits land on the canvas and beside it", async ({ browser }) => {
      const { context, call, shot, page, errors } = await openCore(browser, dpr);
      try {
        await call("install", ["div", "2d", "2d-blue"]);
        await call("redraw", 1, BLUE);
        let png = await shot();
        expect(near(centre(png, await call("slot", 1), dpr), BLUE), `fresh after a redraw (${centre(png, await call("slot", 1), dpr)})`).toBe(true);
        await call("resize", 2, GREEN);
        png = await shot();
        expect(near(centre(png, await call("slot", 2), dpr), GREEN), `fresh after a resize and redraw (${centre(png, await call("slot", 2), dpr)})`).toBe(true);
        expect(near(centre(png, await call("slot", 0), dpr), GREEN), "the div beside them").toBe(true);
        expect((await call("state")).mode).toBe("gpu");
        const hit = async (x, y) => page.evaluate(({ x, y }) => { const e = document.elementFromPoint(x, y); return e ? (e.getAttribute("data-slot") ?? e.id) : null; }, { x, y });
        const canvas = await call("slot", 1);
        expect(await hit(canvas.x + canvas.width / 2, canvas.y + canvas.height / 2), "native hit on the canvas").toBe("1");
        expect(await hit(canvas.x + canvas.width + 8, canvas.y + canvas.height / 2), "beside the canvas: the layer").toBe("probe");
        const plain = await call("box", "plain-button");
        expect(await hit(plain.x + plain.width / 2, plain.y + plain.height / 2), "the plain layer's button").toBe("plain-button");
        expect(errors).toEqual([]);
      } finally { await context.close(); }
    });

    test("a canvas added later is marked and captured within a frame or two, GPU on", async ({ browser }) => {
      const { context, call, shot, page, frames, errors } = await openCore(browser, dpr);
      try {
        await call("install", ["div"]);
        const index = await call("appendOnly", "2d");
        await frames(2);
        const state = await call("state");
        expect(state.mode, state.reason).toBe("gpu");
        expect(await call("content", index), "marked").toBe("drawable");
        expect(near(centre(await shot(), await call("slot", index), dpr), RED), "captured").toBe(true);
        // A second and third, one a different kind, in the same frame.
        const more = [await call("appendOnly", "webgl"), await call("appendOnly", "2d-blue")];
        await frames(2);
        const png = await shot();
        expect(near(centre(png, await call("slot", more[0]), dpr), YELLOW) && near(centre(png, await call("slot", more[1]), dpr), BLUE), "both captured").toBe(true);
        expect((await call("state")).mode).toBe("gpu");
        expect(await page.evaluate(() => document.querySelectorAll("canvas[content=drawable]").length), "output canvas plus three marked").toBe(4);
        expect(errors).toEqual([]);
      } finally { await context.close(); }
    });

    test("the mark follows GPU: given back on disable, restored to the author's value, kept when the author set it, dropped when a canvas leaves its layer", async ({ browser }) => {
      const { context, call, errors } = await openCore(browser, dpr);
      try {
        await call("install", ["2d", "2d-blue", "webgl", "2d-read-frequently"], [null, "fallback", "drawable", null]);
        expect(await call("content", 0), "marked").toBe("drawable");
        expect(await call("content", 1), "the author's fallback is replaced while GPU presents").toBe("drawable");
        expect(await call("content", 2)).toBe("drawable");
        // Layout does not move: the slot's box in GPU equals its box in DOM.
        const gpuBoxes = [await call("slot", 0), await call("slot", 1)];
        await call("disable");
        expect((await call("state")).mode).toBe("dom");
        expect(await call("content", 0), "no value before: none again").toBe(null);
        expect(await call("content", 1), "the author's value is back").toBe("fallback");
        expect(await call("content", 2), "the author set drawable: kept").toBe("drawable");
        const domBoxes = [await call("slot", 0), await call("slot", 1)];
        domBoxes.forEach((box, i) => ["x", "y", "width", "height"].forEach(key => expect(Math.abs(box[key] - gpuBoxes[i][key]), `slot ${i} ${key} is the same in GPU and DOM`).toBeLessThan(0.51)));
        // Enabling again marks them again; a canvas that leaves its layer gets its own value back while GPU stays on.
        const enabled = await call("enable");
        expect(enabled.mode, enabled.reason).toBe("gpu");
        expect(await call("content", 0)).toBe("drawable");
        expect(await call("content", 1)).toBe("drawable");
        await call("leave", 1);
        expect(await call("content", 1), "left the layer: the author's value").toBe("fallback");
        expect(await call("content", 0), "still in the layer").toBe("drawable");
        // Dispose gives everything back.
        await call("dispose");
        expect(await call("content", 0), "disposed").toBe(null);
        expect(await call("content", 3), "disposed").toBe(null);
        expect(await call("content", 2), "the author's drawable stays").toBe("drawable");
        expect(errors).toEqual([]);
      } finally { await context.close(); }
    });

    test("a value the author or a framework writes while GPU presents is remembered and restored, absent and empty included", async ({ browser }) => {
      const { context, call, frames, errors } = await openCore(browser, dpr);
      try {
        await call("install", ["2d", "2d-blue", "2d-read-frequently", "webgl"], ["fallback", "fallback", "", "drawable"]);
        expect(await call("content", 2), "an empty author value is replaced").toBe("drawable");
        await call("setAttribute", 0, "content", "other");
        await call("setAttribute", 1, "content", null);
        await call("setAttribute", 3, "content", "later");
        await frames(3);
        await call("settle");
        for (const index of [0, 1, 2, 3]) expect(await call("content", index), `slot ${index} is marked again`).toBe("drawable");
        await call("disable");
        expect(await call("content", 0), "the changed value comes back").toBe("other");
        expect(await call("content", 1), "a removal: absent").toBe(null);
        expect(await call("content", 2), "the empty string, exactly").toBe("");
        expect(await call("content", 3), "an author drawable, then changed").toBe("later");
        // A canvas that left every layer is forgotten: the author's later write stands.
        await call("enable");
        await call("leave", 0);
        await call("setAttribute", 0, "content", "z");
        await call("settle");
        expect(await call("content", 0), "a forgotten canvas keeps the author's write").toBe("z");
        expect(errors).toEqual([]);
      } finally { await context.close(); }
    });

    test("a released layer gives its canvases back; a canvas moved between two layers stays marked; a diagnosed fallback restores", async ({ browser }) => {
      const { context, call, frames, errors } = await openCore(browser, dpr);
      try {
        await call("install", ["2d", "2d-blue"], ["fallback", null]);
        await call("moveToPlain", 0);
        expect(await call("content", 0), "moved to another enrolled layer: still marked").toBe("drawable");
        await call("disable");
        expect(await call("content", 0), "restored after the move").toBe("fallback");
        await call("enable");
        expect(await call("content", 0)).toBe("drawable");
        // The probe layer is released (its element stays in the DOM): its canvas leaves every layer; the one in the plain layer stays.
        await call("releaseProbe");
        await frames(2);
        await call("settle");
        expect(await call("content", 1), "a released layer's canvas has no value again").toBe(null);
        expect(await call("content", 0), "the canvas in the plain layer stays marked").toBe("drawable");
        await call("enrollProbe");
        await frames(2);
        await call("settle");
        expect(await call("content", 1), "enrolled again: marked").toBe("drawable");
        // A real diagnosed fallback (z-index on a layer), not disable(): the author's values come back.
        await call("breakPolicy");
        await frames(3);
        const fallen = await call("state");
        expect(fallen.mode, "diagnosed fallback").toBe("dom");
        expect(fallen.reason).toMatch(/stacking/);
        expect(await call("content", 0), "a fallback restores").toBe("fallback");
        expect(await call("content", 1)).toBe(null);
        await call("fixPolicy");
        expect((await call("enable")).mode).toBe("gpu");
        expect(await call("content", 0)).toBe("drawable");
        expect(errors).toEqual([]);
      } finally { await context.close(); }
    });

    test("dispose with a capture pending restores a canvas appended in the same task", async ({ browser }) => {
      const { context, call, errors } = await openCore(browser, dpr);
      try {
        await call("install", ["2d"], ["fallback"]);
        await call("appendAndDispose", "2d-blue");
        expect(await call("content", 0), "disposed").toBe("fallback");
        expect(await call("content", 1), "appended during disposal").toBe(null);
        expect(errors).toEqual([]);
      } finally { await context.close(); }
    });

    test("not marked: a canvas that hosts drawable children, and (pinned limit) a canvas in a shadow root, which is blank behind other canvases unless the author marks it", async ({ browser }) => {
      const { context, call, shot, errors } = await openCore(browser, dpr);
      try {
        await call("install", ["host", "2d", "shadow"]);
        const png = await shot();
        for (const index of [0, 1]) expect(near(centre(png, await call("slot", index), dpr), RED), `slot ${index} is captured`).toBe(true);
        expect(near(centre(png, await call("slot", 2), dpr), BACKGROUND), "the shadow-root canvas behind them is the layer background, as for any unmarked canvas").toBe(true);
        expect(await call("shadowContent", 2), "querySelectorAll does not reach a shadow root: not marked").toBe(null);
        // The author can mark it themselves; core leaves that alone.
        await call("markShadow", 2);
        expect(near(centre(await shot(), await call("slot", 2), dpr), RED), "marked by the author: captured").toBe(true);
        expect(await call("content", 0), "a nested HTML-in-Canvas host is left alone").toBe(null);
        expect(await call("content", 1), "a plain canvas beside it is marked").toBe("drawable");
        expect(errors).toEqual([]);
      } finally { await context.close(); }
    });

    // From Chromium main #1748781 (crbug 576333010; first in Canary 160.0.8172.0) each OffscreenCanvas commit raises a paint, which core
    // captures like any redraw. On an older build these two tests fail (the pixels stay stale until invalidate): the suite targets the
    // installed Canary.
    const captures = async call => { const metrics = (await call("state")).metrics; return { probe: metrics.perLayer.probe.captures, plain: metrics.perLayer.plain.captures, paints: metrics.paintNotifications }; };
    test("an OffscreenCanvas-transferred canvas is fresh after each commit without invalidate, one capture per commit, GPU on and hits native; invalidate still works and is harmless", async ({ browser }) => {
      const { context, call, shot, page, errors } = await openCore(browser, dpr);
      try {
        await call("install", ["div", "offscreen"]);
        expect(near(centre(await shot(), await call("slot", 1), dpr), RED), "captured without invalidate").toBe(true);
        for (const colour of [GREEN, BLUE, RED]) {
          const before = await captures(call);
          await call("offscreenDraw", 1, colour);
          await call("settle");
          const after = await captures(call), state = await call("state");
          const pixel = centre(await shot(), await call("slot", 1), dpr);
          expect(near(pixel, colour), `fresh after a commit with no invalidate (${pixel}, expected ${colour})`).toBe(true);
          expect(state.mode, state.reason).toBe("gpu");
          expect(after.probe - before.probe, "one capture of the canvas's layer per commit").toBe(1);
          expect(after.plain - before.plain, "no capture of the other layer").toBe(0);
        }
        // A real press on the canvas lands on it, and beside it on the layer.
        const box = await call("slot", 1);
        const press = async (x, y) => {
          await page.evaluate(() => { window.pressed = null; document.addEventListener("pointerdown", event => { window.pressed = event.target.getAttribute("data-slot") ?? event.target.id; }, { once: true }); });
          await page.mouse.click(x, y);
          return page.evaluate(() => window.pressed);
        };
        expect(await press(box.x + box.width / 2, box.y + box.height / 2), "native hit on the offscreen canvas").toBe("1");
        expect(await press(box.x + box.width + 8, box.y + box.height / 2), "beside it: the layer").toBe("probe");
        // Code written for older builds calls invalidate after drawing: the pixels and GPU stay right, and drawing goes on working.
        await call("offscreenDraw", 1, GREEN);
        await call("invalidate");
        expect(near(centre(await shot(), await call("slot", 1), dpr), GREEN), "invalidate after a commit: same fresh pixels").toBe(true);
        expect((await call("state")).mode).toBe("gpu");
        await call("offscreenDraw", 1, BLUE);
        await call("settle");
        expect(near(centre(await shot(), await call("slot", 1), dpr), BLUE), "fresh after the next commit").toBe(true);
        expect(errors).toEqual([]);
      } finally { await context.close(); }
    });

    test("an OffscreenCanvas-transferred canvas committing every frame costs at most one capture of its layer per frame, with or without invalidate; GPU stays on", async ({ browser }) => {
      const { context, call, shot, page, errors } = await openCore(browser, dpr);
      try {
        await call("install", ["div", "offscreen"]);
        const count = 120, rows = {};
        for (const invalidate of [false, true]) {
          await call("settle");
          // Counts the frames from before the first commit to after the last capture.
          await page.evaluate(() => { window.frameCount = 0; const tick = () => { window.frameCount++; window.frameTicker = requestAnimationFrame(tick); }; window.frameTicker = requestAnimationFrame(tick); });
          const before = await captures(call);
          const last = await call("offscreenAnimate", 1, count, invalidate);
          await call("settle");
          const after = await captures(call), state = await call("state");
          const frameCount = await page.evaluate(() => { cancelAnimationFrame(window.frameTicker); return window.frameCount; });
          const pixel = centre(await shot(), await call("slot", 1), dpr);
          const row = rows[invalidate ? "with-invalidate" : "commits-only"] = { commits: count, frames: frameCount, probeCaptures: after.probe - before.probe,
            plainCaptures: after.plain - before.plain, paints: after.paints - before.paints, mode: state.mode, pixel };
          const label = invalidate ? "with invalidate" : "commits only";
          expect(state.mode, `${label}: ${state.reason}`).toBe("gpu");
          expect(near(pixel, last), `${label}: the last commit is shown (${pixel}, expected ${last})`).toBe(true);
          expect(row.probeCaptures, `${label}: captures of the canvas's layer`).toBeGreaterThan(0);
          // At most one capture of the layer per frame. Commits alone: a frame can fold two commits into one paint, so at most one per
          // commit too. With invalidate every frame gets a paint, also while it settles after the loop (measured: 121 or 122 for 120 commits).
          expect(row.probeCaptures, `${label}: at most one capture per frame (${frameCount} frames)`).toBeLessThanOrEqual(frameCount);
          if (!invalidate) expect(row.probeCaptures, "commits only: at most one capture per commit").toBeLessThanOrEqual(count);
          // A commit's paint names the canvas's layer in changedElements. An invalidate's paint can name none; core asked for the probe layer
          // only, so it captures that layer and not the other (#349).
          expect(row.plainCaptures, `${label}: no capture of the other layer`).toBe(0);
        }
        await evidence(`offscreen-loop-dpr${dpr}`, rows);
        expect(errors).toEqual([]);
      } finally { await context.close(); }
    });

    test("a canvas outside every layer is not marked and changes nothing", async ({ browser }) => {
      const { context, call, shot, page, errors } = await openCore(browser, dpr);
      try {
        await call("outsideCanvas");
        await call("settle");
        const state = await call("state");
        expect(state.mode, state.reason).toBe("gpu");
        expect(await page.evaluate(() => document.getElementById("outside").getAttribute("content")), "not marked").toBe(null);
        const png = await shot();
        expect(near(centre(png, await call("box", "outside"), dpr), RED), "plain DOM pixels").toBe(true);
        expect(near(centre(png, await call("box", "swatch"), dpr), GREEN)).toBe(true);
        await page.evaluate(() => { document.getElementById("swatch").style.background = "rgb(40, 40, 200)"; });
        await call("settle");
        expect(near(centre(await shot(), await call("box", "swatch"), dpr), BLUE), "fresh pixels after a change").toBe(true);
        expect(errors).toEqual([]);
      } finally { await context.close(); }
    });

    test("React adapter: a content prop React writes while GPU is on is remembered and restored; pixels and a sibling layer stay right", async ({ browser }) => {
      const { context, page, errors } = await open(browser, dpr, "/core-canvas-content-react.html");
      try {
        await page.waitForFunction(() => window.canvasReact, null, { timeout: 60000 });
        const call = (name, ...args) => page.evaluate(async ({ name, args }) => {
          const value = window.canvasReact[name];
          return typeof value === "function" ? value(...args) : value;
        }, { name, args });
        expect(await call("attribute", "main"), "React renders the prop").toBe("fallback");
        const enabled = await call("enable");
        expect(enabled.mode, enabled.reason).toBe("gpu");
        expect(await call("attribute", "main"), "marked").toBe("drawable");
        expect(await call("attribute", "second-canvas"), "the second layer's canvas").toBe("drawable");
        const png = PNG.sync.read(await page.screenshot());
        expect(near(centre(png, await call("box", "main"), dpr), RED), "the React-rendered canvas is captured").toBe(true);
        // React changes the prop: its write replaces the mark, core re-marks and remembers the new value.
        await call("setContent", "other");
        expect(await call("attribute", "main"), "re-marked").toBe("drawable");
        expect((await call("state")).mode).toBe("gpu");
        await call("disable");
        expect(await call("attribute", "main"), "React's value is back").toBe("other");
        // React removes the prop mid-GPU.
        await call("enable");
        await call("setContent", undefined);
        expect(await call("attribute", "main"), "re-marked after the removal").toBe("drawable");
        await call("disable");
        expect(await call("attribute", "main"), "absent again").toBe(null);
        // React unmounts a layer: the other layer's canvas stays marked and GPU stays on.
        await call("enable");
        await call("showSecond", false);
        expect((await call("state")).mode).toBe("gpu");
        expect(await call("attribute", "main")).toBe("drawable");
        expect(errors).toEqual([]);
      } finally { await context.close(); }
    });
  });
}
