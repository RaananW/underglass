/**
 * Unit tests for effect transitions: the definition's validation, the chain at a progress, the timing and a handover's
 * two timings (`packages/core/src/effect-transition.ts`), and the built-in definitions (`transitions-pack.ts`). Pure
 * data checks, no browser: what the shaders draw is proved in `tests/browser/effect-transitions.test.mjs`. The last
 * test bundles the built `@underglass/core` (skipped when it is not built) to prove an application pays only for the
 * definitions it imports. Run with `npm run test:unit`.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

// Core's sources import siblings as `./x.js`, which only exist as `.ts` in the source tree.
const sourceImports = registerHooks({
  resolve(specifier, context, next) {
    return next(context.parentURL?.includes("/core/src/") && specifier.startsWith("./") && specifier.endsWith(".js") ? specifier.replace(/\.js$/, ".ts") : specifier, context);
  },
});
const { defineEffect } = await import("../../packages/core/src/effects.ts");
const { defineTransitionEffect, handoverTimings, transitionChain, transitionPlaceholder, transitionTiming } = await import("../../packages/core/src/effect-transition.ts");
const pack = await import("../../packages/core/src/transitions-pack.ts");
sourceImports.deregister();

const fade = defineEffect({
  name: "test-fade", parameters: { amount: { min: 0, max: 1 } }, geometry: "color", bounds: "layer", capabilities: ["webgpu"],
  wgsl: "return vec4f(color.rgb, color.a * (1.0 - parameters.x));",
});
const shift = defineEffect({
  name: "test-shift", parameters: { amount: { min: 0, max: 1 } }, geometry: "displacement", bounds: "layer", capabilities: ["webgpu"],
  wgsl: "return local - vec2f(parameters.x * extent.x, 0.0);",
});
const valid = { name: "test", operations: [{ kind: "custom", definition: fade }], parameters: progress => [{ amount: progress }] };

test("a transition effect is validated when defined: name, operations, and its chains at 0, 0.5 and 1", () => {
  const effect = defineTransitionEffect(valid);
  assert.equal(effect.name, "test");
  assert.ok(Object.isFrozen(effect) && Object.isFrozen(effect.operations) && Object.isFrozen(effect.operations[0]));
  for (const broken of [
    undefined, { ...valid, name: "Bad name" }, { ...valid, operations: [] },
    { ...valid, operations: [{ kind: "ripple" }, { kind: "chromatic" }, { kind: "dissolve" }, { kind: "custom", definition: fade }] },
    { ...valid, operations: [{ kind: "blur" }] }, { ...valid, operations: [{ kind: "ripple", playing: 1 }], parameters: () => [{ amplitude: 0 }] },
    { ...valid, parameters: undefined },
    // One parameter set per operation, with the operation's own names, inside its ranges.
    { ...valid, parameters: () => [] }, { ...valid, parameters: () => [{ strength: 0 }] }, { ...valid, parameters: progress => [{ amount: progress * 2 }] },
    // A definition that is not from `defineEffect`, and the chain order of every effect chain.
    { ...valid, operations: [{ kind: "custom", definition: { ...fade } }] },
    { name: "order", operations: [{ kind: "custom", definition: fade }, { kind: "custom", definition: shift }], parameters: progress => [{ amount: progress }, { amount: progress }] },
    { name: "twice", operations: [{ kind: "ripple" }, { kind: "ripple" }], parameters: () => [{ amplitude: 0 }, { amplitude: 0 }] },
  ]) assert.throws(() => defineTransitionEffect(broken));
  // A later change to the caller's object does not reach the definition.
  const source = { ...valid, operations: [{ kind: "custom", definition: fade }] };
  const kept = defineTransitionEffect(source);
  source.operations.push({ kind: "ripple" });
  assert.equal(kept.operations.length, 1);
});

test("a transition's chain is an inert effect chain with the operations' clocks", () => {
  const effect = defineTransitionEffect({
    name: "mixed", operations: [{ kind: "ripple", playing: true }, { kind: "custom", definition: shift }, { kind: "custom", definition: fade }],
    parameters: progress => [{ amplitude: 12 * progress }, { amount: progress }, { amount: progress }],
  });
  const chain = transitionChain(effect, 0.25);
  assert.deepEqual(chain.map(value => value.kind), ["ripple", "custom", "custom"]);
  assert.deepEqual(chain.map(value => value.parameters), [{ amplitude: 3 }, { amount: 0.25 }, { amount: 0.25 }]);
  assert.deepEqual(chain.map(value => value.time), [{ seconds: 0, playing: true }, { seconds: 0, playing: false }, { seconds: 0, playing: false }]);
  for (const value of chain) assert.deepEqual([value.bounds, value.interaction, value.media, value.fallback], ["layer", "inert", "identity", "static"]);
  assert.equal(chain[1].definition, shift);
  // The placeholder a transition holds where its chain cannot be installed: an identity, inert as well.
  assert.deepEqual(transitionPlaceholder().map(value => [value.kind, value.interaction, value.parameters]), [["dissolve", "inert", { amount: 0, speed: 0 }]]);
});

test("timing: direction, delay, easing within 0..1, and a run that continues from a progress", () => {
  const effect = defineTransitionEffect(valid);
  const out = transitionTiming(effect, { duration: 400 });
  assert.deepEqual([out.direction, out.target, out.delay], ["out", 1, 0]);
  assert.deepEqual([0, 100, 400, 900].map(elapsed => out.progress(0, elapsed)), [0, 0.25, 1, 1]);
  assert.deepEqual([399, 400].map(out.ended), [false, true]);
  const into = transitionTiming(effect, { duration: 400, delay: 100, direction: "in" });
  assert.equal(into.target, 0);
  // Gone for the whole delay, then towards the layer as it is.
  assert.deepEqual([0, 100, 300, 500].map(elapsed => into.progress(1, elapsed)), [1, 1, 0.5, 0]);
  assert.deepEqual([499, 500].map(into.ended), [false, true]);
  // A replaced run of the same effect goes on from where it was, over the whole duration.
  assert.deepEqual([0, 200, 400].map(elapsed => transitionTiming(effect, { duration: 400, direction: "in" }).progress(0.5, elapsed)), [0.5, 0.25, 0]);
  // An easing that overshoots never takes the progress out of 0..1.
  const eased = transitionTiming(effect, { duration: 100, easing: "cubic-bezier(0.3, 1.8, 0.6, 1)" });
  for (let elapsed = 0; elapsed <= 100; elapsed += 5) assert.ok(eased.progress(0, elapsed) >= 0 && eased.progress(0, elapsed) <= 1);
  assert.equal(transitionTiming(effect, { duration: 100, easing: "ease-out" }).progress(0, 100), 1);
  for (const options of [undefined, {}, { duration: 0 }, { duration: -1 }, { duration: Infinity }, { duration: 100, delay: -1 }, { duration: 50000, delay: 10001 },
    { duration: 100, direction: "both" }, { duration: 100, easing: "steps(4)" }, { duration: 100, fill: "both" }]) {
    assert.throws(() => transitionTiming(effect, options));
  }
  // Only a definition from `defineTransitionEffect` runs.
  assert.throws(() => transitionTiming({ ...effect }, { duration: 100 }), /defineTransitionEffect/);
});

test("handover: one clock for the layer that leaves and the one that arrives, with an offset between them", () => {
  const effect = defineTransitionEffect(valid), other = defineTransitionEffect({ ...valid, name: "other" });
  // Together by default: at every time the one is as far gone as the other is from arriving.
  const together = handoverTimings(effect, { duration: 400, delay: 100, easing: "ease-in-out" });
  assert.deepEqual([together.out.effect, together.in.effect], [effect, effect]);
  assert.deepEqual([together.out.timing.direction, together.out.timing.delay, together.in.timing.direction, together.in.timing.delay], ["out", 100, "in", 100]);
  for (const elapsed of [0, 100, 180, 300, 420, 500, 600]) {
    assert.ok(Math.abs(together.out.timing.progress(0, elapsed) + together.in.timing.progress(1, elapsed) - 1) < 1e-12);
    assert.equal(together.out.timing.ended(elapsed), together.in.timing.ended(elapsed));
  }
  // An offset delays the layer that arrives, which is gone meanwhile; a negative one delays the layer that leaves.
  const after = handoverTimings({ out: effect, in: other }, { duration: 400, offset: 400 });
  assert.deepEqual([after.out.effect, after.in.effect, after.out.timing.delay, after.in.timing.delay], [effect, other, 0, 400]);
  assert.deepEqual([0, 200, 400, 600, 800].map(elapsed => [after.out.timing.progress(0, elapsed), after.in.timing.progress(1, elapsed)]), [[0, 1], [0.5, 1], [1, 1], [1, 0.5], [1, 0]]);
  assert.deepEqual([399, 400, 799, 800].map(elapsed => [after.out.timing.ended(elapsed), after.in.timing.ended(elapsed)]), [[false, false], [true, false], [true, false], [true, true]]);
  const before = handoverTimings(effect, { duration: 400, delay: 50, offset: -100 });
  assert.deepEqual([before.out.timing.delay, before.in.timing.delay], [150, 50]);
  for (const options of [undefined, {}, { duration: 0 }, { duration: 100, delay: -1 }, { duration: 100, offset: NaN }, { duration: 100, offset: Infinity },
    { duration: 30000, delay: 20000, offset: 10001 }, { duration: 30000, offset: -30001 }, { duration: 100, direction: "in" }, { duration: 100, easing: "steps(4)" }]) {
    assert.throws(() => handoverTimings(effect, options));
  }
  handoverTimings(effect, { duration: 30000, delay: 20000, offset: -10000 });
  // One definition, or exactly an `out` and an `in`, each from `defineTransitionEffect`.
  for (const broken of [undefined, null, "burn", { ...effect }, { out: effect }, { out: effect, in: { ...other } }, { out: effect, in: other, extra: other }]) {
    assert.throws(() => handoverTimings(broken, { duration: 100 }), /defineTransitionEffect/);
  }
});

test("every built-in transition is a valid chain over its whole progress and starts from an identity", () => {
  const names = Object.keys(pack).sort();
  assert.deepEqual(names, ["blindsTransition", "burnTransition", "dissolveTransition", "exposureTransition", "foldTransition", "genieTransition", "glitchTransition", "irisTransition", "mosaicTransition",
    "pixelateTransition", "scanTransition", "waterTransition"]);
  const seen = new Set();
  for (const name of names) {
    const effect = pack[name];
    assert.equal(`${effect.name}Transition`, name);
    for (let step = 0; step <= 20; step++) transitionChain(effect, step / 20);
    transitionTiming(effect, { duration: 300 });
    // Every parameter of every operation is 0 at progress 0: the built-in effects are identities there by definition,
    // and the custom ones by their shaders (proved on the GPU in the browser suite).
    for (const value of transitionChain(effect, 0)) for (const [key, parameter] of Object.entries(value.parameters)) assert.equal(parameter, 0, `${name} ${value.kind} ${key}`);
    for (const operation of effect.operations) if (operation.kind === "custom") {
      assert.match(operation.definition.name, /^underglass-/);
      assert.ok(!seen.has(operation.definition.name), `${operation.definition.name} is defined once`);
      seen.add(operation.definition.name);
      assert.ok(operation.definition.wgsl.length <= 4096);
    }
  }
  // The one built-in that needs no custom effect, and so no WebGPU.
  assert.deepEqual(pack.dissolveTransition.operations.map(operation => operation.kind), ["dissolve"]);
});

test("built @underglass/core: an application bundles only the transitions it imports", async t => {
  const entry = fileURLToPath(new URL("../../packages/core/dist/library/index.js", import.meta.url));
  if (!existsSync(entry)) { t.skip("packages/core/dist not built"); return; }
  const { rolldown } = await import("rolldown");
  const directory = mkdtempSync(join(tmpdir(), "underglass-shake-"));
  try {
    const bundled = async (name, source) => {
      const file = join(directory, `${name}.mjs`);
      writeFileSync(file, source.replace("CORE", pathToFileURL(entry).href));
      const bundle = await rolldown({ input: file, external: ["@babylonjs/lite"], logLevel: "silent" });
      const { output } = await bundle.generate({ format: "es" });
      await bundle.close();
      return output.map(chunk => chunk.code ?? "").join("\n");
    };
    const none = await bundled("none", 'import { defineEffect } from "CORE"; console.log(defineEffect);');
    const one = await bundled("one", 'import { burnTransition } from "CORE"; console.log(burnTransition);');
    for (const marker of ["underglass-burn", "underglass-iris", "underglass-scan", "underglass-mosaic", "underglass-exposure", "underglass-blinds", "underglass-water-fade",
      "underglass-pixelate", "underglass-glitch", "underglass-genie", "underglass-fold"]) {
      assert.ok(!none.includes(marker), `an application without transitions does not bundle ${marker}`);
      assert.equal(one.includes(marker), marker === "underglass-burn", `an application with the burn bundles ${marker === "underglass-burn" ? "" : "no "}${marker}`);
    }
  } finally { rmSync(directory, { recursive: true, force: true }); }
});
