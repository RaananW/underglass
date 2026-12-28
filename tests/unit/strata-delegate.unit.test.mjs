/**
 * The document delegates (`packages/ui/src/dom/delegate.ts`): every `attachStrata*` adds its listeners with the first attach for a
 * document and removes them, with the options they were added with, when the last disposer for it has run. Checked on the helper
 * itself and on real delegates over a fake document that records `addEventListener` and `removeEventListener`.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";
import { createSSRApp, defineComponent, h } from "vue";
import { renderToString } from "vue/server-renderer";
import { acquireStrataDelegate, combineStrataDisposers } from "../../packages/ui/src/dom/delegate.ts";
import { attachStrata } from "../../packages/ui/src/dom/behaviour.ts";
import { attachStrataFaders } from "../../packages/ui/src/dom/fader.ts";
import { attachStrataJogWheels, flingStrataJogWheel } from "../../packages/ui/src/dom/jog-wheel.ts";
import { attachStrataKeypads } from "../../packages/ui/src/dom/keypad.ts";
import { attachStrataMeters, syncStrataMeter } from "../../packages/ui/src/dom/meter.ts";
import { attachStrataPads } from "../../packages/ui/src/dom/pad.ts";
import { attachStrataSelectDisplays } from "../../packages/ui/src/dom/select-display.ts";
import { attachStrataTooltips } from "../../packages/ui/src/dom/tooltip.ts";
import { attachStrataFeedback, listenForStrataFeedback } from "../../packages/ui/src/dom/feedback.ts";
import { attachStrataGpu } from "../../packages/ui/src/gpu/index.ts";
import { useStrataGpu as useVueStrataGpu } from "../../packages/ui/src/vue/gpu.ts";

/** A document that records its listeners: `live()` lists the ones now registered, as `type` or `type:capture:passive`. */
function fakeDocument(view) {
  const registered = [];
  const captured = options => (typeof options === "boolean" ? options : !!options?.capture);
  return {
    added: 0, removed: 0, defaultView: view ?? null, querySelectorAll: () => [],
    addEventListener(type, listener, options) { this.added++; registered.push({ type, listener, options }); },
    removeEventListener(type, listener, options) {
      const at = registered.findIndex(entry => entry.type === type && entry.listener === listener && captured(entry.options) === captured(options));
      if (at >= 0) { registered.splice(at, 1); this.removed++; }
    },
    live: () => registered.map(({ type, options }) => (typeof options === "object" ? `${type}:${options.capture ? "capture" : ""}:${options.passive === false ? "blocking" : options.passive ? "passive" : ""}` : options ? `${type}:capture` : type)),
    liveCount: () => registered.length,
  };
}

test("the first attach installs, a later attach only takes a reference, the last dispose removes", () => {
  const doc = fakeDocument();
  let installs = 0;
  const install = (target, scope) => { installs++; scope.listen(target, "click", () => undefined); scope.listen(target, "wheel", () => undefined, { passive: false }); };
  const first = acquireStrataDelegate(doc, install), second = acquireStrataDelegate(doc, install);
  assert.equal(installs, 1);
  assert.equal(doc.added, 2);
  first();
  assert.equal(doc.liveCount(), 2, "one reference is still held");
  second();
  assert.equal(doc.liveCount(), 0);
  assert.equal(doc.removed, 2);
});

test("a disposer called twice releases one reference, not two", () => {
  const doc = fakeDocument();
  const install = (target, scope) => scope.listen(target, "click", () => undefined);
  const first = acquireStrataDelegate(doc, install), second = acquireStrataDelegate(doc, install);
  first(); first(); first();
  assert.equal(doc.liveCount(), 1, "the second holder is still attached");
  second(); second();
  assert.equal(doc.liveCount(), 0);
});

test("attaching again after a full release installs again, with fresh state", () => {
  const doc = fakeDocument();
  const seen = [];
  const install = (target, scope) => { const state = { n: seen.length }; seen.push(state); scope.listen(target, "click", () => state.n); };
  acquireStrataDelegate(doc, install)();
  assert.equal(doc.liveCount(), 0);
  const again = acquireStrataDelegate(doc, install);
  assert.equal(seen.length, 2);
  assert.equal(doc.liveCount(), 1);
  again();
  assert.equal(doc.liveCount(), 0);
});

