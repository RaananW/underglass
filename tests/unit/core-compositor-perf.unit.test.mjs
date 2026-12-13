/**
 * Focused unit tests for `@underglass/core` 2D compositor GPU & CPU optimizations:
 * 1. WGSL `filtered()` 1-tap / 4-tap fast path & RGB channel deduplication (`composition.ts`)
 * 2. Compiled-motion conservative bounds & zero-allocation reusable `Float32Array` uniform writes (`composition.ts`, `renderer.ts`)
 * 3. Per-pass WGSL source & per-device shader validation caching (`renderer.ts`)
 * 4. Single `check()` and single `sample()` evaluation in `prepareAnimation(...).playback.seek()` (`animation.ts`)
 *
 * Run with `npm run test:unit`.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks, stripTypeScriptTypes } from "node:module";
import { fileURLToPath } from "node:url";

function transpileCoreTs(url) {
  const filePath = fileURLToPath(url.split("?")[0]);
  const source = readFileSync(filePath, "utf8");
  return {
    format: "module",
    source: stripTypeScriptTypes(source, { mode: "transform", sourceUrl: filePath }),
    shortCircuit: true,
  };
}

const sourceImports = registerHooks({
  resolve(specifier, context, next) {
    if (context.parentURL?.includes("/core/src/") && specifier.startsWith("./") && specifier.endsWith(".js")) {
      return next(specifier.replace(/\.js$/, ".ts"), context);
    }
    return next(specifier, context);
  },
  load(url, context, next) {
    if (url.startsWith("file://") && url.includes("/core/src/") && url.split("?")[0].endsWith(".ts")) {
      return transpileCoreTs(url);
    }
    return next(url, context);
  },
});

const { layerShader, compositionShader, layerUniforms, compositionUniforms } = await import("../../packages/core/src/composition.ts");
const { LAYER_PASS_FLOATS } = await import("../../packages/core/src/compiled.ts");
const { prepareAnimation } = await import("../../packages/core/src/animation.ts");

test.after(() => sourceImports.deregister());

function make2DMatrix(a, b, c, d, e, f) {
  return {
    is2D: true,
    a, b, c, d, e, f,
    m11: a, m12: b, m13: 0, m14: 0,
    m21: c, m22: d, m23: 0, m24: 0,
    m31: 0, m32: 0, m33: 1, m34: 0,
    m41: e, m42: f, m43: 0, m44: 1,
    transformPoint({ x, y }) { return { x: a * x + c * y + e, y: b * x + d * y + f, z: 0, w: 1 }; },
  };
}

test("layerShader and compositionShader emit 1-tap aligned fast path and deduplicated RGB sampling", () => {
  const layer = layerShader();
  const composite = compositionShader(1);
  for (const wgsl of [layer.fragmentWGSL, composite.fragmentWGSL]) {
    assert.ok(wgsl.includes("if (amplitude == 0.0) { return local; }"), "warp skips trig when ripple amplitude is 0");
    assert.ok(wgsl.includes("if (control.x == 0.0) { break; }"), "effect loops exit early when no effects are active");
    assert.ok(wgsl.includes("let nearLow = weight <= vec2f(1e-4);"));
    assert.ok(wgsl.includes("let nearHigh = weight >= vec2f(1.0 - 1e-4);"));
    assert.ok(wgsl.includes("if (all(nearLow | nearHigh)) {"));
    assert.ok(wgsl.includes("if (!all(redAt == greenAt))"), "red channel only resamples when chromatic shifts it");
    assert.ok(wgsl.includes("if (!all(blueAt == greenAt))"), "blue channel only resamples when chromatic shifts it");
    assert.ok(!wgsl.includes("let red = filtered("), "unconditional 3x filtered() calls are removed");
  }
});

test("1-tap snapped filtered() path matches 4-tap premultiplied bilinear sampling to 8-bit exactness", () => {
  const width = 4, height = 4;
  // Straight-alpha 4x4 rgba8unorm grid (exact k/255 values) with opaque, semi-transparent, and zero-alpha texels.
  const u8 = (r, g, b, a) => [r / 255, g / 255, b / 255, a / 255];
  const texels = [
    u8(230, 51, 26, 255), u8(26, 204, 77, 128), u8(179, 179, 51, 0), u8(51, 102, 230, 255),
    u8(102, 153, 204, 64), u8(255, 128, 0, 255), u8(77, 230, 153, 191), u8(128, 128, 128, 0),
    u8(0, 0, 0, 0), u8(204, 26, 178, 255), u8(51, 77, 102, 128), u8(153, 204, 26, 255),
    u8(242, 242, 242, 255), u8(26, 51, 77, 0), u8(102, 178, 230, 204), u8(51, 230, 51, 255),
  ];
  const sampleNearest = (tx, ty) => {
    const ix = Math.max(0, Math.min(width - 1, Math.floor(tx)));
    const iy = Math.max(0, Math.min(height - 1, Math.floor(ty)));
    return texels[iy * width + ix];
  };
  const premul = (tx, ty) => {
    const [r, g, b, a] = sampleNearest(tx, ty);
    return [r * a, g * a, b * a, a];
  };
  const mix4 = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

  function ref4Tap(tx, ty, cw, ch) {
    const ux = Math.max(cw - 0.5, 0.5), uy = Math.max(ch - 0.5, 0.5);
    const px = clamp(tx, 0.5, ux) - 0.5, py = clamp(ty, 0.5, uy) - 0.5;
    const bx = Math.floor(px), by = Math.floor(py);
    const wx = px - bx, wy = py - by;
    const lx = bx + 0.5, ly = by + 0.5;
    const hx = Math.min(bx + 1.5, ux), hy = Math.min(by + 1.5, uy);
    const v = mix4(mix4(premul(lx, ly), premul(hx, ly), wx), mix4(premul(lx, hy), premul(hx, hy), wx), wy);
    return v[3] > 1e-5 ? [v[0] / v[3], v[1] / v[3], v[2] / v[3], v[3]] : [0, 0, 0, 0];
  }

  function fastPath(tx, ty, cw, ch) {
    const ux = Math.max(cw - 0.5, 0.5), uy = Math.max(ch - 0.5, 0.5);
    const px = clamp(tx, 0.5, ux) - 0.5, py = clamp(ty, 0.5, uy) - 0.5;
    const bx = Math.floor(px), by = Math.floor(py);
    const wx = px - bx, wy = py - by;
    const lx = bx + 0.5, ly = by + 0.5;
    const hx = Math.min(bx + 1.5, ux), hy = Math.min(by + 1.5, uy);
    const nearLowX = wx <= 1e-4, nearHighX = wx >= 1 - 1e-4;
    const nearLowY = wy <= 1e-4, nearHighY = wy >= 1 - 1e-4;
    if ((nearLowX || nearHighX) && (nearLowY || nearHighY)) {
      const sx = nearLowX ? lx : hx;
      const sy = nearLowY ? ly : hy;
      const v = sampleNearest(sx, sy);
      return { taps: 1, value: v[3] > 1e-5 ? v : [0, 0, 0, 0] };
    }
    return { taps: 4, value: ref4Tap(tx, ty, cw, ch) };
  }

  // Exact texel centers, tiny positive/negative f32 drift, integer/fractional captured edges, and zero-alpha texels.
  const cases = [
    [0.5, 0.5, 4, 4, 1],
    [1.5, 2.5, 4, 4, 1],
    [2.5, 0.5, 4, 4, 1], // zero-alpha texel must return [0,0,0,0]
    [1.5 + 5e-5, 2.5 - 5e-5, 4, 4, 1],
    [3.5 - 3e-5, 3.5 + 3e-5, 4, 4, 1],
    [3.5, 3.5, 3.75, 3.75, 4], // fractional capture edge clamps to 3.25 -> must stay 4-tap
    [1.25, 2.5, 4, 4, 4],
    [1.5, 2.75, 4, 4, 4],
  ];
  for (const [tx, ty, cw, ch, expectedTaps] of cases) {
    const fast = fastPath(tx, ty, cw, ch);
    const ref = ref4Tap(tx, ty, cw, ch);
    assert.equal(fast.taps, expectedTaps, `expected ${expectedTaps}-tap path at (${tx}, ${ty})`);
    for (let i = 0; i < 4; i++) {
      assert.equal(Math.round(fast.value[i] * 255), Math.round(ref[i] * 255), `8-bit channel ${i} parity at (${tx}, ${ty})`);
    }
  }
});

test("layerUniforms computes tight conservative bounds for compiled motion and falls back safely near horizon", () => {
  const frame = { width: 1200, height: 800 };
  // Compiled motion: laid out at (100, 50), animated +40x / +25y via layer.matrix() (matches CPU hit geometry).
  const animatedLayer = {
    matrix: () => make2DMatrix(1, 0, 0, 1, 140, 75),
    opacity: () => 0.8,
    extent: { width: 120, height: 60 },
    compiledMotion: () => ({ index: 2, phase: 0.35, origin: { x: 100, y: 50 } }),
  };
  const uniforms = layerUniforms(animatedLayer, 2, frame, 0, 0, undefined, true);
  // Bounds at floats [4..7] must tightly bound [140..260] x [75..135] with conservative 4 px padding (not full-frame 1200x800).
  assert.deepEqual(Array.from(uniforms.slice(4, 8)), [136, 71, 264, 139]);
  // Shader inverse at floats [12..19] still carries only the motion origin (-100, -50), since the shader applies motion.
  assert.equal(uniforms[12], 1);
  assert.equal(uniforms[14], -100);
  assert.equal(uniforms[17], 1);
  assert.equal(uniforms[18], -50);
  // Compiled slot at floats [68..71]: index + 1 = 3, phase = 0.35.
  assert.equal(uniforms[68], 3);
  assert.ok(Math.abs(uniforms[69] - 0.35) < 1e-6);

  // Near-horizon projective matrix must fall back to full-frame bounds safely.
  const horizonLayer = {
    matrix: () => ({
      is2D: false,
      m11: 1, m12: 0, m13: 0, m14: -0.01,
      m21: 0, m22: 1, m23: 0, m24: 0,
      m31: 0, m32: 0, m33: 1, m34: 0,
      m41: 0, m42: 0, m43: 0, m44: 1,
    }),
    opacity: () => 1,
    extent: { width: 120, height: 60 },
    compiledMotion: () => ({ index: 0, phase: 0.5, origin: { x: 0, y: 0 } }),
  };
  const fallback = layerUniforms(horizonLayer, 1, frame, 0, 0, undefined, true);
  assert.deepEqual(Array.from(fallback.slice(4, 8)), [0, 0, 1200, 800]);
});

test("layerUniforms and compositionUniforms reuse caller-provided Float32Array without stale data", () => {
  const frame = { width: 640, height: 480 };
  const layer = {
    matrix: () => make2DMatrix(1, 0, 0, 1, 20, 30),
    opacity: () => 0.75,
    extent: { width: 100, height: 50 },
    contentExtent: { width: 100, height: 50, pixelWidth: 200, pixelHeight: 100 },
  };
  const fresh = layerUniforms(layer, 2, frame, 0, 0, undefined, false);
  const scratch = new Float32Array(LAYER_PASS_FLOATS);
  scratch.fill(999); // sentinel values must all be overwritten
  const reused = layerUniforms(layer, 2, frame, 0, 0, undefined, false, scratch);
  assert.equal(reused, scratch, "returns the exact caller-supplied scratch buffer");
  assert.deepEqual(Array.from(reused), Array.from(fresh), "reused buffer matches fresh allocation bit-for-bit");
  assert.throws(() => layerUniforms(layer, 2, frame, 0, 0, undefined, false, new Float32Array(4)), RangeError);

  const compFresh = compositionUniforms([layer], 2, 0, 0, 2, [], false);
  const compScratch = new Float32Array(compFresh.length);
  compScratch.fill(777);
  const compReused = compositionUniforms([layer], 2, 0, 0, 2, [], false, compScratch);
  assert.equal(compReused, compScratch);
  assert.deepEqual(Array.from(compReused), Array.from(compFresh));
});

test("renderer caches generated WGSL per PassShaders and validates shaders once per GPUDevice using WeakMaps", () => {
  const source = readFileSync(new URL("../../packages/core/src/renderer.ts", import.meta.url), "utf8");
  assert.ok(source.includes("const customShaders = new WeakMap<PassShaders, ReturnType<typeof layerShader>>();"));
  assert.ok(source.includes("const validatedShaders = new WeakMap<GPUDevice, WeakMap<object, Promise<void>>>();"));
  assert.ok(source.includes("uniforms: new Float32Array(LAYER_PASS_FLOATS)"));
  assert.ok(source.includes("layerUniforms(layer, size.dpr, size, shift, shade, pass.custom, !!options.compiled, pass.uniforms)"));
  assert.ok(source.includes("check.catch(() => { if (deviceCache.get(key) === check) deviceCache.delete(key); });"));
});

test("prepareAnimation playback.seek evaluates sample() and check() exactly once and preserves throw-before-mutate", () => {
  const prevKeyframeEffect = globalThis.KeyframeEffect;
  const prevDocument = globalThis.document;
  const prevGetComputedStyle = globalThis.getComputedStyle;
  const prevDOMMatrix = globalThis.DOMMatrix;
  const prevShadowRoot = globalThis.ShadowRoot;
  const prevCSSStyleRule = globalThis.CSSStyleRule;
  const prevCSSAnimation = globalThis.CSSAnimation;

  class MockCSSAnimation {
    constructor(props) { Object.assign(this, props); }
  }

  class MockKeyframeEffect {
    constructor(target, keyframes, timing) {
      this.target = target;
      this.pseudoElement = null;
      this.composite = "replace";
      this._keyframes = keyframes;
      this._timing = timing;
    }
    getKeyframes() { return this._keyframes; }
    getTiming() { return this._timing; }
  }

  const timelineToken = {};
  const styleStore = new Map([["transform", { value: "none", priority: "" }], ["opacity", { value: "1", priority: "" }]]);
  const element = {
    isConnected: true,
    offsetWidth: 100,
    offsetHeight: 50,
    getRootNode() { return { styleSheets: [] }; },
    getAttribute(name) { return name === "style" ? "transform: none; opacity: 1" : null; },
    removeAttribute() {},
    matches(selector) { return selector === ".slide"; },
    style: {
      get length() { return styleStore.size; },
      get transform() { return styleStore.get("transform")?.value ?? ""; },
      get opacity() { return styleStore.get("opacity")?.value ?? ""; },
      getPropertyValue(name) { return styleStore.get(name)?.value ?? ""; },
      getPropertyPriority(name) { return styleStore.get(name)?.priority ?? ""; },
      setProperty(name, value, priority = "") { styleStore.set(name, { value, priority }); },
      removeProperty(name) { styleStore.delete(name); },
    },
    getAnimations() { return [source]; },
  };
  const keyframes = [
    { offset: 0, computedOffset: 0, easing: "linear", composite: "auto", transform: "matrix(1, 0, 0, 1, 0, 0)", opacity: "1" },
    { offset: 1, computedOffset: 1, easing: "linear", composite: "auto", transform: "matrix(1, 0, 0, 1, 100, 0)", opacity: "0.5" },
  ];
  const timing = { duration: 1000, delay: 0, endDelay: 0, iterations: 1, iterationStart: 0, direction: "normal", easing: "linear", fill: "both" };
  const effect = new MockKeyframeEffect(element, keyframes, timing);
  const source = new MockCSSAnimation({
    animationName: "slide",
    effect,
    playbackRate: 1,
    timeline: timelineToken,
    playState: "paused",
    currentTime: 0,
    pause() { this.playState = "paused"; },
    play() { this.playState = "running"; },
    cancel() { this.playState = "idle"; },
  });

  let sampleCalls = 0, checkCalls = 0, validateCalls = 0, applyCalls = 0, changedCalls = 0;
  let lastApplied;
  let failValidate = false;

  const compiled = {
    id: "slide-0",
    selector: ".slide",
    name: "slide",
    timing: { duration: 1000, delay: 0, iterations: 1, direction: "normal", easing: "linear", fill: "both" },
    frames: [
      { offset: 0, easing: "linear", matrix: [1, 0, 0, 1, 0, 0], opacity: 1 },
      { offset: 1, easing: "linear", matrix: [1, 0, 0, 1, 100, 0], opacity: 0.5 },
    ],
    normalizeTime(time) { return Math.max(0, Math.min(1000, time)); },
    sample(time) {
      sampleCalls++;
      const t = Math.max(0, Math.min(1, time / 1000));
      return { x: 100 * t, y: 0, scaleX: 1, scaleY: 1, rotation: 0, opacity: 1 - 0.5 * t };
    },
  };

  globalThis.KeyframeEffect = MockKeyframeEffect;
  globalThis.CSSAnimation = MockCSSAnimation;
  globalThis.ShadowRoot = class MockShadowRoot {};
  globalThis.CSSStyleRule = class MockCSSStyleRule {};
  globalThis.document = { timeline: timelineToken, styleSheets: [], adoptedStyleSheets: [] };
  globalThis.getComputedStyle = () => ({
    translate: "none",
    rotate: "none",
    scale: "none",
    transformOrigin: "0px 0px",
    transformBox: "border-box",
    transform: "none",
    opacity: "1",
    animationName: styleStore.get("animation-name")?.value ?? "slide",
  });
  globalThis.DOMMatrix = class MockDOMMatrix {
    constructor(value) {
      this.is2D = true;
      if (!value || value === "none") {
        this.a = 1; this.b = 0; this.c = 0; this.d = 1; this.e = 0; this.f = 0;
      } else {
        const parts = value.match(/[-+\d.e]+/g).map(Number);
        [this.a, this.b, this.c, this.d, this.e, this.f] = parts;
      }
    }
  };

  try {
    const lease = prepareAnimation(element, source, {
      validate() { validateCalls++; if (failValidate) throw new Error("invalid transform"); },
      apply(transform) { applyCalls++; lastApplied = transform; },
      changed() { changedCalls++; },
      checked() { checkCalls++; },
      async release() {},
    }, compiled);
    lease.acquire();

    // Reset counters after acquire to measure seek() in isolation.
    sampleCalls = checkCalls = validateCalls = applyCalls = changedCalls = 0;
    lease.playback.seek(250);
    assert.equal(sampleCalls, 1, "seek() samples the timeline exactly once");
    assert.equal(checkCalls, 1, "seek() checks ownership exactly once");
    assert.equal(validateCalls, 1);
    assert.equal(applyCalls, 1);
    assert.equal(changedCalls, 1);
    assert.equal(source.currentTime, 250);
    assert.equal(lease.playback.state().milliseconds, 250);
    assert.equal(lastApplied.x, 25);

    // If validate() throws, state must not mutate and check()/apply() must not run.
    sampleCalls = checkCalls = validateCalls = applyCalls = changedCalls = 0;
    failValidate = true;
    assert.throws(() => lease.playback.seek(600), /invalid transform/);
    assert.equal(lease.playback.state().milliseconds, 250);
    assert.equal(source.currentTime, 250);
    assert.equal(checkCalls, 0);
    assert.equal(applyCalls, 0);
    failValidate = false;

    // If check() throws (tampered playbackRate), state must not mutate and apply() must not run.
    sampleCalls = checkCalls = validateCalls = applyCalls = changedCalls = 0;
    source.playbackRate = 2;
    assert.throws(() => lease.playback.seek(600), /modified while GPU-owned/);
    assert.equal(lease.playback.state().milliseconds, 250);
    assert.equal(source.currentTime, 250);
    assert.equal(sampleCalls, 1);
    assert.equal(checkCalls, 1);
    assert.equal(applyCalls, 0);
  } finally {
    globalThis.KeyframeEffect = prevKeyframeEffect;
    globalThis.document = prevDocument;
    globalThis.getComputedStyle = prevGetComputedStyle;
    globalThis.DOMMatrix = prevDOMMatrix;
    globalThis.ShadowRoot = prevShadowRoot;
    globalThis.CSSStyleRule = prevCSSStyleRule;
    globalThis.CSSAnimation = prevCSSAnimation;
  }
});
