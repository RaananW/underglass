/**
 * Unit tests for the viewport and clip geometry helpers in `packages/core/src/viewport.ts`. Matrices
 * are `{ a, b, c, d, e, f }` DOMMatrix-style 2D affines. Run with `npm run test:unit`.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { axisAligned, intersectViewport, localViewport, scrollOrigin, canvasContentOrigin, canvasPixelScale, viewportContains } from "../../packages/core/src/viewport.ts";

test("owner native border-box origin is separate from GPU bitmap content coordinates", () => {
  assert.deepEqual(canvasContentOrigin({ clientLeft: 8, clientTop: 5 }, { paddingLeft: "4px", paddingTop: "6px" }),
    { x: 12, y: 11 });
  assert.deepEqual(canvasContentOrigin({ clientLeft: 0, clientTop: 0 }, { paddingLeft: "0px", paddingTop: "0px" }), { x: 0, y: 0 });
});
test("canvas pixel scale is the bitmap over the CSS content box, above the DPR where the bitmap rounded up", () => {
  const none = { borderLeftWidth: "0px", borderRightWidth: "0px", borderTopWidth: "0px", borderBottomWidth: "0px",
    paddingLeft: "0px", paddingRight: "0px", paddingTop: "0px", paddingBottom: "0px" };
  // DPR 1.5 at 1281 x 721 CSS px: Math.round gives a 1922 x 1082 bitmap, so a 32 px probe is 48.01 x 48.02 device px.
  const scale = canvasPixelScale({ width: 1922, height: 1082 }, { width: 1281, height: 721 }, none, 1.5);
  assert.ok(scale.x > 1.5 && scale.y > 1.5);
  assert.equal(Math.ceil(32 * scale.x), 49);
  assert.equal(Math.ceil(32 * scale.y), 49);
  assert.deepEqual(canvasPixelScale({ width: 2560, height: 1440 }, { width: 1280, height: 720 }, none, 2), { x: 2, y: 2 });
  // A fractional frame width: the border box, not the rounded clientWidth, decides the ratio.
  assert.equal(canvasPixelScale({ width: 1921, height: 10 }, { width: 1280.59375, height: 10 }, none, 1.5).x, 1921 / 1280.59375);
  // Border and padding are outside the content box the bitmap maps to.
  const boxed = { ...none, borderLeftWidth: "2px", borderRightWidth: "2px", paddingTop: "5px", paddingBottom: "5px" };
  assert.deepEqual(canvasPixelScale({ width: 200, height: 100 }, { width: 104, height: 60 }, boxed, 1), { x: 2, y: 2 });
  assert.deepEqual(canvasPixelScale({ width: 200, height: 100 }, { width: 0, height: 0 }, none, 1.75), { x: 1.75, y: 1.75 });
});
test("a fully contained rotated layer needs no owner clip or axis-only restriction", () => {
  const frame = { x: 0, y: 0, width: 640, height: 420 }, extent = { width: 100, height: 50 };
  assert.equal(viewportContains({ a: 0.9, b: 0.1, c: -0.1, d: 0.9, e: 40, f: 50 }, extent, frame), true);
  assert.equal(viewportContains({ a: 1, b: 0, c: 0, d: 1, e: 600, f: 50 }, extent, frame), false);
});

test("axis-aligned viewport intersection maps CSS clip to native local coordinates", () => {
  const clip = intersectViewport({ x: 20, y: 10, width: 80, height: 60 }, { x: 60, y: 0, width: 100, height: 40 });
  assert.deepEqual(clip, { x: 60, y: 10, width: 40, height: 30 });
  assert.deepEqual(localViewport({ a: 2, b: 0, c: 0, d: 3, e: 40, f: 4 }, clip),
    { x: 10, y: 2, width: 20, height: 10 });
  assert.equal(intersectViewport(clip, { x: 150, y: 0, width: 10, height: 10 }).width, 0);
  assert.throws(() => localViewport({ a: 1, b: 1, c: 0, d: 1, e: 0, f: 0 }, clip), /axis-aligned/);
});

test("viewport origin includes offset-parent borders and ancestor scroll, not capture's own scroll", () => {
  // `scrollOrigin` checks against `HTMLElement`; Node has none, so install a stand-in and restore it afterwards.
  const before = globalThis.HTMLElement;
  globalThis.HTMLElement = class {};
  try {
    const node = properties => Object.assign(new HTMLElement(), { clientLeft: 0, clientTop: 0,
      offsetLeft: 0, offsetTop: 0, scrollLeft: 0, scrollTop: 0 }, properties);
    const root = node({ clientLeft: 2, clientTop: 3, scrollLeft: 20, scrollTop: 30 });
    const ancestor = node({ offsetParent: root, parentElement: root, offsetLeft: 40, offsetTop: 50,
      clientLeft: 4, clientTop: 5, scrollLeft: 6, scrollTop: 7 });
    const element = node({ offsetParent: ancestor, parentElement: ancestor, offsetLeft: 10, offsetTop: 12,
      scrollLeft: 100, scrollTop: 200 });
    assert.deepEqual(scrollOrigin(element, root), { x: 30, y: 33 });
  } finally {
    if (before === undefined) delete globalThis.HTMLElement; else globalThis.HTMLElement = before;
  }
});

test("only positive axis-aligned matrices have a representable local clip rectangle", () => {
  assert.equal(axisAligned({ a: 2, b: 0, c: 0, d: .5 }), true);
  for (const matrix of [{ a: 1, b: .1, c: 0, d: 1 }, { a: 1, b: 0, c: -.1, d: 1 }, { a: -1, b: 0, c: 0, d: 1 }, { a: 1, b: 0, c: 0, d: 0 }]) {
    assert.equal(axisAligned(matrix), false);
  }
});