test("two documents are independent, and so are two delegates on one document", () => {
  const one = fakeDocument(), other = fakeDocument();
  const a = (target, scope) => scope.listen(target, "click", () => undefined);
  const b = (target, scope) => scope.listen(target, "keydown", () => undefined);
  const releaseOne = acquireStrataDelegate(one, a), releaseOther = acquireStrataDelegate(other, a), releaseB = acquireStrataDelegate(one, b);
  assert.deepEqual([one.liveCount(), other.liveCount()], [2, 1]);
  releaseOne();
  assert.deepEqual([one.live(), other.live()], [["keydown"], ["click"]], "the other document and the other delegate keep theirs");
  releaseOther(); releaseB();
  assert.deepEqual([one.liveCount(), other.liveCount()], [0, 0]);
});

test("a release runs the cleanups, newest first, after the listeners are gone, and one failing cleanup does not stop the rest", () => {
  const doc = fakeDocument();
  const order = [];
  const release = acquireStrataDelegate(doc, (target, scope) => {
    scope.listen(target, "click", () => undefined);
    scope.onRelease(() => order.push(`first (listeners left: ${doc.liveCount()})`));
    scope.onRelease(() => { order.push("second"); throw new Error("boom"); });
  });
  assert.throws(() => release(), /boom/);
  assert.deepEqual(order, ["second", "first (listeners left: 0)"]);
  assert.equal(doc.liveCount(), 0);
  release();
  assert.equal(order.length, 2, "a disposer that has run does nothing more");
});

test("an install that throws leaves nothing attached and can be tried again", () => {
  const doc = fakeDocument();
  let fail = true;
  const install = (target, scope) => { scope.listen(target, "click", () => undefined); if (fail) throw new Error("no"); };
  assert.throws(() => acquireStrataDelegate(doc, install), /no/);
  assert.equal(doc.liveCount(), 0);
  fail = false;
  const release = acquireStrataDelegate(doc, install);
  assert.equal(doc.liveCount(), 1);
  release();
});

test("combined disposers each run their own", () => {
  const calls = [];
  combineStrataDisposers(() => calls.push("a"), () => calls.push("b"))();
  assert.deepEqual(calls, ["a", "b"]);
});

test("attachStrataFaders keeps its listeners and options, and the blocking wheel listener goes with the last disposer", () => {
  const doc = fakeDocument();
  const first = attachStrataFaders(doc), second = attachStrataFaders(doc);
  assert.ok(doc.live().includes("wheel::blocking"), "the wheel listener is not passive");
  assert.ok(doc.live().includes("input:capture"), "the input listener is in the capture phase");
  const count = doc.liveCount();
  assert.equal(doc.added, count, "attached once");
  first();
  assert.equal(doc.liveCount(), count);
  second();
  assert.equal(doc.liveCount(), 0, "nothing is left, the feedback gesture listeners included");
  attachStrataFaders(doc)();
  assert.equal(doc.liveCount(), 0);
});

test("the combined delegates (pads, keypads, select displays) give back every reference they took", () => {
  for (const attach of [attachStrataPads, attachStrataKeypads, attachStrataSelectDisplays]) {
    const doc = fakeDocument();
    const a = attach(doc), b = attach(doc);
    assert.ok(doc.liveCount() > 0);
    a();
    assert.ok(doc.liveCount() > 0);
    b();
    assert.equal(doc.liveCount(), 0, attach.name);
  }
});

test("the page's window listeners (scroll, resize) are removed too", () => {
  const view = fakeDocument();
  const doc = fakeDocument(view);
  const release = attachStrataTooltips(doc);
  assert.deepEqual(view.live().sort(), ["resize", "scroll:capture:passive"]);
  release();
  assert.equal(view.liveCount() + doc.liveCount(), 0);
});

test("feedback: the handle's detach gives back its reference once, and the delegates' hold is separate", () => {
  const doc = fakeDocument();
  const handle = attachStrataFeedback({ sound: true }, doc);
  const release = listenForStrataFeedback(doc);
  // A press or a key starts a gesture, and a held pointer's moves and release keep it: each listened for once, and never blocking.
  const gestures = ["keydown", "pointercancel", "pointerdown", "pointermove", "pointerup"].map(type => `${type}:capture:passive`);
  assert.deepEqual(doc.live().sort(), gestures, "the gesture listeners, once");
  handle.detach(); handle.detach();
  assert.deepEqual(doc.live().sort(), gestures, "the delegate's reference holds them");
  release();
  assert.equal(doc.liveCount(), 0);
});

