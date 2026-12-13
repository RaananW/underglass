/**
 * Unit tests for `@underglass/ui` runtime CPU & memory optimizations:
 * 1. Per-pass `getBoundingClientRect()` caching and cross-pass freshness (`createRectCache`, `extractScene`, `attachStrataGpu`).
 * 2. Memoization of `theme.css()`, `WeakMap`-cached flattened token index in `resolveStrataScope`, and React/Vue `StrataProvider`/`StrataScope`.
 * 3. Bounded LRU eviction in `profileMesh` (`PROFILE_MESH_CACHE_LIMIT`).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";
import { reactive } from "vue";
import { transformWithOxc } from "vite";
import { createRectCache } from "../../packages/ui/src/gpu/read.ts";
import { extractScene } from "../../packages/ui/src/gpu/scene-extract.ts";
import { attachStrataGpu } from "../../packages/ui/src/gpu/index.ts";
import { createStrataTheme, strataTokens } from "../../packages/ui/src/tokens/index.ts";
import { resolveStrataScope } from "../../packages/ui/src/dom/theme.ts";
import { StrataProvider as VueStrataProvider, StrataScope as VueStrataScope } from "../../packages/ui/src/vue/provider.ts";
import { PROFILE_MESH_CACHE_LIMIT, profileMesh } from "../../packages/ui/src/tokens/instrument.ts";

const makeRect = (left, top, width, height) => ({
  left, top, width, height, right: left + width, bottom: top + height, x: left, y: top,
});

function withGlobals(overrides, fn) {
  const saved = new Map();
  for (const [key, value] of Object.entries(overrides)) {
    saved.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  }
  const restore = () => {
    for (const [key, desc] of saved) {
      if (desc) Object.defineProperty(globalThis, key, desc);
      else delete globalThis[key];
    }
  };
  try {
    const result = fn();
    if (result && typeof result.then === "function") return result.finally(restore);
    restore();
    return result;
  } catch (error) {
    restore();
    throw error;
  }
}

class MockNode {
  constructor() { this.parentElement = null; }
}

class MockElement extends MockNode {
  constructor(tag, { id = "", attrs = {}, classes = [], rect = makeRect(0, 0, 200, 100), offsetWidth = rect.width, offsetHeight = rect.height } = {}) {
    super();
    this.tagName = tag.toUpperCase();
    this.id = id;
    this.hidden = false;
    this._attrs = new Map(Object.entries(attrs));
    this._classes = new Set(classes);
    this._children = [];
    this._rect = rect;
    this.offsetWidth = offsetWidth;
    this.offsetHeight = offsetHeight;
    this.rectReads = 0;
    this.classList = {
      contains: name => this._classes.has(name),
      add: name => this._classes.add(name),
      remove: name => this._classes.delete(name),
    };
  }
  get children() { return this._children; }
  append(child) {
    child.parentElement = this;
    this._children.push(child);
    return child;
  }
  setRect(rect) {
    this._rect = rect;
    this.offsetWidth = rect.width;
    this.offsetHeight = rect.height;
  }
  getBoundingClientRect() {
    this.rectReads++;
    return this._rect;
  }
  checkVisibility() { return !this.hidden; }
  getAttribute(name) { return this._attrs.has(name) ? this._attrs.get(name) : null; }
  setAttribute(name, value) { this._attrs.set(name, String(value)); }
  removeAttribute(name) { this._attrs.delete(name); }
  hasAttribute(name) { return this._attrs.has(name); }
  toggleAttribute(name, force) {
    const next = force === undefined ? !this._attrs.has(name) : Boolean(force);
    if (next) this._attrs.set(name, ""); else this._attrs.delete(name);
    return next;
  }
  matches(selector) {
    return selector.split(",").some(part => {
      const s = part.trim();
      if (!s) return false;
      if (s === ".ug-panel") return this._classes.has("ug-panel");
      if (s === ".ug-scrim") return this._classes.has("ug-scrim");
      if (s === "button") return this.tagName === "BUTTON";
      if (s === ".ug-button") return this._classes.has("ug-button");
      const attrEq = /^\[([^=\]]+)=['"]([^'"]*)['"]\]$/.exec(s);
      if (attrEq) return this._attrs.get(attrEq[1]) === attrEq[2];
      const attrOnly = /^\[([^=\]]+)\]$/.exec(s);
      if (attrOnly) return this._attrs.has(attrOnly[1]);
      return false;
    });
  }
  closest(selector) {
    let cur = this;
    while (cur) {
      if (cur.matches(selector)) return cur;
      cur = cur.parentElement;
    }
    return null;
  }
  querySelectorAll(selector) {
    const out = [];
    const walk = node => {
      for (const child of node._children) {
        if (child.matches(selector)) out.push(child);
        walk(child);
      }
    };
    walk(this);
    return out;
  }
  querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null; }
  getAnimations() { return []; }
  addEventListener() {}
  removeEventListener() {}
}

function makeMockEnv() {
  const tokenStyle = {
    borderTopLeftRadius: "8px",
    borderTopRightRadius: "8px",
    borderBottomRightRadius: "8px",
    borderBottomLeftRadius: "8px",
    direction: "ltr",
    getPropertyValue(name) {
      if (name === "--strata-colour-stage") return "#1b1d22";
      if (name === "--strata-colour-accent") return "#4c8dff";
      if (name === "--strata-colour-knob") return "#d0d4dc";
      if (name === "--strata-depth") return "0.5";
      if (name === "--strata-elevation-raised") return "4";
      if (name === "--strata-elevation-well") return "3";
      if (name === "--strata-object-key-height") return "8";
      if (name === "--strata-object-taper") return "2";
      if (name === "--strata-light-azimuth") return "323";
      if (name === "--strata-light-elevation") return "41";
      return "";
    },
  };
  return {
    Node: MockNode,
    Element: MockElement,
    HTMLElement: MockElement,
    HTMLInputElement: class extends MockElement {},
    HTMLSelectElement: class extends MockElement {},
    CSSAnimation: class {},
    CSSTransition: class {},
    CSS: { registerProperty() {} },
    getComputedStyle: () => tokenStyle,
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
    ResizeObserver: class { observe() {} unobserve() {} disconnect() {} },
    MutationObserver: class { observe() {} disconnect() {} },
    document: { addEventListener() {}, removeEventListener() {} },
    window: { addEventListener() {}, removeEventListener() {} },
    setInterval: () => 1,
    clearInterval() {},
  };
}

test("createRectCache measures each element once per pass, honours seeded rects, and stays fresh on new passes", () => {
  const panel = new MockElement("div", { rect: makeRect(20, 40, 400, 200), offsetWidth: 200, offsetHeight: 100 });
  const childA = new MockElement("button", { rect: makeRect(60, 80, 100, 40) });
  const childB = new MockElement("button", { rect: makeRect(180, 80, 120, 40) });

  const pass1 = createRectCache();
  assert.deepEqual(pass1.within(childA, panel), [20, 20, 50, 20]);
  assert.deepEqual(pass1.within(childA, panel), [20, 20, 50, 20]);
  assert.deepEqual(pass1.within(childB, panel), [80, 20, 60, 20]);
  assert.equal(panel.rectReads, 1);
  assert.equal(childA.rectReads, 1);
  assert.equal(childB.rectReads, 1);

  // Seeded boxes require zero getBoundingClientRect calls.
  const seeded = createRectCache([[panel, panel._rect]]);
  assert.deepEqual(seeded.within(childA, panel), [20, 20, 50, 20]);
  assert.equal(panel.rectReads, 1);
  assert.equal(childA.rectReads, 2);

  // Moving layout is immediately visible on the next pass.
  childA.setRect(makeRect(100, 120, 100, 40));
  const pass2 = createRectCache();
  assert.deepEqual(pass2.within(childA, panel), [40, 40, 50, 20]);
  assert.equal(childA.rectReads, 3);
});

test("extractScene reads panel and stage boxes at most once per pass and reflects layout updates on the next pass", () => {
  withGlobals(makeMockEnv(), () => {
    const stage = new MockElement("div", { rect: makeRect(0, 0, 1000, 600) });
    const panel = stage.append(new MockElement("section", {
      id: "panel-1",
      classes: ["ug-panel"],
      attrs: { "data-strata-level": "objects" },
      rect: makeRect(100, 50, 300, 180),
    }));
    const btn1 = panel.append(new MockElement("button", { attrs: { "data-strata-face": "raised" }, rect: makeRect(120, 70, 80, 32) }));
    const btn2 = panel.append(new MockElement("button", { attrs: { "data-strata-face": "raised" }, rect: makeRect(220, 70, 80, 32) }));
    const well = panel.append(new MockElement("div", { attrs: { "data-strata-face": "well" }, rect: makeRect(120, 120, 180, 40) }));

    const first = extractScene(panel, { stage });
    assert.equal(first.scene.version, 2);
    assert.equal(stage.rectReads, 1, "stage measured once per extractScene pass");
    assert.equal(panel.rectReads, 1, "panel measured once across all controls and camera");
    assert.equal(btn1.rectReads, 1);
    assert.equal(btn2.rectReads, 1);
    assert.equal(well.rectReads, 1);
    assert.deepEqual(first.scene.camera.vanish, [400, 250]);

    // Move panel and a button; next extractScene must read fresh geometry.
    panel.setRect(makeRect(200, 150, 300, 180));
    btn1.setRect(makeRect(240, 170, 80, 32));
    const second = extractScene(panel, { stage });
    assert.equal(stage.rectReads, 2);
    assert.equal(panel.rectReads, 2);
    assert.equal(btn1.rectReads, 2);
    assert.deepEqual(second.scene.camera.vanish, [300, 150]);
    const key1 = second.scene.primitives.find(entry => entry.object === "key");
    assert.deepEqual(key1.rect, [40, 20, 80, 32]);
  });
});

test("attachStrataGpu caches stage and panel rects per sync pass and still detects layout moves on later frames", () => {
  const rafQueue = [];
  let nextRaf = 1;
  withGlobals({
    ...makeMockEnv(),
    requestAnimationFrame: fn => { const id = nextRaf++; rafQueue.push({ id, fn }); return id; },
    cancelAnimationFrame: id => { const i = rafQueue.findIndex(item => item.id === id); if (i >= 0) rafQueue.splice(i, 1); },
  }, () => {
    const stage = new MockElement("div", { rect: makeRect(0, 0, 1200, 800) });
    const root = stage.append(new MockElement("div", { rect: makeRect(0, 0, 1200, 800) }));
    const panelA = root.append(new MockElement("section", {
      id: "panel-a", classes: ["ug-panel"], attrs: { "data-strata-level": "objects" }, rect: makeRect(40, 40, 260, 140),
    }));
    panelA.append(new MockElement("button", { attrs: { "data-strata-face": "raised" }, rect: makeRect(60, 60, 80, 32) }));
    const panelB = root.append(new MockElement("section", {
      id: "panel-b", classes: ["ug-panel"], attrs: { "data-strata-level": "objects" }, rect: makeRect(340, 40, 260, 140),
    }));
    panelB.append(new MockElement("button", { attrs: { "data-strata-face": "raised" }, rect: makeRect(360, 60, 80, 32) }));

    const updates = new Map();
    const controller = {
      container: root,
      state: () => ({ mode: "gpu" }),
      enroll: () => () => {},
      setMaterial(id, descriptor) {
        updates.set(id, [descriptor.scene]);
        return {
          update(scene) { updates.get(id).push(scene); },
          cancel() {},
        };
      },
      transition: () => ({ finished: Promise.resolve({ status: "completed", reason: "done" }), cancel() {} }),
    };

    const strata = attachStrataGpu(controller, { poll: 0 });
    // Initial sync: stage measured ONCE across both panels; each panel measured ONCE (shared by extractScene + seen).
    assert.equal(stage.rectReads, 1, "stage measured once for initial multi-panel sync");
    assert.equal(panelA.rectReads, 1, "panelA measured once across extractScene and entry.seen");
    assert.equal(panelB.rectReads, 1, "panelB measured once across extractScene and entry.seen");

    // Move only panelB and trigger a fresh sync pass via refresh/animation-frame-like path:
    // Simulate a non-stale frame (e.g. a sibling layout shift caught by `seen`) by running a Resize/Mutation-free sync via `refresh` vs moved rect.
    panelB.setRect(makeRect(500, 120, 260, 140));
    panelB.children[0].setRect(makeRect(520, 140, 80, 32));
    // Trigger a frame without marking everything stale by capturing `poll` callback instead:
    strata.detach();

    // Re-attach with a controllable poll callback to verify the steady-state `seen` -> `update` rect reuse path.
    let pollFn;
    stage.rectReads = panelA.rectReads = panelB.rectReads = 0;
    withGlobals({ setInterval: fn => { pollFn = fn; return 2; }, clearInterval() {} }, () => {
      const strata2 = attachStrataGpu(controller, { poll: 500 });
      assert.equal(stage.rectReads, 1);
      assert.equal(panelA.rectReads, 1);
      assert.equal(panelB.rectReads, 1);

      // Move panelB without any DOM event: poll triggers sync where panelA is unchanged and panelB triggers `seen` mismatch.
      panelB.setRect(makeRect(620, 200, 260, 140));
      panelB.children[0].setRect(makeRect(640, 220, 80, 32));
      pollFn();
      while (rafQueue.length) rafQueue.shift().fn();

      assert.equal(stage.rectReads, 2, "stage measured once on poll sync across both panels");
      assert.equal(panelA.rectReads, 2, "unchanged panelA measured once for seen check");
      assert.equal(panelB.rectReads, 2, "moved panelB reuses seen rect inside extractScene and entry.seen");
      const latestB = updates.get("panel-b").at(-1);
      assert.deepEqual(latestB.camera.vanish, [1200 / 2 - 620, 800 / 2 - 200]);
      strata2.detach();
    });
  });
});

test("createStrataTheme().css() memoizes per theme instance and resolveStrataScope caches its flattened token index via WeakMap", () => {
  const themeA = createStrataTheme({ depth: 0.7 });
  const themeB = createStrataTheme({ depth: 0.3 });
  const cssA1 = themeA.css();
  const cssA2 = themeA.css();
  assert.equal(cssA1, cssA2);
  assert.notEqual(cssA1, themeB.css());

  // Instrument a cloned TokenGroup to prove resolveStrataScope flattens it only once.
  const cloned = structuredClone(strataTokens);
  let materialReads = 0;
  const originalMaterial = cloned.material;
  Object.defineProperty(cloned, "material", {
    enumerable: true,
    get() { materialReads++; return originalMaterial; },
  });

  const first = resolveStrataScope({ depth: 0.8, theme: "dark", material: "satin" }, cloned);
  assert.equal(first.issues.length, 0);
  assert.equal(first.attributes.get("data-strata-material"), "satin");
  assert.equal(first.properties.get("--strata-depth"), "0.8");
  const readsAfterFirst = materialReads;
  assert.ok(readsAfterFirst >= 1);

  for (let i = 0; i < 10; i++) {
    const next = resolveStrataScope({ depth: 0.25, theme: "light", material: "matte", colour: { accent: "#2255cc" } }, cloned);
    assert.equal(next.issues.length, 0);
    assert.equal(next.attributes.get("data-strata-material"), "matte");
  }
  assert.equal(materialReads, readsAfterFirst, "subsequent resolveStrataScope calls reuse WeakMap token index");

  // Unknown material preset is still rejected cleanly.
  const invalid = resolveStrataScope({ material: "velvet" }, cloned);
  assert.equal(invalid.issues.length, 1);
  assert.match(invalid.issues[0].message, /not a material preset/);
});

test("Vue StrataProvider and StrataScope memoize theme.css() and scope resolution across re-renders", () => {
  let cssCalls = 0;
  const realTheme = createStrataTheme({ depth: 0.6 });
  const spyTheme = {
    source: realTheme.source,
    issues: realTheme.issues,
    css() { cssCalls++; return realTheme.css(); },
    toJSON: realTheme.toJSON,
  };
  const providerProps = reactive({ theme: spyTheme, report: "silent" });
  const renderProvider = VueStrataProvider.setup(providerProps, { slots: { default: () => "child" } });

  renderProvider();
  renderProvider();
  renderProvider();
  assert.equal(cssCalls, 1, "Vue StrataProvider calls theme.css() once across repeated renders");

  // Replacing theme recomputes CSS.
  const realTheme2 = createStrataTheme({ depth: 0.2 });
  providerProps.theme = {
    source: realTheme2.source,
    issues: realTheme2.issues,
    css() { cssCalls++; return realTheme2.css(); },
    toJSON: realTheme2.toJSON,
  };
  const vnode2 = renderProvider();
  assert.equal(cssCalls, 2);
  assert.equal(vnode2.children[0].children, realTheme2.css());

  // StrataScope memoizes resolved attributes & style until a scope prop changes.
  const scopeProps = reactive({
    depth: 0.75, theme: "dark", density: undefined, size: undefined, level: undefined,
    material: "satin", colour: undefined, tokens: undefined, feedback: undefined, base: undefined, report: "silent",
  });
  const renderScope = VueStrataScope.setup(scopeProps, { slots: { default: () => "slot" } });
  const first = renderScope();
  const second = renderScope();
  assert.equal(first.props.style, second.props.style, "Vue StrataScope reuses memoized style object across slot re-renders");
  assert.equal(first.props["data-strata-theme"], "dark");

  scopeProps.depth = 0.25;
  const third = renderScope();
  assert.notEqual(third.props.style, first.props.style);
  assert.equal(third.props.style["--strata-depth"], "0.25");
});

test("React StrataProvider and StrataScope memoize theme.css() and scope resolution across re-renders", async () => {
  const providerPath = fileURLToPath(new URL("../../packages/ui/src/react/Provider.tsx", import.meta.url));
  const transformed = await transformWithOxc(readFileSync(providerPath, "utf8"), providerPath, { jsx: { runtime: "automatic" } });

  const memos = [];
  let cursor = 0;
  const resetRender = () => { cursor = 0; };
  const hooks = registerHooks({
    resolve(specifier, context, next) {
      if (specifier === "react" && context.parentURL?.includes("/packages/ui/src/react/Provider.tsx")) {
        return { url: "mock:react-provider-hooks", shortCircuit: true };
      }
      if (specifier === "react/jsx-runtime" && context.parentURL?.includes("/packages/ui/src/react/Provider.tsx")) {
        return { url: "mock:react-jsx-runtime", shortCircuit: true };
      }
      return next(specifier, context);
    },
    load(url, context, next) {
      if (url.includes("/packages/ui/src/react/Provider.tsx")) {
        return { format: "module", shortCircuit: true, source: transformed.code };
      }
      if (url === "mock:react-provider-hooks") {
        return {
          format: "module", shortCircuit: true,
          source: `export const forwardRef = fn => fn;
            export const useMemo = (factory, deps) => globalThis.__strataProviderMock.useMemo(factory, deps);`,
        };
      }
      if (url === "mock:react-jsx-runtime") {
        return {
          format: "module", shortCircuit: true,
          source: `export const Fragment = Symbol("Fragment");
            export const jsx = (type, props) => ({ type, props });
            export const jsxs = (type, props) => ({ type, props });`,
        };
      }
      return next(url, context);
    },
  });

  await withGlobals({
    __strataProviderMock: {
      useMemo(factory, deps) {
        const i = cursor++;
        const prev = memos[i];
        if (prev && prev.deps.length === deps.length && prev.deps.every((d, idx) => Object.is(d, deps[idx]))) {
          return prev.value;
        }
        const value = factory();
        memos[i] = { deps, value };
        return value;
      },
    },
  }, async () => {
    try {
      const { StrataProvider, StrataScope } = await import("../../packages/ui/src/react/Provider.tsx?test-memo");

      let cssCalls = 0;
      const realTheme = createStrataTheme({ depth: 0.65 });
      const spyTheme = {
        source: realTheme.source,
        issues: realTheme.issues,
        css() { cssCalls++; return realTheme.css(); },
        toJSON: realTheme.toJSON,
      };

      resetRender();
      StrataProvider({ theme: spyTheme, report: "silent", children: "first" });
      resetRender();
      StrataProvider({ theme: spyTheme, report: "silent", children: "second" });
      assert.equal(cssCalls, 1, "React StrataProvider calls theme.css() once when theme reference is unchanged");

      const realTheme2 = createStrataTheme({ depth: 0.15 });
      const spyTheme2 = {
        source: realTheme2.source,
        issues: realTheme2.issues,
        css() { cssCalls++; return realTheme2.css(); },
        toJSON: realTheme2.toJSON,
      };
      resetRender();
      const updated = StrataProvider({ theme: spyTheme2, report: "silent", children: "third" });
      assert.equal(cssCalls, 2);
      assert.equal(updated.props.children[0].props.children, realTheme2.css());

      // Test StrataScope memoization across re-renders (separate hook slots).
      memos.length = 0;
      resetRender();
      const s1 = StrataScope({ depth: 0.8, theme: "dark", material: "satin", report: "silent", children: "a" }, null);
      resetRender();
      const s2 = StrataScope({ depth: 0.8, theme: "dark", material: "satin", report: "silent", children: "b" }, null);
      assert.equal(s1.props.style, s2.props.style, "React StrataScope reuses memoized style object across re-renders");
      assert.equal(s1.props["data-strata-theme"], "dark");

      resetRender();
      const s3 = StrataScope({ depth: 0.4, theme: "dark", material: "satin", report: "silent", children: "c" }, null);
      assert.notEqual(s3.props.style, s1.props.style);
      assert.equal(s3.props.style["--strata-depth"], "0.4");
    } finally {
      hooks.deregister();
    }
  });
});

test("profileMesh uses a bounded LRU cache that keeps hot profiles and evicts cold ones past PROFILE_MESH_CACHE_LIMIT", () => {
  const shapeOf = id => ({ type: "prism", width: 20 + id * 0.01, length: 12, height: 6, radius: 2 });

  const hot = shapeOf(0);
  const hotMesh = profileMesh(hot);
  assert.equal(profileMesh(hot), hotMesh, "repeated lookup hits cache");

  // Insert one cold profile and then fill to capacity minus one, refreshing `hot` along the way.
  const cold = shapeOf(1);
  const coldMesh = profileMesh(cold);
  for (let i = 2; i < PROFILE_MESH_CACHE_LIMIT; i++) profileMesh(shapeOf(i));

  // Touch `hot` so it becomes most-recently-used while `cold` is least-recently-used.
  assert.equal(profileMesh(hot), hotMesh);

  // Inserting one more distinct profile must evict `cold` (LRU) while keeping `hot`.
  profileMesh(shapeOf(PROFILE_MESH_CACHE_LIMIT));
  assert.equal(profileMesh(hot), hotMesh, "hot profile remains resident after LRU refresh");
  assert.notEqual(profileMesh(cold), coldMesh, "least-recently-used cold profile was evicted");

  // Flooding with many dynamic/animated profiles evicts old entries and keeps the latest window bounded.
  const extra = 64;
  const start = 10_000;
  const firstWave = [];
  for (let i = 0; i < PROFILE_MESH_CACHE_LIMIT + extra; i++) {
    firstWave.push(profileMesh(shapeOf(start + i)));
  }
  // Entries older than the cache limit were evicted (recomputed -> new PartMesh instance).
  assert.notEqual(profileMesh(shapeOf(start)), firstWave[0], "oldest animated profile was evicted");
  // The most recent entry is still cached (note checking start evicted start+1, not the newest).
  const newestIdx = PROFILE_MESH_CACHE_LIMIT + extra - 1;
  assert.equal(profileMesh(shapeOf(start + newestIdx)), firstWave[newestIdx], "most recent profile remains cached");
});
