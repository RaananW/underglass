/**
 * Page elements over the stage while `enable()` runs its functional checks (`core-covered-admission.html`). A hit that such
 * an element takes says nothing about the browser's hit testing, so admission makes its proof where the stage is free. With
 * no free place the projective proof reads `covered`, not `failed`: tilt stays refused until a later tilt finds one. A wrong
 * hit on the stage itself still reads `failed`.
 */
import { test, expect } from "../helpers/current-browser.mjs";
import { mkdir } from "node:fs/promises";
import { PNG } from "pngjs";
import { evidenceDirectory } from "../helpers/evidence.mjs";

const evidence = evidenceDirectory("core-covered-admission");
const RED = [200, 40, 40], GREEN = [40, 160, 60], WHITE = [255, 255, 255];
const tilt = { x: 200, y: 120, tiltY: 40, perspective: 400 };
/** A header link over the stage's top left corner, where the probe goes by default. */
const corner = [{ x: 0, y: 0, width: 160, height: 90 }];
const whole = [{ x: -20, y: -20, width: 640, height: 440 }];
/**
 * Covers all but a 28x16 gap at the default place. The affine proof's three points fit in it; the projective proof's two points,
 * 20 px apart vertically, fit in it nowhere.
 */
const gap = [{ x: -20, y: -20, width: 640, height: 72 }, { x: -20, y: 68, width: 640, height: 352 },
  { x: -20, y: 52, width: 66, height: 16 }, { x: 74, y: 52, width: 546, height: 16 }];

async function open(page) {
  const errors = [];
  page.on("pageerror", error => errors.push(String(error)));
  await page.goto("/core-covered-admission.html");
  await page.waitForFunction(() => window.coveredAdmission);
  return errors;
}
const cover = (page, boxes, pointerEvents) => page.evaluate(([boxes, pointerEvents]) => window.coveredAdmission.cover(boxes, pointerEvents), [boxes, pointerEvents]);
const enable = page => page.evaluate(() => window.coveredAdmission.enable());
const state = page => page.evaluate(() => window.coveredAdmission.state());
const transform = (page, value) => page.evaluate(value => window.coveredAdmission.transform(value), value);
const projective = async page => (await state(page)).metrics.admission.last.projective;

/** Where the tilted panel is drawn, from its canonical matrix, in viewport coordinates. */
const places = page => page.evaluate(() => {
  const layer = window.coveredAdmission.state().layers.find(entry => entry.id === "panel"), matrix = new DOMMatrix(layer.matrix);
  const flat = DOMMatrix.fromMatrix(matrix);
  flat.m14 = flat.m24 = flat.m34 = 0; flat.m44 = 1;
  const stage = document.getElementById("frame").getBoundingClientRect();
  const at = (m, x, y) => { const p = m.transformPoint({ x, y }); return { x: stage.x + p.x / p.w, y: stage.y + p.y / p.w }; };
  // Local to the 240x200 panel, tilted about its centre. `near` is on the panel only through the perspective, which draws the
  // left edge taller; `far` is on the panel only without it.
  return { button: at(matrix, 120, 100), near: at(matrix, 6, 5), far: at(flat, 234, 5) };
});
const hit = (page, point) => page.evaluate(({ x, y }) => { const node = document.elementFromPoint(x, y); return node?.closest("#panel") ? "panel" : node?.localName; }, point);
/** The panel is GPU-presented with its tilt, fresh pixels, and real clicks land where it is drawn and nowhere else. */
async function expectTilted(page, name) {
  const shot = async suffix => {
    await mkdir(evidence, { recursive: true });
    const png = PNG.sync.read(await page.screenshot({ path: `${evidence}/${name}-${suffix}.png` }));
    const ratio = png.width / await page.evaluate(() => innerWidth);
    return ({ x, y }) => { const o = (Math.round(y * ratio) * png.width + Math.round(x * ratio)) * 4; return [...png.data.subarray(o, o + 3)]; };
  };
  const at = await places(page), before = await shot("before");
  expect(before(at.near)).toEqual(RED);
  expect(before(at.far)).toEqual(WHITE);
  expect(await hit(page, at.near)).toBe("panel");
  expect(await hit(page, at.far)).not.toBe("panel");
  await page.evaluate(() => { window.clicks = []; document.addEventListener("click", event => window.clicks.push(event.target.closest("#panel") ? event.target.id : "outside"), true); });
  await page.mouse.click(at.far.x, at.far.y);
  await page.mouse.click(at.button.x, at.button.y);
  expect(await page.evaluate(() => window.clicks)).toEqual(["outside", "press"]);
  // The click's own update is drawn: the pixels are fresh.
  await expect.poll(async () => (await shot("after"))(at.near)).toEqual(GREEN);
  expect((await state(page)).mode).toBe("gpu");
}