/** Runs `fn` with temporary `globalThis` overrides, restoring every property afterwards. */
async function withGlobals(overrides, fn) {
  const saved = new Map();
  for (const [key, value] of Object.entries(overrides)) {
    saved.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  }
  try { return await fn(); } finally {
    for (const [key, descriptor] of saved) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  }
}

test("Vue useStrataGpu does not attach during SSR", async () => {
  let touched = 0;
  const controller = {
    get container() { touched++; throw new Error("SSR must not read container"); },
    enroll() { touched++; return () => undefined; },
    setMaterial() { touched++; return { update() {}, cancel() {} }; },
    transition() { touched++; return { finished: Promise.resolve({ status: "done", reason: "complete" }), cancel() {} }; },
    state() { touched++; return { mode: "gpu" }; },
  };
  const app = createSSRApp(defineComponent({
    setup() {
      useVueStrataGpu(controller, { level: "objects" });
      return () => h("div", "ok");
    },
  }));
  const html = await renderToString(app);
  await new Promise(resolve => queueMicrotask(resolve));
  assert.equal(html, "<div>ok</div>");
  assert.equal(touched, 0);
});

test("React useStrataGpu forwards every StrataGpuOptions field", async () => {
  const calls = [];
  const effects = [];
  const layouts = [];
  const refs = [];
  let cursor = 0;
  const hooks = registerHooks({
    resolve(specifier, context, next) {
      if (specifier === "react" && context.parentURL?.includes("/packages/ui/src/react/Gpu.tsx")) {
        return { url: "mock:react-hooks", shortCircuit: true };
      }
      if (specifier === "../gpu/index.ts" && context.parentURL?.includes("/packages/ui/src/react/Gpu.tsx")) {
        return { url: "mock:strata-gpu", shortCircuit: true };
      }
      return next(specifier, context);
    },
    load(url, context, next) {
      if (url.includes("/packages/ui/src/react/Gpu.tsx")) {
        return { format: "module-typescript", shortCircuit: true, source: readFileSync(fileURLToPath(url.split("?")[0]), "utf8") };
      }
      if (url === "mock:react-hooks") {
        return {
          format: "module", shortCircuit: true,
          source: `export const useRef = v => globalThis.__strataReactMock.useRef(v);
            export const useEffect = fn => globalThis.__strataReactMock.useEffect(fn);
            export const useLayoutEffect = fn => globalThis.__strataReactMock.useLayoutEffect(fn);`,
        };
      }
      if (url === "mock:strata-gpu") {
        return {
          format: "module", shortCircuit: true,
          source: `export const attachStrataGpu = (c, o) => globalThis.__strataReactMock.attachStrataGpu(c, o);`,
        };
      }
      return next(url, context);
    },
  });
  let detached = 0;
  await withGlobals({
    __strataReactMock: {
      useRef(initial) { const i = cursor++; return refs[i] ??= { current: initial }; },
      useEffect(fn) { effects.push(fn); },
      useLayoutEffect(fn) { layouts.push(fn); },
      attachStrataGpu(controller, options) { calls.push({ controller, options }); return { detach() { detached++; } }; },
    },
  }, async () => {
    try {
      const { useStrataGpu } = await import("../../packages/ui/src/react/Gpu.tsx?test-forward");
      const adjusted = [];
      const controller = { id: "ctrl" };
      const parts = { knob: { cap: "cap.glb" } };
      const options = {
        panels: ".custom-panel",
        poll: 250,
        level: "scene",
        adjust: { enabled: true, frameBudgetMs: 20, stepDownAfterFrames: 30, stepUpAfterFrames: 60, window: 40 },
        parts,
        onAdjust: event => adjusted.push(event),
        backdrop: { pool: 0.7, vignette: 0.2, tint: "#112233", tintStrength: 0.15 },
        environment: "/studio.hdr",
      };
      useStrataGpu(controller, options);
      const cleanupEffect = effects.pop()();
      const cleanupLayout = layouts.pop()();
      await new Promise(resolve => queueMicrotask(resolve));
      assert.equal(calls.length, 1);
      assert.equal(calls[0].controller, controller);
      assert.equal(calls[0].options.panels, ".custom-panel");
      assert.equal(calls[0].options.poll, 250);
      assert.equal(calls[0].options.level, "scene");
      assert.deepEqual(calls[0].options.adjust, options.adjust);
      assert.equal(calls[0].options.parts, parts);
      assert.deepEqual(calls[0].options.backdrop, options.backdrop);
      assert.equal(calls[0].options.environment, "/studio.hdr");
      calls[0].options.onAdjust({ from: "scene", to: "objects", p95: 30, frameBudgetMs: 20 });
      assert.equal(adjusted.length, 1);
      cleanupLayout();
      cleanupEffect();
      assert.equal(detached, 1);
    } finally {
      hooks.deregister();
    }
  });
});

