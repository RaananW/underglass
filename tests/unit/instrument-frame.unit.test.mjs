/**
 * Unit tests for the per-frame helpers of the Instrument pass and the uniform packing that writes in place (#275):
 * the whole-layer budget ladder (`layerBudget`), the custom-triangle budget (`triangleBudget`), `multiply` into a
 * scratch, and `effectUniforms`/`materialUniforms` writing into a layer block at an offset exactly what they return on
 * their own. Pure data, no browser. Run with `npm run test:unit`.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

const sourceImports = registerHooks({
  resolve(specifier, context, next) {
    return next(context.parentURL?.includes("/core/src/") && specifier.startsWith("./") && specifier.endsWith(".js") ? specifier.replace(/\.js$/, ".ts") : specifier, context);
  },
});
const { layerBudget, triangleBudget, multiply, INSTRUMENT_PARTS_PER_LAYER, INSTRUMENT_PARTS_PER_STAGE, INSTRUMENT_KINDS_CEILING, INSTRUMENT_MATERIALS } = await import("../../packages/core/src/instrument.ts");
const { defineEffect, validateEffects, effectUniforms, validateMaterial, materialUniforms } = await import("../../packages/core/src/effects.ts");
sourceImports.deregister();

const fits = { similarity: true, parts: 10, materials: 2, faceMaterials: () => 2, kinds: 3, stageParts: 0 };

test("layerBudget passes a layer within every budget", () => {
  assert.equal(layerBudget(fits), undefined);
  assert.equal(layerBudget({ ...fits, parts: INSTRUMENT_PARTS_PER_LAYER, materials: INSTRUMENT_MATERIALS, kinds: INSTRUMENT_KINDS_CEILING, stageParts: INSTRUMENT_PARTS_PER_STAGE - INSTRUMENT_PARTS_PER_LAYER }), undefined, "each limit is inclusive");
});

test("layerBudget takes the first rung the layer fails, in the ladder's order", () => {
  const everything = { orderUnavailable: "no order", similarity: false, parts: INSTRUMENT_PARTS_PER_LAYER + 1, materials: INSTRUMENT_MATERIALS + 1, faceMaterials: () => 1,
    kinds: INSTRUMENT_KINDS_CEILING + 1, stageParts: INSTRUMENT_PARTS_PER_STAGE };
  assert.deepEqual(layerBudget(everything), { reason: "order-unavailable", detail: "no order" });
  assert.equal(layerBudget({ ...everything, orderUnavailable: undefined }).reason, "transform");
  assert.equal(layerBudget({ ...everything, orderUnavailable: undefined, similarity: true }).detail, `${INSTRUMENT_PARTS_PER_LAYER + 1} parts in the layer, above ${INSTRUMENT_PARTS_PER_LAYER}`);
  assert.equal(layerBudget({ ...fits, materials: INSTRUMENT_MATERIALS + 1, kinds: INSTRUMENT_KINDS_CEILING + 1 }).detail, `${INSTRUMENT_MATERIALS + 1} materials in the layer, above ${INSTRUMENT_MATERIALS}`);
  assert.equal(layerBudget({ ...fits, kinds: INSTRUMENT_KINDS_CEILING + 1 }).detail, `${INSTRUMENT_KINDS_CEILING + 1} part kinds in the layer, above ${INSTRUMENT_KINDS_CEILING}`);
  assert.deepEqual(layerBudget({ ...fits, parts: 100, stageParts: INSTRUMENT_PARTS_PER_STAGE - 99 }), { reason: "budget", detail: `${INSTRUMENT_PARTS_PER_STAGE + 1} parts on the stage, above ${INSTRUMENT_PARTS_PER_STAGE}` });
});

test("layerBudget names the face's materials only past their own cap, and asks for them only on that rung", () => {
  let asked = 0;
  const count = value => () => { asked++; return value; };
  assert.equal(layerBudget({ ...fits, faceMaterials: count(40) }), undefined);
  assert.equal(asked, 0, "not asked while the materials fit");
  assert.equal(layerBudget({ ...fits, materials: 20, faceMaterials: count(INSTRUMENT_MATERIALS) }).detail, `20 materials in the layer, above ${INSTRUMENT_MATERIALS}`);
  assert.equal(layerBudget({ ...fits, materials: 20, faceMaterials: count(18) }).detail, `20 materials in the layer, above ${INSTRUMENT_MATERIALS}; 18 face materials, above ${INSTRUMENT_MATERIALS}`);
  assert.equal(asked, 2);
});

test("triangleBudget steps down the last objects holding triangles until the layer fits", () => {
  assert.deepEqual(triangleBudget([10, 20, 30], 60), [], "at the limit nothing steps down");
  assert.deepEqual(triangleBudget([10, 20, 30], 59), [2]);
  assert.deepEqual(triangleBudget([10, 20, 30], 25), [2, 1]);
  assert.deepEqual(triangleBudget([40, 0, 0, 30, 0], 50), [3], "objects without triangles are skipped");
  assert.deepEqual(triangleBudget([40, 50], 10), [1, 0], "down to the first object if it must");
  assert.deepEqual(triangleBudget([], 0), []);
});

test("multiply writes into a scratch and returns it, with the same product as a new array", () => {
  const a = Float64Array.from({ length: 16 }, (_, index) => index + 1), b = Float64Array.from({ length: 16 }, (_, index) => (index % 5) - 2);
  const out = new Float64Array(16).fill(99);
  assert.equal(multiply(a, b, out), out);
  assert.deepEqual([...out], [...multiply(a, b)]);
});

test("effectUniforms and materialUniforms write in place exactly what they return, and clear what was there", () => {
  const custom = defineEffect({ name: "tint", geometry: "color", bounds: "layer", capabilities: ["webgpu"],
    parameters: { amount: { min: 0, max: 1 }, hue: { min: 0, max: 1 } }, wgsl: "return color;" });
  const common = { bounds: "layer", interaction: "decorative", media: "identity", fallback: "static" };
  const effects = validateEffects([
    { ...common, kind: "dissolve", parameters: { amount: 0.5, speed: 1 }, time: { seconds: 1002.5 } },
    { ...common, kind: "custom", definition: custom, parameters: { hue: 0.25, amount: 0.75 }, time: { seconds: 2 } },
  ]);
  const block = new Float32Array(100).fill(7);
  assert.equal(effectUniforms(effects, 1, block, 30), block);
  assert.deepEqual([...block.subarray(30, 54)], [...effectUniforms(effects, 1)]);
  assert.deepEqual([...block.subarray(0, 30)], Array(30).fill(7), "nothing before the offset");
  assert.deepEqual([...block.subarray(54)], Array(46).fill(7), "nothing after its 24 floats");
  // The custom effect's parameters follow the definition's order, not the descriptor's.
  assert.deepEqual([...block.subarray(38 + 4, 38 + 6)].map(value => Math.round(value * 100) / 100), [0.75, 0.25]);
  effectUniforms([], -1, block, 30);
  assert.deepEqual([...block.subarray(30, 54)], Array(24).fill(0), "an empty chain clears the slots");

  const material = validateMaterial({ kind: "custom", definition: custom, parameters: { hue: 0.5, amount: 0.25 }, interior: { max: 0.04 },
    bounds: "layer", interaction: "material", media: "identity", fallback: "static" });
  assert.equal(materialUniforms(material, 3, block, 60), block);
  assert.deepEqual([...block.subarray(60, 68)], [...materialUniforms(material, 3)]);
  assert.deepEqual([...block.subarray(68, 72)], [7, 7, 7, 7]);
  materialUniforms(undefined, 0, block, 60);
  assert.deepEqual([...block.subarray(60, 68)], Array(8).fill(0));
});