for (const deviceScaleFactor of [1, 2]) {
  test.describe(`DPR ${deviceScaleFactor}`, () => {
    test.use({ deviceScaleFactor });

    test("a page element over the stage's corner does not turn tilt off", async ({ page }) => {
      const errors = await open(page);
      await cover(page, corner);
      const admitted = await enable(page);
      expect(admitted.mode, admitted.reason).toBe("gpu");
      expect(admitted.metrics.admission.last.projective).toEqual({ result: "proven", hits: [true, false] });
      expect(admitted.metrics.admission.last.geometry.hits).toEqual([true, true, false]);
      expect(await transform(page, tilt)).toBeUndefined();
      await expectTilted(page, `corner-dpr${deviceScaleFactor}`);
      expect(errors).toEqual([]);
    });

    test("with no free place the proof reads covered, tilt is refused, and a later tilt proves it once the cover is gone", async ({ page }) => {
      const errors = await open(page);
      await cover(page, gap);
      const admitted = await enable(page);
      expect(admitted.mode, admitted.reason).toBe("gpu");
      expect(admitted.metrics.admission.last.projective).toEqual({ result: "covered" });
      expect(await transform(page, tilt)).toMatch(/requires proven projective native hit testing.*covers the stage/);
      const refused = await state(page);
      expect(refused.mode).toBe("gpu");
      expect(refused.layers.find(layer => layer.id === "panel").transform.tiltY).toBeFalsy();
      expect(refused.metrics.admission.last.projective.result).toBe("covered");

      await cover(page, []);
      expect(await transform(page, tilt)).toBeUndefined();
      expect(await projective(page)).toEqual({ result: "proven", hits: [true, false] });
      // The later proof leaves nothing behind in the canvas.
      expect(await page.evaluate(() => [...document.querySelector("canvas").children].map(node => node.className))).toEqual(["app-container"]);
      expect((await state(page)).resources.probeElements).toBe(0);
      await expectTilted(page, `later-dpr${deviceScaleFactor}`);
      expect(errors).toEqual([]);
    });
  });
}

test("a link over only one of the projective proof's points does not turn tilt off", async ({ page }) => {
  await open(page);
  await cover(page, [{ x: 0, y: 0, width: 44, height: 44 }]);
  const admitted = await enable(page);
  expect(admitted.mode, admitted.reason).toBe("gpu");
  expect(admitted.metrics.admission.last.projective.result).toBe("proven");
  expect(await transform(page, tilt)).toBeUndefined();
  await expectTilted(page, "link");
});

test("the later proof can be made over an enrolled layer, while a page element still covers the rest", async ({ page }) => {
  await open(page);
  await cover(page, gap);
  const admitted = await enable(page);
  expect(admitted.mode, admitted.reason).toBe("gpu");
  expect(admitted.metrics.admission.last.projective.result).toBe("covered");
  // The panel (200,120 240x200) is free, and nothing else.
  await cover(page, [{ x: -20, y: -20, width: 640, height: 140 }, { x: -20, y: 320, width: 640, height: 100 },
    { x: -20, y: 120, width: 220, height: 200 }, { x: 440, y: 120, width: 180, height: 200 }]);
  expect(await transform(page, tilt)).toBeUndefined();
  expect(await projective(page)).toEqual({ result: "proven", hits: [true, false] });
  await cover(page, []);
  await expectTilted(page, "over-layer");
});