test("jog-wheel and meter delegates cancel active rAF loops on last release", async () => {
  let nextFrame = 1;
  const activeFrames = new Map();
  const fakeStyle = () => ({ getPropertyValue: () => "", setProperty() {}, removeProperty() {} });
  class FakeMutationObserver { observe() {} disconnect() {} }
  class FakeHTMLInputElement {}
  const doc = fakeDocument();
  doc.documentElement = {};
  const jogRoot = {
    ownerDocument: doc, isConnected: true, style: fakeStyle(),
    matches: sel => sel === ".ug-jog-wheel--detented",
    querySelector: () => null,
    dispatchEvent() { return true; },
  };
  const jogInput = Object.assign(new FakeHTMLInputElement(), {
    ownerDocument: doc, isConnected: true, disabled: false, min: "0", max: "100", step: "1", value: "10",
    closest: sel => (sel === ".ug-jog-wheel" ? jogRoot : null),
    getAttribute: () => null, setAttribute() {}, dispatchEvent() { return true; },
  });
  const meterRoot = {
    ownerDocument: doc, isConnected: true, style: fakeStyle(),
    matches: sel => sel === ".ug-meter--peak",
    querySelectorAll: () => [{ setAttribute() {}, getAttribute: () => null }, { setAttribute() {}, getAttribute: () => null }],
  };
  const meterNative = {
    ownerDocument: doc,
    closest: sel => (sel === ".ug-meter" ? meterRoot : null),
    hasAttribute: name => name === "value" || name === "min" || name === "max",
    getAttribute: name => (name === "value" ? meterNative._val : name === "min" ? "0" : name === "max" ? "1" : null),
    setAttribute() {},
    _val: "0.9",
  };
  await withGlobals({
    requestAnimationFrame: cb => { const id = nextFrame++; activeFrames.set(id, cb); return id; },
    cancelAnimationFrame: id => { activeFrames.delete(id); },
    getComputedStyle: () => fakeStyle(),
    matchMedia: () => ({ matches: false }),
    MutationObserver: FakeMutationObserver,
    HTMLInputElement: FakeHTMLInputElement,
  }, () => {
    const releaseJog = attachStrataJogWheels(doc);
    assert.equal(flingStrataJogWheel(jogInput, 180), true);
    assert.equal(activeFrames.size, 1);
    releaseJog();
    assert.equal(activeFrames.size, 0, "jog-wheel coasting rAF cancelled on delegate release");

    const releaseMeter = attachStrataMeters(doc);
    syncStrataMeter(meterNative);
    meterNative._val = "0.1";
    syncStrataMeter(meterNative);
    assert.equal(activeFrames.size, 1, "peak fall scheduled rAF");
    releaseMeter();
    assert.equal(activeFrames.size, 0, "meter peak rAF cancelled on delegate release");
  });
});

