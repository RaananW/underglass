/**
 * Regression unit tests for `@underglass/core` safety hardening:
 * - `passShaders` WeakMap interning & projective `w <= 1e-6` horizon guards (`composition.ts`, `emitters.ts`)
 * - `whenVisible` probe-aware visibility thresholds & observer/listener cleanup (`runtime.ts`)
 * - Cross-realm HTML element checks in `createCanvasHosts` and `createMountBoundary` (`hosts.ts`, `mount-boundary.ts`)
 * - Pass & texture cleanup on failure in `renderer.ts`
 *
 * Run with `npm run test:unit`.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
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

const { passShaders, layerShader, layerUniforms } = await import("../../packages/core/src/composition.ts");
const { poolWGSL } = await import("../../packages/core/src/emitters.ts");
const { stageNeed, enoughOfStage, stageVisibleThresholds, CanvasRuntime } = await import("../../packages/core/src/runtime.ts");
const { createCanvasHosts, isHtmlElement, CONTAINER_CLASS } = await import("../../packages/core/src/hosts.ts");
const { createMountBoundary } = await import("../../packages/core/src/mount-boundary.ts");
sourceImports.deregister();

test("passShaders preserves strict interning without strong references", () => {
  assert.equal(passShaders(), undefined);
  const fxA = { wgsl: "return color;" };
  const fxB = { wgsl: "return color;" };
  const mat = { wgsl: "return color;" };
  const disp = { wgsl: "return vec2f(0.0);" };

  const p1 = passShaders(fxA, "relief", disp);
  const p2 = passShaders(fxA, "relief", disp);
  assert.equal(p1, p2);
  assert.equal(p1.relief, true);
  assert.equal(p1.material, undefined);
  assert.notEqual(passShaders(fxA, mat, disp), p1);
  assert.notEqual(passShaders(fxB, "relief", disp), p1);
  assert.equal(passShaders(undefined, "relief", undefined), passShaders(undefined, "relief", undefined));
});

test("projective shaders and layerUniforms guard w <= 1e-6 near or behind the horizon", () => {
  const shader = layerShader(passShaders(undefined, "relief", undefined));
  assert.match(shader.fragmentWGSL, /let validW = w > 1e-6;/);
  assert.match(shader.fragmentWGSL, /\/ select\(1\.0, w, validW\)/);
  assert.match(shader.fragmentWGSL, /let coverage = select\(0\.0, clamp\(min\(inside\.x, inside\.y\) \+ 0\.5, 0\.0, 1\.0\), validW\);/);
  assert.match(poolWGSL.fragment, /if \(w <= 1e-6\) \{ discard; \}/);

  // Projective matrix where all element corners [0..100] are safely in front of the viewer (w >= 0.1,
  // passing validateGeometry), while a glow effect's expanded draw box reaches x > 111 where w <= 0.
  const prevDOMMatrix = globalThis.DOMMatrix;
  globalThis.DOMMatrix = class FakeDOMMatrix {
    constructor(init) { Object.assign(this, init); }
    translate() { return this; }
    multiply(other) { return other; }
    inverse() {
      return {
        is2D: false,
        m11: 1, m12: 0, m13: 0, m14: 0.009,
        m21: 0, m22: 1, m23: 0, m24: 0,
        m31: 0, m32: 0, m33: 1, m34: 0,
        m41: 0, m42: 0, m43: 0, m44: 1,
      };
    }
    transformPoint({ x, y }) {
      return { x, y, z: 0, w: 1 - 0.009 * x };
    }
  };
  try {
    const matrix = new globalThis.DOMMatrix({
      is2D: false,
      m11: 1, m12: 0, m13: 0, m14: -0.009,
      m21: 0, m22: 1, m23: 0, m24: 0,
      m31: 0, m32: 0, m33: 1, m34: 0,
      m41: 0, m42: 0, m43: 0, m44: 1,
    });
    const layer = {
      matrix: () => matrix,
      opacity: () => 1,
      extent: { width: 100, height: 100 },
      contentExtent: { width: 100, height: 100, pixelWidth: 100, pixelHeight: 100 },
      clip: () => ({ x: 0, y: 0, width: 100, height: 100 }),
      material: () => ({ kind: "relief", scene: { format: "strata-scene", outset: { top: 24, right: 24, bottom: 24, left: 24 }, interior: { max: 0.1 } } }),
    };
    const uniforms = layerUniforms(layer, 1, { width: 400, height: 300 });
    // Vertex bounding box lives at state[1] (offsets 4..7) and must fall back to full frame with finite uniforms.
    assert.deepEqual([...uniforms.slice(4, 8)], [0, 0, 400, 300]);
    assert.ok(uniforms.every(Number.isFinite));
  } finally {
    if (prevDOMMatrix === undefined) delete globalThis.DOMMatrix;
    else globalThis.DOMMatrix = prevDOMMatrix;
  }
});

test("whenVisible helpers adapt to compact stages and include exact threshold crossings", () => {
  assert.equal(stageNeed(300, 300), 96);
  assert.equal(stageNeed(128, 128), 96);
  assert.equal(stageNeed(64, 64), 48);
  assert.equal(stageNeed(32, 32), 24);
  assert.equal(stageNeed(16, 16), 12);

  // Zero-sized stage is never considered visible.
  assert.equal(enoughOfStage(0, 0, 96), false);
  // Compact 64x64 stage admits once 48 px is visible (matching the probe extent * 3).
  assert.equal(enoughOfStage(48, 64, stageNeed(64, 64)), true);
  assert.equal(enoughOfStage(47, 64, stageNeed(64, 64)), false);

  // Thresholds for a 300x300 stage include 96/300 = 0.32 (previously inside the [0.25, 0.5] stall gap).
  const t300 = stageVisibleThresholds(300, 300);
  assert.ok(t300.some(v => Math.abs(v - 96 / 300) < 1e-6), "includes exact 96/300 crossing");
  // Thresholds for a 6000x6000 stage include 96/6000 = 0.016 (previously below 0.02).
  const t6000 = stageVisibleThresholds(6000, 6000);
  assert.ok(t6000.some(v => Math.abs(v - 96 / 6000) < 1e-6), "includes exact 96/6000 crossing");
  // Thresholds are strictly ascending in [0, 1].
  for (let i = 0; i < t300.length; i++) {
    assert.ok(t300[i] >= 0 && t300[i] <= 1);
    if (i > 0) assert.ok(t300[i] > t300[i - 1]);
  }
});

test("whenVisible resolves across the 96 px boundary without stalling and cleans up all observers/listeners", async () => {
  const listeners = { scroll: [], resize: [] };
  let ioDisconnected = 0, roDisconnected = 0;
  let ioCallback, ioOptions;

  class MockIntersectionObserver {
    constructor(cb, options) { ioCallback = cb; ioOptions = options; }
    observe() {}
    disconnect() { ioDisconnected++; }
  }
  class MockResizeObserver {
    constructor() {}
    observe() {}
    disconnect() { roDisconnected++; }
  }

  let rect = { left: 950, right: 1250, top: 0, bottom: 300, width: 300, height: 300 };
  const view = {
    innerWidth: 900,
    innerHeight: 900,
    IntersectionObserver: MockIntersectionObserver,
    ResizeObserver: MockResizeObserver,
    addEventListener(type, fn) { listeners[type]?.push(fn); },
    removeEventListener(type, fn) { listeners[type] = (listeners[type] ?? []).filter(item => item !== fn); },
  };
  const doc = {
    defaultView: view,
    addEventListener(type, fn) { listeners[type]?.push(fn); },
    removeEventListener(type, fn) { listeners[type] = (listeners[type] ?? []).filter(item => item !== fn); },
  };
  const frame = { ownerDocument: doc, getBoundingClientRect: () => rect };
  const runtime = Object.create(CanvasRuntime.prototype);
  runtime.options = { ordinaryHost: { parentElement: frame } };
  runtime.resources = { stageWaits: 0 };
  runtime.admissionEpoch = 1;
  runtime.stopped = false;

  // Stage starts offscreen, then moves to 100 px visible (ratio 0.333, inside old [0.25, 0.5] gap).
  const waiting = runtime.stageVisible(1, false);
  assert.equal(runtime.resources.stageWaits, 1);
  assert.ok(ioOptions.threshold.some(v => Math.abs(v - 96 / 300) < 1e-6));
  assert.equal(listeners.scroll.length, 1);
  assert.equal(listeners.resize.length, 1);

  rect = { left: 800, right: 1100, top: 0, bottom: 300, width: 300, height: 300 };
  ioCallback([{
    isIntersecting: true,
    boundingClientRect: rect,
    intersectionRect: { width: 100, height: 300 },
  }]);
  assert.equal(await waiting, true);
  assert.equal(runtime.resources.stageWaits, 0);
  assert.equal(ioDisconnected, 1);
  assert.equal(roDisconnected, 1);
  assert.equal(listeners.scroll.length, 0);
  assert.equal(listeners.resize.length, 0);
});

test("createCanvasHosts and createMountBoundary accept cross-realm HTML elements and reject foreign/SVG tags", () => {
  // Build a separate JS realm whose HTMLElement/HTMLCanvasElement/HTMLDivElement are NOT instanceof globalThis's.
  const realm = vm.runInNewContext(`
    class Node { constructor(type) { this.nodeType = type; } }
    class Element extends Node {
      constructor(tag, ns, doc) {
        super(1);
        this.localName = tag;
        this.tagName = tag.toUpperCase();
        this.namespaceURI = ns;
        this.ownerDocument = doc;
        this.attributes = new Map();
        this.style = {};
        this.children = [];
        this.childNodes = [];
        this.classList = {
          _set: new Set(),
          add(c) { this._set.add(c); },
          contains(c) { return this._set.has(c); },
        };
      }
      get childElementCount() { return this.children.length; }
      get firstElementChild() { return this.children[0] ?? null; }
      hasAttribute(name) { return this.attributes.has(name); }
      getAttribute(name) { return this.attributes.get(name) ?? null; }
      setAttribute(name, value) { this.attributes.set(name, String(value)); }
      remove() {}
      append(...nodes) {
        for (const node of nodes) {
          this.childNodes.push(node);
          if (node.nodeType === 1) this.children.push(node);
          node.parentElement = this;
        }
      }
    }
    class HTMLElement extends Element { constructor(tag, doc) { super(tag, "http://www.w3.org/1999/xhtml", doc); } }
    class HTMLCanvasElement extends HTMLElement { constructor(doc) { super("canvas", doc); } }
    class HTMLDivElement extends HTMLElement { constructor(doc) { super("div", doc); } }
    class SVGElement extends Element { constructor(tag, doc) { super(tag, "http://www.w3.org/2000/svg", doc); } }
    const view = { HTMLElement, HTMLCanvasElement, HTMLDivElement, getComputedStyle: () => ({ position: "relative" }) };
    const doc = {
      defaultView: view,
      createElement(tag) { return tag === "canvas" ? new HTMLCanvasElement(doc) : new HTMLDivElement(doc); },
    };
    const detachedDoc = { defaultView: null };
    ({
      doc,
      detachedDoc,
      frame: Object.assign(new HTMLDivElement(doc), { isConnected: true }),
      canvas: new HTMLCanvasElement(doc),
      ordinary: new HTMLDivElement(doc),
      overlay: new HTMLDivElement(doc),
      container: new HTMLDivElement(doc),
      detachedDiv: new HTMLDivElement(detachedDoc),
      svgDiv: new SVGElement("div", doc),
      span: new HTMLElement("span", doc),
    });
  `);

  assert.equal(isHtmlElement(realm.canvas, "canvas"), true);
  assert.equal(isHtmlElement(realm.ordinary, "div"), true);
  assert.equal(isHtmlElement(realm.detachedDiv, "div"), true);
  assert.equal(isHtmlElement(realm.svgDiv, "div"), false);
  assert.equal(isHtmlElement(realm.span, "div"), false);
  assert.equal(isHtmlElement({ nodeType: 3 }, "div"), false);

  realm.canvas.isConnected = true;
  realm.ordinary.isConnected = true;
  realm.overlay.isConnected = true;
  realm.container.isConnected = true;
  realm.canvas.setAttribute("data-underglass-host", "output");
  realm.ordinary.setAttribute("data-underglass-host", "ordinary");
  realm.overlay.setAttribute("data-underglass-host", "overlay");
  realm.frame.append(realm.canvas, realm.ordinary, realm.overlay);

  const adopted = createCanvasHosts(realm.frame);
  assert.equal(adopted.outputCanvas, realm.canvas);
  assert.equal(adopted.ordinaryHost, realm.ordinary);
  assert.equal(adopted.overlayHost, realm.overlay);

  realm.container.classList.add(CONTAINER_CLASS);
  realm.ordinary.append(realm.container);
  let mountedContainer;
  const boundary = createMountBoundary({
    outputCanvas: adopted.outputCanvas,
    ordinaryHost: adopted.ordinaryHost,
    hydrate: true,
    mount(container) {
      mountedContainer = container;
      return () => {};
    },
  });
  assert.equal(boundary.container, realm.container);
  assert.equal(mountedContainer, realm.container);
  boundary.dispose();

  // An SVG element pretending to be a host must still be rejected.
  realm.svgDiv.setAttribute("data-underglass-host", "overlay");
  const badFrame = Object.assign(realm.doc.createElement("div"), { isConnected: true });
  badFrame.append(realm.canvas, realm.ordinary, realm.svgDiv);
  assert.throws(() => createCanvasHosts(badFrame), /Prerendered canvas hosts/);
});

test("renderer cleans up effects, renderers and registrations when createPass or present throws", async () => {
  for (const mode of ["pass-texture-bind-throws", "present-register-throws", "background-renderer-throws"]) {
    let effectCounter = 0, rendererCounter = 0, registerCalls = 0;
    const disposedEffects = [], disposedRenderers = [], registered = new Set();
    const fakeLite = {
      createEngine: async () => ({
        surfaces: [{}],
        scRT: {},
        device: {
          limits: { maxTextureDimension2D: 8192 },
          pushErrorScope() {},
          popErrorScope: async () => null,
          queue: { onSubmittedWorkDone: async () => {} },
          lost: new Promise(() => {}),
          createShaderModule: () => ({ getCompilationInfo: async () => ({ messages: [] }) }),
        },
        render() {},
        dispose() {},
      }),
      disposeEngine() {},
      setEngineSize() {},
      renderFrame() {},
      captureScreenshot: async () => ({ width: 200, height: 200, data: new Uint8Array(200 * 200 * 4) }),
      createEffectWrapper: (_engine, opts) => ({ id: ++effectCounter, name: opts.name }),
      createEffectRenderer: (_surface, effect, opts) => {
        if (mode === "background-renderer-throws" && opts.name === "underglass-background") {
          throw new Error("background renderer allocation failed");
        }
        return { id: ++rendererCounter, effect, name: opts.name };
      },
      disposeEffectWrapper: effect => disposedEffects.push(effect.id),
      disposeEffectRenderer: renderer => disposedRenderers.push(renderer.id),
      registerEffectRenderer(renderer) {
        registerCalls++;
        if (mode === "present-register-throws" && registerCalls === 2) {
          throw new Error("pass renderer registration failed");
        }
        registered.add(renderer.id);
      },
      unregisterEffectRenderer(renderer) { registered.delete(renderer.id); },
      setEffectTexture() {
        if (mode === "pass-texture-bind-throws") throw new Error("pass texture bind failed");
      },
      setEffectUniforms() {},
      createDynamicTexture: (_engine, width, height) => ({ texture: { width, height }, destroy() {} }),
      updateDynamicTexture() {},
      releaseTexture() {},
      createFrameGraphContext: () => ({ frameGraph: {} }),
      disposeFrameGraphContext() {},
      createEffectRenderTask: () => ({}),
      addTask() {},
      registerFrameGraphContext() {},
      unregisterFrameGraphContext() {},
      setRenderTaskGpuTimingEnabled: async () => {},
      getRenderTaskGpuTimings: () => [],
      isGpuTimingSupported: () => false,
      getRenderingContexts: () => [],
    };

    const hooks = registerHooks({
      resolve(specifier, context, next) {
        if (specifier === "@babylonjs/lite") return { url: `mock:lite-${mode}`, shortCircuit: true };
        if (context.parentURL?.includes("/core/src/renderer.ts") && specifier === "./native.js") return { url: `mock:native-${mode}`, shortCircuit: true };
        if (context.parentURL?.includes("/core/src/renderer.ts") && specifier === "./admission.js") return { url: `mock:admission-${mode}`, shortCircuit: true };
        if (context.parentURL?.includes("/core/src/renderer.ts") && specifier === "./device-lifecycle.js") return { url: `mock:device-${mode}`, shortCircuit: true };
        if (context.parentURL?.includes("/core/src/") && specifier.startsWith("./") && specifier.endsWith(".js")) {
          return next(specifier.replace(/\.js$/, ".ts"), context);
        }
        return next(specifier, context);
      },
      load(url, context, next) {
        if (url === `mock:lite-${mode}`) {
          globalThis.__underglassFakeLite = fakeLite;
          const exports = Object.keys(fakeLite).map(k => `export const ${k} = globalThis.__underglassFakeLite.${k};`).join("\n");
          return { format: "module", source: exports, shortCircuit: true };
        }
        if (url === `mock:native-${mode}`) {
          return {
            format: "module",
            shortCircuit: true,
            source: `
              export const capabilities = () => ({ webgpu: true, htmlInCanvas: true, moveBefore: true, reasons: [], supported: true });
              export const htmlInCanvasImplementation = () => "native";
              export const enableDrawable = () => {};
              export const isDrawableCanvas = () => true;
              export const isDrawableQueue = () => true;
              export const homography = () => [1,0,0, 0,1,0, 0,0,1];
              export const invertRows = () => [1,0,0, 0,1,0, 0,0,1];
              export const validateGeometry = () => {};
              export const validateAppliedGeometry = () => {};
              export const matrixValues = () => [1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1];
            `,
          };
        }
        if (url === `mock:admission-${mode}`) {
          return {
            format: "module",
            shortCircuit: true,
            source: `
              export const createAdmissionProbe = () => ({
                element: { remove() {}, isConnected: true },
                extent: 32,
                matrix: { is2D: true, a: 1, b: 0, c: 0, d: 1, e: 0, f: 0, inverse() { return this; }, transformPoint(p) { return { x: p.x, y: p.y, z: 0, w: 1 }; } },
                clip: { x: 0, y: 0, width: 32, height: 32 },
                points: [],
                clipped: { x: 0, y: 0 },
              });
              export const verifyProbePixels = () => {};
              export const verifyProbeGeometry = () => ({ ok: true });
              export const verifyFrameBounds = () => ({ ok: true });
              export const verifyProjectiveHits = () => ({ ok: true });
              export const admissionReasonCode = () => "admission_failed";
            `,
          };
        }
        if (url === `mock:device-${mode}`) {
          return {
            format: "module",
            shortCircuit: true,
            source: `
              export const configuredDevice = () => ({
                limits: { maxTextureDimension2D: 8192 },
                pushErrorScope() {},
                popErrorScope: async () => null,
                queue: { drawElementImageToTexture() {}, onSubmittedWorkDone: async () => {} },
                createShaderModule: () => ({ getCompilationInfo: async () => ({ messages: [] }) }),
              });
              export const observeConfiguredDevice = () => ({ maxTextureDimension2D: 8192, lost: new Promise(() => {}), release() {}, dispose() {} });
              export const waitForTeardown = async () => ({ outcome: { kind: "completed" } });
            `,
          };
        }
        if (url.startsWith("file://") && url.includes("/core/src/") && url.split("?")[0].endsWith(".ts")) {
          return transpileCoreTs(url);
        }
        return next(url, context);
      },
    });

    const prevGetComputedStyle = globalThis.getComputedStyle;
    const prevNavigatorDesc = Object.getOwnPropertyDescriptor(globalThis, "navigator");
    globalThis.getComputedStyle = () => ({ borderLeftWidth: "0px", borderRightWidth: "0px", borderTopWidth: "0px", borderBottomWidth: "0px" });
    Object.defineProperty(globalThis, "navigator", { value: { gpu: { requestAdapter: async () => ({}) } }, configurable: true });
    try {
      const { createSurfaceRenderer } = await import(`../../packages/core/src/renderer.ts?mock-pass-leak=${mode}`);
      const makeStyle = () => ({ getPropertyValue() { return ""; }, getPropertyPriority() { return ""; }, setProperty() {}, removeProperty() {} });
      const frame = {
        getBoundingClientRect: () => ({ x: 0, y: 0, left: 0, top: 0, right: 200, bottom: 200, width: 200, height: 200 }),
      };
      const output = {
        width: 200, height: 200, hidden: true, style: makeStyle(),
        isConnected: true,
        parentElement: frame,
        children: [], childNodes: [], childElementCount: 0,
        ownerDocument: {
          defaultView: { innerWidth: 800, innerHeight: 600, devicePixelRatio: 1, addEventListener() {}, removeEventListener() {} },
          addEventListener() {},
          removeEventListener() {},
          createElement: () => ({
            style: makeStyle(), className: "", classList: { add() {} }, remove() {}, parentElement: null,
            contains: () => true,
            addEventListener() {}, removeEventListener() {},
          }),
        },
        getBoundingClientRect: frame.getBoundingClientRect,
        getContext: () => ({}),
        addEventListener() {},
        removeEventListener() {},
        setAttribute() {},
        removeAttribute() {},
        clearElementGeometry() {},
        requestPaint() {},
        append(node) { this.childNodes.push(node); this.children.push(node); node.parentElement = this; },
        moveBefore(node) { node.parentElement = this; },
        remove() {},
      };
      const ordinaryHost = {
        style: makeStyle(), isConnected: true, parentElement: frame, ownerDocument: output.ownerDocument,
        children: [], childNodes: [], childElementCount: 0,
        append(node) { this.childNodes.push(node); this.children.push(node); node.parentElement = this; },
        moveBefore(node) { node.parentElement = this; },
        remove() {}, getBoundingClientRect: frame.getBoundingClientRect,
      };
      const overlayHost = {
        style: makeStyle(), isConnected: true, parentElement: frame, ownerDocument: output.ownerDocument,
        children: [], childNodes: [], childElementCount: 0,
        remove() {},
      };
      const layerElement = {
        style: makeStyle(),
        isConnected: true,
        getBoundingClientRect: () => ({ x: 0, y: 0, left: 0, top: 0, right: 100, bottom: 100, width: 100, height: 100 }),
        contains: () => false,
      };
      const layerMatrix = { is2D: true, a: 1, b: 0, c: 0, d: 1, e: 0, f: 0, m11: 1, m12: 0, m14: 0, m21: 0, m22: 1, m24: 0, m41: 0, m42: 0, m44: 1, inverse() { return this; }, transformPoint(p) { return { x: p.x, y: p.y, z: 0, w: 1 }; } };
      const surface = createSurfaceRenderer({
        outputCanvas: output,
        ordinaryHost,
        overlayHost,
        size: () => ({ width: 200, height: 200, dpr: 1, bitmapWidth: 200, bitmapHeight: 200 }),
        mount() { return () => {}; },
        layers: () => [{
          id: "card",
          element: layerElement,
          matrix: () => layerMatrix,
          opacity: () => 1,
          extent: () => ({ width: 100, height: 100 }),
        }],
      });
      const result = await surface.enable();
      assert.equal(result.mode, "dom", `${mode}: recovers cleanly to DOM mode`);
      assert.ok(effectCounter > 0, `${mode}: actually reached createPass/present (effects created: ${effectCounter}, reason: ${result.reason})`);
      assert.equal(result.resources.effects, 0, `${mode}: no leaked effect wrappers`);
      assert.equal(result.resources.renderers, 0, `${mode}: no leaked effect renderers`);
      assert.equal(result.resources.textures, 0, `${mode}: no leaked textures`);
      assert.equal(disposedEffects.length, effectCounter, `${mode}: every created effect wrapper was disposed`);
      assert.equal(disposedRenderers.length, rendererCounter, `${mode}: every created effect renderer was disposed`);
      assert.equal(registered.size, 0, `${mode}: no renderer left registered after rollback`);
      await surface.dispose();
    } finally {
      if (prevGetComputedStyle === undefined) delete globalThis.getComputedStyle;
      else globalThis.getComputedStyle = prevGetComputedStyle;
      if (prevNavigatorDesc) Object.defineProperty(globalThis, "navigator", prevNavigatorDesc);
      else delete globalThis.navigator;
      hooks.deregister();
      delete globalThis.__underglassFakeLite;
    }
  }
});
