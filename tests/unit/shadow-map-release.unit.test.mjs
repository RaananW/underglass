/**
 * The shadow map's release (issue #276). Babylon Lite has no public disposal for a shadow generator's map, so core
 * destroys it through Lite's private `_depthTexture` when a layer's scene goes. The browser suite that sees it needs a GPU
 * and does not run in CI, so this runs the installed Lite's real generator factory on a stand-in device: a Lite version that
 * keeps the map elsewhere fails here. The rest covers `shadowMapTexture`'s fallback for such a version.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

const sourceImports = registerHooks({
  resolve(specifier, context, next) {
    if (context.parentURL?.includes("/core/src/") && specifier.startsWith("./") && specifier.endsWith(".js")) return next(specifier.replace(/\.js$/, ".ts"), context);
    return next(specifier, context);
  },
});
const { shadowMapTexture, MAP_DEFAULTS } = await import("../../packages/core/src/instrument-post.ts");
sourceImports.deregister();

// Lite reads WebGPU's flag namespaces when it is imported; Node has none. The values are the specification's.
globalThis.GPUTextureUsage ??= { COPY_SRC: 1, COPY_DST: 2, TEXTURE_BINDING: 4, STORAGE_BINDING: 8, RENDER_ATTACHMENT: 16 };
globalThis.GPUBufferUsage ??= { MAP_READ: 1, MAP_WRITE: 2, COPY_SRC: 4, COPY_DST: 8, INDEX: 16, VERTEX: 32, UNIFORM: 64, STORAGE: 128, INDIRECT: 256, QUERY_RESOLVE: 512 };
globalThis.GPUShaderStage ??= { VERTEX: 1, FRAGMENT: 2, COMPUTE: 4 };
globalThis.GPUColorWrite ??= { RED: 1, GREEN: 2, BLUE: 4, ALPHA: 8, ALL: 15 };
const { createDirectionalLight, createPcfDirectionalShadowGenerator } = await import("@babylonjs/lite");

const size = MAP_DEFAULTS.size;
const texture = (overrides = {}) => ({ width: size, height: size, depthOrArrayLayers: 1, sampleCount: 1, format: "depth32float", destroy() {}, ...overrides });

/** The installed Lite's generator, as core makes it, and every texture it created. */
function liteGenerator() {
  const textures = [];
  const device = {
    createTexture({ size: { width, height, depthOrArrayLayers = 1 }, format, sampleCount = 1 }) {
      const made = texture({ width, height, depthOrArrayLayers, format, sampleCount });
      textures.push(made);
      return made;
    },
    createSampler: () => ({}),
    createBuffer: () => ({ destroy() {} }),
    queue: { writeBuffer() {} },
  };
  const generator = createPcfDirectionalShadowGenerator({ _device: device }, createDirectionalLight([0, -1, 0], 1), { mapSize: size });
  return { generator, textures };
}

test("the installed Babylon Lite keeps the shadow map where core releases it", () => {
  const { generator, textures } = liteGenerator();
  assert.equal(textures.length, 1, "the generator creates one texture, its map");
  assert.equal(generator._depthTexture, textures[0],
    "Babylon Lite no longer keeps a shadow generator's map in `_depthTexture`: update `shadowMapTexture` in packages/core/src/instrument-post.ts (#276)");
  assert.equal(shadowMapTexture(generator, size), textures[0]);
});

test("a renamed field still gives the installed Lite's map", () => {
  const { generator, textures } = liteGenerator();
  const { _depthTexture, ...rest } = generator;
  assert.equal(shadowMapTexture({ ...rest, _renamed: _depthTexture }, size), textures[0]);
});

test("without the field, only a single texture that can be nothing but the map is taken", () => {
  const map = texture();
  assert.equal(shadowMapTexture({ _map: map, _same: map, _other: null, _version: 0 }, size), map, "one texture under two names is one texture");
  assert.equal(shadowMapTexture({ _map: map, _borrowed: texture() }, size), undefined, "two candidates are ambiguous");
  assert.equal(shadowMapTexture({}, size), undefined);
  for (const other of [{ format: "depth24plus" }, { format: "rgba16float" }, { width: size / 2 }, { height: size / 2 }, { depthOrArrayLayers: 4 }, { sampleCount: 4 }, { destroy: undefined }]) {
    assert.equal(shadowMapTexture({ _map: texture(other) }, size), undefined, JSON.stringify(other));
  }
});