test("attachStrata detach synchronously dismisses opened dialogs, restores inert, removes Escape listener, and uses doc.getElementById", async () => {
  class FakeDocument {}
  class FakeHTMLElement {
    constructor(attrs = {}) {
      this._attrs = new Map(Object.entries(attrs));
      this.dataset = {};
      this.hidden = false;
      this.inert = false;
      this.isConnected = true;
      this.children = [];
      this.parentElement = null;
      this.previousElementSibling = null;
      this.style = { getPropertyValue: () => "", setProperty() {}, removeProperty() {} };
    }
    getAttribute(name) { return this._attrs.has(name) ? this._attrs.get(name) : null; }
    hasAttribute(name) { return this._attrs.has(name); }
    setAttribute(name, value) { this._attrs.set(name, String(value)); }
    removeAttribute(name) { this._attrs.delete(name); }
    querySelectorAll() { return []; }
    querySelector() { return null; }
    getAnimations() { return []; }
    contains() { return false; }
    focus() {}
    closest(selector) {
      if (selector === "[data-strata-open]" && this.hasAttribute("data-strata-open")) return this;
      return null;
    }
  }
  class FakeMutationObserver { observe() {} disconnect() {} }
  const doc = Object.assign(new FakeDocument(), fakeDocument());
  const body = new FakeHTMLElement();
  body.ownerDocument = doc;
  const sibling = new FakeHTMLElement();
  sibling.ownerDocument = doc;
  sibling.parentElement = body;
  const panel = new FakeHTMLElement({ id: "dlg-1" });
  panel.ownerDocument = doc;
  panel.hidden = true;
  panel.parentElement = body;
  body.children = [sibling, panel];
  const opener = new FakeHTMLElement({ "data-strata-open": "dlg-1" });
  opener.ownerDocument = doc;
  const rootListeners = [];
  const root = Object.assign(new FakeHTMLElement(), {
    ownerDocument: doc,
    addEventListener(type, fn, capture) { rootListeners.push({ type, fn, capture }); },
    removeEventListener(type, fn, capture) {
      const i = rootListeners.findIndex(e => e.type === type && e.fn === fn && e.capture === capture);
      if (i >= 0) rootListeners.splice(i, 1);
    },
  });
  let docLookup = 0;
  doc.body = body;
  doc.documentElement = body;
  doc.activeElement = opener;
  doc.getElementById = id => { docLookup++; return id === "dlg-1" ? panel : null; };
  await withGlobals({
    Document: FakeDocument,
    HTMLElement: FakeHTMLElement,
    Element: FakeHTMLElement,
    MutationObserver: FakeMutationObserver,
    getComputedStyle: () => ({ getPropertyValue: () => "" }),
    document: { getElementById() { throw new Error("must use doc.getElementById, not global document"); } },
  }, async () => {
    const detach = attachStrata(root);
    const openListener = rootListeners.find(e => e.type === "click" && !e.capture && e.fn.toString().includes("data-strata-open"));
    assert.ok(openListener);
    openListener.fn({ target: opener, defaultPrevented: false });
    await new Promise(resolve => queueMicrotask(resolve));
    assert.equal(docLookup, 1);
    assert.equal(panel.hidden, false);
    assert.equal(sibling.inert, true);
    assert.ok(doc.live().includes("keydown:capture"), "Escape listener installed on doc");

    detach();
    assert.equal(panel.hidden, true, "dialog hidden synchronously on detach");
    assert.equal(sibling.inert, false, "background inert restored synchronously on detach");
    assert.equal(doc.live().includes("keydown:capture"), false, "Escape listener removed on detach");
    assert.equal(rootListeners.length, 0);
  });
});

test("attachStrataGpu validates selector up front, rolls back on sync() throw, and aborts environment fetch on detach", async () => {
  let intervals = 0, mutations = 0, resizes = 0, forcedListeners = 0, fetchedSignal;
  class FakeMutationObserver { observe() { mutations++; } disconnect() { mutations--; } }
  class FakeResizeObserver { observe() { resizes++; } unobserve() {} disconnect() { resizes--; } }
  const rootListeners = [];
  const rootAttrs = new Map();
  const root = {
    children: [],
    matches(selector) { if (selector === "[invalid") throw new SyntaxError("invalid selector"); return false; },
    addEventListener(type, fn, capture) { rootListeners.push({ type, fn, capture }); },
    removeEventListener(type, fn, capture) {
      const i = rootListeners.findIndex(e => e.type === type && e.fn === fn && e.capture === capture);
      if (i >= 0) rootListeners.splice(i, 1);
    },
    setAttribute(k, v) { rootAttrs.set(k, v); },
    removeAttribute(k) { rootAttrs.delete(k); },
    getAttribute(k) { return rootAttrs.get(k) ?? null; },
    getAnimations: () => [],
  };
  let throwState = false;
  const controller = {
    container: root,
    enroll: () => () => undefined,
    setMaterial: () => ({ update() {}, cancel() {} }),
    transition: () => ({ finished: Promise.resolve({ status: "done", reason: "complete" }), cancel() {} }),
    state: () => { if (throwState) throw new Error("sync boom"); return { mode: "dom" }; },
  };
  await withGlobals({
    CSS: undefined,
    MutationObserver: FakeMutationObserver,
    ResizeObserver: FakeResizeObserver,
    matchMedia: () => ({
      matches: false,
      addEventListener() { forcedListeners++; },
      removeEventListener() { forcedListeners--; },
    }),
    setInterval: () => { intervals++; return intervals; },
    clearInterval: () => { intervals--; },
    fetch: (_url, init) => { fetchedSignal = init?.signal; return new Promise(() => {}); },
  }, () => {
    assert.throws(() => attachStrataGpu(controller, { panels: "[invalid", environment: "/env.hdr" }), /invalid selector/);
    assert.equal(rootListeners.length, 0);
    assert.equal(mutations, 0);
    assert.equal(resizes, 0);
    assert.equal(intervals, 0);
    assert.equal(forcedListeners, 0);
    assert.equal(fetchedSignal, undefined, "no fetch started on invalid selector");

    throwState = true;
    assert.throws(() => attachStrataGpu(controller, { environment: "/env.hdr" }), /sync boom/);
    assert.equal(rootListeners.length, 0, "root listeners rolled back");
    assert.equal(mutations, 0, "MutationObserver disconnected on rollback");
    assert.equal(resizes, 0, "ResizeObserver disconnected on rollback");
    assert.equal(intervals, 0, "poll timer cleared on rollback");
    assert.equal(forcedListeners, 0, "forced-colors listener removed on rollback");
    assert.equal(rootAttrs.has("data-strata-stage"), false, "stage attribute removed on rollback");
    assert.equal(fetchedSignal?.aborted, true, "in-flight HDR fetch aborted on rollback");
  });
});

