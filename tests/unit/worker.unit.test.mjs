/**
 * Unit tests for the worker compositor: program builder (`build.ts`), protocol validators and
 * layer block writer (`worker-protocol.ts`), main-thread teardown/fault recovery
 * (`worker-controller.ts`), and worker-thread GPU fence rejection handling (`worker-thread.ts`).
 * Run with `npm run test:unit`.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

// `build.ts`, `worker-protocol.ts`, `worker-controller.ts` and `worker-thread.ts` import siblings as
// `./x.js`, which only exist as `.ts` in the source tree. `@babylonjs/lite` is intercepted with a
// controllable mock solely for `worker-thread.ts` so GPU fence rejections can be exercised in Node.
const sourceRoot = new URL("../../packages/core/src/", import.meta.url).href;
const liteMockUrl = "mock:@babylonjs/lite";
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "@babylonjs/lite" && context.parentURL?.startsWith(sourceRoot)) {
      return { url: liteMockUrl, shortCircuit: true };
    }
    return next(specifier.startsWith("./") && specifier.endsWith(".js") && context.parentURL?.startsWith(sourceRoot)
      ? specifier.slice(0, -3) + ".ts" : specifier, context);
  },
  load(url, context, next) {
    if (url === liteMockUrl) {
      return {
        format: "module",
        shortCircuit: true,
        source: `
          export const liteControls = {
            waitForGpuIdle: async () => {},
            onCreateDynamicTexture: null,
            onSetEffectTexture: null,
            onReleaseTexture: null,
            onRenderFrame: null,
            captureScreenshot: async () => {
              const width = 8, height = 8, data = new Uint8ClampedArray(width * height * 4);
              for (let i = 0; i < data.length; i += 4) { data[i] = 240; data[i + 1] = 30; data[i + 2] = 60; data[i + 3] = 255; }
              return { width, height, data };
            },
            disposed: { engines: 0, effects: 0, renderers: 0, textures: 0 },
            reset() {
              this.waitForGpuIdle = async () => {};
              this.onCreateDynamicTexture = null;
              this.onSetEffectTexture = null;
              this.onReleaseTexture = null;
              this.onRenderFrame = null;
              this.disposed = { engines: 0, effects: 0, renderers: 0, textures: 0 };
            },
          };
          export async function createEngine() {
            const device = {
              limits: { maxTextureDimension2D: 4096 },
              lost: new Promise(() => {}),
              queue: { drawElementImageToTexture() {} },
              destroy() {},
            };
            return { _device: device, width: 64, height: 64 };
          }
          export function disposeEngine() { liteControls.disposed.engines++; }
          export function createDynamicTexture(_engine, width, height) {
            if (liteControls.onCreateDynamicTexture) liteControls.onCreateDynamicTexture(width, height);
            return { texture: { width, height } };
          }
          export function releaseTexture(texture) {
            liteControls.disposed.textures++;
            if (liteControls.onReleaseTexture) liteControls.onReleaseTexture(texture);
          }
          export function createEffectWrapper() { return { effect: true }; }
          export function disposeEffectWrapper() { liteControls.disposed.effects++; }
          export function createEffectRenderer() { return { renderer: true }; }
          export function disposeEffectRenderer() { liteControls.disposed.renderers++; }
          export function registerEffectRenderer() {}
          export function unregisterEffectRenderer() {}
          export function setEffectTexture(_effect, name, texture) {
            if (liteControls.onSetEffectTexture) liteControls.onSetEffectTexture(name, texture);
          }
          export function setEffectUniforms() {}
          export function setEngineSize(engine, width, height) { engine.width = width; engine.height = height; }
          export function renderFrame() { if (liteControls.onRenderFrame) liteControls.onRenderFrame(); }
          export function waitForGpuIdle(engine) { return liteControls.waitForGpuIdle(engine); }
          export function captureScreenshot(engine) { return liteControls.captureScreenshot(engine); }
          export function decodeError(error) { return error instanceof Error ? error.message : String(error); }
          export function startEngine() {}
          export function stopEngine() {}
        `,
      };
    }
    return next(url, context);
  },
});
const { workerCompositorProgram } = await import("../../packages/core/src/build.ts");
const {
  validateWorkerFrame, validateWorkerProgram, writeWorkerLayer,
  WORKER_MAX_PIXELS, WORKER_STATS_HISTORY_LIMIT, LAYER_BLOCK_FLOATS, WorkerSampleRing,
} = await import("../../packages/core/src/worker-protocol.ts");
const { WorkerCanvasController } = await import("../../packages/core/src/worker-controller.ts");
const { startWorkerCompositor } = await import("../../packages/core/src/worker-thread.ts");
const { liteControls } = await import(liteMockUrl);
hooks.deregister();

test("worker shader and binding layout are emitted by the build entry for each bounded capacity", () => {
  for (let capacity = 1; capacity <= 8; capacity++) {
    const program = workerCompositorProgram(capacity);
    assert.equal(program.version, 1);
    assert.equal(program.capacity, capacity);
    assert.equal(program.shader.bindings.length, capacity * 2 + 1);
    assert.equal(program.shader.bindings.at(-1).uniformByteLength, (4 + capacity * 56) * 4);
    assert.equal((program.shader.fragmentWGSL.match(/sample\.a \*= 1.0 - 0.65/g) ?? []).length, capacity);
  }
  for (const value of [0, 9, -1, 1.5, NaN, Infinity]) assert.throws(() => workerCompositorProgram(value));
});
test("prebuilt programs reject malformed layouts without reading browser globals", () => {
  const program = workerCompositorProgram(2);
  validateWorkerProgram(program);
  for (const bad of [null, { ...program, version: 2 }, { ...program, capacity: 9 },
    { ...program, shader: { ...program.shader, fragmentWGSL: "" } },
    { ...program, shader: { ...program.shader, bindings: [] } }]) {
    assert.throws(() => validateWorkerProgram(bad), /Invalid/);
  }
});
test("worker frames enforce finite uniforms, output/snapshot budgets and distinct slots", () => {
  const uniforms = new Float32Array(4 + 56); uniforms[0] = 1;
  const frame = { width: 100, height: 100, uniforms, images: [{ slot: 0, width: 100, height: 100, image: { close() {} } }] };
  validateWorkerFrame(frame, 1, 4096);
  for (const change of [{ width: 0 }, { height: 1.5 }, { width: 2000, height: 2000 },
    { uniforms: [1] }, { uniforms: new Float32Array(4 + 56).fill(NaN) },
    { images: [frame.images[0], frame.images[0]] },
    { images: [{ ...frame.images[0], slot: 1 }] },
    { images: [{ ...frame.images[0], image: {} }] }]) {
    assert.throws(() => validateWorkerFrame({ ...frame, ...change }, 1, 4096), /Invalid/);
  }
});
test("writeWorkerLayer fills one slot's block as the probe and the publish loop wrote it, and nothing else (#271)", () => {
  const uniforms = new Float32Array(4 + 2 * LAYER_BLOCK_FLOATS).fill(7);
  writeWorkerLayer(uniforms, 1, 10, 20, 100, 50, 101, 50, 1, 6);
  const at = 4 + LAYER_BLOCK_FLOATS, block = [...uniforms.subarray(at, at + LAYER_BLOCK_FLOATS)];
  assert.deepEqual(block.slice(0, 16), [1, 0, -10, Math.fround(1.01), 0, 1, -20, 1, 100, 50, 1, 1, 6, 0, 101, 50], "inverse, grid, extent, opacity, preset, ripple, captured size");
  assert.deepEqual(block.slice(16, 40), Array(24).fill(7), "the effect slots are not the worker's");
  assert.deepEqual(block.slice(40, 44), [0, 0, 100, 50], "the clip is the whole extent");
  assert.deepEqual(block.slice(44, 52), Array(8).fill(7), "the material slots are not the worker's");
  assert.deepEqual(block.slice(52, 56), [0, 0, 1, 0], "an untilted projective row");
  assert.deepEqual([...uniforms.subarray(0, at)], Array(at).fill(7), "the header and slot 0 are untouched");
  // The admission probe's 8x8 element in slot 0.
  writeWorkerLayer(uniforms, 0, 0, 0, 8, 8, 16, 16, -1, 0);
  assert.deepEqual([...uniforms.subarray(4, 20)].map(value => Object.is(value, -0) ? 0 : value), [1, 0, 0, 2, 0, 1, 0, 2, 8, 8, 1, -1, 0, 0, 16, 16]);
  assert.equal(WORKER_MAX_PIXELS, 2_000_000);
});

// Minimal fake DOM / canvas / worker harness for exercising `WorkerCanvasController` in Node.
function createControllerHarness(options = {}) {
  class FakeNode extends EventTarget {
    constructor(tagName) {
      super();
      this.tagName = tagName.toUpperCase();
      this.style = { display: "", cssText: "" };
      this.attributes = new Map();
      this.children = [];
      this.parentElement = null;
      this.isConnected = false;
    }
    setAttribute(name, value) { this.attributes.set(name, String(value)); }
    getAttribute(name) { return this.attributes.get(name) ?? null; }
    getAnimations() { return []; }
    querySelector() { return null; }
    querySelectorAll() { return []; }
    getBoundingClientRect() { return { x: 0, y: 0, width: 32, height: 32 }; }
    append(...nodes) {
      for (const node of nodes) {
        node.remove();
        node.parentElement = this;
        this.children.push(node);
        node._setConnected(this.isConnected);
      }
    }
    moveBefore(node) { this.append(node); }
    remove() {
      if (this.parentElement) {
        const index = this.parentElement.children.indexOf(this);
        if (index >= 0) this.parentElement.children.splice(index, 1);
        this.parentElement = null;
      }
      this._setConnected(false);
    }
    closest(selector) {
      for (let current = this; current; current = current.parentElement) {
        if (current.tagName === selector.toUpperCase()) return current;
      }
      return null;
    }
    _setConnected(connected) {
      this.isConnected = connected;
      for (const child of this.children) child._setConnected(connected);
    }
  }

  const snapshots = [];
  const canvases = [];
  const canvasHooks = {
    autoPaint: options.autoPaint ?? true,
    onRequestPaint: options.onRequestPaint,
    onGetElementImageDefaultSize: options.onGetElementImageDefaultSize,
  };

  class FakeCanvas extends FakeNode {
    constructor() {
      super("canvas");
      this._content = "";
      this.width = 0;
      this.height = 0;
      this.requestPaintCalls = 0;
      this.captureCalls = 0;
      this._transforms = new Map();
      canvases.push(this);
    }
    get content() { return this._content; }
    set content(value) { this._content = value; this.setAttribute("content", value); }
    transferControlToOffscreen() { return { offscreen: true }; }
    getElementImageDefaultSize(element) {
      if (canvasHooks.onGetElementImageDefaultSize) return canvasHooks.onGetElementImageDefaultSize(element, this);
      return { width: 8, height: 8 };
    }
    captureElementImage() {
      this.captureCalls++;
      const snapshot = { width: 8, height: 8, closed: 0, close() { this.closed++; } };
      snapshots.push(snapshot);
      return snapshot;
    }
    requestPaint() {
      this.requestPaintCalls++;
      if (canvasHooks.onRequestPaint) canvasHooks.onRequestPaint(this);
      if (canvasHooks.autoPaint) {
        queueMicrotask(() => {
          if (this.isConnected) this.dispatchEvent(new Event("paint"));
        });
      }
    }
    updateElementGeometry(element, geometry) {
      const m = geometry.canvasTransform ?? { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };
      this._transforms.set(element, new FakeDOMMatrix([m.a ?? 1, m.b ?? 0, m.c ?? 0, m.d ?? 1, m.e ?? 0, m.f ?? 0]));
    }
    clearElementGeometry(element) { this._transforms.delete(element); }
    getElementTransform(element) { return this._transforms.get(element) ?? new FakeDOMMatrix(); }
  }

  class FakeDOMMatrix {
    constructor(values = [1, 0, 0, 1, 0, 0]) {
      this.is2D = true;
      const [a, b, c, d, e, f] = values;
      this.a = this.m11 = a; this.b = this.m12 = b; this.m13 = 0; this.m14 = 0;
      this.c = this.m21 = c; this.d = this.m22 = d; this.m23 = 0; this.m24 = 0;
      this.m31 = 0; this.m32 = 0; this.m33 = 1; this.m34 = 0;
      this.e = this.m41 = e; this.f = this.m42 = f; this.m43 = 0; this.m44 = 1;
    }
    translate(x, y) { return new FakeDOMMatrix([this.a, this.b, this.c, this.d, this.e + x, this.f + y]); }
  }

  class FakeWorker {
    constructor() {
      this.onmessage = null;
      this.onerror = null;
      this.onmessageerror = null;
      this.posted = [];
      this.terminated = 0;
    }
    postMessage(data, transfer) {
      this.posted.push({ data, transfer });
      if (options.onWorkerPostMessage) {
        const handled = options.onWorkerPostMessage(this, data, transfer);
        if (handled === true) return;
      }
      queueMicrotask(() => {
        if (this.terminated || !this.onmessage) return;
        const stats = { frames: 1, uploads: 1, textureBytes: 256, resources: { engines: 1, effects: 1, renderers: 1, textures: 1, snapshots: 0, scheduledFrames: 0 } };
        if (data.type === "init") this.onmessage({ data: { id: data.id, type: "ready", stats } });
        else if (data.type === "frame") this.onmessage({ data: { id: data.id, type: "frame", stats, pixels: data.probe ? 1 : undefined } });
        else if (data.type === "clock") this.onmessage({ data: { id: data.id, type: "clock", stats } });
        else if (data.type === "stats") this.onmessage({ data: { id: data.id, type: "stats", stats } });
        else if (data.type === "stop") this.onmessage({ data: { id: data.id, type: "stopped", stats: { ...stats, resources: { engines: 0, effects: 0, renderers: 0, textures: 0, snapshots: 0, scheduledFrames: 0 } } } });
      });
    }
    terminate() { this.terminated++; }
  }

  const rafQueue = new Map();
  let nextRafId = 1;
  const cancelledRafIds = [];
  let hidden = false;
  let visibilityListeners = 0;
  const fakeDocument = new EventTarget();
  const origAdd = fakeDocument.addEventListener.bind(fakeDocument);
  const origRemove = fakeDocument.removeEventListener.bind(fakeDocument);
  fakeDocument.addEventListener = (type, fn, opts) => { if (type === "visibilitychange") visibilityListeners++; return origAdd(type, fn, opts); };
  fakeDocument.removeEventListener = (type, fn, opts) => { if (type === "visibilitychange") visibilityListeners--; return origRemove(type, fn, opts); };
  Object.defineProperty(fakeDocument, "hidden", { get: () => hidden, set: value => { hidden = value; } });
  fakeDocument.createElement = tag => tag.toLowerCase() === "canvas" ? new FakeCanvas() : new FakeNode(tag);

  const fakeWindow = new EventTarget();
  fakeWindow.devicePixelRatio = 1;
  fakeWindow.matchMedia = () => {
    const query = new EventTarget();
    query.matches = false;
    return query;
  };

  class FakeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  }

  const globals = {
    document: fakeDocument,
    window: fakeWindow,
    matchMedia: fakeWindow.matchMedia,
    devicePixelRatio: 1,
    getComputedStyle: () => ({ transform: "none", filter: "none", mixBlendMode: "normal", width: "32px", height: "32px" }),
    DOMMatrix: FakeDOMMatrix,
    ResizeObserver: FakeObserver,
    MutationObserver: FakeObserver,
    OffscreenCanvas: function OffscreenCanvas() {},
    navigator: { gpu: {} },
    requestAnimationFrame(cb) {
      const id = nextRafId++;
      if (options.manualRaf) rafQueue.set(id, cb);
      else queueMicrotask(() => { if (!cancelledRafIds.includes(id)) cb(0); });
      return id;
    },
    cancelAnimationFrame(id) {
      cancelledRafIds.push(id);
      rafQueue.delete(id);
    },
  };

  const saved = new Map();
  for (const [key, value] of Object.entries(globals)) {
    saved.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  }

  const ordinaryHost = new FakeNode("div");
  const canvasHost = new FakeNode("div");
  const container = new FakeNode("div");
  const layer = new FakeNode("div");
  ordinaryHost._setConnected(true);
  canvasHost._setConnected(true);
  ordinaryHost.append(container);
  container.append(layer);

  const workers = [];
  const controller = new WorkerCanvasController({
    ordinaryHost,
    canvasHost,
    width: 64,
    height: 64,
    program: workerCompositorProgram(1),
    onStatus() {},
    createWorker() {
      const worker = new FakeWorker();
      workers.push(worker);
      return worker;
    },
  }, container);
  controller.enroll("layer-0", layer, { x: 0, y: 0, width: 32, height: 32 }, false, "none");

  return {
    controller,
    ordinaryHost,
    canvasHost,
    workers,
    canvases,
    snapshots,
    canvasHooks,
    rafQueue,
    cancelledRafIds,
    flushOneRaf(time = 0) {
      const next = rafQueue.entries().next();
      if (next.done) return false;
      const [id, cb] = next.value;
      rafQueue.delete(id);
      cb(time);
      return true;
    },
    setHidden(value) {
      hidden = value;
      fakeDocument.dispatchEvent(new Event("visibilitychange"));
    },
    visibilityListeners: () => visibilityListeners,
    cleanup() {
      for (const [key, descriptor] of saved) {
        if (descriptor) Object.defineProperty(globalThis, key, descriptor);
        else delete globalThis[key];
      }
    },
  };
}

test("stop() resolves without hanging when the tab hides mid-rAF and cancels the pending frame", async () => {
  const harness = createControllerHarness({ manualRaf: true });
  try {
    const enabled = await harness.controller.enable();
    assert.equal(enabled.mode, "gpu");
    const listenersBefore = harness.visibilityListeners();

    const disabling = harness.controller.disable();
    await new Promise(resolve => setTimeout(resolve, 10));
    // Worker ACK arrived and DOM was restored; controller is now waiting on post-restore frame 1.
    assert.equal(harness.controller.container.parentElement, harness.ordinaryHost);
    assert.equal(harness.rafQueue.size, 1);
    assert.equal(harness.workers[0].terminated, 0);

    // Advance frame 1 so frame 2 is queued, then hide the tab before frame 2 can fire.
    assert.equal(harness.flushOneRaf(), true);
    assert.equal(harness.rafQueue.size, 1);
    assert.equal(harness.workers[0].terminated, 0);

    harness.setHidden(true);
    const result = await disabling;
    assert.equal(result.mode, "dom");
    assert.equal(result.resources.workers, 0);
    assert.equal(result.resources.canvases, 0);
    assert.equal(harness.workers[0].terminated, 1);
    assert.equal(harness.rafQueue.size, 0);
    assert.ok(harness.cancelledRafIds.length >= 1, "pending rAF should be cancelled");
    assert.equal(harness.visibilityListeners(), listenersBefore, "visibilitychange listener should be removed");
  } finally {
    await harness.controller.dispose();
    harness.cleanup();
  }
});

test("stop() resolves via bounded fallback timer when rAF stalls on a visible tab, and waits two frames when healthy", async () => {
  // Healthy visible tab: waits for both frames before terminating the worker.
  const healthy = createControllerHarness({ manualRaf: true });
  try {
    await healthy.controller.enable();
    const disabling = healthy.controller.disable();
    await new Promise(resolve => setTimeout(resolve, 10));
    assert.equal(healthy.rafQueue.size, 1);
    assert.equal(healthy.workers[0].terminated, 0);
    healthy.flushOneRaf();
    assert.equal(healthy.rafQueue.size, 1);
    assert.equal(healthy.workers[0].terminated, 0);
    healthy.flushOneRaf();
    const result = await disabling;
    assert.equal(result.mode, "dom");
    assert.equal(healthy.workers[0].terminated, 1);
  } finally {
    await healthy.controller.dispose();
    healthy.cleanup();
  }

  // Stalled visible tab: rAF never fires, bounded fallback finishes teardown.
  const stalled = createControllerHarness({ manualRaf: true });
  try {
    await stalled.controller.enable();
    const result = await stalled.controller.disable();
    assert.equal(result.mode, "dom");
    assert.equal(result.resources.workers, 0);
    assert.equal(result.resources.canvases, 0);
    assert.equal(stalled.workers[0].terminated, 1);
    assert.equal(stalled.rafQueue.size, 0);
    assert.ok(stalled.cancelledRafIds.length >= 1, "stalled rAF should be cancelled");
  } finally {
    await stalled.controller.dispose();
    stalled.cleanup();
  }
});

test("a worker failure reported after stop() restored the DOM leaves the controller in DOM mode", async t => {
  for (const type of ["error", "lost"]) await t.test(type, async () => {
    const harness = createControllerHarness({ manualRaf: true });
    const logged = console.error;
    console.error = () => {};
    try {
      await harness.controller.enable();
      const disabling = harness.controller.disable();
      await new Promise(resolve => setTimeout(resolve, 10));
      // The DOM is back and the worker not yet terminated: `stop()` waits for its two frames.
      assert.equal(harness.controller.container.parentElement, harness.ordinaryHost);
      assert.equal(harness.workers[0].terminated, 0);
      harness.workers[0].onmessage({ data: { id: 0, type, error: "late device failure" } });
      assert.equal(harness.controller.state().mode, "dom");
      harness.flushOneRaf();
      harness.flushOneRaf();
      const result = await disabling;
      assert.equal(result.mode, "dom");
      assert.match(result.reason, /late device failure/);
      assert.equal(result.resources.workers, 0);
      assert.equal(harness.workers[0].terminated, 1);
      assert.equal((await harness.controller.enable()).mode, "gpu", "GPU turns on again");
    } finally {
      console.error = logged;
      const disposing = harness.controller.dispose();
      await new Promise(resolve => setTimeout(resolve, 10));
      harness.flushOneRaf(); harness.flushOneRaf();
      await disposing;
      harness.cleanup();
    }
  });
});

test("stop() recovers and restores DOM when worker faults before/during stop or postMessage throws, while preserving healthy stop-timeout contract", async t => {
  // 1. Worker crashes via onerror while active in GPU mode.
  const crashed = createControllerHarness();
  try {
    await crashed.controller.enable();
    const worker = crashed.workers[0];
    worker.onerror({ message: "Uncaught worker crash", preventDefault() {} });
    await new Promise(resolve => setTimeout(resolve, 20));
    const state = crashed.controller.state();
    assert.equal(state.mode, "dom");
    assert.equal(state.resources.workers, 0);
    assert.equal(state.resources.canvases, 0);
    assert.equal(state.resources.requests, 0);
    assert.equal(crashed.controller.container.parentElement, crashed.ordinaryHost);
    assert.equal(worker.terminated, 1);
    assert.equal(worker.posted.filter(entry => entry.data.type === "stop").length, 0, "must not send stop to a faulted worker");
  } finally {
    await crashed.controller.dispose();
    crashed.cleanup();
  }

  // 2. Worker faults via onerror while stop() is awaiting ACK.
  let holdStopWorker;
  const midStopCrash = createControllerHarness({
    onWorkerPostMessage(worker, data) {
      if (data.type === "stop") { holdStopWorker = worker; return true; }
      return false;
    },
  });
  try {
    await midStopCrash.controller.enable();
    const disabling = midStopCrash.controller.disable();
    await new Promise(resolve => setTimeout(resolve, 10));
    assert.ok(holdStopWorker);
    holdStopWorker.onerror({ message: "Worker died during stop", preventDefault() {} });
    const result = await disabling;
    assert.equal(result.mode, "dom");
    assert.equal(result.resources.workers, 0);
    assert.equal(midStopCrash.controller.container.parentElement, midStopCrash.ordinaryHost);
    assert.equal(holdStopWorker.terminated, 1);
  } finally {
    await midStopCrash.controller.dispose();
    midStopCrash.cleanup();
  }

  // 3. Dead worker throws synchronously when posting stop.
  const throwingStop = createControllerHarness({
    onWorkerPostMessage(_worker, data) {
      if (data.type === "stop") throw new Error("Worker port closed");
      return false;
    },
  });
  try {
    await throwingStop.controller.enable();
    const result = await throwingStop.controller.disable();
    assert.equal(result.mode, "dom");
    assert.equal(result.resources.workers, 0);
    assert.equal(throwingStop.controller.container.parentElement, throwingStop.ordinaryHost);
    assert.equal(throwingStop.workers[0].terminated, 1);
  } finally {
    await throwingStop.controller.dispose();
    throwingStop.cleanup();
  }

  // 3b. dispose() after worker.onmessageerror keeps the detached container out of ordinaryHost.
  const disposedFault = createControllerHarness();
  try {
    await disposedFault.controller.enable();
    const worker = disposedFault.workers[0];
    worker.onmessageerror();
    await disposedFault.controller.dispose();
    assert.equal(disposedFault.controller.state().mode, "disposed");
    assert.equal(disposedFault.controller.container.parentElement, null);
    assert.equal(worker.terminated, 1);
  } finally {
    disposedFault.cleanup();
  }

  // 4. Healthy slow worker still preserves ACK-before-restore (`cleanup pending`) on timeout, and
  // completes cleanly after a late `stopped` reply arrives.
  let pendingStop = null;
  const slowHealthy = createControllerHarness({
    onWorkerPostMessage(worker, data) {
      if (data.type === "stop") { pendingStop = { worker, id: data.id }; return true; }
      return false;
    },
  });
  try {
    await slowHealthy.controller.enable();
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const firstDisable = slowHealthy.controller.disable();
    // Flush microtasks until `stop` has been posted and its 10s timer is armed.
    for (let i = 0; i < 6 && !pendingStop; i++) await Promise.resolve();
    assert.ok(pendingStop);
    t.mock.timers.tick(10_000);
    await assert.rejects(firstDisable, /stop reply timed out/);
    const mid = slowHealthy.controller.state();
    assert.equal(mid.mode, "restoring");
    assert.match(mid.reason, /cleanup pending/);
    assert.equal(mid.resources.workers, 1);
    assert.equal(slowHealthy.workers[0].terminated, 0);
    assert.notEqual(slowHealthy.controller.container.parentElement, slowHealthy.ordinaryHost);

    // Late `stopped` reply clears workerReady so the retry finishes without another stop hang.
    pendingStop.worker.onmessage({ data: { id: pendingStop.id, type: "stopped", stats: { frames: 1, uploads: 1, textureBytes: 0, resources: { engines: 0, effects: 0, renderers: 0, textures: 0, snapshots: 0, scheduledFrames: 0 } } } });
    t.mock.timers.reset();
    const retry = await slowHealthy.controller.disable();
    assert.equal(retry.mode, "dom");
    assert.equal(retry.resources.workers, 0);
    assert.equal(slowHealthy.controller.container.parentElement, slowHealthy.ordinaryHost);
  } finally {
    t.mock.timers.reset();
    await slowHealthy.controller.dispose();
    slowHealthy.cleanup();
  }
});

test("admission probe closes untransferred snapshots on failure and skips capture when extent fails", async () => {
  // 1. getElementImageDefaultSize throws before captureElementImage is called.
  const extentFail = createControllerHarness({
    onGetElementImageDefaultSize() { throw new Error("Simulated extent error"); },
  });
  try {
    const result = await extentFail.controller.enable();
    assert.equal(result.mode, "dom");
    assert.match(result.reason, /Simulated extent error/);
    assert.equal(extentFail.snapshots.length, 0, "probe snapshot must not be captured before extent succeeds");
    assert.equal(result.resources.snapshots, 0);
  } finally {
    await extentFail.controller.dispose();
    extentFail.cleanup();
  }

  // 2. postMessage throws on probe frame: snapshot must be closed and snapshot counter returned to zero.
  const postFail = createControllerHarness({
    onWorkerPostMessage(_worker, data) {
      if (data.type === "frame" && data.probe) throw new Error("Simulated transfer failure");
      return false;
    },
  });
  try {
    const result = await postFail.controller.enable();
    assert.equal(result.mode, "dom");
    assert.match(result.reason, /Simulated transfer failure/);
    assert.equal(postFail.snapshots.length, 1);
    assert.equal(postFail.snapshots[0].closed, 1, "untransferred probe snapshot must be closed");
    assert.equal(result.resources.snapshots, 0);
    assert.equal(result.resources.workers, 0);
    assert.equal(result.resources.canvases, 0);
  } finally {
    await postFail.controller.dispose();
    postFail.cleanup();
  }
});

test("paintRequested latch resets after requestPaint throws, settle fails, or publication suspends", async () => {
  let failNextPaint = false;
  const harness = createControllerHarness({
    onRequestPaint() {
      if (failNextPaint) { failNextPaint = false; throw new Error("Native requestPaint failed"); }
    },
  });
  try {
    await harness.controller.enable();
    const canvas = harness.canvases[0];
    harness.canvasHooks.autoPaint = false;

    // 1. requestPaint() throws inside invalidate(): latch must reset so next invalidate() requests paint.
    const callsBefore = canvas.requestPaintCalls;
    failNextPaint = true;
    assert.throws(() => harness.controller.invalidate(), /Native requestPaint failed/);
    assert.equal(canvas.requestPaintCalls, callsBefore + 1);
    harness.controller.invalidate();
    assert.equal(canvas.requestPaintCalls, callsBefore + 2, "invalidate() must not remain latched after throw");

    // 2. settle() fails inside waitForPaint(): latch must reset so subsequent invalidate() succeeds.
    failNextPaint = true;
    await assert.rejects(harness.controller.settle(), /Native requestPaint failed/);
    const callsAfterSettleFail = canvas.requestPaintCalls;
    harness.controller.invalidate();
    assert.equal(canvas.requestPaintCalls, callsAfterSettleFail + 1, "invalidate() must not remain latched after settle() rejection");

    // 3. Publication suspends (e.g. via worker fault) while paintRequested is true: settle() returns without hanging.
    harness.workers[0].onerror({ message: "Fault while paint pending", preventDefault() {} });
    await harness.controller.settle();
    await new Promise(resolve => setTimeout(resolve, 20));
    assert.equal(harness.controller.state().mode, "dom");
  } finally {
    await harness.controller.dispose();
    harness.cleanup();
  }
});

test("worker-thread closes snapshots and replies with error/stopped when waitForGpuIdle rejects", async () => {
  const program = workerCompositorProgram(1);
  class FakeGPUCanvasContext {
    constructor(device) { this._device = device; }
    getConfiguration() { return { device: this._device }; }
  }
  const savedCtx = Object.getOwnPropertyDescriptor(globalThis, "GPUCanvasContext");
  Object.defineProperty(globalThis, "GPUCanvasContext", { value: FakeGPUCanvasContext, configurable: true, writable: true });
  const makeCanvas = () => {
    const device = new EventTarget();
    device.limits = { maxTextureDimension2D: 4096 };
    device.lost = new Promise(() => {});
    device.queue = { drawElementImageToTexture() {} };
    device.destroy = () => {};
    const context = new FakeGPUCanvasContext(device);
    return { getContext() { return context; } };
  };
  const setupWorker = () => {
    liteControls.reset();
    const replies = [];
    const scope = { onmessage: null, postMessage(message) { replies.push(message); } };
    startWorkerCompositor(scope);
    const send = async data => {
      const before = replies.length;
      scope.onmessage({ data });
      for (let i = 0; i < 40 && replies.length === before; i++) await new Promise(resolve => setTimeout(resolve, 1));
      return replies[replies.length - 1];
    };
    return { replies, send };
  };

  try {
    // 1. Post-draw waitForGpuIdle() rejects in frame finally: snapshots still close and caller gets error reply for frame id.
    {
      const { send } = setupWorker();
      const ready = await send({ type: "init", id: 1, canvas: makeCanvas(), program });
      assert.equal(ready.type, "ready");
      liteControls.waitForGpuIdle = async () => { throw new Error("GPU queue fence lost"); };
      const snapshot = { width: 8, height: 8, closed: 0, close() { this.closed++; } };
      const uniforms = new Float32Array(4 + LAYER_BLOCK_FLOATS); uniforms[0] = 1;
      const reply = await send({ type: "frame", id: 2, width: 64, height: 64, uniforms, images: [{ slot: 0, width: 8, height: 8, image: snapshot }] });
      assert.equal(reply.id, 2);
      assert.equal(reply.type, "error");
      assert.match(reply.error, /GPU queue fence lost/);
      assert.equal(snapshot.closed, 1, "snapshot must be closed when waitForGpuIdle rejects");
      assert.equal(reply.stats.resources.snapshots, 0);
      assert.equal(reply.stats.resources.scheduledFrames, 0);
    }

    // 2. Texture-resize waitForGpuIdle() rejects before upload: snapshot still closes and serial queue remains responsive.
    {
      const { send } = setupWorker();
      await send({ type: "init", id: 1, canvas: makeCanvas(), program });
      const uniforms = new Float32Array(4 + LAYER_BLOCK_FLOATS); uniforms[0] = 1;
      const first = { width: 8, height: 8, closed: 0, close() { this.closed++; } };
      assert.equal((await send({ type: "frame", id: 2, width: 64, height: 64, uniforms, images: [{ slot: 0, width: 8, height: 8, image: first }] })).type, "frame");
      assert.equal(first.closed, 1);

      liteControls.waitForGpuIdle = async () => { throw new Error("Resize fence rejected"); };
      const second = { width: 16, height: 16, closed: 0, close() { this.closed++; } };
      const failed = await send({ type: "frame", id: 3, width: 64, height: 64, uniforms, images: [{ slot: 0, width: 16, height: 16, image: second }] });
      assert.equal(failed.id, 3);
      assert.equal(failed.type, "error");
      assert.match(failed.error, /Resize fence rejected/);
      assert.equal(second.closed, 1);
      assert.equal(failed.stats.resources.snapshots, 0);

      // 3. stop() when waitForGpuIdle() rejects: still disposes GPU resources and replies `stopped`.
      const stopped = await send({ type: "stop", id: 4 });
      assert.equal(stopped.id, 4);
      assert.equal(stopped.type, "stopped");
      assert.deepEqual(stopped.stats.resources, { engines: 0, effects: 0, renderers: 0, textures: 0, snapshots: 0, scheduledFrames: 0 });
      assert.equal(liteControls.disposed.engines, 1);
      assert.equal(liteControls.disposed.effects, 1);
      assert.equal(liteControls.disposed.renderers, 1);
      assert.ok(liteControls.disposed.textures >= 1);
    }
  } finally {
    if (savedCtx) Object.defineProperty(globalThis, "GPUCanvasContext", savedCtx);
    else delete globalThis.GPUCanvasContext;
  }
});

test("WorkerSampleRing preserves chronological order, wrap-around and incremental drain deltas", () => {
  const ring = new WorkerSampleRing(4);
  assert.deepEqual(ring.toArray(), []);
  assert.deepEqual(ring.drainDelta(), []);

  ring.push(10);
  ring.push(20);
  assert.equal(ring.length, 2);
  assert.deepEqual(ring.drainDelta(), [10, 20]);
  assert.deepEqual(ring.drainDelta(), []);

  ring.pushAll([30, 40, 50]);
  assert.equal(ring.length, 4);
  assert.deepEqual(ring.toArray(), [20, 30, 40, 50]);
  assert.deepEqual(ring.drainDelta(), [30, 40, 50]);
  assert.deepEqual(ring.drainDelta(), []);

  // Wrapping across buffer boundary and overflowing beyond capacity.
  ring.pushAll([60, 70, 80, 90, 100, 110]);
  assert.deepEqual(ring.toArray(), [80, 90, 100, 110]);
  assert.deepEqual(ring.drainDelta(), [80, 90, 100, 110]);

  ring.push(120);
  assert.deepEqual(ring.snapshotAndDrain(), [90, 100, 110, 120]);
  assert.deepEqual(ring.drainDelta(), []);

  ring.replace([1, 2, 3, 4, 5, 6]);
  assert.deepEqual(ring.toArray(), [3, 4, 5, 6]);

  // Verify geometric growth up to the full 20,000-sample worker history limit.
  const large = new WorkerSampleRing();
  for (let i = 0; i < WORKER_STATS_HISTORY_LIMIT + 50; i++) large.push(i);
  assert.equal(large.length, WORKER_STATS_HISTORY_LIMIT);
  const full = large.toArray();
  assert.equal(full.length, WORKER_STATS_HISTORY_LIMIT);
  assert.equal(full[0], 50);
  assert.equal(full.at(-1), WORKER_STATS_HISTORY_LIMIT + 49);
});

test("worker-thread sends incremental deltas on frame ACKs and controller maintains full stats parity", async () => {
  const program = workerCompositorProgram(1);
  class FakeGPUCanvasContext {
    constructor(device) { this._device = device; }
    getConfiguration() { return { device: this._device }; }
  }
  const savedCtx = Object.getOwnPropertyDescriptor(globalThis, "GPUCanvasContext");
  Object.defineProperty(globalThis, "GPUCanvasContext", { value: FakeGPUCanvasContext, configurable: true, writable: true });

  const makeCanvas = () => {
    const device = new EventTarget();
    device.limits = { maxTextureDimension2D: 4096 };
    device.lost = new Promise(() => {});
    device.queue = { drawElementImageToTexture() {} };
    device.destroy = () => {};
    const context = new FakeGPUCanvasContext(device);
    return { getContext() { return context; } };
  };

  // Wire a real `startWorkerCompositor` instance directly behind `WorkerCanvasController` to verify wire parity.
  liteControls.reset();
  const frameAcks = [];
  let workerScope = null;
  const harness = createControllerHarness({
    manualRaf: true,
    onWorkerPostMessage(worker, data) {
      if (!workerScope) {
        workerScope = {
          onmessage: null,
          postMessage(message) {
            if (message.type === "frame") frameAcks.push(message);
            queueMicrotask(() => { if (!worker.terminated && worker.onmessage) worker.onmessage({ data: message }); });
          },
        };
        startWorkerCompositor(workerScope);
      }
      const message = data.type === "init" ? { ...data, canvas: makeCanvas() } : data;
      workerScope.onmessage({ data: message });
      return true;
    },
  });

  try {
    const admitted = await harness.controller.enable();
    assert.equal(admitted.mode, "gpu");
    // Admission sent the probe frame + initial layer frame; each frame ACK must be incremental (1 sample each, not growing).
    assert.equal(frameAcks.length, 2);
    for (const ack of frameAcks) {
      assert.equal(ack.statsIncremental, true);
      assert.equal(ack.stats.frameWork.length, 1, "each frame ACK should carry only its delta frameWork sample");
      assert.equal(ack.stats.frameIntervals.length, 0);
    }

    // Drain any post-enable `clock` message (`clock` draws 1 frame), then publish 5 steady-state frames.
    await new Promise(resolve => setTimeout(resolve, 0));
    const canvas = harness.canvases[0];
    for (let i = 0; i < 5; i++) {
      harness.controller.invalidate();
      await harness.controller.settle();
    }
    assert.equal(frameAcks.length, 7);
    assert.equal(frameAcks.at(-1).statsIncremental, true);
    assert.equal(frameAcks.at(-1).stats.frameWork.length, 1, "steady-state ACK must not resend full history");
    assert.equal(frameAcks.at(-1).stats.frameIntervals.length, 0);

    // Flush 3 worker decorative animation rAF ticks, then query `statistics()` (incremental) and check parity.
    harness.flushOneRaf(16);
    harness.flushOneRaf(32);
    harness.flushOneRaf(48);

    const fromStatistics = await harness.controller.statistics();
    const fromState = harness.controller.state();
    assert.equal(fromState.worker.frames, fromStatistics.worker.frames);
    assert.equal(fromState.worker.frameWork.length, fromState.worker.frames);
    assert.deepEqual(fromState.worker.frameIntervals, [16, 16]);
    assert.deepEqual(fromStatistics.worker.frameWork, fromState.worker.frameWork);
    assert.deepEqual(fromStatistics.worker.frameIntervals, fromState.worker.frameIntervals);

    // Mutating a returned `state().worker` snapshot must not corrupt controller's internal ring buffer.
    const expectedWorkCount = fromState.worker.frameWork.length;
    fromState.worker.frameWork.push(9999);
    fromState.worker.resources.engines = 99;
    const fresh = harness.controller.state();
    assert.equal(fresh.worker.frameWork.length, expectedWorkCount);
    assert.equal(fresh.worker.resources.engines, 1);

    // Non-incremental `{ type: "stats" }` sent directly to the worker still returns the complete retained history.
    const directReplies = [];
    const savedPost = workerScope.postMessage;
    workerScope.postMessage = msg => { directReplies.push(msg); };
    workerScope.onmessage({ data: { type: "stats", id: 999 } });
    for (let i = 0; i < 40 && directReplies.length === 0; i++) await new Promise(resolve => setTimeout(resolve, 1));
    workerScope.postMessage = savedPost;
    assert.equal(directReplies[0].statsIncremental, undefined);
    assert.deepEqual(directReplies[0].stats.frameWork, fresh.worker.frameWork);
    assert.deepEqual(directReplies[0].stats.frameIntervals, fresh.worker.frameIntervals);
    assert.ok(canvas.captureCalls >= 7);
  } finally {
    const disposing = harness.controller.dispose();
    // stop() waits 2 rAFs when visible; flush manual rAF ticks so dispose() completes cleanly.
    for (let i = 0; i < 6; i++) {
      await new Promise(resolve => setTimeout(resolve, 0));
      harness.flushOneRaf(64 + i * 16);
    }
    await disposing;
    harness.cleanup();
    if (savedCtx) Object.defineProperty(globalThis, "GPUCanvasContext", savedCtx);
    else delete globalThis.GPUCanvasContext;
  }
});

test("deferred mailbox capture avoids capturing superseded paints while a worker frame is in flight", async () => {
  let holdFrames = false;
  const held = [];
  const harness = createControllerHarness({
    onWorkerPostMessage(worker, data) {
      if (holdFrames && data.type === "frame" && !data.probe) {
        held.push({ worker, id: data.id });
        return true;
      }
      return false;
    },
  });

  try {
    await harness.controller.enable();
    const canvas = harness.canvases[0];
    harness.canvasHooks.autoPaint = false;
    holdFrames = true;

    const capturesBaseline = harness.controller.state().captures;
    const transfersBaseline = harness.controller.state().transfers;

    // 1. Trigger Paint 1 -> captures once and holds Frame 1 in flight.
    canvas.dispatchEvent(new Event("paint"));
    assert.equal(held.length, 1);
    assert.equal(harness.controller.state().captures, capturesBaseline + 1);
    assert.equal(harness.controller.state().transfers, transfersBaseline + 1);
    assert.equal(harness.controller.state().inflightBatches, 1);
    assert.equal(harness.controller.state().queuedBatches, 0);
    assert.equal(harness.controller.state().resources.snapshots, 0);

    // 2. Five more paint events arrive while Frame 1 is still in flight -> zero extra captures or dropped snapshots!
    for (let i = 0; i < 5; i++) canvas.dispatchEvent(new Event("paint"));
    assert.equal(held.length, 1);
    assert.equal(harness.controller.state().captures, capturesBaseline + 1, "superseded paints must not call captureElementImage");
    assert.equal(harness.controller.state().droppedSnapshots, 0, "no snapshots should be allocated and dropped");
    assert.equal(harness.controller.state().resources.snapshots, 0, "no live un-transferred snapshots should sit idle");
    assert.equal(harness.controller.state().queuedBatches, 1);
    assert.equal(harness.controller.state().inflightBatches, 1);

    // 3. Complete Frame 1 -> pump() immediately captures ONCE for the deferred update and sends Frame 2.
    const stats = { frames: 2, uploads: 2, textureBytes: 256, frameIntervals: [], frameWork: [], resources: { engines: 1, effects: 1, renderers: 1, textures: 1, snapshots: 0, scheduledFrames: 0 } };
    const first = held.shift();
    first.worker.onmessage({ data: { id: first.id, type: "frame", stats } });
    await Promise.resolve();
    await Promise.resolve();
    assert.equal(held.length, 1, "deferred update should be captured and sent once slot opens");
    assert.equal(harness.controller.state().captures, capturesBaseline + 2);
    assert.equal(harness.controller.state().transfers, transfersBaseline + 2);
    assert.equal(harness.controller.state().droppedSnapshots, 0);
    assert.equal(harness.controller.state().queuedBatches, 0);
    assert.equal(harness.controller.state().inflightBatches, 1);

    // 4. While Frame 2 is in flight, a paint arrives AND then a newer invalidate() requests another paint.
    // When Frame 2 completes, pump() must wait for that requested paint instead of capturing twice.
    canvas.dispatchEvent(new Event("paint"));
    harness.controller.invalidate();
    const second = held.shift();
    second.worker.onmessage({ data: { id: second.id, type: "frame", stats } });
    await Promise.resolve();
    await Promise.resolve();
    assert.equal(held.length, 0, "must wait for already-requested paint rather than capturing stale DOM");
    assert.equal(harness.controller.state().captures, capturesBaseline + 2);

    // Delivering the requested paint captures once and settle() completes after Frame 3 ACKs.
    const settling = harness.controller.settle();
    canvas.dispatchEvent(new Event("paint"));
    assert.equal(held.length, 1);
    assert.equal(harness.controller.state().captures, capturesBaseline + 3);
    const third = held.shift();
    third.worker.onmessage({ data: { id: third.id, type: "frame", stats } });
    await settling;
    assert.equal(harness.controller.state().inflightBatches, 0);
    assert.equal(harness.controller.state().queuedBatches, 0);

    // 5. disable() while a deferred publish is pending cancels it without capturing after shutdown.
    canvas.dispatchEvent(new Event("paint"));
    canvas.dispatchEvent(new Event("paint"));
    assert.equal(harness.controller.state().queuedBatches, 1);
    const capturesBeforeDisable = harness.controller.state().captures;
    const disabling = harness.controller.disable();
    const fourth = held.shift();
    fourth.worker.onmessage({ data: { id: fourth.id, type: "frame", stats } });
    const disabled = await disabling;
    assert.equal(disabled.mode, "dom");
    assert.equal(disabled.captures, capturesBeforeDisable, "deferred publish must not capture during teardown");
    assert.equal(disabled.queuedBatches, 0);
  } finally {
    await harness.controller.dispose();
    harness.cleanup();
  }
});

test("worker-thread batches multi-layer texture resizes behind a single waitForGpuIdle() and cleans up on mid-batch failure", async () => {
  const program = workerCompositorProgram(4);
  class FakeGPUCanvasContext {
    constructor(device) { this._device = device; }
    getConfiguration() { return { device: this._device }; }
  }
  const savedCtx = Object.getOwnPropertyDescriptor(globalThis, "GPUCanvasContext");
  Object.defineProperty(globalThis, "GPUCanvasContext", { value: FakeGPUCanvasContext, configurable: true, writable: true });

  const makeCanvas = log => {
    const device = new EventTarget();
    device.limits = { maxTextureDimension2D: 4096 };
    device.lost = new Promise(() => {});
    device.queue = { drawElementImageToTexture() { log.push("upload"); } };
    device.destroy = () => {};
    const context = new FakeGPUCanvasContext(device);
    return { getContext() { return context; } };
  };

  try {
    // 1. Resizing all 4 layers in one frame uses exactly ONE pre-upload waitForGpuIdle() and uploads after all replacements.
    {
      liteControls.reset();
      const log = [];
      liteControls.waitForGpuIdle = async () => { log.push("waitForGpuIdle"); };
      liteControls.onCreateDynamicTexture = (w, h) => { log.push(`create:${w}x${h}`); };
      liteControls.onSetEffectTexture = name => { log.push(`bind:${name}`); };
      liteControls.onReleaseTexture = () => { log.push("release"); };
      liteControls.onRenderFrame = () => { log.push("render"); };

      const replies = [];
      const scope = { onmessage: null, postMessage(message) { replies.push(message); } };
      startWorkerCompositor(scope);
      const send = async data => {
        const before = replies.length;
        scope.onmessage({ data });
        for (let i = 0; i < 40 && replies.length === before; i++) await new Promise(resolve => setTimeout(resolve, 1));
        return replies[replies.length - 1];
      };

      await send({ type: "init", id: 1, canvas: makeCanvas(log), program });
      log.length = 0;

      const uniforms = new Float32Array(4 + 4 * LAYER_BLOCK_FLOATS); uniforms[0] = 1;
      const sizes = [[10, 20], [30, 40], [50, 60], [70, 80]];
      const snaps = sizes.map(([width, height], slot) => ({
        slot, width, height, image: { width, height, closed: 0, close() { this.closed++; } },
      }));
      const reply = await send({ type: "frame", id: 2, width: 128, height: 128, uniforms, images: snaps });
      assert.equal(reply.type, "frame");
      assert.equal(reply.stats.uploads, 4);
      assert.equal(reply.stats.textureBytes, (10 * 20 + 30 * 40 + 50 * 60 + 70 * 80) * 4);
      for (const entry of snaps) assert.equal(entry.image.closed, 1);

      // Exactly 1 pre-upload fence + 1 post-draw fence (NOT 4 + 1 = 5).
      const fences = log.filter(entry => entry === "waitForGpuIdle");
      assert.equal(fences.length, 2, `expected 1 resize fence + 1 post-draw fence, got log: ${log.join(", ")}`);
      const firstUpload = log.indexOf("upload");
      const lastCreate = log.lastIndexOf("create:70x80");
      assert.ok(lastCreate < firstUpload, "all resized textures must be created before any upload begins");
      assert.ok(log.indexOf("waitForGpuIdle") < log.indexOf("create:10x20"), "single resize fence must precede replacements");
      assert.ok(log.lastIndexOf("waitForGpuIdle") > log.indexOf("render"), "second fence must follow draw before closing snapshots");

      // 2. Steady-state same-size frame runs ZERO pre-upload fences (only the 1 post-draw fence).
      log.length = 0;
      const snaps2 = sizes.map(([width, height], slot) => ({
        slot, width, height, image: { width, height, closed: 0, close() { this.closed++; } },
      }));
      const reply2 = await send({ type: "frame", id: 3, width: 128, height: 128, uniforms, images: snaps2 });
      assert.equal(reply2.type, "frame");
      assert.deepEqual(log.filter(entry => entry === "waitForGpuIdle"), ["waitForGpuIdle"]);

      // 3. Mid-batch setEffectTexture failure on slot 2 releases the failed replacement, keeps textureBytes accurate, and closes all snapshots.
      log.length = 0;
      const disposedBefore = liteControls.disposed.textures;
      liteControls.onSetEffectTexture = name => {
        if (name === "layer2") throw new Error("Simulated bind failure on slot 2");
      };
      const newSizes = [[12, 12], [14, 14], [16, 16], [18, 18]];
      const snaps3 = newSizes.map(([width, height], slot) => ({
        slot, width, height, image: { width, height, closed: 0, close() { this.closed++; } },
      }));
      const failed = await send({ type: "frame", id: 4, width: 128, height: 128, uniforms, images: snaps3 });
      assert.equal(failed.type, "error");
      assert.match(failed.error, /Simulated bind failure on slot 2/);
      for (const entry of snaps3) assert.equal(entry.image.closed, 1, "all snapshots must close on mid-batch resize failure");
      assert.equal(failed.stats.resources.snapshots, 0);
      // Slots 0 & 1 swapped (2 old textures released), slot 2 released its failed replacement (1 texture released) => 3 releases total.
      assert.equal(liteControls.disposed.textures - disposedBefore, 3);
      // Slots 0 & 1 have new sizes (12x12, 14x14); slots 2 & 3 retained previous sizes (50x60, 70x80).
      assert.equal(failed.stats.textureBytes, (12 * 12 + 14 * 14 + 50 * 60 + 70 * 80) * 4);
    }
  } finally {
    if (savedCtx) Object.defineProperty(globalThis, "GPUCanvasContext", savedCtx);
    else delete globalThis.GPUCanvasContext;
  }
});
