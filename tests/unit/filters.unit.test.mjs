import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks, stripTypeScriptTypes } from "node:module";

// The filters entry imports the runtime entry, which uses TypeScript parameter properties.
const hooks = registerHooks({
  resolve(specifier, context, next) {
    return next(context.parentURL?.includes("/core/src/") && specifier.startsWith("./") ? specifier.replace(/\.js$/, ".ts") : specifier, context);
  },
  load(url, context, next) {
    if (!url.includes("/core/src/") || !url.endsWith(".ts")) return next(url, context);
    const source = stripTypeScriptTypes(readFileSync(new URL(url), "utf8"), { mode: "transform" });
    return { format: "module", source, shortCircuit: true };
  },
});
const { defineColorFilters, duotone, exposure, contrast, saturation } = await import("../../packages/core/src/filters.ts");
const { validateEffects, effectUniforms } = await import("../../packages/core/src/effects.ts");
hooks.deregister();

const rgb = (matrix, r, g, b) => matrix.map(([x, y, z, bias]) => Math.round(x * r + y * g + z * b + bias * 255));

test("colour helpers map luma and chroma, then blend, expose and adjust contrast in order", () => {
  const tone = duotone([15, 35, 75], [200, 240, 250]);
  assert.deepEqual(rgb(tone, 0, 0, 0), [15, 35, 75]);
  assert.deepEqual(rgb(tone, 255, 255, 255), [200, 240, 250]);
  assert.deepEqual(rgb(saturation(0), 40, 100, 210), [95, 95, 95]);
  assert.deepEqual(rgb(exposure(1), 10, 40, 90), [20, 80, 180]);
  assert.deepEqual(rgb(contrast(2), 100, 128, 160), [73, 129, 193]);
  const filters = defineColorFilters([tone, duotone([255, 255, 255], [0, 0, 0], -1)]);
  assert.deepEqual(rgb(filters.matrix(1, { strength: 0 }), 40, 100, 210), [40, 100, 210]);
  assert.deepEqual(rgb(filters.matrix(1, { strength: 0.25, exposure: 1, contrast: 0.5 }), 40, 100, 210), [148, 178, 233]);
});

test("36 worst-case matrices fit a single registered shader and edits only change the four uniforms", () => {
  const input = Array.from({ length: 36 }, () => Array.from({ length: 3 }, () => Array(4).fill(-8)));
  const filters = defineColorFilters(input);
  input[35][2][3] = 1;
  assert.equal(filters.matrix(35)[2][3], -8);
  const next = filters.effect(35, { strength: 0.5, exposure: -1, contrast: 1.25 });
  assert.equal(filters.effect(0).definition, next.definition);
  assert.deepEqual([...effectUniforms(validateEffects([next])).slice(4, 8)], [35, 0.5, -1, 1.25]);
});

test("invalid rows, coefficients, look indices and settings are rejected before use", () => {
  assert.throws(() => duotone([0, 1, 2, 3], [255, 255, 255]), /RGB/);
  assert.throws(() => saturation(Infinity), /Chroma/);
  const identity = exposure(0);
  for (const input of [[], Array(37).fill(identity), [identity.slice(1)], [Array(3).fill([1, 2, 3])],
    ...[NaN, Infinity, -9, "0"].map(value => [Array(3).fill([1, 0, 0, value])])]) {
    assert.throws(() => defineColorFilters(input), /matrices|rows|coefficient/);
  }
  const filters = defineColorFilters([identity, saturation(0)]);
  for (const render of [filters.matrix, filters.effect]) {
    for (const index of [-1, 0.5, 2]) assert.throws(() => render(index), /look/);
    for (const settings of [{ strength: NaN }, { contrast: -1 }, { exposure: 4 }]) assert.throws(() => render(0, settings), /requires/);
  }
});