test("attachStrataGpu restores CSS face/dome attributes when initial setMaterial throws", async () => {
  class FakeMutationObserver { observe() {} disconnect() {} }
  class FakeResizeObserver { observe() {} unobserve() {} disconnect() {} }
  class FakeHTMLElement {
    constructor(id, cls = "") {
      this.id = id;
      this._attrs = new Map(cls ? [["class", cls]] : []);
      this.hidden = false;
      this.children = [];
      this.parentElement = null;
      this.offsetWidth = 200;
      this.offsetHeight = 100;
      this.style = { getPropertyValue: () => "", setProperty() {}, removeProperty() {} };
    }
    getAttribute(k) { return this._attrs.has(k) ? this._attrs.get(k) : null; }
    hasAttribute(k) { return this._attrs.has(k); }
    setAttribute(k, v) { this._attrs.set(k, String(v)); }
    removeAttribute(k) { this._attrs.delete(k); }
    toggleAttribute(k, force) {
      const on = force === undefined ? !this._attrs.has(k) : !!force;
      if (on) this._attrs.set(k, ""); else this._attrs.delete(k);
      return on;
    }
    matches(sel) { return sel === ".ug-panel" && this.id === "p1"; }
    checkVisibility() { return !this.hidden; }
    getBoundingClientRect() { return { left: 0, top: 0, right: 200, bottom: 100, width: 200, height: 100 }; }
    querySelectorAll() { return []; }
    querySelector() { return null; }
    closest() { return null; }
    getAnimations() { return []; }
    addEventListener() {}
    removeEventListener() {}
  }
  const root = new FakeHTMLElement("root");
  const panel = new FakeHTMLElement("p1", "ug-panel");
  panel.parentElement = root;
  root.children = [panel];
  let failMaterial = true;
  const controller = {
    container: root,
    enroll: () => () => undefined,
    setMaterial: () => {
      if (failMaterial) throw new Error("between states");
      return { update() {}, cancel() {} };
    },
    transition: () => ({ finished: Promise.resolve({ status: "done", reason: "complete" }), cancel() {} }),
    state: () => ({ mode: "gpu" }),
  };
  await withGlobals({
    CSS: undefined,
    HTMLElement: FakeHTMLElement,
    Element: FakeHTMLElement,
    Node: FakeHTMLElement,
    MutationObserver: FakeMutationObserver,
    ResizeObserver: FakeResizeObserver,
    getComputedStyle: () => ({ getPropertyValue: () => "", borderTopLeftRadius: "0px" }),
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
    setInterval: () => 1,
    clearInterval: () => undefined,
    requestAnimationFrame: () => 1,
    cancelAnimationFrame: () => undefined,
  }, () => {
    const gpu = attachStrataGpu(controller);
    assert.equal(panel.getAttribute("data-strata-mode"), null, "CSS face mode not left stuck on failed initial setMaterial");
    assert.equal(panel.hasAttribute("data-strata-instrument"), false);
    failMaterial = false;
    gpu.refresh();
    assert.equal(panel.getAttribute("data-strata-mode"), "face", "face mode applied once setMaterial succeeds");
    gpu.detach();
  });
});