test("a wholly covered stage is refused as covered, and admits once the cover is gone", async ({ page }) => {
  await open(page);
  await cover(page, whole);
  const refused = await enable(page);
  expect(refused.mode).toBe("dom");
  expect(refused.reason).toMatch(/covers the stage/);
  await cover(page, []);
  const admitted = await enable(page);
  expect(admitted.mode, admitted.reason).toBe("gpu");
  expect(admitted.metrics.admission.last.projective.result).toBe("proven");
  expect(await transform(page, tilt)).toBeUndefined();
  await expectTilted(page, "uncovered");
});

test("an element that takes no pointer is not a cover", async ({ page }) => {
  await open(page);
  await cover(page, whole, "none");
  const admitted = await enable(page);
  expect(admitted.mode, admitted.reason).toBe("gpu");
  expect(admitted.metrics.admission.last.projective).toEqual({ result: "proven", hits: [true, false] });
  expect(await transform(page, tilt)).toBeUndefined();
  await cover(page, []);
  await expectTilted(page, "passive");
});

test("a stage partly outside the viewport is proven in the part that is visible and free", async ({ page }) => {
  await open(page);
  await page.evaluate(() => { document.getElementById("frame").style.cssText = "margin:-100px 0 0 -120px"; });
  // Over the corner of the visible part.
  await cover(page, [{ x: 120, y: 100, width: 110, height: 100 }]);
  const admitted = await enable(page);
  expect(admitted.mode, admitted.reason).toBe("gpu");
  expect(admitted.metrics.admission.last.projective).toEqual({ result: "proven", hits: [true, false] });
  expect(await transform(page, tilt)).toBeUndefined();
  await cover(page, []);
  await expectTilted(page, "partly-visible");
});

for (const [name, boxes] of [["an open stage", []], ["a covered corner", corner]]) {
  test(`a browser that hit-tests a tilt as if it were flat still fails the proof (${name})`, async ({ page }) => {
    // The browser is given the flat stand-in of every projective matrix and claims the matrix it was asked for: its hits are
    // really wrong, and only the hits show it.
    await page.addInitScript(() => {
      const { updateElementGeometry, getElementTransform, clearElementGeometry } = HTMLCanvasElement.prototype, asked = new WeakMap();
      HTMLCanvasElement.prototype.updateElementGeometry = function (element, options) {
        const matrix = options?.canvasTransform;
        asked.delete(element);
        if (!matrix || matrix.is2D) return updateElementGeometry.call(this, element, options);
        asked.set(element, matrix);
        const flat = DOMMatrix.fromMatrix(matrix);
        flat.m14 = flat.m24 = flat.m34 = 0; flat.m44 = 1;
        return updateElementGeometry.call(this, element, { ...options, canvasTransform: flat });
      };
      HTMLCanvasElement.prototype.clearElementGeometry = function (element) { asked.delete(element); return clearElementGeometry.call(this, element); };
      HTMLCanvasElement.prototype.getElementTransform = function (element) { return asked.get(element) ?? getElementTransform.call(this, element); };
    });
    await open(page);
    await cover(page, boxes);
    const admitted = await enable(page);
    expect(admitted.mode, admitted.reason).toBe("gpu");
    expect(admitted.metrics.admission.last.projective.result).toBe("failed");
    // A failure is final for the session: taking the cover away does not ask again.
    await cover(page, []);
    expect(await transform(page, tilt)).toMatch(/requires proven projective native hit testing/);
    expect(await projective(page)).toMatchObject({ result: "failed" });
    expect((await state(page)).mode).toBe("gpu");
  });
}
