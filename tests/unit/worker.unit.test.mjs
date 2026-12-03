/**
 * Unit tests for the experimental worker compositor's program builder (`build.ts`), its protocol
 * validators and the layer block writer (`worker-protocol.ts`). Run with `npm run test:unit`.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

// `build.ts` and `worker-protocol.ts` import siblings as `./x.js`, which only exist as `.ts` in the source tree. This hook
// maps those specifiers to `.ts` for the dynamic import below, then is removed.
const sourceRoot = new URL("../../packages/core/src/", import.meta.url).href;
const hooks = registerHooks({
  resolve(specifier, context, next) {
    return next(specifier.startsWith("./") && specifier.endsWith(".js") && context.parentURL?.startsWith(sourceRoot)
      ? specifier.slice(0, -3) + ".ts" : specifier, context);
  },
});
const { workerCompositorProgram } = await import("../../packages/core/src/build.ts");
const { validateWorkerFrame, validateWorkerProgram, writeWorkerLayer, WORKER_MAX_PIXELS, LAYER_BLOCK_FLOATS } = await import("../../packages/core/src/worker-protocol.ts");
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
